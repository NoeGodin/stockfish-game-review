// Coach comment: one sentence per move, chosen among detected tactical motifs, plus the
// arrows / highlighted squares that illustrate it. Speaks to one player ("vous" = `me`).
// Colours follow chess.com's coach: orange = idea of the move, blue = opponent's answer,
// red = danger / lost piece, green = better move.
import { Chess } from '../vendor/chess.js';
import { pieceSafety, VALUES } from './safety.js';

export const COLORS = { idea: '#f0a030', reply: '#3d9be9', danger: '#e5483b', better: '#15781b' };

const NAMES = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const FEMININE = new Set(['r', 'q']);
const BAD_CLASSES = ['inaccuracy', 'mistake', 'miss', 'blunder'];
const FILES = 'abcdefgh';
const DIRS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};
DIRS.q = [...DIRS.b, ...DIRS.r];
const LINE_PLIES = 8;
const MATERIAL = { 1: 'un pion', 2: 'deux pions', 3: 'une pièce', 5: 'une tour', 9: 'la dame' };

const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const opp = (c) => (c === 'w' ? 'b' : 'w');
const materialFr = (n) => MATERIAL[n] || `${n} points de matériel`;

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

const delta = (fen, line, color) => {
  const { fens } = playLine(fen, line);
  return material(fens[fens.length - 1], color) - material(fen, color);
};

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

const lineArrows = (from, t) => [
  { from, to: t.front.square, color: COLORS.idea },
  { from: t.front.square, to: t.back.square, color: COLORS.idea },
];

/** Builds the context shared by all detectors. */
function context({ fen, uci, me, before, after, showBest, isRecapture }) {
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
    bestPv,
    replyPv,
    bestEval: before && before.lines[0] ? before.lines[0].evaluation : null,
    afterEval: after && after.lines[0] ? after.lines[0].evaluation : null,
    safetyBefore: pieceSafety(fen),
    safetyAfter: pieceSafety(fenAfter),
  };
}

const isMateFor = (ev, color) => ev && ev.kind === 'mate' && ev.side === color && ev.moves > 0;
const say = (c, mine, theirs) => (c.isMe ? mine : theirs);

// --- Detectors: each returns { text, arrows?, squares? } or null. -------------------------

