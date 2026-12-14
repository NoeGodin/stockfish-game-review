// Move classification and accuracy, based on win-percentage loss (lichess model).

// Labels follow chess.com's French review (Great = "Excellent", Excellent = "Très bien").
export const CLASSES = {
  brilliant: { label: 'Brillant', phrase: 'est un coup brillant', symbol: '!!', color: '#1baca6' },
  great: { label: 'Excellent', phrase: 'est un excellent coup', symbol: '!', color: '#5c8bb0' },
  book: { label: 'Théorique', phrase: 'est un coup théorique', symbol: '📖', color: '#a88865' },
  best: { label: 'Meilleur', phrase: 'est le meilleur coup', symbol: '★', color: '#81b64c' },
  excellent: { label: 'Très bien', phrase: 'est très bien', symbol: '👍', color: '#96bc4b' },
  good: { label: 'Bon', phrase: 'est un bon coup', symbol: '✓', color: '#95b776' },
  inaccuracy: { label: 'Imprécision', phrase: 'est une imprécision', symbol: '?!', color: '#f7c631' },
  mistake: { label: 'Erreur', phrase: 'est une erreur', symbol: '?', color: '#ffa459' },
  miss: { label: 'Manqué', phrase: 'est une occasion manquée', symbol: '✗', color: '#ff7769' },
  blunder: { label: 'Gaffe', phrase: 'est une gaffe', symbol: '??', color: '#fa412d' },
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
 */
export function classifyMove({
  color, played, before, afterEval, isBook, isSacrifice = false, isRecapture = false, prevLoss = 0,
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
  if (prevLoss >= MISS_PREV_LOSS && loss >= MISS_LOSS && loss <= prevLoss + MISS_MARGIN) {
    return { ...base, cls: 'miss' };
  }
  const match = LOSS_THRESHOLDS.find(([limit]) => loss < limit);
  return { ...base, cls: match ? match[1] : 'blunder' };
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
