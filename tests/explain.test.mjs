import test from 'node:test';
import assert from 'node:assert/strict';
import { describeMove, explain, material, materialDelta } from '../ext/lib/explain.js';
import { parsePgn } from '../ext/lib/game.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const cp = (v) => ({ kind: 'cp', cp: v });
const text = (d) => d.sentences.join(' ');

test('material balance', () => {
  assert.equal(material(START, 'w'), 0);
  assert.equal(material('4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 'b'), -9);
});

test('describeMove: development and center', () => {
  assert.match(text(describeMove(START, 'g1f3')), /va de g1 à f3.*développement/);
  assert.match(text(describeMove(START, 'e2e4')), /centre/);
  assert.equal(describeMove(START, 'e2e5'), null);
});

test('describeMove: capture, fork and hanging piece', () => {
  const g = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7');
  const d = text(describeMove(g.positions[10], 'g5f7'));
  assert.match(d, /prend le pion en f7/);
  assert.match(d, /attaque la dame en d8, la tour en h8/);
  assert.match(d, /fourchette/);
  assert.match(d, /peut être pris par le roi en e8, et personne ne le protège/);
});

test('describeMove: castle, check, mate, feminine pieces', () => {
  const castle = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5');
  assert.match(text(describeMove(castle.positions[6], 'e1g1')), /roquent côté roi/);
  const scholar = parsePgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6');
  assert.match(text(describeMove(scholar.positions[6], 'h5f7')), /échec et mat/);
  const q = parsePgn('1. e4 e5 2. Qh5 Nc6');
  assert.match(text(describeMove(q.positions[4], 'h5e5')), /Elle met le roi adverse en échec.*elle peut être prise par le cavalier en c6/);
});

test('describeMove: mentions protecting an attacked piece', () => {
  const g = parsePgn('1. e4 e5 2. Nf3');
  assert.match(text(describeMove(g.positions[3], 'b8c6')), /protège le pion en e5, qui était attaqué/);
});

test('materialDelta along a line', () => {
  const g = parsePgn('1. e4 d5');
  assert.equal(materialDelta(g.positions[2], ['e4d5', 'd8d5'], 'w'), 0);
  // A line cut in the middle of an exchange is read before its last capture (d5 can be taken back).
  assert.equal(materialDelta(g.positions[2], ['e4d5'], 'w'), 0);
  const f5 = parsePgn('1. e4 f5');
  assert.equal(materialDelta(f5.positions[2], ['e4f5'], 'w'), 1);
});

test('explain: blunder hanging the queen', () => {
  const g = parsePgn('1. e4 e5 2. Qh5 Nc6');
  const res = explain({
    fen: g.positions[4],
    move: { uci: 'h5e5', color: 'w' },
    info: { cls: 'blunder' },
    before: { lines: [{ evaluation: cp(0), pv: ['f1c4', 'g7g6'] }] },
    after: { lines: [{ evaluation: cp(-900), pv: ['c6e5'] }] },
  });
  assert.match(res.verdict.join(' '), /meilleure réponse adverse est Nxe5, qui prend la dame en e5/);
  assert.match(res.verdict.join(' '), /les Blancs perdent 8 points/);
  assert.match(res.details.join(' '), /elle peut être prise par le cavalier en c6/);
  assert.equal(res.best.san, 'Bc4');
  assert.equal(res.best.why, 'Bc4 rapporte 8 points de matériel de plus.');
  assert.match(res.best.details.join(' '), /développement/);
});

test('explain: engine move, missed mate', () => {
  const g = parsePgn('1. f3 e5 2. g4');
  const mateIn1 = { lines: [{ evaluation: { kind: 'mate', moves: 1, side: 'b' }, pv: ['d8h4'] }] };
  const res = explain({
    fen: g.positions[3], move: { uci: 'd8h4', color: 'b' }, info: { cls: 'best' },
    before: mateIn1, after: { lines: [{ evaluation: { kind: 'mate', moves: 0, side: 'b' }, pv: [] }] },
  });
  assert.equal(res.best, null);
  assert.match(res.details.join(' '), /échec et mat/);
  assert.equal(res.verdict.length, 0); // no filler text for the engine move
  const missed = explain({
    fen: g.positions[3], move: { uci: 'b8c6', color: 'b' }, info: { cls: 'blunder' },
    before: mateIn1, after: { lines: [{ evaluation: cp(-50), pv: ['e2e4'] }] },
  });
  assert.match(missed.verdict.join(' '), /il y avait un mat en 1/);
  assert.equal(missed.best.why, 'Qh4# force le mat en 1.');
});

test('explain: positional inaccuracy explains the eval in pawns', () => {
  const p = parsePgn('1. d4 e6 2. e4 Nc6 3. Nf3 Nf6 4. Nc3 Bb4 5. a3 Ba5 6. b4 Bb6');
  const res = explain({
    fen: p.positions[12], move: { uci: 'c1g5', color: 'w' }, info: { cls: 'inaccuracy' },
    before: { lines: [{ evaluation: cp(190), pv: ['d4d5', 'e6d5'] }] },
    after: { lines: [{ evaluation: cp(80), pv: ['h7h6', 'g5h4'] }] },
  });
  assert.deepEqual(res.verdict, ['La meilleure réponse adverse est h6.']);
  assert.equal(res.best.why, 'd5 est mieux (+1.9 au lieu de +0.8).');
  assert.match(res.best.details.join(' '), /attaque le cavalier en c6/);
});

test('explain: nearly-best move in a decided game stays short and relative', () => {
  const g = parsePgn('1. d4 e6 2. e4 Nc6 3. Nf3 Nf6 4. Nc3 Bb4 5. a3 Ba5 6. b4 Bb6 7. d5 exd5 8. exd5 Ne7 9. Bc4 c5 10. O-O d6 11. Bg5 h6 12. Bxf6 gxf6 13. Re1 cxb4 14. axb4 Kf8 15. Ne4 Bf5 16. Nxf6 Ng6 17. Re8+ Kg7 18. Rxd8 Bxd8 19. Nh5+');
  const fen = g.positions[37]; // Black to move, in check
  const res = explain({
    fen, move: { uci: 'g7g8', color: 'b' }, info: { cls: 'excellent', loss: 1 },
    before: { lines: [{ evaluation: cp(790), pv: ['g7f8'] }] },
    after: { lines: [{ evaluation: cp(910), pv: ['h5f6'] }] },
  });
  assert.match(res.details.join(' '), /Le roi sort de l’échec en allant en g8/);
  assert.equal(res.verdict.length, 0);
  assert.equal(res.best.why, 'Kf8 est mieux (+7.9 au lieu de +9.1).');
  assert.match(res.best.details.join(' '), /sort de l’échec en allant en f8/);
});
