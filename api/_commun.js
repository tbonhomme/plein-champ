/* Outils communs aux fonctions serveur : base de données, sessions, mots de passe, limites d'essais. */
const { Pool } = require('pg');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const URL_BASE = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const DUREE_SESSION = 60; // jours
const COOKIE = '__Host-pleinchamp';

class Erreur extends Error { constructor(code, message, plus) { super(message); this.code = code; this.plus = plus; } }

let pool, pret;
const SCHEMA = `
select pg_advisory_xact_lock(720145);
create table if not exists joueurs(
  id uuid primary key default gen_random_uuid(), mail text not null unique, mdp text not null, secours text not null,
  pseudo text not null, ferme text not null, region text not null, commune text not null, commune_nom text not null,
  departement text not null, lon real not null, lat real not null, visible boolean not null default true,
  cree timestamptz not null default now());
create table if not exists sessions(
  jeton text primary key, joueur uuid not null references joueurs(id) on delete cascade, expire timestamptz not null);
create index if not exists sessions_joueur on sessions(joueur);
create table if not exists fermes(
  joueur uuid primary key references joueurs(id) on delete cascade, data jsonb not null, version integer not null default 1,
  jour integer not null, ha real not null, parcelles integer not null, vaches integer not null, maj timestamptz not null default now());
alter table fermes add column if not exists eta real;
alter table fermes add column if not exists autres jsonb not null default '[]';
alter table fermes add column if not exists niveau integer,add column if not exists points integer,add column if not exists recolte real,add column if not exists jbase integer,add column if not exists jdate date,add column if not exists pays text;
create table if not exists commandes(
  id bigint generated always as identity primary key, eta uuid not null references joueurs(id) on delete cascade,
  client uuid not null references joueurs(id) on delete cascade, op text not null, montant integer not null,
  cree timestamptz not null default now(), paye boolean not null default false);
create index if not exists commandes_eta on commandes(eta) where not paye;
alter table joueurs add column if not exists vu timestamptz;
create table if not exists annonces(
  id bigint generated always as identity primary key, client uuid not null references joueurs(id) on delete cascade, op text not null, ha real not null, cu text,
  montant integer not null, cree timestamptz not null default now(), preneur uuid references joueurs(id) on delete set null, prise timestamptz, faite timestamptz, annulee boolean not null default false);
create index if not exists annonces_client on annonces(client);
create table if not exists lots(
  id bigint generated always as identity primary key, vendeur uuid not null references joueurs(id) on delete cascade, k text not null, n integer not null, px integer not null,
  cree timestamptz not null default now(), acheteur uuid references joueurs(id) on delete set null, paye boolean not null default false);
create index if not exists lots_libres on lots(px) where acheteur is null;
create table if not exists materiels(
  id bigint generated always as identity primary key, vendeur uuid not null references joueurs(id) on delete cascade, k text not null, mq integer not null, us real not null, ag real not null, px integer not null,
  cree timestamptz not null default now(), acheteur uuid references joueurs(id) on delete set null, paye boolean not null default false);
create index if not exists materiels_vendeur on materiels(vendeur);
create index if not exists materiels_libres on materiels(cree) where acheteur is null;
alter table joueurs add column if not exists coop text,add column if not exists coop_le timestamptz;
create index if not exists joueurs_coop on joueurs(coop) where coop is not null;
create table if not exists coop_livraisons(joueur uuid not null references joueurs(id) on delete cascade, coop text not null, semaine date not null, valeur real not null, paye boolean not null default false, primary key(joueur,semaine,coop));
create index if not exists coop_livraisons_semaine on coop_livraisons(coop,semaine);
create table if not exists coop_semaines(k text not null, semaine date not null, objectif real not null, primary key(k,semaine));
/* anciens noms de coopératives remplacés par des noms inventés ; sans effet une fois fait */
update joueurs j set coop=m.n from (values ('ceresia','valdorge'),('vivescia','grandsillon'),('emc2','blesane'),('lorca','moissonelle'),('caj','terrambelle')) m(o,n) where j.coop=m.o;
with d as (delete from coop_livraisons where coop in ('ceresia','vivescia','emc2','lorca','caj') returning *) insert into coop_livraisons(joueur,coop,semaine,valeur,paye) select d.joueur,m.n,d.semaine,d.valeur,d.paye from d join (values ('ceresia','valdorge'),('vivescia','grandsillon'),('emc2','blesane'),('lorca','moissonelle'),('caj','terrambelle')) m(o,n) on m.o=d.coop on conflict(joueur,semaine,coop) do update set valeur=coop_livraisons.valeur+excluded.valeur;
with d as (delete from coop_semaines where k in ('ceresia','vivescia','emc2','lorca','caj') returning *) insert into coop_semaines(k,semaine,objectif) select m.n,d.semaine,d.objectif from d join (values ('ceresia','valdorge'),('vivescia','grandsillon'),('emc2','blesane'),('lorca','moissonelle'),('caj','terrambelle')) m(o,n) on m.o=d.k on conflict do nothing;
create table if not exists epis(joueur uuid not null references joueurs(id) on delete cascade, jour date not null, i integer not null, n integer not null, cree timestamptz not null default now(), primary key(joueur,jour,i));
create index if not exists epis_jour on epis(jour);
create table if not exists epis_clos(semaine date primary key);
create table if not exists epis_prix(joueur uuid not null references joueurs(id) on delete cascade, semaine date not null, rang integer not null, epis integer not null, euros integer not null, paye boolean not null default false, primary key(joueur,semaine));
create table if not exists cours(k text primary key, niveau real not null, maj timestamptz not null);
create table if not exists cours_jour(k text not null, jour date not null, indice real not null, tonnes real not null default 0, maj timestamptz not null, primary key(k,jour));
create table if not exists cours_poids(joueur uuid primary key references joueurs(id) on delete cascade, jour date not null, valeur real not null, avant real not null default 0);
create table if not exists essais(cle text primary key, debut timestamptz not null, n integer not null);`;

