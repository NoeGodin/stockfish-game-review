// Plain-language explanations of a move and of the engine's best move.
// Heuristic, built from move features (capture, check, development...) and the
// material balance along the engine's principal variation.
import { Chess } from '../vendor/chess.js';
import { formatEval } from './classify.js';
import { findSacrifice } from './sacrifice.js';

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAMES = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const FEMININE = new Set(['r', 'q']);
const CENTER = new Set(['d4', 'e4', 'd5', 'e5', 'c4', 'c5']);
const DEVELOPMENT_MAX_MOVE = 15;
const LINE_PLIES = 8;
const MATERIAL_SWING = 2;

const the = (p) => (FEMININE.has(p) ? 'la' : 'le');
const opp = (c) => (c === 'w' ? 'b' : 'w');
const SIDE = { w: 'les Blancs', b: 'les Noirs' };

/** Material balance (own minus opponent) for `color`. */
export function material(fen, color) {
  let sum = 0;
  for (const ch of fen.split(' ')[0]) {
    const p = ch.toLowerCase();
    if (!VALUES[p]) continue;
    const isWhite = ch !== p;
    sum += (isWhite === (color === 'w') ? 1 : -1) * VALUES[p];
  }
  return sum;
}

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Plays a uci line; returns { fens, sans } (fens[0] = start). Stops at the first illegal move. */
function playLine(fen, line, max = LINE_PLIES) {
  const chess = new Chess(fen);
  const fens = [fen];
  const sans = [];
  for (const uci of line.slice(0, max)) {
    try {
      sans.push(chess.move(toMove(uci)).san);
      fens.push(chess.fen());
    } catch {
      break;
    }
  }
  return { fens, sans };
}

/** Material change for `color` at the end of a line (up to LINE_PLIES plies). */
export function materialDelta(fen, line, color) {
  const { fens } = playLine(fen, line);
  return material(fens[fens.length - 1], color) - material(fen, color);
}

const MATERIAL_WORDS = { 1: 'un pion', 2: 'deux pions', 3: 'une pièce', 5: 'une tour', 9: 'la dame' };

export function materialWord(n) {
  return MATERIAL_WORDS[n] ? `${MATERIAL_WORDS[n]} (${n} pt${n > 1 ? 's' : ''})` : `${n} points de matériel`;
}

/** Pieces of the opponent attacked by the piece standing on `square` (worth more, or undefended). */
function threats(fenAfter, square, color) {
  const parts = fenAfter.split(' ');
  parts[1] = color; // let the mover "move again" to list what the piece attacks
  parts[3] = '-';
  let chess;
  try {
    chess = new Chess(parts.join(' '));
  } catch {
    return [];
  }
  const mover = chess.get(square);
  if (!mover) return [];
  return chess.moves({ square, verbose: true })
    .filter((m) => m.captured && m.captured !== 'p')
    .filter((m) => m.captured === 'k' || VALUES[m.captured] > VALUES[mover.type]
      || chess.attackers(m.to, opp(color)).length === 0)
    .map((m) => m.captured);
}

/** Short French description of what a move does, e.g. "prend le cavalier en e5, donne échec". */
export function moveFeatures(fen, uci) {
  const chess = new Chess(fen);
  let move;
  try {
    move = chess.move(toMove(uci));
  } catch {
    return { san: uci, features: [] };
  }
  const features = [];
  const moveNumber = Number(fen.split(' ')[5]);
  const backRank = move.color === 'w' ? '1' : '8';
  if (move.san.startsWith('O-O-O')) features.push('grand roque : met le roi à l’abri et active la tour');
  else if (move.san.startsWith('O-O')) features.push('petit roque : met le roi à l’abri et active la tour');
  if (move.captured) features.push(`prend ${the(move.captured)} ${NAMES[move.captured]} en ${move.to}`);
  if (move.promotion) features.push(`promotion en ${NAMES[move.promotion]}`);
  if ('nb'.includes(move.piece) && move.from[1] === backRank && moveNumber <= DEVELOPMENT_MAX_MOVE) {
    features.push(`développe ${the(move.piece)} ${NAMES[move.piece]}`);
  }
  if (move.piece === 'p' && CENTER.has(move.to) && !move.captured) features.push('occupe le centre');
  if (chess.isCheckmate()) features.push('échec et mat');
  else if (chess.inCheck()) features.push('donne échec');
  const targets = threats(chess.fen(), move.to, move.color).filter((p) => p !== 'k');
  if (targets.length >= 2) features.push(`fourchette : attaque ${targets.map((p) => `${the(p)} ${NAMES[p]}`).join(' et ')}`);
  else if (targets.length === 1) features.push(`attaque ${the(targets[0])} ${NAMES[targets[0]]}`);
  return { san: move.san, features, fenAfter: chess.fen(), color: move.color };
}

