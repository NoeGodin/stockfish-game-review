// Decoder for chess.com "TCN" move lists (2 chars per move).
const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const PROMO_PIECES = 'qnrbkp';

function indexToSquare(index) {
  return 'abcdefgh'[index % 8] + (Math.floor(index / 8) + 1);
}

/** @returns {{from: string, to: string, promotion?: string}[]} */
export function decodeTcn(tcn) {
  if (typeof tcn !== 'string' || tcn.length % 2 !== 0) {
    throw new Error('Liste de coups TCN invalide');
  }
  const moves = [];
  for (let i = 0; i < tcn.length; i += 2) {
    const fromCode = ALPHABET.indexOf(tcn[i]);
    let toCode = ALPHABET.indexOf(tcn[i + 1]);
    if (fromCode < 0 || toCode < 0 || fromCode > 63) {
      throw new Error(`Coup TCN non supporté: "${tcn.slice(i, i + 2)}"`);
    }
    let promotion;
    if (toCode > 63) {
      promotion = PROMO_PIECES[Math.floor((toCode - 64) / 3)];
      toCode = fromCode + (fromCode < 16 ? -8 : 8) + ((toCode - 1) % 3) - 1;
    }
    const move = { from: indexToSquare(fromCode), to: indexToSquare(toCode) };
    moves.push(promotion ? { ...move, promotion } : move);
  }
  return moves;
}
