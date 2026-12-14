// Beginner-friendly explanations of a move and of the engine's best move.
// Heuristic: describes what the move does (captures, attacks, protects, safety),
// then uses the engine lines and material counts to say why it is good or bad.
import { Chess } from '../vendor/chess.js';
import { formatEval } from './classify.js';
import { findSacrifice } from './sacrifice.js';
import { pieceSafety } from './safety.js';

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAMES = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const FEMININE = new Set(['r', 'q']);
const CENTER = new Set(['d4', 'e4', 'd5', 'e5', 'c4', 'c5']);
const SIDE = { w: 'les Blancs', b: 'les Noirs' };
const DEVELOPMENT_MAX_MOVE = 15;
const LINE_PLIES = 8;
const MATERIAL_SWING = 2;
const MAX_LISTED = 3;
const NEARLY_BEST_LOSS = 5; // win% lost: "très bien" / "bon" moves get a short verdict
const DECIDED_PAWNS = 5; // beyond this the game is decided
const EQUAL_PAWNS = 0.3;

const opp = (c) => (c === 'w' ? 'b' : 'w');
const the = (p) => (FEMININE.has(p) ? 'la' : 'le');
const piece = (type, square) => `${the(type)} ${NAMES[type]} en ${square}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const listFr = (items) => (items.length <= 1 ? items.join('')
  : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);
const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Material balance (own minus opponent) for `color`. */
export function material(fen, color) {
  let sum = 0;
  for (const ch of fen.split(' ')[0]) {
    const p = ch.toLowerCase();
    if (!VALUES[p]) continue;
    sum += ((ch !== p) === (color === 'w') ? 1 : -1) * VALUES[p];
  }
  return sum;
}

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

/** "environ 3 pions d'avance pour les Blancs" style reading of an eval. */
function advantageWords(evaluation) {
  if (evaluation.kind === 'mate') {
    return evaluation.moves === 0 ? 'la partie est finie' : `${SIDE[evaluation.side]} ont un mat en ${evaluation.moves}`;
  }
  const pawns = Math.abs(evaluation.cp) / 100;
  if (pawns < 0.3) return 'la position est équilibrée';
  const side = SIDE[evaluation.cp > 0 ? 'w' : 'b'];
  const amount = pawns < 1 ? 'un petit avantage' : `l'équivalent d'environ ${Math.round(pawns)} pion${Math.round(pawns) > 1 ? 's' : ''} d'avance`;
  return `${side} ont ${amount} (${formatEval(evaluation)})`;
}

