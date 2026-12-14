# stockfish-game-review

Extension Chrome : bilan gratuit et local de tes parties chess.com terminées, avec Stockfish.

> Projet non officiel, sans lien avec Chess.com. « Chess.com » est une marque de son propriétaire.

Bilan gratuit des parties chess.com **terminées**, calculé en local par Stockfish 19 (WASM) :
note de chaque coup (Brillant, Excellent, Théorique, Meilleur, Très bien, Bon, Imprécision, Erreur, Manqué, Gaffe)
avec explication en français,
meilleur coup (flèche verte), lignes moteur, barre et graphe d'évaluation, précision par joueur,
nom de l'ouverture (ECO) et détection des coups théoriques.

## Installation

```bash
npm install
npm run build   # copie chess.js + Stockfish dans ext/vendor, génère ext/data/openings.json
npm test
```

Chrome → `chrome://extensions` → activer « Mode développeur » → « Charger l'extension non empaquetée » → dossier `ext/`.

## Utilisation

- Sur une page de partie chess.com (`/game/live/…`, `/game/daily/…`) : bouton **📊 Bilan gratuit** en bas à droite.
- Ou clic sur l'icône de l'extension (onglet chess.com actif → analyse la partie ; sinon formulaire lien/PGN).
- Navigation : ← → (coup), ↑ ↓ (début/fin), `f` (retourner), clic sur un coup ou sur le graphe.
- Profondeur réglable (10 → 22). Case « Flèche du meilleur coup » = suggestion moteur pour la position affichée.

Les parties en cours sont refusées : analyse uniquement après la fin de partie.

## Sources / licences

Code sous licence **GPL-3.0** (voir `LICENSE`, imposée par Stockfish).

- Stockfish.js (GPLv3), chess.js (BSD-2), pièces cburnett (CC BY-SA 3.0, via lichess),
  ouvertures lichess-org/chess-openings (CC0).
