// Adds a "Bilan gratuit" button on chess.com game pages. chess.com is a SPA, so the URL is polled.
(() => {
  const GAME_URL_RE = /chess\.com\/(?:analysis\/)?(?:game\/(live|daily)\/|(live|daily)\/game\/|game\/)(\d+)/;
  const POLL_MS = 1000;
  const TOAST_MS = 5000;
  let button = null;
  let lastUrl = '';

  function toast(text) {
    const el = document.createElement('div');
    el.className = 'cbs-toast';
    el.textContent = text;
    document.body.append(el);
    setTimeout(() => el.remove(), TOAST_MS);
  }

  async function fetchGame(type, id) {
    for (const t of type ? [type] : ['live', 'daily']) {
      const res = await fetch(`/callback/${t}/game/${id}`, { credentials: 'include' });
      if (!res.ok) continue;
      const json = await res.json();
      if (json && json.game) return json;
    }
    throw new Error('Partie introuvable.');
  }

  // After the extension is reloaded or updated, scripts already injected in open tabs lose
  // their link to it ("Extension context invalidated") until the page is reloaded.
  const isContextAlive = () => Boolean(chrome.runtime && chrome.runtime.id);
  const RELOAD_HINT = 'L’extension a été mise à jour : recharge la page (F5) puis reclique sur Bilan.';

  async function onClick() {
    const m = location.href.match(GAME_URL_RE);
    if (!m) return;
    if (!isContextAlive()) {
      toast(RELOAD_HINT);
      return;
    }
    button.disabled = true;
    try {
      const json = await fetchGame(m[1] || m[2], m[3]);
      if (!json.game.isFinished) {
        toast("Partie en cours : le bilan n'est disponible qu'une fois la partie terminée.");
        return;
      }
      const res = await chrome.runtime.sendMessage({ type: 'open-analysis', game: json });
      if (!res || !res.ok) throw new Error((res && res.error) || 'ouverture impossible');
    } catch (err) {
      toast(/context invalidated/i.test(err.message) ? RELOAD_HINT : `Bilan : ${err.message}`);
    } finally {
      button.disabled = false;
    }
  }

  function sync() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    const onGame = GAME_URL_RE.test(lastUrl);
    if (onGame && !button) {
      button = document.createElement('button');
      button.className = 'cbs-button';
      button.textContent = '📊 Bilan gratuit';
      button.title = 'Analyse Stockfish locale de cette partie';
      button.addEventListener('click', onClick);
      document.body.append(button);
    } else if (!onGame && button) {
      button.remove();
      button = null;
    }
  }

  sync();
  setInterval(sync, POLL_MS);
})();
