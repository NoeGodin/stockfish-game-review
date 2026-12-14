// Analysis page controller.
import { CLASSES, classifyMove, gameAccuracy } from '../lib/classify.js';
import { Engine } from '../lib/engine.js';
import { buildGame, terminalStatus } from '../lib/game.js';
import { COLORS, coachComment } from '../lib/motifs.js';
import { findSacrifice } from '../lib/sacrifice.js';
import { pieceSafety } from '../lib/safety.js';
import { loadOpeningBook } from '../lib/openings.js';
import { createBoard } from './board.js';
import { createGraph } from './graph.js';
import { loadFromInput, loadFromParams } from './loader.js';
import {
  renderComment, renderEngineLines, renderEvalBar, renderMoveList, renderPlayers, renderSummary, renderVariation,
} from './views.js';

const ENGINE_URL = 'vendor/stockfish/stockfish-19-lite-single.js';
const DEFAULT_DEPTH = 14;
const GOOD_CLASSES = ['brilliant', 'best', 'great', 'book'];
const BAD_CLASSES = ['inaccuracy', 'mistake', 'miss', 'blunder'];
const BEST_LINE_PLIES = 10;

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

const toArrow = (uci, color) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), color });

/** Coach squares; on a bad move they take the colour of its grade (like the move badge). */
function coachSquares(coach, cls) {
  if (!BAD_CLASSES.includes(cls)) return coach.squares;
  return coach.squares.map((sq) => ({ ...sq, color: CLASSES[cls].color }));
}

/** Coach arrows, plus the blue best-move arrow; arrows revealing my moves only while "M" is on. */
function boardArrows(coach, best, showBest) {
  const arrows = coach ? coach.arrows.filter((a) => showBest || !a.spoiler) : [];
  if (showBest && best && !arrows.some((a) => a.from === best.from && a.to === best.to)) arrows.push(best);
  return arrows;
}

/** Coach sentence + visuals for move `idx` of the game. */
function coachFor(idx, showBest) {
  const { game, results, infos } = state;
  if (idx < 0 || !infos[idx]) return null;
  return coachComment({
    fen: game.positions[idx],
    uci: game.moves[idx].uci,
    me: state.orientation,
    cls: infos[idx].cls,
    before: results[idx],
    after: results[idx + 1],
    showBest,
    ply: idx,
    isRecapture: idx > 0 && Boolean(game.moves[idx].captured) && Boolean(game.moves[idx - 1].captured)
      && game.moves[idx - 1].to === game.moves[idx].to,
  });
}

