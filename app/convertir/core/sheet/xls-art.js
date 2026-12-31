// What floats over the cells of an old Excel file (.xls): pictures and charts. Follows [MS-ODRAW] and [MS-XLS].
// A chart comes out as read-chart.js would give it, so that it is drawn and written in the same way.
import { blipAt } from '../blip.js';
import { shownText } from './model.js';
import { SHAPE } from '../slides/shapes-more.js';

const KINDS = { 0x1017: 'bar', 0x1018: 'line', 0x1019: 'pie', 0x101a: 'area', 0x101b: 'dots', 0x103e: 'radar', 0x1040: 'radar' };

/** The parts of a drawing, one inside of the other. */
function* parts(b, from, to) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = from; at + 8 <= to;) {
    const end = Math.min(to, at + 8 + v.getUint32(at + 4, true));
    yield { type: v.getUint16(at + 2, true), inst: v.getUint16(at, true) >> 4, at, from: at + 8, to: end };
    at = end;
  }
}
const join = (list) => { const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of list) { out.set(p, at); at += p.length; } return out; };

/** The pictures of the whole book: the drawings of its sheets name them by their number, from 1. */
export function picturesOf(pieces) {
  const b = join(pieces), art = [...parts(b, 0, b.length)].find((r) => r.type === 0xf000), store = art && [...parts(b, art.from, art.to)].find((r) => r.type === 0xf001), list = store ? [...parts(b, store.from, store.to)] : [], seen = new Map();
  return (n) => {
    const e = list[n - 1];
    if (e && !seen.has(n)) seen.set(n, blipAt(b, e.type === 0xf007 ? e.from + 36 + b[e.from + 33] : e.at));
    return seen.get(n) || null;
  };
}

