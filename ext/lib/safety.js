// Who attacks and who defends each piece. Used by the "Attaques / défenses" overlay and by explanations.
import { Chess } from '../vendor/chess.js';

export const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Pieces of `color` attacking `square`, as [{ square, type }]. */
export function attackersOf(chess, square, color) {
  return chess.attackers(square, color).map((sq) => ({ square: sq, type: chess.get(sq).type }));
}

/** A piece is in danger when attacked and either undefended or attackable by a cheaper piece. */
export function isInDanger(type, attackers, defenders) {
  if (type === 'k' || attackers.length === 0) return false;
  if (defenders.length === 0) return true;
  return Math.min(...attackers.map((a) => VALUES[a.type])) < VALUES[type];
}

/**
 * @returns {Record<string, { color: 'w'|'b', type: string, attackers: object[], defenders: object[], inDanger: boolean }>}
 */
export function pieceSafety(fen) {
  const chess = new Chess(fen);
  const out = {};
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const enemy = piece.color === 'w' ? 'b' : 'w';
      const attackers = attackersOf(chess, piece.square, enemy);
      const defenders = attackersOf(chess, piece.square, piece.color);
      out[piece.square] = {
        color: piece.color,
        type: piece.type,
        attackers,
        defenders,
        inDanger: isInDanger(piece.type, attackers, defenders),
      };
    }
  }
  return out;
}
