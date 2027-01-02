/* Comptes : inscription, connexion, modification, mot de passe oublié, suppression. */
const fs = require('fs'), path = require('path');
const { configuree, q, Erreur, route, limite, ip, chiffrer, verifier, codeSecours, normCode, ouvrir, fermer, joueur } = require('./_commun');

const REGIONS = ['01', '02', '03', '04', '06', '11', '24', '27', '28', '32', '44', '52', '53', '75', '76', '84', '93', '94'];
const public_ = (j) => ({ id: j.id, mail: j.mail, pseudo: j.pseudo, ferme: j.ferme, region: j.region, commune: j.commune, communeNom: j.commune_nom, departement: j.departement, visible: j.visible });
const mailDe = (c) => {
  const m = String(c.mail || '').trim().toLowerCase();
  if (m.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) throw new Erreur(400, 'Cette adresse mail n’est pas valide.');
  return m;
};
const mdpDe = (v) => {
  const m = String(v || '');
  if (m.length < 10) throw new Erreur(400, 'Le mot de passe doit contenir au moins 10 caractères.');
  if (m.length > 200) throw new Erreur(400, 'Ce mot de passe est trop long.');
  return m;
};
const nomDe = (v, quoi, max) => {
  const t = String(v || '').trim().replace(/\s+/g, ' ');
  if (t.length < 2 || t.length > max || !/^[\p{L}\p{N} '’.\-]+$/u.test(t)) throw new Erreur(400, `${quoi} : de 2 à ${max} lettres ou chiffres.`);
  return t;
};
function lieuDe(c) {
  if (!REGIONS.includes(c.region)) throw new Erreur(400, 'Choisissez une région.');
  const l = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'communes', c.region + '.json'), 'utf8')).find((x) => x[0] === c.commune);
  if (!l) throw new Erreur(400, 'Choisissez une commune dans la liste.');
  return [c.region, l[0], l[1], l[2], l[3], l[4]];
}

module.exports = route(async (req, res, c) => {
  if (req.method === 'GET') { configuree(); const j = await joueur(req, false); return { joueur: j && public_(j) }; }
  if (req.method !== 'POST') throw new Erreur(405, 'Requête refusée.');
  switch (c.action) {
    case 'inscription': {
      const mail = mailDe(c), mdp = mdpDe(c.mdp), pseudo = nomDe(c.pseudo, 'Pseudo', 20), ferme = nomDe(c.ferme, 'Nom de la ferme', 30), lieu = lieuDe(c);
      await limite('inscription:' + ip(req), 10, 60);
      const secours = codeSecours();
      const [j] = await q(
        `insert into joueurs(mail,mdp,secours,pseudo,ferme,region,commune,commune_nom,departement,lon,lat,visible)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict(mail) do nothing returning *`,
        [mail, await chiffrer(mdp), normCode(secours), pseudo, ferme, ...lieu, c.visible !== false]);
      if (!j) throw new Erreur(409, 'Un compte existe déjà avec cette adresse mail.');
      await ouvrir(res, j.id);
      return { joueur: public_(j), secours };
    }
    case 'connexion': {
      const mail = mailDe(c);
      await limite('ip:' + ip(req), 30, 15); await limite('mail:' + mail, 10, 15);
      const [j] = await q(`select * from joueurs where mail=$1`, [mail]);
      if (!(await verifier(String(c.mdp || '').slice(0, 200), j && j.mdp))) throw new Erreur(401, 'Adresse mail ou mot de passe incorrect.');
      await ouvrir(res, j.id);
      return { joueur: public_(j) };
    }
    case 'oubli': {
      const mail = mailDe(c), mdp = mdpDe(c.mdp);
      await limite('ip:' + ip(req), 30, 15); await limite('oubli:' + mail, 5, 60);
      const secours = codeSecours();
      const [j] = await q(`update joueurs set mdp=$3,secours=$4 where mail=$1 and secours=$2 returning *`, [mail, normCode(c.code), await chiffrer(mdp), normCode(secours)]);
      if (!j) throw new Erreur(401, 'Adresse mail ou code de secours incorrect.');
      await q(`delete from sessions where joueur=$1`, [j.id]);
      await ouvrir(res, j.id);
      return { joueur: public_(j), secours };
    }
    case 'deconnexion': await fermer(req, res); return {};
    case 'modifier': {
      const j = await joueur(req);
      const [n] = await q(
        `update joueurs set pseudo=$2,ferme=$3,region=$4,commune=$5,commune_nom=$6,departement=$7,lon=$8,lat=$9,visible=$10 where id=$1 returning *`,
        [j.id, nomDe(c.pseudo, 'Pseudo', 20), nomDe(c.ferme, 'Nom de la ferme', 30), ...lieuDe(c), c.visible !== false]);
      return { joueur: public_(n) };
    }
    case 'exporter': {
      /* droit d'accès et à la portabilité : tout ce qui est gardé sur le joueur, sauf les empreintes du mot de passe et du code de secours */
      const { mdp, secours, ...compte } = await joueur(req);
      await limite('export:' + compte.id, 10, 60);
      const [ferme] = await q(`select * from fermes where joueur=$1`, [compte.id]), commandes = await q(`select op,montant,cree,paye,(eta=$1) as recue from commandes where eta=$1 or client=$1`, [compte.id]);
      const annonces = await q(`select op,ha,cu,montant,cree,faite,(client=$1) as demandee from annonces where client=$1 or preneur=$1`, [compte.id]), lots = await q(`select k,n,px,cree,(vendeur=$1) as vendu from lots where vendeur=$1 or acheteur=$1`, [compte.id]), materiels = await q(`select k,mq,us,px,cree,(vendeur=$1) as vendu from materiels where vendeur=$1 or acheteur=$1`, [compte.id]);
      const cooperative = await q(`select coop,semaine,valeur,paye from coop_livraisons where joueur=$1 order by semaine`, [compte.id]);
      const epis = await q(`select jour,i,n,cree from epis where joueur=$1 order by jour,i`, [compte.id]), prix = await q(`select semaine,rang,epis,euros,paye from epis_prix where joueur=$1 order by semaine`, [compte.id]);
      return { compte, ferme: ferme || null, commandes, annonces, lots, materiels, cooperative, epis, prix };
    }
    case 'supprimer': {
      const j = await joueur(req);
      await limite('mail:' + j.mail, 10, 15);
      if (!(await verifier(String(c.mdp || '').slice(0, 200), j.mdp))) throw new Erreur(401, 'Mot de passe incorrect.');
      await q(`delete from joueurs where id=$1`, [j.id]);
      await fermer(req, res);
      return {};
    }
    default: throw new Erreur(400, 'Requête refusée.');
  }
});