const DETECTORS = {
  mateGiven(c) {
    return c.chess.isCheckmate() ? { text: 'Échec et mat !' } : null;
  },

  allowsMate(c) {
    if (!isMateFor(c.afterEval, opp(c.move.color)) || !c.replyPv[0]) return null;
    const n = c.afterEval.moves;
    return {
      text: say(c, `Cela permet à votre adversaire de mater en ${n}.`, `Cela vous permet de mater en ${n}.`),
      arrows: [{ ...toMove(c.replyPv[0]), color: COLORS.reply }],
    };
  },

  missedMate(c) {
    if (!isMateFor(c.bestEval, c.move.color) || isMateFor(c.afterEval, c.move.color)) return null;
    const n = c.bestEval.moves;
    return { text: say(c, `Vous aviez un mat en ${n}.`, `Votre adversaire avait un mat en ${n}.`) };
  },

  hangs(c) {
    const reply = c.replyPv[0] && safeMove(c.fenAfter, c.replyPv[0]);
    if (!reply || !reply.move.captured) return null;
    const target = c.safetyAfter[reply.move.to];
    if (!target || target.color !== c.move.color || !target.inDanger) return null;
    return {
      text: `Ce coup laisse ${pieceName(target.type, target.color, c.me)} en prise.`,
      arrows: [{ from: reply.move.from, to: reply.move.to, color: COLORS.reply }],
      squares: [{ square: reply.move.to, color: COLORS.danger }],
    };
  },

  allowsFork(c) {
    const reply = c.replyPv[0] && safeMove(c.fenAfter, c.replyPv[0]);
    if (!reply) return null;
    const targets = forkTargets(reply.chess.fen(), reply.move.to, reply.move.color);
    if (targets.length < 2) return null;
    const names = listFr(targets.slice(0, 2).map((t) => pieceName(t.type, t.color, c.me, true)));
    return {
      text: say(c, `Cela permet une fourchette sur ${names}.`, `Votre adversaire permet une fourchette sur ${names}.`),
      arrows: [
        { from: reply.move.from, to: reply.move.to, color: COLORS.reply },
        ...targets.slice(0, 2).map((t) => ({ from: reply.move.to, to: t.square, color: COLORS.danger })),
      ],
    };
  },

  losesMaterial(c) {
    const lost = -delta(c.fen, [c.move.lan, ...c.replyPv], c.move.color);
    const bestLost = c.bestPv.length ? -delta(c.fen, c.bestPv, c.move.color) : lost;
    if (lost < 1 || lost - bestLost < 1) return null;
    const { moves } = playLine(c.fenAfter, c.replyPv);
    const capture = moves.find((m) => m.color !== c.move.color && m.captured);
    return {
      text: say(c, `Vous allez finir par perdre ${materialFr(lost)}.`, `Votre adversaire va finir par perdre ${materialFr(lost)}.`),
      arrows: capture ? [{ from: capture.from, to: capture.to, color: COLORS.reply }] : [],
      squares: capture ? [{ square: capture.to, color: COLORS.danger }] : [],
    };
  },

  allowsPin(c) {
    const reply = c.replyPv[0] && safeMove(c.fenAfter, c.replyPv[0]);
    if (!reply) return null;
    const pin = newTactics(c.fenAfter, reply.chess.fen(), reply.move.color).find((t) => t.kind === 'pin');
    if (!pin) return null;
    return {
      text: say(c, `Votre adversaire peut clouer ${pieceName(pin.front.type, pin.front.color, c.me)} contre ${pieceName(pin.back.type, pin.back.color, c.me)}.`,
        `Vous pouvez clouer ${pieceName(pin.front.type, pin.front.color, c.me)} contre ${pieceName(pin.back.type, pin.back.color, c.me)}.`),
      arrows: [{ ...toMove(c.replyPv[0]), color: COLORS.reply }, ...lineArrows(reply.move.to, pin)],
      squares: [{ square: pin.front.square, color: COLORS.danger }],
    };
  },

  missedCapture(c) {
    if (!c.showBest || !c.bestPv[0] || c.bestPv[0] === c.move.lan) return null;
    const best = safeMove(c.fen, c.bestPv[0]);
    if (!best || !best.move.captured) return null;
    const gain = delta(c.fen, c.bestPv, c.move.color) - delta(c.fen, [c.move.lan, ...c.replyPv], c.move.color);
    if (gain < 1) return null;
    const victim = pieceName(best.move.captured, opp(c.move.color), c.me);
    return {
      text: say(c, `Vous pouviez prendre ${victim} en ${best.move.to}.`, `Votre adversaire pouvait prendre ${victim} en ${best.move.to}.`),
      arrows: [{ from: best.move.from, to: best.move.to, color: COLORS.better }],
    };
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

  createsLineTactic(c) {
    const t = newTactics(c.fen, c.fenAfter, c.move.color)[0];
    if (!t) return null;
    const front = pieceName(t.front.type, t.front.color, c.me);
    const back = pieceName(t.back.type, t.back.color, c.me);
    const text = t.kind === 'pin'
      ? say(c, `Vous clouez ${front} contre ${back}.`, `Votre adversaire cloue ${front} contre ${back}.`)
      : say(c, `Enfilade : ${front} doit bouger et ${back} tombera.`, `Enfilade : ${front} doit bouger et ${back} tombera.`);
    return { text, arrows: lineArrows(t.from, t), squares: [{ square: t.front.square, color: COLORS.danger }] };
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

  recaptures(c) {
    if (!c.isRecapture || !c.move.captured) return null;
    const name = `${FEMININE.has(c.move.captured) ? 'la' : 'le'} ${NAMES[c.move.captured]}`;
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
};

const BAD_ORDER = ['allowsMate', 'missedMate', 'hangs', 'allowsFork', 'losesMaterial', 'allowsPin', 'missedCapture'];
const GOOD_ORDER = ['mateGiven', 'createsFork', 'discoveredAttack', 'createsLineTactic', 'recaptures', 'capturedVulnerable',
  'escapes', 'defends', 'threatens'];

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
 * @returns {{ text: string, arrows: object[], squares: object[] } | null}
 */
export function coachComment({
  fen, uci, me, cls, before, after, showBest = true, isRecapture = false,
}) {
  const c = context({ fen, uci, me, before, after, showBest, isRecapture });
  if (!c) return null;
  const order = BAD_CLASSES.includes(cls) ? [...BAD_ORDER, ...GOOD_ORDER] : ['mateGiven', ...GOOD_ORDER];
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
