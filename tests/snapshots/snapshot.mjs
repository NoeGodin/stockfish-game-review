// Replays a saved game with its saved engine results and records what the review shows for
// every move: grade, coach sentence, arrows, coloured squares and the better move.
// The engine is not run: only our rules (grading, coach, arrows) are exercised.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { explain } from '../../ext/lib/explain.js';
import { parsePgn } from '../../ext/lib/game.js';
import { createOpeningBook } from '../../ext/lib/openings.js';
import { classifyAt, computeBook, moveView } from '../../ext/lib/review.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SNAPSHOT_DIR = path.join(ROOT, 'tests/snapshots');

const book = createOpeningBook(JSON.parse(fs.readFileSync(path.join(ROOT, 'ext/data/openings.json'), 'utf8')));
const arrowKey = (a) => `${a.from}${a.to} ${a.color}${a.spoiler ? ' (caché sans M)' : ''}`;

/** Names of the saved games: tests/snapshots/<name>.input.json */
export const snapshotNames = () => fs.readdirSync(SNAPSHOT_DIR)
  .filter((f) => f.endsWith('.input.json')).map((f) => f.replace('.input.json', ''));

export const expectedPath = (name) => path.join(SNAPSHOT_DIR, `${name}.expected.json`);

/** What the review shows for each move of the saved game `name`. */
export function computeSnapshot(name) {
  const input = JSON.parse(fs.readFileSync(path.join(SNAPSHOT_DIR, `${name}.input.json`), 'utf8'));
  const game = parsePgn(input.pgn);
  const { isBook } = computeBook(game, book);
  const review = { game, results: input.results, isBook, infos: [] };
  game.moves.forEach((_, i) => { review.infos[i] = classifyAt(review, i); });
  return game.moves.map((move, i) => {
    const view = moveView(review, i + 1, input.me, true);
    const text = explain({ fen: game.positions[i], move, info: review.infos[i], before: input.results[i], after: input.results[i + 1] });
    const number = Math.floor(i / 2) + 1;
    return {
      move: `${number}${move.color === 'w' ? '.' : '...'} ${move.san}`,
      grade: view.cls,
      coach: view.coach ? view.coach.text : null,
      arrows: view.arrows.map(arrowKey),
      squares: view.squares.map((s) => `${s.square} ${s.color}`),
      best: text.best ? `${text.best.san} — ${text.best.why}` : null,
    };
  });
}

const FIELDS = { grade: 'note', coach: 'coach', arrows: 'flèches', squares: 'cases', best: 'meilleur coup' };
const show = (v) => (Array.isArray(v) ? `[${v.join(', ')}]` : JSON.stringify(v));

/** Human-readable list of what changed, one line per field per move. */
export function diffSnapshot(expected, actual) {
  const lines = [];
  const n = Math.max(expected.length, actual.length);
  for (let i = 0; i < n; i += 1) {
    const e = expected[i] || {};
    const a = actual[i] || {};
    for (const [key, label] of Object.entries(FIELDS)) {
      if (show(e[key]) !== show(a[key])) lines.push(`${a.move || e.move} · ${label} : ${show(e[key])} → ${show(a[key])}`);
    }
  }
  return lines;
}
