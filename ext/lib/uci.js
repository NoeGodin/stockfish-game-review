// Parsing of UCI engine output. Scores are converted to White's point of view.
// Eval shape: { kind: 'cp', cp } | { kind: 'mate', moves, side }   (side = 'w'|'b' who mates)

/** Parse an "info ... score ... pv ..." line. Returns null for lines without a usable score. */
export function parseInfoLine(line, sideToMove) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  if (/ (lowerbound|upperbound)( |$)/.test(line)) return null;
  const score = line.match(/ score (cp|mate) (-?\d+)/);
  if (!score) return null;
  const depth = Number((line.match(/ depth (\d+)/) || [])[1] || 0);
  const multipv = Number((line.match(/ multipv (\d+)/) || [])[1] || 1);
  const pv = line.slice(line.indexOf(' pv ') + 4).trim().split(/\s+/);
  const value = Number(score[2]);
  const sign = sideToMove === 'w' ? 1 : -1;
  const evaluation = score[1] === 'cp'
    ? { kind: 'cp', cp: value * sign }
    : { kind: 'mate', moves: Math.abs(value), side: (value > 0) === (sideToMove === 'w') ? 'w' : 'b' };
  return { depth, multipv, evaluation, pv };
}

export function parseBestMove(line) {
  const m = line.match(/^bestmove (\S+)/);
  return m ? (m[1] === '(none)' ? null : m[1]) : undefined;
}
