// One shape for every spreadsheet.
import { boxBlocks } from './boxes.js';
import { keepLooks } from './looks.js';
import { chartWords } from '../doc/model.js';
// book { sheets: [ { name, rows: [ [cell] ], widths?: [], merges?: [], looks?: see looks.js, hidden?, hiddenRows?: Set, hiddenCols?: Set } ] }
//      extras?: what floats over the cells, by its place: [ { t: 'img' | 'chart', row, col?, width, height, … } ]
//      dress?: how it looks on paper, see dress.js
//      What somebody hid stays out of anything that is read or printed: they may not remember it's there.
// cell null | { v, t }  with t: 'n' number, 's' text, 'b' yes/no, 'd' date ("2026-12-23" or "2026-12-23T10:30:00")
//      b? bold
//      f? a number or date format to keep ("0.00%", "$"#,##0.00, dd/mm/yyyy)
//      shown? how its own program shows it, when the file says so
export const cellText = (c) => {
  if (!c || c.v == null) return '';
  if (c.t === 'd') return String(c.v).replace(/T00:00:00$/, '').replace('T', ' ');
  if (c.t === 'b') return c.v ? 'TRUE' : 'FALSE';
  if (c.t === 'n') return Number.isInteger(c.v) || Math.abs(c.v) > 1e15 ? String(c.v) : String(Number(c.v.toPrecision(15)));
  return String(c.v);
};
/** A number format, piece by piece: "$"#,##0.00 is a "$" before, commas and 2 decimals.
 *  null when it has something we don't draw (fractions, 1.5E+3): then the plain number is shown. */
