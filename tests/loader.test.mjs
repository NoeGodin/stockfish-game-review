import test from 'node:test';
import assert from 'node:assert/strict';
import { colorOf, loadFromInput } from '../ext/js/loader.js';

const PGN = `[Event "Live Chess"]
[White "Prof_Zizi"]
[Black "joannachmielecka"]
[Result "1-0"]
[Link "https://www.chess.com/game/live/189564716876?move=0"]

1. d4 e6 2. e4 Nc6 3. Nf3 Nf6 4. Nc3 Bb4 5. a3 Ba5 6. b4 Bb6 7. d5 exd5 8. exd5
Ne7 9. Bc4 c5 10. O-O d6 11. Bg5 h6 12. Bxf6 gxf6 13. Re1 cxb4 14. axb4 Kf8 15.
Ne4 Bf5 16. Nxf6 Ng6 17. Re8+ Kg7 18. Rxd8 Bxd8 19. Nh5+ Kg8 1-0`;

test('a PGN containing a chess.com [Link] header is read as PGN', async () => {
  const game = await loadFromInput(PGN);
  assert.equal(game.moves.length, 38);
  assert.equal(game.headers.White, 'Prof_Zizi');
});

test('a lone chess.com link outside the extension asks for the PGN', async () => {
  await assert.rejects(loadFromInput('https://www.chess.com/game/live/189564716876'), /colle le PGN/);
});

test('empty input is rejected', async () => {
  await assert.rejects(loadFromInput('   '), /Colle/);
});

test('the username picks the side to orient the board and the coach', async () => {
  assert.equal((await loadFromInput(PGN, 'joannachmielecka')).myColor, 'b');
  assert.equal((await loadFromInput(PGN, 'prof_zizi')).myColor, 'w');
  assert.equal((await loadFromInput(PGN, '')).myColor, null);
  assert.equal(colorOf({ White: 'a', Black: 'b' }, 'someone'), null);
});
