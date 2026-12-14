import test from 'node:test';
import assert from 'node:assert/strict';
import { explain, material, materialDelta, moveFeatures } from '../ext/lib/explain.js';
import { parsePgn } from '../ext/lib/game.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const cp = (v) => ({ kind: 'cp', cp: v });

test('material balance', () => {
  assert.equal(material(START, 'w'), 0);
  assert.equal(material('4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 'b'), -9);
});

test('moveFeatures: development, center, capture, check, castle', () => {
  assert.match(moveFeatures(START, 'g1f3').features.join(), /développe le cavalier/);
  assert.match(moveFeatures(START, 'e2e4').features.join(), /centre/);
  const g = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7');
  const before = g.positions[10];
  assert.match(moveFeatures(before, 'g5f7').features.join(), /prend le pion en f7.*fourchette : attaque la dame et la tour/);
  const castle = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5');
  assert.match(moveFeatures(castle.positions[6], 'e1g1').features.join(), /petit roque/);
  const scholar = parsePgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6');
  assert.match(moveFeatures(scholar.positions[6], 'h5f7').features.join(), /échec et mat/);
});

test('materialDelta along a line', () => {
  const g = parsePgn('1. e4 d5');
  assert.equal(materialDelta(g.positions[2], ['e4d5'], 'w'), 1);
  assert.equal(materialDelta(g.positions[2], ['e4d5', 'd8d5'], 'w'), 0);
});

test('explain: blunder hanging the queen points to the loss and the best move', () => {
  const g = parsePgn('1. e4 e5 2. Qh5 Nc6');
  const fen = g.positions[4];
  const res = explain({
    fen,
    move: { uci: 'h5e5', color: 'w' },
    info: { cls: 'blunder' },
    before: { lines: [{ evaluation: cp(0), pv: ['f1c4', 'g7g6'] }] },
    after: { lines: [{ evaluation: cp(-900), pv: ['c6e5'] }] },
  });
  assert.match(res.played.join(' '), /Après Nxe5 qui prend la dame en e5, les Blancs perdent 8 points/);
  assert.equal(res.bestSan, 'Bc4');
  assert.match(res.best.join(' '), /Bc4/);
});

test('explain: engine move and mate threats', () => {
  const g = parsePgn('1. f3 e5 2. g4');
  const res = explain({
    fen: g.positions[3],
    move: { uci: 'd8h4', color: 'b' },
    info: { cls: 'best' },
    before: { lines: [{ evaluation: { kind: 'mate', moves: 1, side: 'b' }, pv: ['d8h4'] }] },
    after: { lines: [{ evaluation: { kind: 'mate', moves: 0, side: 'b' }, pv: [] }] },
  });
  assert.equal(res.best, null);
  assert.match(res.played.join(' '), /échec et mat.*coup choisi par le moteur/);

  const missed = explain({
    fen: g.positions[3],
    move: { uci: 'b8c6', color: 'b' },
    info: { cls: 'blunder' },
    before: { lines: [{ evaluation: { kind: 'mate', moves: 1, side: 'b' }, pv: ['d8h4'] }] },
    after: { lines: [{ evaluation: cp(-50), pv: ['e2e4'] }] },
  });
  assert.match(missed.played.join(' '), /Rate un mat en 1/);
  assert.match(missed.best.join(' '), /Force le mat en 1/);
});
