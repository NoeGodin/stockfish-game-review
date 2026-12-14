// Sacrifice detection: after the move, can the opponent legally win material worth >= 2 points
// (a piece, not a pawn), net of what the move captured and of a possible recapture?
import { Chess } from '../vendor/chess.js';

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const MIN_NET = 2;

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** @returns {{ piece: string, square: string, net: number } | null} */
export function findSacrifice(fen, uci) {
  const chess = new Chess(fen);
  let move;
  try {
    move = chess.move(toMove(uci));
  } catch {
    return null;
  }
  const gained = move.captured ? VALUES[move.captured] : 0;
  let worst = null;
  const captures = chess.moves({ verbose: true }).filter((m) => m.captured && m.captured !== 'p');
  for (const cap of captures) {
    const after = new Chess(chess.fen());
    after.move(cap.san);
    const canRecapture = after.moves({ verbose: true }).some((m) => m.to === cap.to);
    let net = VALUES[cap.captured] - (canRecapture ? VALUES[cap.piece] : 0);
    if (cap.to === move.to) net -= gained;
    if (net >= MIN_NET && (!worst || net > worst.net)) worst = { piece: cap.captured, square: cap.to, net };
  }
  return worst;
}