const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1) + '.';
const isMateFor = (ev, color) => ev && ev.kind === 'mate' && ev.side === color && ev.moves > 0;

/**
 * @param {object} p
 * @param {string} p.fen        position before the move
 * @param {object} p.move       { uci, color }
 * @param {object} p.info       classification ({ cls })
 * @param {object} p.before     engine result before the move
 * @param {object} p.after      engine result after the move
 * @returns {{ played: string[], best: string[] | null, bestSan: string | null, bestLine: string[] }}
 */
export function explain({ fen, move, info, before, after }) {
  const color = move.color;
  const played = moveFeatures(fen, move.uci);
  const out = { played: [], best: null, bestSan: null, bestLine: [] };
  if (played.features.length) out.played.push(sentence(`${played.san} ${played.features.join(', ')}`));

  const bestPv = before && before.lines[0] ? before.lines[0].pv : [];
  const bestEval = before && before.lines[0] ? before.lines[0].evaluation : null;
  const afterEval = after && after.lines[0] ? after.lines[0].evaluation : null;
  const replyPv = after && after.lines[0] ? after.lines[0].pv : [];
  const isEngineMove = bestPv[0] === move.uci;
  const isGoodEnough = isEngineMove || info.cls === 'brilliant';

  if (info.cls === 'brilliant') {
    const sac = findSacrifice(fen, move.uci);
    if (sac) {
      out.played.push(`Sacrifice ${the(sac.piece)} ${NAMES[sac.piece]} en ${sac.square} : l’adversaire peut ${FEMININE.has(sac.piece) ? 'la' : 'le'} prendre, mais la suite reste excellente pour ${SIDE[color]}.`);
    }
  }
  if (info.cls === 'book') out.played.push('Coup de la théorie des ouvertures.');
  else if (info.cls === 'great') out.played.push('Coup clé : les autres coups étaient nettement moins bons.');
  else if (isEngineMove) out.played.push('C’est le coup choisi par le moteur.');
  else if (info.cls === 'brilliant') out.played.push('Aussi fort que le choix du moteur.');

  if (isMateFor(afterEval, color) && isEngineMove) out.played.push(`Mène au mat en ${afterEval.moves}.`);
  if (isGoodEnough || info.cls === 'book' || !bestPv.length) return out;

  if (info.cls === 'miss') out.played.push('L’adversaire venait de se tromper, mais ce coup ne le punit pas.');

  // Consequences of the played move.
  const reply = playLine(played.fenAfter, replyPv, 4);
  const replyText = reply.sans.length ? ` (${reply.sans.slice(0, 3).join(' ')}…)` : '';
  const playedDelta = materialDelta(fen, [move.uci, ...replyPv], color);
  const bestDelta = materialDelta(fen, bestPv, color);

  if (isMateFor(afterEval, opp(color))) {
    out.played.push(`Permet à l’adversaire de mater en ${afterEval.moves}${replyText}.`);
  } else if (isMateFor(bestEval, color)) {
    out.played.push(`Rate un mat en ${bestEval.moves}.`);
  } else if (bestDelta - playedDelta >= MATERIAL_SWING) {
    if (playedDelta <= -1) {
      const capture = replyPv[0] ? moveFeatures(played.fenAfter, replyPv[0]).features.find((f) => f.startsWith('prend')) : null;
      const replyMove = reply.sans[0] ? `après ${reply.sans[0]}${capture ? ` qui ${capture}` : ''}, ` : '';
      out.played.push(sentence(`${replyMove}${SIDE[color]} perdent ${materialWord(-playedDelta)}${replyText}`));
    } else {
      out.played.push(`Rate un gain de ${materialWord(bestDelta - playedDelta)}.`);
    }
  } else if (bestEval && afterEval) {
    out.played.push(`L’évaluation passe de ${formatEval(bestEval)} à ${formatEval(afterEval)} : la position devient moins bonne pour ${SIDE[color]}${replyText}.`);
  }

  // The engine's best move.
  const best = moveFeatures(fen, bestPv[0]);
  const bestLine = playLine(fen, bestPv, 6);
  out.bestSan = best.san;
  out.bestLine = bestLine.sans;
  out.best = [];
  if (best.features.length) out.best.push(sentence(`${best.san} ${best.features.join(', ')}`));
  if (isMateFor(bestEval, color)) out.best.push(`Force le mat en ${bestEval.moves}.`);
  else if (bestDelta >= MATERIAL_SWING) out.best.push(`Gagne ${materialWord(bestDelta)}.`);
  else out.best.push(`Garde la position à ${formatEval(bestEval)}.`);
  return out;
}
