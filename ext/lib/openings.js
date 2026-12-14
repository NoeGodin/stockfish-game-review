// Opening book lookup. Data: { "<fen 4 fields>": [eco, name] }.
export const positionKey = (fen) => fen.split(' ').slice(0, 4).join(' ');

export function createOpeningBook(data) {
  return {
    lookup(fen) {
      const hit = data[positionKey(fen)];
      return hit ? { eco: hit[0], name: hit[1] } : null;
    },
  };
}

export async function loadOpeningBook(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Chargement des ouvertures impossible (${res.status})`);
  return createOpeningBook(await res.json());
}
