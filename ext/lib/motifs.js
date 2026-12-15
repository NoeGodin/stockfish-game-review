// Coach comment: one sentence per move, chosen among detected tactical motifs, plus the
// arrows / highlighted squares that illustrate it. Speaks to one player ("vous" = `me`).
// Colours follow chess.com's coach, seen from `me`: orange = idea of the move,
// red = threat against me, blue = a move I can play (best move, my good answer),
// green = the opponent's better move.
// Arrows that reveal one of my engine moves carry `spoiler: true` (hidden while "M" is off).
import { Chess } from '../vendor/chess.js';
import { pieceSafety, VALUES } from './safety.js';

export const COLORS = {
  idea: '#f0a030', mine: '#3d9be9', danger: '#e5483b', best: '#3d9be9', theirBest: '#15781b',
};

const NAMES = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const FEMININE = new Set(['r', 'q']);
const BAD_CLASSES = ['inaccuracy', 'mistake', 'miss', 'blunder'];
const FILES = 'abcdefgh';
const CENTER = ['d4', 'e4', 'd5', 'e5'];
const BISHOP_HOMES = ['c1', 'f1', 'c8', 'f8']; // "frees the bishop" is about developing it
const DIRS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};
DIRS.q = [...DIRS.b, ...DIRS.r];
const LINE_PLIES = 10;
const OPENING_PLIES = 24; // "controls the centre" is only said in the opening
const CLOSE_CP = 30; // a second engine line this close to the first is just as good
const CP_PER_POINT = 50; // a claimed material loss must show in the eval: >= 50 cp per point
const MATERIAL = { 1: 'un pion', 2: 'deux pions', 3: 'une pièce', 5: 'une tour', 9: 'la dame' };

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const opp = (c) => (c === 'w' ? 'b' : 'w');
const materialFr = (n) => MATERIAL[n] || 'du matériel';
const article = (type) => (FEMININE.has(type) ? 'la' : 'le');

/**
 * "votre cavalier" / "le cavalier adverse", seen from `me`.
 * With `possessive`, the opponent's own pieces read "son cavalier" (when the opponent is the subject).
 */
