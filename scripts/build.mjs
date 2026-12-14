// Copies third-party files into ext/vendor and generates ext/data/openings.json
// from the lichess chess-openings TSV files (CC0).
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ext = join(root, 'ext');
const nm = join(root, 'node_modules');

function copy(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

copy(join(nm, 'chess.js/dist/esm/chess.js'), join(ext, 'vendor/chess.js'));
copy(join(nm, 'chess.js/LICENSE'), join(ext, 'vendor/chess.js.LICENSE'));
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  copy(join(nm, 'stockfish/bin', f), join(ext, 'vendor/stockfish', f));
}
copy(join(nm, 'stockfish/Copying.txt'), join(ext, 'vendor/stockfish/Copying.txt'));

// Openings: key = first 4 FEN fields (placement, side, castling, en passant).
const srcDir = join(root, 'scripts/openings-src');
const openings = {};
for (const file of readdirSync(srcDir).filter((f) => f.endsWith('.tsv')).sort()) {
  const lines = readFileSync(join(srcDir, file), 'utf8').trim().split('\n').slice(1);
  for (const line of lines) {
    const [eco, name, pgn] = line.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    // Keep the first (most general) name when several lines transpose.
    if (!openings[key]) openings[key] = [eco, name];
  }
}
mkdirSync(join(ext, 'data'), { recursive: true });
writeFileSync(join(ext, 'data/openings.json'), JSON.stringify(openings));
console.log(`vendor copied, ${Object.keys(openings).length} opening positions`);
