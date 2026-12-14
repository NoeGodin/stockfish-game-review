// Analysis page controller.
import { classifyMove, gameAccuracy } from '../lib/classify.js';
import { Engine } from '../lib/engine.js';
import { terminalStatus } from '../lib/game.js';
import { findSacrifice } from '../lib/sacrifice.js';
import { pieceSafety } from '../lib/safety.js';
import { loadOpeningBook } from '../lib/openings.js';
import { createBoard } from './board.js';
import { createGraph } from './graph.js';
import { loadFromInput, loadFromParams } from './loader.js';
import {
  renderComment, renderEngineLines, renderEvalBar, renderMoveList, renderPlayers, renderSummary,
} from './views.js';

const ENGINE_URL = 'vendor/stockfish/stockfish-19-lite-single.js';
const DEFAULT_DEPTH = 14;
const ARROW_BEST = '#15781b';
const GOOD_CLASSES = ['brilliant', 'best', 'great', 'book'];

const $ = (id) => document.getElementById(id);
const board = createBoard($('board'));
const graph = createGraph($('graph'), (ply) => goTo(ply));

let state = null;
let engine = null;
let bookPromise = null;
let renderQueued = false;

function savedDepth() {
  const v = Number(localStorage.getItem('depth'));
  return [10, 14, 18, 22].includes(v) ? v : DEFAULT_DEPTH;
}

function computeBook(game, book) {
  let inBook = true;
  let opening = book.lookup(game.positions[0]);
  const openingAt = [opening];
  const isBook = game.moves.map((m, i) => {
    const hit = book.lookup(game.positions[i + 1]);
    inBook = inBook && Boolean(hit);
    if (hit) opening = hit;
    openingAt.push(opening);
    return inBook;
  });
  return { isBook, openingAt };
}

function evalOf(result) {
  return result && result.lines[0] ? result.lines[0].evaluation : undefined;
}

function accuracyFor(color) {
  const values = state.infos
    .map((info, i) => (info && state.game.moves[i].color === color ? info.accuracy : null))
    .filter((v) => v != null);
  return gameAccuracy(values);
}

function render() {
  renderQueued = false;
  const { game, results, infos, ply, orientation } = state;
  const fen = game.positions[ply];
  const last = ply > 0 ? game.moves[ply - 1] : null;
  const info = ply > 0 ? infos[ply - 1] : null;
  const arrows = [];
  const before = ply > 0 ? results[ply - 1] : null;
  const showBest = $('show-best').checked;
  if (showBest && info && !GOOD_CLASSES.includes(info.cls) && before && before.best) {
    arrows.push({ from: before.best.slice(0, 2), to: before.best.slice(2, 4), color: ARROW_BEST });
  }
  const now = results[ply];
  board.render({
    fen,
    orientation,
    lastMove: last,
    arrows,
    badge: info && last ? { square: last.to, cls: info.cls } : null,
    safety: $('show-safety').checked ? pieceSafety(fen) : null,
  });
  renderEvalBar($('evalbar'), { evaluation: evalOf(now), orientation });
  renderPlayers($('player-top'), $('player-bottom'), { fen, headers: game.headers, orientation });
  graph.render({ evals: game.positions.map((_, i) => evalOf(results[i])), infos, current: ply });
  renderMoveList($('moves'), { game, infos, current: ply });
  renderComment($('comment'), { game, results, infos, opening: state.openingAt[ply], current: ply, showBest });
  renderEngineLines($('lines'), { fen, result: now, hidden: !showBest });
  const done = results.filter(Boolean).length;
  renderSummary($('summary'), {
    headers: game.headers,
    moves: game.moves,
    infos,
    accuracy: { w: accuracyFor('w'), b: accuracyFor('b') },
    opening: state.openingAt[state.openingAt.length - 1],
    progress: done / game.positions.length,
  });
  $('status').textContent = done < game.positions.length ? `Analyse Stockfish : ${done}/${game.positions.length}` : 'Analyse terminée';
}

function scheduleRender() {
  if (renderQueued || !state) return;
  renderQueued = true;
  requestAnimationFrame(render);
}

function goTo(ply) {
  if (!state) return;
  state.ply = Math.max(0, Math.min(state.game.positions.length - 1, ply));
  scheduleRender();
}

function classifyAt(i) {
  const { game, results, isBook } = state;
  const before = results[i];
  const afterEval = evalOf(results[i + 1]);
  if (!before || !before.lines.length || !afterEval) return null;
  return classifyMove({
    color: game.moves[i].color,
    played: game.moves[i].uci,
    before,
    afterEval,
    isBook: isBook[i],
    isSacrifice: Boolean(findSacrifice(game.positions[i], game.moves[i].uci)),
    isRecapture: i > 0 && Boolean(game.moves[i].captured) && game.moves[i - 1].captured !== null
      && game.moves[i - 1].to === game.moves[i].to,
    prevLoss: i > 0 && state.infos[i - 1] ? state.infos[i - 1].loss : 0,
  });
}

