/* Cours des récoltes, communs à tous les joueurs : chaque vente remplit les silos de la coopérative et fait baisser le prix,
   que la consommation fait ensuite remonter. Une culture que personne ne vend devient rare et se paie plus cher. */
const { q, Erreur, route, limite, joueur } = require('./_commun');
/* prix de base en euros la tonne, les mêmes que dans le jeu */
const BASE = { ble: 205, orge: 188, colza: 465, mais: 182, tour: 480, soja: 445, riz: 335, mil: 390, bett: 33, pdt: 125, ara: 560 };
const CLES = Object.keys(BASE), FOND = 120000, RARE = -0.4, TAU = 18, PENTE = 0.3, MIN = 0.7, MAX = 1.3, PAR_JOUR = 800000;
/* la demande varie lentement d'un jour à l'autre, de 8 % au plus, sans dépendre des joueurs */
const alea = (n, i) => { const x = Math.sin(n * 127.1 + i * 311.7) * 43758.5453; return (x - Math.floor(x)) * 0.16 - 0.08; };
const demande = (i, t) => { const j = Math.floor(t), f = t - j, u = f * f * (3 - 2 * f); return alea(j, i) * (1 - u) + alea(j + 1, i) * u; };

/* niveau : valeur en silo, en parts du marché ; il redescend seul vers RARE avec le temps */
const lire = async () => {
  const [l, h, [a]] = await Promise.all([
    q(`select k,(niveau-($1))*exp(-extract(epoch from now()-maj)/3600/$2)+($1) niveau from cours`, [RARE, TAU]),
    q(`select k,to_char(jour,'YYYY-MM-DD') jour,indice,tonnes from cours_jour where jour>(now() at time zone 'Europe/Paris')::date-14 order by jour`),
    q(`select to_char((now() at time zone 'Europe/Paris')::date,'YYYY-MM-DD') jour`),
  ]);
  const t = Date.now() / 864e5, c = {};
  CLES.forEach((k, i) => {
    const r = l.find((x) => x.k === k), n = r ? Number(r.niveau) : RARE, e = h.filter((x) => x.k === k), d = e.find((x) => x.jour === a.jour);
    const p = Math.round(Math.min(MAX, Math.max(MIN, 1 - PENTE * n + demande(i, t))) * 1000) / 1000;
    c[k] = { p, v: d ? Math.round(d.tonnes) : 0, h: e.filter((x) => x.jour !== a.jour).map((x) => Math.round(x.indice * 1000) / 1000) };
  });
  return c;
};
/* le cours du jour est noté au plus une fois toutes les dix minutes, pour la courbe */
const noter = async (c) => {
  await q(`insert into cours_jour(k,jour,indice,maj) select k,(now() at time zone 'Europe/Paris')::date,i,now() from unnest($1::text[],$2::real[]) u(k,i)
    on conflict(k,jour) do update set indice=excluded.indice,maj=now() where cours_jour.maj<now()-interval '10 minutes'`, [CLES, CLES.map((k) => c[k].p)]);
  await q(`delete from cours_jour where jour<now()::date-60`);
};

module.exports = route(async (req, res, corps) => {
  const j = await joueur(req);
  if (req.method === 'POST') {
    const v = corps.ventes, l = v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [];
    if (!l.length || l.length > CLES.length || l.some(([k, t]) => !Object.hasOwn(BASE, k) || typeof t !== 'number' || !(t > 0 && t <= 1e5))) throw new Erreur(400, 'Vente refusée.');
    await limite('cours:' + j.id, 1500, 1440);
    /* le poids d'un joueur sur le marché est borné chaque jour, pour que personne ne puisse le faire tomber seul */
    const total = l.reduce((a, [k, t]) => a + t * BASE[k], 0);
    const [p] = await q(`insert into cours_poids as w(joueur,jour,valeur) values($1,(now() at time zone 'Europe/Paris')::date,least($2::real,$3::real))
      on conflict(joueur) do update set valeur=case when w.jour=excluded.jour then least($3::real,w.valeur+$2::real) else least($2::real,$3::real) end,
      avant=case when w.jour=excluded.jour then w.valeur else 0 end,jour=excluded.jour returning valeur-avant compte`, [j.id, total, PAR_JOUR]);
    const part = Math.min(1, Math.max(0, p.compte / total));
    if (part > 0.001) {
      if (j.coop) await q(`insert into coop_livraisons(joueur,coop,semaine,valeur) values($1,$2,date_trunc('week',now() at time zone 'Europe/Paris')::date,$3) on conflict(joueur,semaine,coop) do update set valeur=coop_livraisons.valeur+excluded.valeur`, [j.id, j.coop, total * part]);
      const [a] = await q(`select greatest(1,count(*))::int n from fermes where maj>now()-interval '7 days'`);
      const ks = l.map((x) => x[0]).sort(), ts = ks.map((k) => v[k] * part), ns = ks.map((k, i) => ts[i] * BASE[k] / FOND / a.n);
      await q(`insert into cours(k,niveau,maj) select k,$3::real+n,now() from unnest($1::text[],$2::real[]) u(k,n)
        on conflict(k) do update set niveau=least(3,(cours.niveau-($3::real))*exp(-extract(epoch from now()-cours.maj)/3600/$4)+($3::real)+(excluded.niveau-($3::real))),maj=now()`, [ks, ns, RARE, TAU]);
      await q(`insert into cours_jour(k,jour,indice,tonnes,maj) select k,(now() at time zone 'Europe/Paris')::date,1,t,now()-interval '1 hour' from unnest($1::text[],$2::real[]) u(k,t)
        on conflict(k,jour) do update set tonnes=cours_jour.tonnes+excluded.tonnes`, [ks, ts]);
    }
  } else if (req.method !== 'GET') throw new Erreur(405, 'Requête refusée.');
  const c = await lire(); await noter(c);
  return { cours: c };
});
