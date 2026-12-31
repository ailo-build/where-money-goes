// A small XML reader and writer for the office formats (DOCX, XLSX, ODS, EPUB).
// Reads into { name, attrs, kids } where kids holds elements and strings.
// No entities are fetched and no DTD is followed, so a file can't reach outside.
import { Fail } from './fail.js';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
export function unescapeXml(s) {
  return s.includes('&') ? s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
    if (e[0] === '#') {
      const c = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
    }
    return NAMED[e] ?? all;
  }) : s;
}
export function escapeXml(s) {
  // Control characters are not allowed in XML 1.0, even escaped.
  return String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function parseXml(input) {
  const src = typeof input === 'string' ? input : decodeXml(input);
  const root = { name: '#root', attrs: {}, kids: [] };
  const stack = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) { const t = src.slice(i, lt); if (stack.length > 1) stack.at(-1).kids.push(unescapeXml(t)); }
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e < 0 ? n : e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) {
      const e = src.indexOf(']]>', lt + 9);
      stack.at(-1).kids.push(src.slice(lt + 9, e < 0 ? n : e));
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (src[lt + 1] === '?') { const e = src.indexOf('?>', lt); i = e < 0 ? n : e + 2; continue; }
    if (src[lt + 1] === '!') { // DOCTYPE, with a possible [ ... ] block
      let e = lt + 2, depth = 0;
      for (; e < n; e++) { if (src[e] === '[') depth++; else if (src[e] === ']') depth--; else if (src[e] === '>' && depth <= 0) break; }
      i = e + 1;
      continue;
    }
    if (src[lt + 1] === '/') {
      const e = src.indexOf('>', lt);
      const name = src.slice(lt + 2, e < 0 ? n : e).trim();
      for (let k = stack.length - 1; k > 0; k--) if (stack[k].name === name) { stack.length = k; break; }
      i = e < 0 ? n : e + 1;
      continue;
    }
    // Start tag. Quotes may hold ">".
    let e = lt + 1, quote = '';
    for (; e < n; e++) {
      const c = src[e];
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    let body = src.slice(lt + 1, e);
    const self = body.endsWith('/');
    if (self) body = body.slice(0, -1);
    const m = /^[^\s/>]+/.exec(body);
    if (!m) { i = e + 1; continue; }
    const el = { name: m[0], attrs: {}, kids: [] };
    const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    re.lastIndex = m[0].length;
    for (let a; (a = re.exec(body));) el.attrs[a[1]] = unescapeXml(a[3] ?? a[4] ?? '');
    stack.at(-1).kids.push(el);
    if (!self) { stack.push(el); if (stack.length > 2000) throw new Fail('DAMAGED'); }
    i = e + 1;
  }
  return root.kids.find((k) => typeof k === 'object') || root;
}

function decodeXml(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const s = new TextDecoder('utf-8').decode(bytes);
  const enc = /^<\?xml[^>]*encoding=["']([\w-]+)["']/i.exec(s.slice(0, 200))?.[1];
  if (enc && !/^utf-?8$/i.test(enc)) { try { return new TextDecoder(enc).decode(bytes); } catch { /* unknown name: keep UTF-8 */ } }
  return s;
}

const local = (name) => name.slice(name.indexOf(':') + 1);
/** Children that are elements, optionally only those with this local name. */
export const els = (el, name) => (el ? el.kids.filter((k) => typeof k === 'object' && (!name || local(k.name) === name)) : []);
export const el1 = (el, ...path) => path.reduce((e, name) => (e ? e.kids.find((k) => typeof k === 'object' && local(k.name) === name) : undefined), el);
export const nameOf = (el) => local(el.name);
/** Attribute by local name, whatever its prefix. */
export function attr(el, name) {
  if (!el) return undefined;
  if (name in el.attrs) return el.attrs[name];
  for (const k in el.attrs) if (local(k) === name) return el.attrs[k];
  return undefined;
}
export function textOf(el) { return el ? el.kids.map((k) => (typeof k === 'string' ? k : textOf(k))).join('') : ''; }
/** Every descendant with this local name, in document order. */
export function find(el, name, out = []) {
  for (const k of el?.kids || []) if (typeof k === 'object') { if (local(k.name) === name) out.push(k); find(k, name, out); }
  return out;
}
export const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
