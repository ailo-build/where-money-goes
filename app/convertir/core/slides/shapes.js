// The shapes of a slide as lines and curves, inside their own box. y grows downwards.
// A path is a list of [ 'M', x, y ] [ 'L', x, y ] [ 'C', x1, y1, x2, y2, x, y ] [ 'Z' ]
import { els, el1, attr, nameOf } from '../xml.js';
import { piecesOf } from './shapes-more.js';

/** Part of an oval, as curves. Angles in radians, clockwise from the right. */
export function arc(cx, cy, rx, ry, a0, a1) {
  const whole = Math.PI * 2;
  if (Math.abs(a1 - a0) > whole + 1e-6) a1 = a0 + ((a1 - a0) % whole) + Math.sign(a1 - a0) * whole; // once around is enough, whatever a damaged file says
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-6)), d = (a1 - a0) / n, k = (4 / 3) * Math.tan(d / 4), out = [];
  for (let i = 0; i < n; i++) {
    const p = a0 + d * i, q = p + d, [cp, sp, cq, sq] = [Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q)];
    out.push(['C', cx + rx * (cp - k * sp), cy + ry * (sp + k * cp), cx + rx * (cq + k * sq), cy + ry * (sq - k * cq), cx + rx * cq, cy + ry * sq]);
  }
  return out;
}
const poly = (...pts) => [['M', ...pts[0]], ...pts.slice(1).map((p) => ['L', ...p]), ['Z']];
/** The same turn for every closed piece, so that two that overlap add up instead of making a hole. */
const sameWay = (pts) => (pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) < 0 ? pts.toReversed() : pts);
export const box = (w, h) => poly([0, 0], [w, 0], [w, h], [0, h]);
export const oval = (w, h, x = 0, y = 0) => [['M', x + w, y + h / 2], ...arc(x + w / 2, y + h / 2, w / 2, h / 2, 0, Math.PI * 2), ['Z']];
/** A box whose corners are cut or round. r = [ top left, top right, bottom right, bottom left ] */
function corners(w, h, r, cut) {
  const [a, b, c, d] = r.map((v) => Math.max(0, Math.min(v, w / 2, h / 2))), Q = Math.PI / 2, turn = (cx, cy, k, from) => (k ? (cut ? [['L', cx + k * Math.cos(from + Q), cy + k * Math.sin(from + Q)]] : arc(cx, cy, k, k, from, from + Q)) : []);
  return [['M', a, 0], ['L', w - b, 0], ...turn(w - b, b, b, -Q), ['L', w, h - c], ...turn(w - c, h - c, c, 0), ['L', d, h], ...turn(d, h - d, d, Q), ['L', 0, a], ...turn(a, a, a, 2 * Q), ['Z']];
}
const star = (w, h, n, inner) => poly(...Array.from({ length: n * 2 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / n, k = i % 2 ? inner : 1; return [w / 2 + (w / 2) * k * Math.cos(a), h / 2 + (h / 2) * k * Math.sin(a)]; }));
const regular = (w, h, n, from = -Math.PI / 2) => poly(...Array.from({ length: n }, (_, i) => [w / 2 + (w / 2) * Math.cos(from + (i * 2 * Math.PI) / n), h / 2 + (h / 2) * Math.sin(from + (i * 2 * Math.PI) / n)]));