/** What a move does, in beginner terms. */
export function describeMove(fen, uci) {
  const chess = new Chess(fen);
  const wasInCheck = chess.inCheck();
  let move;
  try {
    move = chess.move(toMove(uci));
  } catch {
    return null;
  }
  const after = chess.fen();
  const { color, to } = move;
  const fem = FEMININE.has(move.piece);
  const pro = fem ? 'elle' : 'il';
  const e = fem ? 'e' : '';
  const sentences = [];
  if (move.san.startsWith('O-O')) {
    const long = move.san.startsWith('O-O-O');
    sentences.push(`${cap(SIDE[color])} roquent ${long ? 'côté dame' : 'côté roi'} : le roi se met à l’abri et la tour entre en jeu.`);
  } else if (move.captured) {
    sentences.push(`${cap(the(move.piece))} ${NAMES[move.piece]} en ${move.from} prend ${piece(move.captured, to)}.`);
  } else {
    sentences.push(`${cap(the(move.piece))} ${NAMES[move.piece]} va de ${move.from} à ${to}.`);
  }
  if (move.promotion) sentences.push(`Le pion arrive au bout et se transforme en ${NAMES[move.promotion]} !`);
  if (wasInCheck) {
    if (move.piece === 'k') sentences.push(`Le roi sort de l’échec en allant en ${to}.`);
    else if (move.captured) sentences.push('Il pare l’échec en prenant la pièce qui le donnait.');
    else sentences.push('Il pare l’échec en s’interposant.');
  }

  const moveNumber = Number(fen.split(' ')[5]);
  const backRank = color === 'w' ? '1' : '8';
  if ('nb'.includes(move.piece) && move.from[1] === backRank && moveNumber <= DEVELOPMENT_MAX_MOVE) {
    sentences.push('C’est un coup de développement : sortir ses pièces tôt les rend utiles.');
  }
  if (move.piece === 'p' && CENTER.has(to) && !move.captured) {
    sentences.push('Le pion prend de la place au centre, la zone la plus importante de l’échiquier.');
  }

  if (chess.isCheckmate()) {
    sentences.push('Le roi adverse est en échec et ne peut plus s’échapper : échec et mat !');
    return { san: move.san, sentences, fenAfter: after, color, move };
  }
  if (chess.inCheck()) sentences.push(`${cap(pro)} met le roi adverse en échec : l’adversaire doit d’abord s’en occuper.`);

  // What the moved piece attacks and protects from its new square.
  const safety = pieceSafety(after);
  const attacked = [];
  const protectedOnes = [];
  for (const [sq, info] of Object.entries(safety)) {
    if (sq === to) continue;
    const touchesIt = info.color === color
      ? info.defenders.some((d) => d.square === to)
      : info.attackers.some((a) => a.square === to);
    if (!touchesIt || info.type === 'k') continue;
    (info.color === color ? protectedOnes : attacked).push({ sq, ...info });
  }
  attacked.sort((a, b) => VALUES[b.type] - VALUES[a.type]);
  protectedOnes.sort((a, b) => VALUES[b.type] - VALUES[a.type]);
  if (attacked.length) {
    sentences.push(`Depuis ${to}, ${pro} attaque ${listFr(attacked.slice(0, MAX_LISTED).map((p) => piece(p.type, p.sq)))}.`);
    const threats = attacked.filter((p) => p.inDanger);
    if (threats.length >= 2) sentences.push(`C’est une fourchette : il menace deux pièces à la fois, l’adversaire ne pourra pas tout sauver.`);
    else if (threats.length === 1) sentences.push(`${cap(piece(threats[0].type, threats[0].sq))} n’est pas assez protégé${FEMININE.has(threats[0].type) ? 'e' : ''} : il y a une menace de le gagner.`);
  }
  // Protection worth mentioning: attacked pieces first, otherwise a couple of non-pawn pieces.
  const underFire = protectedOnes.filter((p) => p.attackers.length > 0);
  const worthIt = underFire.length ? underFire : protectedOnes.filter((p) => p.type !== 'p').slice(0, 2);
  if (worthIt.length) {
    const label = listFr(worthIt.slice(0, MAX_LISTED).map((p) => piece(p.type, p.sq)));
    sentences.push(`${cap(pro)} protège ${label}${underFire.length ? ', qui étai' + (underFire.length > 1 ? 'ent' : 't') + ' attaqué' + (underFire.length > 1 ? 's' : '') : ''}.`);
  }

  // Safety of the moved piece and of the pieces left behind.
  const self = safety[to];
  if (self && self.inDanger) {
    const attacker = self.attackers.sort((a, b) => VALUES[a.type] - VALUES[b.type])[0];
    sentences.push(`Attention : en ${to}, ${pro} peut être pris${e} par ${piece(attacker.type, attacker.square)}${self.defenders.length ? ', et l’échange serait perdant' : `, et personne ne ${fem ? 'la' : 'le'} protège`}.`);
  }
  const before = pieceSafety(fen);
  const leftHanging = Object.entries(safety)
    .filter(([sq, info]) => sq !== to && info.color === color && info.inDanger && !(before[sq] && before[sq].inDanger));
  if (leftHanging.length) {
    sentences.push(`Ce coup laisse ${listFr(leftHanging.map(([sq, info]) => piece(info.type, sq)))} sans protection suffisante.`);
  }
  return { san: move.san, sentences, fenAfter: after, color, move };
}

const isMateFor = (ev, color) => ev && ev.kind === 'mate' && ev.side === color && ev.moves > 0;

function replySentence(fenAfter, replyPv) {
  if (!replyPv.length) return null;
  const reply = describeMove(fenAfter, replyPv[0]);
  if (!reply) return null;
  const capture = reply.move.captured ? `, qui prend ${piece(reply.move.captured, reply.move.to)}` : '';
  return `La meilleure réponse adverse est ${reply.san}${capture}.`;
}

/**
 * @returns {{
 *   verdict: string[],          // why the move is good or bad (most important)
 *   details: string[],          // what the move does on the board
 *   best: null | { san: string, why: string, details: string[], line: string[] },
 * }}
 */
