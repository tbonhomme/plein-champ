/* Contrôle : la base répond et ses tables existent. Ne renvoie aucune donnée de joueur. */
const { q, route } = require('./_commun');
module.exports = route(async () => {
  const [r] = await q(`select count(*)::int as n from information_schema.tables where table_schema='public' and table_name in ('joueurs','sessions','fermes','commandes','essais')`);
  return { base: r.n === 5 };
});
