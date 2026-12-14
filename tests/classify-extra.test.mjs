import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyMove, describeEval } from '../ext/lib/classify.js';
import { numberMoves } from '../ext/lib/game.js';

const cp = (v) => ({ kind: 'cp', cp: v });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('miss: failing to punish the opponent mistake', () => {
  const before = { lines: [{ evaluation: cp(400), pv: ['a1a8'] }] };
  const args = { color: 'w', played: 'h2h3', before, afterEval: cp(50), isBook: false };
  assert.equal(classifyMove({ ...args, prevLoss: 40 }).cls, 'miss');
  assert.equal(classifyMove({ ...args, prevLoss: 12 }).cls, 'blunder'); // lost far more than the gift
  assert.equal(classifyMove({ ...args, prevLoss: 0 }).cls, 'blunder');
  assert.equal(classifyMove({ ...args, afterEval: cp(380), prevLoss: 25 }).cls, 'excellent');
});

test('great: key move but not an obvious recapture', () => {
  const before = { lines: [{ evaluation: cp(0), pv: ['d1d8'] }, { evaluation: cp(-120), pv: ['h2h3'] }] };
  const args = { color: 'w', played: 'd1d8', before, afterEval: cp(0), isBook: false };
  assert.equal(classifyMove(args).cls, 'great');
  assert.equal(classifyMove({ ...args, isRecapture: true }).cls, 'best');
});

test('describeEval and numberMoves', () => {
  assert.equal(describeEval(cp(10)), 'égalité');
  assert.equal(describeEval(cp(-90)), 'Noirs légèrement mieux');
  assert.equal(describeEval(cp(400)), 'Blancs gagnants');
  assert.equal(describeEval({ kind: 'mate', moves: 2, side: 'b' }), 'les Noirs matent en 2');
  assert.equal(numberMoves(START, ['e4', 'e5', 'Nf3']), '1. e4 e5 2. Nf3');
  assert.equal(numberMoves(START.replace(' w ', ' b ').replace(' 0 1', ' 0 8'), ['Qe7+', 'Be2', 'Ne5']), '8... Qe7+ 9. Be2 Ne5');
});
