# Plein Champ

Jeu agricole en 2D pour smartphone : parcelles, matériel, conduite automatique ou manuelle, élevage, énergies et coopérative. Il s'installe sur l'écran d'accueil et fonctionne hors connexion.

## Lancer en local

    python3 -m http.server 8000

Puis ouvrir http://localhost:8000. Aucune compilation ni dépendance.

## Fichiers

- `index.html` : écrans, panneaux et styles
- `jeu.js` : équilibrage (`CU` cultures, `M` matériel, `OP` opérations, `EN` énergies), règles, dessins et gestes
- `sw.js` : mode hors connexion
- `manifest.webmanifest` : nom, icônes, plein écran

## Publier une modification

Changer `VERSION` dans `sw.js` (`plein-champ-2`, `plein-champ-3`...), sinon les joueurs gardent l'ancienne version.

Polices Nunito et Lilita One sous licence libre, voir `LICENCE-polices.txt`.
