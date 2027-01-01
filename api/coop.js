/* Coopératives de joueurs : un objectif commun chaque semaine, un prix bonifié quand le groupe avance, une ristourne à la fin.
   Les cinq coopératives suivent exactement les mêmes règles. */
const { q, Erreur, route, limite, joueur } = require('./_commun');
const COOPS = ['valdorge', 'grandsillon', 'blesane', 'moissonelle', 'terrambelle'];
/* objectif par membre actif, part comptée au plus par membre, paliers du bonus de prix */
const OBJECTIF = 150000, PART_MAX = 450000, BONUS = (t) => t >= 1 ? 0.04 : t >= 0.75 ? 0.03 : t >= 0.5 ? 0.02 : t >= 0.25 ? 0.01 : 0;
const LUNDI = `date_trunc('week',now() at time zone 'Europe/Paris')::date`;
/* ristourne d'une semaine finie, en part de ce que le membre a livré : 5 % si l'objectif est atteint, 2 % sinon */
const RISTOURNE = (t) => t >= 1 ? 0.05 : 0.02, BASE_MAX = 500000;

const etat = async (j) => {
  const l = await q(`select k.k,coalesce(m.membres,0)::int membres,coalesce(m.actifs,0)::int actifs,coalesce(v.valeur,0)::real valeur from unnest($1::text[]) k(k)
    left join (select j.coop,count(*) membres,count(f.joueur) filter (where f.maj>now()-interval '7 days') actifs from joueurs j left join fermes f on f.joueur=j.id where j.coop is not null group by j.coop) m on m.coop=k.k
    left join (select coop,sum(least(valeur,${PART_MAX})) valeur from coop_livraisons where semaine=${LUNDI} group by coop) v on v.coop=k.k`, [COOPS]);
  const liste = l.map((c) => { const objectif = OBJECTIF * Math.max(1, c.actifs); return { k: c.k, membres: c.membres, valeur: Math.round(c.valeur), objectif, part: Math.round(c.valeur / objectif * 1000) / 1000 }; }).sort((a, b) => b.part - a.part || COOPS.indexOf(a.k) - COOPS.indexOf(b.k));
  /* l'objectif de la semaine est noté pour calculer la ristourne une fois la semaine finie */
  await q(`insert into coop_semaines(k,semaine,objectif) select k,${LUNDI},o from unnest($1::text[],$2::real[]) u(k,o) on conflict(k,semaine) do update set objectif=excluded.objectif where coop_semaines.objectif<>excluded.objectif`, [liste.map((c) => c.k), liste.map((c) => c.objectif)]);
  const [t] = await q(`select extract(epoch from ((${LUNDI}+7)::timestamp at time zone 'Europe/Paris')-now())::int fin,greatest(0,extract(epoch from $1::timestamptz+interval '7 days'-now()))::int attente`, [j.coop_le || new Date(0)]);
  const r = { coop: j.coop || null, liste, fin: t.fin, attente: j.coop_le ? t.attente : 0, bonus: 0, membres: [], moi: 0, ristournes: 0 };
  const [d] = await q(`select count(*)::int n from coop_livraisons where joueur=$1 and not paye and semaine<${LUNDI}`, [j.id]); r.ristournes = d.n;
  if (!j.coop) return r;
  r.bonus = BONUS(liste.find((c) => c.k === j.coop).part);
  const m = await q(`select j.ferme,j.commune_nom commune,j.visible,j.id=$2 moi,coalesce(l.valeur,0)::real valeur from joueurs j left join coop_livraisons l on l.joueur=j.id and l.coop=j.coop and l.semaine=${LUNDI} where j.coop=$1 order by 5 desc,j.coop_le limit 30`, [j.coop, j.id]);
  r.membres = m.filter((x) => x.visible || x.moi).slice(0, 15).map((x) => ({ ferme: x.ferme, commune: x.commune, moi: x.moi, valeur: Math.round(x.valeur) }));
  const [v] = await q(`select valeur from coop_livraisons where joueur=$1 and coop=$2 and semaine=${LUNDI}`, [j.id, j.coop]); r.moi = v ? Math.round(v.valeur) : 0;
  return r;
};

module.exports = route(async (req, res, c) => {
  let j = await joueur(req);
  if (req.method === 'GET') return etat(j);
  if (req.method !== 'POST') throw new Erreur(405, 'Requête refusée.');
  switch (c.action) {
    case 'rejoindre': {
      if (!COOPS.includes(c.coop)) throw new Erreur(400, 'Coopérative inconnue.');
      await limite('coop:' + j.id, 20, 1440);
      if (j.coop === c.coop) return etat(j);
      const [n] = await q(`update joueurs set coop=$2,coop_le=now() where id=$1 and (coop_le is null or coop_le<now()-interval '7 days') returning *`, [j.id, c.coop]);
      if (!n) throw new Erreur(409, 'Vous pourrez changer de coopérative sept jours après votre dernier choix.');
      return etat(n);
    }
    case 'quitter': { const [n] = await q(`update joueurs set coop=null where id=$1 returning *`, [j.id]); return etat(n); }
    case 'toucher': {
      const l = await q(`with p as (update coop_livraisons set paye=true where joueur=$1 and not paye and semaine<${LUNDI} returning coop,semaine,valeur)
        select p.coop,p.valeur::real,coalesce((select sum(least(v.valeur,${PART_MAX})) from coop_livraisons v where v.coop=p.coop and v.semaine=p.semaine)/nullif((select objectif from coop_semaines s where s.k=p.coop and s.semaine=p.semaine),0),0)::real part from p`, [j.id]);
      await q(`delete from coop_livraisons where semaine<${LUNDI}-60`); await q(`delete from coop_semaines where semaine<${LUNDI}-60`);
      return { ristournes: l.map((x) => ({ coop: x.coop, atteint: x.part >= 1, montant: Math.round(Math.min(BASE_MAX, x.valeur) * RISTOURNE(x.part)) })).filter((x) => x.montant > 0) };
    }
    default: throw new Erreur(400, 'Requête refusée.');
  }
});