const parsed = new Map();
export function numberFormat(code) {
  if (parsed.has(code)) return parsed.get(code);
  const parts = [], bits = String(code).match(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]|;|./gsu) || [];
  let cur = { before: '', pattern: '', after: '' }, ok = true, fine = true;
  for (const b of [...bits, ';']) {
    if (b === ';') { if (parts.length < 3 && !fine) ok = false; fine = true; parts.push(cur); cur = { before: '', pattern: '', after: '' }; continue; }
    if (b[0] === '_' || b[0] === '*') continue; // room left for a sign
    let text = null;
    if (b[0] === '"') text = b.slice(1, -1);
    else if (b[0] === '\\') text = b.slice(1);
    else if (b[0] === '[') { const m = /^\[\$([^\]-]*)/.exec(b); if (m) text = m[1]; else if (/^\[(black|blue|cyan|green|magenta|red|white|yellow|color ?\d+)\]$/i.test(b)) continue; else fine = false; } else if (/[0#?.,]/.test(b)) { if (cur.after.trim()) fine = false; cur.pattern += b; continue; } else if (/[A-Za-z@/]/.test(b)) { fine = false; continue; } else text = b;
    if (text != null) { if (b === '%') cur.pct = true; if (cur.pattern) cur.after += text; else cur.before += text; }
  }
  const out = parts.slice(0, 3).map((q) => {
    const [whole, tail = ''] = q.pattern.split('.');
    if (q.pattern.split('.').length > 2) ok = false;
    const scale = /,+$/.exec(whole)?.[0].length || 0;
    return { before: q.before, after: q.after, pct: !!q.pct, empty: !q.pattern, group: /[0#?],[0#?]/.test(whole), whole: whole.replace(/[^0]/g, '').length, min: tail.replace(/[^0]/g, '').length, max: tail.replace(/[^0#?]/g, '').length, scale };
  });
  const value = ok && !out[0].empty ? out : null;
  if (parsed.size < 500) parsed.set(code, value);
  return value;
}
function drawNumber(v, code) {
  const parts = numberFormat(code);
  if (!parts || !Number.isFinite(v) || Math.abs(v) >= 1e15) return null;
  let k = v < 0 && parts[1] ? parts[1] : v === 0 && parts[2] ? parts[2] : parts[0];
  if (k.empty) return (k.before + k.after).trim();
  const n = (Math.abs(v) * (k.pct ? 100 : 1)) / 1000 ** k.scale;
  // 1.005 is stored as 1.00499…: look at the 15 digits that count.
  let s = (Math.round(Number((n * 10 ** k.max).toPrecision(15))) / 10 ** k.max).toFixed(k.max);
  let [whole, tail = ''] = s.split('.');
  while (tail.length > k.min && tail.endsWith('0')) tail = tail.slice(0, -1);
  whole = whole === '0' && !k.whole ? '' : whole.padStart(k.whole, '0');
  if (k.group) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  s = k.before + whole + (tail ? `.${tail}` : '') + k.after;
  return `${v < 0 && !parts[1] && /[1-9]/.test(whole + tail) ? '-' : ''}${s.trim()}`;
}
/** Pieces of a date format, or null when it has names of days or months: those depend on the language. */
export function dateFormat(code) {
  const main = String(code).replace(/\[\$[^\]]*\]/g, '').split(';')[0];
  if (/\[|m{3}|d{3}|[eg]/i.test(main.replace(/"[^"]*"/g, ''))) return null;
  const bits = main.match(/"[^"]*"|\\.|am\/pm|a\/p|y+|m+|d+|h+|s+|./gi) || [];
  const half = bits.some((b) => /^a(m\/pm|\/p)$/i.test(b));
  const real = bits.map((b, i) => ({ b, i })).filter(({ b }) => /^[ymdhs]/i.test(b));
  const out = bits.map((b) => (b[0] === '"' ? { text: b.slice(1, -1) } : b[0] === '\\' ? { text: b[1] } : /^a(m\/pm|\/p)$/i.test(b) ? { k: 'half' } : /^[ymdhs]/i.test(b) ? { k: b[0].toLowerCase(), n: b.length } : { text: b }));
  real.forEach(({ i }, j) => { if (out[i].k === 'm' && (out[real[j - 1]?.i]?.k === 'h' || out[real[j + 1]?.i]?.k === 's')) out[i].k = 'min'; });
  return real.length ? { bits: out, half } : null;
}
function drawDate(v, code) {
  const f = dateFormat(code), m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d))?)?/.exec(v);
  if (!f || !m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((n) => Number(n || 0));
  const at = { y, m: mo, d, h: f.half ? h % 12 || 12 : h, min: mi, s };
  return f.bits.map((b) => (b.text ?? (b.k === 'half' ? (h < 12 ? 'AM' : 'PM') : b.k === 'y' ? (b.n > 2 ? String(y).padStart(4, '0') : String(y % 100).padStart(2, '0')) : String(at[b.k]).padStart(Math.min(2, b.n), '0')))).join('').trim();
}
/** What a person would see: money, percentages, decimals and dates follow the cell's format. */
export function shownText(c) {
  if (c?.shown) return c.shown;
  const own = !c?.f ? null : c.t === 'n' ? drawNumber(c.v, c.f) : c.t === 'd' ? drawDate(c.v, c.f) : null;
  return own ?? cellText(c);
}
export function trimSheet(sheet) {
  const rows = sheet.rows.map((r) => { let n = r.length; while (n && (!r[n - 1] || r[n - 1].v === '' || r[n - 1].v == null)) n--; return Array.from({ length: n }, (_, i) => r[i] || null); });
  while (rows.length && !rows.at(-1).length) rows.pop();
  // A sheet that is only a chart is one page, as Excel prints it.
  const { dress } = sheet, page = !rows.length && sheet.extras?.length === 1 && sheet.extras[0].t === 'chart' && dress?.print && !dress.print.pages;
  return { ...sheet, rows, ...(page ? { dress: { ...dress, print: { ...dress.print, pages: [1, 1] } } } : {}) };
}
export const widthOf = (sheet) => sheet.rows.reduce((m, r) => Math.max(m, r.length), 0);
export const colName = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
export const colIndex = (ref) => { let n = 0; for (const c of /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() || 'A') n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };

/** Text typed by hand or read from CSV: numbers become numbers only when nothing is lost. */
export function guessCell(text) {
  const s = text.trim();
  if (s === '') return null;
  // "007", "+52..." and long card-like numbers stay as they are.
  if (/^-?(0|[1-9]\d{0,14})(\.\d{1,15})?$/.test(s) && s.replace(/\D/g, '').length <= 15) return { v: Number(s), t: 'n', ...(/\.\d*0$/.test(s) ? { f: `0.${'0'.repeat(s.split('.')[1].length)}` } : {}) };
  if (/^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d)?)?$/.test(s) && !Number.isNaN(Date.parse(s))) return { v: s.length === 16 ? `${s}:00` : s, t: 'd' };
  if (/^(true|false)$/i.test(s)) return { v: /^t/i.test(s), t: 'b' };
  return { v: text, t: 's' };
}

/** The sheets that a person sees. */
export function seenSheets(book, extras = false) {
  const full = book.sheets.filter((s) => s.rows.length || (extras && s.extras?.length)), seen = full.filter((s) => !s.hidden);
  return seen.length ? seen : full;
}
/** The sheet without its hidden rows and columns. */
function withoutHidden(s) {
  const { hiddenRows: noRows, hiddenCols: noCols } = s;
  if (!noRows?.size && !noCols?.size) return s;
  const keep = (n, no) => { const at = []; let k = 0; for (let i = 0; i < n; i++) at.push(no?.has(i) ? -1 : k++); return at; };
  const ys = keep(s.rows.length, noRows), xs = keep(widthOf(s), noCols), part = (at, a, b) => { const l = at.slice(a, b + 1).filter((k) => k >= 0); return l.length ? [l[0], l.at(-1)] : null; };
  const merges = (s.merges || []).flatMap(([x0, y0, x1, y1]) => { const x = part(xs, x0, x1), y = part(ys, y0, y1); return x && y ? [[x[0], y[0], x[1], y[1]]] : []; });
  return { ...s, merges, ...(s.looks ? { looks: keepLooks(s.rows.map((_, y) => s.looks[y]), (y) => ys[y] >= 0, (x) => xs[x] >= 0) } : {}), rows: s.rows.filter((_, y) => ys[y] >= 0).map((r) => r.filter((_, x) => xs[x] >= 0)) };
}
/** Where the titles of the columns are, under one or two lines that name the sheet. -1 when there are none. */
export function titlesAt(rows, n) {
  for (let y = 0; y < Math.min(rows.length - 1, 8); y++) {
    const full = rows[y].filter((c) => c && c.v !== '');
    // One text alone over several columns is the name of the sheet, not a title of a column.
    if (full.length < Math.min(2, n) || (full.length <= 2 && full.length * 2 < n)) continue;
    return full.length * 2 >= n && full.every((c) => c.t === 's') ? y : -1;
  }
  return -1;
}

/** A sheet as a document, one table per sheet, to print or to put in Word. */
export function bookToDoc(book, { page = { width: 612, height: 792 } } = {}) {
  const list = seenSheets(book, true).map((s) => trimSheet(withoutHidden(s))).filter((s) => s.rows.length || s.extras?.length), many = list.length > 1;
  const blocks = [];
  let wide = 0;
  for (const s0 of list) {
    let s = s0;
    const n = widthOf(s);
    if (blocks.length) blocks.push({ t: 'break' });
    if (many) blocks.push({ t: 'h', level: 2, runs: [{ text: s.name }] });
    // A logo over the cells opens the sheet; the rest of what floats goes after them.
    const extras = (s.extras || []).flatMap((e) => (e.t === 'box' ? boxBlocks(e).map((p) => ({ ...p, row: e.row })) : [e])).map((e) => (e.t === 'chart' && s.rows.length ? { ...e, known: true } : e)), opens = extras.filter((e) => e.t === 'img' && e.row < 1);
    blocks.push(...opens);
    const after = extras.filter((e) => !opens.includes(e)).sort((a, b) => a.row - b.row);
    if (!s.rows.length) { blocks.push(...after); continue; }
    const at = titlesAt(s.rows, n), head = at < 0 ? 0 : 1;
    // What is above the titles names the sheet: it goes over the table, and the titles are said again on each page.
    if (at > 0) {
      for (const [k, r] of s.rows.slice(0, at).entries()) { const text = r.filter(Boolean).map(shownText).join('   '), look = s.looks?.[k]?.[r.findIndex(Boolean)], how = { ...(look?.color && !look.fill ? { color: look.color } : {}), ...(look?.i ? { i: true } : {}) }; if (text) blocks.push(k || many ? { t: 'p', runs: [{ text, ...how, ...(r.some((c) => c?.b) ? { b: true } : {}) }] } : { t: 'h', level: 2, runs: [{ text, ...how }] }); }
      s = { ...s, rows: s.rows.slice(at), ...(s.looks ? { looks: s.looks.slice(at) } : {}), merges: (s.merges || []).filter((m) => m[1] >= at).map(([a, b, c, d]) => [a, b - at, c, d - at]) };
    }
    const chars = Array.from({ length: n }, (_, x) => s.rows.reduce((m, r) => Math.max(m, Math.min(32, Math.max(...shownText(r[x]).split('\n').map((l) => l.length)))), 3));
    wide = Math.max(wide, chars.reduce((a, c) => a + c + 2.4, 0));
    const right = Array.from({ length: n }, (_, x) => { const own = s.rows.slice(head).map((r) => r[x]).filter(Boolean); return own.length > 0 && own.every((c) => c.t === 'n'); });
    const skip = new Set(), span = new Map();
    for (const [x0, y0, x1, y1] of s.merges || []) { if (y1 - y0 > 200) continue; span.set(`${x0},${y0}`, [x1 - x0 + 1, y1 - y0 + 1]); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x !== x0 || y !== y0) skip.add(`${x},${y}`); }
    blocks.push({ t: 'table', head, fit: true, widths: chars.map((c) => (c + 2.4) * 5.8), rows: s.rows.map((r, y) => Array.from({ length: n }, (_, x) => {
      if (skip.has(`${x},${y}`)) return null;
      const c = r[x], sp = span.get(`${x},${y}`), look = s.looks?.[y]?.[x], align = look?.align || ((y < head ? right[x] : c?.t === 'n') ? 'right' : undefined);
      return { blocks: [{ t: 'p', runs: lines(shownText(c) || ' ', { ...(c?.b ? { b: true } : {}), ...(look?.i ? { i: true } : {}), ...(look?.color ? { color: look.color } : {}) }), ...(align && align !== 'left' ? { align } : {}) }], ...(look?.fill ? { fill: look.fill } : {}), ...(sp ? { colspan: Math.min(sp[0], n - x), rowspan: Math.min(sp[1], s.rows.length - y) } : {}) };
    }).filter(Boolean)) }, ...after);
  }
  const landscape = wide * 5.8 > page.width - 72;
  const [w, h] = landscape ? [Math.max(page.width, page.height), Math.min(page.width, page.height)] : [page.width, page.height];
  return { title: undefined, page: { width: w, height: h, margin: [40, 36, 44, 36] }, blocks, fontSize: 10 };
}
const lines = (t, how) => t.split('\n').flatMap((l, i) => { const r = { text: l, ...how }; return i ? [{ br: true }, r] : [r]; });
// 1,234.50 or 1.234,50? One amount says little: the whole column tells.
const WITH = { '.': /^([-(]?)\s*([$€£¥]?)\s*(-?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*([€%]?)(\)?)$/, ',': /^([-(]?)\s*([$€£¥]?)\s*(-?)(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?\s*([€%]?)(\)?)$/ };
function amounts(rows, x) {
  const own = rows.map((r) => r[x]).filter((c) => c?.t === 's' || c?.t === 'n'), texts = own.map((c) => (c.t === 's' ? c.v.trim() : null)).filter((t) => t != null && /\d/.test(t));
  if (!texts.length || texts.some((t) => /^0\d/.test(t))) return;
  const fits = (p) => texts.every((t) => { const m = WITH[p].exec(t); return m && !!(m[1] === '(') === !!m[7]; });
  // Something has to show which mark is the decimal one.
  const proof = (p) => texts.some((t) => new RegExp(`\\${p}(\\d{1,2}|\\d{4,})(\\D|$)`).test(t)) || texts.some((t) => (t.match(p === '.' ? /,\d{3}/g : /\.\d{3}/g) || []).length > 1) || (p === '.' && texts.every((t) => /^\S?\s*\$/.test(t)));
  const point = ['.', ','].find((p) => fits(p) && proof(p));
  if (!point) return;
  for (const c of own) {
    if (c.t !== 's' || !/\d/.test(c.v)) continue;
    const [, open, sign, minus, whole, tail = '', after] = WITH[point].exec(c.v.trim());
    const v = Number(whole.replace(/\D/g, '') + (tail ? `.${tail.slice(1)}` : ''));
    const digits = tail.length - 1, base = `${/\D/.test(whole) || sign || after === '€' ? '#,##0' : '0'}${digits > 0 ? `.${'0'.repeat(digits)}` : ''}`;
    c.t = 'n';
    c.v = ((open || minus) ? -v : v) / (after === '%' ? 100 : 1);
    c.f = `${sign ? `"${sign}"` : ''}${base}${after === '%' ? '%' : after ? ` "${after}"` : ''}`;
  }
}
/** Dates such as 31/12/2026, when the column itself shows which number is the day. */
function dates(rows, x) {
  const own = rows.map((r) => r[x]).filter((c) => c && c.v !== '' && /\d/.test(c.v)), found = own.map((c) => (c.t === 's' ? /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/.exec(c.v.trim()) : null));
  if (!own.length || found.some((m) => !m || m[2] !== found[0][2])) return;
  const over = (k) => found.some((m) => Number(m[k]) > 12);
  if (over(1) === over(3)) return;
  const [day, month] = over(1) ? [1, 3] : [3, 1], pad = found.every((m) => m[1].length === 2 && m[3].length === 2), sep = found[0][2];
  const iso = found.map((m) => `${m[4]}-${m[month].padStart(2, '0')}-${m[day].padStart(2, '0')}`);
  if (iso.some((v) => { const d = new Date(`${v}T00:00:00Z`); return Number.isNaN(+d) || d.toISOString().slice(0, 10) !== v; })) return;
  const f = [month === 3 ? 'd' : 'm', month === 3 ? 'm' : 'd'].map((k) => (pad ? k + k : k)).join(sep) + `${sep}yyyy`;
  own.forEach((c, k) => { c.v = iso[k]; c.t = 'd'; c.f = f; });
}
/** What a list of loose texts holds: amounts and dates, column by column, under its titles. */
export function understand(rows) {
  const body = rows.slice(titlesAt(rows, widthOf({ rows })) + 1);
  for (let x = 0; x < widthOf({ rows }); x++) { amounts(body, x); dates(body, x); }
  return rows;
}
/** Tables found in a document, as sheets. */
export function docToBook(doc, expand, blockText) {
  const sheets = [];
  const add = (b) => {
    const rows = expand(b).map((r) => r.map((c) => (c ? guessCell(c.blocks.map(blockText).join('\n').trim()) : null)));
    const body = rows.slice(b.head || 0);
    for (let x = 0; x < widthOf({ rows }); x++) {
      const first = body[0]?.[x];
      const list = b.head || !first || /\d/.test(first.v) ? body : body.slice(1);
      amounts(list, x);
      dates(list, x);
    }
    sheets.push({ name: `Table ${sheets.length + 1}`, rows });
  };
  const walk = (blocks) => { for (const b of blocks) { if (b.t === 'table') add(b); else if (b.t === 'chart') { if (!b.known) add(chartWords(b).at(-1)); } else if (b.blocks) walk(b.blocks); else if (b.items) b.items.forEach(walk); } };
  walk(doc.blocks);
  return { sheets };
}
