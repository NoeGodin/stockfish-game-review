// Evaluation graph (White win% per ply). Click to jump to a ply.
import { CLASSES, winPercent } from '../lib/classify.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const H = 100;
const MARKED = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];

function el(name, attrs) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
}

export function createGraph(container, onSelect) {
  const svg = el('svg', { preserveAspectRatio: 'none', class: 'graph' });
  container.append(svg);
  let plies = 1;

  svg.addEventListener('click', (e) => {
    const rect = svg.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    onSelect(Math.round(ratio * (plies - 1)));
  });

  /** evals[i] = White-POV eval of position i (or undefined), infos[i] = classification of move i. */
  function render({ evals, infos, current }) {
    plies = evals.length;
    const W = Math.max(plies - 1, 1);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const y = (ev) => H - (winPercent(ev) / 100) * H;
    const known = evals.map((ev, i) => (ev ? [i, y(ev)] : null)).filter(Boolean);
    const nodes = [el('rect', { x: 0, y: 0, width: W, height: H, class: 'graph-bg' })];
    if (known.length > 1) {
      const pts = known.map(([x, yy]) => `${x},${yy.toFixed(2)}`).join(' L');
      nodes.push(el('path', { d: `M0,${H} L${pts} L${known[known.length - 1][0]},${H} Z`, class: 'graph-white' }));
    }
    nodes.push(el('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: 'graph-mid' }));
    infos.forEach((info, i) => {
      if (!info || !MARKED.includes(info.cls) || !evals[i + 1]) return;
      // Zero-length line with round cap + non-scaling stroke = round dot despite stretched viewBox.
      const yy = y(evals[i + 1]);
      nodes.push(el('line', {
        x1: i + 1, x2: i + 1, y1: yy, y2: yy, stroke: CLASSES[info.cls].color, class: 'graph-dot',
      }));
    });
    nodes.push(el('line', { x1: current, x2: current, y1: 0, y2: H, class: 'graph-cursor' }));
    svg.replaceChildren(...nodes);
  }

  return { render };
}