export function explain({ fen, move, info, before, after }) {
  const color = move.color;
  const out = { verdict: [], details: [], best: null };
  const played = describeMove(fen, move.uci);
  if (!played) return out;
  out.details = played.sentences;

  const bestPv = before && before.lines[0] ? before.lines[0].pv : [];
  const bestEval = before && before.lines[0] ? before.lines[0].evaluation : null;
  const afterEval = after && after.lines[0] ? after.lines[0].evaluation : null;
  const replyPv = after && after.lines[0] ? after.lines[0].pv : [];
  const isEngineMove = bestPv[0] === move.uci;

  if (info.cls === 'brilliant') {
    const sac = findSacrifice(fen, move.uci);
    if (sac) out.verdict.push(`C’est un sacrifice : l’adversaire peut prendre ${piece(sac.piece, sac.square)}, mais ça tourne mal pour lui. Très fort !`);
  }
  if (info.cls === 'book') out.verdict.push('C’est un coup connu de la théorie des ouvertures.');
  if (info.cls === 'great') out.verdict.push('C’était un coup clé : les autres coups étaient nettement moins bons.');
  if (isEngineMove && info.cls !== 'book') out.verdict.push('C’est exactement ce que Stockfish aurait joué.');
  if (afterEval && (isEngineMove || info.cls === 'brilliant' || info.cls === 'book')) {
    out.verdict.push(`Après ce coup, ${advantageWords(afterEval)}.`);
    return out;
  }
  if (!bestPv.length) return out;

  const best = describeMove(fen, bestPv[0]);
  const bestSan = best ? best.san : bestPv[0];

  // Why the played move is worse.
  if (info.cls === 'miss') out.verdict.push('L’adversaire venait de se tromper, mais ce coup ne profite pas de son erreur.');
  const reply = playLine(played.fenAfter, replyPv, 4);
  const replyText = reply.sans.length ? ` (${reply.sans.join(' ')}…)` : '';
  const playedDelta = materialDelta(fen, [move.uci, ...replyPv], color);
  const bestDelta = materialDelta(fen, bestPv, color);
  const materialGap = bestDelta - playedDelta;
  const replyInfo = replySentence(played.fenAfter, replyPv);
  const isNearlyBest = info.loss < NEARLY_BEST_LOSS;

  if (isMateFor(afterEval, opp(color))) {
    out.verdict.push(`Problème : l’adversaire a maintenant un mat en ${afterEval.moves}${replyText}.`);
  } else if (isMateFor(bestEval, color)) {
    out.verdict.push(`Dommage : il y avait un mat en ${bestEval.moves} à jouer.`);
  } else if (isNearlyBest) {
    // Nothing to add: the best-move box ("Un peu plus précis") says it all.
  } else if (materialGap >= MATERIAL_SWING && playedDelta <= -1) {
    if (replyInfo) out.verdict.push(replyInfo);
    out.verdict.push(`Au bout de la suite${replyText}, ${SIDE[color]} perdent ${materialWord(-playedDelta)}.`);
  } else if (materialGap >= MATERIAL_SWING) {
    out.verdict.push(`Ce coup laisse passer un gain de ${materialWord(materialGap)}.`);
  } else if (bestEval && afterEval) {
    out.verdict.push(`Pas de perte de matériel, mais c’est moins précis : l’évaluation passe de ${formatEval(bestEval)} à ${formatEval(afterEval)}, en faveur ${color === 'w' ? 'des Noirs' : 'des Blancs'}.`);
    if (replyInfo) out.verdict.push(replyInfo);
  }

  // The engine's best move, explained relative to the move played.
  if (!best) return out;
  out.best = {
    san: bestSan,
    why: bestWhy({ color, bestEval, afterEval, materialGap, bestSan }),
    details: best.sentences,
    line: playLine(fen, bestPv, 6).sans,
  };
  return out;
}

/** Why the best move beats the move played, in one sentence. */
function bestWhy({ color, bestEval, afterEval, materialGap, bestSan }) {
  if (isMateFor(bestEval, color)) return `Il force le mat en ${bestEval.moves}.`;
  if (materialGap >= MATERIAL_SWING) return `Il rapporte ${materialWord(materialGap)} de plus.`;
  if (!bestEval || !afterEval) return `${bestSan} était plus précis.`;
  const sign = color === 'w' ? 1 : -1;
  const toPawns = (ev) => (ev.kind === 'mate' ? (ev.side === color ? 99 : -99) : (sign * ev.cp) / 100);
  const mine = toPawns(bestEval);
  const values = `${formatEval(bestEval)} au lieu de ${formatEval(afterEval)}`;
  if (mine >= DECIDED_PAWNS) return `La partie reste gagnée de toute façon ; ${bestSan} était juste un peu plus net (${values}).`;
  if (mine <= -DECIDED_PAWNS) return `La position était déjà très difficile ; ${bestSan} résistait un peu mieux (${values}).`;
  if (mine >= EQUAL_PAWNS) return `Il garde un meilleur avantage (${values}).`;
  if (mine <= -EQUAL_PAWNS) return `Il limite l’avantage adverse (${values}).`;
  return `Il garde l’équilibre (${values}).`;
}
