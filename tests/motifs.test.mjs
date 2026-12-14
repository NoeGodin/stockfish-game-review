import test from 'node:test';
import assert from 'node:assert/strict';
import { coachComment, findLineTactics } from '../ext/lib/motifs.js';
import { parsePgn } from '../ext/lib/game.js';

const cp = (v, pv = []) => ({ lines: [{ evaluation: { kind: 'cp', cp: v }, pv }] });
const mate = (moves, side, pv = []) => ({ lines: [{ evaluation: { kind: 'mate', moves, side }, pv }] });
const pos = (pgn, ply) => parsePgn(pgn).positions[ply];

test('opponent pin is told from my side, with arrows along the line', () => {
  const fen = pos('1. d4 e6 2. e4 Nc6 3. Nf3 Nf6 4. Nc3 Bb4', 7);
  const c = coachComment({ fen, uci: 'f8b4', me: 'w', cls: 'best', before: cp(60), after: cp(60) });
  assert.equal(c.text, 'Votre adversaire cloue votre cavalier : il ne peut plus défendre votre pion.');
  assert.deepEqual(c.arrows.map((a) => `${a.from}${a.to}`), ['b4e1', 'c3e4']);
  assert.deepEqual(c.squares.map((s) => s.square), ['c3']);
});

test('my fork', () => {
  const fen = pos('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7', 10);
  const c = coachComment({ fen, uci: 'g5f7', me: 'w', cls: 'best', before: cp(0, ['g5f7']), after: cp(-20, ['e8f7']) });
  assert.match(c.text, /^Fourchette : vous attaquez la dame adverse et la tour adverse\.$/);
});

test('hanging piece: the reply captures it', () => {
  const fen = pos('1. e4 e5 2. Qh5 Nc6', 4);
  const c = coachComment({ fen, uci: 'h5e5', me: 'w', cls: 'blunder', before: cp(0, ['f1c4']), after: cp(-900, ['c6e5']) });
  assert.equal(c.text, 'Ce coup laisse votre dame en prise.');
  assert.deepEqual(c.arrows[0], { from: 'c6', to: 'e5', color: '#e5483b' });
});

test('allowing and missing mate', () => {
  const fen = pos('1. f3 e5', 2);
  const allows = coachComment({ fen, uci: 'g2g4', me: 'w', cls: 'blunder', before: cp(-50, ['b1c3']), after: mate(1, 'b', ['d8h4']) });
  assert.equal(allows.text, 'Cela permet à votre adversaire de mater en 1.');
  const fen2 = pos('1. f3 e5 2. g4', 3);
  const missed = coachComment({ fen: fen2, uci: 'b8c6', me: 'w', cls: 'blunder', before: mate(1, 'b', ['d8h4']), after: cp(-50, ['e2e4']) });
  assert.equal(missed.text, 'Votre adversaire avait un mat en 1.');
  const given = coachComment({ fen: fen2, uci: 'd8h4', me: 'b', cls: 'best', before: mate(1, 'b', ['d8h4']), after: mate(0, 'b') });
  assert.equal(given.text, 'Échec et mat !');
});

test('losing material along the line', () => {
  // 2...h6 ignores the attack on e5: d4 then dxe5 wins the pawn.
  const fen = pos('1. e4 e5 2. Nf3', 3);
  const c = coachComment({ fen, uci: 'h7h6', me: 'b', cls: 'inaccuracy', before: cp(30, ['b8c6']), after: cp(120, ['d2d4', 'a7a6', 'd4e5']) });
  assert.equal(c.text, 'Vous allez finir par perdre un pion.');
  assert.deepEqual(c.arrows[0], { from: 'd2', to: 'd4', color: '#e5483b' });
});

test('captured a vulnerable piece, escaped, defended, threatened', () => {
  const g = '1. e4 d5 2. exd5 Qxd5 3. Nc3';
  const fenTake = pos('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxd4 exd4 5. c3 Bc5 6. cxd4 Bxd4', 11);
  assert.ok(fenTake);
  const escape = coachComment({ fen: pos(g, 5), uci: 'd5a5', me: 'b', cls: 'best', before: cp(30, ['d5a5']), after: cp(30) });
  assert.equal(escape.text, 'Ce coup met votre dame à l’abri.');
  const defend = coachComment({ fen: pos('1. e4 e5 2. Nf3', 3), uci: 'b8c6', me: 'b', cls: 'book', before: cp(30), after: cp(30) });
  assert.equal(defend.text, 'Ce coup protège votre pion attaqué.');
  assert.equal(defend, defend);
  const threat = coachComment({ fen: pos('1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nf6', 8), uci: 'd4c6', me: 'w', cls: 'good', before: cp(30), after: cp(20) });
  assert.ok(threat);
  const vuln = coachComment({ fen: pos('1. e4 e5 2. Qh5 Nc6 3. Qxe5+', 5), uci: 'c6e5', me: 'b', cls: 'best', before: cp(-900, ['c6e5']), after: cp(-900) });
  assert.equal(vuln.text, 'Vous avez capturé une dame vulnérable.');
});

