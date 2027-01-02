/* Comptes joueurs, sauvegarde en ligne et carte de France des fermes. */
{
const $ = (i) => document.getElementById(i), CLE = jeu.KEY, AUT = jeu.AUT, MAJ = AUT + '-maj', LIEN = 'plein-champ-compte';
let moi = null, version = 0, envoi = false, dernier = 0, conflit = false, dispo = true, fond = null, mode = '', lieu = { region: '', commune: '', nom: '' };
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), sans = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
async function api(chemin, methode = 'GET', corps, garder) {
  let r;
  try { r = await fetch('/api/' + chemin, { method: methode, headers: corps ? { 'Content-Type': 'application/json' } : {}, body: corps && JSON.stringify(corps), keepalive: !!garder }); }
  catch { throw Object.assign(new Error('Pas de connexion internet.'), { code: 0 }); }
  /* l'heure du serveur fait foi pour la limite quotidienne */
  const h = Date.parse(r.headers.get('date')); if (h) window.decalage = Math.abs(h - Date.now()) > 120000 ? h - Date.now() : 0;
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw Object.assign(new Error((d && d.erreur) || 'Le service est momentanément indisponible.'), { code: r.status });
  return d;
}
let td;const dire = (x) => { const d = $('cdi'); d.textContent = x; d.hidden = false; clearTimeout(td); td = setTimeout(() => { d.hidden = true; }, 3500); };
/* ---------- boutons du menu et de la pause ---------- */
function boutons() {
  for (const s of ['m', 'p']) {
    $('cb' + s).textContent = moi ? 'Mon compte : ' + moi.pseudo : 'Se connecter ou créer un compte';
    $('cc' + s).hidden = $('cd' + s).hidden = $('cr' + s).hidden = !moi; $('cb' + s).hidden = !dispo;
  }
}
const ferme = () => { $('cpt').hidden = true; mode = ''; };
function vue(html) { $('cpc').innerHTML = html; $('cpt').hidden = false; $('cpt').scrollTop = 0; }
const champ = (id, lib, type, auto, val = '', plus = '') => `<label for="${id}">${lib}</label><input id="${id}" name="${id}" type="${type}" autocomplete="${auto}" value="${esc(val)}" ${plus}>`;
const pied = (a, t) => `<button type="button" class="lien" data-v="${a}">${t}</button>`;
/* ---------- choix de la région et de la commune ---------- */
const com = {};
const fondCarte = async () => (fond ??= await (await fetch('carte.json')).json());
const listeCom = async (r) => (com[r] ??= await (await fetch('communes/' + r + '.json')).json());
const blocLieu = () => `<label for="creg">Région</label><select id="creg"><option value="">Choisir…</option></select>
<label for="ccom">Commune</label><input id="ccom" type="text" autocomplete="off" placeholder="Tapez les premières lettres" value="${esc(lieu.nom)}" disabled><div id="csug" role="listbox"></div>
<p class="note">Cette commune sera vue par les autres joueurs. Elle n’a pas besoin d’être la vôtre.</p>
<label class="case"><input id="cvis" type="checkbox" ${!moi || moi.visible ? 'checked' : ''}> Afficher ma ferme sur la carte et dans le classement</label>`;
async function branchLieu() {
  const s = $('creg'), i = $('ccom'), g = $('csug');
  try { (await fondCarte()).r.slice().sort((a, b) => a.n.localeCompare(b.n, 'fr')).forEach((r) => s.add(new Option(r.n, r.c))); } catch { return erreur('La carte n’a pas pu être chargée. Vérifiez votre connexion.'); }
  s.value = lieu.region; i.disabled = !lieu.region;
  s.onchange = () => { lieu = { region: s.value, commune: '', nom: '' }; i.value = ''; i.disabled = !s.value; g.innerHTML = ''; if (s.value) listeCom(s.value).catch(() => {}); };
  i.oninput = async () => {
    lieu.commune = ''; const t = sans(i.value); if (t.length < 2) { g.innerHTML = ''; return; }
    let l; try { l = await listeCom(lieu.region); } catch { return erreur('La liste des communes n’a pas pu être chargée.'); }
    if (sans(i.value) !== t) return;
    const a = []; for (const c of l) { const n = sans(c[1]); const p = n.startsWith(t) ? 0 : (' ' + n).includes(' ' + t) ? 1 : 9; if (p < 9) a.push([p, n.length, c]); }
    a.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    g.innerHTML = a.slice(0, 7).map(([, , c]) => `<button type="button" role="option" data-c="${c[0]}" data-n="${esc(c[1])}">${esc(c[1])} (${c[2]})</button>`).join('') || '<p class="note">Aucune commune trouvée dans cette région.</p>';
  };
  g.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; lieu.commune = b.dataset.c; lieu.nom = i.value = b.dataset.n; g.innerHTML = ''; };
}
/* ---------- écrans ---------- */
const erreur = (t) => { const e = $('cerr'); if (e) { e.textContent = t; e.hidden = !t; } };
const E = {
  connexion: () => vue(`<h2>Connexion</h2><form>${champ('cmail', 'Adresse mail', 'email', 'email')}${champ('cmdp', 'Mot de passe', 'password', 'current-password')}<p id="cerr" role="alert" hidden></p><button class="big">Se connecter</button></form>${pied('inscription', 'Créer un compte')}${pied('oubli', 'Mot de passe oublié')}${pied('', 'Fermer')}`),
  inscription: () => { lieu = { region: '', commune: '', nom: '' }; vue(`<h2>Créer un compte</h2><form>${champ('cmail', 'Adresse mail', 'email', 'email')}${champ('cmdp', 'Mot de passe, 10 caractères minimum', 'password', 'new-password')}${champ('cpse', 'Pseudo', 'text', 'nickname', '', 'maxlength="20"')}${champ('cfer', 'Nom de la ferme', 'text', 'off', '', 'maxlength="30"')}${blocLieu()}<p class="note">Votre adresse mail sert seulement à vous connecter et n’est jamais montrée. Vous pouvez supprimer votre compte à tout moment. Avant 15 ans, demandez à un parent. <button type="button" class="lien" data-page="vie-privee">Lire la page Vie privée</button></p><p id="cerr" role="alert" hidden></p><button class="big">Créer mon compte</button></form>${pied('connexion', 'J’ai déjà un compte')}${pied('', 'Fermer')}`); branchLieu(); },
  oubli: () => vue(`<h2>Mot de passe oublié</h2><p>Utilisez le code de secours affiché à la création de votre compte.</p><form>${champ('cmail', 'Adresse mail', 'email', 'email')}${champ('ccod', 'Code de secours', 'text', 'off', '', 'placeholder="XXXX-XXXX-XXXX-XXXX" autocapitalize="characters"')}${champ('cmdp', 'Nouveau mot de passe, 10 caractères minimum', 'password', 'new-password')}<p id="cerr" role="alert" hidden></p><button class="big">Changer le mot de passe</button></form>${pied('connexion', 'Retour')}`),
  compte: () => { lieu = { region: moi.region, commune: moi.commune, nom: moi.communeNom }; vue(`<h2>Mon compte</h2><p class="note">${esc(moi.mail)}<br><span id="cetat"></span></p><form>${champ('cpse', 'Pseudo', 'text', 'nickname', moi.pseudo, 'maxlength="20"')}${champ('cfer', 'Nom de la ferme', 'text', 'off', moi.ferme, 'maxlength="30"')}${blocLieu()}<p id="cerr" role="alert" hidden></p><button class="big">Enregistrer</button></form><button class="big low" type="button" data-v="sortir">Se déconnecter</button>${pied('supprimer', 'Supprimer mon compte')}${pied('', 'Fermer')}`); etat(); branchLieu(); },
  supprimer: () => vue(`<h2>Supprimer le compte</h2><p>Votre compte, votre ferme en ligne et votre place sur la carte seront effacés pour toujours.</p><form>${champ('cmdp', 'Votre mot de passe', 'password', 'current-password')}<p id="cerr" role="alert" hidden></p><button class="big rouge">Supprimer définitivement</button></form>${pied('compte', 'Annuler')}`),
};
const etat = () => { const e = $('cetat'); if (e) e.textContent = conflit ? 'Sauvegarde en pause : la ferme a changé ailleurs.' : dernier ? 'Ferme sauvegardée en ligne à ' + new Date(dernier).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'La ferme sera sauvegardée en ligne pendant la partie.'; };
function aller(m) { if (!m) return ferme(); mode = m; E[m](); }
function choix(titre, texte, a, b) { return new Promise((ok) => { mode = 'choix'; vue(`<h2>${titre}</h2><p>${texte}</p><button class="big" type="button" id="ch1">${a}</button><button class="big low" type="button" id="ch2">${b}</button>`); $('ch1').onclick = () => { ferme(); ok(1); }; $('ch2').onclick = () => { ferme(); ok(2); }; }); }
const montrerCode = (c) => new Promise((ok) => { mode = 'code'; vue(`<h2>Votre code de secours</h2><p>Notez-le ou faites une capture d’écran. C’est le seul moyen de retrouver votre compte si vous oubliez le mot de passe. Il ne sera plus affiché.</p><p class="code">${c}</p><button class="big" type="button" id="ch1">C’est noté</button>`); $('ch1').onclick = () => { ferme(); ok(); }; });
/* ---------- rattacher la ferme au compte ---------- */
const resume = (t) => { try { const s = JSON.parse(t); return `jour ${Math.floor(s.t / 22) + 1}, ${Math.round(s.ar).toLocaleString('fr-FR')} €`; } catch { return ''; } };
const lireAutres = () => { try { const l = JSON.parse(lire(AUT)); return Array.isArray(l) ? l : []; } catch { return []; } };
function charger(f) { ecrire(CLE, JSON.stringify(f.data)); if (Array.isArray(f.autres)) { ecrire(AUT, JSON.stringify(f.autres)); ecrire(MAJ, null); } version = f.version; conflit = false; jeu.accueil(); }
async function rattacher() {
  const lien = lire(LIEN), local = lire(CLE), { ferme: f } = await api('ferme');
  if (!jeu.demo) jeu.save();
  const ici = lire(CLE) || local;
  if (f && ici && lien !== moi.id) {
    const c = await choix('Deux fermes trouvées', `Votre compte contient une ferme (${resume(JSON.stringify(f.data))}) et cet appareil en contient une autre (${resume(ici)}). Laquelle ouvrir ? L’autre restera dans la liste de vos fermes.`, 'Celle du compte', 'Celle de cet appareil');
    /* rien n'est perdu : toutes les fermes des deux côtés sont réunies */
    const la = JSON.parse(ici); for (const s of [f.data, la]) s.fid ??= jeu.ident();
    const [ouverte, autre] = c === 1 ? [f.data, la] : [la, f.data], vus = new Set([ouverte.fid]);
    const reste = [autre, ...(f.autres || []), ...lireAutres()].filter((s) => s && !vus.has(s.fid ??= jeu.ident()) && vus.add(s.fid)).slice(0, 7);
    version = f.version; ecrire(CLE, JSON.stringify(ouverte)); ecrire(AUT, JSON.stringify(reste)); ecrire(MAJ, jeu.ident()); jeu.accueil();
  } else if (f && !ici) charger(f);
  else if (f) { const v = +lire(LIEN + '-v') || 0; if (v === f.version) version = v; else { const c = await choix('Ferme modifiée ailleurs', `La ferme de votre compte (${resume(JSON.stringify(f.data))}) est différente de celle de cet appareil (${resume(ici)}). Laquelle garder ?`, 'Celle du compte', 'Celle de cet appareil'); version = f.version; if (c === 1) charger(f); else ecrire(MAJ, jeu.ident()); } }
  else { version = 0; if (ici) ecrire(MAJ, jeu.ident()); if (!ici) { ecrire(LIEN, moi.id); ecrire(LIEN + '-v', 0); conflit = false; listeEta(); return jeu.installer(); } }
  ecrire(LIEN, moi.id); ecrire(LIEN + '-v', version); conflit = false; await envoyer(true); listeEta();
}
async function envoyer(force, garder) {
  if (!moi || envoi || conflit) return; const t = lire(CLE); if (!t || (!force && Date.now() - dernier < 30000)) return;
  envoi = true; const maj = lire(MAJ);
  try { const r = await api('ferme', 'PUT', { data: JSON.parse(t), version, ...(maj ? { autres: lireAutres() } : {}) }, garder && !maj); version = r.version; if (maj && lire(MAJ) === maj) ecrire(MAJ, null); dernier = Date.now(); ecrire(LIEN + '-v', version); }
  catch (e) { if (e.code === 401) { moi = null; boutons(); dire('Session expirée : reconnectez-vous pour sauvegarder en ligne'); } else if (e.code === 409) { conflit = true; dire('Ferme modifiée sur un autre appareil : ouvrez « Mon compte »'); } }
  finally { envoi = false; etat(); }
}
/* ---------- ETA entre joueurs : annuaire, chantiers confiés, paiements reçus ---------- */
async function listeEta() { if (!moi) return; try { window.etaEnLigne = (await api('eta')).eta.map((e) => ({ id: e.id, n: e.ferme, l: `ETA de ${e.pseudo}, ${e.commune} (${e.departement})`, t: e.tarif })); } catch {} }
window.confierEta = async (id, op, ha) => { try { await api('eta', 'POST', { action: 'confier', eta: id, op, ha }); } catch (e) { dire('Chantier fait, mais l’ETA n’a pas été payée : ' + e.message); } };
async function encaisser() { if (!moi || jeu.demo || document.hidden) return; try { const r = await api('eta', 'POST', { action: 'encaisser' }); if (r.recus.length) jeu.crediter(r.recus); } catch {} }
setInterval(encaisser, 60000); setInterval(listeEta, 300000); $('cont').addEventListener('click', () => setTimeout(encaisser, 1500));
/* ---------- cours communs : le jeu note ses ventes dans S.vt, elles partent ici et le nouveau cours revient ---------- */
let coursLe = 0, occupeC = false;
async function cours(force) {
  if (!moi || jeu.demo || document.hidden || occupeC) return; const s = jeu.S, vt = s.vt || {}, n = Object.keys(vt).length;
  if (!force && Date.now() - coursLe < (n ? 8000 : 120000)) return;
  occupeC = true; coursLe = Date.now(); s.vt = {};
  try { jeu.coursJ((n ? await api('cours', 'POST', { ventes: vt }) : await api('cours')).cours); }
  catch (e) { if (!(e.code >= 400 && e.code < 500 && e.code !== 401)) for (const k in vt) s.vt[k] = (s.vt[k] || 0) + vt[k]; }
  finally { occupeC = false; }
}
/* ---------- coopérative : état du groupe, et ristourne des semaines finies ---------- */
let coopLe = 0, occupeP = false;
async function coop(force, corps) {
  if (!moi || jeu.demo || document.hidden || occupeP || (!force && Date.now() - coopLe < 180000)) return; occupeP = true; coopLe = Date.now();
  try {
    window.COOP = corps ? await api('coop', 'POST', corps) : await api('coop');
    if (window.COOP.ristournes && !jeu.demo) { const r = await api('coop', 'POST', { action: 'toucher' }); window.COOP.ristournes = 0; jeu.ristourneC(r.ristournes); }
  } catch (e) { if (corps) dire(e.message); } finally { occupeP = false; jeu.panel(); }
}
window.coopVoir = () => { if (Date.now() - coopLe > 15000) coop(true); }; window.coopAgir = (c) => coop(true, c);
setInterval(coop, 9000);
/* ---------- épis : missions du jour envoyées au serveur, et prix des semaines finies ---------- */
let epiLe = 0, occupeG = false;
async function epis(force) {
  const s = jeu.S; if (!moi || jeu.demo || !s || document.hidden || occupeG) return; const at = s.epA || [];
  if (!force && !at.length && Date.now() - epiLe < 180000 || Date.now() - epiLe < 5000) return; occupeG = true; epiLe = Date.now();
  try {
    let d = null;
    while (at.length) {
      const [jour, i] = at[0];
      try { d = await api('epis', 'POST', { action: 'gagner', jour, i }); } catch (e) { if (!(e.code >= 400 && e.code < 500 && e.code !== 401 && e.code !== 429)) throw e; }
      at.shift(); if (d?.tout && jeu.S === s) jeu.toast('Toutes les missions du jour : +' + d.tout + ' épis de bonus');
    }
    window.EPI = d || await api('epis');
    if (window.EPI.prix && jeu.S === s && !jeu.demo) { const r = await api('epis', 'POST', { action: 'toucher' }); window.EPI.prix = 0; jeu.prixE(r.prix); }
  } catch {} finally { occupeG = false; jeu.panel(); }
}
window.episVoir = () => { if (Date.now() - epiLe > 15000) epis(true); }; window.classementEpis = () => classement('epis', 'france');
setInterval(epis, 3000);
window.coursVoir = () => { if (Date.now() - coursLe > 15000) cours(true); };
setInterval(cours, 4000);
/* ---------- entraide : chantiers proposés à tous et lots de paille ou de foin ---------- */
let vueLe = 0, vues = new Set(), premier = true, occupeE = false;
async function veille(force) {
  if (!moi || jeu.demo || document.hidden || occupeE || (!force && Date.now() - vueLe < 30000)) return;
  occupeE = true; const debut = vueLe = Date.now();
  try {
    const d = window.ER = await api('entraide'); if (jeu.demo) return;
    const n = d.annonces.filter((a) => !vues.has(a.id)); if (n.length && !premier) jeu.toast(`${n[0].ferme} cherche un agriculteur : ${jeu.OP[n[0].op].n.toLowerCase()}, ${n[0].montant} €`);
    for (const a of d.annonces) vues.add(a.id); premier = false; jeu.suiviAt(d.miennes, debut);
    for (const id of (jeu.S.du || []).slice()) await window.entraide.terminer(id);
    if (d.meslots.some((l) => l.vendu)) { const r = await api('entraide', 'POST', { action: 'toucher' }); jeu.ventesJ(r.ventes); }
    if (d.mesmat.some((m) => m.vendu)) { const r = await api('entraide', 'POST', { action: 'touchermat' }); jeu.ventesMat(r.ventes); }
  } catch {} finally { occupeE = false; }
}
const agir = async (corps) => { try { const r = await api('entraide', 'POST', corps); setTimeout(() => veille(true), 300); return r; } catch (e) { dire(e.message); setTimeout(() => veille(true), 300); return null; } };
window.entraide = {
  on: () => !!moi, voir: () => { if (Date.now() - vueLe > 6000) veille(true); }, annoncer: (op, ha, cu) => agir({ action: 'annoncer', op, ha, cu }), annuler: (id) => agir({ action: 'annuler', id }), prendre: (id) => agir({ action: 'prendre', id }), rendre: (id) => agir({ action: 'rendre', id }),
  terminer: async (id) => {
    /* sans réseau, le paiement reste dû et sera redemandé */
    const s = jeu.S, clos = () => { s.du = (s.du || []).filter((x) => x !== id); };
    try { const r = await api('entraide', 'POST', { action: 'terminer', id }); clos(); if (!jeu.demo && jeu.S === s) jeu.payeJ(r); } catch (e) { if (e.code >= 400 && e.code < 500 && e.code !== 401) clos(); dire(e.message); }
  }, vendre: (k, n, px) => agir({ action: 'vendre', k, n, px }), retirer: (id) => agir({ action: 'retirer', id }), acheter: (id) => agir({ action: 'acheter', id }),
  vendremat: (m) => agir({ action: 'vendremat', ...m }), retirermat: (id) => agir({ action: 'retirermat', id }), achetermat: (id) => agir({ action: 'achetermat', id }),
};
setInterval(veille, 10000);
window.fermeSauvee = () => envoyer(false); window.fermeChangee = () => envoyer(true);
document.addEventListener('visibilitychange', () => { if (document.hidden && Date.now() - dernier > 3000) envoyer(true, true); });
/* ---------- actions ---------- */
$('cpc').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const b = ev.target.querySelector('.big'), v = (i) => ($(i) ? $(i).value : ''); if (b.disabled) return; erreur('');
  if ((mode === 'inscription' || mode === 'compte') && !lieu.commune) return erreur('Choisissez une région, puis une commune dans la liste.');
  const commun = { pseudo: v('cpse'), ferme: v('cfer'), region: lieu.region, commune: lieu.commune, visible: $('cvis') ? $('cvis').checked : true }; b.disabled = true; const m = mode;
  try {
    if (m === 'supprimer') { await api('compte', 'POST', { action: 'supprimer', mdp: v('cmdp') }); moi = null; version = 0; jeu.coursJ(null); window.COOP = null; ecrire(LIEN, null); ecrire(LIEN + '-v', null); boutons(); ferme(); dire('Compte supprimé'); return; }
    const r = await api('compte', 'POST', m === 'connexion' ? { action: m, mail: v('cmail'), mdp: v('cmdp') } : m === 'inscription' ? { action: m, mail: v('cmail'), mdp: v('cmdp'), ...commun } : m === 'oubli' ? { action: m, mail: v('cmail'), code: v('ccod'), mdp: v('cmdp') } : { action: 'modifier', ...commun });
    moi = r.joueur; boutons(); if (r.secours) await montrerCode(r.secours); else ferme();
    if (m !== 'compte') await rattacher(); else dire('Compte mis à jour');
  } catch (e) { if (mode === m) erreur(e.message); else dire(e.message); } finally { b.disabled = false; }
});
$('cpc').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-v]'); if (!b) return; if (b.dataset.v !== 'sortir') return aller(b.dataset.v);
  b.disabled = true; const t = await sortir(); b.disabled = false; if (t) erreur(t);
});
/* déconnexion : la ferme est d'abord sauvegardée en ligne, puis retirée de l'appareil ; renvoie le texte de l'erreur, ou rien */
async function sortir() {
  if (!jeu.demo) jeu.save();
  for (let i = 0; envoi && i < 40; i++) await new Promise((r) => setTimeout(r, 250));
  const debut = Date.now(); await envoyer(true);
  if (!conflit && dernier < debut && lire(CLE)) return 'La ferme n’a pas pu être sauvegardée en ligne. Réessayez avec du réseau avant de vous déconnecter.';
  try { await api('compte', 'POST', { action: 'deconnexion' }); } catch (x) { return x.message; }
  moi = null; version = 0; dernier = 0; window.etaEnLigne = []; jeu.coursJ(null); coursLe = 0; window.COOP = null; coopLe = 0; for (const k of [LIEN, LIEN + '-v', CLE, AUT, MAJ]) ecrire(k, null); ferme(); boutons(); jeu.accueil(); dire('Vous êtes déconnecté'); return '';
}
async function quitterCompte() {
  const c = await choix('Se déconnecter ?', conflit ? 'Attention : la ferme a changé sur un autre appareil. Ce que vous avez fait ici depuis ne sera pas gardé.' : 'Vos fermes restent sauvegardées dans votre compte. Vous les retrouverez en vous reconnectant.', 'Se déconnecter', 'Rester connecté');
  if (c !== 1) return; const t = await sortir(); if (t) dire(t);
}
const compteOuCo = async () => { if (!moi) return aller('connexion'); if (conflit) { try { await rattacher(); } catch (e) { dire(e.message); } return; } aller('compte'); };
for (const s of ['m', 'p']) { $('cb' + s).onclick = compteOuCo; $('cc' + s).onclick = () => carte(); $('cd' + s).onclick = quitterCompte; $('cr' + s).onclick = () => classement(); }
const paysDe = (f) => f.pays && f.pays !== 'fr' && jeu.PAYS[f.pays] ? ', ferme : ' + jeu.PAYS[f.pays].n : '';
/* ---------- carte de France ---------- */
let L = [], reg = '', choisi = null;
const merc = (la) => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) * 180 / Math.PI;
async function carte() {
  $('car').hidden = false; $('cart').textContent = 'Chargement…'; $('carl').innerHTML = '';
  try { const [f, d] = await Promise.all([fondCarte(), api('carte')]); fond = f; L = d.fermes; } catch (e) { $('cart').textContent = e.message; return; }
  const par = {}; for (const f of L) { const r = fond.r.find((x) => x.c === f.region); if (!r) continue; const k = f.lon + ',' + f.lat, n = (par[k] = (par[k] || 0) + 1) - 1, a = n * 2.4, e = n ? 15 + n * 2.5 : 0; f.x = f.lon * r.t[0] + r.t[1]; f.y = -merc(f.lat) * r.t[0] + r.t[2]; f.dx = Math.cos(a) * e; f.dy = Math.sin(a) * e; }
  dessiner(reg = '');
}
const boiteDe = (c) => { if (!c) return [0, 0, fond.w, fond.h]; const r = fond.r.find((x) => x.c === c); if (r.b) return r.b; const b = $('cars').querySelector(`[data-r="${c}"]`).getBBox(); return [b.x - 20, b.y - 20, b.width + 40, b.height + 40]; };
function dessiner(c) {
  const s = $('cars');
  if (!s.firstChild) s.innerHTML = fond.r.map((r) => (r.b ? `<rect x="${r.b[0]}" y="${r.b[1]}" width="${r.b[2]}" height="${r.b[3]}" rx="8" class="ins"/>` : '') + `<path d="${r.d}" data-r="${r.c}"/>`).join('') + '<g id="carp"></g>';
  reg = c; const b = boiteDe(c); s.setAttribute('viewBox', b.join(' ')); const e = Math.max(b[2] / (s.clientWidth || 360), b[3] / (s.clientHeight || 400));
  for (const p of s.querySelectorAll('path[data-r]')) p.setAttribute('class', p.dataset.r === c ? 'on' : '');
  $('carp').innerHTML = L.map((f, i) => [f, i]).reverse().map(([f, i]) => `<g transform="translate(${f.x} ${f.y}) scale(${e}) translate(${f.dx} ${f.dy})" data-i="${i}" class="${f.moi ? 'moi' : ''}${choisi === i ? ' ch' : ''}"><circle r="15" cy="-12" fill="transparent"/><path d="M0 0-9-10v-11L0-28l9 7v11z"/><path class="po" d="M-3.500-11v-7h7v7z"/></g>`).join('');
  const l = c ? L.filter((f) => f.region === c) : L, n = l.length, nom = c ? fond.r.find((r) => r.c === c).n : 'France';
  $('cart').textContent = `${nom} : ${n} ferme${n > 1 ? 's' : ''}`; $('carr').hidden = !c;
  $('carl').innerHTML = l.slice(0, 60).map((f) => `<button type="button" class="row ${choisi === L.indexOf(f) ? 'sel' : ''}" data-i="${L.indexOf(f)}"><div><b>${esc(f.ferme)}${f.moi ? ' (ma ferme)' : ''}${f.eta ? ', ETA' : ''}</b><small>${esc(f.pseudo)}, ${esc(f.commune)} (${esc(f.departement)})${paysDe(f)}</small><small>${f.ha == null ? 'vient de s’installer' : `${f.ha.toFixed(1).replace('.', ',')} ha, ${f.parcelles} parcelle${f.parcelles > 1 ? 's' : ''}${f.vaches ? ', ' + f.vaches + ' vaches' : ''}, jour ${f.jour}`}</small></div></button>`).join('') || '<p>Aucune ferme ici pour le moment.</p>';
}
const montrer = (i) => { choisi = i; dessiner(L[i].region); const b = $('carl').querySelector(`[data-i="${i}"]`); if (b) b.scrollIntoView({ block: 'nearest' }); };
$('cars').addEventListener('click', (e) => { const g = e.target.closest('[data-i]'); if (g) return montrer(+g.dataset.i); const p = e.target.closest('[data-r]'); choisi = null; dessiner(p && p.dataset.r !== reg ? p.dataset.r : ''); });
$('carl').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) montrer(+b.dataset.i); });
$('carr').onclick = () => { choisi = null; dessiner(''); }; $('carx').onclick = () => { $('car').hidden = true; };
/* ---------- classement ---------- */
let clPar = 'epis', clZone = 'france', clNum = 0;
const nombre = (n) => Math.round(n).toLocaleString('fr-FR'), valeurCl = (f) => clPar === 'epis' ? nombre(f.epis) + ' épis' : clPar === 'niveau' ? 'Niveau ' + f.niveau : clPar === 'recolte' ? nombre(f.recolte) + ' t' : f.ha.toFixed(1).replace('.', ',') + ' ha';
let clGains = [];
const ligneCl = (f) => `<div class="row ${f.moi ? 'moi' : ''}"><span class="ra r${f.rang}">${f.rang}</span><div><b>${esc(f.ferme)}${f.moi ? ' (ma ferme)' : ''}</b><small>${esc(f.pseudo)}, ${esc(f.commune)} (${esc(f.departement)})${paysDe(f)}${clPar === 'niveau' ? '<br><b>' + jeu.titre(f.niveau) + '</b>' : ''}${clPar === 'epis' && clZone === 'france' && f.rang <= 10 ? '<br><b>gagne ' + nombre(clGains[f.rang - 1]) + ' €</b>' : ''}</small></div><span class="va">${valeurCl(f)}</span></div>`;
async function classement(par = clPar, zone = clZone) {
  const ouvert = !$('clt').hidden, num = ++clNum; clPar = par; clZone = zone; $('clt').hidden = false;
  for (const b of $('clp').children) b.className = b.dataset.par === par ? 'on' : ''; for (const b of $('clz').children) b.className = b.dataset.zone === zone ? 'on' : '';
  $('clm').innerHTML = ''; $('cll').innerHTML = '<p>Chargement…</p>';
  try {
    if (!ouvert) { if (!jeu.demo) jeu.save(); await envoyer(true); }
    const d = await api(`classement?par=${par}&zone=${zone}`); if (num !== clNum) return;
    clGains = d.gains || [];
    const m = d.fermes.find((f) => f.moi), haut = d.fermes.filter((f, i) => i < 50);
    $('cll').innerHTML = (par === 'epis' ? `<p>${d.visible ? 'Chaque mission du jour rapporte des épis. Lundi, les dix premières fermes de France gagnent des euros du jeu. À égalité, la première arrivée à son total passe devant.' : 'Votre ferme est masquée : elle ne participe pas au classement. Cochez « Afficher ma ferme » dans Mon compte.'}</p>` : '') + (haut.map(ligneCl).join('') || `<p>${par === 'epis' ? 'Personne n’a encore d’épi cette semaine. La première place est à prendre.' : 'Aucune ferme classée pour le moment.'}</p>`) + (d.avant?.length ? '<h3>Semaine dernière</h3>' + d.avant.map((f) => `<div class="row ${f.moi ? 'moi' : ''}"><span class="ra r${f.rang}">${f.rang}</span><div><b>${esc(f.ferme)}</b><small>${nombre(f.epis)} épis</small></div><span class="va">${nombre(f.euros)} €</span></div>`).join('') : ''); $('cll').scrollTop = 0;
    if (m) $('clm').innerHTML = `<b>Vous êtes ${m.rang === 1 ? '1er' : m.rang + 'e'} sur ${nombre(d.total)} ferme${d.total > 1 ? 's' : ''}</b>` + (haut.includes(m) ? '' : ligneCl(m));
  } catch (e) { if (num === clNum) $('cll').innerHTML = `<p>${esc(e.message)}</p>`; }
}
$('clp').onclick = (e) => { const b = e.target.closest('button'); if (b) classement(b.dataset.par, clZone); }; $('clz').onclick = (e) => { const b = e.target.closest('button'); if (b) classement(clPar, b.dataset.zone); };
$('clx').onclick = () => { clNum++; $('clt').hidden = true; };
/* ---------- pages : nouveautés, crédits, vie privée ---------- */
const VERSION = '3.2', VU = 'plein-champ-version';
function page(nom) {
  const a = document.querySelector(`#pgb [data-pg="${nom}"]`); if (!a) return;
  for (const x of document.querySelectorAll('#pgb article')) x.hidden = x !== a;
  $('pgt').textContent = a.dataset.t; $('pge').hidden = false; $('pgb').scrollTop = 0; $('pge1').hidden = !moi;
  if (nom === 'nouveautes') { ecrire(VU, VERSION); for (const b of document.querySelectorAll('.pgl .neuf')) b.classList.remove('neuf'); }
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b) page(b.dataset.page); });
$('pgx').onclick = () => { $('pge').hidden = true; if (location.hash) history.replaceState(null, '', location.pathname); };
if (lire(VU) !== VERSION) for (const b of document.querySelectorAll('[data-page="nouveautes"]')) b.classList.add('neuf');
const ancre = () => page(location.hash.slice(1).replace(/[^a-z-]/g, '')); addEventListener('hashchange', ancre); ancre();
$('pge1').onclick = async () => {
  $('pge1').disabled = true;
  try { if (!jeu.demo) jeu.save(); await envoyer(true); const d = await api('compte', 'POST', { action: 'exporter' }), l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); l.download = 'graine-de-paysan-mes-donnees.json'; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5000); dire('Fichier téléchargé'); }
  catch (e) { dire(e.message); } finally { $('pge1').disabled = false; }
};
/* ---------- démarrage ---------- */
boutons();
api('compte').then(async (r) => { moi = r.joueur; boutons(); if (moi && jeu.demo) await rattacher(); }).catch((e) => { dispo = e.code === 0 || e.code === 500; if (e.code === 0) dispo = true; if (e.code === 503 || e.code === 404) dispo = false; boutons(); });
}