function pieceName(type, color, me, possessive = false) {
  const fem = FEMININE.has(type);
  if (color === me) return `votre ${NAMES[type]}`;
  if (possessive) return `${fem ? 'sa' : 'son'} ${NAMES[type]}`;
  return `${fem ? 'la' : 'le'} ${NAMES[type]} adverse`;
}
const listFr = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`);

function safeMove(fen, uci) {
  const chess = new Chess(fen);
  try {
    return { chess, move: chess.move(toMove(uci)) };
  } catch {
    return null;
  }
}

function material(fen, color) {
  let sum = 0;
  for (const ch of fen.split(' ')[0]) {
    const t = ch.toLowerCase();
    if (!VALUES[t] || t === 'k') continue;
    sum += ((ch !== t) === (color === 'w') ? 1 : -1) * VALUES[t];
  }
  return sum;
}

/** Plays a line; returns the positions and moves reached (stops at the first illegal move). */
function playLine(fen, line, max = LINE_PLIES) {
  const chess = new Chess(fen);
  const fens = [fen];
  const moves = [];
  for (const uci of line.slice(0, max)) {
    try {
      moves.push(chess.move(toMove(uci)));
      fens.push(chess.fen());
    } catch {
      break;
    }
  }
  return { fens, moves };
}

const canRecapture = (fen, square) => new Chess(fen).moves({ verbose: true }).some((m) => m.to === square && m.captured);

/**
 * Material change for `color` along a line. A line cut in the middle of an exchange (its last
 * capture can be taken back) is read before that capture.
 */
export function delta(fen, line, color, max = LINE_PLIES) {
  const { fens, moves } = playLine(fen, line, max);
  let at = moves.length;
  while (at > 0 && moves[at - 1].captured && canRecapture(fens[at], moves[at - 1].to)) at -= 1;
  return material(fens[at], color) - material(fen, color);
}

/** Centipawns `color` gives away between two White-POV evals (null when one is a mate score). */
function cpDrop(beforeEval, afterEval, color) {
  if (!beforeEval || !afterEval || beforeEval.kind !== 'cp' || afterEval.kind !== 'cp') return null;
  const sign = color === 'w' ? 1 : -1;
  return (beforeEval.cp - afterEval.cp) * sign;
}

function pieceAt(chess, square) {
  const p = chess.get(square);
  return p ? { ...p, square } : null;
}

/**
 * Pins and skewers made by `color`'s bishops, rooks and queens.
 * pin: the front piece cannot move without exposing a more valuable one (or the king) behind it.
 * skewer: a valuable front piece (king/queen...) must move and exposes the piece behind it.
 */
export function findLineTactics(fen, color) {
  const chess = new Chess(fen);
  const out = [];
  for (const row of chess.board()) {
    for (const slider of row) {
      if (!slider || slider.color !== color || !DIRS[slider.type]) continue;
      for (const [df, dr] of DIRS[slider.type]) {
        const hit = [];
        let f = FILES.indexOf(slider.square[0]) + df;
        let r = Number(slider.square[1]) + dr;
        while (f >= 0 && f < 8 && r >= 1 && r <= 8 && hit.length < 2) {
          const p = pieceAt(chess, FILES[f] + r);
          if (p) {
            if (p.color === color) break;
            hit.push(p);
          }
          f += df;
          r += dr;
        }
        if (hit.length < 2) continue;
        const [front, back] = hit;
        const base = { from: slider.square, slider: slider.type, front, back };
        if (front.type !== 'k' && front.type !== 'p' && (back.type === 'k' || VALUES[back.type] > VALUES[front.type])) {
          out.push({ ...base, kind: 'pin' });
        } else if ((front.type === 'k' || VALUES[front.type] > VALUES[back.type]) && back.type !== 'p'
          && VALUES[back.type] > VALUES[slider.type] - 2) {
          out.push({ ...base, kind: 'skewer' });
        }
      }
    }
  }
  return out;
}

const tacticKey = (t) => `${t.kind}:${t.from}:${t.front.square}:${t.back.square}`;
const newTactics = (beforeFen, afterFen, color) => {
  const known = new Set(findLineTactics(beforeFen, color).map(tacticKey));
  return findLineTactics(afterFen, color).filter((t) => !known.has(tacticKey(t)));
};

/** Enemy pieces attacked by the piece on `square` that are worth attacking (king, or in danger). */
function forkTargets(fen, square, color) {
  const safety = pieceSafety(fen);
  return Object.entries(safety)
    .filter(([, info]) => info.color !== color && info.attackers.some((a) => a.square === square))
    .filter(([, info]) => info.type === 'k' || (info.inDanger && info.type !== 'p'))
    .map(([sq, info]) => ({ square: sq, type: info.type, color: info.color }))
    .sort((a, b) => VALUES[b.type] - VALUES[a.type]);
}

/** Most valuable piece (not the king) that the piece on `square` defends while it is attacked. */
function defendedBy(safety, square) {
  const piece = safety[square];
  if (!piece) return null;
  const found = Object.entries(safety)
    .filter(([sq, info]) => sq !== square && info.color === piece.color && info.type !== 'k'
      && info.attackers.length > 0 && info.defenders.some((d) => d.square === square))
    .sort(([, x], [, y]) => VALUES[y.type] - VALUES[x.type])[0];
  return found ? { square: found[0], ...found[1] } : null;
}

/** One arrow from the slider through the front piece to the piece behind it. */
const lineArrows = (from, t) => [{ from, to: t.back.square, color: COLORS.idea }];

/** Builds the context shared by all detectors. */
function context({ fen, uci, me, before, after, showBest, isRecapture, ply, cls }) {
  const played = safeMove(fen, uci);
  if (!played) return null;
  const { chess, move } = played;
  const fenAfter = chess.fen();
  const bestPv = before && before.lines[0] ? before.lines[0].pv : [];
  const replyPv = after && after.lines[0] ? after.lines[0].pv : [];
  return {
    fen,
    fenAfter,
    move,
    chess,
    me,
    isMe: move.color === me,
    showBest,
    isRecapture,
    ply,
    cls,
    bestPv,
    replyPv,
    replyLines: after ? after.lines : [],
    bestEval: before && before.lines[0] ? before.lines[0].evaluation : null,
    afterEval: after && after.lines[0] ? after.lines[0].evaluation : null,
    safetyBefore: pieceSafety(fen),
    safetyAfter: pieceSafety(fenAfter),
  };
}

const isMateFor = (ev, color) => ev && ev.kind === 'mate' && ev.side === color && ev.moves > 0;
const say = (c, mine, theirs) => (c.isMe ? mine : theirs);

/** Arrow of a move played by `color`: blue (a spoiler) when it is mine, red when it threatens me. */
const moveArrow = (c, move) => (move.color === c.me
  ? { from: move.from, to: move.to, color: COLORS.mine, spoiler: true }
  : { from: move.from, to: move.to, color: COLORS.danger });

/**
 * Engine answers after the move that are as good as the best one (within CLOSE_CP),
 * as [{ chess, move }]: a threat counts even when the engine slightly prefers another move.
 */
function goodReplies(c) {
  const top = c.replyLines[0];
  if (!top) return [];
  return c.replyLines
    .filter((l) => l.pv[0] && (l === top || (l.evaluation.kind === 'cp' && top.evaluation.kind === 'cp'
      && Math.abs(l.evaluation.cp - top.evaluation.cp) <= CLOSE_CP)))
    .map((l) => safeMove(c.fenAfter, l.pv[0]))
    .filter(Boolean);
}

/**
 * Would the same pin also be there had the best move been played? Then the move played did not
 * cause it (e.g. a pin the opponent could always make).
 */
function pinAfterBest(c, reply, pin) {
  if (!c.bestPv[0] || c.bestPv[0] === c.move.lan) return false;
  const best = safeMove(c.fen, c.bestPv[0]);
  if (!best) return false;
  const answer = safeMove(best.chess.fen(), reply.lan);
  if (!answer) return false;
  return findLineTactics(answer.chess.fen(), reply.color)
    .some((t) => t.kind === 'pin' && t.front.square === pin.front.square && t.back.square === pin.back.square);
}

/** First engine reply after the move, as { chess, move } (or null). */
const firstReply = (c) => (c.replyPv[0] ? safeMove(c.fenAfter, c.replyPv[0]) : null);

/** Pawns of `color` grouped by file. */
function pawnFiles(fen, color) {
  const files = {};
  for (const row of new Chess(fen).board()) {
    for (const p of row) {
      if (p && p.type === 'p' && p.color === color) (files[p.square[0]] ||= []).push(p.square);
    }
  }
  return files;
}

/** Squares a bishop or queen on `square` reaches (stops at the first piece, included). */
function slidingReach(chess, square, type) {
  const out = [];
  for (const [df, dr] of DIRS[type]) {
    let f = FILES.indexOf(square[0]) + df;
    let r = Number(square[1]) + dr;
    while (f >= 0 && f < 8 && r >= 1 && r <= 8) {
      out.push(FILES[f] + r);
      if (chess.get(FILES[f] + r)) break;
      f += df;
      r += dr;
    }
  }
  return out;
}

/**
 * An attacked piece needs another defender when it is in danger, has fewer defenders than attackers,
 * or as many but none of them is the king (a king guarding a pawn against one attacker is enough)
 * unless every attacker is worth more than it and than its cheapest defender (a pawn guarded by
 * a pawn against a rook is safe).
 */
const cheapest = (pieces) => Math.min(...pieces.map((p) => VALUES[p.type]));
const needsHelp = (info) => info.inDanger || info.defenders.length < info.attackers.length
  || (info.defenders.length === info.attackers.length && !info.defenders.some((d) => d.type === 'k')
    && (cheapest(info.attackers) <= VALUES[info.type] || cheapest(info.defenders) >= cheapest(info.attackers)));

/** Would the bishop on `from`, moved to `to`, pin an enemy piece? */
function pinsFrom(fen, from, to) {
  const chess = new Chess(fen);
  const bishop = chess.remove(from);
  chess.put(bishop, to);
  return findLineTactics(chess.fen(), bishop.color).some((t) => t.from === to && t.kind === 'pin');
}

/**
 * Material the move ends up losing along the engine line, compared with the best move, when the
 * eval confirms it (0 otherwise).
 */
function lostMaterial(c) {
  const lost = -delta(c.fen, [c.move.lan, ...c.replyPv], c.move.color);
  const bestLost = c.bestPv.length ? -delta(c.fen, c.bestPv, c.move.color) : lost;
  if (lost < 1 || lost - bestLost < 1) return 0;
  const drop = cpDrop(c.bestEval, c.afterEval, c.move.color);
  if (drop !== null && drop < (lost - bestLost) * CP_PER_POINT) return 0;
  return lost;
}

/**
 * Points of material the move gives away according to the engine lines (0 when none).
 * @param {{ fen: string, uci: string, before?: object, after?: object }} p
 * @returns {number}
 */
export function materialLoss({ fen, uci, before, after }) {
  const c = context({ fen, uci, me: 'w', before, after });
  return c ? lostMaterial(c) : 0;
}

// --- Detectors: each returns { text, arrows?, squares? } or null. -------------------------

const BAD = {
  allowsMate(c) {
    if (!isMateFor(c.afterEval, opp(c.move.color))) return null;
    const reply = firstReply(c);
    if (!reply) return null;
    const n = c.afterEval.moves;
    return {
      text: say(c, `Cela permet à votre adversaire de mater en ${n}.`, `Cela vous permet de mater en ${n}.`),
      arrows: [moveArrow(c, reply.move)],
    };
  },

  missedMate(c) {
    if (!isMateFor(c.bestEval, c.move.color) || isMateFor(c.afterEval, c.move.color)) return null;
    const n = c.bestEval.moves;
    return { text: say(c, `Vous aviez un mat en ${n}.`, `Votre adversaire avait un mat en ${n}.`) };
  },

  hangs(c) {
    const reply = firstReply(c);
    if (!reply || !reply.move.captured) return null;
    const target = c.safetyAfter[reply.move.to];
    if (!target || target.color !== c.move.color || !target.inDanger) return null;
    return {
      text: say(c, `Ce coup laisse ${pieceName(target.type, target.color, c.me)} en prise.`,
        `Votre adversaire laisse ${pieceName(target.type, target.color, c.me, true)} en prise.`),
      arrows: [moveArrow(c, reply.move)],
      squares: [{ square: reply.move.to, color: COLORS.danger }],
    };
  },

  allowsFork(c) {
    const reply = firstReply(c);
    if (!reply) return null;
    const targets = forkTargets(reply.chess.fen(), reply.move.to, reply.move.color);
    if (targets.length < 2) return null;
    const names = listFr(targets.slice(0, 2).map((t) => pieceName(t.type, t.color, c.me, true)));
    return {
      text: say(c, `Cela permet une fourchette sur ${names}.`, `Votre adversaire permet une fourchette sur ${names}.`),
      arrows: [moveArrow(c, reply.move)],
    };
  },

  losesMaterial(c) {
    const lost = lostMaterial(c);
    if (!lost) return null;
    const reply = firstReply(c);
    return {
      text: say(c, `Vous allez finir par perdre ${materialFr(lost)}.`, `Votre adversaire va finir par perdre ${materialFr(lost)}.`),
      arrows: reply ? [moveArrow(c, reply.move)] : [],
    };
  },

  allowsPin(c) {
    const found = goodReplies(c).map((reply) => ({
      reply,
      pin: newTactics(c.fenAfter, reply.chess.fen(), reply.move.color)
        .find((t) => t.kind === 'pin' && !pinAfterBest(c, reply.move, t)),
    })).find((x) => x.pin);
    if (!found) return null;
    const { reply, pin } = found;
    const front = pieceName(pin.front.type, pin.front.color, c.me);
    const guarded = defendedBy(pieceSafety(reply.chess.fen()), pin.front.square);
    const arrows = [moveArrow(c, reply.move)];
    const what = guarded
      ? `${front}, qui défend ${pieceName(guarded.type, guarded.color, c.me)}`
      : `${front} contre ${pieceName(pin.back.type, pin.back.color, c.me)}`;
    return {
      text: say(c, `Cela permet à votre adversaire de clouer ${what}.`, `Cela vous permet de clouer ${what}.`),
      arrows,
      squares: [{ square: pin.front.square, color: COLORS.danger }],
    };
  },

  /** Fallback for a bad move: the opponent's best answer, when it attacks one of the mover's pieces. */
  allowsReply(c) {
    const reply = firstReply(c);
    // The opponent's slight inaccuracy: my chances are for my own turn, not for this comment.
    if (!reply || (!c.isMe && (!c.showBest || c.cls === 'inaccuracy'))) return null;
    const target = Object.entries(pieceSafety(reply.chess.fen()))
      .filter(([, info]) => info.color === c.move.color && info.type !== 'p' && info.inDanger
        && info.attackers.some((a) => a.square === reply.move.to))
      .sort(([, x], [, y]) => VALUES[y.type] - VALUES[x.type])[0];
    if (!target) return null; // a quiet answer says nothing about why the move was bad
    const [, info] = target;
    const what = `${reply.move.san}, qui attaque ${pieceName(info.type, info.color, c.me, !c.isMe)}`;
    return {
      text: say(c, `Cela permet à votre adversaire de jouer ${what}.`, `Cela vous permet de jouer ${what}.`),
      arrows: [moveArrow(c, reply.move)],
    };
  },

};

const GOOD = {
  mateGiven(c) {
    return c.chess.isCheckmate() ? { text: 'Échec et mat !' } : null;
  },

  createsFork(c) {
    const targets = forkTargets(c.fenAfter, c.move.to, c.move.color);
    if (targets.length < 2) return null;
    const names = listFr(targets.slice(0, 2).map((t) => pieceName(t.type, t.color, c.me)));
    return {
      text: say(c, `Fourchette : vous attaquez ${names}.`, `Fourchette : votre adversaire attaque ${names}.`),
      arrows: targets.slice(0, 2).map((t) => ({ from: c.move.to, to: t.square, color: COLORS.idea })),
    };
  },

  /** A capture the opponent must take back with a pawn, leaving doubled (isolated) pawns. */
  doublesPawns(c) {
    if (!c.move.captured) return null;
    const reply = firstReply(c);
    if (!reply || reply.move.piece !== 'p' || !reply.move.captured || reply.move.to !== c.move.to) return null;
    const victim = reply.move.color;
    const before = pawnFiles(c.fenAfter, victim);
    const after = pawnFiles(reply.chess.fen(), victim);
    const file = reply.move.to[0];
    if ((before[file] || []).length >= 2 || (after[file] || []).length < 2) return null;
    const i = FILES.indexOf(file);
    const isolated = ![FILES[i - 1], FILES[i + 1]].some((f) => f && after[f]);
    const kind = isolated ? 'des pions doublés isolés' : 'des pions doublés';
    return {
      text: say(c, `Vous obligez votre adversaire à avoir ${kind}, ce qui affaiblit sa structure de pions.`,
        `Votre adversaire vous oblige à avoir ${kind}, ce qui affaiblit votre structure de pions.`),
      squares: after[file].map((square) => ({ square, color: COLORS.danger })),
    };
  },

  discoveredAttack(c) {
    for (const [sq, info] of Object.entries(c.safetyAfter)) {
      if (info.color === c.move.color || info.type === 'p') continue;
      const newAttacker = info.attackers.find((a) => a.square !== c.move.to
        && !(c.safetyBefore[sq] && c.safetyBefore[sq].attackers.some((b) => b.square === a.square)));
      if (newAttacker && (info.inDanger || info.type === 'k')) {
        const target = pieceName(info.type, info.color, c.me);
        return {
          text: `Attaque à la découverte sur ${target}.`,
          arrows: [{ from: newAttacker.square, to: sq, color: COLORS.idea }],
        };
      }
    }
    return null;
  },

  createsLineTactic(c) {
    const t = newTactics(c.fen, c.fenAfter, c.move.color)[0];
    if (!t) return null;
    const front = pieceName(t.front.type, t.front.color, c.me);
    const back = pieceName(t.back.type, t.back.color, c.me);
    const arrows = lineArrows(t.from, t);
    const squares = [{ square: t.front.square, color: COLORS.danger }];
    if (t.kind === 'skewer') {
      return { text: `Enfilade : ${front} doit bouger et ${back} tombera.`, arrows, squares };
    }
    const guarded = defendedBy(c.safetyAfter, t.front.square);
    if (guarded) {
      const g = pieceName(guarded.type, guarded.color, c.me);
      arrows.push({ from: t.front.square, to: guarded.square, color: COLORS.danger });
      return {
        text: say(c, `Vous clouez ${front} : il ne peut plus défendre ${g}.`,
          `Votre adversaire cloue ${front} : il ne peut plus défendre ${g}.`),
        arrows,
        squares,
      };
    }
    return {
      text: say(c, `Vous clouez ${front} contre ${back}.`, `Votre adversaire cloue ${front} contre ${back}.`),
      arrows,
      squares,
    };
  },

  /** The move blocks or chases away a piece that pinned one of the mover's pieces. */
  unpins(c) {
    const enemy = opp(c.move.color);
    const after = new Set(findLineTactics(c.fenAfter, enemy).filter((t) => t.kind === 'pin').map((t) => t.front.square));
    const freed = findLineTactics(c.fen, enemy)
      .find((t) => t.kind === 'pin' && t.front.square !== c.move.from && !after.has(t.front.square));
    if (!freed) return null;
    const name = pieceName(freed.front.type, freed.front.color, c.me, true);
    const guarded = defendedBy(c.safetyAfter, freed.front.square);
    const tail = guarded ? `, qui peut de nouveau défendre ${pieceName(guarded.type, guarded.color, c.me, true)}` : '';
    return {
      text: say(c, `Ce coup libère ${name} cloué${tail}.`, `Votre adversaire libère ${name} cloué${tail}.`),
      arrows: guarded ? [
        { from: guarded.attackers[0].square, to: guarded.square, color: guarded.color === c.me ? COLORS.danger : COLORS.idea },
        { from: freed.front.square, to: guarded.square, color: COLORS.idea },
      ] : [],
    };
  },

  recaptures(c) {
    if (!c.isRecapture || !c.move.captured) return null;
    const name = `${article(c.move.captured)} ${NAMES[c.move.captured]}`;
    return { text: say(c, `Vous reprenez ${name}.`, `Votre adversaire reprend ${name}.`) };
  },

  capturedVulnerable(c) {
    if (!c.move.captured || c.move.captured === 'p') return null;
    const victim = c.safetyBefore[c.move.to];
    if (!victim || !victim.inDanger) return null;
    const name = `${FEMININE.has(c.move.captured) ? 'une' : 'un'} ${NAMES[c.move.captured]}`;
    return { text: say(c, `Vous avez capturé ${name} vulnérable.`, `Votre adversaire a capturé ${name} vulnérable.`) };
  },

  escapes(c) {
    const was = c.safetyBefore[c.move.from];
    const now = c.safetyAfter[c.move.to];
    if (!was || !was.inDanger || !now || now.inDanger || was.type === 'p') return null;
    const name = pieceName(was.type, c.move.color, c.me, true);
    return { text: say(c, `Ce coup met ${name} à l’abri.`, `Votre adversaire met ${name} à l’abri.`) };
  },

  defends(c) {
    for (const [sq, info] of Object.entries(c.safetyAfter)) {
      if (info.color !== c.move.color || sq === c.move.to) continue;
      const was = c.safetyBefore[sq];
      if (was && was.inDanger && !info.inDanger && info.defenders.some((d) => d.square === c.move.to)) {
        const name = pieceName(info.type, info.color, c.me, true);
        const e = FEMININE.has(info.type) ? 'e' : '';
        return {
          text: say(c, `Ce coup protège ${name} attaqué${e}.`, `Votre adversaire protège ${name} attaqué${e}.`),
          arrows: [{ from: c.move.to, to: sq, color: COLORS.idea }],
        };
      }
    }
    return null;
  },

  threatens(c) {
    // No threat when the attacker can simply be taken first (e.g. 13...cxb4, answered by axb4).
    const self = c.safetyAfter[c.move.to];
    if (self && self.inDanger) return null;
    const targets = Object.entries(c.safetyAfter)
      .filter(([, info]) => info.color !== c.move.color && info.inDanger && info.type !== 'p'
        && info.attackers.some((a) => a.square === c.move.to))
      .sort(([, x], [, y]) => VALUES[y.type] - VALUES[x.type]);
    if (!targets.length) return null;
    const [sq, info] = targets[0];
    const name = pieceName(info.type, info.color, c.me);
    return {
      text: say(c, `Vous menacez de prendre ${name}.`, `Votre adversaire menace de prendre ${name}.`),
      arrows: [{ from: c.move.to, to: sq, color: c.isMe ? COLORS.idea : COLORS.danger }],
    };
  },

  /** The moved piece now outnumbers the attackers of a piece or pawn that needed help. */
  protects(c) {
    const guarded = Object.entries(c.safetyAfter)
      .filter(([sq, info]) => sq !== c.move.to && info.color === c.move.color && info.type !== 'k'
        && info.attackers.length > 0 && info.defenders.some((d) => d.square === c.move.to)
        && !info.inDanger && info.defenders.length >= info.attackers.length
        && c.safetyBefore[sq] && needsHelp(c.safetyBefore[sq])
        && !c.safetyBefore[sq].defenders.some((d) => d.square === c.move.from))
      .sort(([, x], [, y]) => VALUES[y.type] - VALUES[x.type])[0];
    if (!guarded) return null;
    const [sq, info] = guarded;
    const name = pieceName(info.type, info.color, c.me, true);
    const attacker = [...info.attackers].sort((x, y) => VALUES[x.type] - VALUES[y.type])[0];
    return {
      text: say(c, `Ce coup protège ${name}.`, `Votre adversaire protège ${name}.`),
      arrows: [
        { from: c.move.to, to: sq, color: COLORS.idea },
        { from: attacker.square, to: sq, color: info.color === c.me ? COLORS.danger : COLORS.idea },
      ],
    };
  },

  /**
   * A pawn move that opens a diagonal for a bishop (the pawn not being en prise). The arrow points to
   * a square where the bishop would pin something, else to the square the pawn left.
   */
  opensLine(c) {
    if (c.move.piece !== 'p') return null;
    // A pawn that can be taken at once starts a fight in the centre: that is the point, not the bishop.
    if (c.safetyAfter[c.move.to].attackers.length) return null;
    const before = new Chess(c.fen);
    for (const row of c.chess.board()) {
      for (const p of row) {
        if (!p || p.color !== c.move.color || p.type !== 'b' || !BISHOP_HOMES.includes(p.square)) continue;
        const was = new Set(slidingReach(before, p.square, 'b').filter((sq) => !before.get(sq)));
        const gained = slidingReach(c.chess, p.square, 'b').filter((sq) => !was.has(sq) && !c.chess.get(sq));
        if (gained.length < 2) continue;
        const safe = gained.filter((sq) => c.chess.attackers(sq, opp(c.move.color)).length === 0);
        const target = safe.find((sq) => pinsFrom(c.fenAfter, p.square, sq))
          || (gained.includes(c.move.from) ? c.move.from : gained[0]);
        return {
          text: say(c, 'Ce coup libère le passage pour votre fou.', 'Votre adversaire libère le passage pour son fou.'),
          arrows: [{ from: p.square, to: target, color: COLORS.idea }],
        };
      }
    }
    return null;
  },

  /** In the opening: a knight that now controls central squares. */
  controlsCenter(c) {
    if (c.ply > OPENING_PLIES || c.move.piece !== 'n') return null;
    const covered = CENTER.filter((sq) => sq !== c.move.to
      && c.chess.attackers(sq, c.move.color).includes(c.move.to));
    if (!covered.length) return null;
    return {
      text: say(c, 'Ce coup étend votre contrôle du centre.', 'Votre adversaire étend son contrôle du centre.'),
      arrows: covered.map((to) => ({ from: c.move.to, to, color: COLORS.idea })),
    };
  },
};

// A bad move is explained by the danger it lets in, never by its own good intentions.
const BAD_ORDER = ['allowsMate', 'missedMate', 'hangs', 'allowsFork', 'allowsPin', 'losesMaterial'];
const TACTICAL_ORDER = ['mateGiven', 'createsFork', 'doublesPawns', 'discoveredAttack', 'createsLineTactic', 'recaptures',
  'unpins', 'capturedVulnerable', 'escapes', 'defends', 'threatens'];
// Positional remarks: not said about mistakes, misses and blunders.
const POSITIONAL_ORDER = ['opensLine', 'controlsCenter', 'protects'];
const DETECTORS = { ...BAD, ...GOOD };

/**
 * @param {object} p
 * @param {string} p.fen        position before the move
 * @param {string} p.uci        move played
 * @param {'w'|'b'} p.me        the player the coach talks to
 * @param {string} p.cls        classification of the move
 * @param {object} [p.before]   engine result before the move
 * @param {object} [p.after]    engine result after the move
 * @param {boolean} [p.showBest] whether the better move may be revealed
 * @param {boolean} [p.isRecapture] the move takes back on the square of the previous capture
 * @param {number} [p.ply]      index of the move in the game (0 = first move)
 * @returns {{ text: string, arrows: object[], squares: object[], motif: string } | null}
 */
export function coachComment({
  fen, uci, me, cls, before, after, showBest = true, isRecapture = false, ply = 0,
}) {
  const c = context({ fen, uci, me, before, after, showBest, isRecapture, ply, cls });
  if (!c) return null;
  // Each side's first move only names the opening: no positional remark.
  let order = ply < 2 ? TACTICAL_ORDER : [...TACTICAL_ORDER, ...POSITIONAL_ORDER];
  if (cls === 'miss') order = BAD_ORDER;
  else if (BAD_CLASSES.includes(cls)) order = [...BAD_ORDER, 'allowsReply'];
  for (const name of order) {
    const found = DETECTORS[name](c);
    if (found) return { arrows: [], squares: [], ...found, motif: name };
  }
  if (cls === 'miss') {
    return {
      text: say(c, 'Vous n’avez pas profité de l’erreur de votre adversaire.', 'Votre adversaire n’a pas profité de votre erreur.'),
      arrows: [],
      squares: [],
      motif: 'miss',
    };
  }
  return null;
}
