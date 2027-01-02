/* Classement des fermes, pour les joueurs connectés : par épis de la semaine, niveau, récolte ou surface, en France ou dans sa région. */
const { q, Erreur, route, joueur, LUNDI, GAINS, CLASSE_EPIS } = require('./_commun');
/* expressions fixes : rien de ce qu'envoie le navigateur n'entre dans la requête */
const ORDRE = { niveau: 'coalesce(f.niveau,1) desc,coalesce(f.points,0) desc', recolte: 'coalesce(f.recolte,0) desc', surface: 'f.ha desc' };
module.exports = route(async (req) => {
  const j = await joueur(req), u = new URL(req.url, 'http://x').searchParams, par = u.get('par') || 'niveau';
  if (par === 'epis') {
    const l = await q(
      `with e as (${CLASSE_EPIS(`e.jour>=${LUNDI} and ($2='' or j.region=$2)`)}),c as (select j.id,j.pseudo,j.ferme,j.commune_nom commune,j.departement,coalesce(f.pays,'fr') pays,e.epis,e.rang,count(*) over ()::int total from e join joueurs j using(id) left join fermes f on f.joueur=j.id)
       select * from c where rang<=50 or id=$1 order by rang`, [j.id, u.get('zone') === 'region' ? j.region : '']);
    const avant = await q(`select p.rang,p.epis,p.euros,j.ferme,p.joueur=$1 moi from epis_prix p join joueurs j on j.id=p.joueur where p.semaine=${LUNDI}-7 and (j.visible or j.id=$1) order by p.rang`, [j.id]);
    return { total: l[0]?.total || 0, fermes: l.map(({ id, total, ...f }) => ({ ...f, moi: id === j.id })), avant, gains: GAINS, visible: j.visible };
  }
  if (!Object.hasOwn(ORDRE, par)) throw new Erreur(400, 'Classement inconnu.');
  const l = await q(
    `with c as (select j.id,j.pseudo,j.ferme,j.commune_nom,j.departement,f.ha,coalesce(f.niveau,1) niveau,coalesce(f.recolte,0) recolte,coalesce(f.pays,'fr') pays,
       rank() over (order by ${ORDRE[par]})::int rang,count(*) over ()::int total,row_number() over (order by ${ORDRE[par]},f.maj)::int n
       from joueurs j join fermes f on f.joueur=j.id where (j.visible or j.id=$1) and ($2='' or j.region=$2))
     select * from c where n<=50 or id=$1 order by n`, [j.id, u.get('zone') === 'region' ? j.region : '']);
  return { total: l[0]?.total || 0, fermes: l.map(({ id, commune_nom, total, n, ...f }) => ({ ...f, commune: commune_nom, moi: id === j.id })) };
});
