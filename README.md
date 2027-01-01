# Graine de Paysan

Jeu agricole en 2D pour smartphone : parcelles, matériel, conduite automatique ou manuelle, élevage, énergies et coopérative. Il s'installe sur l'écran d'accueil et fonctionne hors connexion.

## Lancer en local

    python3 -m http.server 8000

Puis ouvrir http://localhost:8000. Aucune compilation ni dépendance.

## Fichiers

- `index.html` : écrans, panneaux et styles
- `jeu.js` : équilibrage (`CU` cultures, `M` matériel, `OP` opérations, `EN` énergies), règles, dessins et gestes
- `sw.js` : mode hors connexion
- `manifest.webmanifest` : nom, icônes, plein écran
- `compte.js` : connexion, sauvegarde en ligne, carte de France
- `api/` : fonctions serveur Vercel (`compte`, `ferme`, `carte`, `eta`), code commun dans `_commun.js`
- `carte.json`, `communes/` : contours des régions et communes (INSEE et IGN, Licence Ouverte)

## Comptes et base de données

Les comptes utilisent une base PostgreSQL (Neon), lue dans la variable d'environnement `DATABASE_URL`, que Vercel remplit quand la base est reliée au projet. Les tables se créent seules au premier appel. Sans base, le jeu fonctionne et les boutons de compte restent masqués.

Mots de passe hachés avec scrypt, session en cookie HttpOnly, essais de connexion limités, adresse mail jamais envoyée aux autres joueurs. Sans service d'envoi de mails, un code de secours affiché à l'inscription permet de changer un mot de passe oublié.

Le serveur local Python suffit pour le jeu seul. Pour tester les comptes : `npx vercel dev`.

## Publier une modification

Changer `VERSION` dans `sw.js` (`plein-champ-4`, `plein-champ-5`...), sinon les joueurs gardent l'ancienne version.

Polices Nunito et Lilita One sous licence libre, voir `LICENCE-polices.txt`.