/** The shape by its name. `adj(i, d)` gives the i-th adjustment as a part of one. Null for the names we don't draw. */
export function preset(name, w, h, adj) {
  const s = Math.min(w, h);
  switch (name) {
    case 'rect': case 'flowChartProcess': case 'flowChartAlternateProcess': case 'flowChartInternalStorage': case 'flowChartPredefinedProcess': case 'textBox': case 'bevel': case 'plaque': case 'frame': case 'actionButtonBlank':
      if (name === 'frame') { const t = s * adj(1, 0.125); return [...box(w, h), ['M', t, t], ['L', t, h - t], ['L', w - t, h - t], ['L', w - t, t], ['Z']]; }
      return name === 'flowChartAlternateProcess' ? corners(w, h, [s, s, s, s].map((v) => v / 6)) : box(w, h);
    case 'roundRect': return corners(w, h, Array(4).fill(s * adj(1, 0.16667)));
    case 'round1Rect': return corners(w, h, [0, s * adj(1, 0.16667), 0, 0]);
    case 'round2SameRect': { const a = s * adj(1, 0.16667), b = s * adj(2, 0); return corners(w, h, [a, a, b, b]); }
    case 'round2DiagRect': { const a = s * adj(1, 0.16667), b = s * adj(2, 0); return corners(w, h, [a, b, a, b]); }
    case 'snip1Rect': return corners(w, h, [0, s * adj(1, 0.16667), 0, 0], true);
    case 'snip2SameRect': { const a = s * adj(1, 0.16667), b = s * adj(2, 0); return corners(w, h, [a, a, b, b], true); }
    case 'snip2DiagRect': { const a = s * adj(1, 0), b = s * adj(2, 0.16667); return corners(w, h, [a, b, a, b], true); }
    case 'flowChartTerminator': return corners(w, h, Array(4).fill(s / 2));
    case 'ellipse': case 'flowChartConnector': return oval(w, h);
    case 'donut': { const t = s * adj(1, 0.25), hole = oval(w - 2 * t, h - 2 * t, t, t); const back = [['M', w - t, h / 2], ...arc(w / 2, h / 2, w / 2 - t, h / 2 - t, 0, -Math.PI * 2), ['Z']]; return hole.length ? [...oval(w, h), ...back] : null; }
    case 'triangle': case 'flowChartExtract': return poly([w * adj(1, 0.5), 0], [w, h], [0, h]);
    case 'flowChartMerge': return poly([0, 0], [w, 0], [w / 2, h]);
    case 'rtTriangle': return poly([0, 0], [w, h], [0, h]);
    case 'diamond': case 'flowChartDecision': return poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]);
    case 'parallelogram': case 'flowChartInputOutput': { const a = name === 'parallelogram' ? s * adj(1, 0.25) : w / 5; return poly([a, 0], [w, 0], [w - a, h], [0, h]); }
    case 'trapezoid': { const a = s * adj(1, 0.25); return poly([a, 0], [w - a, 0], [w, h], [0, h]); }
    case 'pentagon': return regular(w, h, 5);
    case 'hexagon': { const a = s * adj(1, 0.25); return poly([a, 0], [w - a, 0], [w, h / 2], [w - a, h], [a, h], [0, h / 2]); }
    case 'octagon': return corners(w, h, Array(4).fill(s * adj(1, 0.29289)), true);
    case 'homePlate': case 'flowChartOffpageConnector': { const a = s * adj(1, 0.5); return poly([0, 0], [w - a, 0], [w, h / 2], [w - a, h], [0, h]); }
    case 'chevron': { const a = s * adj(1, 0.5); return poly([0, 0], [w - a, 0], [w, h / 2], [w - a, h], [0, h], [a, h / 2]); }
    case 'plus': case 'mathPlus': { const a = name === 'plus' ? s * adj(1, 0.25) : s * 0.38; return poly([a, 0], [w - a, 0], [w - a, a], [w, a], [w, h - a], [w - a, h - a], [w - a, h], [a, h], [a, h - a], [0, h - a], [0, a], [a, a]); }
    case 'mathMinus': return poly([w * 0.13, h * 0.38], [w * 0.87, h * 0.38], [w * 0.87, h * 0.62], [w * 0.13, h * 0.62]);
    case 'rightArrow': case 'leftArrow': case 'upArrow': case 'downArrow': case 'notchedRightArrow': {
      const across = /up|down/.test(name), L = across ? h : w, T = across ? w : h, head = Math.min(L, s * adj(2, 0.5)), t = (T * (1 - adj(1, 0.5))) / 2;
      let pts = [[0, t], [L - head, t], [L - head, 0], [L, T / 2], [L - head, T], [L - head, T - t], [0, T - t]];
      if (name === 'notchedRightArrow') pts.push([Math.min(head, ((T - 2 * t) / T) * head), T / 2]);
      if (/left|up/.test(name)) pts = pts.map(([x, y]) => [L - x, y]);
      return poly(...pts.map(([x, y]) => (across ? [y, x] : [x, y])));
    }
    case 'leftRightArrow': { const a = Math.min(w / 2, s * adj(2, 0.5)), t = (h * (1 - adj(1, 0.5))) / 2; return poly([0, h / 2], [a, 0], [a, t], [w - a, t], [w - a, 0], [w, h / 2], [w - a, h], [w - a, h - t], [a, h - t], [a, h]); }
    case 'upDownArrow': { const a = Math.min(h / 2, s * adj(2, 0.5)), t = (w * (1 - adj(1, 0.5))) / 2; return poly([w / 2, 0], [w, a], [w - t, a], [w - t, h - a], [w, h - a], [w / 2, h], [0, h - a], [t, h - a], [t, a], [0, a]); }
    case 'star4': return star(w, h, 4, adj(1, 0.125) * 2); case 'star5': return star(w, h, 5, adj(1, 0.19098) * 2);
    case 'star6': return star(w, h, 6, 0.577); case 'star8': return star(w, h, 8, 0.75); case 'star12': return star(w, h, 12, 0.75); case 'star16': return star(w, h, 16, 0.75); case 'star24': return star(w, h, 24, 0.75);
    case 'wedgeRectCallout': case 'wedgeRoundRectCallout': case 'wedgeEllipseCallout': {
      const tip = [w * (0.5 + adj(1, -0.20833)), h * (0.5 + adj(2, 0.625))], body = name === 'wedgeRectCallout' ? box(w, h) : name === 'wedgeEllipseCallout' ? oval(w, h) : corners(w, h, Array(4).fill(s * 0.16667));
      const side = Math.abs(adj(1, -0.20833)) * w > Math.abs(adj(2, 0.625)) * h, near = (v, L) => L * (v > L / 2 ? 17 / 24 : 7 / 24), c = side ? [tip[0] > w / 2 ? w * 0.97 : w * 0.03, near(tip[1], h)] : [near(tip[0], w), tip[1] > h / 2 ? h * 0.97 : h * 0.03], k = (side ? h : w) * 0.125;
      if (name === 'wedgeEllipseCallout') { const a = Math.atan2((tip[1] - h / 2) / h, (tip[0] - w / 2) / w); c[0] = w / 2 + w * 0.42 * Math.cos(a); c[1] = h / 2 + h * 0.42 * Math.sin(a); }
      return [...body, ...poly(...sameWay([tip, side ? [c[0], c[1] - k] : [c[0] - k, c[1]], side ? [c[0], c[1] + k] : [c[0] + k, c[1]]]))];
    }
    case 'cloud': case 'cloudCallout': { const p = []; for (const [x, y, a, b] of [[0.02, 0.35, 0.36, 0.42], [0.2, 0.08, 0.38, 0.5], [0.45, 0.02, 0.36, 0.5], [0.62, 0.25, 0.37, 0.46], [0.5, 0.45, 0.36, 0.5], [0.2, 0.48, 0.42, 0.5]]) p.push(...oval(w * a, h * b, w * x, h * y)); return [...p, ...box(1, 1).map((c) => (c[0] === 'Z' ? c : [c[0], w * (0.25 + 0.5 * c[1]), h * (0.25 + 0.5 * c[2])]))]; }
    case 'can': case 'flowChartMagneticDisk': { const r = Math.min(h / 4, s * adj(1, 0.25) / 2); return [['M', 0, r], ...arc(w / 2, r, w / 2, r, Math.PI, Math.PI * 2), ['L', w, h - r], ...arc(w / 2, h - r, w / 2, r, 0, Math.PI), ['Z']]; }
    case 'flowChartDocument': return [['M', 0, 0], ['L', w, 0], ['L', w, h * 0.86], ['C', w * 0.6, h * 0.76, w * 0.45, h * 1.1, 0, h * 0.94], ['Z']];
    case 'flowChartManualInput': return poly([0, h * 0.2], [w, 0], [w, h], [0, h]);
    case 'flowChartDelay': return [['M', 0, 0], ['L', w / 2, 0], ...arc(w / 2, h / 2, w / 2, h / 2, -Math.PI / 2, Math.PI / 2), ['L', 0, h], ['Z']];
    case 'pie': case 'chord': case 'arc': case 'blockArc': {
      const at = (i, d) => adj(i, d / 100000) * 100000 / 60000 * (Math.PI / 180), a0 = at(1, name === 'blockArc' ? 10800000 : name === 'arc' ? 16200000 : name === 'chord' ? 2700000 : 0); let a1 = at(2, name === 'blockArc' ? 0 : name === 'arc' ? 0 : 16200000);
      while (a1 <= a0) a1 += Math.PI * 2;
      const [rx, ry] = [w / 2, h / 2], first = ['M', rx + rx * Math.cos(a0), ry + ry * Math.sin(a0)], edge = arc(rx, ry, rx, ry, a0, a1);
      if (name === 'arc') return [first, ...edge];
      if (name === 'chord') return [first, ...edge, ['Z']];
      if (name === 'pie') return [first, ...edge, ['L', rx, ry], ['Z']];
      const t = s * adj(3, 0.25), [ix, iy] = [rx - t, ry - t];
      return [first, ...edge, ['L', rx + ix * Math.cos(a1), ry + iy * Math.sin(a1)], ...arc(rx, ry, ix, iy, a1, a0), ['Z']];
    }
    case 'cube': { const q = s * adj(1, 0.25); return [...poly([0, q], [q, 0], [w, 0], [w, h - q], [w - q, h], [0, h]), ['M', 0, q], ['L', w - q, q], ['L', w, 0], ['M', w - q, q], ['L', w - q, h]]; }
    case 'smileyFace': return [...oval(w, h), ...oval(w * 0.1, h * 0.1, w * 0.29, h * 0.3), ...oval(w * 0.1, h * 0.1, w * 0.61, h * 0.3), ['M', w * 0.23, h * 0.72], ['C', w * 0.37, h * 0.86, w * 0.63, h * 0.86, w * 0.77, h * 0.72], ['C', w * 0.63, h * 0.86, w * 0.37, h * 0.86, w * 0.23, h * 0.72]];
    case 'sun': { const q = adj(1, 0.25), at = (r, a) => [w / 2 + w * r * Math.cos(a), h / 2 + h * r * Math.sin(a)]; return [...oval(w * (1 - 2 * q), h * (1 - 2 * q), w * q, h * q), ...Array.from({ length: 8 }, (_, i) => poly(at(0.5, (i * Math.PI) / 4), at(0.5 - q * 0.8, (i * Math.PI) / 4 + 0.27), at(0.5 - q * 0.8, (i * Math.PI) / 4 - 0.27))).flat()]; }
    case 'moon': { const d = w * Math.min(0.875, adj(1, 0.5)), r = w - d; return [['M', w, 0], ['C', w * 0.45, 0, 0, h * 0.22, 0, h / 2], ['C', 0, h * 0.78, w * 0.45, h, w, h], ['C', d + r * 0.45, h * 0.85, d, h * 0.7, d, h / 2], ['C', d, h * 0.3, d + r * 0.45, h * 0.15, w, 0], ['Z']]; }
    case 'lightningBolt': return poly(...[[8472, 0], [12860, 6080], [11050, 6797], [16577, 12007], [14767, 12877], [21600, 21600], [10012, 14915], [12222, 13987], [5022, 9705], [7602, 8382], [0, 3890]].map(([x, y]) => [(x / 21600) * w, (y / 21600) * h]));
    case 'heart': return [['M', w / 2, h / 4], ['C', w * 0.70833, -h / 3, w * 1.52083, h / 4, w / 2, h], ['C', -w * 0.52083, h / 4, w * 0.29167, -h / 3, w / 2, h / 4], ['Z']];
    case 'teardrop': return [['M', 0, h / 2], ...arc(w / 2, h / 2, w / 2, h / 2, Math.PI, Math.PI * 1.5), ['L', w, 0], ['L', w, h / 2], ...arc(w / 2, h / 2, w / 2, h / 2, 0, Math.PI), ['Z']];
    case 'line': case 'straightConnector1': return [['M', 0, 0], ['L', w, h]];
    case 'bentConnector2': return [['M', 0, 0], ['L', w, 0], ['L', w, h]];
    case 'bentConnector3': case 'bentConnector4': case 'bentConnector5': { const x = w * adj(1, 0.5); return [['M', 0, 0], ['L', x, 0], ['L', x, h], ['L', w, h]]; }
    case 'curvedConnector2': return [['M', 0, 0], ['C', w * 0.55, 0, w, h * 0.45, w, h]];
    case 'curvedConnector3': case 'curvedConnector4': case 'curvedConnector5': { const x = w * adj(1, 0.5); return [['M', 0, 0], ['C', x, 0, x, h, w, h]]; }
    case 'leftBracket': return [['M', w, 0], ['L', 0, 0], ['L', 0, h], ['L', w, h]]; case 'rightBracket': return [['M', 0, 0], ['L', w, 0], ['L', w, h], ['L', 0, h]];
    case 'leftBrace': return [['M', w, 0], ['C', w / 2, 0, w / 2, 0, w / 2, h * 0.12], ['L', w / 2, h * 0.42], ['C', w / 2, h / 2, w / 2, h / 2, 0, h / 2], ['C', w / 2, h / 2, w / 2, h / 2, w / 2, h * 0.58], ['L', w / 2, h * 0.88], ['C', w / 2, h, w / 2, h, w, h]];
    case 'rightBrace': return [['M', 0, 0], ['C', w / 2, 0, w / 2, 0, w / 2, h * 0.12], ['L', w / 2, h * 0.42], ['C', w / 2, h / 2, w / 2, h / 2, w, h / 2], ['C', w / 2, h / 2, w / 2, h / 2, w / 2, h * 0.58], ['L', w / 2, h * 0.88], ['C', w / 2, h, w / 2, h, 0, h]];
    default: return null;
  }
}
/** The shapes that are only lines. */
export const OPEN = /^line|connector|bracket|brace|^arc$/i;
/** All the pieces of a shape, each with what is drawn of it. A name we don't know is a box. */
export function shapeOf(name, w, h, adj) {
  const open = OPEN.test(name), more = piecesOf(name, w, h, adj);
  if (more?.[0]) return more;
  return [{ path: preset(name, w, h, adj) || box(w, h), fill: !open, line: true, ...(pieced(name) ? { under: true } : {}) }, ...(more || []).slice(1)];
}
/** Shapes made of pieces that overlap: their outline goes under the color, or the seams would show. */
const pieced = (name) => /^(cloud|wedge)/.test(name);
/** The part of the shape where its text goes: [ left, top, right, bottom ] to leave free. */
export function textRoom(name, w, h, adj) {
  const s = Math.min(w, h), q = 0.14645, r = (k) => [k, k, k, k];
  switch (name) {
    case 'ellipse': case 'flowChartConnector': case 'donut': case 'wedgeEllipseCallout': case 'teardrop': case 'pie': case 'chord': return [w * q, h * q, w * q, h * q];
    case 'roundRect': return r(s * adj(1, 0.16667) * 0.29289);
    case 'wedgeRoundRectCallout': return r(s * 0.16667 * 0.29289);
    case 'round2SameRect': return [0, s * adj(1, 0.16667) * 0.29289, 0, 0].map((v, i) => (i % 2 ? v : s * adj(1, 0.16667) * 0.29289));
    case 'octagon': return r((s * adj(1, 0.29289)) / 2);
    case 'triangle': case 'flowChartExtract': return [w * adj(1, 0.5) * 0.5, h / 2, w * (1 - adj(1, 0.5)) * 0.5, 0];
    case 'rtTriangle': return [w / 12, (h * 7) / 12, (w * 5) / 12, h / 12];
    case 'flowChartMerge': return [w / 4, 0, w / 4, h / 2];
    case 'diamond': case 'flowChartDecision': return [w / 4, h / 4, w / 4, h / 4];
    case 'parallelogram': case 'flowChartInputOutput': return [w / 6, h / 12, w / 6, h / 12];
    case 'trapezoid': return [w / 8, h / 8, w / 8, 0];
    case 'hexagon': { const a = (s * adj(1, 0.25)) / 2; return [a, h * 0.1, a, h * 0.1]; }
    case 'chevron': { const a = s * adj(1, 0.5); return 2 * a < w ? [a, 0, a, 0] : [0, 0, 0, 0]; }
    case 'homePlate': return [0, 0, (s * adj(1, 0.5)) / 2, 0];
    case 'pentagon': return [w * 0.19, h * 0.22, w * 0.19, 0];
    case 'star4': return r(s * 0.33); case 'star5': return [w * 0.31, h * 0.38, w * 0.31, h * 0.23]; case 'star6': case 'star8': case 'star12': case 'star16': case 'star24': return [w * 0.2, h * 0.2, w * 0.2, h * 0.2];
    case 'cube': { const q = s * adj(1, 0.25); return [0, q, q, 0]; }
    case 'smileyFace': return [w * q, h * q, w * q, h * q];
    case 'sun': return [w * 0.28, h * 0.28, w * 0.28, h * 0.28];
    case 'moon': return [w * 0.15, h * 0.2, w * 0.4, h * 0.2];
    case 'heart': return [w * 0.17, h * 0.25, w * 0.17, h * 0.33];
    case 'plus': return [0, s * adj(1, 0.25), 0, s * adj(1, 0.25)];
    case 'cloud': case 'cloudCallout': return [w * 0.14, h * 0.17, w * 0.2, h * 0.2];
    case 'can': case 'flowChartMagneticDisk': return [0, Math.min(h / 4, (s * adj(1, 0.25)) / 2) * 2, 0, 0];
    case 'flowChartDocument': return [0, 0, 0, h * 0.2];
    case 'rightArrow': case 'leftArrow': case 'leftRightArrow': case 'notchedRightArrow': { const t = (h * (1 - adj(1, 0.5))) / 2, a = (s * adj(2, 0.5)) / 2; return [name === 'rightArrow' ? 0 : a, t, name === 'leftArrow' ? 0 : a, t]; }
    case 'upArrow': case 'downArrow': case 'upDownArrow': { const t = (w * (1 - adj(1, 0.5))) / 2, a = (s * adj(2, 0.5)) / 2; return [t, name === 'downArrow' ? 0 : a, t, name === 'upArrow' ? 0 : a]; }
    case 'frame': case 'bevel': return r(s * adj(1, 0.125));
    case 'plaque': return r(s * adj(1, 0.16667) * 0.70711);
    case 'foldedCorner': return [0, 0, 0, s * adj(1, 0.16667)];
    case 'corner': return [0, h - s * adj(1, 0.5), 0, 0];
    case 'wave': return [0, h * adj(1, 0.125) * 2, 0, h * adj(1, 0.125) * 2];
    case 'ribbon': case 'ribbon2': { const x = (w * (1 - adj(2, 0.5))) / 2, d = h * adj(1, 0.16667); return name === 'ribbon' ? [x, d, x, 0] : [x, 0, x, d]; }
    case 'horizontalScroll': { const c = s * adj(1, 0.125); return [c, c, c / 2, c]; } case 'verticalScroll': { const c = s * adj(1, 0.125); return [c, c, c, c / 2]; }
    case 'gear6': case 'gear9': return [w * 0.22, h * 0.22, w * 0.22, h * 0.22];
    case 'irregularSeal1': case 'irregularSeal2': return [w * 0.22, h * 0.3, w * 0.25, h * 0.33];
    case 'flowChartPredefinedProcess': return [w / 8, 0, w / 8, 0];
    case 'flowChartMultidocument': return [0, h * 0.17, w * 0.14, h * 0.2];
    case 'flowChartPreparation': case 'flowChartManualOperation': return [w / 5, 0, w / 5, 0];
    case 'rightArrowCallout': return [0, 0, w * (1 - adj(4, 0.64977)), 0]; case 'leftArrowCallout': return [w * (1 - adj(4, 0.64977)), 0, 0, 0];
    case 'downArrowCallout': return [0, 0, 0, h * (1 - adj(4, 0.64977))]; case 'upArrowCallout': return [0, h * (1 - adj(4, 0.64977)), 0, 0];
    default: return null;
  }
}
/** The adjustments that a shape carries: { adj1: 50000 } and so on. */
export function adjustments(prst) {
  const list = els(el1(prst, 'avLst'), 'gd').map((g) => [attr(g, 'name'), Number(/^val\s+(-?[\d.]+)/.exec(attr(g, 'fmla') || '')?.[1])]);
  return (i, d) => { const g = list.find(([n]) => n === `adj${i}` || (i === 1 && n === 'adj')); return g && Number.isFinite(g[1]) ? g[1] / 100000 : d; };
}
/** A shape drawn by hand, or an icon: its own paths. `w` and `h` in points. */
export function custom(geom, w, h) {
  const W = w * 12700, H = h * 12700, s = Math.min(W, H);
  const known = { w: W, h: H, l: 0, t: 0, r: W, b: H, hc: W / 2, vc: H / 2, ss: s, ls: Math.max(W, H), wd2: W / 2, hd2: H / 2, wd4: W / 4, hd4: H / 4, cd4: 5400000, cd2: 10800000, '3cd4': 16200000 };
  const val = (v) => (Number.isFinite(Number(v)) ? Number(v) : known[v] ?? 0);
  for (const g of [...els(el1(geom, 'avLst'), 'gd'), ...els(el1(geom, 'gdLst'), 'gd')]) {
    const [op, ...a] = (attr(g, 'fmla') || '').trim().split(/\s+/), [x, y, z] = a.map(val), A = Math.PI / 10800000;
    known[attr(g, 'name')] = { val: x, '*/': z ? (x * y) / z : 0, '+-': x + y - z, '+/': z ? (x + y) / z : 0, '?:': x > 0 ? y : z, abs: Math.abs(x), max: Math.max(x, y), min: Math.min(x, y), sqrt: Math.sqrt(Math.max(0, x)), pin: Math.min(Math.max(x, y), z), sin: x * Math.sin(y * A), cos: x * Math.cos(y * A), tan: x * Math.tan(y * A), mod: Math.hypot(x, y, z), at2: Math.atan2(y, x) / A, cat2: x * Math.cos(Math.atan2(z, y)), sat2: x * Math.sin(Math.atan2(z, y)) }[op] ?? 0;
  }
  return els(el1(geom, 'pathLst'), 'path').map((p) => {
    const kx = w / (Number(attr(p, 'w')) || W || 1), ky = h / (Number(attr(p, 'h')) || H || 1), out = [];
    let at = [0, 0];
    for (const c of els(p)) {
      const pts = els(c, 'pt').map((q) => [val(attr(q, 'x')) * kx, val(attr(q, 'y')) * ky]);
      switch (nameOf(c)) {
        case 'moveTo': if (pts[0]) out.push(['M', ...(at = pts[0])]); break;
        case 'lnTo': if (pts[0]) out.push(['L', ...(at = pts[0])]); break;
        case 'cubicBezTo': if (pts.length > 2) { out.push(['C', ...pts.flat()]); at = pts[2]; } break;
        case 'quadBezTo': if (pts.length > 1) { const [q, e] = pts; out.push(['C', at[0] + (q[0] - at[0]) * 2 / 3, at[1] + (q[1] - at[1]) * 2 / 3, e[0] + (q[0] - e[0]) * 2 / 3, e[1] + (q[1] - e[1]) * 2 / 3, ...e]); at = e; } break;
        case 'arcTo': {
          const rx = val(attr(c, 'wR')) * kx, ry = val(attr(c, 'hR')) * ky, a0 = (val(attr(c, 'stAng')) / 10800000) * Math.PI, sw = (val(attr(c, 'swAng')) / 10800000) * Math.PI;
          const curves = arc(at[0] - rx * Math.cos(a0), at[1] - ry * Math.sin(a0), rx, ry, a0, a0 + sw);
          out.push(...curves);
          at = curves.at(-1).slice(-2);
          break;
        }
        case 'close': out.push(['Z']); break;
        default:
      }
    }
    return { path: out, fill: attr(p, 'fill') !== 'none', line: attr(p, 'stroke') !== '0' && attr(p, 'stroke') !== 'false' };
  }).filter((p) => p.path.length);
}
