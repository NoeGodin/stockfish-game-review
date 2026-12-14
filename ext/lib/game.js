// Builds the list of positions of a game with chess.js.
import { Chess } from '../vendor/chess.js';

/**
 * @returns {{ startFen: string, positions: string[], moves: object[] }}
 * positions[i] = FEN before move i; positions has moves.length + 1 entries.
 */
export function buildGame(startFen, rawMoves) {
  const chess = startFen ? new Chess(startFen) : new Chess();
  const positions = [chess.fen()];
  const moves = rawMoves.map((raw, i) => {
    let move;
    try {
      move = chess.move(raw);
    } catch {
      throw new Error(`Coup illégal n°${i + 1}: ${JSON.stringify(raw)}`);
    }
    positions.push(chess.fen());
    return {
      san: move.san,
      uci: move.from + move.to + (move.promotion || ''),
      from: move.from,
      to: move.to,
      color: move.color,
      captured: move.captured || null,
    };
  });
  return { startFen: positions[0], positions, moves };
}

/** Terminal status of a position, or null if the game goes on. */
export function terminalStatus(fen) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { kind: 'mate', moves: 0, side: chess.turn() === 'w' ? 'b' : 'w' };
  if (chess.isDraw() || chess.isStalemate()) return { kind: 'cp', cp: 0 };
  return null;
}

export function parsePgn(pgn) {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn.trim());
  } catch (err) {
    throw new Error(`PGN invalide: ${err.message}`);
  }
  const headers = chess.getHeaders();
  const history = chess.history({ verbose: true });
  if (history.length === 0) throw new Error('Le PGN ne contient aucun coup');
  const startFen = history[0].before;
  const game = buildGame(startFen, history.map((m) => ({ from: m.from, to: m.to, promotion: m.promotion })));
  return { headers, ...game };
}

/** "8. exd5 Qe7+ 9. Be2" from SAN moves starting at `fen`. */
export function numberMoves(fen, sans) {
  const [, side, , , , num] = fen.split(' ');
  let n = Number(num);
  let white = side === 'w';
  return sans.map((san, i) => {
    const prefix = white ? `${n}. ` : i === 0 ? `${n}... ` : '';
    if (!white) n += 1;
    white = !white;
    return prefix + san;
  }).join(' ');
}

/** Converts an engine principal variation (uci list) to SAN, stopping at the first illegal move. */
export function pvToSan(fen, pv, max = 10) {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}
