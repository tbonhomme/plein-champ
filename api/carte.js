/* Fermes visibles sur la carte de France, pour les joueurs connectés. Jamais d'adresse mail ici. */
const { q, route, joueur } = require('./_commun');
module.exports = route(async (req) => {
  const j = await joueur(req);
  const l = await q(
    `select j.id,j.pseudo,j.ferme,j.region,j.commune_nom,j.departement,j.lon,j.lat,f.ha,f.jour,f.parcelles,f.vaches,f.eta,coalesce(f.pays,'fr') pays
     from joueurs j left join fermes f on f.joueur=j.id where j.visible or j.id=$1 order by (j.id=$1) desc,f.ha desc nulls last limit 3000`, [j.id]);
  return { visible: j.visible, fermes: l.map(({ id, commune_nom, ...f }) => ({ ...f, commune: commune_nom, moi: id === j.id })) };
});
