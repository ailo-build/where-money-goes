// The less usual shapes of a slide, and those made of several pieces.
// A piece is { path, fill, line, tone?, holes? }: `tone` darkens (below 0) or lightens (above 0) the color of the shape.
import { arc, box, oval } from './shapes.js';

/** The shapes of the old PowerPoint and Word, by their number. */
export const SHAPE = { 2: 'roundRect', 3: 'ellipse', 4: 'diamond', 5: 'triangle', 6: 'rtTriangle', 7: 'parallelogram', 8: 'trapezoid', 9: 'hexagon', 10: 'octagon', 11: 'plus', 12: 'star5', 13: 'rightArrow', 15: 'homePlate', 16: 'cube', 19: 'arc', 20: 'line', 21: 'plaque', 22: 'can', 23: 'donut', 32: 'straightConnector1', 33: 'bentConnector2', 34: 'bentConnector3', 35: 'bentConnector4', 36: 'bentConnector5', 37: 'curvedConnector2', 38: 'curvedConnector3', 39: 'curvedConnector4', 40: 'curvedConnector5', 53: 'ribbon', 54: 'ribbon2', 55: 'chevron', 56: 'pentagon', 57: 'noSmoking', 58: 'star8', 59: 'star16', 60: 'star32', 61: 'wedgeRectCallout', 62: 'wedgeRoundRectCallout', 63: 'wedgeEllipseCallout', 64: 'wave', 65: 'foldedCorner', 66: 'leftArrow', 67: 'downArrow', 68: 'upArrow', 69: 'leftRightArrow', 70: 'upDownArrow', 71: 'irregularSeal1', 72: 'irregularSeal2', 73: 'lightningBolt', 74: 'heart', 76: 'quadArrow', 77: 'leftArrowCallout', 78: 'rightArrowCallout', 79: 'upArrowCallout', 80: 'downArrowCallout', 84: 'bevel', 85: 'leftBracket', 86: 'rightBracket', 87: 'leftBrace', 88: 'rightBrace', 89: 'leftUpArrow', 90: 'bentUpArrow', 91: 'bentArrow', 92: 'star24', 93: 'stripedRightArrow', 94: 'notchedRightArrow', 95: 'blockArc', 96: 'smileyFace', 97: 'verticalScroll', 98: 'horizontalScroll', 99: 'circularArrow', 101: 'uturnArrow', 106: 'cloudCallout', 109: 'flowChartProcess', 110: 'flowChartDecision', 111: 'flowChartInputOutput', 112: 'flowChartPredefinedProcess', 113: 'flowChartInternalStorage', 114: 'flowChartDocument', 115: 'flowChartMultidocument', 116: 'flowChartTerminator', 117: 'flowChartPreparation', 118: 'flowChartManualInput', 119: 'flowChartManualOperation', 120: 'flowChartConnector', 121: 'flowChartPunchedCard', 122: 'flowChartPunchedTape', 123: 'flowChartSummingJunction', 124: 'flowChartOr', 125: 'flowChartCollate', 126: 'flowChartSort', 127: 'flowChartExtract', 128: 'flowChartMerge', 130: 'flowChartOnlineStorage', 131: 'flowChartMagneticTape', 132: 'flowChartMagneticDisk', 133: 'flowChartMagneticDrum', 134: 'flowChartDisplay', 135: 'flowChartDelay', 176: 'flowChartAlternateProcess', 177: 'flowChartOffpageConnector', 183: 'sun', 184: 'moon', 185: 'bracketPair', 186: 'bracePair', 187: 'star4', 188: 'doubleWave' };
const P = Math.PI, Q = P / 2;
const poly = (...pts) => [['M', ...pts[0]], ...pts.slice(1).map((p) => ['L', ...p]), ['Z']];
const way = (...pts) => poly(...pts).slice(0, -1);
const whole = (path, more) => ({ path, fill: true, line: true, ...more });
const drawn = (path) => ({ path, fill: false, line: true });
const toned = (path, tone, line = true) => ({ path, fill: true, line, tone });
/** The same path with every point somewhere else. */
const moved = (path, to) => path.map(([op, ...n]) => { const out = [op]; for (let i = 0; i < n.length; i += 2) out.push(...to(n[i], n[i + 1])); return out; });
const SEALS = {
  irregularSeal1: '10800 5800 14522 0 14155 5325 18380 4457 16702 7315 21097 8137 17607 10475 21600 13290 16837 12942 18145 18095 14020 14457 13247 19737 10532 14935 8485 21600 7715 15627 4762 17617 5667 13937 135 14587 3722 11775 0 8615 4627 7617 370 2295 7312 6320 8352 2295',
  irregularSeal2: '11462 4342 14790 0 14525 5777 18007 3172 16380 6532 21600 6645 16985 9402 18270 11290 16380 12310 18877 15632 14640 14350 14942 17370 12180 15935 11612 18842 9872 17370 8700 19712 7527 18125 4917 21600 4805 18240 1285 17825 3330 15370 0 12877 3935 11592 1172 8270 5372 7817 4502 3625 8550 6382 9722 1887',
};
const wave = (w, h, a, n) => {
  const y = h * a, d = (y * 10) / 3, L = w / n, top = [], under = [];
  for (let i = 0; i < n; i++) { top.push(['C', L * (i + 1 / 3), y - d, L * (i + 2 / 3), y + d, L * (i + 1), y]); under.push(['C', L * (n - i - 1 / 3), h - y + d, L * (n - i - 2 / 3), h - y - d, L * (n - i - 1), h - y]); }
  return [['M', 0, y], ...top, ['L', w, h - y], ...under, ['Z']];
};
const document = (w, h, x = 0, y = 0) => [['M', x, y], ['L', x + w, y], ['L', x + w, y + h * 0.8], ['C', x + w / 2, y + h * 0.8, x + w / 2, y + h * 1.1, x, y + h * 0.935], ['Z']];
const block = (x, y, w, h) => box(w, h).map(([op, ...n]) => (n.length ? [op, n[0] + x, n[1] + y] : [op]));

