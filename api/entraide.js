/* Entraide entre joueurs : chantiers proposés à tous, et lots de paille ou de foin. Les prix des chantiers sont toujours calculés ici. */
const { q, Erreur, route, limite, joueur } = require('./_commun');
/* même barème que le jeu ; un chantier fait par un joueur coûte 45 % du prix de l'ETA du canton */
const TAR = { labour: 220, dech: 110, herse: 130, vibro: 100, semis: 150, roule: 50, engrais: 50, lisier: 90, traite: 50, bine: 120, etrille: 60, tour: 20, irrigue: 70, moisson: 320, arrache: 700, ensile: 450, fauche: 80, fane: 50, andaine: 50, presse: 130, fumier: 160 };
const CULT = ['ble', 'orge', 'colza', 'mais', 'tour', 'bett', 'pdt', 'herbe', 'soja', 'riz', 'mil', 'ara'], PRIX = { pai: [20, 75], foi: [25, 95] };
/* matériel d'occasion : prix neufs et marques du jeu ; le prix de vente est toujours calculé ici, un peu au-dessus de la reprise du concessionnaire */
const NEUF = { t1: 13500, t2: 26000, t3: 54500, t4: 46000, t5: 92000, t6: 148000, te: 11500, be6: 2200, be12: 3900, be1: 4500, be18: 7800, be2: 12000, ca1: 36000, ca2: 64000, rem1: 9500, rem2: 21000, qu: 4000, ch1: 5000, ch2: 13000, de1: 10000, he1: 4000, he2: 11500, vi1: 6500, ro1: 4500, se1: 7000, se2: 18500, mo1: 9500, pl1: 10000, ep1: 4500, fu1: 8000, li1: 12000, li2: 36000, pu1: 7000, ir1: 9000, bi1: 5500, et1: 4000, m1: 33000, m2: 86500, en1: 44500, ar1: 42000, fa1: 5000, fn1: 4500, an1: 4500, pr1: 8500 }, MARQUE = [1, 0.85, 1.2, 1.25], NIVEAU = [1.05, 1.1, 1.15];
const prixMat = (k, mq, us, ag, nv) => Math.round(Math.round(NEUF[k] * MARQUE[mq] / 100) * 100 * 0.7 * (1 - us * 0.0022) / (1 + ag * 0.003) * NIVEAU[nv] / 10) * 10;
const num = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) throw new Erreur(400, 'Demande refusée.'); return n; };
/* une annonce est ouverte tant que personne ne l'a prise, ou si le preneur n'a rien rendu en 30 minutes */
const OUVERTE = `not a.annulee and a.faite is null and a.cree>now()-interval '2 days' and (a.preneur is null or a.prise<now()-interval '30 minutes')`;