/** Each thing of the drawing of a sheet, in its order: where it is, in points, and its picture when it has one. */
export function placesOf(pieces, dress, picture, hue) {
  const b = join(pieces), v = new DataView(b.buffer), out = [], colWide = (i) => dress.cols.get(i) ?? dress.col, rowTall = (i) => dress.tall[i] ?? dress.row;
  // A color of its own, or one of the palette of the book.
  const tint = (n) => (n >>> 24 === 8 ? hue(n & 0xffff) || (n & 1 ? '#ffffff' : '#000000') : n >>> 24 ? null : `#${[n & 255, (n >> 8) & 255, (n >> 16) & 255].map((x) => x.toString(16).padStart(2, '0')).join('')}`);
  const sum = (a, z, one) => { let n = 0; for (let i = a; i < z; i++) n += one(i); return n; };
  /** The corners that a group gives to what it has inside: its own units, and where they are on the sheet. */
  function walk(from, to, group) {
    let inner = group, first = true;
    for (const r of parts(b, from, to)) {
      if (r.type === 0xf003) walk(r.from, r.to, inner);
      if (r.type !== 0xf004 && r.type !== 0xf002) continue;
      if (r.type === 0xf002) { walk(r.from, r.to, null); continue; }
      const kids = [...parts(b, r.from, r.to)], one = (t) => kids.find((k) => k.type === t), anchor = one(0xf010), child = one(0xf00f), units = one(0xf009);
      let place = null;
      if (anchor && anchor.to - anchor.from >= 18) {
        const [c1, x1, r1, y1, c2, x2, r2, y2] = Array.from({ length: 8 }, (_, k) => v.getUint16(anchor.from + 2 + k * 2, true));
        const dx = (x1 / 1024) * colWide(c1), dy = (y1 / 256) * rowTall(r1), end = { row: r2, col: c2, dx: (x2 / 1024) * colWide(c2), dy: (y2 / 256) * rowTall(r2) };
        if (c1 < 256 && c2 < 256 && c2 >= c1 && r2 >= r1) place = { row: r1, col: c1, dx, dy, to: end, width: sum(c1, c2, colWide) + end.dx - dx, height: sum(r1, r2, rowTall) + end.dy - dy };
      } else if (child && inner?.place && child.to - child.from >= 16) {
        const [x0, y0, x1, y1] = [0, 4, 8, 12].map((k) => v.getInt32(child.from + k, true)), { place: p, box } = inner, kx = p.width / (box[2] - box[0] || 1), ky = p.height / (box[3] - box[1] || 1);
        place = { row: p.row, col: p.col, dx: p.dx + (x0 - box[0]) * kx, dy: p.dy + (y0 - box[1]) * ky, width: (x1 - x0) * kx, height: (y1 - y0) * ky };
      }
      // The first of a group is the group itself.
      if (first && units && units.to - units.from >= 16) inner = { place, box: [0, 4, 8, 12].map((k) => v.getInt32(units.from + k, true)) };
      const whole = first && !!units;
      first = false;
      const opt = one(0xf00b), self = one(0xf00a), kind = self?.inst || 0, seen = { fill: '#ffffff', line: '#000000', w: 0.75, alpha: 1, turn: 0, on: true, edge: true };
      let image = null, hidden = false;
      const crop = [0, 0, 0, 0]; // left, top, right and bottom: which part of the picture is cut away
      for (let k = 0; opt && k < opt.inst && opt.from + k * 6 + 6 <= opt.to; k++) {
        const pid = v.getUint16(opt.from + k * 6, true), val = v.getUint32(opt.from + k * 6 + 2, true);
        if ((pid & 0x3fff) === 260) image = picture(val);
        if ((pid & 0x3fff) >= 256 && (pid & 0x3fff) <= 259) crop[[1, 3, 0, 2][(pid & 0x3fff) - 256]] = (val | 0) / 65536;
        const p = pid & 0x3fff;
        if (p === 4) seen.turn = (val | 0) / 65536; else if (p === 385) seen.fill = tint(val) || seen.fill; else if (p === 386) seen.alpha = Math.min(1, val / 65536); else if (p === 448) seen.line = tint(val) || seen.line; else if (p === 459) seen.w = Math.max(0.25, val / 12700);
        else if (p === 447 && val & 0x100000) seen.on = !!(val & 0x10); else if (p === 511 && val & 0x80000) seen.edge = !!(val & 8);
        if ((pid & 0x3fff) === 959) hidden = (val & 0x20002) === 0x20002;
      }
      // Only what has its own record in the sheet counts for the order.
      if (one(0xf011)) out.push(place && !hidden && (image || !self ? Math.min(place.width, place.height) : Math.max(place.width, place.height)) > 4 ? { place, image, ...(crop.some(Boolean) ? { crop } : {}), ...(image || whole || !self ? {} : { shape: { name: SHAPE[kind] || 'rect', fill: seen.on ? seen.fill : undefined, ...(seen.alpha < 1 ? { alpha: seen.alpha } : {}), line: seen.edge ? { color: seen.line, w: seen.w } : undefined, turn: seen.turn, fx: !!(v.getUint32(self.from + 4, true) & 0x40), fy: !!(v.getUint32(self.from + 4, true) & 0x80) } }) } : null);
    }
  }
  walk(0, b.length, null);
  return out;
}

/**
 * A chart, from its records [id, from, length]. `cells(tab, row, col)` gives a cell of the book,
 * `tabOf(n)` the sheet of a reference, `hue(n)` a color of the palette and `label(o, two)` a text.
 */
