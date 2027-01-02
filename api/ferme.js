/* Sauvegarde de la ferme du joueur connecté. Le numéro de version évite qu'un appareil écrase l'autre. */
const { q, Erreur, route, joueur } = require('./_commun');
const PAYS = ['fr', 'us', 'ca', 'br', 'cn', 'jp', 'sn'];
const ent = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));

const valide = (s) => s && s.v === 1 && Array.isArray(s.p) && s.p.length >= 7 && s.p.length <= 60 && Number.isFinite(s.ar) && Number.isFinite(s.t) && JSON.stringify(s).length <= 600000;

module.exports = route(async (req, res, c) => {
  const j = await joueur(req);
  if (req.method === 'GET') {
    const [f] = await q(`select data,autres,version,maj from fermes where joueur=$1`, [j.id]);
    return { ferme: f || null };
  }
  if (req.method !== 'PUT') throw new Erreur(405, 'Requête refusée.');
  const s = c.data, texte = JSON.stringify(s || null);
  if (!valide(s) || (c.autres !== undefined && !(Array.isArray(c.autres) && c.autres.length <= 7 && c.autres.every(valide)))) throw new Erreur(400, 'Cette sauvegarde n’est pas valide.');
  const a = s.p.filter((p) => p && p.own), ha = Math.min(500, a.reduce((t, p) => t + (Number(p.w) * Number(p.h) || 0) / 10, 0));
  const v = [j.id, texte, ent(s.t / 22, 1e6) + 1, ha, a.length, ent(s.va, 30), s.eta && [0.9, 1, 1.15].includes(s.eta.t) ? s.eta.t : null, c.autres === undefined ? null : JSON.stringify(c.autres),
    Math.max(1, Math.min(ent(s.sg && s.sg.n, 200), 5 + ent(s.t / 22, 1e6))), ent(s.sg && s.sg.x, 1e6), Math.min(ent(s.rec, 1e7), (ent(s.t / 22, 1e6) + 1) * 3000), PAYS.includes(s.pays) ? s.pays : 'fr'];
  const avant = ent(c.version, 2e9);
  const [f] = avant
    ? await q(`update fermes set data=$2,jour=$3,ha=$4,parcelles=$5,vaches=$6,eta=$7,autres=coalesce($8::jsonb,autres),/* dix journées de jeu par vrai jour : le niveau classé ne peut pas aller plus vite */
      jbase=coalesce(jbase,jour),jdate=coalesce(jdate,current_date),niveau=least($9::int,5+coalesce(jbase,jour)+10*(current_date-coalesce(jdate,current_date)+1)),points=$10,recolte=$11,pays=$12,version=version+1,maj=now() where joueur=$1 and version=$13 returning version`, [...v, avant])
    : await q(`insert into fermes(joueur,data,jour,ha,parcelles,vaches,eta,autres,niveau,points,recolte,pays,jbase,jdate) values($1,$2,$3,$4,$5,$6,$7,coalesce($8::jsonb,'[]'::jsonb),$9,$10,$11,$12,$3,current_date) on conflict(joueur) do nothing returning version`, v);
  if (!f) throw new Erreur(409, 'Cette ferme a changé sur un autre appareil.');
  return { version: f.version };
});
