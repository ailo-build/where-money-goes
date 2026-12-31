// From the bytes of a file to its rows, whatever its name says it is: some banks call .xls what is really a page or a list.
import { understand } from './layout.js';
import { ofx } from './ofx.js';
export class Fail extends Error { constructor(code) { super(code); this.code = code; } }
export const MOST = { bytes: 60e6, rows: 300_000 };
const starts = (b, ...list) => list.some((s) => [...s].every((c, i) => b[i] === c.charCodeAt(0)));

/** The letters of a list: UTF-8, UTF-16 or the old Windows ones, told apart by what they hold. */
export function letters(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const head = b.subarray(0, 400); let odd = 0, even = 0;
  head.forEach((c, i) => { if (!c) { if (i % 2) odd++; else even++; } });
  if (odd > head.length * 0.3) return new TextDecoder('utf-16le').decode(b);
  if (even > head.length * 0.3) return new TextDecoder('utf-16be').decode(b);
  if (odd + even > head.length * 0.02) throw new Fail('NOT_THIS');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^\ufeff/, ''); } catch { return new TextDecoder('windows-1252').decode(b); }
}
function cut(src, sep, quotes = true) {
  const rows = []; let row = [], cur = '', q = false, lines = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else q = false; } else { if (c === '\n' && ++lines > 8) return cut(src, sep, false); cur += c; } continue; }
    if (c === '"' && quotes && !cur.trim()) { cur = ''; q = true; lines = 0; } else if (c === sep) { row.push(cur.trim()); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cur.trim()); rows.push(row); row = []; cur = ''; if (rows.length > MOST.rows) throw new Fail('TOO_BIG'); } else cur += c;
  }
  // A quote that never closes would swallow the rest: then they are letters like any other.
  if (q) return cut(src, sep, false);
  if (cur !== '' || row.length) { row.push(cur.trim()); rows.push(row); }
  return rows;
}
export function listOf(text) {
  let src = text, sep = '';
  const hint = /^sep=(.)\r?\n/i.exec(src);
  if (hint) { sep = hint[1]; src = src.slice(hint[0].length); }
  if (!sep) {
    let best = 0;
    for (const s of [';', '\t', ',', '|']) {
      const rows = cut(src.slice(0, 30000), s).slice(0, 120).filter((r) => r.length > 1 || r[0]), count = new Map();
      for (const r of rows) if (r.length > 1) count.set(r.length, (count.get(r.length) || 0) + 1);
      const [n, times] = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [0, 0], score = n < 2 ? 0 : (times / rows.length) * (3 + Math.min(n, 8));
      if (score > best + 0.01) { best = score; sep = s; }
    }
    if (!sep) return src.split(/\r\n?|\n/).map((l) => l.trim().split(/ {2,}/));
  }
  return cut(src, sep);
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Ntilde: 'Ñ', euro: '€' };
export const plain = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, x, n) => (n ? ENT[n] ?? m : String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(d || x, d ? 10 : 16)) || 32)));
/** A page with a table, saved as .xls. */
export function pageOf(html) {
  const rows = [];
  for (const m of html.replace(/<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1>/gi, '').split(/<tr\b[^>]*>/i).slice(1)) {
    const row = [];
    for (const c of m.split(/<\/tr>/i)[0].split(/<(?=t[dh]\b)/i).slice(1)) { const [, tag, body] = /^(t[dh]\b[^>]*)>([\s\S]*)$/i.exec(c) || [, '', '']; row.push(plain(body.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()); const n = Number(/colspan=["']?(\d+)/i.exec(tag)?.[1] || 1); for (let i = 1; i < Math.min(n, 40); i++) row.push(''); }
    rows.push(row);
  }
  return rows;
}
const cellOf = (c) => (!c || c.v == null ? '' : c.t === 'd' ? { d: String(c.v) } : c.t === 'n' ? c.v : c.t === 'b' ? '' : String(c.v).trim());
/** { grids: [[row]] } or { done: { entries… } } for the files made to be read by programs. */
export function open(bytes, bookOf) {
  if (!bytes.length) throw new Fail('EMPTY');
  if (bytes.length > MOST.bytes) throw new Fail('TOO_BIG');
  if (starts(bytes, '%PDF')) return { pdf: true };
  if (starts(bytes, 'PK') || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) {
    let book; try { book = bookOf(bytes); } catch (err) { throw new Fail(/^(?:PASSWORD|TOO_BIG)$/.test(err?.code) ? err.code : 'DAMAGED'); }
    return { grids: book.sheets.map((s) => s.rows.map((r) => Array.from(r, cellOf))) };
  }
  if (starts(bytes, '\x89PNG', '\xff\xd8\xff', 'GIF8', 'RIFF', 'ID3', '\x00\x00')) throw new Fail('NOT_THIS');
  const text = letters(bytes);
  if (!text.trim()) throw new Fail('EMPTY');
  const head = text.slice(0, 3000);
  if (/OFXHEADER|<OFX>/i.test(head)) return { done: ofx(text) };
  if (/<(?:html|table|!doctype)/i.test(head)) return { grids: [pageOf(text)] };
  return { grids: [listOf(text)] };
}
/** The movements of all the sheets that hold them; the first question, if there is one. */
export function gather(grids, o = {}) {
  const got = grids.map((g) => understand(g, o)), asks = got.find((g) => g.ask);
  if (asks) return asks;
  const good = got.filter((g) => g.entries);
  if (!good.length) return { error: got.find((g) => g.error && g.error !== 'EMPTY')?.error || 'EMPTY' };
  const check = good.filter((g) => g.check);
  return { entries: good.flatMap((g) => g.entries), bad: good.flatMap((g) => g.bad), notes: good.reduce((n, g) => n + g.notes, 0), check: check.length ? { ok: check.reduce((n, g) => n + g.check.ok, 0), of: check.reduce((n, g) => n + g.check.of, 0) } : null };
}
