import test from 'node:test';
import assert from 'node:assert/strict';
import { capturedPieces } from '../ext/js/views.js';
import { parsePgn } from '../ext/lib/game.js';

test('capturedPieces lists taken pieces and material balance', () => {
  const start = parsePgn('1. e4').positions[0];
  assert.deepEqual(capturedPieces(start), { byWhite: [], byBlack: [], diff: 0 });
  const g = parsePgn('1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. Nf3 Nf6 5. Bc4 Bg4 6. Bxf7+ Kxf7');
  assert.deepEqual(capturedPieces(g.positions[12]), { byWhite: ['p', 'p'], byBlack: ['p', 'b'], diff: -2 });
});
