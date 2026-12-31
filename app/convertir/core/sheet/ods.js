// OpenDocument spreadsheets (.ods) in and out.
import { unzip, zip } from '../zip.js';
import { parseXml, find, els, el1, attr, textOf, nameOf, escapeXml as esc, xmlHead } from '../xml.js';
import { trimSheet, colIndex, shownText, widthOf, numberFormat, dateFormat } from './model.js';
import { tidyLook } from './looks.js';
import { wornBy, reachOf } from './worn.js';
import { faceOf } from '../doc/faces.js';
import { Fail } from '../fail.js';
import { extOf } from './floating.js';
import { odLength } from '../doc/read-odt.js';
import { odsBoxes, odsBoxXml } from './boxes.js';
import { pictureOf } from '../metafile.js';
import { readOdfChart } from '../slides/read-odf-chart.js';

export function readOds(bytes) {
  const files = unzip(bytes);
  if (!files['content.xml']) throw new Fail('DAMAGED');
  const main = parseXml(files['content.xml']), book = el1(main, 'body', 'spreadsheet');
  if (!book) throw new Fail('DAMAGED');
  const unseen = new Set(find(main, 'style').filter((s) => attr(el1(s, 'table-properties'), 'display') === 'false').map((s) => attr(s, 'name')));
  const lookOf = cellLooks([files['styles.xml'] && parseXml(files['styles.xml']), main].filter(Boolean));
  const codeOf = cellCodes([files['styles.xml'] && parseXml(files['styles.xml']), main].filter(Boolean));
  const roots = [files['styles.xml'] && parseXml(files['styles.xml']), main].filter(Boolean), sized = (family, el, key) => new Map(find(main, 'style').filter((s) => attr(s, 'family') === family).map((s) => [attr(s, 'name'), odLength(attr(el1(s, el), key))])), columnOf = sized('table-column', 'table-column-properties', 'column-width');
  const fixed = new Set(find(main, 'style').filter((s) => attr(el1(s, 'table-row-properties'), 'use-optimal-row-height') === 'false').map((s) => attr(s, 'name')));
  /** The paper of a sheet: its style names a master page, and that one a layout. */
  const paperOf = (t) => {
    const named = attr(find(main, 'style').find((s) => attr(s, 'name') === attr(t, 'style-name')), 'master-page-name'), all = roots.flatMap((r) => find(r, 'master-page')), master = all.find((m) => attr(m, 'name') === named) || all[0];
    const p = el1(roots.flatMap((r) => find(r, 'page-layout')).find((l) => attr(l, 'name') === attr(master, 'page-layout-name')), 'page-layout-properties'), len = (k, d) => odLength(attr(p, k)) ?? odLength(attr(p, 'margin')) ?? d, w = odLength(attr(p, 'page-width')), h = odLength(attr(p, 'page-height'));
    const to = (k) => (attr(p, k) === undefined ? undefined : Number(attr(p, k)) || 0), across = to('scale-to-X'), down = to('scale-to-Y'), printed = /\.\$?([A-Z]+)\$?(\d+):[^:]*?\.\$?([A-Z]+)\$?(\d+)/.exec(attr(t, 'print-ranges') || '');
    return { ...(w && h ? { size: [Math.min(w, h), Math.max(w, h)], flat: w > h } : attr(p, 'print-orientation') ? { flat: attr(p, 'print-orientation') === 'landscape' } : {}), margin: [len('margin-top', 54), len('margin-right', 50), len('margin-bottom', 54), len('margin-left', 50)], scale: parseFloat(attr(p, 'scale-to')) / 100 || 1, ...(across !== undefined || down !== undefined ? { pages: [across ?? 0, down ?? 0] } : {}), grid: /grid/.test(attr(p, 'print') || ''), middle: /horizontal|both/.test(attr(p, 'table-centering') || ''), ...(printed ? { area: [colIndex(printed[1]), printed[2] - 1, colIndex(printed[3]), printed[4] - 1] } : {}) };
  };
  const tall = new Map(find(main, 'style').filter((s) => attr(s, 'family') === 'table-row').map((s) => [attr(s, 'name'), odLength(attr(el1(s, 'table-row-properties'), 'row-height'))]));
  /** A picture or a chart over the cells. */
  const floats = (el, row, col) => find(el, 'frame').slice(0, 200).flatMap((k) => {
    const width = odLength(attr(k, 'width')), height = odLength(attr(k, 'height')), at = (x) => (attr(x, 'href') || '').replace(/^\.\//, ''), inside = files[`${at(el1(k, 'object'))}/content.xml`];
    if (!(width > 4 && height > 4)) return [];
    try { const chart = inside && readOdfChart(parseXml(inside)); if (chart) return [{ t: 'chart', row, col, width, height, chart }]; } catch { /* its picture is left */ }
    const image = els(k, 'image').map((i) => files[at(i)] && pictureOf(files[at(i)])).find(Boolean);
    return image ? [{ t: 'img', row, col, width, height, image, alt: textOf(el1(k, 'desc')) || textOf(el1(k, 'title')) || '' }] : [];
  });
  const boxesOf = odsBoxes(roots);
  const sheets = els(book, 'table').map((t) => {
    const extras = [], heights = [], dress = { base: lookOf('Default')?.style || lookOf.plain, cells: [], cols: new Map(), col: 64, tall: heights, row: 12.8, fixed: new Set(), frozen: 0, print: paperOf(t), rules: [] };
    const rows = [], merges = [], looks = [], usual = [], hiddenRows = new Set(), hiddenCols = new Set(), away = (el) => /collapse|filter/.test(attr(el, 'visibility') || '');
    let col = 0;
    const columns = (el) => { for (const c of els(el)) { if (/^table-(header-columns|columns|column-group)$/.test(nameOf(c))) columns(c); if (nameOf(c) !== 'table-column') continue; const k = Number(attr(c, 'number-columns-repeated')) || 1, wide = columnOf.get(attr(c, 'style-name')), dflt = attr(c, 'default-cell-style-name'); if (dflt) for (let i = col; i < Math.min(col + k, 2000); i++) usual[i] = dflt; if (wide) for (let i = col; i < Math.min(col + k, 2000); i++) dress.cols.set(i, wide); if (away(c)) for (let i = col; i < Math.min(col + k, 2000); i++) hiddenCols.add(i); col += k; } };
    columns(t);
    const walk = (el) => {
      for (const r of els(el)) {
        if (['table-header-rows', 'table-rows', 'table-row-group'].includes(nameOf(r))) { walk(r); continue; }
        if (nameOf(r) !== 'table-row') continue;
        const row = [], seen = [], worn = [];
        for (const c of els(r)) {
          if (!/table-cell$/.test(nameOf(c))) continue;
          const times = Number(attr(c, 'number-columns-repeated')) || 1;
          if (extras.length < 200) extras.push(...floats(c, rows.length, row.length), ...boxesOf(c).map((e) => ({ ...e, row: rows.length, col: row.length })));
          const v = value(c), named = attr(c, 'style-name') ?? attr(r, 'default-cell-style-name'), code = v && (v.t === 'n' || v.t === 'd') && codeOf(named ?? usual[row.length]);
          if (code) v.f = code;
          const cs = Number(attr(c, 'number-columns-spanned')) || 1, rs = Number(attr(c, 'number-rows-spanned')) || 1;
          if (cs > 1 || rs > 1) merges.push([row.length, rows.length, row.length + cs - 1, rows.length + rs - 1]);
          // Empty cells are repeated up to the edge of the sheet: don't write them all.
          for (let i = 0; i < (v ? Math.min(times, 2000) : Math.min(times, 300)); i++) {
            const look = lookOf(named ?? usual[row.length]);
            if (look?.look) seen[row.length] = look.look;
            if (look && (v || look.style.lines)) worn[row.length] = look.style;
            row.push(v && look?.b ? { ...v, b: true } : v);
          }
        }
        const filled = row.some(Boolean);
        const times = Math.min(Number(attr(r, 'number-rows-repeated')) || 1, filled ? 5000 : 1000);
        for (let i = 0; i < times; i++) { if (away(r)) hiddenRows.add(rows.length); if (seen.length) looks[rows.length] = seen; if (worn.length) dress.cells[rows.length] = worn; if (fixed.has(attr(r, 'style-name'))) dress.fixed.add(rows.length); heights[rows.length] = away(r) ? 0 : tall.get(attr(r, 'style-name')) ?? 12.8; rows.push(row); }
      }
    };
    walk(t);
    // Those that hang from the sheet and not from a cell say how far down they are.
    const under = (y) => { let row = 0; while (row < 5000 && y > (heights[row] ?? 12.8) - 0.5) { y -= heights[row] ?? 12.8; row++; } return [row, y]; };
    for (const k of find(el1(t, 'shapes'), 'frame').slice(0, 200)) extras.push(...floats({ kids: [k] }, under(odLength(attr(k, 'y')) || 0)[0], Math.max(0, Math.round((odLength(attr(k, 'x')) || 0) / 64))));
    for (const e of boxesOf(el1(t, 'shapes') || { kids: [] }).slice(0, 200)) { let [row, dy] = under(e.dy), x = e.dx, at = 0; while (at < 500 && x >= (dress.cols.get(at) ?? 64) - 0.5) x -= dress.cols.get(at++) ?? 64; extras.push({ ...e, row, col: at, dx: Math.max(0, x), dy: Math.max(0, dy) }); }
    extras.sort((a, b) => a.row - b.row);
    return trimSheet({ ...(extras.length ? { extras } : {}), name: attr(t, 'name') || 'Sheet', rows, merges, dress, ...(looks.length ? { looks } : {}), ...(unseen.has(attr(t, 'style-name')) ? { hidden: true } : {}), ...(hiddenRows.size ? { hiddenRows } : {}), ...(hiddenCols.size ? { hiddenCols } : {}) });
  });
  if (!sheets.length) throw new Fail('EMPTY');
  return { sheets };
}
/** How each style of cell shows its numbers and dates, in the way of Excel: `$`#,##0.00;-`$`#,##0.00 */
function cellCodes(roots) {
  const cells = new Map(), formats = new Map(), done = new Map();
  for (const root of roots) for (const s of find(root, 'style')) if (attr(s, 'family') === 'table-cell') cells.set(attr(s, 'name'), s);
  for (const root of roots) for (const kind of ['number', 'currency', 'percentage', 'date', 'time', 'text']) for (const s of find(root, `${kind}-style`)) formats.set(attr(s, 'name'), s);
  const quoted = (t) => (/^[-\s$(),/:.%]*$/.test(t) ? t : `"${t.replace(/"/g, '')}"`), long = (e, one) => (attr(e, 'style') === 'long' ? one + one : one);
  const one = (s) => {
    const clock = /date|time/.test(nameOf(s));
    let out = '', fine = true;
    for (const e of els(s)) {
      const k = nameOf(e);
      if (k === 'text') out += quoted(textOf(e));
      else if (k === 'currency-symbol') out += quoted(textOf(e) || '$');
      else if (k === 'number') { const n = Number(attr(e, 'min-integer-digits') ?? 1), d = Number(attr(e, 'decimal-places')) || 0, least = Number(attr(e, 'min-decimal-places') ?? d); out += `${attr(e, 'grouping') === 'true' ? `#,##${n > 1 ? '0'.repeat(n).slice(0, 9) : n ? '0' : '#'}` : Number(attr(e, 'max-blank-integer-digits')) ? '?'.repeat(Math.min(9, Number(attr(e, 'max-blank-integer-digits')))) : '0'.repeat(Math.min(n, 15)) || '#'}${d ? `.${'0'.repeat(Math.min(least, d))}${'#'.repeat(Math.max(0, d - least))}` : ''}${','.repeat(Math.round(Math.log10(Number(attr(e, 'display-factor')) || 1) / 3))}`; } else if (clock && k === 'day') out += long(e, 'd'); else if (clock && k === 'month') out += attr(e, 'textual') === 'true' ? (attr(e, 'style') === 'long' ? 'mmmm' : 'mmm') : long(e, 'm'); else if (clock && k === 'year') out += attr(e, 'style') === 'long' ? 'yyyy' : 'yy'; else if (clock && k === 'hours') out += long(e, 'h'); else if (clock && k === 'minutes') out += long(e, 'm'); else if (clock && k === 'seconds') out += long(e, 's'); else if (clock && k === 'am-pm') out += 'AM/PM'; else if (clock && k === 'day-of-week') out += attr(e, 'style') === 'long' ? 'dddd' : 'ddd'; else if (k === 'fill-character') out += `*${textOf(e) || ' '}`; else if (k !== 'text-properties' && k !== 'map' && k !== 'text-content') fine = false;
    }
    return fine ? out : null;
  };
  const codeOf = (name) => {
    const s = formats.get(name);
    if (!s) return null;
    const own = one(s), maps = els(s, 'map').map((m) => [(attr(m, 'condition') || '').replace(/\s/g, ''), formats.get(attr(m, 'apply-style-name'))]).filter(([, f]) => f);
    if (!maps.length || own == null) return nameOf(s) === 'text-style' ? null : own;
    // The style itself is for negatives, and the others say when.
    const plus = maps.find(([c]) => /^value\(\)>=?0(\.0+)?$/.test(c)), zero = maps.find(([c]) => /^value\(\)=0(\.0+)?$/.test(c)), up = plus && one(plus[1]), none = zero && one(zero[1]), under = maps.find(([c]) => /^value\(\)<0(\.0+)?$/.test(c)), low = under ? one(under[1]) : own;
    if (up == null || low == null) return nameOf(s) === 'text-style' ? null : own;
    if (under) return `${up};${low}${none != null ? `;${none}` : ''}`;
    return up === own.replace('-', '') && !zero && own.startsWith('-') ? up : `${up};${own}${none != null ? `;${none}` : ''}`;
  };
  return (name) => {
    if (!name) return null;
    if (!done.has(name)) { let s = cells.get(name), code = null; for (let k = 0; s && k < 9; k++) { const f = attr(s, 'data-style-name'); if (f) { code = codeOf(f); break; } s = cells.get(attr(s, 'parent-style-name')); } done.set(name, /^(General|0|yyyy-mm-dd)?$/.test(code || '') ? null : code); }
    return done.get(name);
  };
}
/** The look that each style of cell gives, with what it takes from the one it comes from. */
function cellLooks(roots) {
  const styles = new Map(), done = new Map(), side = { start: 'left', left: 'left', center: 'center', end: 'right', right: 'right' };
  for (const root of roots) for (const s of find(root, 'style')) if (attr(s, 'family') === 'table-cell') styles.set(attr(s, 'name'), s);
  const fonts = new Map(roots.flatMap((r) => find(r, 'font-face')).map((f) => [attr(f, 'name'), (attr(f, 'font-family') || '').replace(/'/g, '')]));
  /** A line: "0.74pt solid #999999". */
  const line = (v) => { if (v === undefined) return undefined; const m = /([\d.]+)(pt|cm|in|mm|px)?\s+([\w-]+)\s+(#\w{6})/.exec(v); return !m || m[3] === 'none' ? null : { w: /double/.test(m[3]) ? 0.5 : Math.max(0.25, Math.min(3, odLength(m[1] + (m[2] || 'pt')) * 0.85)), color: m[4], ...(/double/.test(m[3]) ? { twice: true } : /dash/.test(m[3]) ? { dash: [2.5, 1.5] } : m[3] === 'dotted' ? { dash: [0.8, 1] } : {}) }; };
  const dressed = (s, p) => {
    const c = el1(s, 'table-cell-properties'), a = el1(s, 'paragraph-properties'), around = line(attr(c, 'border')), under = attr(p, 'text-underline-style'), cut = attr(p, 'text-line-through-style'), up = attr(c, 'vertical-align'), turn = attr(c, 'rotation-angle');
    return given({ size: odLength(attr(p, 'font-size')), font: fonts.get(attr(p, 'font-name')) || attr(p, 'font-family'), u: under && under !== 'none', s: cut && cut !== 'none', up: up && { top: 'top', middle: 'center', bottom: 'bottom' }[up], wrap: attr(c, 'wrap-option') && attr(c, 'wrap-option') === 'wrap', shrink: attr(c, 'shrink-to-fit') === 'true' || undefined, turn: turn === undefined ? undefined : ((Number(turn) + 180) % 360) - 180, inset: odLength(attr(a, 'margin-left')),
      ...Object.fromEntries(['left', 'top', 'right', 'bottom'].map((k) => [`line-${k}`, line(attr(c, `border-${k}`)) ?? around])) });
  };
  const styleOf = (a) => {
    const { serif, code, k, lead } = faceOf(a.font || 'Liberation Sans'), lines = Object.fromEntries(['left', 'top', 'right', 'bottom'].map((q) => [q, a[`line-${q}`]]).filter(([, v]) => v));
    return { face: a.font || 'Liberation Sans', size: a.size || 10, k, lead, ...(serif ? { serif } : {}), ...(code ? { code } : {}), ...given({ u: a.u || undefined, s: a.s || undefined, side: a.align, up: a.up === 'bottom' ? undefined : a.up, wrap: a.wrap || undefined, shrink: a.shrink, turn: a.turn || undefined, indent: a.inset ? a.inset / 6.75 : undefined }), ...(Object.keys(lines).length ? { lines } : {}) };
  };
  const hue = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : undefined), given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const all = (name, deep = 0) => {
    const s = styles.get(name);
    if (!s || deep > 9) return {};
    const p = el1(s, 'text-properties'), back = attr(el1(s, 'table-cell-properties'), 'background-color'), slant = attr(p, 'font-style'), weight = attr(p, 'font-weight');
    return { ...all(attr(s, 'parent-style-name'), deep + 1), ...given({ fill: back === 'transparent' ? '#ffffff' : hue(back), color: attr(p, 'use-window-font-color') === 'true' ? '#000000' : hue(attr(p, 'color')), i: slant && slant !== 'normal', b: weight && (weight === 'bold' || Number(weight) > 500), align: side[attr(el1(s, 'paragraph-properties'), 'text-align')] }), ...dressed(s, p) };
  };
  const look = (name) => {
    if (!name) return undefined;
    if (!done.has(name)) { const a = all(name); done.set(name, { look: tidyLook(a), b: !!a.b, style: styleOf(a) }); }
    return done.get(name);
  };
  look.plain = styleOf({});
  return look;
}
function value(c) {
  const t = c.attrs['office:value-type'] ?? attr(c, 'value-type');
  const text = els(c, 'p').map(textOf).join('\n');
  if (!t) return text ? { v: text, t: 's' } : null;
  if (t === 'float' || t === 'currency' || t === 'percentage') return { v: Number(attr(c, 'value')), t: 'n', ...(t === 'percentage' ? { f: '0.00%' } : {}), ...(text ? { shown: text } : {}) };
  if (t === 'date') return { v: (attr(c, 'date-value') || '').replace(/\.\d+$/, ''), t: 'd', ...(text ? { shown: text } : {}) };
  if (t === 'boolean') return { v: attr(c, 'boolean-value') === 'true', t: 'b' };
  return { v: attr(c, 'string-value') || text, t: 's' };
}
export function writeOds(book) {
  // One style for each number or date format in use.
  const own = new Map();
  const styleOf = (c) => {
    const key = `${c.t}${c.f || ''}`;
    if (!own.has(key)) { const xml = c.f ? (c.t === 'n' ? numberStyle : dateStyle)(c.f, `F${own.size + 1}`) : ''; own.set(key, xml ? { name: `f${own.size + 1}`, data: `F${own.size + 1}`, xml } : null); }
    return own.get(key)?.name;
  };
  // And one for each look, on top of the format of its number.
  const dressed = new Map(), sized = new Map(), faces = new Set(), base = book.sheets.find((s) => s.dress)?.dress.base, pt = (v) => `${Math.round(v * 100) / 100}pt`;
  /** A width of column or a height of row, once each. */
  const sizeOf = (family, v, own) => { const key = `${family}${pt(v)}${own ? 1 : 0}`; if (!sized.has(key)) { const name = `${family === 'column' ? 'co' : 'ro'}${sized.size + 1}`; sized.set(key, { name, xml: `<style:style style:name="${name}" style:family="table-${family}"><style:table-${family}-properties ${family === 'column' ? `style:column-width="${pt(v)}"` : `style:row-height="${pt(v)}" style:use-optimal-row-height="${!own}"`}/></style:style>` }); } return sized.get(key).name; };
  const line = (l) => `${pt(l.twice ? 1.5 : l.w <= 1 ? 0.75 : l.w)} ${l.twice ? 'double' : l.dash ? (l.dash[0] < 1 ? 'dotted' : 'dashed') : 'solid'} ${l.color}`;
  const dress = (data, look) => {
    if (!look) return data;
    const key = JSON.stringify([data, look]);
    if (!dressed.has(key)) {
      const { b, i, u, s, size, face, fill, color, align, up, wrap, shrink, indent, turn, lines } = look, code = { da: 'N1', dt: 'N2' }[data] || [...own.values()].find((k) => k?.name === data)?.data;
      if (face) faces.add(face);
      const box = `${fill ? ` fo:background-color="${esc(fill)}"` : ''}${up ? ` style:vertical-align="${up === 'center' ? 'middle' : up}"` : ''}${wrap ? ' fo:wrap-option="wrap"' : ''}${shrink ? ' style:shrink-to-fit="true"' : ''}${turn ? ` style:rotation-angle="${(turn + 360) % 360}"` : ''}${lines ? Object.entries(lines).map(([k, l]) => ` fo:border-${k}="${line(l)}"${l.twice ? ` style:border-line-width-${k}="0.5pt 0.5pt 0.5pt"` : ''}`).join('') : ''}`;
      dressed.set(key, { name: `c${dressed.size + 1}`, xml: `<style:style style:name="c${dressed.size + 1}" style:family="table-cell"${base ? ' style:parent-style-name="Default"' : ''}${code ? ` style:data-style-name="${code}"` : ''}>${box ? `<style:table-cell-properties${box}/>` : ''}${align || indent ? `<style:paragraph-properties${align ? ` fo:text-align="${{ left: 'start', center: 'center', centerContinuous: 'center', right: 'end' }[align]}"` : ' fo:text-align="start"'}${indent ? ` fo:margin-left="${pt(indent * 6.75)}"` : ''}/>` : ''}${b || color || i || u || s || size || face ? `<style:text-properties${face ? ` style:font-name="${esc(face)}"` : ''}${size ? ` fo:font-size="${pt(size)}"` : ''}${u ? ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"' : ''}${s ? ' style:text-line-through-style="solid"' : ''}${color ? ` fo:color="${esc(color)}"` : ''}${b ? ' fo:font-weight="bold"' : ''}${i ? ' fo:font-style="italic"' : ''}/>` : ''}</style:style>` });
    }
    return dressed.get(key).name;
  };
  const cell = (c, span, look) => {
    if (span === 'covered') return '<table:covered-table-cell/>';
    const sp = span ? ` table:number-columns-spanned="${span[0]}" table:number-rows-spanned="${span[1]}"` : '';
    const style = (data) => { const k = dress(data, look); return k ? ` table:style-name="${k}"` : ''; };
    if (!c || c.v == null || c.v === '') return `<table:table-cell${sp}${style()}/>`;
    const p = `<text:p>${esc(shownText(c)).replace(/\n/g, '</text:p><text:p>')}</text:p>`;
    const st = c.t === 'n' || c.t === 'd' ? styleOf(c) : null;
    if (c.t === 'n') return `<table:table-cell${sp}${style(st)} office:value-type="${st && /%/.test(c.f) ? 'percentage' : 'float'}" office:value="${c.v}">${p}</table:table-cell>`;
    if (c.t === 'd') return `<table:table-cell${sp}${style(st || (/T/.test(c.v) ? 'dt' : 'da'))} office:value-type="date" office:date-value="${esc(c.v)}">${p}</table:table-cell>`;
    if (c.t === 'b') return `<table:table-cell${sp}${style()} office:value-type="boolean" office:boolean-value="${!!c.v}"/>`;
    return `<table:table-cell${sp}${style()} office:value-type="string">${p}</table:table-cell>`;
  };
  // What floats hangs from its sheet, at the height of its row.
  /** Where a box begins, from the corner of its sheet. */
  const cornerOf = (s, e) => { const d = s.dress; let x = e.dx || 0, y = e.dy || 0; for (let i = 0; i < Math.min(e.col || 0, 2000); i++) x += s.hiddenCols?.has(i) ? 0 : d?.cols.get(i) ?? d?.col ?? 64; for (let i = 0; i < Math.min(e.row || 0, 5000); i++) y += s.hiddenRows?.has(i) ? 0 : d?.tall[i] ?? 12.8; return [x, y]; };
  const pictures = {}, boxStyles = new Map(), hanging = (s) => { const list = (s.extras || []).filter((e) => e.t === 'box' || (e.t === 'img' && extOf(e.image.type))).slice(0, 500).map((e) => { if (e.t === 'box') return odsBoxXml(e, ...cornerOf(s, e), boxStyles); const path = `Pictures/${Object.keys(pictures).length + 1}.${extOf(e.image.type)}`, at = (v) => `${v.toFixed(2)}pt`; pictures[path] = e.image; return `<draw:frame svg:width="${at(e.width)}" svg:height="${at(e.height)}" svg:x="${at((e.col ?? (s.rows.length ? widthOf(s) + 1 : 0)) * 64)}" svg:y="${at((e.row || 0) * 12.8)}"><draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${e.alt ? `<svg:desc>${esc(e.alt)}</svg:desc>` : ''}</draw:frame>`; }); return list.length ? `<table:shapes>${list.join('')}</table:shapes>` : ''; };
  const papers = [], paperOf = (p) => {
    if (!p?.margin) return '';
    const [w, h] = p.size || [612, 792], n = papers.length + 1;
    papers.push([`<style:page-layout style:name="pm${n}"><style:page-layout-properties fo:page-width="${pt(p.flat ? h : w)}" fo:page-height="${pt(p.flat ? w : h)}" style:print-orientation="${p.flat ? 'landscape' : 'portrait'}"${['top', 'right', 'bottom', 'left'].map((k, i) => ` fo:margin-${k}="${pt(p.margin[i])}"`).join('')}${p.pages ? ` style:scale-to-X="${p.pages[0]}" style:scale-to-Y="${p.pages[1]}"` : p.scale && p.scale !== 1 ? ` style:scale-to="${Math.round(p.scale * 100)}%"` : ''}${p.middle ? ' style:table-centering="horizontal"' : ''}/><style:header-style/><style:footer-style/></style:page-layout>`, `<style:master-page style:name="mp${n}" style:page-layout-name="pm${n}"><style:header style:display="false"/><style:footer style:display="false"/></style:master-page>`]);
    return `ta${n}`;
  };
  const tables = book.sheets.map((s0) => {
    const s = trimSheet(s0), own = s.dress, worn = wornBy(s, base), n = Math.max(1, widthOf(s), ...(own ? s.rows.map((r, y) => reachOf(s, y, r.length)) : []));
    const spans = new Map();
    for (const [x0, y0, x1, y1] of s.merges || []) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) spans.set(`${x},${y}`, x === x0 && y === y0 ? [x1 - x0 + 1, y1 - y0 + 1] : 'covered');
    return `<table:table table:name="${esc(s.name)}"${s.hidden ? ' table:style-name="no"' : ((named) => (named ? ` table:style-name="${named}"` : ''))(paperOf(own?.print))}>${hanging(s)}${own || s.hiddenCols?.size ? Array.from({ length: n }, (_, x) => `<table:table-column${own ? ` table:style-name="${sizeOf('column', Math.max(1, own.cols.get(x) ?? own.col))}"` : ''}${s.hiddenCols?.has(x) ? ' table:visibility="collapse"' : ''}/>`).join('') : `<table:table-column table:number-columns-repeated="${n}"/>`}${s.rows.map((r, y) => `<table:table-row${own?.tall[y] ? ` table:style-name="${sizeOf('row', own.tall[y], own.fixed.has(y))}"` : ''}${s.hiddenRows?.has(y) ? ' table:visibility="collapse"' : ''}>${Array.from({ length: n }, (_, x) => cell(r[x], spans.get(`${x},${y}`), worn(x, y, r[x]))).join('')}</table:table-row>`).join('') || '<table:table-row><table:table-cell/></table:table-row>'}</table:table>`;
  }).join('');
  const NS = 'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"';
  const ymd = '<number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/>';
  return zip({
    mimetype: 'application/vnd.oasis.opendocument.spreadsheet',
    'content.xml': `${xmlHead}<office:document-content ${NS} office:version="1.3">${faces.size || base ? `<office:font-face-decls>${[...new Set([...faces, ...(base?.face ? [base.face] : [])])].map((f) => `<style:font-face style:name="${esc(f)}" svg:font-family="${esc(/[^\w-]/.test(f) ? `'${f}'` : f)}"/>`).join('')}</office:font-face-decls>` : ''}<office:automatic-styles>${[...sized.values()].map((k) => k.xml).join('')}<style:style style:name="no" style:family="table"><style:table-properties table:display="false"/></style:style>${papers.map((_, i) => `<style:style style:name="ta${i + 1}" style:family="table" style:master-page-name="mp${i + 1}"/>`).join('')}<number:date-style style:name="N1">${ymd}</number:date-style><number:date-style style:name="N2">${ymd}<number:text> </number:text><number:hours number:style="long"/><number:text>:</number:text><number:minutes number:style="long"/><number:text>:</number:text><number:seconds number:style="long"/></number:date-style><style:style style:name="da" style:family="table-cell" style:data-style-name="N1"/><style:style style:name="dt" style:family="table-cell" style:data-style-name="N2"/>${[...own.values()].filter(Boolean).map((k) => `${k.xml}<style:style style:name="${k.name}" style:family="table-cell" style:data-style-name="${k.data}"/>`).join('')}${[...dressed.values()].map((k) => k.xml).join('')}${[...boxStyles].map(([all, name]) => `<style:style style:name="${name}" ${all}`).join('')}</office:automatic-styles><office:body><office:spreadsheet>${tables}</office:spreadsheet></office:body></office:document-content>`,
    ...(base ? { 'styles.xml': `${xmlHead}<office:document-styles ${NS} office:version="1.3"><office:font-face-decls><style:font-face style:name="${esc(base.face)}" svg:font-family="${esc(`'${base.face}'`)}"/></office:font-face-decls><office:styles><style:style style:name="Default" style:family="table-cell"><style:text-properties style:font-name="${esc(base.face)}" fo:font-size="${pt(base.size)}"/></style:style></office:styles>${papers.length ? `<office:automatic-styles>${papers.map(([a]) => a).join('')}</office:automatic-styles><office:master-styles>${papers.map(([, b]) => b).join('')}</office:master-styles>` : ''}</office:document-styles>` } : {}),
    'META-INF/manifest.xml': `${xmlHead}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>${base ? '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>' : ''}${Object.entries(pictures).map(([path, im]) => `<manifest:file-entry manifest:full-path="${path}" manifest:media-type="${im.type}"/>`).join('')}</manifest:manifest>`,
    ...Object.fromEntries(Object.entries(pictures).map(([path, im]) => [path, im.bytes])),
  }, { store: ['mimetype'] });
}
const words = (t) => (t ? `<number:text>${esc(t)}</number:text>` : '');
function numberStyle(code, name) {
  const parts = numberFormat(code);
  if (!parts) return '';
  const inside = (k) => `${words(k.before)}${k.empty ? '' : `<number:number number:decimal-places="${k.max}" number:min-decimal-places="${k.min}" number:min-integer-digits="${k.whole}"${k.group ? ' number:grouping="true"' : ''}${k.scale ? ` number:display-factor="${1000 ** k.scale}"` : ''}/>`}${words(k.after)}`;
  const tag = parts[0].pct ? 'percentage-style' : 'number-style';
  // The style has the look of negatives; positives and zero are tied to it by a condition.
  const [plus, minus, zero] = parts;
  if (!minus) return `<number:${tag} style:name="${name}">${inside(plus)}</number:${tag}>`;
  const side = (k, id) => `<number:${tag} style:name="${id}" style:volatile="true">${inside(k)}</number:${tag}>`;
  const rule = (test, id) => `<style:map style:condition="value()${test}" style:apply-style-name="${id}"/>`;
  return `${side(plus, `${name}P0`)}${zero ? side(zero, `${name}P1`) : ''}<number:${tag} style:name="${name}">${inside(minus)}${zero ? `${rule('&gt;0', `${name}P0`)}${rule('=0', `${name}P1`)}` : rule('&gt;=0', `${name}P0`)}</number:${tag}>`;
}
function dateStyle(code, name) {
  const f = dateFormat(code);
  if (!f) return '';
  const tag = { y: 'year', m: 'month', d: 'day', h: 'hours', min: 'minutes', s: 'seconds' };
  return `<number:date-style style:name="${name}">${f.bits.map((b) => (b.text != null ? words(b.text) : b.k === 'half' ? '<number:am-pm/>' : `<number:${tag[b.k]}${b.n > (b.k === 'y' ? 2 : 1) ? ' number:style="long"' : ''}/>`)).join('')}</number:date-style>`;
}
