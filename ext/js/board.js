// Board rendering: squares, pieces, last-move highlight, classification badge, arrows.
import { CLASSES } from '../lib/classify.js';

const FILES = 'abcdefgh';
const SVG_NS = 'http://www.w3.org/2000/svg';

function fenToPieces(fen) {
  const pieces = {};
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      pieces[FILES[f] + (8 - r)] = color + ch.toUpperCase();
      f += 1;
    }
  });
  return pieces;
}

/** Display coordinates (0-7 col/row from top-left) of a square. */
function squareXY(square, orientation) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  return orientation === 'w' ? { x: file, y: 7 - rank } : { x: 7 - file, y: rank };
}

const SHAFT = 0.18;
const HEAD_W = 0.22;
const HEAD_L = 0.38;

/**
 * Arrow geometry in board units: a shaft path and a head polygon.
 * Knight jumps are drawn as an L (long leg first, then a 90° turn), like chess.com.
 */
function arrowShape(from, to, orientation) {
  const a = squareXY(from, orientation);
  const b = squareXY(to, orientation);
  const [x1, y1, x2, y2] = [a.x + 0.5, a.y + 0.5, b.x + 0.5, b.y + 0.5];
  const [dx, dy] = [Math.abs(x2 - x1), Math.abs(y2 - y1)];
  const isKnight = (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
  const corner = isKnight ? (dy > dx ? [x1, y2] : [x2, y1]) : null;
  const [lx, ly] = corner || [x1, y1]; // start of the last leg
  const len = Math.hypot(x2 - lx, y2 - ly);
  const [ux, uy] = [(x2 - lx) / len, (y2 - ly) / len];
  const [px, py] = [-uy, ux];
  const [hx, hy] = [x2 - ux * HEAD_L, y2 - uy * HEAD_L];
  const [fx, fy] = corner || [x2, y2]; // end of the first leg
  const firstLen = Math.hypot(fx - x1, fy - y1);
  const [sx, sy] = [x1 + ((fx - x1) / firstLen) * 0.2, y1 + ((fy - y1) / firstLen) * 0.2];
  const fmt = (n) => n.toFixed(3);
  const path = [[sx, sy], ...(corner ? [corner] : []), [hx, hy]]
    .map(([x, y], i) => `${i ? 'L' : 'M'}${fmt(x)},${fmt(y)}`).join(' ');
  const head = [[hx + px * HEAD_W, hy + py * HEAD_W], [x2, y2], [hx - px * HEAD_W, hy - py * HEAD_W]]
    .map((pt) => pt.map(fmt).join(',')).join(' ');
  return { path, head };
}

function arrowElement({ from, to, color }, orientation) {
  const { path, head } = arrowShape(from, to, orientation);
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('opacity', '0.8');
  const shaft = document.createElementNS(SVG_NS, 'path');
  shaft.setAttribute('d', path);
  shaft.setAttribute('fill', 'none');
  shaft.setAttribute('stroke', color);
  shaft.setAttribute('stroke-width', String(SHAFT));
  shaft.setAttribute('stroke-linejoin', 'miter');
  const tip = document.createElementNS(SVG_NS, 'polygon');
  tip.setAttribute('points', head);
  tip.setAttribute('fill', color);
  g.append(shaft, tip);
  return g;
}

const ANIM_MS = 200;
const CHECK_FLASH_MS = 600;
const WOBBLE_MS = 350;
const WOBBLE = ['0deg', '-9deg', '8deg', '-5deg', '3deg', '0deg'];
const MAX_ANIMATED = 4; // more changes than this (jump in the game) = no animation

/** Pairs squares that lost a piece with squares that gained the same piece (nearest first). */
function pieceMoves(prev, next) {
  const gone = Object.keys(prev).filter((sq) => prev[sq] !== next[sq]);
  const came = Object.keys(next).filter((sq) => next[sq] !== prev[sq]);
  if (came.length > MAX_ANIMATED) return [];
  const used = new Set();
  const dist = (s1, s2) => Math.abs(s1.charCodeAt(0) - s2.charCodeAt(0)) + Math.abs(s1[1] - s2[1]);
  return came.flatMap((to) => {
    const from = gone
      .filter((sq) => !used.has(sq) && prev[sq] === next[to])
      .sort((x, y) => dist(x, to) - dist(y, to))[0];
    if (!from) return [];
    used.add(from);
    return [{ from, to }];
  });
}

export function createBoard(container) {
  let prevPieces = null;
  let prevOrientation = null;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  container.classList.add('board');
  const grid = document.createElement('div');
  grid.className = 'board-grid';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 8 8');
  svg.classList.add('board-arrows');
  // Kept across renders, so a re-render during the analysis does not cut the check flash short.
  const flashLayer = document.createElement('div');
  flashLayer.className = 'board-flash';
  container.append(grid, flashLayer, svg);

  /** safety: optional result of pieceSafety(fen), shows attacker/defender counts. */
  /** highlights: [{ square, color }] coloured squares illustrating the coach comment. */
  /** flashCheck: the move just played gives check; the checked king's square flashes red and wobbles. */
  function render({
    fen, orientation = 'w', lastMove = null, badge = null, arrows = [], safety = null, highlights = [],
    flashCheck = false,
  }) {
    const highlightAt = Object.fromEntries(highlights.map((h) => [h.square, h.color]));
    const pieces = fenToPieces(fen);
    const cells = [];
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const file = orientation === 'w' ? x : 7 - x;
        const rank = orientation === 'w' ? 7 - y : y;
        const sq = FILES[file] + (rank + 1);
        const cell = document.createElement('div');
        cell.className = `sq ${(file + rank) % 2 === 0 ? 'dark' : 'light'}`;
        cell.dataset.square = sq;
        if (lastMove && (sq === lastMove.from || sq === lastMove.to)) cell.classList.add('last');
        if (highlightAt[sq]) {
          const hl = document.createElement('span');
          hl.className = 'hl';
          hl.style.background = highlightAt[sq];
          cell.append(hl);
        }
        if (x === 0) cell.insertAdjacentHTML('beforeend', `<span class="coord rank">${rank + 1}</span>`);
        if (y === 7) cell.insertAdjacentHTML('beforeend', `<span class="coord file">${FILES[file]}</span>`);
        if (pieces[sq]) {
          const img = document.createElement('img');
          img.src = `assets/pieces/${pieces[sq]}.svg`;
          img.alt = pieces[sq];
          img.draggable = false;
          cell.append(img);
        }
        const info = safety && safety[sq];
        if (info) {
          if (info.inDanger) cell.classList.add('danger');
          const att = info.type === 'k' ? 0 : info.attackers.length;
          const def = info.type === 'k' ? 0 : info.defenders.length;
          if (att) cell.insertAdjacentHTML('beforeend', `<span class="count att" title="Attaquée par ${att} pièce(s)">${att}</span>`);
          if (def) cell.insertAdjacentHTML('beforeend', `<span class="count def" title="Protégée par ${def} pièce(s)">${def}</span>`);
        }
        if (badge && badge.square === sq && CLASSES[badge.cls]) {
          const b = document.createElement('span');
          b.className = 'sq-badge';
          b.style.background = CLASSES[badge.cls].color;
          b.innerHTML = CLASSES[badge.cls].icon; // trusted constant markup
          b.title = CLASSES[badge.cls].label;
          cell.append(b);
        }
        cells.push(cell);
      }
    }
    grid.replaceChildren(...cells);
    if (prevPieces && prevOrientation === orientation && !reduceMotion) {
      animate(pieceMoves(prevPieces, pieces), orientation);
    }
    if (flashCheck) showCheck(pieces, fen.split(' ')[1], orientation);
    prevPieces = pieces;
    prevOrientation = orientation;
    svg.replaceChildren(...arrows.map((arrow) => arrowElement(arrow, orientation)));
  }

  function showCheck(pieces, side, orientation) {
    const king = Object.keys(pieces).find((sq) => pieces[sq] === `${side}K`);
    if (!king) return;
    const { x, y } = squareXY(king, orientation);
    const flash = document.createElement('span');
    flash.className = 'check-flash';
    flash.style.left = `${x * 12.5}%`;
    flash.style.top = `${y * 12.5}%`;
    flashLayer.append(flash);
    flash.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.25 }, { opacity: 0 }], { duration: CHECK_FLASH_MS, easing: 'ease-out' })
      .finished.then(() => flash.remove(), () => flash.remove());
    if (reduceMotion) return;
    const img = grid.querySelector(`[data-square="${king}"] img`);
    if (img) {
      img.animate(WOBBLE.map((r) => ({ transform: `rotate(${r})` })), { duration: WOBBLE_MS, delay: ANIM_MS, easing: 'ease-in-out' });
    }
  }

  function animate(moves, orientation) {
    moves.forEach(({ from, to }) => {
      const img = grid.querySelector(`[data-square="${to}"] img`);
      if (!img) return;
      const a = squareXY(from, orientation);
      const b = squareXY(to, orientation);
      img.classList.add('moving');
      img.animate(
        [{ transform: `translate(${(a.x - b.x) * 100}%, ${(a.y - b.y) * 100}%)` }, { transform: 'none' }],
        { duration: ANIM_MS, easing: 'ease-out' },
      ).finished.then(() => img.classList.remove('moving'), () => {});
    });
  }

  return { render };
}
