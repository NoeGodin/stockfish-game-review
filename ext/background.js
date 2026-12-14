// Opens the analysis page, either from the in-page button (game JSON already fetched)
// or from the toolbar icon (current tab URL).
const analysisUrl = (query = '') => chrome.runtime.getURL(`analysis.html${query}`);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'open-analysis' || !msg.game) return false;
  const key = `game-${crypto.randomUUID()}`;
  chrome.storage.session.set({ [key]: msg.game })
    .then(() => chrome.tabs.create({ url: analysisUrl(`?key=${key}`), index: sender.tab ? sender.tab.index + 1 : undefined }))
    .then(() => sendResponse({ ok: true }))
    .catch((err) => sendResponse({ ok: false, error: err.message }));
  return true;
});

chrome.action.onClicked.addListener((tab) => {
  const isChesscom = tab && tab.url && /^https:\/\/www\.chess\.com\//.test(tab.url);
  chrome.tabs.create({ url: analysisUrl(isChesscom ? `?url=${encodeURIComponent(tab.url)}` : '') });
});