const configuree = () => { if (!URL_BASE) throw new Erreur(503, 'Les comptes ne sont pas encore disponibles.'); };
async function base() {
  configuree();
  pool ??= new Pool({ connectionString: URL_BASE, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000 });
  pret ??= (async () => {
    const c = await pool.connect();
    try { await c.query('begin'); await c.query(SCHEMA); await c.query('commit'); }
    catch (e) { await c.query('rollback').catch(() => {}); throw e; }
    finally { c.release(); }
  })().catch((e) => { pret = null; throw e; });
  await pret;
  return pool;
}
const q = async (texte, valeurs) => (await (await base()).query(texte, valeurs)).rows;

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const OPT = { N: 32768, r: 8, p: 1, maxmem: 80 * 1024 * 1024 };
async function chiffrer(mdp) {
  const sel = crypto.randomBytes(16);
  return `scrypt$${sel.toString('base64')}$${(await scrypt(mdp.normalize('NFKC'), sel, 32, OPT)).toString('base64')}`;
}
const LEURRE = `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;
async function verifier(mdp, garde) {
  const [, sel, attendu] = (garde || LEURRE).split('$');
  const h = await scrypt(String(mdp).normalize('NFKC'), Buffer.from(sel, 'base64'), 32, OPT);
  return crypto.timingSafeEqual(h, Buffer.from(attendu, 'base64')) && !!garde;
}
function codeSecours() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 16 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + A[crypto.randomInt(A.length)]).join('');
}
const normCode = (c) => sha(String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));

/* au plus max essais par fenêtre de min minutes ; la clé est hachée pour ne pas garder d'adresse IP */
async function limite(cle, max, min) {
  const [r] = await q(
    `insert into essais(cle,debut,n) values($1,now(),1)
     on conflict(cle) do update set n=case when essais.debut<now()-make_interval(mins=>$2) then 1 else essais.n+1 end,
     debut=case when essais.debut<now()-make_interval(mins=>$2) then now() else essais.debut end returning n`, [sha(cle), min]);
  if (r.n > max) throw new Erreur(429, 'Trop d’essais. Réessayez dans quelques minutes.');
  if (crypto.randomInt(50) === 0) await q(`delete from essais where debut<now()-interval '1 day'`);
}
const ip = (req) => String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || 'local').trim();

const jeton = (req) => {
  const m = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  return m ? m.slice(COOKIE.length + 1) : '';
};
async function ouvrir(res, joueur) {
  const t = crypto.randomBytes(32).toString('base64url');
  await q(`delete from sessions where expire<now()`);
  await q(`insert into sessions(jeton,joueur,expire) values($1,$2,now()+make_interval(days=>$3))`, [sha(t), joueur, DUREE_SESSION]);
  res.setHeader('Set-Cookie', `${COOKIE}=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DUREE_SESSION * 86400}`);
}
async function fermer(req, res) {
  const t = jeton(req);
  if (t) await q(`delete from sessions where jeton=$1`, [sha(t)]);
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
async function joueur(req, obligatoire = true) {
  const t = jeton(req);
  const [j] = t ? await q(`select j.* from sessions s join joueurs j on j.id=s.joueur where s.jeton=$1 and s.expire>now()`, [sha(t)]) : [];
  if (!j && obligatoire) throw new Erreur(401, 'Connectez-vous à votre compte.');
  return j || null;
}

/* épis de la semaine : lundi à dimanche, heure de Paris. À égalité, la ferme qui a atteint son total la première passe devant */
const LUNDI = `date_trunc('week',now() at time zone 'Europe/Paris')::date`, GAINS = [150000, 100000, 75000, 50000, 40000, 30000, 25000, 20000, 15000, 10000];
const CLASSE_EPIS = (quand) => `select j.id,date_trunc('week',e.jour)::date semaine,sum(e.n)::int epis,row_number() over (partition by date_trunc('week',e.jour) order by sum(e.n) desc,max(e.cree),j.id)::int rang
  from epis e join joueurs j on j.id=e.joueur where j.visible and ${quand} group by j.id,date_trunc('week',e.jour)`;

/* enveloppe commune : même origine exigée pour toute écriture, erreurs internes jamais renvoyées au joueur */
const route = (f) => async (req, res) => {
  const rep = (code, corps) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(corps)); };
  try {
    let corps = {};
    if (req.method !== 'GET') {
      let hote = '';
      try { hote = new URL(req.headers.origin).host; } catch {}
      if (!hote || hote !== req.headers.host) throw new Erreur(403, 'Requête refusée.');
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new Erreur(415, 'Requête refusée.');
      try { corps = req.body; } catch { throw new Erreur(400, 'Requête illisible.'); }
      if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw new Erreur(400, 'Requête illisible.');
    }
    rep(200, await f(req, res, corps));
  } catch (e) {
    if (e instanceof Erreur) return rep(e.code, { erreur: e.message, ...e.plus });
    console.error(e);
    rep(500, { erreur: 'Le serveur a rencontré un problème. Réessayez dans un instant.' });
  }
};
module.exports = { configuree, q, Erreur, route, limite, ip, chiffrer, verifier, codeSecours, normCode, ouvrir, fermer, joueur, LUNDI, GAINS, CLASSE_EPIS };
