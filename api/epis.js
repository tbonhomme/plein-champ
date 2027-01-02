/* Missions du jour : chacune rapporte des épis de blé. Chaque lundi, les dix premières fermes de la semaine finie gagnent des euros du jeu. */
const { q, Erreur, route, limite, joueur, LUNDI, GAINS, CLASSE_EPIS } = require('./_commun');
/* les épis sont fixés ici, jamais par le navigateur : une mission ne compte qu'une fois par jour et par compte */
const EPIS = [10, 10, 20, 20, 30], TOUT = 10;

/* ferme les semaines finies : une seule fois, même si deux joueurs arrivent en même temps */
const clore = () => q(`with s as (insert into epis_clos(semaine) select distinct date_trunc('week',jour)::date from epis where jour<${LUNDI} on conflict do nothing returning semaine),
  c as (${CLASSE_EPIS(`date_trunc('week',e.jour)::date in (select semaine from s)`)})
  insert into epis_prix(joueur,semaine,rang,epis,euros) select id,semaine,rang,epis,($1::int[])[rang] from c where rang<=10 on conflict do nothing`, [GAINS]);

const etat = async (j) => {
  await clore();
  const [m] = await q(`with c as (${CLASSE_EPIS(`e.jour>=${LUNDI}`)}) select (select coalesce(sum(n),0)::int from epis where joueur=$1 and jour>=${LUNDI}) epis,(select rang from c where id=$1) rang,(select count(*)::int from c) total,
    extract(epoch from ((${LUNDI}+7)::timestamp at time zone 'Europe/Paris')-now())::int fin,(select count(*)::int from epis_prix where joueur=$1 and not paye) prix`, [j.id]);
  const faits = await q(`select to_char(jour,'YYYY-MM-DD') jour,i from epis where joueur=$1 and jour>=${LUNDI} and i<5`, [j.id]);
  return { ...m, visible: j.visible, faits: faits.map((f) => f.jour + '/' + f.i), gains: GAINS };
};

module.exports = route(async (req, res, c) => {
  const j = await joueur(req);
  if (req.method === 'GET') return etat(j);
  if (req.method !== 'POST') throw new Erreur(405, 'Requête refusée.');
  switch (c.action) {
    case 'gagner': {
      if (!Number.isInteger(c.i) || c.i < 0 || c.i >= EPIS.length || typeof c.jour !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(c.jour) || Number.isNaN(Date.parse(c.jour)) || new Date(c.jour).toISOString().slice(0, 10) !== c.jour) throw new Erreur(400, 'Mission inconnue.');
      await limite('epis:' + j.id, 100, 1440);
      /* un jour d'écart est toléré pour les autres fuseaux horaires, jamais d'une semaine à l'autre */
      const [t] = await q(`select abs($1::date-(now() at time zone 'Europe/Paris')::date)<=1 and date_trunc('week',$1::date)::date=${LUNDI} ok`, [c.jour]);
      if (!t.ok) throw new Erreur(409, 'Cette mission n’est plus du jour.');
      const [n] = await q(`insert into epis(joueur,jour,i,n) values($1,$2,$3,$4) on conflict do nothing returning n`, [j.id, c.jour, c.i, EPIS[c.i]]);
      const [b] = await q(`insert into epis(joueur,jour,i,n) select $1,$2,5,$3 where (select count(*) from epis where joueur=$1 and jour=$2 and i<5)=5 on conflict do nothing returning n`, [j.id, c.jour, TOUT]);
      return { ...await etat(j), gagne: n ? n.n : 0, tout: b ? b.n : 0 };
    }
    case 'toucher': {
      await clore();
      const l = await q(`update epis_prix set paye=true where joueur=$1 and not paye returning rang,epis,euros,to_char(semaine,'YYYY-MM-DD') semaine`, [j.id]);
      await q(`delete from epis where jour<${LUNDI}-60`); await q(`delete from epis_prix where paye and semaine<${LUNDI}-60`);
      return { prix: l };
    }
    default: throw new Erreur(400, 'Requête refusée.');
  }
});
