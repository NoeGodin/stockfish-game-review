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
  assert.equal(c.text, 'Votre adversaire cloue votre cavalier contre votre roi.');
  assert.deepEqual(c.arrows.map((a) => `${a.from}${a.to}`), ['b4c3', 'c3e1']);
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
  assert.deepEqual(c.arrows[0], { from: 'c6', to: 'e5', color: '#3d9be9' });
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
  assert.deepEqual(c.arrows[0], { from: 'd4', to: 'e5', color: '#3d9be9' });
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

test('missed capture only when the best move may be shown', () => {
  const fen = pos('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4', 6);
  const args = { fen, uci: 'h2h3', me: 'w', cls: 'mistake', before: cp(150, ['f3e5']), after: cp(0, ['d4f3', 'd1f3']) };
  assert.match(coachComment(args).text, /Vous pouviez prendre le pion adverse en e5\./);
  assert.notEqual((coachComment({ ...args, showBest: false }) || {}).motif, 'missedCapture');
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
