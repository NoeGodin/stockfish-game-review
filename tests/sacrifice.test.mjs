import test from 'node:test';
import assert from 'node:assert/strict';
import { findSacrifice } from '../ext/lib/sacrifice.js';
import { classifyMove } from '../ext/lib/classify.js';
import { explain } from '../ext/lib/explain.js';
import { parsePgn } from '../ext/lib/game.js';

const cp = (v) => ({ kind: 'cp', cp: v });
const greekGift = parsePgn('1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. e5 Nfd7 5. Nf3 Be7 6. Bd3 O-O').positions[12];

test('findSacrifice: Greek gift Bxh7+ gives up the bishop', () => {
  assert.deepEqual(findSacrifice(greekGift, 'd3h7'), { piece: 'b', square: 'h7', net: 2 });
});

test('findSacrifice: trades and pawn moves are not sacrifices', () => {
  assert.equal(findSacrifice(greekGift, 'e1g1'), null);
  const ruy = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6').positions[6];
  assert.equal(findSacrifice(ruy, 'b5c6'), null); // Bxc6: bishop for knight
  const start = parsePgn('1. e4 d5').positions[2];
  assert.equal(findSacrifice(start, 'e4d5'), null);
});

test('findSacrifice: leaving the queen en prise to a pawn counts', () => {
  const fen = parsePgn('1. e4 e5 2. Qh5 Nc6').positions[4];
  assert.equal(findSacrifice(fen, 'h5g4'), null); // safe square
  assert.deepEqual(findSacrifice(fen, 'h5h6'), { piece: 'q', square: 'h6', net: 9 }); // gxh6 / Nxh6, no recapture
});

test('classifyMove: brilliant only for a sound sacrifice', () => {
  const before = { lines: [{ evaluation: cp(150), pv: ['d3h7'] }, { evaluation: cp(60), pv: ['e1g1'] }] };
  const args = { color: 'w', played: 'd3h7', before, afterEval: cp(150), isBook: false };
  assert.equal(classifyMove({ ...args, isSacrifice: true }).cls, 'brilliant');
  assert.equal(classifyMove({ ...args, isSacrifice: false }).cls, 'best');
  assert.notEqual(classifyMove({ ...args, isSacrifice: true, afterEval: cp(-300) }).cls, 'brilliant');
  const crushing = { lines: [{ evaluation: cp(900), pv: ['d3h7'] }] };
  assert.equal(classifyMove({ ...args, before: crushing, afterEval: cp(900), isSacrifice: true }).cls, 'best');
});

test('explain: brilliant move mentions the sacrifice', () => {
  const res = explain({
    fen: greekGift,
    move: { uci: 'd3h7', color: 'w' },
    info: { cls: 'brilliant' },
    before: { lines: [{ evaluation: cp(150), pv: ['d3h7', 'g8h7'] }] },
    after: { lines: [{ evaluation: cp(150), pv: ['g8h7'] }] },
  });
  assert.match(res.verdict.join(' '), /sacrifice : l’adversaire peut prendre le fou en h7/);
  assert.equal(res.best, null);
});