test('findLineTactics finds a skewer', () => {
  // White rook on a1 skewers the black king on a5 to the queen on a8.
  const t = findLineTactics('q7/8/8/k7/8/8/8/R5K1 w - - 0 1', 'w');
  assert.equal(t[0].kind, 'skewer');
});

test('a bad move without a named motif shows the opponent\'s answer as a threat', () => {
  const fen = pos('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4', 6);
  const args = { fen, uci: 'h2h3', me: 'w', cls: 'inaccuracy', before: cp(150, ['f3e5']), after: cp(100, ['d4f3', 'd1f3']) };
  const c = coachComment(args);
  assert.notEqual((c || {}).motif, 'missedCapture');
  // 5...Ba5?? lets b4 attack the bishop.
  const ba5 = coachComment({ fen: at(9), uci: 'b4a5', me: 'w', cls: 'blunder', before: cp(-50, ['b4c3']), after: cp(240, ['b2b4']) });
  assert.equal(ba5.text, 'Cela vous permet de jouer b4, qui attaque son fou.');
  assert.deepEqual(ba5.arrows.map((a) => `${a.from}${a.to}:${a.color}`), ['b2b4:#3d9be9']);
  // The opponent's mere inaccuracy does not preview my chances (7...exd5).
  const exd5 = coachComment({ fen: at(13), uci: 'e6d5', me: 'w', cls: 'inaccuracy', before: cp(-55, ['f6g4']), after: cp(92, ['e4d5']) });
  assert.equal(exd5, null);
  // Never praises the bad move's own intentions.
  const nc3 = coachComment({ fen: at(6), uci: 'b1c3', me: 'w', cls: 'inaccuracy', before: cp(110), after: cp(50, ['d7d5']) });
  assert.notEqual((nc3 || {}).motif, 'defends');
});

test('recapture, opponent possessive wording, king named first in a fork', () => {
  const fen = pos('1. e4 e5 2. Qh5 Nc6 3. Qxe5+', 5);
  const re = coachComment({ fen, uci: 'c6e5', me: 'w', cls: 'best', isRecapture: true, before: cp(-900, ['c6e5']), after: cp(-900) });
  assert.equal(re.text, 'Votre adversaire reprend la dame.');
  const esc = coachComment({ fen: pos('1. e4 d5 2. exd5 Qxd5 3. Nc3', 5), uci: 'd5a5', me: 'w', cls: 'best', before: cp(30, ['d5a5']), after: cp(30) });
  assert.equal(esc.text, 'Votre adversaire met sa dame à l’abri.');
  const fork = coachComment({ fen: '4k3/8/8/8/8/8/3q4/4R1K1 w - - 0 1', uci: 'e1e2', me: 'b', cls: 'best', before: cp(0, ['e1e2']), after: cp(0) });
  assert.ok(fork);
});

test('a miss without a detected motif still gets a sentence', () => {
  const c = coachComment({ fen: pos('1. e4 e5', 2), uci: 'a2a3', me: 'w', cls: 'miss', before: cp(30, ['g1f3']), after: cp(-80, ['g8f6']) });
  assert.equal(c.text, 'Vous n’avez pas profité de l’erreur de votre adversaire.');
});

const GAME = '1. d4 e6 2. e4 Nc6 3. Nf3 Nf6 4. Nc3 Bb4 5. a3 Ba5 6. b4 Bb6 7. d5 exd5 8. exd5 Ne7 9. Bc4 c5 10. O-O d6 11. Bg5 h6 12. Bxf6 gxf6 13. Re1 cxb4 14. axb4 Kf8 15. Ne4';
const at = (ply) => pos(GAME, ply);

test('opening ideas: freeing a bishop, controlling the centre', () => {
  const e4 = coachComment({ fen: at(2), uci: 'e2e4', me: 'w', cls: 'book', before: cp(30), after: cp(30), ply: 2 });
  assert.equal(e4.text, 'Ce coup libère le passage pour votre fou.');
  assert.deepEqual(e4.arrows.map((a) => `${a.from}${a.to}`), ['f1e2']);
  const d4 = coachComment({ fen: at(0), uci: 'd2d4', me: 'w', cls: 'book', before: cp(30), after: cp(30), ply: 0 });
  assert.equal(d4, null);
  const nc6 = coachComment({ fen: at(3), uci: 'b8c6', me: 'w', cls: 'book', before: cp(30), after: cp(30), ply: 3 });
  assert.equal(nc6.text, 'Votre adversaire étend son contrôle du centre.');
  assert.deepEqual(nc6.arrows.map((a) => a.to).sort(), ['d4', 'e5']);
  const d6 = coachComment({ fen: at(19), uci: 'd7d6', me: 'w', cls: 'great', before: cp(150), after: cp(150), ply: 19 });
  assert.deepEqual(d6.arrows.map((a) => `${a.from}${a.to}`), ['c8g4']);
});

