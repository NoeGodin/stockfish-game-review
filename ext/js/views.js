// DOM views: move list, move comment, engine lines, summary, eval bar.
import { CLASSES, describeEval, formatEval, winPercent } from '../lib/classify.js';
import { numberMoves, pvToSan } from '../lib/game.js';
import { explain } from '../lib/explain.js';

const SUMMARY_ORDER = ['brilliant', 'great', 'book', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function badgeHtml(cls) {
  const c = CLASSES[cls];
  return c ? `<span class="badge" style="background:${c.color}" title="${c.label}">${c.icon}</span>` : '';
}

function moveNumberPrefix(fen) {
  const [, side, , , , num] = fen.split(' ');
  return side === 'w' ? `${num}.` : `${num}...`;
}

export function renderMoveList(root, { game, infos, current }) {
  const rows = [];
  const firstIsBlack = game.moves[0] && game.moves[0].color === 'b';
  const cells = firstIsBlack ? [null, ...game.moves.map((m, i) => i)] : game.moves.map((m, i) => i);
  for (let r = 0; r < cells.length; r += 2) {
    const num = Number(game.positions[cells[r] ?? 0].split(' ')[5]);
    const cell = (idx) => {
      if (idx == null) return '<td></td>';
      const info = infos[idx];
      const active = current === idx + 1 ? ' active' : '';
      return `<td class="mv${active}" data-ply="${idx + 1}">${info ? badgeHtml(info.cls) : ''}${esc(game.moves[idx].san)}</td>`;
    };
    rows.push(`<tr><th>${num}.</th>${cell(cells[r])}${cell(cells[r + 1])}</tr>`);
  }
  root.innerHTML = `<table>${rows.join('')}</table>`;
  // Scroll only the move list (scrollIntoView would also scroll the page).
  const active = root.querySelector('.active');
  if (!active) return;
  const margin = 40;
  const box = root.getBoundingClientRect();
  const cell = active.getBoundingClientRect();
  if (cell.top < box.top + margin) root.scrollTop -= box.top + margin - cell.top;
  else if (cell.bottom > box.bottom - margin) root.scrollTop += cell.bottom - (box.bottom - margin);
}

export function renderComment(root, {
  game, results, infos, opening, current, showBest = true, coach = null, me = null,
}) {
  if (current === 0) {
    root.innerHTML = '<p class="muted">Position de départ. Utilise ← → pour parcourir la partie.</p>';
    return;
  }
  const idx = current - 1;
  const move = game.moves[idx];
  const info = infos[idx];
  const prefix = moveNumberPrefix(game.positions[idx]);
  if (!info) {
    root.innerHTML = `<p><b>${prefix} ${esc(move.san)}</b> <span class="muted">— analyse en cours…</span></p>`;
    return;
  }
  const c = CLASSES[info.cls];
  const after = results[idx + 1];
  const text = explain({ fen: game.positions[idx], move, info, before: results[idx], after });
  const evalAfter = after && after.lines[0] ? formatEval(after.lines[0].evaluation) : '';
  const list = (items) => `<ul class="explain-list">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
  let html = `<div class="comment-head">${badgeHtml(info.cls)}<span><b>${prefix} ${esc(move.san)}</b> <span style="color:${c.color}">${c.phrase}</span></span><span class="comment-eval">${evalAfter}</span></div>`;
  if (coach) html += `<p class="coach-text">${esc(coach.text)}</p>`;
  if (info.cls === 'book' && opening) html += `<p class="opening-line">📖 ${esc(opening.eco)} · ${esc(opening.name)}</p>`;

  if (text.best && !showBest) {
    html += '<div class="hidden-best">Meilleur coup caché — cherche-le, puis appuie sur <kbd>M</kbd>.</div>';
  } else if (text.best) {
    const isOpponent = me && move.color !== me;
    const precise = ['excellent', 'good'].includes(info.cls);
    let title = precise ? 'Un peu plus précis :' : 'Il fallait jouer';
    if (isOpponent) title = precise ? 'Un peu plus précis pour l’adversaire :' : 'Son meilleur coup était';
    html += `<div class="best-box">
      <div class="best-title">${badgeHtml('best')}<span>${title} <b class="best-move">${esc(text.best.san)}</b></span>
        <button type="button" class="see-best" data-action="see-best" title="Jouer ce coup sur l’échiquier (B)">▶ Voir</button></div>
      <p class="best-why">${esc(text.best.why)}</p>
    </div>`;
  }
  const detailItems = [...text.verdict, ...text.details];
  if (detailItems.length) {
    html += `<details class="move-details"><summary>Détails</summary>${list(detailItems)}</details>`;
  }
  html += `<p class="muted small">Chances de gain perdues : ${info.loss.toFixed(1)} % · Précision du coup : ${info.accuracy.toFixed(0)} %</p>`;
  root.innerHTML = html;
}

/** Comment panel while stepping through the engine's best line ("Meilleur" mode). */
export function renderVariation(root, { line, step, coach, evaluation }) {
  const moves = line.moves.map((m, i) => {
    const prefix = numberMoves(line.positions[i], [m.san]).split(' ')[0];
    const label = m.color === 'w' || i === 0 ? `${prefix} ${esc(m.san)}` : esc(m.san);
    return `<span class="var-move${i + 1 === step ? ' active' : ''}">${label}</span>`;
  }).join(' ');
  root.innerHTML = `
    <div class="comment-head">${badgeHtml('best')}<span><b>Meilleur coup</b> <span class="muted">· coup ${step}/${line.moves.length} de la suite</span></span>
      <span class="comment-eval">${evaluation ? formatEval(evaluation) : ''}</span></div>
    ${coach ? `<p class="coach-text">${esc(coach.text)}</p>` : ''}
    <p class="var-line">${moves}</p>
    <button type="button" class="primary resume" data-action="resume">↩ Reprendre la partie</button>
    <p class="muted small">◀ ▶ pour parcourir la suite, Échap pour revenir.</p>`;
}

export function renderEngineLines(root, { fen, result, hidden = false }) {
  if (hidden) {
    root.innerHTML = '<p class="muted small">Masqué pour ne pas dévoiler la suite (touche <kbd>M</kbd>).</p>';
    return;
  }
  if (!result) {
    root.innerHTML = '<p class="muted">Calcul…</p>';
    return;
  }
  if (!result.best) {
    root.innerHTML = `<p class="muted">Fin de partie (${formatEval(result.lines[0].evaluation)}).</p>`;
    return;
  }
  root.innerHTML = result.lines.map((line, i) => `
    <div class="line" title="${i === 0 ? 'Meilleure suite' : 'Alternative'} · ${esc(describeEval(line.evaluation))} · profondeur ${line.depth}">
      <span class="line-eval">${formatEval(line.evaluation)}</span>
      <span class="line-moves">${esc(numberMoves(fen, pvToSan(fen, line.pv, 8)))}</span>
    </div>`).join('');
}

export function renderEvalBar(root, { evaluation, orientation }) {
  const fill = root.querySelector('.evalbar-white');
  const label = root.querySelector('.evalbar-label');
  const pct = evaluation ? winPercent(evaluation) : 50;
  root.classList.toggle('flipped', orientation === 'b');
  fill.style.height = `${pct}%`;
  label.textContent = evaluation ? formatEval(evaluation).replace(/^[+-]/, '') : '';
  label.classList.toggle('on-white', pct >= 50);
}

export function renderSummary(root, { headers, moves, infos, accuracy, opening, progress }) {
  const side = (color) => {
    const name = color === 'w' ? headers.White : headers.Black;
    const elo = color === 'w' ? headers.WhiteElo : headers.BlackElo;
    return `${esc(name || (color === 'w' ? 'Blancs' : 'Noirs'))}${elo ? ` <span class="muted">(${esc(elo)})</span>` : ''}`;
  };
  const count = (color, cls) => infos.filter((i, idx) => i && i.cls === cls && moves[idx].color === color).length;
  const acc = (v) => (v == null ? '…' : `${v.toFixed(1)}`);
  const rows = SUMMARY_ORDER.map((cls) => `<tr><td>${count('w', cls)}</td><td>${badgeHtml(cls)} ${CLASSES[cls].label}</td><td>${count('b', cls)}</td></tr>`).join('');
  root.innerHTML = `
    <div class="players"><div>♔ ${side('w')}</div><div class="result">${esc(headers.Result || '')}</div><div>♚ ${side('b')}</div></div>
    ${opening ? `<p class="opening">📖 <b>${esc(opening.eco)}</b> ${esc(opening.name)}</p>` : ''}
    <table class="acc"><tr><td class="acc-v">${acc(accuracy.w)}</td><td class="muted">Précision</td><td class="acc-v">${acc(accuracy.b)}</td></tr>${rows}</table>
    ${progress < 1 ? `<div class="progress"><div style="width:${(progress * 100).toFixed(0)}%"></div></div>` : ''}`;
}

const START_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const CAPTURE_ORDER = ['p', 'n', 'b', 'r', 'q'];

/** Pieces of each color missing from the board (i.e. captured by the other side) and material balance. */
export function capturedPieces(fen) {
  const counts = { w: {}, b: {} };
  for (const ch of fen.split(' ')[0]) {
    const p = ch.toLowerCase();
    if (!PIECE_VALUES[p]) continue;
    const c = ch === p ? 'b' : 'w';
    counts[c][p] = (counts[c][p] || 0) + 1;
  }
  const missing = (color) => CAPTURE_ORDER.flatMap((p) => Array(Math.max(0, START_COUNTS[p] - (counts[color][p] || 0))).fill(p));
  const value = (color) => CAPTURE_ORDER.reduce((sum, p) => sum + (counts[color][p] || 0) * PIECE_VALUES[p], 0);
  return { byWhite: missing('b'), byBlack: missing('w'), diff: value('w') - value('b') };
}

function playerHtml(color, headers, captured, advantage) {
  const name = color === 'w' ? headers.White : headers.Black;
  const elo = color === 'w' ? headers.WhiteElo : headers.BlackElo;
  const victimColor = color === 'w' ? 'b' : 'w';
  const icons = captured.map((p, i) => `<img src="assets/pieces/${victimColor}${p.toUpperCase()}.svg" alt="" class="${i > 0 && captured[i - 1] === p ? 'same' : ''}">`).join('');
  return `<img class="avatar" src="assets/pieces/${color}K.svg" alt="">
    <span class="player-name">${esc(name || (color === 'w' ? 'Blancs' : 'Noirs'))}</span>
    ${elo ? `<span class="muted">(${esc(elo)})</span>` : ''}
    <span class="captured">${icons}</span>
    ${advantage > 0 ? `<span class="material-adv">+${advantage}</span>` : ''}`;
}

export function renderPlayers(top, bottom, { fen, headers, orientation }) {
  const { byWhite, byBlack, diff } = capturedPieces(fen);
  const html = {
    w: playerHtml('w', headers, byWhite, diff),
    b: playerHtml('b', headers, byBlack, -diff),
  };
  bottom.innerHTML = html[orientation];
  top.innerHTML = html[orientation === 'w' ? 'b' : 'w'];
}
