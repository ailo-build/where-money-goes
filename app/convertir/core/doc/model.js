// One shape for every text document. Readers build it, writers print it, so
// any format that can be read can become any format that can be written.
//
// doc    { title?, lang?, page?: { width, height, margin }, blocks: [], running? }    sizes in points
//        running { header?, footer?, first?: { header?, footer? }, top, bottom }  what every page says, and
//        how far from the edge. A run there with page: 'n' or 'of' is the page number or how many there are.
// block  { t: 'p', runs, align? }
//        { t: 'h', level: 1..6, runs, align?, look?: { size, b?, i?, color? } as its own document shows it }
//        { t: 'list', ordered, start, items: [ [block] ], marks? }    marks: what each item shows, when it isn't 1. 2. 3.
//        A break with page (and running) starts pages of another size: { t: 'break', page, running }
//        { t: 'chart', chart, width, height }   from a spreadsheet, for the formats that can draw it
//        { t: 'quote', blocks }   { t: 'code', text }   { t: 'hr' }   { t: 'break' }
//        { t: 'table', head: rows used as a heading, widths?: [], rows: [ [ cell ] ] }
//        { t: 'img', image: { bytes, type, width, height }, alt?, width?, height?, align? }
// cell   { blocks, colspan?, rowspan?, fill? }
// run    { text, b?, i?, u?, s?, code?, serif?, sup?, sub?, href?, color?, size? }  or  { br: true }  or  { image, alt }
export const p = (runs, extra) => ({ t: 'p', runs: typeof runs === 'string' ? [{ text: runs }] : runs, ...extra });
export const h = (level, runs) => ({ t: 'h', level, runs: typeof runs === 'string' ? [{ text: runs }] : runs });
export const runsText = (runs) => (runs || []).map((r) => (r.br ? '\n' : r.text ?? r.alt ?? '')).join('');

export function blockText(b) {
  switch (b.t) {
    case 'p': case 'h': return runsText(b.runs);
    case 'code': return b.text;
    case 'quote': return b.blocks.map(blockText).join('\n');
    case 'list': return b.items.map((it) => it.map(blockText).join('\n')).join('\n');
    case 'table': return b.rows.map((r) => r.map((c) => c.blocks.map(blockText).join(' ')).join('\t')).join('\n');
    default: return '';
  }
}

/** Is this the name of a letter with feet, as in books and contracts? */
export const isSerif = (name) => /times|(?<!sans[- ]?)serif|roman|garamond|georgia|cambria|constantia|palatino|antiqua|bookman|baskerville|caslon|bodoni|didot|minion|tinos|century(?!.?gothic)/i.test(name || '');
/** How a document shows a heading, apart from its words: those formats with their own headings leave it out. */
export const lookOf = (runs) => { const r = runs.find((x) => x.text?.trim()); return r?.size ? { look: { size: r.size, b: r.b, i: r.i, color: r.color } } : {}; };
const same = (a, b) => ['b', 'i', 'u', 's', 'code', 'serif', 'sup', 'sub', 'href', 'color', 'size', 'page', 'track', 'back'].every((k) => (a[k] || undefined) === (b[k] || undefined));
/** Join neighbours with the same style and drop empty ones. */
// What the Symbol and Wingdings letters draw, by their number.
const SYMBOLS = { 0xb7: '•', 0xa7: '▪', 0xe0: '→', 0xe8: '→', 0xfc: '\u2713', 0xfb: '✗', 0x6f: '□', 0xa8: '□', 0xfe: '\u2611', 0x4a: '☺', 0x28: '☎', 0x2a: '✉' };
export const symbol = (n) => SYMBOLS[n & 0xff] || '•';

export function tidyRuns(runs) {
  const out = [];
  for (let r of runs) {
    if (/[\uf020-\uf0ff]/.test(r.text || '')) r = { ...r, text: r.text.replace(/[\uf020-\uf0ff]/g, (c) => symbol(c.charCodeAt(0))) };
    if (r.br || r.image) { out.push(r); continue; }
    if (!r.text) continue;
    const last = out.at(-1);
    if (last && !last.br && !last.image && same(last, r)) last.text += r.text; else out.push({ ...r });
  }
  return out;
}

/** A chart in words, for what can't draw it: its title and its numbers. Those of a sheet are already there (known). */
export function chartWords({ chart, known }) {
  const said = (v) => (Number.isFinite(v) ? String(Number(v.toPrecision(12))) : ''), title = chart.title ? [{ t: 'p', runs: [{ text: chart.title, b: true }] }] : [];
  if (known) return title;
  const rows = [['', ...chart.series.map((s) => s.name)], ...chart.labels.map((l, k) => [l, ...chart.series.map((s) => said(s.values[k]))])];
  return [...title, { t: 'table', head: 1, rows: rows.map((r) => r.map((text) => ({ blocks: [{ t: 'p', runs: [{ text: String(text ?? '') }] }] }))) }];
}

export function docTitle(doc, fallback = '') {
  if (doc.title) return doc.title;
  const first = doc.blocks.find((b) => b.t === 'h');
  return (first ? runsText(first.runs) : '').trim() || fallback;
}

const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
/** 3 as '3', 'c', 'C', 'iii' or 'III'. */
export function numeral(n, kind) {
  if (/^i$/i.test(kind) && n > 0 && n < 4000) { let s = ''; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return kind === 'I' ? s.toUpperCase() : s; }
  if (/^a$/i.test(kind) && n > 0 && n < 781) { const s = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26)); return kind === 'A' ? s.toUpperCase() : s; }
  return String(n);
}
/** The marks of a list only when they say more than 1. 2. 3. */
export const ownMarks = (marks, start) => (marks.some((m, i) => m !== `${start + i}.`) ? { marks } : {});

/** Only links a reader can follow safely. */
export function safeHref(href) {
  const v = String(href || '').trim();
  return /^(https?:|mailto:|tel:|#)/i.test(v) ? v : '';
}
