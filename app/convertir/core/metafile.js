// The drawings that Windows keeps as a list of strokes (EMF and WMF): old charts, clip art, equations and logos.
// The browser can't show them, so they become an SVG. Follows [MS-EMF] and [MS-WMF].
import { imageInfo } from './image-info.js';
import { inflate, gunzip, png } from './zip.js';

/** Any picture of a document: as it is when the browser knows it, or drawn again. Null when it can't be read. */
export function pictureOf(bytes, room) {
  if (!bytes?.length) return null;
  const info = imageInfo(bytes);
  if (info) return { bytes, ...info };
  try {
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzip(bytes); // .emz and .wmz
    const drawn = readMetafile(bytes, room);
    return drawn && { bytes: new TextEncoder().encode(drawn.svg), type: 'image/svg+xml', width: drawn.width, height: drawn.height };
  } catch { return null; }
}
/** A drawing inside an old Office file: what goes before it says how big it is, and it is usually squeezed. */
export function officeDrawing(bytes) {
  if (bytes.length < 40) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), data = bytes.subarray(34, 34 + v.getUint32(28, true));
  try { return pictureOf(bytes[32] === 0 ? inflate(data, v.getUint32(0, true)) : data, [0, 4, 8, 12].map((k) => v.getInt32(4 + k, true)).concat(v.getInt32(20, true) / 12700, v.getInt32(24, true) / 12700)); } catch { return null; }
}