async function runAnalysis() {
  const runId = Symbol('run');
  state.runId = runId;
  state.results = [];
  state.infos = [];
  if (engine) engine.terminate();
  engine = new Engine(ENGINE_URL, { multiPv: 2 });
  const depth = Number($('depth').value);
  try {
    await engine.init();
    for (let i = 0; i < state.game.positions.length; i += 1) {
      const fen = state.game.positions[i];
      const terminal = terminalStatus(fen);
      const result = terminal
        ? { lines: [{ evaluation: terminal, pv: [], depth: 0 }], best: null }
        : await engine.analyse(fen, depth);
      if (state.runId !== runId) return;
      state.results[i] = result.lines.length ? result : { lines: [{ evaluation: { kind: 'cp', cp: 0 }, pv: [], depth: 0 }], best: result.best };
      if (i > 0) state.infos[i - 1] = classifyAt(i - 1);
      scheduleRender();
    }
  } catch (err) {
    if (state.runId === runId) showError(err);
  }
}

function showError(err) {
  console.error(err);
  $('status').textContent = '';
  $('error').textContent = err.message || String(err);
  $('error').hidden = false;
}

async function start(game) {
  const book = await bookPromise;
  const { isBook, openingAt } = computeBook(game, book);
  state = {
    game, isBook, openingAt, results: [], infos: [], ply: 0, orientation: 'w', runId: null,
  };
  setLoaderOpen(false);
  $('app').hidden = false;
  $('error').hidden = true;
  const { White, Black } = game.headers;
  document.title = `Bilan : ${White || '?'} vs ${Black || '?'}`;
  scheduleRender();
  runAnalysis();
}

/** The loader is the start screen, then an overlay toggled by "Autre partie". */
function setLoaderOpen(open) {
  const loader = $('loader');
  loader.hidden = !open;
  loader.classList.toggle('overlay', Boolean(state));
  $('loader-close').hidden = !state;
  $('new-game').setAttribute('aria-expanded', String(open));
  if (open) $('load-input').focus();
}

function bindControls() {
  $('first').onclick = () => goTo(0);
  $('prev').onclick = () => goTo(state.ply - 1);
  $('next').onclick = () => goTo(state.ply + 1);
  $('last').onclick = () => goTo(Infinity);
  $('flip').onclick = () => { state.orientation = state.orientation === 'w' ? 'b' : 'w'; scheduleRender(); };
  $('show-best').checked = localStorage.getItem('showBest') !== '0';
  $('show-best').onchange = () => {
    localStorage.setItem('showBest', $('show-best').checked ? '1' : '0');
    scheduleRender();
  };
  $('show-safety').checked = localStorage.getItem('showSafety') === '1';
  $('safety-legend').hidden = !$('show-safety').checked;
  $('show-safety').onchange = () => {
    localStorage.setItem('showSafety', $('show-safety').checked ? '1' : '0');
    $('safety-legend').hidden = !$('show-safety').checked;
    scheduleRender();
  };
  $('depth').value = String(savedDepth());
  $('depth').onchange = () => {
    localStorage.setItem('depth', $('depth').value);
    if (state) runAnalysis();
  };
  $('moves').onclick = (e) => {
    const cell = e.target.closest('[data-ply]');
    if (cell) goTo(Number(cell.dataset.ply));
  };
  document.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.onclick = () => {
      document.querySelectorAll('[data-tab]').forEach((t) => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
        $(t.dataset.tab).hidden = !active;
      });
    };
  });
  $('new-game').onclick = () => setLoaderOpen($('loader').hidden);
  $('loader-close').onclick = () => setLoaderOpen(false);
  $('loader').onclick = (e) => { if (e.target === $('loader') && state) setLoaderOpen(false); };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state) setLoaderOpen(false);
    if (!state || e.target.matches('textarea, input, select')) return;
    const actions = {
      ArrowLeft: () => goTo(state.ply - 1),
      ArrowRight: () => goTo(state.ply + 1),
      ArrowUp: () => goTo(0),
      Home: () => goTo(0),
      ArrowDown: () => goTo(Infinity),
      End: () => goTo(Infinity),
      f: () => $('flip').click(),
      m: () => $('show-best').click(),
      M: () => $('show-best').click(),
    };
    if (actions[e.key]) {
      e.preventDefault();
      actions[e.key]();
    }
  });
  $('load-form').onsubmit = async (e) => {
    e.preventDefault();
    $('load-error').textContent = '';
    try {
      await start(await loadFromInput($('load-input').value));
    } catch (err) {
      $('load-error').textContent = err.message;
    }
  };
}

async function main() {
  bindControls();
  bookPromise = loadOpeningBook('data/openings.json');
  try {
    const game = await loadFromParams(new URLSearchParams(location.search));
    if (game) await start(game);
    else $('loader').hidden = false;
  } catch (err) {
    $('loader').hidden = false;
    $('load-error').textContent = err.message;
  }
}

main();
