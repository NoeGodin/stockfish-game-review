// chess.com game retrieval (internal "callback" endpoint used by their own site).
import { decodeTcn } from './tcn.js';
import { buildGame } from './game.js';

const GAME_URL_RE = /chess\.com\/(?:analysis\/)?(?:game\/(live|daily)\/|(live|daily)\/game\/|game\/)(\d+)/;

/** @returns {{ type: 'live'|'daily'|null, id: string } | null} */
export function parseGameUrl(url) {
  const m = String(url).match(GAME_URL_RE);
  if (!m) return null;
  return { type: m[1] || m[2] || null, id: m[3] };
}

export async function fetchGameJson({ type, id }, fetchImpl = fetch) {
  const types = type ? [type] : ['live', 'daily'];
  for (const t of types) {
    const res = await fetchImpl(`https://www.chess.com/callback/${t}/game/${id}`, { credentials: 'include' });
    if (res.ok) {
      const json = await res.json();
      if (json && json.game) return json;
    }
  }
  throw new Error(`Partie ${id} introuvable sur chess.com`);
}

/** Converts the callback JSON into a game usable by the analysis page. */
export function gameFromChesscom(json) {
  const g = json && json.game;
  if (!g || typeof g.moveList !== 'string') throw new Error('Réponse chess.com inattendue');
  if (!g.isFinished) throw new Error("Partie en cours : l'analyse n'est disponible qu'une fois la partie terminée.");
  if (g.type && g.type !== 'chess') throw new Error(`Variante non supportée: ${g.typeName || g.type}`);
  const headers = { ...(g.pgnHeaders || {}) };
  const startFen = g.initialSetup || headers.FEN || undefined;
  // chess.com puts the logged-in viewer at the bottom: that is "me" for the coach.
  const bottom = json.players && json.players.bottom;
  const myColor = bottom && bottom.color === 'black' ? 'b' : 'w';
  return { headers, myColor, ...buildGame(startFen, decodeTcn(g.moveList)) };
}