const hex = (c) => `#${[c & 255, (c >> 8) & 255, (c >> 16) & 255].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
const clean = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const r2 = (x) => Math.round(x * 100) / 100;
const mul = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + b * i, a * h + b * j, c * g + d * i, c * h + d * j, e * g + f * i + k, e * h + f * j + l];
const latin = new TextDecoder('windows-1252'), wide = new TextDecoder('utf-16le');
const STOCK = { 0: { fill: '#ffffff' }, 1: { fill: '#c0c0c0' }, 2: { fill: '#808080' }, 3: { fill: '#404040' }, 4: { fill: '#000000' }, 5: { fill: null }, 6: { pen: { color: '#ffffff', w: 0 } }, 7: { pen: { color: '#000000', w: 0 } }, 8: { pen: null } };
const DASH = { 1: [6, 2], 2: [2, 2], 3: [6, 2, 2, 2], 4: [6, 2, 2, 2, 2, 2] };

export function readMetafile(b, room) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 88 && v.getUint32(0, true) === 1 && v.getUint32(40, true) === 0x464d4520) return emf(b, v);
  if (b.length > 40 && v.getUint32(0, true) === 0x9ac6cdd7) return wmf(b.subarray(22), [6, 8, 10, 12].map((k) => v.getInt16(k, true)), v.getUint16(14, true) || 1440);
  if (b.length > 24 && [1, 2].includes(v.getUint16(0, true)) && v.getUint16(2, true) === 9) return wmf(b, null, 0, room);
  return null;
}

/** What both formats share: how the pen is, and the strokes already made. */
function board() {
  const out = [], defs = [];
  let st = { org: [0, 0], ext: [1, 1], vorg: [0, 0], vext: [1, 1], mode: 1, world: [1, 0, 0, 1, 0, 0], pen: { color: '#000000', w: 0 }, fill: '#ffffff', font: { size: 12, name: 'Arial' }, ink: '#000000', paper: '#ffffff', seeThrough: false, rule: 'evenodd', align: 0, at: [0, 0], clip: '' };
  const saved = [], me = {
    out, defs, objects: new Map(), path: null, seen: null, hair: 1,
    get st() { return st; },
    save() { if (saved.length < 500) saved.push({ ...st }); },
    back(n) { const i = n < 0 ? saved.length + n : n - 1; if (i >= 0 && saved[i]) { st = saved[i]; saved.length = i; } },
    /** From the units of the drawing to those of the picture. */
    matrix() { const flat = st.mode === 1, kx = flat ? 1 : st.vext[0] / (st.ext[0] || 1), ky = flat ? 1 : st.vext[1] / (st.ext[1] || 1); return mul(st.world, [kx, 0, 0, ky, st.vorg[0] - st.org[0] * kx, st.vorg[1] - st.org[1] * ky]); },
    to(x, y) { const m = me.matrix(), p = [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]]; if (Number.isFinite(p[0] + p[1])) { const s = me.seen ||= [p[0], p[1], p[0], p[1]]; s[0] = Math.min(s[0], p[0]); s[1] = Math.min(s[1], p[1]); s[2] = Math.max(s[2], p[0]); s[3] = Math.max(s[3], p[1]); } return `${r2(p[0])} ${r2(p[1])}`; },
    scale() { const m = me.matrix(); return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; },
    paint(d, fill, line) {
      if (!d || out.length > 60000) return;
      const p = line && st.pen, w = p && Math.max(me.hair, p.w * (p.fixed ? 1 : me.scale()));
      const f = fill && st.fill;
      if (!p && !f) return;
      out.push(`<path d="${d}" fill="${f || 'none'}"${f && st.rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}${p ? ` stroke="${p.color}" stroke-width="${r2(w)}"${p.dash ? ` stroke-dasharray="${p.dash.map((k) => r2(k * w)).join(' ')}"` : ''} stroke-linejoin="${p.join || 'round'}" stroke-linecap="${p.cap || 'round'}"` : ` stroke="${f}" stroke-width="${r2(me.hair * 0.6)}"`}${st.clip}/>`);
    },
    /** A figure: drawn now, or added to the path that is being made. */
    figure(d, fill, line) { if (me.path) me.path.push(d); else me.paint(d, fill, line); },
    lines(pts, close) { return pts.length ? `M${pts.map((p) => me.to(...p)).join('L')}${close ? 'Z' : ''}` : ''; },
    curves(pts, from) { let d = from ? '' : `M${me.to(...pts[0])}`; for (let i = from ? 0 : 1; i + 2 < pts.length; i += 3) d += `C${me.to(...pts[i])} ${me.to(...pts[i + 1])} ${me.to(...pts[i + 2])}`; return d; },
    oval(l, t, r, bt) { const x = (l + r) / 2, y = (t + bt) / 2, a = (r - l) / 2, c = (bt - t) / 2, k = 0.5523; return `${me.curves([[r, y], [r, y + c * k], [x + a * k, bt], [x, bt], [x - a * k, bt], [l, y + c * k], [l, y], [l, y - c * k], [x - a * k, t], [x, t], [x + a * k, t], [r, y - c * k], [r, y]])}Z`; },
    round(l, t, r, bt, w, h) { const a = Math.min(Math.abs(w), Math.abs(r - l)) / 2, c = Math.min(Math.abs(h), Math.abs(bt - t)) / 2, k = 0.4477; const q = (...p) => `C${p.map((x) => me.to(...x)).join(' ')}`; return `M${me.to(l + a, t)}L${me.to(r - a, t)}${q([r - a * k, t], [r, t + c * k], [r, t + c])}L${me.to(r, bt - c)}${q([r, bt - c * k], [r - a * k, bt], [r - a, bt])}L${me.to(l + a, bt)}${q([l + a * k, bt], [l, bt - c * k], [l, bt - c])}L${me.to(l, t + c)}${q([l, t + c * k], [l + a * k, t], [l + a, t])}Z`; },
    /** Part of an oval, from one ray to another, against the clock. */
    arc(l, t, r, bt, x1, y1, x2, y2, kind, clockwise) {
      const x = (l + r) / 2, y = (t + bt) / 2, a = Math.abs(r - l) / 2, c = Math.abs(bt - t) / 2, way = (px, py) => Math.atan2((py - y) / (c || 1), (px - x) / (a || 1));
      let from = way(x1, y1), to = way(x2, y2);
      if (clockwise) { while (to <= from) to += 2 * Math.PI; } else while (to >= from) to -= 2 * Math.PI;
      const n = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2))), step = (to - from) / n, k = (4 / 3) * Math.tan(step / 4), pts = [[x + a * Math.cos(from), y + c * Math.sin(from)]];
      for (let i = 0; i < n; i++) { const p = from + i * step, q = p + step; pts.push([x + a * (Math.cos(p) - k * Math.sin(p)), y + c * (Math.sin(p) + k * Math.cos(p))], [x + a * (Math.cos(q) + k * Math.sin(q)), y + c * (Math.sin(q) - k * Math.cos(q))], [x + a * Math.cos(q), y + c * Math.sin(q)]); }
      return { d: me.curves(pts) + (kind === 'pie' ? `L${me.to(x, y)}Z` : kind === 'chord' ? 'Z' : ''), pts };
    },
    clipTo(d, fresh) { if (!d || defs.length > 5000) return; const id = `c${defs.length + 1}`; defs.push(`<clipPath id="${id}"${fresh ? '' : st.clip}><path d="${d}" clip-rule="evenodd"/></clipPath>`); st.clip = ` clip-path="url(#${id})"`; },
    /** Words at a point: `gaps` is how far each letter is from the next one. */
    text(s, x, y, gaps, box, opaque) {
      const f = st.font, m = me.matrix(), k = Math.hypot(m[2], m[3]) || 1, size = Math.abs(f.size) * k, h = st.align & 6, wideAll = gaps?.reduce((a, c) => a + c, 0);
      if (opaque && box) { const was = st.pen; const fill = st.fill; st.pen = null; st.fill = st.paper; me.paint(me.lines([[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], true), true); st.pen = was; st.fill = fill; }
      s = s.replace(/\0+$/, '');
      if (!s.trim() || size < 0.5) return;
      if (st.align & 1) [x, y] = st.at;
      const [px, py] = me.to(x, y).split(' ').map(Number), lift = (st.align & 24) === 24 ? 0 : st.align & 8 ? -0.21 : 0.905 * (f.size > 0 ? 0.87 : 1), real = f.size > 0 ? size * 0.87 : size;
      const deg = -(f.turn || 0) + (Math.atan2(m[1], m[0]) * 180) / Math.PI * (m[0] < 0 && m[3] > 0 ? 0 : 1), long = wideAll * Math.hypot(m[0], m[1]), a = (deg * Math.PI) / 180, dy = lift * size;
      const start = h === 6 ? 0.5 : h === 2 ? 1 : 0, sx = px - Math.sin(a) * dy - (long ? Math.cos(a) * long * start : 0), sy = py + Math.cos(a) * dy - (long ? Math.sin(a) * long * start : 0);
      for (const q of [0, long || size * s.length * 0.5]) { const e = me.seen, ex = sx + Math.cos(a) * q, ey = sy + Math.sin(a) * q; if (e && Number.isFinite(ex + ey)) { e[0] = Math.min(e[0], ex); e[2] = Math.max(e[2], ex); e[1] = Math.min(e[1], ey - size * 0.8); e[3] = Math.max(e[3], ey + size * 0.2); } }
      const face = /times|roman|serif(?!.*sans)|georgia|garamond|cambria/i.test(f.name) && !/sans/i.test(f.name) ? 'serif' : /courier|mono|consolas/i.test(f.name) ? 'monospace' : 'sans-serif';
      if (/symbol|wingdings/i.test(f.name)) s = [...s].map((c) => SIGNS[String.fromCharCode(c.charCodeAt(0) & 0xff)] && /symbol/i.test(f.name) ? SIGNS[String.fromCharCode(c.charCodeAt(0) & 0xff)] : c).join('');
      out.push(`<text x="${r2(sx)}" y="${r2(sy)}" font-size="${r2(real)}" font-family="${clean(f.name || 'Arial').replace(/'/g, '')}, ${face}" fill="${st.ink}"${f.b ? ' font-weight="bold"' : ''}${f.i ? ' font-style="italic"' : ''}${f.u ? ' text-decoration="underline"' : ''}${long > 1 && [...s].length > 1 ? ` textLength="${r2(long)}" lengthAdjust="spacingAndGlyphs"` : !long && start ? ` text-anchor="${start === 1 ? 'end' : 'middle'}"` : ''}${Math.abs(deg) > 0.05 ? ` transform="rotate(${r2(deg)} ${r2(sx)} ${r2(sy)})"` : ''} xml:space="preserve"${st.clip}>${clean(s)}</text>`);
    },
    /** `how` is the way in which its dots join what is under them: icons come as a hole and what fills it. */
    picture(dib, x, y, w, h, how) {
      const hole = me.hole;
      me.hole = null;
      if (!dib) return;
      if (how === 0x8800c6) { me.hole = { dib, x, y, w, h, before: out.length }; }
      const filled = hole && (how === 0xee0086 || how === 0x660046) && [x - hole.x, y - hole.y, w - hole.w, h - hole.h].every((k) => Math.abs(k) < 2);
      const m = me.matrix(), a = me.to(x, y).split(' ').map(Number), z = me.to(x + w, y + h).split(' ').map(Number), turned = Math.abs(m[1]) > 1e-6 || Math.abs(m[2]) > 1e-6;
      const fx = z[0] < a[0], fy = z[1] < a[1], l = Math.min(a[0], z[0]), t = Math.min(a[1], z[1]), W = Math.abs(z[0] - a[0]), H = Math.abs(z[1] - a[1]);
      if (W < 0.01 || H < 0.01) return;
      const code = (d) => `data:${d.type};base64,${base64(d.bytes)}`, src = code(dib);
      let style = 'preserveAspectRatio="none"';
      if (filled) {
        out.length = hole.before;
        if (!defs.some((d) => d.startsWith('<filter'))) defs.push('<filter id="n"><feComponentTransfer><feFuncR type="table" tableValues="1 0"/><feFuncG type="table" tableValues="1 0"/><feFuncB type="table" tableValues="1 0"/></feComponentTransfer></filter>');
        defs.push(`<mask id="m${defs.length}" maskContentUnits="objectBoundingBox"><image href="${code(hole.dib)}" width="1" height="1" preserveAspectRatio="none" filter="url(#n)"/></mask>`);
        style += ` mask="url(#m${defs.length - 1})"`;
      }
      out.push(turned ? `<g${st.clip}><image href="${src}" x="${x}" y="${y}" width="${Math.abs(w)}" height="${Math.abs(h)}" ${style} transform="matrix(${m.map((k) => +k.toFixed(6)).join(' ')})"/></g>` : `<g${st.clip}><image href="${src}" x="${r2(l)}" y="${r2(t)}" width="${r2(W)}" height="${r2(H)}" ${style}${fx || fy ? ` transform="translate(${r2(fx ? 2 * l + W : 0)} ${r2(fy ? 2 * t + H : 0)}) scale(${fx ? -1 : 1} ${fy ? -1 : 1})"` : ''}/></g>`);
    },
    select(o) { if (!o) return; if ('pen' in o) st.pen = o.pen; if ('fill' in o) st.fill = o.fill; if (o.font) st.font = o.font; },
    done([l, t, r, bt], width, height) {
      const w = r - l, h = bt - t;
      if (!(w > 0 && h > 0) || !out.length) return null;
      // As many dots as a page printed well: the browser draws the SVG at the size that it says.
      const long = Math.max(width, height), k = Math.min(1800 / long, Math.max(3, 600 / long)), W = Math.max(1, Math.round(width * k)), H = Math.max(1, Math.round(height * k));
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(l)} ${r2(t)} ${r2(w)} ${r2(h)}" width="${W}" height="${H}" preserveAspectRatio="none">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${out.join('')}</svg>`, width: W, height: H };
    },
  };
  return me;
}
// The Greek and the signs of the Symbol font that are most seen in equations and lists.
const SIGNS = Object.fromEntries([...'aαbβgγdδeεzζhηqθiιkκlλmμnνxξpπrρsσtτuυfφcχyψwωDΔFΦGΓLΛPΠQΘSΣWΩXΞYΨ'].reduce((a, c, i, all) => (i % 2 ? a : [...a, [c, all[i + 1]]]), []).concat([['\xb7', '•'], ['\xa3', '≤'], ['\xb3', '≥'], ['\xb9', '≠'], ['\xb1', '±'], ['\xb4', '×'], ['\xa5', '∞'], ['\xd6', '√'], ['\xe5', '∑'], ['\xf2', '∫'], ['\xae', '→'], ['\xb6', '∂'], ['\xb0', '°'], ['\xbb', '≈']]));
function base64(b) { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }

