// Game sources: chess.com data handed over by the content script, a chess.com link, or a PGN.
import { fetchGameJson, gameFromChesscom, parseGameUrl } from '../lib/chesscom.js';
import { parsePgn } from '../lib/game.js';

async function fromStorageKey(key) {
  const stored = await chrome.storage.session.get(key);
  await chrome.storage.session.remove(key);
  if (!stored[key]) throw new Error('Données de partie expirées — relance l’analyse depuis chess.com.');
  return gameFromChesscom(stored[key]);
}

async function fromChesscomUrl(url) {
  const ref = parseGameUrl(url);
  if (!ref) return null;
  return gameFromChesscom(await fetchGameJson(ref));
}

/** @returns {Promise<object|null>} null when the page was opened without a game. */
export async function loadFromParams(params) {
  if (params.get('key')) return fromStorageKey(params.get('key'));
  if (params.get('url')) return fromChesscomUrl(params.get('url'));
  return null;
}

/** True inside the Chrome extension, false on the hosted web page (no chess.com access there). */
const isExtension = () => typeof chrome !== 'undefined' && Boolean(chrome.runtime && chrome.runtime.id);

/** Colour played by `username` in a PGN game, or null. */
export function colorOf(headers, username) {
  const name = (username || '').trim().toLowerCase();
  if (!name) return null;
  if ((headers.White || '').toLowerCase() === name) return 'w';
  if ((headers.Black || '').toLowerCase() === name) return 'b';
  return null;
}

export async function loadFromInput(text, username = '') {
  const value = text.trim();
  if (!value) throw new Error('Colle un lien de partie chess.com ou un PGN.');
  // A lone URL is a link; a PGN may also contain a chess.com URL (its [Link] header), so it is parsed as PGN.
  const isLink = /^\S+$/.test(value) && Boolean(parseGameUrl(value));
  if (!isLink) {
    const game = parsePgn(value);
    return { ...game, myColor: colorOf(game.headers, username) };
  }
  if (!isExtension()) {
    throw new Error('Les liens chess.com ne marchent qu’avec l’extension. Ici, colle le PGN : sur chess.com, Partager → PGN → Copier.');
  }
  return fromChesscomUrl(value);
}
