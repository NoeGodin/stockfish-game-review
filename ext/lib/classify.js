// Move classification and accuracy, based on win-percentage loss (lichess model).

// Labels and colours follow chess.com's French review (Great = "Excellent", Excellent = "Très bien").
// Icons are flat white glyphs (inline SVG or text), never emoji.
const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const ICONS = {
  star: svg('<path fill="#fff" d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/>'),
  thumb: svg('<path fill="#fff" d="M2 10h4v11H2zM8 21h9.5c.9 0 1.6-.6 1.8-1.4l1.6-6.8c.3-1.2-.7-2.3-1.9-2.3H14l.8-4.1c.2-1-.4-2-1.4-2.3L12.6 4 8 9.6z"/>'),
  check: svg('<path fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/>'),
  book: svg('<path fill="#fff" d="M3 5.5C5.8 4.6 8.6 4.8 11 6.3V20c-2.4-1.4-5.2-1.6-8-.8zM13 6.3c2.4-1.5 5.2-1.7 8-.8v13.7c-2.8-.8-5.6-.6-8 .8z"/>'),
  cross: svg('<path fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
};

export const CLASSES = {
  brilliant: { label: 'Brillant', phrase: 'est un coup brillant', icon: '!!', color: '#1baca6' },
  great: { label: 'Excellent', phrase: 'est un excellent coup', icon: '!', color: '#5c8bb0' },
  book: { label: 'Théorique', phrase: 'est un coup théorique', icon: ICONS.book, color: '#a88865' },
  best: { label: 'Meilleur', phrase: 'est le meilleur coup', icon: ICONS.star, color: '#81b64c' },
  excellent: { label: 'Très bien', phrase: 'est très bien', icon: ICONS.thumb, color: '#81b64c' },
  good: { label: 'Bon', phrase: 'est un bon coup', icon: ICONS.check, color: '#95b776' },
  inaccuracy: { label: 'Imprécision', phrase: 'est une imprécision', icon: '?!', color: '#f7c045' },
  mistake: { label: 'Erreur', phrase: 'est une erreur', icon: '?', color: '#ffa459' },
  miss: { label: 'Manqué', phrase: 'est une occasion manquée', icon: ICONS.cross, color: '#ff7769' },
  blunder: { label: 'Gaffe', phrase: 'est une gaffe', icon: '??', color: '#fa412d' },
};

const LOSS_THRESHOLDS = [
  [2, 'excellent'],
  [5, 'good'],
  [10, 'inaccuracy'],
  [20, 'mistake'],
];
const ONLY_MOVE_GAP = 10; // win% gap between 1st and 2nd engine line for a "great" move
const MISS_PREV_LOSS = 10; // opponent's previous move gave away at least this much win%...
const MISS_LOSS = 10; // ...and this move gives back at least this much: "miss"
const MISS_MARGIN = 5; // losing more than the gift (+ margin) is graded as a normal mistake/blunder
const GREAT_MIN_WIN = 30; // a "great" move must keep the mover at least this well off
const BRILLIANT_MAX_LOSS = 2; // a brilliant sacrifice must be best or nearly
const BRILLIANT_MIN_WIN = 50; // ...must not leave the mover worse off
const BRILLIANT_MAX_WIN_BEFORE = 90; // ...and is not awarded in an already crushing position
const DECIDED_WIN = 25; // below this win% (about 3 pawns down, or above 100 minus it) a pawn changes little

/** White win percentage (0-100) for a White-POV eval. */
export function winPercent(evaluation) {
  if (evaluation.kind === 'mate') return evaluation.side === 'w' ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, evaluation.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export const moverWin = (evaluation, color) => (color === 'w' ? winPercent(evaluation) : 100 - winPercent(evaluation));

export function moveAccuracy(winBefore, winAfter) {
  const loss = Math.max(0, winBefore - winAfter);
  const acc = 103.1668100711649 * Math.exp(-0.04354415386753951 * loss) - 3.166924740191411 + 1;
  return Math.max(0, Math.min(100, acc));
}

/** Game accuracy: average of arithmetic and harmonic means of move accuracies. */
export function gameAccuracy(accuracies) {
  if (accuracies.length === 0) return null;
  const mean = accuracies.reduce((a, b) => a + b, 0) / accuracies.length;
  const harmonic = accuracies.length / accuracies.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return (mean + harmonic) / 2;
}

/**
 * @param {object} p
 * @param {'w'|'b'} p.color      side that played the move
 * @param {string} p.played      uci of the move played
 * @param {object} p.before      engine result of the position before ({ lines:[{evaluation,pv}] })
 * @param {object} p.afterEval   White-POV eval of the position after the move
 * @param {boolean} p.isBook
 * @param {boolean} [p.isSacrifice]  the move leaves a piece en prise (see sacrifice.js)
 * @param {boolean} [p.isRecapture]  the move takes back on the square of the opponent's capture
 * @param {number} [p.prevLoss]      win% the opponent's previous move gave away
 * @param {boolean} [p.losesMaterial] the engine line shows the move giving away material
 */
export function classifyMove({
  color, played, before, afterEval, isBook, isSacrifice = false, isRecapture = false, prevLoss = 0,
  losesMaterial = false,
}) {
  const bestLine = before.lines[0];
  const winBefore = moverWin(bestLine.evaluation, color);
  const winAfter = moverWin(afterEval, color);
  const loss = Math.max(0, winBefore - winAfter);
  const accuracy = moveAccuracy(winBefore, winAfter);
  const base = { loss, accuracy, winBefore, winAfter };

  if (isBook) return { ...base, cls: 'book' };
  if (isSacrifice && loss < BRILLIANT_MAX_LOSS && winAfter >= BRILLIANT_MIN_WIN
    && winBefore < BRILLIANT_MAX_WIN_BEFORE) {
    return { ...base, cls: 'brilliant' };
  }
  if (played === bestLine.pv[0]) {
    const second = before.lines[1];
    const isOnlyMove = second && !isRecapture && winAfter >= GREAT_MIN_WIN
      && winBefore - moverWin(second.evaluation, color) >= ONLY_MOVE_GAP;
    return { ...base, cls: isOnlyMove ? 'great' : 'best' };
  }
  // Same score as the engine's move, as shown to the player: just as good.
  if (formatEval(afterEval) === formatEval(bestLine.evaluation)) return { ...base, cls: 'best' };
  if (prevLoss >= MISS_PREV_LOSS && loss >= MISS_LOSS && loss <= prevLoss + MISS_MARGIN) {
    return { ...base, cls: 'miss' };
  }
  const match = LOSS_THRESHOLDS.find(([limit]) => loss < limit);
  const cls = match ? match[1] : 'blunder';
  // Giving away material is never a good move while the game is still open, even when the eval barely moves.
  const isOpen = winBefore > DECIDED_WIN && winBefore < 100 - DECIDED_WIN;
  if (losesMaterial && isOpen && ['excellent', 'good'].includes(cls)) return { ...base, cls: 'inaccuracy' };
  return { ...base, cls };
}

/** Plain-language reading of a White-POV eval, e.g. "Blancs nettement mieux". */
export function describeEval(evaluation) {
  if (evaluation.kind === 'mate') {
    const side = evaluation.side === 'w' ? 'Blancs' : 'Noirs';
    return evaluation.moves === 0 ? `mat, victoire des ${side}` : `les ${side} matent en ${evaluation.moves}`;
  }
  const abs = Math.abs(evaluation.cp);
  const side = evaluation.cp > 0 ? 'Blancs' : 'Noirs';
  if (abs < 30) return 'égalité';
  if (abs < 100) return `${side} légèrement mieux`;
  if (abs < 250) return `${side} nettement mieux`;
  return `${side} gagnants`;
}

export function formatEval(evaluation) {
  if (evaluation.kind === 'mate') {
    if (evaluation.moves === 0) return evaluation.side === 'w' ? '1-0' : '0-1';
    return `${evaluation.side === 'w' ? '' : '-'}M${evaluation.moves}`;
  }
  const v = evaluation.cp / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}