/** A Windows picture from its two parts: how it is, and its dots. */
function dibOf(b, head, headLong, dots, dotsLong) {
  if (!headLong || !dotsLong || head + headLong > b.length || dots + dotsLong > b.length) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const packed = v.getUint32(head, true) >= 40 ? v.getUint32(head + 16, true) : 0;
  if (packed === 4 || packed === 5) { const bytes = b.slice(dots, dots + dotsLong), info = imageInfo(bytes); return info && { bytes, ...info }; }
  const out = new Uint8Array(14 + headLong + dotsLong), o = new DataView(out.buffer);
  out.set([0x42, 0x4d]); o.setUint32(2, out.length, true); o.setUint32(10, 14 + headLong, true); out.set(b.subarray(head, head + headLong), 14); out.set(b.subarray(dots, dots + dotsLong), 14 + headLong);
  return { bytes: out, type: 'image/bmp' };
}
/** Browsers forget how much shows through in these, so they go as PNG. */
function seeThrough(d) {
  if (d?.type !== 'image/bmp') return d;
  const v = new DataView(d.bytes.buffer), from = v.getUint32(10, true), w = v.getInt32(18, true), tall = v.getInt32(22, true), h = Math.abs(tall);
  if (v.getUint16(28, true) !== 32 || w < 1 || w * h > 4e7 || from + w * h * 4 > d.bytes.length) return d;
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0, s = from + (tall > 0 ? h - 1 - y : y) * w * 4, t = y * (w * 4 + 1) + 1; x < w; x++, s += 4, t += 4) { const a = d.bytes[s + 3], k = a ? 255 / a : 0; raw[t] = d.bytes[s + 2] * k; raw[t + 1] = d.bytes[s + 1] * k; raw[t + 2] = d.bytes[s] * k; raw[t + 3] = a; }
  return { bytes: png(raw, w, h), type: 'image/png' };
}
/** The same when both are together, as in the older format. */
function packedDib(b, at, end) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), head = v.getUint32(at, true);
  if (head < 12 || head > 200 || at + head > end) return null;
  const core = head === 12, bits = v.getUint16(at + (core ? 10 : 14), true), many = core ? 0 : v.getUint32(at + 32, true), long = head + (bits <= 8 ? (many || 1 << bits) * (core ? 3 : 4) : 0) + (!core && head === 40 && v.getUint32(at + 16, true) === 3 ? 12 : 0);
  return dibOf(b, at, long, at + long, end - at - long);
}
const fontOf = (size, turn, weight, i, u, name) => ({ font: { size: size || 12, turn: turn / 10, b: weight > 500, i: !!i, u: !!u, name: name.split('\0')[0] } });
const penOf = (style, w, color, fixed) => ({ pen: (style & 15) === 5 ? null : { color: hex(color), w: Math.abs(w), dash: DASH[style & 15], fixed, cap: { 0x100: 'square', 0x200: 'butt' }[style & 0xf00], join: { 0x1000: 'bevel', 0x2000: 'miter' }[style & 0xf000] } });

