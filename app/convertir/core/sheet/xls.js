// The old Excel (.xls), from 95 to 2003: a list of records. We read what each cell shows, its format and what is hidden.
import { readOle } from '../ole.js';
import { Fail } from '../fail.js';
import { kindOfFormat, cellOfNumber } from './xlsx.js';
import { trimSheet } from './model.js';
import { tidyLook, PALETTE } from './looks.js';
import { LINES, SIZES } from './dress.js';
import { faceOf } from '../doc/faces.js';
import { picturesOf, placesOf, chartOf } from './xls-art.js';
import { boxSeen } from './boxes.js';

// Lines, boxes and drawings; not the notes of a cell, nor the buttons and lists of a form.
const DRAWN = new Set([1, 2, 3, 4, 6, 9, 30]);
const ERRORS = { 0: '#NULL!', 7: '#DIV/0!', 15: '#VALUE!', 23: '#REF!', 29: '#NAME?', 36: '#NUM!', 42: '#N/A' };
export function readXls(bytes) {
  const files = readOle(bytes), get = files.Workbook || files.Book || files.WORKBOOK || files.BOOK;
  if (!get) throw new Fail('DAMAGED');
  const b = get(), v = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = (o) => (o + 2 <= b.length ? v.getUint16(o, true) : 0), u32 = (o) => (o + 4 <= b.length ? v.getUint32(o, true) : 0);
  const wide = u16(4) >= 0x600 || u16(0) !== 0x809 ? u16(4) === 0x600 : false;
  let latin = new TextDecoder('windows-1252');
  const utf = new TextDecoder('utf-16le'), narrow = (o, n) => { let s = ''; for (let i = 0; i < n && o + i < b.length; i++) s += String.fromCharCode(b[o + i]); return s; };
  /** A name or a label: its length first, in one or two bytes. */
  const label = (o, two) => { const n = two ? u16(o) : b[o]; o += two ? 2 : 1; if (!wide) return latin.decode(b.subarray(o, o + n)); return b[o] & 1 ? utf.decode(b.subarray(o + 1, o + 1 + n * 2)) : narrow(o + 1, n); };
  const fonts = [], codes = new Map(), xfs = [], tabs = [], palette = [...PALETTE], art = [], outside = [];
  let strings = [], old = false, i = 0;
  /** All of the texts of the file. They go on from one record to the next, even halfway through a word. */
  function texts(list) {
    const out = [], total = u32(list[0][0] + 4);
    let k = 0, [o, end] = list[0];
    o += 8;
    const next = () => { if (++k >= list.length) return false; [o, end] = list[k]; return true; };
    while (out.length < total) {
      if (o >= end && !next()) break;
      const n = u16(o), flags = b[o + 2];
      let two = flags & 1, left = n, s = '';
      o += 3;
      const runs = flags & 8 ? u16(o) : 0;
      if (flags & 8) o += 2;
      const extra = flags & 4 ? u32(o) : 0;
      if (flags & 4) o += 4;
      while (left > 0) {
        const m = Math.min(left, Math.floor((end - o) / (two ? 2 : 1)));
        if (m > 0) { s += two ? utf.decode(b.subarray(o, o + m * 2)) : narrow(o, m); o += m * (two ? 2 : 1); left -= m; }
        if (left > 0) { if (!next()) break; two = b[o++] & 1; }
      }
      let skip = runs * 4 + extra;
      while (skip > 0) { const m = Math.min(skip, end - o); o += m; skip -= m; if (skip > 0 && !next()) break; }
      out.push(s);
    }
    return out;
  }
  const real = (o) => (o + 8 <= b.length ? v.getFloat64(o, true) : 0);
  /** Numbers that take less room: 30 bits, whole or the start of a real one, maybe divided by 100. */
  const short = (o) => { const n = u32(o); let x; if (n & 2) x = v.getInt32(o, true) >> 2; else { const t = new DataView(new ArrayBuffer(8)); t.setUint32(4, n & 0xfffffffc, true); x = t.getFloat64(0, true); } return n & 1 ? x / 100 : x; };

  // First what is for the whole book.
  while (i + 4 <= b.length) {
    const id = u16(i), n = u16(i + 2), o = i + 4;
    i = o + n;
    if (id === 0x0a) break;
    if (id === 0x2f) throw new Fail('PROTECTED');
    else if (id === 0x42 && !wide) { try { latin = new TextDecoder(`windows-${u16(o)}`); } catch { /* stays as it was */ } }
    else if (id === 0x22) old = u16(o) === 1;
    else if (id === 0x31) { fonts.push({ b: u16(o + 6) >= 600, i: !!(u16(o + 2) & 2), color: u16(o + 4), size: u16(o) / 20, u: !!b[o + 10], s: !!(u16(o + 2) & 8), name: label(o + 14, false) }); if (fonts.length === 4) fonts.push({}); } // there is no font number 4
    else if (id === 0x41e || id === 0x1e) codes.set(u16(o), label(o + 2, wide));
    else if (id === 0xe0) xfs.push({ font: u16(o), fmt: u16(o + 2), ...(wide ? { side: [, 'left', 'center', 'right', , , 'center'][b[o + 6] & 7], fill: u32(o + 14) >>> 26 ? u16(o + 18) & 0x7f : 0, own: b[o + 6], turn: b[o + 7], in: b[o + 8], sides: u32(o + 10), ends: u32(o + 14) } : {}) });
    else if (id === 0x92) for (let k = 0; k < Math.min(56, u16(o)); k++) palette[8 + k] = [2, 3, 4, 5].slice(0, 3).map((q) => (b[o + q + k * 4] || 0).toString(16).padStart(2, '0')).join('');
    else if (id === 0x85) tabs.push({ at: u32(o), state: b[o + 4], kind: b[o + 5], name: label(o + 6, false) });
    else if (id === 0x17 && wide) for (let k = 0; k < u16(o) && k * 6 + 8 <= n; k++) outside.push(u16(o + 4 + k * 6)); // the sheets that other places name
    else if (id === 0xeb) { art.push(b.subarray(o, o + n)); while (u16(i) === 0x3c && i + 4 <= b.length) { art.push(b.subarray(i + 4, i + 4 + u16(i + 2))); i += 4 + u16(i + 2); } }
    else if (id === 0xfc) { const list = [[o, o + n]]; while (u16(i) === 0x3c && i + 4 <= b.length) { list.push([i + 4, i + 4 + u16(i + 2)]); i += 4 + u16(i + 2); } strings = texts(list); }
  }
  const hue = (n) => (n >= 8 && n < 64 ? `#${palette[n]}` : undefined), looksOf = xfs.map((x) => tidyLook({ fill: hue(x.fill), color: hue(fonts[x.font]?.color), i: fonts[x.font]?.i, align: x.side }));
  const KINDS = ['', 'thin', 'medium', 'dashed', 'dotted', 'thick', 'double', 'hair', 'mediumDashed', 'dashDot', 'mediumDashDot', 'dashDotDot', 'mediumDashDotDot', 'slantDashDot'];
  const letters = fonts.map((f) => { const { serif, code, k, lead } = faceOf(f.name || 'Arial'); return { face: f.name || 'Arial', size: f.size || 10, k, lead, ...(serif ? { serif } : {}), ...(code ? { code } : {}), ...(f.u ? { u: true } : {}), ...(f.s ? { s: true } : {}) }; }), plain = letters[0] || { face: 'Arial', size: 10, k: [1, 1], lead: 1.149 }, digit = Math.max(4, Math.floor(plain.size * 0.7416 * plain.k[0]));
  const styles = xfs.map((x) => {
    const lines = {}, add = (k, n, c) => { const how = LINES[KINDS[n & 15]]; if (how) lines[k] = { ...how, color: hue(c & 127) || '#000000' }; };
    if (x.sides !== undefined) { add('left', x.sides, x.sides >>> 16); add('right', x.sides >>> 4, x.sides >>> 23); add('top', x.sides >>> 8, x.ends); add('bottom', x.sides >>> 12, x.ends >>> 7); }
    const up = ['top', 'center', null, 'center', 'center'][(x.own >> 4) & 7], turn = x.turn === 255 ? 90 : x.turn > 90 ? 90 - x.turn : x.turn, side = (x.own & 7) === 6 ? 'across' : x.side, code = codes.get(x.fmt) || '', ink = code.split(';').map((p) => (/\[red\]/i.test(p) ? '#ff0000' : undefined));
    return { ...(letters[x.font] || plain), ...(Object.keys(lines).length ? { lines } : {}), ...(side ? { side } : {}), ...(x.own !== undefined && up ? { up } : {}), ...(x.own & 8 ? { wrap: true } : {}), ...(x.in & 16 ? { shrink: true } : {}), ...(x.in & 15 ? { indent: x.in & 15 } : {}), ...(turn ? { turn } : {}), ...(/\* /.test(code) ? { sign: true } : {}), ...(ink.some(Boolean) ? { inks: ink } : {}) };
  });
  const formats = xfs.map((x) => kindOfFormat(x.fmt, codes)), sheets = [], grids = new Map(), picture = picturesOf(art);
  /** A sheet that is only a chart: it fills a page lying down, as it is printed. */
  function chartSheet(t) {
    const records = [], print = { margin: [54, 54, 54, 54], head: 36, foot: 36, scale: 1, breaks: new Set(), flat: true };
    let deep = 0;
    for (let j = t.at; j + 4 <= b.length;) {
      const id = u16(j), n = u16(j + 2), o = j + 4;
      j = o + n;
      if (id === 0x809) { deep++; continue; }
      if (id === 0x0a) { if (--deep <= 0) break; continue; }
      if (deep === 1) records.push([id, o, n]);
      if (deep === 1 && id === 0xa1 && !(u16(o + 10) & 4)) { print.flat = !(u16(o + 10) & 2); print.size = SIZES[u16(o)]; }
    }
    const [short, long] = print.size || [612, 792], [w, h] = print.flat ? [long, short] : [short, long];
    return { name: t.name || `Sheet${sheets.length + 1}`, rows: [], merges: [], dress: { base: plain, cells: [], cols: new Map(), col: 48, tall: [], row: 12.75, fixed: new Set(), frozen: 0, print, rules: [] }, ...((t.state & 3) === 1 ? { hidden: true } : {}), extras: [{ t: 'chart', row: 0, col: 0, dx: 0, dy: 0, width: w - 108, height: h - 108, records }] };
  }
  /** What a box says: its text, and from which letter each kind of letter begins. */
  function words({ at, said, runs }) {
    const how = u16(at), align = [, , 'center', 'right', 'justify'][(how >> 1) & 7], anchor = [, 't', 'ctr', 'b'][(how >> 4) & 7] || 't', marks = runs.length ? runs : [[0, 0]];
    const kind = (n) => { const f = fonts[n] || {}; return { size: f.size || 10, font: f.name || 'Arial', color: hue(f.color) || '#000000', ...(f.b ? { b: true } : {}), ...(f.i ? { i: true } : {}), ...(f.u ? { u: true } : {}) }; };
    const paras = [{ runs: [] }];
    marks.forEach(([from, n], k) => said.slice(k ? from : 0, marks[k + 1]?.[0] ?? said.length).split(/\r\n|\r|\n/).forEach((text, i) => { if (i) paras.push({ runs: [] }); if (text) paras.at(-1).runs.push({ text, ...kind(n) }); }));
    for (const p of paras) { if (!p.runs.length) p.runs.push({ text: ' ', ...kind(marks[0][1]) }); if (align) p.align = align; }
    return { anchor, paras };
  }
  for (const t of tabs) {
    if (t.kind === 2 && wide && (t.state & 3) !== 2 && t.at) { sheets.push(trimSheet(chartSheet(t))); continue; }
    if (t.kind !== 0 || (t.state & 3) === 2 || !t.at) continue;
    const rows = [], merges = [], hiddenRows = new Set(), hiddenCols = new Set(), looks = [], pixels = (n) => Math.round((n / 256) * digit) * 0.75;
    const print = { margin: [72, 54, 72, 54], head: 36, foot: 36, scale: 1, breaks: new Set() }, dress = { base: plain, cells: [], cols: new Map(), col: (Math.ceil((8 * digit + 5) / 8) * 8) * 0.75, tall: [], row: Math.round(plain.size * plain.lead + 1.3), fixed: new Set(), frozen: 0, print, rules: [] };
    let fit = false, still = false, set = null;
    const wear = (y, x, xf) => { if (looksOf[xf] && y < 65536 && x < 256) (looks[y] ||= [])[x] = looksOf[xf]; if (styles[xf] && y < 65536 && x < 256) (dress.cells[y] ||= [])[x] = styles[xf]; };
    let deep = 0, waiting = null, before = 0, chart = null;
    const drawn = [], things = [];
    const put = (y, x, xf, c) => { if (!c || y >= 65536 || x >= 256) return; wear(y, x, xf); if (fonts[xfs[xf]?.font]?.b) c.b = true; (rows[y] ||= [])[x] = c; };
    const num = (y, x, xf, n) => put(y, x, xf, cellOfNumber(n, formats[xf], old));
    for (let j = t.at; j + 4 <= b.length;) {
      const id = u16(j), n = u16(j + 2), o = j + 4, y = u16(o), x = u16(o + 2), xf = u16(o + 4);
      j = o + n;
      if (id === 0x809) { if (++deep === 2 && things.length) things.at(-1).chart = chart = []; continue; }
      if (id === 0x0a) { if (--deep <= 0) break; continue; }
      if (deep > 1) { if (deep === 2) chart?.push([id, o, n]); continue; } // a chart that lives inside of the sheet
      const last = before;
      before = id === 0x3c ? before : id;
      switch (id) {
        case 0xec: drawn.push(b.subarray(o, o + n)); break;
        case 0x3c: {
          const own = things.at(-1)?.text;
          if (last === 0xec) drawn.push(b.subarray(o, o + n));
          // The text of a box comes in the records after it: first its letters, then how they look.
          else if (last === 0x1b6 && own) {
            if (own.said.length < own.long) own.said += b[o] & 1 ? utf.decode(b.subarray(o + 1, o + n)) : narrow(o + 1, n - 1);
            else if (!own.runs.length) for (let q = o; q + 8 <= o + n; q += 8) if (u16(q) < own.long) own.runs.push([u16(q), u16(q + 2)]);
          }
          break;
        }
        case 0x5d: things.push({ kind: u16(o + 4) }); break;
        case 0x1b6: if (things.length && n >= 18) things.at(-1).text = { at: o, long: u16(o + 10), said: '', runs: [] }; break;
        case 0x203: num(y, x, xf, real(o + 6)); break;
        case 0x27e: num(y, x, xf, short(o + 6)); break;
        case 0xbd: for (let k = 0, q = o + 4; q + 6 <= o + n - 2; q += 6, k++) num(y, x + k, u16(q), short(q + 2)); break;
        case 0x201: wear(y, x, xf); break;
        case 0xbe: for (let k = 0, q = o + 4; q + 2 <= o + n - 2; q += 2, k++) wear(y, x + k, u16(q)); break;
        case 0xfd: put(y, x, xf, { v: strings[u32(o + 6)] ?? '', t: 's' }); break;
        case 0x204: case 0xd6: put(y, x, xf, { v: label(o + 6, true), t: 's' }); break;
        case 0x205: put(y, x, xf, b[o + 7] ? { v: ERRORS[b[o + 6]] || '#N/A', t: 's' } : { v: b[o + 6] === 1, t: 'b' }); break;
        case 0x06: case 0x206: case 0x406:
          // The file keeps what the formula gave last time.
          if (u16(o + 12) !== 0xffff) num(y, x, xf, real(o + 6));
          else if (b[o + 6] === 0) waiting = [y, x, xf];
          else if (b[o + 6] === 1) put(y, x, xf, { v: b[o + 8] === 1, t: 'b' });
          else if (b[o + 6] === 2) put(y, x, xf, { v: ERRORS[b[o + 8]] || '#N/A', t: 's' });
          break;
        case 0x207: if (waiting) { put(...waiting, { v: label(o, true), t: 's' }); waiting = null; } break;
        case 0x208: if (u16(o + 12) & 0x20) hiddenRows.add(y); if (!(u16(o + 6) & 0x8000)) dress.tall[y] = u16(o + 6) / 20; if (u16(o + 12) & 0x40) dress.fixed.add(y); break;
        case 0x55: if (!dress.wide) dress.col = (Math.ceil((u16(o) * digit + 5) / 8) * 8) * 0.75; break;
        case 0x99: dress.col = pixels(u16(o)); dress.wide = true; break;
        case 0x225: dress.row = u16(o + 2) / 20 || dress.row; break;
        case 0x26: print.margin[3] = real(o) * 72; break;
        case 0x27: print.margin[1] = real(o) * 72; break;
        case 0x28: print.margin[0] = real(o) * 72; break;
        case 0x29: print.margin[2] = real(o) * 72; break;
        case 0x14: case 0x15: if (n) print[id === 0x14 ? 'header' : 'footer'] = label(o, wide); break;
        case 0x2b: print.grid = u16(o) === 1; break;
        case 0x83: print.middle = u16(o) === 1; break;
        case 0x81: fit = !!(u16(o) & 0x100); break;
        case 0xa1: set = { how: u16(o + 10), size: u16(o), scale: u16(o + 2), pages: [u16(o + 6), u16(o + 8)], head: real(o + 16) * 72, foot: real(o + 24) * 72 }; break;
        case 0x23e: still = !!(u16(o) & 8); break;
        case 0x41: if (still) dress.frozen = u16(o + 2); break;
        case 0x1b: for (let k = 0; k < y; k++) print.breaks.add(u16(o + 2 + k * (wide ? 6 : 2))); break;
        case 0x7d: for (let k = y; k <= Math.min(x, 255); k++) dress.cols.set(k, pixels(u16(o + 4))); if (u16(o + 8) & 1) for (let k = y; k <= Math.min(x, 255); k++) hiddenCols.add(k); break;
        case 0xe5: for (let k = 0; k < y && o + 10 + k * 8 <= o + n; k++) { const q = o + 2 + k * 8; merges.push([u16(q + 4), u16(q), u16(q + 6), u16(q + 2)]); } break;
        default:
      }
    }
    if (set && !(set.how & 4)) Object.assign(print, { size: SIZES[set.size], flat: !(set.how & 2), scale: set.scale / 100 || 1, head: set.head, foot: set.foot });
    if (set && fit) print.pages = set.pages;
    for (let k = 0; k < rows.length; k++) rows[k] ||= [];
    grids.set(tabs.indexOf(t), rows);
    const extras = wide && drawn.length ? placesOf(drawn, dress, picture, hue).slice(0, 500).flatMap((e, k) => (!e ? [] : things[k]?.chart ? [{ t: 'chart', ...e.place, records: things[k].chart }] : e.image ? [{ t: 'img', ...e.place, image: e.image, ...(e.crop ? { crop: e.crop } : {}), alt: '' }] : e.shape && DRAWN.has(things[k]?.kind) ? [{ t: 'box', ...e.place, ...e.shape, ...(things[k].text?.said ? words(things[k].text) : { anchor: 't', paras: [] }) }].filter(boxSeen) : [])) : [];
    sheets.push(trimSheet({ name: t.name || `Sheet${sheets.length + 1}`, rows, merges, ...(wide ? { dress } : {}), ...(looks.length ? { looks } : {}), ...((t.state & 3) === 1 ? { hidden: true } : {}), ...(hiddenRows.size ? { hiddenRows } : {}), ...(hiddenCols.size ? { hiddenCols } : {}), ...(extras.length ? { extras } : {}) }));
  }
  if (!sheets.length) throw new Fail('EMPTY');
  // Charts are read when the cells of every sheet are known.
  const book = { cells: (tab, y, x) => grids.get(tab)?.[y]?.[x], tabOf: (n) => outside[n], hue, label, codes };
  for (const s of sheets) if (s.extras) { s.extras = s.extras.flatMap(({ records, ...e }) => { if (!records) return [e]; const chart = chartOf(b, records, book); return chart ? [{ ...e, chart }] : []; }); if (!s.extras.length) delete s.extras; }
  return { sheets };
}
