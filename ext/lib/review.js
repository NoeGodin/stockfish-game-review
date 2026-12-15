// What the review shows for each move, without any DOM: grade, coach sentence, arrows, squares.
// Shared by the analysis page and the snapshot test (tests/review-snapshot.test.mjs).
import { CLASSES, classifyMove } from './classify.js';
import { COLORS, coachComment, materialLoss } from './motifs.js';
import { findSacrifice } from './sacrifice.js';

export const GOOD_CLASSES = ['brilliant', 'best', 'great', 'book'];
export const BAD_CLASSES = ['inaccuracy', 'mistake', 'miss', 'blunder'];

const evalOf = (result) => (result && result.lines[0] ? result.lines[0].evaluation : undefined);
const toArrow = (uci, color) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), color });

/** Which moves are still in the opening book, and the opening name reached at each ply. */
export function computeBook(game, book) {
  let inBook = true;
  let opening = book.lookup(game.positions[0]);
  const openingAt = [opening];
  const isBook = game.moves.map((m, i) => {
    const hit = book.lookup(game.positions[i + 1]);
    inBook = inBook && Boolean(hit);
    if (hit) opening = hit;
    openingAt.push(opening);
    return inBook;
  });
  return { isBook, openingAt };
}

/** Coach recapture: the move takes back on the square where the previous move captured. */
const coachRecapture = (moves, i) => i > 0 && Boolean(moves[i].captured) && Boolean(moves[i - 1].captured)
  && moves[i - 1].to === moves[i].to;

/**
 * Grade of move `i`, or null while the engine has not reached both positions.
 * @param {{ game, results, isBook: boolean[], infos: object[] }} review
 */
export function classifyAt({ game, results, isBook, infos }, i) {
  const before = results[i];
  const afterEval = evalOf(results[i + 1]);
  if (!before || !before.lines.length || !afterEval) return null;
  return classifyMove({
    color: game.moves[i].color,
    played: game.moves[i].uci,
    before,
    afterEval,
    isBook: isBook[i],
    isSacrifice: Boolean(findSacrifice(game.positions[i], game.moves[i].uci)),
    // Grading counts any capture landing where the previous move went (taking the piece that just moved too).
    isRecapture: i > 0 && Boolean(game.moves[i].captured) && game.moves[i - 1].captured !== null
      && game.moves[i - 1].to === game.moves[i].to,
    prevLoss: i > 0 && infos[i - 1] ? infos[i - 1].loss : 0,
    losesMaterial: materialLoss({
      fen: game.positions[i], uci: game.moves[i].uci, before, after: results[i + 1],
    }) > 0,
  });
}

/** Coach sentence + visuals for move `idx` of the game, told to `me`. */
export function coachFor({ game, results, infos }, idx, me, showBest) {
  if (idx < 0 || !infos[idx]) return null;
  return coachComment({
    fen: game.positions[idx],
    uci: game.moves[idx].uci,
    me,
    cls: infos[idx].cls,
    before: results[idx],
    after: results[idx + 1],
    showBest,
    ply: idx,
    isRecapture: coachRecapture(game.moves, idx),
  });
}

/** Coach squares; on a bad move they take the colour of its grade (like the move badge). */
export function coachSquares(coach, cls) {
  if (!coach) return [];
  if (!BAD_CLASSES.includes(cls)) return coach.squares;
  return coach.squares.map((sq) => ({ ...sq, color: CLASSES[cls].color }));
}

/** Coach arrows, plus the best-move arrow; arrows revealing my moves only while "M" is on. */
export function boardArrows(coach, best, showBest) {
  const arrows = coach ? coach.arrows.filter((a) => showBest || !a.spoiler) : [];
  if (showBest && best && !arrows.some((a) => a.from === best.from && a.to === best.to)) arrows.push(best);
  return arrows;
}

/**
 * Everything drawn for the move leading to `ply` (ply >= 1).
 * @returns {{ cls: string|null, coach: object|null, arrows: object[], squares: object[] }}
 */
export function moveView(review, ply, me, showBest) {
  const { game, results, infos } = review;
  const last = game.moves[ply - 1];
  const info = infos[ply - 1];
  const before = results[ply - 1];
  const coach = coachFor(review, ply - 1, me, showBest);
  // Better move: blue for mine, green for the opponent's (so it never looks like my answer).
  const bestColor = last.color === me ? COLORS.best : COLORS.theirBest;
  const best = info && !GOOD_CLASSES.includes(info.cls) && before && before.best ? toArrow(before.best, bestColor) : null;
  return {
    cls: info ? info.cls : null,
    coach,
    arrows: boardArrows(coach, best, showBest),
    squares: info ? coachSquares(coach, info.cls) : [],
  };
}