function emf(b, v) {
  const g = board(), i32 = (o) => v.getInt32(o, true), u32 = (o) => v.getUint32(o, true), i16 = (o) => v.getInt16(o, true), f32 = (o) => v.getFloat32(o, true);
  const frame = [24, 28, 32, 36].map(i32), dev = [i32(72) || 1, i32(76) || 1], mm = [i32(80) || 1, i32(84) || 1];
  const rect = (o) => [i32(o), i32(o + 4), i32(o + 8), i32(o + 12)], pts = (o, n, short) => Array.from({ length: Math.min(n, 200000) }, (_, i) => (short ? [i16(o + i * 4), i16(o + i * 4 + 2)] : [i32(o + i * 8), i32(o + i * 8 + 4)]));
  const world = (o) => [0, 4, 8, 12, 16, 20].map((k) => f32(o + k));
  const from = () => (g.path && g.path.at?.(-1) && !g.path.moved ? '' : `M${g.to(...g.st.at)}`);
  for (let at = 0, n = 0; at + 8 <= b.length && n < 300000; n++) {
    const type = u32(at), size = u32(at + 4), o = at + 8, st = g.st;
    if (size < 8 || at + size > b.length || type === 14) break;
    const short = type >= 85 && type <= 91, kind = short ? type - 83 : type;
    switch (kind) {
      case 2: case 3: case 4: case 5: case 6: {
        const p = pts(o + 20, u32(o + 16), short);
        if (!p.length) break;
        if (kind === 2) g.figure(g.curves(p), false, true);
        else if (kind === 3) g.figure(g.lines(p, true), true, true);
        else if (kind === 4) g.figure(g.lines(p), false, true);
        else { g.figure(from() + (kind === 5 ? g.curves(p, true) : `L${p.map((q) => g.to(...q)).join('L')}`), false, true); st.at = p.at(-1); if (g.path) g.path.moved = false; }
        break;
      }
      case 7: case 8: {
        const many = Math.min(u32(o + 16), 50000), counts = Array.from({ length: many }, (_, i) => u32(o + 24 + i * 4));
        let p = o + 24 + many * 4, d = '';
        for (const c of counts) { d += g.lines(pts(p, c, short), kind === 8); p += c * (short ? 4 : 8); }
        g.figure(d, kind === 8, true);
        break;
      }
      case 9: st.ext = [i32(o), i32(o + 4)]; break;
      case 10: st.org = [i32(o), i32(o + 4)]; break;
      case 11: st.vext = [i32(o), i32(o + 4)]; break;
      case 12: st.vorg = [i32(o), i32(o + 4)]; break;
      case 17: { st.mode = u32(o); const [px, py] = [dev[0] / mm[0], dev[1] / mm[1]], unit = { 2: 0.1, 3: 0.01, 4: 0.254, 5: 0.0254, 6: 25.4 / 1440 }[st.mode]; if (unit) { st.ext = [1, 1]; st.vext = [px * unit, -py * unit]; } break; }
      case 18: st.seeThrough = u32(o) === 1; break;
      case 19: st.rule = u32(o) === 2 ? 'nonzero' : 'evenodd'; break;
      case 22: st.align = u32(o); break;
      case 24: st.ink = hex(u32(o)); break;
      case 25: st.paper = hex(u32(o)); break;
      case 27: st.at = [i32(o), i32(o + 4)]; if (g.path) g.path.moved = true; break;
      case 30: { const [l, t, r, d] = rect(o); g.clipTo(g.lines([[l, t], [r, t], [r, d], [l, d]], true)); break; }
      case 31: st.vext = [(st.vext[0] * i32(o)) / (i32(o + 4) || 1), (st.vext[1] * i32(o + 8)) / (i32(o + 12) || 1)]; break;
      case 32: st.ext = [(st.ext[0] * i32(o)) / (i32(o + 4) || 1), (st.ext[1] * i32(o + 8)) / (i32(o + 12) || 1)]; break;
      case 33: g.save(); break;
      case 34: g.back(i32(o)); break;
      case 35: st.world = world(o); break;
      case 36: { const how = u32(o + 24), m = world(o); st.world = how === 1 ? [1, 0, 0, 1, 0, 0] : how === 2 ? mul(m, st.world) : how === 3 ? mul(st.world, m) : m; break; }
      case 37: { const id = u32(o); g.select(id & 0x80000000 ? STOCK[id & 0x7fffffff] : g.objects.get(id)); break; }
      case 38: g.objects.set(u32(o), penOf(u32(o + 4), i32(o + 8), u32(o + 16))); break;
      case 39: { const style = u32(o + 4); g.objects.set(u32(o), { fill: style === 1 ? null : hex(u32(o + 8)) }); break; }
      case 94: case 93: g.objects.set(u32(o), { fill: '#c0c0c0' }); break;
      case 40: g.objects.delete(u32(o)); break;
      case 42: g.figure(g.oval(...rect(o)), true, true); break;
      case 43: { const [l, t, r, d] = rect(o); g.figure(g.lines([[l, t], [r, t], [r, d], [l, d]], true), true, true); break; }
      case 44: g.figure(g.round(...rect(o), i32(o + 16), i32(o + 20)), true, true); break;
      case 45: case 46: case 47: case 55: { const a = g.arc(...rect(o), ...rect(o + 16), { 46: 'chord', 47: 'pie' }[kind], st.clock); g.figure(a.d, kind === 46 || kind === 47, true); if (kind === 55) st.at = a.pts.at(-1); break; }
      case 57: st.clock = u32(o) === 2; break;
      case 54: { const p = [i32(o), i32(o + 4)]; g.figure(`${from()}L${g.to(...p)}`, false, true); st.at = p; if (g.path) g.path.moved = false; break; }
      case 59: g.path = Object.assign([], { moved: true }); break;
      case 60: g.made = g.path?.join('') || ''; g.path = null; break;
      case 61: if (g.path) { g.path.push('Z'); g.path.moved = true; } break;
      case 62: g.paint(g.made, true, false); g.made = ''; break;
      case 63: g.paint(g.made, true, true); g.made = ''; break;
      case 64: g.paint(g.made, false, true); g.made = ''; break;
      case 67: g.clipTo(g.made, u32(o) === 5); g.made = ''; break;
      case 68: g.path = null; g.made = ''; break;
      case 75: {
        const long = u32(o), how = u32(o + 4);
        if (!long) { if (how === 5) st.clip = ''; break; }
        // These rectangles are already in the units of the picture.
        const many = Math.min(u32(o + 16), 3000), d = Array.from({ length: many }, (_, i) => { const [l, t, r, e] = rect(o + 40 + i * 16); return `M${l} ${t}H${r}V${e}H${l}Z`; }).join('');
        if (how === 1 || how === 5) g.clipTo(d || 'M0 0Z', how === 5);
        break;
      }
      case 76: case 77: case 114: {
        const [x, y, w, h] = rect(o + 16), long = u32(o + 80);
        if (long) { const d = dibOf(b, at + u32(o + 76), long, at + u32(o + 84), u32(o + 88)); g.picture(kind === 114 ? seeThrough(d) : d, x, y, w, h, kind === 114 ? 0 : u32(o + 32)); }
        else if (kind !== 114 && u32(o + 32) === 0xf00021) { const was = st.pen; st.pen = null; g.paint(g.lines([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true), true); st.pen = was; }
        break;
      }
      case 80: case 81: if (kind === 81) g.picture(dibOf(b, at + u32(o + 40), u32(o + 44), at + u32(o + 48), u32(o + 52)), i32(o + 16), i32(o + 20), i32(o + 64), i32(o + 68), u32(o + 60)); break;
      case 82: g.objects.set(u32(o), fontOf(i32(o + 4), i32(o + 12), i32(o + 20), b[o + 24], b[o + 25], wide.decode(b.subarray(o + 32, o + 96)))); break;
      case 95: { const style = u32(o + 20), solid = u32(o + 28) !== 1; g.objects.set(u32(o), solid ? penOf(style, u32(o + 24), u32(o + 32), !(style & 0x10000)) : { pen: null }); break; }
      case 83: case 84: {
        const x = i32(o + 28), y = i32(o + 32), many = Math.min(u32(o + 36), 20000), where = at + u32(o + 40), how = u32(o + 44), dx = u32(o + 64);
        if (how & 0x10) break; // the shapes of letters, not letters
        const s = kind === 84 ? wide.decode(b.subarray(where, where + many * 2)) : latin.decode(b.subarray(where, where + many));
        g.text(s, x, y, dx && at + dx + many * 4 <= b.length ? Array.from({ length: many }, (_, i) => u32(at + dx + i * (how & 0x2000 ? 8 : 4))) : undefined, rect(o + 48), how & 2);
        break;
      }
      default:
    }
    at += size;
  }
  // The frame comes in hundredths of a millimeter; the drawing, in the dots of the screen where it was made.
  const box = frame.map((x, i) => (x * dev[i % 2]) / (mm[i % 2] * 100)), w = ((frame[2] - frame[0]) / 2540) * 72, h = ((frame[3] - frame[1]) / 2540) * 72, bounds = rect(8);
  return w > 0 && h > 0 && box[2] - box[0] > 0.5 && box[3] - box[1] > 0.5 ? g.done(box, w, h) : g.done(bounds, (bounds[2] - bounds[0]) * 0.75, (bounds[3] - bounds[1]) * 0.75);
}

function wmf(b, placed, inch, room) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), g = board(), i16 = (o) => (o + 2 <= b.length ? v.getInt16(o, true) : 0), u16 = (o) => (o + 2 <= b.length ? v.getUint16(o, true) : 0), u32 = (o) => (o + 4 <= b.length ? v.getUint32(o, true) : 0);
  const pts = (o, n) => Array.from({ length: Math.min(n, 30000) }, (_, i) => [i16(o + i * 4), i16(o + i * 4 + 2)]), box = (o) => [i16(o + 6), i16(o + 4), i16(o + 2), i16(o)];
  const add = (x) => { let i = 0; while (g.objects.has(i)) i++; g.objects.set(i, x); };
  let first = null, org = null;
  g.st.mode = 8;
  // Everything is drawn in its own units; the window says which part is seen.
  const units = () => { g.st.vorg = [...g.st.org]; g.st.vext = [...g.st.ext]; };
  if (placed) g.hair = Math.max(Math.abs(placed[2] - placed[0]), Math.abs(placed[3] - placed[1])) / 700;
  units();
  for (let at = 18, n = 0; at + 6 <= b.length && n < 300000; n++) {
    const size = u32(at) * 2, f = u16(at + 4), o = at + 6, end = Math.min(b.length, at + size), st = g.st;
    if (size < 6 || !f) break;
    switch (f) {
      case 0x020b: st.org = [i16(o + 2), i16(o)]; org ||= [...st.org]; if (!first) units(); break;
      case 0x020c: { const e = [i16(o + 2) || 1, i16(o) || 1]; st.ext = e; if (!first) { first = { ext: e }; g.hair = Math.max(Math.abs(e[0]), Math.abs(e[1])) / 700; units(); first.org = [...st.org]; } break; }
      case 0x0201: st.paper = hex(u32(o)); break;
      case 0x0102: st.seeThrough = u16(o) === 1; break;
      case 0x0106: st.rule = u16(o) === 2 ? 'nonzero' : 'evenodd'; break;
      case 0x012e: st.align = u16(o); break;
      case 0x0209: st.ink = hex(u32(o)); break;
      case 0x001e: g.save(); break;
      case 0x0127: g.back(i16(o)); break;
      case 0x012d: g.select(g.objects.get(u16(o))); break;
      case 0x01f0: g.objects.delete(u16(o)); break;
      case 0x02fa: add(penOf(u16(o), i16(o + 2), u32(o + 6))); break;
      case 0x02fb: add(fontOf(i16(o), i16(o + 4), i16(o + 8), b[o + 10], b[o + 11], latin.decode(b.subarray(o + 18, Math.min(end, o + 50))))); break;
      case 0x02fc: add({ fill: u16(o) === 1 ? null : hex(u32(o + 2)) }); break;
      case 0x0142: case 0x01f9: add({ fill: '#c0c0c0' }); break;
      case 0x00f7: case 0x06ff: add({}); break;
      case 0x0214: st.at = [i16(o + 2), i16(o)]; break;
      case 0x0213: { const p = [i16(o + 2), i16(o)]; g.paint(g.lines([st.at, p]), false, true); st.at = p; break; }
      case 0x0324: g.paint(g.lines(pts(o + 2, u16(o)), true), true, true); break;
      case 0x0325: g.paint(g.lines(pts(o + 2, u16(o))), false, true); break;
      case 0x0538: { const many = u16(o), counts = Array.from({ length: many }, (_, i) => u16(o + 2 + i * 2)); let p = o + 2 + many * 2, d = ''; for (const c of counts) { if (p > end) break; d += g.lines(pts(p, c), true); p += c * 4; } g.paint(d, true, true); break; }
      case 0x041b: { const [l, t, r, d] = box(o); g.paint(g.lines([[l, t], [r, t], [r, d], [l, d]], true), true, true); break; }
      case 0x061c: g.paint(g.round(...box(o + 4), i16(o + 2), i16(o)), true, true); break;
      case 0x0418: g.paint(g.oval(...box(o)), true, true); break;
      case 0x0817: case 0x081a: case 0x0830: g.paint(g.arc(...box(o + 8), i16(o + 6), i16(o + 4), i16(o + 2), i16(o), { 0x081a: 'pie', 0x0830: 'chord' }[f]).d, f !== 0x0817, true); break;
      case 0x0416: { const [l, t, r, d] = box(o); g.clipTo(g.lines([[l, t], [r, t], [r, d], [l, d]], true)); break; }
      case 0x012c: st.clip = ''; break;
      case 0x0521: { const n = u16(o), long = n + (n & 1); g.text(latin.decode(b.subarray(o + 2, o + 2 + n)), i16(o + 4 + long), i16(o + 2 + long)); break; }
      case 0x0a32: {
        const n = u16(o + 4), how = u16(o + 6), s = o + 8 + (how & 6 ? 8 : 0), dx = s + n + (n & 1);
        g.text(latin.decode(b.subarray(s, Math.min(end, s + n))), i16(o + 2), i16(o), dx + n * 2 <= end ? Array.from({ length: n }, (_, i) => i16(dx + i * 2)) : undefined, how & 6 ? pts(o + 8, 2).flat() : null, how & 2);
        break;
      }
      case 0x0f43: g.picture(packedDib(b, o + 22, end), i16(o + 20), i16(o + 18), i16(o + 16), i16(o + 14), u32(o)); break;
      case 0x0b41: if (size > 40) g.picture(packedDib(b, o + 20, end), i16(o + 18), i16(o + 16), i16(o + 14), i16(o + 12), u32(o)); break;
      case 0x0940: if (size > 40) g.picture(packedDib(b, o + 16, end), i16(o + 14), i16(o + 12), i16(o + 10), i16(o + 8), u32(o)); break;
      case 0x061d: if (u32(o) === 0xf00021) { const [x, y, w, h] = [i16(o + 10), i16(o + 8), i16(o + 6), i16(o + 4)], was = st.pen; st.pen = null; g.paint(g.lines([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true), true); st.pen = was; } break;
      default:
    }
    at += size;
  }
  const seen = placed || (first ? [first.org[0], first.org[1], first.org[0] + first.ext[0], first.org[1] + first.ext[1]] : g.seen);
  if (!seen) return null;
  const view = [Math.min(seen[0], seen[2]), Math.min(seen[1], seen[3]), Math.max(seen[0], seen[2]), Math.max(seen[1], seen[3])], [w, h] = room?.[4] > 0 && room[5] > 0 ? [room[4], room[5]] : [((view[2] - view[0]) * 72) / (inch || 1440), ((view[3] - view[1]) * 72) / (inch || 1440)];
  return g.done(view, Math.max(w, 1), Math.max(h, 1));
}
