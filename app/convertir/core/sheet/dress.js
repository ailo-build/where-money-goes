// What a sheet of Excel looks like on paper: letters, lines, sizes of rows and columns, and how it asks to be printed.
// sheet.dress = {
//   base: a style, cells: [ [style] ], cols: Map(column -> width), col: width of the rest, tall: [height], row: height of the rest,
//   fixed: Set of rows that keep their height, frozen: rows that stay in sight, rules: [ (x, y, cell) => what a condition adds ],
//   print: { size, flat, margin: [top, right, bottom, left], head, foot, pages: [wide, tall], scale, area, titles, grid, middle, breaks, header, footer } }
// style = { size, face: name of its letters, k: [plain, bold], serif, lead, u, s, side, up, wrap, shrink, indent, turn, sign, inks, lines: { left, top, right, bottom } }
//   Everything is measured in points. inks: colors that the number format asks for, by its parts.
import { els, el1, attr, textOf } from '../xml.js';
import { colIndex } from './model.js';
import { faceOf } from '../doc/faces.js';

export const LINES = { hair: { w: 0.25 }, thin: { w: 0.6 }, medium: { w: 1.4 }, thick: { w: 2.1 }, double: { w: 0.5, twice: true }, dotted: { w: 0.6, dash: [0.8, 1] }, dashed: { w: 0.6, dash: [2.5, 1.5] }, dashDot: { w: 0.6, dash: [3, 1.5, 1, 1.5] }, dashDotDot: { w: 0.6, dash: [3, 1.5, 1, 1.5, 1, 1.5] }, mediumDashed: { w: 1.4, dash: [4, 2] }, mediumDashDot: { w: 1.4, dash: [4, 2, 1.4, 2] }, mediumDashDotDot: { w: 1.4, dash: [4, 2, 1.4, 2] }, slantDashDot: { w: 1.4, dash: [4, 2] } };
const SIDES = { left: 'left', right: 'right', center: 'center', centerContinuous: 'across', justify: 'left', distributed: 'center', fill: 'left' };
const NAMED = { red: '#ff0000', blue: '#0000ff', green: '#00b050', black: '#000000', white: '#ffffff', yellow: '#ffff00', cyan: '#00ffff', magenta: '#ff00ff' };
export const SIZES = { 1: [612, 792], 3: [792, 1224], 4: [1224, 792], 5: [612, 1008], 7: [522, 756], 8: [841.89, 1190.55], 9: [595.28, 841.89], 11: [419.53, 595.28], 13: [515.91, 728.5] };
const yes = (el, k, usual = false) => { const v = attr(el, k); return v == null ? usual : /^(1|true)$/.test(v); };
const on = (f, k) => { const e = el1(f, k); return !!e && !/^(0|false|none)$/.test(attr(e, 'val') ?? '1'); };

