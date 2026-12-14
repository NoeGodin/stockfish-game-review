import test from 'node:test';
import assert from 'node:assert/strict';
import { isInDanger, pieceSafety } from '../ext/lib/safety.js';

test('pieceSafety counts attackers and defenders', () => {
  const s = pieceSafety('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
  assert.equal(s.e5.attackers.length, 1);
  assert.equal(s.e5.defenders.length, 1);
  assert.equal(s.e5.inDanger, false);
  assert.equal(s.f3.defenders.length, 2); // Qd1, g2
});

test('isInDanger: undefended or attacked by a cheaper piece', () => {
  assert.equal(isInDanger('n', [{ type: 'q' }], []), true);
  assert.equal(isInDanger('n', [{ type: 'p' }], [{ type: 'p' }]), true);
  assert.equal(isInDanger('n', [{ type: 'b' }], [{ type: 'p' }]), false);
  assert.equal(isInDanger('k', [{ type: 'q' }], []), false);
});