function renderSidePanels(fen, now) {
  const { game, results, infos, ply, orientation } = state;
  renderEvalBar($('evalbar'), { evaluation: evalOf(now), orientation });
  renderPlayers($('player-top'), $('player-bottom'), { fen, headers: game.headers, orientation });
  graph.render({ evals: game.positions.map((_, i) => evalOf(results[i])), infos, current: ply });
  renderMoveList($('moves'), { game, infos, current: ply });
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

/** Best-line mode: the board shows the engine's best line instead of the game. */
function renderVariationMode() {
  const { variation: v, orientation } = state;
  const fen = v.line.positions[v.step];
  const move = v.line.moves[v.step - 1];
  const coach = coachComment({
    fen: v.line.positions[v.step - 1],
    uci: move.uci,
    me: orientation,
    cls: 'best',
    before: { lines: [{ evaluation: null, pv: v.pv.slice(v.step - 1) }] },
    after: { lines: [{ evaluation: null, pv: v.pv.slice(v.step) }] },
    isRecapture: v.step > 1 && Boolean(move.captured) && Boolean(v.line.moves[v.step - 2].captured)
      && v.line.moves[v.step - 2].to === move.to,
  });
  board.render({
    fen,
    orientation,
    lastMove: move,
    arrows: boardArrows(coach, null, true),
    highlights: coach ? coach.squares : [],
    badge: v.step === 1 ? { square: move.to, cls: 'best' } : null,
    safety: $('show-safety').checked ? pieceSafety(fen) : null,
  });
  renderVariation($('comment'), { line: v.line, step: v.step, coach, evaluation: v.evaluation });
  renderEngineLines($('lines'), { fen, result: null, hidden: true });
  renderSidePanels(fen, { lines: [{ evaluation: v.evaluation }] });
}

function render() {
  renderQueued = false;
  if (state.variation) {
    renderVariationMode();
    return;
  }
  const { game, results, infos, ply, orientation } = state;
  const fen = game.positions[ply];
  const last = ply > 0 ? game.moves[ply - 1] : null;
  const info = ply > 0 ? infos[ply - 1] : null;
  const before = ply > 0 ? results[ply - 1] : null;
  const showBest = $('show-best').checked;
  const coach = coachFor(ply - 1, showBest);
  // Better move: blue for mine, green for the opponent's (so it never looks like my answer).
  const bestColor = last && last.color === orientation ? COLORS.best : COLORS.theirBest;
  const best = info && !GOOD_CLASSES.includes(info.cls) && before && before.best ? toArrow(before.best, bestColor) : null;
  const arrows = boardArrows(coach, best, showBest);
  const now = results[ply];
  board.render({
    fen,
    orientation,
    lastMove: last,
    arrows,
    highlights: coach ? coachSquares(coach, info.cls) : [],
    badge: info && last ? { square: last.to, cls: info.cls } : null,
    safety: $('show-safety').checked ? pieceSafety(fen) : null,
  });
  renderComment($('comment'), {
    game, results, infos, opening: state.openingAt[ply], current: ply, showBest, coach, me: orientation,
  });
  renderEngineLines($('lines'), { fen, result: now, hidden: !showBest });
  renderSidePanels(fen, now);
}

function scheduleRender() {
  if (renderQueued || !state) return;
  renderQueued = true;
  requestAnimationFrame(render);
}

/** Enters best-line mode for the move leading to the current ply. */
function showBestLine() {
  if (!state || state.ply === 0 || !$('show-best').checked) return;
  const idx = state.ply - 1;
  const before = state.results[idx];
  if (!before || !before.best || !before.lines[0]) return;
  const pv = before.lines[0].pv.slice(0, BEST_LINE_PLIES);
  let line;
  try {
    line = buildGame(state.game.positions[idx], pv.map((u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })));
  } catch {
    return;
  }
  state.variation = { line, pv, step: 1, evaluation: before.lines[0].evaluation };
  scheduleRender();
}

function leaveBestLine() {
  if (!state || !state.variation) return;
  state.variation = null;
  scheduleRender();
}

/** Step forward/backward: inside the best line when it is shown, else in the game. */
function step(delta) {
  if (!state) return;
  const v = state.variation;
  if (!v) {
    goTo(state.ply + delta);
    return;
  }
  const next = v.step + delta;
  if (next < 1) {
    leaveBestLine();
    return;
  }
  v.step = Math.min(next, v.line.moves.length);
  scheduleRender();
}

function goTo(ply) {
  if (!state) return;
  state.variation = null;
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
    game,
    isBook,
    openingAt,
    results: [],
    infos: [],
    ply: 0,
    orientation: game.myColor || 'w', // the coach talks to the player at the bottom
    runId: null,
    variation: null,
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
  const savedSide = localStorage.getItem('side') === 'b' ? 'b' : 'w';
  document.querySelector(`input[name="side"][value="${savedSide}"]`).checked = true;
  $('first').onclick = () => goTo(0);
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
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
  $('comment').onclick = (e) => {
    const action = e.target.closest('[data-action]');
    if (!action) return;
    if (action.dataset.action === 'see-best') showBestLine();
    if (action.dataset.action === 'resume') leaveBestLine();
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
    if (e.key === 'Escape' && state) {
      setLoaderOpen(false);
      leaveBestLine();
    }
    if (!state || e.target.matches('textarea, input, select')) return;
    const actions = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      b: () => (state.variation ? leaveBestLine() : showBestLine()),
      B: () => (state.variation ? leaveBestLine() : showBestLine()),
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
      const side = document.querySelector('input[name="side"]:checked').value;
      localStorage.setItem('side', side);
      await start(await loadFromInput($('load-input').value, side));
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