module.exports = route(async (req, res, c) => {
  const j = await joueur(req);
  if (req.method === 'GET') {
    await q(`update joueurs set vu=now() where id=$1`, [j.id]);
    const [[n], annonces, miennes, lots, meslots, materiels, mesmat] = await Promise.all([
      q(`select count(*)::int n from joueurs where vu>now()-interval '3 minutes' and id<>$1`, [j.id]),
      q(`select a.id::int,a.op,a.ha,a.cu,a.montant,j.ferme,j.commune_nom commune from annonces a join joueurs j on j.id=a.client where a.client<>$1 and ${OUVERTE} order by (j.lon-$2)*(j.lon-$2)*.45+(j.lat-$3)*(j.lat-$3),a.cree limit 15`, [j.id, j.lon, j.lat]),
      q(`select a.id::int,case when a.faite is not null then 'faite' when a.annulee or a.cree<=now()-interval '2 days' and a.preneur is null then 'annulee' when a.preneur is not null and a.prise>=now()-interval '30 minutes' then 'prise' else 'ouverte' end etat,p.ferme par from annonces a left join joueurs p on p.id=a.preneur where a.client=$1 and a.cree>now()-interval '7 days'`, [j.id]),
      q(`select l.id::int,l.k,l.n,l.px,j.ferme,j.commune_nom commune from lots l join joueurs j on j.id=l.vendeur where l.acheteur is null and l.vendeur<>$1 order by l.px,l.cree limit 20`, [j.id]),
      q(`select id::int,k,n,px,acheteur is not null vendu from lots where vendeur=$1 and not paye order by cree`, [j.id]),
      q(`select m.id::int,m.k,m.mq,m.us,m.ag,m.px,j.ferme,j.commune_nom commune from materiels m join joueurs j on j.id=m.vendeur where m.acheteur is null and m.vendeur<>$1 order by m.cree desc limit 40`, [j.id]),
      q(`select id::int,k,mq,us,ag,px,acheteur is not null vendu from materiels where vendeur=$1 and not paye order by cree`, [j.id]),
    ]);
    return { connectes: n.n, annonces, miennes, lots, meslots, materiels, mesmat };
  }
  if (req.method !== 'POST') throw new Erreur(405, 'Requête refusée.');
  switch (c.action) {
    case 'annoncer': {
      const ha = Number(c.ha);
      if (!Object.hasOwn(TAR, c.op) || !(ha > 0 && ha <= 46) || (c.cu && !CULT.includes(c.cu))) throw new Erreur(400, 'Chantier refusé.');
      await limite('annoncer:' + j.id, 40, 1440);
      await q(`delete from annonces where cree<now()-interval '7 days'`);
      const [a] = await q(`insert into annonces(client,op,ha,cu,montant) select $1,$2,$3,$4,$5 where (select count(*) from annonces a where a.client=$1 and ${OUVERTE})<6 returning id::int,montant`, [j.id, c.op, ha, c.cu || null, Math.max(10, Math.round(TAR[c.op] * 1.1 * 0.45 * ha / 10) * 10)]);
      if (!a) throw new Erreur(409, 'Six demandes sont déjà en attente.');
      return a;
    }
    case 'annuler': {
      const [a] = await q(`update annonces a set annulee=true where a.id=$1 and a.client=$2 and not a.annulee and a.faite is null and (a.preneur is null or a.prise<now()-interval '30 minutes') returning a.id::int`, [num(c.id), j.id]);
      if (!a) throw new Erreur(409, 'Un joueur s’en occupe déjà.');
      return a;
    }
    case 'prendre': {
      await limite('prendre:' + j.id, 80, 1440);
      const [a] = await q(`update annonces a set preneur=$2,prise=now() from joueurs k where k.id=a.client and a.id=$1 and a.client<>$2 and ${OUVERTE}
        and (select count(*) from annonces b where b.preneur=$2 and b.faite is null and not b.annulee and b.prise>now()-interval '30 minutes')<2 returning a.id::int,a.op,a.ha,a.cu,a.montant,k.ferme`, [num(c.id), j.id]);
      if (!a) throw new Erreur(409, 'Ce chantier n’est plus libre, ou vous en avez déjà deux en cours.');
      return a;
    }
    case 'rendre': await q(`update annonces set preneur=null,prise=null where id=$1 and preneur=$2 and faite is null`, [num(c.id), j.id]); return {};
    case 'terminer': {
      const [a] = await q(`update annonces a set faite=now() from joueurs k where k.id=a.client and a.id=$1 and a.preneur=$2 and a.faite is null and not a.annulee and a.prise<now()-interval '8 seconds' returning a.montant,k.ferme`, [num(c.id), j.id]);
      if (!a) throw new Erreur(409, 'Trop tard : ce chantier a été repris par un autre joueur.');
      return a;
    }
    case 'vendre': {
      const n = num(c.n), px = num(c.px), b = Object.hasOwn(PRIX, c.k) && PRIX[c.k];
      if (!b || ![10, 20, 50].includes(n) || px < b[0] || px > b[1]) throw new Erreur(400, 'Lot refusé.');
      await limite('vendre:' + j.id, 60, 1440);
      const [l] = await q(`insert into lots(vendeur,k,n,px) select $1,$2,$3,$4 where (select count(*) from lots where vendeur=$1 and acheteur is null)<10 returning id::int`, [j.id, c.k, n, px]);
      if (!l) throw new Erreur(409, 'Dix lots sont déjà en vente.');
      return l;
    }
    case 'retirer': {
      const [l] = await q(`delete from lots where id=$1 and vendeur=$2 and acheteur is null returning k,n`, [num(c.id), j.id]);
      if (!l) throw new Erreur(409, 'Ce lot vient d’être vendu.');
      return l;
    }
    case 'acheter': {
      await limite('acheter:' + j.id, 80, 1440);
      const [l] = await q(`update lots set acheteur=$2 where id=$1 and acheteur is null and vendeur<>$2 returning k,n,px`, [num(c.id), j.id]);
      if (!l) throw new Erreur(409, 'Ce lot vient d’être vendu à un autre joueur.');
      return l;
    }
    case 'toucher': {
      const l = await q(`with v as (update lots set paye=true where vendeur=$1 and acheteur is not null and not paye returning k,n,px,acheteur) select v.k,v.n,v.px,j.ferme from v left join joueurs j on j.id=v.acheteur`, [j.id]);
      await q(`delete from lots where paye and cree<now()-interval '30 days'`);
      return { ventes: l };
    }
    case 'vendremat': {
      const { k, mq, us, ag, nv } = c;
      if (!Object.hasOwn(NEUF, k) || ![0, 1, 2, 3].includes(mq) || ![0, 1, 2].includes(nv) || typeof us !== 'number' || !(us >= 0 && us < 100) || typeof ag !== 'number' || !(ag >= us - 0.01 && ag < 1e5)) throw new Erreur(400, 'Engin refusé.');
      await limite('vendremat:' + j.id, 40, 1440);
      const [m] = await q(`insert into materiels(vendeur,k,mq,us,ag,px) select $1,$2,$3,$4,$5,$6 where (select count(*) from materiels where vendeur=$1 and acheteur is null)<6 returning id::int,px`, [j.id, k, mq, us, ag, prixMat(k, mq, us, ag, nv)]);
      if (!m) throw new Erreur(409, 'Six engins sont déjà en vente.');
      return m;
    }
    case 'retirermat': {
      const [m] = await q(`delete from materiels where id=$1 and vendeur=$2 and acheteur is null returning k,mq,us,ag`, [num(c.id), j.id]);
      if (!m) throw new Erreur(409, 'Cet engin vient d’être vendu.');
      return m;
    }
    case 'achetermat': {
      await limite('achetermat:' + j.id, 40, 1440);
      const [m] = await q(`update materiels set acheteur=$2 where id=$1 and acheteur is null and vendeur<>$2 returning k,mq,us,ag,px`, [num(c.id), j.id]);
      if (!m) throw new Erreur(409, 'Cet engin vient d’être vendu à un autre joueur.');
      return m;
    }
    case 'touchermat': {
      const l = await q(`with v as (update materiels set paye=true where vendeur=$1 and acheteur is not null and not paye returning k,mq,px,acheteur) select v.k,v.mq,v.px,j.ferme from v left join joueurs j on j.id=v.acheteur`, [j.id]);
      await q(`delete from materiels where paye and cree<now()-interval '30 days'`);
      return { ventes: l };
    }
    default: throw new Erreur(400, 'Requête refusée.');
  }
});