/** The pieces of a shape, or null when it is one of the plain ones or we don't know it. */
export function piecesOf(name, w, h, adj) {
  [w, h] = [Math.max(0.01, w), Math.max(0.01, h)];
  const s = Math.min(w, h), mx = w / 2, my = h / 2, deg = (i, d) => ((adj(i, d / 1e5) * 1e5) / 60000 / 180) * P;
  switch (name) {
    case 'cube': { const q = s * adj(1, 0.25); return [whole(block(0, q, w - q, h - q)), toned(poly([0, q], [q, 0], [w, 0], [w - q, q]), 0.2), toned(poly([w - q, q], [w, 0], [w, h - q], [w - q, h]), -0.2)]; }
    case 'can': case 'flowChartMagneticDisk': { const r = name === 'can' ? Math.min(my, (s * adj(1, 0.25)) / 2) : h / 6; return [whole([['M', 0, r], ...arc(mx, r, mx, r, P, 0), ['L', w, h - r], ...arc(mx, h - r, mx, r, 0, P), ['Z']]), toned([['M', 0, r], ...arc(mx, r, mx, r, P, 3 * P), ['Z']], 0.4)]; }
    case 'flowChartMagneticDrum': { const r = w / 6; return [whole([['M', r, 0], ['L', w - r, 0], ...arc(w - r, my, r, my, -Q, Q), ['L', r, h], ...arc(r, my, r, my, Q, 3 * Q), ['Z']]), drawn([['M', w - r, h], ...arc(w - r, my, r, my, Q, 3 * Q)])]; }
    case 'bevel': { const t = s * adj(1, 0.125), [r, b] = [w - t, h - t]; return [whole(block(t, t, w - 2 * t, h - 2 * t)), toned(poly([0, 0], [w, 0], [r, t], [t, t]), 0.2), toned(poly([0, h], [t, b], [r, b], [w, h]), -0.2), toned(poly([0, 0], [t, t], [t, b], [0, h]), 0.4), toned(poly([w, 0], [w, h], [r, b], [r, t]), -0.4)]; }
    case 'foldedCorner': { const d = s * adj(1, 0.16667), [x, y] = [w - d, h - d]; return [whole(poly([0, 0], [w, 0], [w, y], [x, h], [0, h])), toned(poly([x, h], [x + d / 5, y + d / 5], [w, y]), -0.2)]; }
    case 'plaque': { const r = s * adj(1, 0.16667); return [whole([['M', 0, r], ...arc(0, 0, r, r, Q, 0), ['L', w - r, 0], ...arc(w, 0, r, r, P, Q), ['L', w, h - r], ...arc(w, h, r, r, -Q, -P), ['L', r, h], ...arc(0, h, r, r, 0, -Q), ['Z']])]; }
    case 'halfFrame': { const y = s * adj(1, 0.33333), x = s * adj(2, 0.33333); return [whole(poly([0, 0], [w, 0], [w - (y * w) / h, y], [x, y], [x, h - (x * h) / w], [0, h]))]; }
    case 'corner': { const y = h - s * adj(1, 0.5), x = s * adj(2, 0.5); return [whole(poly([0, 0], [x, 0], [x, y], [w, y], [w, h], [0, h]))]; }
    case 'diagStripe': return [whole(poly([0, h * adj(1, 0.5)], [w * adj(1, 0.5), 0], [w, 0], [0, h]))];
    case 'pieWedge': return [whole([['M', 0, h], ...arc(w, h, w, h, P, 3 * Q), ['L', w, h], ['Z']])];
    case 'noSmoking': {
      const t = s * adj(1, 0.1875), [rx, ry] = [mx - t, my - t], d = Math.asin(Math.min(1, t / 2 / Math.max(1, Math.min(rx, ry)))), at = P / 4;
      const cut = (a, b) => [['M', mx + rx * Math.cos(a), my + ry * Math.sin(a)], ...arc(mx, my, rx, ry, a, b), ['Z']];
      return [whole([...oval(w, h), ...cut(at + d, at + P - d), ...cut(at + P + d, at + 2 * P - d)], { holes: true })];
    }
    case 'wave': return [whole(wave(w, h, adj(1, 0.125), 1))];
    case 'doubleWave': return [whole(wave(w, h, adj(1, 0.0625), 2))];
    case 'flowChartPunchedTape': return [whole(wave(w, h, 0.1, 1))];
    case 'irregularSeal1': case 'irregularSeal2': { const n = SEALS[name].split(' ').map(Number); return [whole(poly(...Array.from({ length: n.length / 2 }, (_, i) => [(n[i * 2] / 21600) * w, (n[i * 2 + 1] / 21600) * h])))]; }
    case 'gear6': case 'gear9': {
      const n = name === 'gear6' ? 6 : 9, r = 1 - 2 * adj(1, n === 6 ? 0.15 : 0.1) * (n === 6 ? 1 : 1.2), pts = [];
      for (let i = 0; i < n; i++) { const a = -Q + ((i + (n % 2 ? 0 : 0.5)) * 2 * P) / n, k = P / n; for (const [da, m] of [[-0.62, r], [-0.34, 1], [0.34, 1], [0.62, r]]) pts.push([mx + mx * m * Math.cos(a + da * k), my + my * m * Math.sin(a + da * k)]); }
      return [whole(poly(...pts))];
    }
    case 'heptagon': case 'decagon': case 'dodecagon': { const n = { heptagon: 7, decagon: 10, dodecagon: 12 }[name], from = name === 'heptagon' ? -Q : name === 'decagon' ? 0 : P / 12; return [whole(poly(...Array.from({ length: n }, (_, i) => [mx + mx * Math.cos(from + (i * 2 * P) / n), my + my * Math.sin(from + (i * 2 * P) / n)])))]; }
    case 'star7': case 'star10': case 'star32': { const n = Number(name.slice(4)), k = adj(1, { 7: 0.346, 10: 0.42533, 32: 0.375 }[n]) * 2; return [whole(poly(...Array.from({ length: n * 2 }, (_, i) => { const a = -Q + (i * P) / n, r = i % 2 ? k : 1; return [mx + mx * r * Math.cos(a), my + my * r * Math.sin(a)]; })))]; }

    // ---- arrows ---------------------------------------------------------------------------
    case 'bentArrow': {
      const t = s * adj(1, 0.25), aw = s * adj(2, 0.25), up = aw - t / 2, x = w - s * adj(3, 0.25), d = Math.min(s * adj(4, 0.4375), x, h - up), e = Math.max(d - t, 0);
      return [whole([['M', 0, h], ['L', 0, up + d], ...(d ? arc(d, up + d, d, d, P, 3 * Q) : []), ['L', x, up], ['L', x, 0], ['L', w, aw], ['L', x, 2 * aw], ['L', x, up + t], ['L', t + e, up + t], ...(e ? arc(t + e, up + t + e, e, e, 3 * Q, P) : []), ['L', t, h], ['Z']])];
    }
    case 'uturnArrow': {
      const t = s * adj(1, 0.25), aw = s * adj(2, 0.25), g = aw - t / 2, end = h * adj(5, 0.75), y = end - s * adj(3, 0.25), r = w - g, d = Math.min(s * adj(4, 0.4375), r / 2, y), e = Math.max(d - t, 0), x7 = r - t;
      return [whole([['M', 0, h], ['L', 0, d], ...(d ? arc(d, d, d, d, P, 3 * Q) : []), ['L', r - d, 0], ...(d ? arc(r - d, d, d, d, -Q, 0) : []), ['L', r, y], ['L', w, y], ['L', w - aw, end], ['L', w - 2 * aw, y], ['L', x7, y], ['L', x7, t + e], ...(e ? arc(x7 - e, t + e, e, e, 0, -Q) : []), ['L', t + e, t], ...(e ? arc(t + e, t + e, e, e, 3 * Q, P) : []), ['L', t, h], ['Z']])];
    }
    case 'bentUpArrow': { const t = s * adj(1, 0.25), aw = s * adj(2, 0.25), y = s * adj(3, 0.25), x = w - aw; return [whole(poly([0, h - t], [x - t / 2, h - t], [x - t / 2, y], [w - 2 * aw, y], [x, 0], [w, y], [x + t / 2, y], [x + t / 2, h], [0, h]))]; }
    case 'leftUpArrow': { const t = s * adj(1, 0.25) / 2, a = s * adj(2, 0.25), l = s * adj(3, 0.25), x = w - a, y = h - a; return [whole(poly([0, y], [l, h - 2 * a], [l, y - t], [x - t, y - t], [x - t, l], [w - 2 * a, l], [x, 0], [w, l], [x + t, l], [x + t, y + t], [l, y + t], [l, h]))]; }
    case 'quadArrow': case 'leftRightUpArrow': {
      const t = s * adj(1, name === 'quadArrow' ? 0.225 : 0.25) / 2, a = s * adj(2, name === 'quadArrow' ? 0.225 : 0.25), l = s * adj(3, name === 'quadArrow' ? 0.225 : 0.25), y = name === 'quadArrow' ? my : h - a;
      const top = [[0, y], [l, y - a], [l, y - t], [mx - t, y - t], [mx - t, l], [mx - a, l], [mx, 0], [mx + a, l], [mx + t, l], [mx + t, y - t], [w - l, y - t], [w - l, y - a], [w, y], [w - l, y + a], [w - l, y + t]];
      return [whole(poly(...top, ...(name === 'quadArrow' ? [[mx + t, y + t], [mx + t, h - l], [mx + a, h - l], [mx, h], [mx - a, h - l], [mx - t, h - l], [mx - t, y + t]] : []), [l, y + t], [l, y + a]))];
    }
    case 'stripedRightArrow': { const t = (h * (1 - adj(1, 0.5))) / 2, x = w - s * adj(2, 0.5); return [whole([...block(0, t, s / 32, h - 2 * t), ...block(s / 16, t, s / 16, h - 2 * t), ...poly([(s * 5) / 32, t], [x, t], [x, 0], [w, my], [x, h], [x, h - t], [(s * 5) / 32, h - t])])]; }
    case 'curvedRightArrow': case 'curvedLeftArrow': case 'curvedDownArrow': case 'curvedUpArrow': {
      // Drawn as the one to the right, and then turned.
      const flat = /Down|Up/.test(name), [W, H] = flat ? [h, w] : [w, h], t = s * adj(1, 0.25), aw = s * adj(2, 0.5), l = Math.min(W * 0.9, s * adj(3, 0.25)), q = Math.max(1, (H - aw / 2 - t / 2) / 2), x = W - l;
      const a = Math.acos(-l / W), y = q + q * Math.sin(a), mid = y + t / 2;
      const dark = [['M', W, 0], ...arc(W, q, W, q, 3 * Q, P), ['L', 0, q + t], ...arc(W, q + t, W, q, P, 3 * Q), ['Z']], main = [['M', 0, q], ...arc(W, q, W, q, P, a), ['L', x, mid - aw / 2], ['L', W, mid], ['L', x, mid + aw / 2], ['L', x, y + t], ...arc(W, q + t, W, q, a, P), ['Z']];
      const to = { curvedRightArrow: (u, v) => [u, v], curvedLeftArrow: (u, v) => [w - u, v], curvedDownArrow: (u, v) => [v, u], curvedUpArrow: (u, v) => [v, h - u] }[name];
      return [toned(moved(dark, to), -0.4), whole(moved(main, to))];
    }
    case 'circularArrow': case 'leftCircularArrow': {
      const t = s * adj(1, 0.125), aw = s * adj(5, 0.125), back = name !== 'circularArrow';
      let a0 = deg(4, 10800000), a1 = deg(3, back ? 1142319 : 20457681); const more = Math.abs(deg(2, 1142319));
      if (back) while (a1 >= a0) a1 -= 2 * P; else while (a1 <= a0) a1 += 2 * P;
      const rx = mx - aw, ry = my - aw, [ox, oy, ix, iy] = [rx + t / 2, ry + t / 2, rx - t / 2, ry - t / 2], at = (a, X, Y) => [mx + X * Math.cos(a), my + Y * Math.sin(a)], tip = a1 + (back ? -more : more);
      return [whole([['M', ...at(a0, ox, oy)], ...arc(mx, my, ox, oy, a0, a1), ['L', ...at(a1, rx + aw, ry + aw)], ['L', ...at(tip, rx, ry)], ['L', ...at(a1, rx - aw, ry - aw)], ['L', ...at(a1, ix, iy)], ...arc(mx, my, ix, iy, a1, a0), ['Z']])];
    }
    case 'rightArrowCallout': case 'leftArrowCallout': case 'upArrowCallout': case 'downArrowCallout': {
      const up = /^(up|down)/.test(name), [W, H] = up ? [h, w] : [w, h], t = s * adj(1, 0.25) / 2, a = s * adj(2, 0.25), l = s * adj(3, 0.25), x = W * adj(4, 0.64977), y = H / 2;
      const to = { right: (u, v) => [u, v], left: (u, v) => [w - u, v], down: (u, v) => [v, u], up: (u, v) => [v, h - u] }[/^[a-z]+/.exec(name)[0]];
      return [whole(moved(poly([0, 0], [x, 0], [x, y - t], [W - l, y - t], [W - l, y - a], [W, y], [W - l, y + a], [W - l, y + t], [x, y + t], [x, H], [0, H]), to))];
    }
    case 'bentConnector4': { const x = w * adj(1, 0.5), y = h * adj(2, 0.5); return [drawn(way([0, 0], [x, 0], [x, y], [w, y], [w, h]))]; }
    case 'bentConnector5': { const x = w * adj(1, 0.5), y = h * adj(2, 0.5), z = w * adj(3, 0.5); return [drawn(way([0, 0], [x, 0], [x, y], [z, y], [z, h], [w, h]))]; }
    case 'curvedConnector3': { const x = w * adj(1, 0.5); return [drawn([['M', 0, 0], ['C', x / 2, 0, x, h / 4, x, my], ['C', x, h * 0.75, (w + x) / 2, h, w, h]])]; }
    case 'curvedConnector4': { const x = w * adj(1, 0.5), y = h * adj(2, 0.5); return [drawn([['M', 0, 0], ['C', x / 2, 0, x, y / 4, x, y / 2], ['C', x, y, (w + x) / 2, y, (w + x) / 2, y], ['C', w, y, w, (h + y) / 2, w, h]])]; }
    case 'lineInv': return [drawn(way([0, h], [w, 0]))];

    // ---- ribbons and scrolls ----------------------------------------------------------------
    case 'ribbon': case 'ribbon2': {
      const d = h * adj(1, 0.16667), x = (w * (1 - adj(2, 0.5))) / 2, e = w / 8, f = w / 16, low = name === 'ribbon', to = (u, v) => [u, low ? h - v : v], P2 = (...p) => moved(poly(...p), to);
      const wing = (m) => P2(...[[0, d], [x + f, d], [x + f, h], [0, h], [e, (h + d) / 2]].map(([u, v]) => [m ? w - u : u, v])), fold = (m) => P2(...[[x, h - d], [x + f, h - d], [x + f, h]].map(([u, v]) => [m ? w - u : u, v]));
      return [whole(wing(false)), whole(wing(true)), toned(fold(false), -0.4), toned(fold(true), -0.4), whole(P2([x, 0], [w - x, 0], [w - x, h - d], [x, h - d]))];
    }
    case 'horizontalScroll': case 'verticalScroll': {
      const up = name === 'verticalScroll', [W, H] = up ? [h, w] : [w, h], c = s * adj(1, 0.125), r = c / 2, to = up ? (u, v) => [v, u] : (u, v) => [u, v];
      const roll = (x, y) => [['M', x, y + r], ...arc(x + r, y + r, r, r, P, 2 * P), ['L', x + c, y + H - c - r], ...arc(x + r, y + H - c - r, r, r, 0, P), ['Z']], eye = (x, y) => toned(moved(oval(r, r, x + r / 2, y + r / 2), to), -0.2);
      return [whole(moved(roll(W - c, 0), to)), whole(moved(block(r, c, W - c, H - 2 * c), to)), whole(moved(roll(0, c), to)), eye(W - c, 0), eye(0, c)];
    }

    // ---- flow charts and signs ----------------------------------------------------------------
    case 'flowChartPredefinedProcess': return [whole(box(w, h)), drawn(way([w / 8, 0], [w / 8, h])), drawn(way([w * 0.875, 0], [w * 0.875, h]))];
    case 'flowChartInternalStorage': return [whole(box(w, h)), drawn(way([w / 8, 0], [w / 8, h])), drawn(way([0, h / 8], [w, h / 8]))];
    case 'flowChartOr': return [whole(oval(w, h)), drawn(way([mx, 0], [mx, h])), drawn(way([0, my], [w, my]))];
    case 'flowChartSummingJunction': { const a = mx * (1 - Math.SQRT1_2), b = my * (1 - Math.SQRT1_2); return [whole(oval(w, h)), drawn(way([a, b], [w - a, h - b])), drawn(way([w - a, b], [a, h - b]))]; }
    case 'flowChartDocument': return [whole(document(w, h))];
    case 'flowChartMultidocument': return [2, 1, 0].map((i) => whole(document(w * 0.86, h * 0.84, w * 0.07 * i, h * 0.08 * (2 - i))));
    case 'flowChartPreparation': return [whole(poly([w / 5, 0], [w * 0.8, 0], [w, my], [w * 0.8, h], [w / 5, h], [0, my]))];
    case 'flowChartManualOperation': return [whole(poly([0, 0], [w, 0], [w * 0.8, h], [w / 5, h]))];
    case 'flowChartOffpageConnector': return [whole(poly([0, 0], [w, 0], [w, h * 0.8], [mx, h], [0, h * 0.8]))];
    case 'flowChartPunchedCard': return [whole(poly([w / 5, 0], [w, 0], [w, h], [0, h], [0, h / 5]))];
    case 'flowChartCollate': return [whole(poly([0, 0], [w, 0], [mx, my], [w, h], [0, h], [mx, my]))];
    case 'flowChartSort': return [whole(poly([mx, 0], [w, my], [mx, h], [0, my])), drawn(way([0, my], [w, my]))];
    case 'flowChartOnlineStorage': return [whole([['M', w / 6, 0], ['L', w, 0], ...arc(w, my, w / 6, my, -Q, -3 * Q), ['L', w / 6, h], ...arc(w / 6, my, w / 6, my, Q, 3 * Q), ['Z']])];
    case 'flowChartDisplay': return [whole([['M', 0, my], ['L', w / 6, 0], ['L', w * 0.833, 0], ...arc(w * 0.833, my, w / 6, my, -Q, Q), ['L', w / 6, h], ['Z']])];
    case 'flowChartMagneticTape': return [whole([['M', mx, h], ...arc(mx, my, mx, my, Q, 2 * P + P / 4), ['L', w, h * 0.853], ['L', w, h], ['Z']])];
    case 'funnel': { const r = h / 6, t = s * adj(1, 0.08); return [whole([['M', 0, r], ...arc(mx, r, mx, r, P, 2 * P), ['L', w * 0.62, h - r / 2], ...arc(mx, h - r / 2, w * 0.12, r / 2, 0, P), ['Z'], ...oval(w - 2 * t, 2 * r - 2 * t * 0.75, t, t * 0.75)], { holes: true })]; }
    case 'mathMultiply': { const t = (s * adj(1, 0.2352)) / 2, a = Math.atan2(h, w), [c, k] = [Math.cos(a), Math.sin(a)], L = Math.hypot(w, h) * 0.51965 / 2 * 1.32, arm = (sx, sy) => [mx + sx * c * L, my + sy * k * L], n = [k * t, c * t], jx = t / k, jy = t / c, [A, B, C, D] = [arm(-1, -1), arm(1, -1), arm(1, 1), arm(-1, 1)]; return [whole(poly([A[0] - n[0], A[1] + n[1]], [A[0] + n[0], A[1] - n[1]], [mx, my - jy], [B[0] - n[0], B[1] - n[1]], [B[0] + n[0], B[1] + n[1]], [mx + jx, my], [C[0] + n[0], C[1] - n[1]], [C[0] - n[0], C[1] + n[1]], [mx, my + jy], [D[0] + n[0], D[1] + n[1]], [D[0] - n[0], D[1] - n[1]], [mx - jx, my]))]; }
    case 'mathDivide': { const t = h * adj(1, 0.2352), g = h * adj(2, 0.0588), r = h * adj(3, 0.1176), dx = w * 0.13; return [whole([...block(dx, my - t / 2, w - 2 * dx, t), ...oval(2 * r, 2 * r, mx - r, my - t / 2 - g - 2 * r), ...oval(2 * r, 2 * r, mx - r, my + t / 2 + g)])]; }
    case 'mathEqual': case 'mathNotEqual': {
      const no = name === 'mathNotEqual', t = h * adj(1, 0.2352), g = (h * adj(no ? 3 : 2, 0.1176)) / 2, dx = w * 0.13, bars = [...block(dx, my - g - t, w - 2 * dx, t), ...block(dx, my + g, w - 2 * dx, t)];
      if (!no) return [whole(bars)];
      const a = deg(2, 6600000) - Q, k = Math.tan(a) * (h / 2), half = t / 2 / Math.cos(a);
      return [whole([...bars, ...poly([mx + k - half, 0], [mx + k + half, 0], [mx - k + half, h], [mx - k - half, h])], { under: true })];
    }

    // ---- brackets and callouts -----------------------------------------------------------------
    case 'leftBracket': case 'rightBracket': { const r = Math.min(my, s * adj(1, 0.08333)), p = [['M', w, 0], ...arc(w, r, w, r, 3 * Q, P), ['L', 0, h - r], ...arc(w, h - r, w, r, P, Q)]; return [drawn(name === 'leftBracket' ? p : moved(p, (x, y) => [w - x, y]))]; }
    case 'bracketPair': { const r = s * adj(1, 0.16667), p = [['M', r, 0], ...arc(r, r, r, r, 3 * Q, P), ['L', 0, h - r], ...arc(r, h - r, r, r, P, Q)]; return [drawn(p), drawn(moved(p, (x, y) => [w - x, y]))]; }
    case 'bracePair': { const r = s * adj(1, 0.08333), p = [['M', 2 * r, 0], ...arc(2 * r, r, r, r, 3 * Q, P), ['L', r, my - r], ...arc(0, my - r, r, r, 0, Q), ...arc(0, my + r, r, r, -Q, 0), ['L', r, h - r], ...arc(2 * r, h - r, r, r, P, Q)]; return [drawn(p), drawn(moved(p, (x, y) => [w - x, y]))]; }
    default:
  }
  const call = /^(border|accentBorder|accent|)[cC]allout([123])$/.exec(name);
  if (call) {
    const n = Number(call[2]) + 1, D = [[0.1875, -0.08333, 1.125, -0.38333], [0.1875, -0.08333, 0.1875, -0.16667, 1.125, -0.46667], [0.1875, -0.08333, 0.1875, -0.16667, 1, -0.16667, 1.12963, -0.08333]][n - 2];
    const pts = Array.from({ length: n }, (_, i) => [w * adj(i * 2 + 2, D[i * 2 + 1]), h * adj(i * 2 + 1, D[i * 2])]);
    return [{ path: box(w, h), fill: true, line: /order/.test(call[1]) }, drawn(way(...pts)), ...(/accent/.test(call[1]) ? [drawn(way([pts[0][0], 0], [pts[0][0], h]))] : [])];
  }
  if (name === 'cloudCallout') {
    const [tx, ty] = [mx + w * adj(1, -0.20833), my + h * adj(2, 0.625)], a = Math.atan2(ty - my, tx - mx), [ex, ey] = [mx + mx * 0.95 * Math.cos(a), my + my * 0.95 * Math.sin(a)];
    return [null, ...[[0.25, 0.09], [0.62, 0.06], [1, 0.03]].map(([k, r]) => whole(oval(2 * r * s, 2 * r * s, ex + (tx - ex) * k - r * s, ey + (ty - ey) * k - r * s)))];
  }
  return null;
}