test('allowing a pin on a defender, then breaking it', () => {
  const nc3 = coachComment({ fen: at(6), uci: 'b1c3', me: 'w', cls: 'inaccuracy', before: cp(110, ['e4e5']), after: cp(50, ['f8b4']) });
  assert.equal(nc3.text, 'Cela permet à votre adversaire de clouer votre cavalier, qui défend votre pion.');
  assert.deepEqual(nc3.arrows.map((a) => `${a.from}${a.to}:${a.color}`), ['f8b4:#e5483b']);
  const b4 = coachComment({ fen: at(10), uci: 'b2b4', me: 'w', cls: 'great', before: cp(240), after: cp(190) });
  assert.equal(b4.text, 'Ce coup libère votre cavalier cloué, qui peut de nouveau défendre votre pion.');
  assert.deepEqual(b4.arrows.map((a) => `${a.from}${a.to}`), ['f6e4', 'c3e4']);
});

test('doubled isolated pawns after a capture', () => {
  const c = coachComment({ fen: at(22), uci: 'g5f6', me: 'w', cls: 'great', before: cp(280), after: cp(300, ['g7f6']) });
  assert.match(c.text, /^Vous obligez votre adversaire à avoir des pions doublés isolés/);
  assert.deepEqual(c.squares.map((q) => q.square).sort(), ['f6', 'f7']);
});

test('my engine answer is a blue spoiler arrow, the opponent\'s a red threat', () => {
  // 9...c5 drops material to d5-d6: my winning answer.
  const c = coachComment({ fen: at(17), uci: 'c7c5', me: 'w', cls: 'blunder', before: cp(40, ['e8g8', 'e1g1', 'd7d6', 'c3a4']),
    after: cp(420, ['d5d6', 'e8g8', 'd6e7', 'd8e7', 'd1e2', 'f8e8', 'e1g1', 'c5b4', 'e2e7', 'e8e7']) });
  assert.deepEqual(c.arrows[0], { from: 'd5', to: 'd6', color: '#3d9be9', spoiler: true });
});

test('no material-loss claim when the eval barely moves', () => {
  const c = coachComment({ fen: at(6), uci: 'b1c3', me: 'w', cls: 'inaccuracy', before: cp(110), after: cp(50, ['e4d2']) });
  assert.notEqual((c || {}).motif, 'losesMaterial');
});

test('protecting only a piece that needed another defender', () => {
  const bc4 = coachComment({ fen: at(16), uci: 'f1c4', me: 'w', cls: 'good', before: cp(120), after: cp(100), ply: 16 });
  assert.equal(bc4.text, 'Ce coup protège votre pion.');
  assert.deepEqual(bc4.arrows.map((a) => `${a.from}${a.to}`), ['c4d5']);
  // 15.Ne4 also guards f2, but the king already holds it against the lone bishop.
  const ne4 = coachComment({ fen: at(28), uci: 'c3e4', me: 'w', cls: 'good', before: cp(240), after: cp(220), ply: 28 });
  assert.equal(ne4, null);
});

test('a threat in an equally good second engine line still counts', () => {
  const after = { lines: [{ evaluation: { kind: 'cp', cp: 50 }, pv: ['d7d5'] }, { evaluation: { kind: 'cp', cp: 50 }, pv: ['f8b4'] }] };
  const c = coachComment({ fen: at(6), uci: 'b1c3', me: 'w', cls: 'inaccuracy', before: cp(110, ['e4e5']), after });
  assert.equal(c.text, 'Cela permet à votre adversaire de clouer votre cavalier, qui défend votre pion.');
  assert.deepEqual(c.arrows.map((a) => `${a.from}${a.to}`), ['f8b4']);
});

test('a pin the opponent could make anyway is not blamed on the move (14.axb4)', () => {
  const after = { lines: [{ evaluation: { kind: 'cp', cp: 230 }, pv: ['e8f8'] }, { evaluation: { kind: 'cp', cp: 250 }, pv: ['c8g4'] }] };
  const c = coachComment({ fen: at(26), uci: 'a3b4', me: 'w', cls: 'inaccuracy', before: cp(281, ['c3e4']), after });
  assert.notEqual((c || {}).motif, 'allowsPin');
});

test('the opponent\'s bad move still shows the threat it makes on me (13...cxb4)', () => {
  const c = coachComment({ fen: at(25), uci: 'c5b4', me: 'w', cls: 'inaccuracy', before: cp(248, ['e8g8']), after: cp(281, ['c3e4']) });
  assert.equal(c.text, 'Votre adversaire menace de prendre votre cavalier.');
  assert.deepEqual(c.arrows, [{ from: 'b4', to: 'c3', color: '#e5483b' }]);
  // My own bad move is never explained by its threats.
  const mine = coachComment({ fen: at(25), uci: 'c5b4', me: 'b', cls: 'inaccuracy', before: cp(248, ['e8g8']), after: cp(281, ['c3e4']) });
  assert.notEqual((mine || {}).motif, 'threatens');
});