/** The style of each kind of cell, with its number format to know its colors. */
export function excelStyles(st, color, codeOf) {
  const list = (a, b) => els(el1(st, a), b);
  const fonts = list('fonts', 'font').map((f) => { const face = attr(el1(f, 'name'), 'val') || 'Calibri', { serif, code, k, lead } = faceOf(face); return { face, size: Number(attr(el1(f, 'sz'), 'val')) || 11, k, lead, ...(serif ? { serif } : {}), ...(code ? { code } : {}), ...(on(f, 'u') ? { u: true } : {}), ...(on(f, 'strike') ? { s: true } : {}) }; });
  const borders = list('borders', 'border').map((b) => {
    const out = {};
    for (const [k, other] of [['left', 'start'], ['right', 'end'], ['top'], ['bottom']]) { const e = el1(b, k) || (other && el1(b, other)), how = LINES[attr(e, 'style')]; if (how) out[k] = { ...how, color: color(el1(e, 'color')) || '#000000' }; }
    return Object.keys(out).length ? out : null;
  });
  const plain = fonts[0] || { face: 'Calibri', size: 11, k: [0.9, 0.862], lead: 1.221 };
  const styles = list('cellXfs', 'xf').map((x) => {
    const a = el1(x, 'alignment'), code = codeOf(Number(attr(x, 'numFmtId')) || 0) || '', turn = Number(attr(a, 'textRotation')) || 0, lines = borders[Number(attr(x, 'borderId')) || 0], side = SIDES[attr(a, 'horizontal')], up = attr(a, 'vertical');
    const inks = code.split(';').map((p) => NAMED[/\[(\w+)\]/.exec(p)?.[1].toLowerCase()]);
    return {
      ...(fonts[Number(attr(x, 'fontId')) || 0] || plain), ...(lines ? { lines } : {}), ...(side ? { side } : {}), ...(up === 'top' || up === 'center' ? { up } : /justify|distributed/.test(up || '') ? { up: 'center' } : {}),
      ...(yes(a, 'wrapText') || attr(a, 'horizontal') === 'justify' ? { wrap: true } : {}), ...(yes(a, 'shrinkToFit') ? { shrink: true } : {}), ...(Number(attr(a, 'indent')) ? { indent: Number(attr(a, 'indent')) } : {}),
      ...(turn ? { turn: turn === 255 ? 90 : turn > 90 ? 90 - turn : turn } : {}), ...(/\* /.test(code) ? { sign: true } : {}), ...(inks.some(Boolean) ? { inks } : {}),
    };
  });
  /** What a condition puts on a cell. */
  const extra = list('dxfs', 'dxf').map((d) => { const f = el1(d, 'font'), p = el1(d, 'fill', 'patternFill'), fill = p && attr(p, 'patternType') !== 'none' && (color(el1(p, 'bgColor')) || color(el1(p, 'fgColor'))), ink = f && color(el1(f, 'color')); return { ...(fill ? { fill } : {}), ...(ink ? { color: ink } : {}), ...(f && on(f, 'b') ? { b: true } : {}), ...(f && on(f, 'i') ? { i: true } : {}), ...(f && on(f, 'strike') ? { s: true } : {}) }; });
  // A column is as wide as so many digits of the usual letter.
  return { styles, base: plain, digit: Math.max(4, Math.floor(plain.size * 0.7416 * plain.k[0])), extra };
}

/** A date as Excel counts it. */
const days = (v) => Date.parse(v.includes('T') ? `${v}Z` : `${v}T00:00:00Z`) / 86400000 + 25569;
const area = (ref) => { const [a, b = a] = ref.replace(/\$/g, '').split(':'), row = (s) => parseInt(s.replace(/\D/g, ''), 10) - 1; return [/[A-Z]/i.test(a) ? colIndex(a) : 0, /\d/.test(a) ? row(a) : 0, /[A-Z]/i.test(b) ? colIndex(b) : Infinity, /\d/.test(b) ? row(b) : Infinity]; };

/** Sizes and how to print one sheet. `names` holds the names of the book that belong to it. */
export function excelSheet(root, { base, digit }, names) {
  const fmt = el1(root, 'sheetFormatPr'), pt = 0.75, cols = new Map(), wide = (n) => Math.round(n * digit) * pt;
  for (const c of els(el1(root, 'cols'), 'col')) if (attr(c, 'width') != null) for (let i = Number(attr(c, 'min')); i <= Math.min(Number(attr(c, 'max')), 2000); i++) cols.set(i - 1, wide(Number(attr(c, 'width'))));
  const own = Number(attr(fmt, 'defaultColWidth')), col = own ? wide(own) : Math.ceil(((Number(attr(fmt, 'baseColWidth')) || 8) * digit + 5) / 8) * 8 * pt;
  const m = el1(root, 'pageMargins'), inch = (k, d) => (Number(attr(m, k) ?? d) || 0) * 72, set = el1(root, 'pageSetup'), opts = el1(root, 'printOptions'), hf = el1(root, 'headerFooter'), says = (k) => { const e = el1(hf, k); return e ? textOf(e) : ''; };
  const pane = el1(root, 'sheetViews', 'sheetView', 'pane'), fit = yes(el1(root, 'sheetPr', 'pageSetUpPr'), 'fitToPage'), print = {
    size: SIZES[Number(attr(set, 'paperSize'))], flat: attr(set, 'orientation') ? attr(set, 'orientation') === 'landscape' : undefined, margin: [inch('top', 0.75), inch('right', 0.7), inch('bottom', 0.75), inch('left', 0.7)], head: inch('header', 0.3), foot: inch('footer', 0.3),
    ...(fit ? { pages: [Number(attr(set, 'fitToWidth') ?? 1), Number(attr(set, 'fitToHeight') ?? 1)] } : {}), scale: (Number(attr(set, 'scale')) || 100) / 100, grid: yes(opts, 'gridLines'), middle: yes(opts, 'horizontalCentered'),
    breaks: new Set(els(el1(root, 'rowBreaks'), 'brk').map((b) => Number(attr(b, 'id')))), header: says('oddHeader'), footer: says('oddFooter'),
  };
  const refs = (s) => s.match(/(?:'(?:[^']|'')+'|[^,'!]+)!([^,]+)/g)?.map((r) => r.slice(r.lastIndexOf('!') + 1)) || [];
  const [printed] = refs(names.Print_Area || ''), again = refs(names.Print_Titles || '').find((r) => /^\$?\d+:\$?\d+$/.test(r));
  if (printed && !/#REF/.test(printed)) print.area = area(printed);
  if (again) { const [, a, , b] = area(again); if (b - a < 12) print.titles = [a, b]; }
  return { base, cells: [], cols, col, tall: [], row: Number(attr(fmt, 'defaultRowHeight')) || 0, fixed: new Set(), frozen: attr(pane, 'state')?.startsWith('frozen') ? Number(attr(pane, 'ySplit')) || 0 : 0, print, rules: [] };
}