export function chartOf(b, list, { cells, tabOf, hue, label, codes }) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = (o) => (o >= 0 && o + 2 <= b.length ? v.getUint16(o, true) : 0), real = (o) => (o >= 0 && o + 8 <= b.length ? v.getFloat64(o, true) : 0);
  // What goes between a "begin" and an "end" belongs to the record before them.
  const root = { id: 0, kids: [] }, way = [root], kept = { 1: [], 2: [], 3: [] };
  let part = 0;
  for (const [id, o, n] of list) {
    const top = way.at(-1);
    if (id === 0x1033) way.push(top.kids.at(-1) || top);
    else if (id === 0x1034) { if (way.length > 1) way.pop(); }
    else if (id === 0x1065) part = u16(o);
    else if (part && (id === 0x203 || id === 0x204)) { const row = u16(o), col = u16(o + 2); if (kept[part] && row < 5000 && col < 256) (kept[part][col] ||= [])[row] = id === 0x203 ? { t: 'n', v: real(o + 6) } : { t: 's', v: label(o + 6, true) }; }
    else top.kids.push({ id, o, n, kids: [] });
  }
  const kids = (r, id) => (r ? r.kids.filter((k) => k.id === id) : []), kid = (r, id) => kids(r, id)[0], all = (r, id) => r.kids.flatMap((k) => [...(k.id === id ? [k] : []), ...all(k, id)]);
  const chart = kid(root, 0x1002);
  if (!chart) return null;
  /** The cells that a series names: one after the other, or null when it names none. */
  const linkOf = (s, which) => {
    const r = kids(s, 0x1051).find((k) => b[k.o] === which);
    if (!r || u16(r.o + 6) < 7) return null;
    const out = [], end = Math.min(r.o + 8 + u16(r.o + 6), r.o + r.n);
    for (let q = r.o + 8; q < end;) {
      const t = b[q] & 0x1f, area = t === 0x1b, tab = tabOf(u16(q + 1));
      if (b[q] === 0x10 || b[q] === 0x15) { q++; continue; } // joined, or between parentheses
      if (b[q] === 0x29 || b[q] === 0x26) { q += b[q] === 0x29 ? 3 : 7; continue; }
      if ((!area && t !== 0x1a) || tab == null) return null;
      const [r1, r2, c1, c2] = area ? [u16(q + 3), u16(q + 5), u16(q + 7) & 0x3fff, u16(q + 9) & 0x3fff] : [u16(q + 3), u16(q + 3), u16(q + 5) & 0x3fff, u16(q + 5) & 0x3fff];
      for (let y = r1; y <= r2 && out.length < 5000; y++) for (let x = c1; x <= c2 && out.length < 5000; x++) out.push(cells(tab, y, x) || null);
      q += area ? 11 : 7;
    }
    return out.some(Boolean) ? out : null;
  };
  const words = (r) => { const t = kid(r, 0x100d); return t ? label(t.o + 2, false).trim() : ''; }, asText = (c) => (c ? (c.t === 'n' ? shownText(c) : String(c.v ?? '')) : ''), asNumber = (c) => (c?.t === 'n' || typeof c?.v === 'number' ? Number(c.v) : NaN);
  // Each group of series has its kind, and goes with the first axis of values or with the second.
  const groups = kids(chart, 0x1041).flatMap((p) => kids(p, 0x1014).map((g) => ({ g, number: u16(g.o + 18), second: u16(p.o) === 1, how: g.kids.find((k) => KINDS[k.id]), usual: kid(g, 0x1006), parent: p }))).filter((g) => g.how);
  if (!groups.length) return null;
  const main = groups[0], first = main.how, flags = first.id === 0x1017 ? u16(first.o + 4) >> 1 : first.id === 0x1018 || first.id === 0x101a ? u16(first.o) : 0;
  const rgb = (o) => `#${[0, 1, 2].map((k) => (b[o + k] || 0).toString(16).padStart(2, '0')).join('')}`;
  /** What a series, or one of its points, says of its looks: undefined when it leaves it to the program. */
  const look = (d) => { const l = kid(d, 0x1007), a = kid(d, 0x100a), m = kid(d, 0x1009); return { line: l ? (u16(l.o + 4) === 5 ? null : u16(l.o + 8) & 1 ? undefined : rgb(l.o)) : undefined, fill: a && !(u16(a.o + 10) & 1) ? (u16(a.o + 8) ? rgb(a.o) : null) : undefined, mark: m ? u16(m.o + 8) !== 0 || !!(u16(m.o + 10) & 1) : undefined, dot: m && !(u16(m.o + 10) & 1) ? rgb(m.o + 4) : undefined }; };
  const series = [];
  let labels = [], format = '', format2 = '';
  kids(chart, 0x1003).forEach((s, i) => {
    if (kid(s, 0x104a)) return; // the trend of another one
    const g = groups.find((k) => k.number === u16(kid(s, 0x1045)?.o ?? -9)) || main, kind = KINDS[g.how.id], values = linkOf(s, 1) || kept[1][i] || [], names = linkOf(s, 2) || kept[2][i];
    if (names && names.length > labels.length) labels = Array.from(names, asText);
    // Each axis shows its numbers as the cells of its own series do.
    const code = Array.from(values).find((c) => c?.f && c.f !== 'General')?.f || '';
    if (g.second) format2 ||= code; else format ||= code;
    const looks = kids(s, 0x1006), own = look(looks.find((d) => u16(d.o) === 0xffff)), usual = look(g.usual), n = series.length, bubbles = g.how.id === 0x101b && !!(u16(g.how.o + 4) & 1);
    const stroke = /line|dots|radar/.test(kind) && !bubbles, line = own.line !== undefined ? own.line : usual.line, auto = (k) => hue((stroke ? 32 : 24) + (k % 8)) || '#4472c4', colors = [];
    for (const d of looks) if (u16(d.o) < 5000) { const c = look(d); colors[u16(d.o)] = c.fill || undefined; }
    const title = linkOf(s, 0), numbers = Array.from(values, asNumber), at = kind === 'dots' && names ? Array.from(names, asNumber) : null, sizes = bubbles ? Array.from(linkOf(s, 3) || kept[3][i] || [], asNumber) : null;
    const color = (stroke ? line || own.dot : own.fill) || auto(n);
    series.push({ ...(g.second && kind !== 'pie' ? { second: true } : {}), ...(looks.some((d) => kid(d, 0x105d) && u16(kid(d, 0x105d).o) & 1) ? { curved: true } : {}), name: words(s) || (title ? title.map(asText).join(' ').trim() : ''), values: numbers, color, colors: kind === 'pie' ? numbers.map((_, k) => colors[k] || hue(24 + (k % 8)) || '#4472c4') : colors.some(Boolean) && !stroke ? colors : undefined, kind, ...(at && at.some(Number.isFinite) ? { at } : {}), ...(sizes?.length ? { sizes } : {}), ...(stroke ? { marks: own.mark ?? usual.mark ?? true } : {}), ...(kind === 'dots' && !bubbles ? { linked: line !== null } : {}) });
  });
  if (!series.some((s) => s.values.some(Number.isFinite))) return null;
  const said = (box, n) => kids(box, 0x1025).find((t) => u16(kid(t, 0x1027)?.o ?? -9) === n && kid(t, 0x1027));
  const axisOf = (box, type) => kids(box, 0x101d).find((a) => u16(a.o) === type), off = (a) => !a || (kid(a, 0x101e) ? b[kid(a, 0x101e).o + 2] === 0 : false);
  /** The scale of an axis: only what the person set by hand. */
  const scale = (box, a, title) => { const r = kid(a, 0x101f), auto = r ? u16(r.o + 40) : 7, code = codes.get(u16(kid(a, 0x104e)?.o ?? -9)); return { min: auto & 1 ? undefined : real(r.o), max: auto & 2 ? undefined : real(r.o + 8), step: auto & 4 ? undefined : real(r.o + 16) || undefined, off: off(a), grid: kids(a, 0x1021).some((k) => u16(k.o) === 1), title: words(said(box, title)), ...(code && code !== 'General' ? { format: code } : {}) }; };
  const box = main.parent, beside = groups.find((g) => g.second)?.parent, kind = KINDS[first.id], n = Math.max(...series.map((s) => s.values.length)), top = said(chart, 1), legend = all(chart, 0x1015)[0], tags = all(chart, 0x100c).map((k) => u16(k.o));
  const under = kind === 'pie' || kind === 'radar' ? null : axisOf(box, 0), flat = kind === 'dots' && under ? scale(box, under, 3) : null;
  return {
    ...(kind === 'pie' ? {} : { axis: scale(box, axisOf(box, 1), 2) }), ...(beside ? { axis2: { ...(format2 ? { format: format2 } : {}), ...scale(beside, axisOf(beside, 1), 2) } } : {}), ...(under ? { under: { off: off(under), title: words(said(box, 3)), ...(flat ? { min: flat.min, max: flat.max } : {}) } } : {}),
    size: 10, kind, title: words(top) || (top && series.length === 1 ? series[0].name : ''), labels: Array.from({ length: n }, (_, k) => labels[k] || String(k + 1)), series,
    gap: first.id === 0x1017 ? u16(first.o + 2) / 100 : 1.5, across: first.id === 0x1017 && !!(u16(first.o + 4) & 1), stacked: flags & 2 ? 'all' : flags & 1 ? 'sum' : undefined, hole: first.id === 0x1019 ? u16(first.o + 2) / 100 : 0,
    legend: legend ? { 0: 'b', 1: 'tr', 2: 't', 4: 'l' }[b[legend.o + 16]] || 'r' : '', says: tags.some((f) => f & 7), parts: tags.some((f) => f & 6), format,
  };
}
