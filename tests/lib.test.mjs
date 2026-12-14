import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeTCN } from 'chess-tcn';
import { decodeTcn } from '../ext/lib/tcn.js';
import { parseBestMove, parseInfoLine } from '../ext/lib/uci.js';
import { classifyMove, formatEval, gameAccuracy, moveAccuracy, winPercent } from '../ext/lib/classify.js';
import { gameFromChesscom, parseGameUrl } from '../ext/lib/chesscom.js';
import { parsePgn, pvToSan, terminalStatus } from '../ext/lib/game.js';
import { createOpeningBook } from '../ext/lib/openings.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/live-120000000000.json', import.meta.url)));
const openings = JSON.parse(readFileSync(new URL('../ext/data/openings.json', import.meta.url)));
const cp = (v) => ({ kind: 'cp', cp: v });

test('decodeTcn matches reference chess-tcn decoder', () => {
  const ref = decodeTCN(fixture.game.moveList).map(({ from, to, promotion }) => (promotion ? { from, to, promotion } : { from, to }));
  assert.deepEqual(decodeTcn(fixture.game.moveList), ref);
});

test('decodeTcn rejects odd-length input', () => {
  assert.throws(() => decodeTcn('abc'), /invalide/);
});

test('gameFromChesscom replays the full game', () => {
  const game = gameFromChesscom(fixture);
  assert.equal(game.moves.length, fixture.game.plyCount);
  assert.equal(game.positions.length, fixture.game.plyCount + 1);
  assert.equal(game.headers.White, 'WhitePlayer');
  assert.equal(game.myColor, 'w'); // players.bottom is White in the fixture
});

test('gameFromChesscom refuses unfinished games', () => {
  const live = { ...fixture, game: { ...fixture.game, isFinished: false } };
  assert.throws(() => gameFromChesscom(live), /terminée/);
});

test('parseGameUrl handles chess.com URL shapes', () => {
  assert.deepEqual(parseGameUrl('https://www.chess.com/game/live/120000000000'), { type: 'live', id: '120000000000' });
  assert.deepEqual(parseGameUrl('https://www.chess.com/game/daily/555?move=3'), { type: 'daily', id: '555' });
  assert.deepEqual(parseGameUrl('https://www.chess.com/analysis/game/live/42'), { type: 'live', id: '42' });
  assert.deepEqual(parseGameUrl('https://www.chess.com/game/42'), { type: null, id: '42' });
  assert.equal(parseGameUrl('https://www.chess.com/home'), null);
});

test('parseInfoLine converts scores to White POV', () => {
  const w = parseInfoLine('info depth 12 seldepth 15 multipv 1 score cp 35 nodes 1 pv e2e4 e7e5', 'w');
  assert.deepEqual(w, { depth: 12, multipv: 1, evaluation: cp(35), pv: ['e2e4', 'e7e5'] });
  const b = parseInfoLine('info depth 12 multipv 2 score cp 35 pv e7e5', 'b');
  assert.deepEqual(b.evaluation, cp(-35));
  const mate = parseInfoLine('info depth 5 score mate -2 pv a1a2', 'b');
  assert.deepEqual(mate.evaluation, { kind: 'mate', moves: 2, side: 'w' });
  assert.equal(parseInfoLine('info depth 3 score cp 10 lowerbound pv e2e4', 'w'), null);
  assert.equal(parseInfoLine('info string NNUE', 'w'), null);
});

test('parseBestMove', () => {
  assert.equal(parseBestMove('bestmove e2e4 ponder e7e5'), 'e2e4');
  assert.equal(parseBestMove('bestmove (none)'), null);
  assert.equal(parseBestMove('info depth 1'), undefined);
});

test('winPercent and accuracy', () => {
  assert.equal(winPercent(cp(0)), 50);
  assert.ok(winPercent(cp(300)) > 75);
  assert.equal(winPercent({ kind: 'mate', moves: 3, side: 'b' }), 0);
  assert.ok(moveAccuracy(50, 50) >= 99);
  assert.ok(moveAccuracy(80, 20) < 10);
  assert.equal(gameAccuracy([]), null);
  assert.ok(Math.abs(gameAccuracy([100, 100]) - 100) < 1e-9);
});

test('classifyMove: book, best, great, blunder', () => {
  const before = { lines: [{ evaluation: cp(30), pv: ['e2e4'] }, { evaluation: cp(20), pv: ['d2d4'] }] };
  assert.equal(classifyMove({ color: 'w', played: 'e2e4', before, afterEval: cp(30), isBook: true }).cls, 'book');
  assert.equal(classifyMove({ color: 'w', played: 'e2e4', before, afterEval: cp(30), isBook: false }).cls, 'best');
  assert.equal(classifyMove({ color: 'w', played: 'd2d4', before, afterEval: cp(20), isBook: false }).cls, 'excellent');
  assert.equal(classifyMove({ color: 'w', played: 'g2g4', before, afterEval: cp(-500), isBook: false }).cls, 'blunder');
  const only = { lines: [{ evaluation: cp(50), pv: ['a1a8'] }, { evaluation: cp(-400), pv: ['h2h3'] }] };
  assert.equal(classifyMove({ color: 'w', played: 'a1a8', before: only, afterEval: cp(50), isBook: false }).cls, 'great');
  // Black perspective: eval going up for White is a loss for Black.
  const bBefore = { lines: [{ evaluation: cp(0), pv: ['e7e5'] }] };
  assert.equal(classifyMove({ color: 'b', played: 'f7f6', before: bBefore, afterEval: cp(150), isBook: false }).cls, 'mistake');
});

test('formatEval', () => {
  assert.equal(formatEval(cp(123)), '+1.2');
  assert.equal(formatEval(cp(-50)), '-0.5');
  assert.equal(formatEval({ kind: 'mate', moves: 3, side: 'b' }), '-M3');
  assert.equal(formatEval({ kind: 'mate', moves: 0, side: 'w' }), '1-0');
});

test('parsePgn, pvToSan, terminalStatus', () => {
  const g = parsePgn('[White "A"]\n\n1. f3 e5 2. g4 Qh4# 0-1');
  assert.equal(g.moves.length, 4);
  assert.equal(g.headers.White, 'A');
  assert.deepEqual(terminalStatus(g.positions[4]), { kind: 'mate', moves: 0, side: 'b' });
  assert.equal(terminalStatus(g.positions[0]), null);
  assert.deepEqual(pvToSan(g.positions[0], ['e2e4', 'e7e5', 'zzzz']), ['e4', 'e5']);
  assert.throws(() => parsePgn('pas un pgn'), /PGN|coup/);
});

test('opening book lookup', () => {
  const book = createOpeningBook(openings);
  const g = parsePgn('1. e4 e6 2. d4 d5');
  assert.equal(book.lookup(g.positions[2]).name, 'French Defense');
  assert.equal(book.lookup(g.positions[4]).eco, 'C00');
});
