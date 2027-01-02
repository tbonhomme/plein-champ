/* ETA entre joueurs : annuaire, chantier confié, encaissement. Le montant est toujours calculé ici. */
const { q, Erreur, route, limite, joueur } = require('./_commun');
const TAR = { labour: 220, dech: 110, herse: 130, vibro: 100, semis: 150, roule: 50, engrais: 50, lisier: 90, traite: 50, bine: 120, etrille: 60, tour: 20, moisson: 320, arrache: 700, ensile: 450, fauche: 80, fane: 50, andaine: 50, presse: 130, ramasse: 90, fumier: 160 };

module.exports = route(async (req, res, c) => {
  const j = await joueur(req);
  if (req.method === 'GET') {
    /* les plus proches d'abord ; ETA vues dans les 60 derniers jours */
    const l = await q(
      `select j.id,j.pseudo,j.ferme,j.commune_nom as commune,j.departement,f.eta as tarif from fermes f join joueurs j on j.id=f.joueur
       where f.eta is not null and j.visible and j.id<>$1 and f.maj>now()-interval '60 days'
       order by (j.lon-$2)*(j.lon-$2)*.45+(j.lat-$3)*(j.lat-$3) limit 12`, [j.id, j.lon, j.lat]);
    return { eta: l.map((e) => ({ ...e, tarif: Math.round(e.tarif * 100) / 100 })) };
  }
  if (req.method !== 'POST') throw new Erreur(405, 'Requête refusée.');
  if (c.action === 'confier') {
    const ha = Number(c.ha);
    if (!Object.hasOwn(TAR, c.op) || !(ha > 0 && ha <= 9) || !/^[0-9a-f-]{36}$/.test(String(c.eta)) || c.eta === j.id) throw new Erreur(400, 'Chantier refusé.');
    await limite('confier:' + j.id, 40, 1440);
    const [e] = await q(
      `insert into commandes(eta,client,op,montant) select f.joueur,$2,$3,round(($4::real*f.eta)::numeric) from fermes f join joueurs j on j.id=f.joueur
       where f.joueur=$1 and f.eta is not null and j.visible returning montant`, [c.eta, j.id, c.op, TAR[c.op] * ha]);
    if (!e) throw new Erreur(404, 'cette entreprise n’est plus disponible.');
    return e;
  }
  if (c.action === 'encaisser') {
    const l = await q(`with p as (update commandes set paye=true where eta=$1 and not paye returning client,op,montant) select p.op,p.montant,j.ferme from p join joueurs j on j.id=p.client`, [j.id]);
    return { recus: l };
  }
  throw new Erreur(400, 'Requête refusée.');
});