const between = (a, b, t) => `#${[1, 3, 5].map((k) => Math.round(parseInt(a.slice(k, k + 2), 16) * (1 - t) + parseInt(b.slice(k, k + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** Conditional formats. `run(src, step)` works a formula out as seen from a cell that is `step` away. */
export function excelRules(root, extra, color, rows, run) {
  const found = [];
  for (const group of els(root, 'conditionalFormatting')) {
    const areas = (attr(group, 'sqref') || '').split(/\s+/).filter(Boolean).map(area);
    if (!areas.length) continue;
    const [x0, y0] = areas[0], inside = (x, y) => areas.some((a) => x >= a[0] && y >= a[1] && x <= a[2] && y <= a[3]);
    let all = null;
    const each = () => { if (!all) { all = []; for (const a of areas) for (let y = a[1]; y <= Math.min(a[3], rows.length - 1); y++) for (let x = a[0]; x <= Math.min(a[2], rows[y].length - 1); x++) if (rows[y][x]) all.push(rows[y][x]); } return all; };
    let sorted = null;
    const numbers = () => (sorted ||= each().filter((c) => c.t === 'n').map((c) => c.v).sort((a, b) => a - b));
    /** The number that a scale names: the least, a part of the way, a formula… */
    const mark = (v) => {
      const list = numbers(), lo = list[0], hi = list.at(-1), n = Number(attr(v, 'val'));
      switch (attr(v, 'type')) {
        case 'min': return lo;
        case 'max': return hi;
        case 'autoMin': return Math.min(0, lo);
        case 'autoMax': return Math.max(0, hi);
        case 'percent': return lo + ((hi - lo) * n) / 100;
        case 'percentile': { const at = ((list.length - 1) * n) / 100, i = Math.floor(at); return list[i] + ((list[i + 1] ?? list[i]) - list[i]) * (at - i); }
        default: return Number.isFinite(n) ? n : Number(run(attr(v, 'val') || '', { dx: 0, dy: 0 }));
      }
    };
    for (const r of els(group, 'cfRule')) {
      const kind = attr(r, 'type'), look = extra[Number(attr(r, 'dxfId'))], srcs = els(r, 'formula').map((f) => textOf(f).trim()), op = attr(r, 'operator'), word = (attr(r, 'text') || '').toLowerCase();
      const value = (i, x, y) => { const s = srcs[i] || ''; return /^-?[\d.]+$/.test(s) ? Number(s) : /^"[^"]*"$/.test(s) ? s.slice(1, -1) : run(s, { dx: x - x0, dy: y - y0 }); };
      const rank = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : typeof a === typeof b ? String(a).toLowerCase().localeCompare(String(b).toLowerCase()) : NaN);
      let test = null;
      if (kind === 'cellIs') test = (c, x, y) => {
        if (!c) return false;
        const v = c.t === 'd' ? days(c.v) : c.v, a = rank(v, value(0, x, y)), b = /etween$/.test(op) ? rank(v, value(1, x, y)) : 0;
        return { equal: a === 0, notEqual: a !== 0, greaterThan: a > 0, lessThan: a < 0, greaterThanOrEqual: a >= 0, lessThanOrEqual: a <= 0, between: a >= 0 && b <= 0, notBetween: a < 0 || b > 0 }[op];
      };
      else if (kind === 'expression') test = (c, x, y) => { const v = value(0, x, y); return v === true || (typeof v === 'number' && v !== 0); };
      else if (/^(containsText|notContainsText|beginsWith|endsWith)$/.test(kind) && word) test = (c) => { const s = String(c?.v ?? '').toLowerCase(); return { containsText: s.includes(word), notContainsText: !s.includes(word), beginsWith: s.startsWith(word), endsWith: s.endsWith(word) }[kind]; };
      else if (kind === 'containsBlanks' || kind === 'notContainsBlanks') test = (c) => (!c || String(c.v).trim() === '') === (kind === 'containsBlanks');
      else if (kind === 'duplicateValues' || kind === 'uniqueValues') { let seen; test = (c) => { if (!c) return false; if (!seen) { seen = new Map(); for (const k of each()) seen.set(String(k.v).toLowerCase(), (seen.get(String(k.v).toLowerCase()) || 0) + 1); } return (seen.get(String(c.v).toLowerCase()) > 1) === (kind === 'duplicateValues'); }; } else if (kind === 'top10') { const low = yes(r, 'bottom'), n = Number(attr(r, 'rank')) || 10; test = (c) => { const l = numbers(), k = Math.max(1, Math.min(l.length, yes(r, 'percent') ? Math.floor((l.length * n) / 100) : n)); return c?.t === 'n' && (low ? c.v <= l[k - 1] : c.v >= l[l.length - k]); }; } else if (kind === 'aboveAverage') { const over = yes(r, 'aboveAverage', true), same = yes(r, 'equalAverage'); let mean; test = (c) => { mean ??= numbers().reduce((a, v) => a + v, 0) / (numbers().length || 1); return c?.t === 'n' && ((over ? c.v > mean : c.v < mean) || (same && c.v === mean)); }; }
      let paint = null;
      if (test && look) paint = (c, x, y) => (test(c, x, y) ? look : null);
      else if (kind === 'colorScale') {
        const s = el1(r, 'colorScale'), inks = els(s, 'color').map((c) => color(c) || '#ffffff'); let at;
        paint = (c) => { if (c?.t !== 'n') return null; at ||= els(s, 'cfvo').map(mark); let i = 0; while (i < at.length - 2 && c.v > at[i + 1]) i++; const t = Math.max(0, Math.min(1, (c.v - at[i]) / (at[i + 1] - at[i] || 1))); return { fill: between(inks[i], inks[i + 1] || inks[i], t) }; };
      } else if (kind === 'dataBar') {
        const s = el1(r, 'dataBar'), ink = between(color(el1(s, 'color')) || '#638ec6', '#ffffff', 0.4); let at;
        paint = (c) => { if (c?.t !== 'n') return null; at ||= els(s, 'cfvo').map(mark); return { bar: { part: Math.max(0, Math.min(1, (c.v - at[0]) / (at[1] - at[0] || 1))), color: ink }, ...(yes(s, 'showValue', true) ? {} : { mute: true }) }; };
      }
      if (paint) found.push({ first: Number(attr(r, 'priority')) || 0, stop: yes(r, 'stopIfTrue'), inside, paint });
    }
  }
  return found.sort((a, b) => a.first - b.first);
}
/** What the conditions add to a cell: the first one that says something wins. */
export function underRules(rules, c, x, y) {
  let out = null;
  for (const r of rules) { if (!r.inside(x, y)) continue; const add = r.paint(c, x, y); if (add) { out = { ...add, ...out }; if (r.stop) break; } }
  return out;
}
