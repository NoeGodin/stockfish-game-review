# stockfish-game-review

Extension Chrome : bilan gratuit de tes parties chess.com terminées, calculé par Stockfish directement dans ton navigateur.

> Projet non officiel, sans lien avec Chess.com.

## Version web (mobile)

https://noegodin.github.io/stockfish-game-review/ — colle le PGN de ta partie (sur chess.com : Partager → PGN → Copier).

## Installer l'extension

1. Télécharge le projet : bouton vert **Code** → **Download ZIP**, puis dézippe-le (ou `git clone`).
2. Ouvre `chrome://extensions` dans Chrome.
3. Active le **Mode développeur** (en haut à droite).
4. Clique **Charger l'extension non empaquetée** et choisis le dossier **`ext`**.

Garde ce dossier : si tu le supprimes, l'extension disparaît.

## Utiliser

Ouvre une partie terminée sur chess.com, clique **📊 Bilan gratuit** en bas à droite.

Raccourcis : ← → coups · ↑ ↓ début/fin · `B` voir le meilleur coup (puis ← → dans la suite, Échap pour revenir) · `M` cacher/montrer le meilleur coup · `F` retourner l'échiquier.

## Licence

GPL-3.0 (voir `LICENSE`). Inclut Stockfish.js (GPLv3), chess.js (BSD-2), pièces cburnett (CC BY-SA 3.0), ouvertures lichess (CC0).

## Développement

- `npm test` : tests, dont les parties enregistrées dans `tests/snapshots/` (note, phrase du coach, flèches et cases de chaque coup). Si une règle change l'affichage d'une de ces parties, le test échoue et liste les coups modifiés.
- `npm run snapshot:update` : accepte ces changements (à lancer seulement s'ils sont voulus).
- Ajouter une partie : déposer `tests/snapshots/<nom>.input.json` (PGN + résultats Stockfish), puis `npm run snapshot:update`.
