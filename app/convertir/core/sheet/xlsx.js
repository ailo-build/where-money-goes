// Excel (.xlsx) in and out, written from the format's own description.
import { readBox } from './boxes.js';
import { unzip, zipSteps } from '../zip.js';
import { parseXml, els, el1, attr, textOf, nameOf, find, escapeXml as esc, xmlHead } from '../xml.js';
import { colIndex, colName, trimSheet, widthOf, shownText } from './model.js';
import { xlsxFloats } from './floating.js';
import { readChart } from '../slides/read-chart.js';
import { painter, readTheme } from '../slides/colors.js';
import { pictureOf } from '../metafile.js';
import { excelLooks } from './looks.js';
import { excelStyles, excelSheet, excelRules, SIZES } from './dress.js';
import { wornBy, seenEmpty, reachOf } from './worn.js';
import { calculator } from './formula.js';
import { resolvePath } from '../doc/read-docx.js';
import { Fail } from '../fail.js';

const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 41: '#,##0', 42: '#,##0', 43: '#,##0.00', 44: '#,##0.00' };
const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const MAX_ROWS = 200_000;

/** What a format of Excel says: a date or not, and its code when it is worth keeping. */
export function kindOfFormat(id, custom) {
  const code = custom.get(id) ?? BUILTIN[id];
  const bare = (code || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
  const date = DATE_IDS.has(id) || (custom.has(id) && /[dyhs]|m(?!\w*0)/i.test(bare) && !/[0#]/.test(bare.replace(/0+(?=\s*$)/, '')));
  if (date) return { date, code: custom.get(id) };
  return { date, code: code && /[0#%]/.test(code) && code !== '0' ? code : undefined };
}
/** The number that Excel keeps, as its format shows it. */
export function cellOfNumber(n, fmt, old) {
  if (!fmt?.date) return { v: n, t: 'n', ...(fmt?.code ? { f: fmt.code } : {}) };
  const d = serialDate(n, old);
  return d.t === 'd' && fmt.code ? { ...d, f: fmt.code } : d;
}
const sheetRels = (p) => p.replace(/([^/]*)$/, '_rels/$1.rels');
export function readXlsx(bytes) {
  const files = unzip(bytes);
  const get = (p) => (files[p] ? parseXml(files[p]) : null);
  const rel = (p, dir) => Object.fromEntries(els(get(p), 'Relationship').map((r) => [attr(r, 'Id'), resolvePath(dir, attr(r, 'Target') || '')]));
  const main = Object.values(rel('_rels/.rels', '')).find((p) => /workbook\.xml$/i.test(p)) || 'xl/workbook.xml';
  const wb = get(main);
  if (!wb) throw new Fail('DAMAGED');
  const dir = main.slice(0, main.lastIndexOf('/') + 1);
  const links = rel(`${dir}_rels/${main.slice(dir.length)}.rels`, dir);
  const shared = els(get(`${dir}sharedStrings.xml`), 'si').map(rich);
  const st = get(`${dir}styles.xml`);
  const custom = new Map(els(el1(st, 'numFmts'), 'numFmt').map((f) => [Number(attr(f, 'numFmtId')), attr(f, 'formatCode') || '']));
  const fonts = els(el1(st, 'fonts'), 'font').map((f) => { const b = el1(f, 'b'); return !!b && !/^(0|false)$/.test(attr(b, 'val') ?? '1'); });
  const bold = els(el1(st, 'cellXfs'), 'xf').map((x) => fonts[Number(attr(x, 'fontId')) || 0]);
  const formats = els(el1(st, 'cellXfs'), 'xf').map((x) => kindOfFormat(Number(attr(x, 'numFmtId')) || 0, custom));
  const themeAt = Object.values(rel(`${dir}_rels/${main.slice(dir.length)}.rels`, dir)).find((p) => /theme\/[^/]*\.xml$/i.test(p)), theme = themeAt ? get(themeAt) : null, looksOf = excelLooks(st, theme), dressOf = excelStyles(st, looksOf.color, (id) => custom.get(id) ?? BUILTIN[id]);
  const named = els(el1(wb, 'definedNames'), 'definedName'), namesOf = (i) => Object.fromEntries(named.filter((d) => Number(attr(d, 'localSheetId') ?? -1) === i).map((d) => [(attr(d, 'name') || '').replace(/^_xlnm\./, ''), textOf(d)]));
  const old = /^(1|true)$/.test(attr(el1(wb, 'workbookPr'), 'date1904') || '');
  const sheets = [], pending = [];
  const plain = (n, fmt) => cellOfNumber(n, fmt, old);
  for (const [nth, s] of els(el1(wb, 'sheets'), 'sheet').entries()) {
    if (attr(s, 'state') === 'veryHidden') continue;
    const root = get(links[s.attrs['r:id'] ?? attr(s, 'id')]);
    if (!root || !/^(work|chart)sheet$/.test(nameOf(root))) continue; // one of them can be only a chart
    const rows = [], shares = new Map(), index = sheets.length, hiddenRows = new Set(), hiddenCols = new Set(), strong = [], looks = [], dress = excelSheet(root, dressOf, namesOf(nth));
    const yes = (el, k) => /^(1|true)$/.test(attr(el, k) || '');
    for (const c of els(el1(root, 'cols'), 'col')) if (yes(c, 'hidden')) for (let i = Number(attr(c, 'min')); i <= Math.min(Number(attr(c, 'max')), 2000); i++) hiddenCols.add(i - 1);
    let y = -1;
    for (const r of els(el1(root, 'sheetData'), 'row')) {
      y = attr(r, 'r') ? Number(attr(r, 'r')) - 1 : y + 1;
      if (y >= MAX_ROWS) break;
      const row = (rows[y] = []);
      if (yes(r, 'hidden')) hiddenRows.add(y);
      if (attr(r, 'ht')) { dress.tall[y] = Number(attr(r, 'ht')); if (yes(r, 'customHeight')) dress.fixed.add(y); }
      let x = -1;
      for (const c of els(r, 'c')) {
        x = attr(c, 'r') ? colIndex(attr(c, 'r')) : x + 1;
        const t = attr(c, 't') || 'n', v = el1(c, 'v'), raw = v ? textOf(v) : null;
        const kind = Number(attr(c, 's')) || 0, fmt = formats[kind], seen = looksOf.cells[kind];
        if (seen && x < 2000) (looks[y] ||= [])[x] = seen;
        if (kind && x < 2000 && dressOf.styles[kind]) (dress.cells[y] ||= [])[x] = dressOf.styles[kind];
        if (bold[kind]) strong.push([x, y]);
        if (t === 'inlineStr') { row[x] = { v: rich(el1(c, 'is')), t: 's' }; continue; }
        if (raw == null || raw === '') {
          const f = el1(c, 'f');
          if (!f || (t === 'str' && raw === '')) continue;
          // A formula that nobody has worked out yet. Copies of one only name the first.
          let src = textOf(f).trim(), dx = 0, dy = 0;
          const si = attr(f, 't') === 'shared' ? attr(f, 'si') : null;
          if (src && si != null) shares.set(si, { src, x, y });
          else if (!src && shares.has(si)) { const one = shares.get(si); src = one.src; dx = x - one.x; dy = y - one.y; }
          if (src) pending.push({ sheet: index, x, y, src, dx, dy, fmt });
          continue;
        }
        if (si0(c)) shares.set(si0(c), { src: textOf(el1(c, 'f')).trim(), x, y });
        if (t === 's') row[x] = { v: shared[Number(raw)] ?? '', t: 's' };
        else if (t === 'str') row[x] = { v: raw, t: 's' };
        else if (t === 'b') row[x] = { v: raw === '1', t: 'b' };
        else if (t === 'e') row[x] = { v: raw, t: 's' };
        else if (t === 'd') row[x] = { v: raw.replace(/\.\d+Z?$|Z$/, ''), t: 'd' };
        else row[x] = plain(Number(raw), fmt);
      }
    }
    for (let i = 0; i < rows.length; i++) rows[i] ||= [];
    const merges = els(el1(root, 'mergeCells'), 'mergeCell').map((m) => { const [a, b] = (attr(m, 'ref') || '').split(':'); return b ? [colIndex(a), parseInt(a.replace(/\D/g, ''), 10) - 1, colIndex(b), parseInt(b.replace(/\D/g, ''), 10) - 1] : null; }).filter(Boolean);
    // Tables with a style of Excel: what a cell says about itself goes first.
    for (const p of Object.values(rel(sheetRels(links[s.attrs['r:id'] ?? attr(s, 'id')]), links[s.attrs['r:id'] ?? attr(s, 'id')].replace(/[^/]*$/, ''))).filter((q) => /tables\/[^/]*\.xml$/i.test(q))) {
      const t = looksOf.table(get(p));
      if (!t) continue;
      const [x0, y0, x1, y1] = [colIndex(t.a), parseInt(t.a.replace(/\D/g, ''), 10) - 1, Math.min(colIndex(t.b), 2000), Math.min(parseInt(t.b.replace(/\D/g, ''), 10) - 1, rows.length - 1)], from = y0 + (t.head ? 1 : 0);
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const { b, ...look } = yy < from ? t.top : t.total && yy > y1 - t.total ? { b: true } : (yy - from) % 2 === 0 ? t.band || {} : {};
        if (b) strong.push([xx, yy]);
        if (Object.keys(look).length) (looks[yy] ||= [])[xx] = { ...look, ...looks[yy]?.[xx] };
      }
    }
    sheets.push({ name: attr(s, 'name') || `Sheet${sheets.length + 1}`, rows, merges, strong, dress, root, ...(looks.length ? { looks } : {}), ...floating(links[s.attrs['r:id'] ?? attr(s, 'id')], root), ...(attr(s, 'state') === 'hidden' ? { hidden: true } : {}), ...(hiddenRows.size ? { hiddenRows } : {}), ...(hiddenCols.size ? { hiddenCols } : {}) });
  }
  if (!sheets.length) throw new Fail('EMPTY');
  /** Pictures and charts over the cells, with the room they take. */
  function floating(path, root) {
    const folder = (p) => p.replace(/[^/]*$/, ''), id = attr(el1(root, 'drawing'), 'id'), at = id && rel(sheetRels(path), folder(path))[id], draw = at && get(at);
    if (!draw) return {};
    const to = rel(sheetRels(at), folder(at)), look = readTheme(theme), paint = painter(look, { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }, () => null), num = (el, ...k) => Number(textOf(el1(el, ...k))) || 0;
    const usual = el1(root, 'sheetFormatPr'), tall = Number(attr(usual, 'defaultRowHeight')) || 15, wide = (n) => n * 5.25 + 3.75, cols = els(el1(root, 'cols'), 'col'), heights = new Map(els(el1(root, 'sheetData'), 'row').filter((r) => attr(r, 'ht')).map((r) => [Number(attr(r, 'r')) - 1, Number(attr(r, 'ht'))]));
    const colWide = (i) => { const c = cols.find((k) => Number(attr(k, 'min')) <= i + 1 && Number(attr(k, 'max')) >= i + 1); return wide(Number(attr(c, 'width') ?? attr(usual, 'defaultColWidth')) || 8.43); };
    const across = (n) => { let w = 0; for (let i = 0; i < Math.min(n, 400); i++) w += colWide(i); return w; }, down = (n) => { let h = 0; for (let i = 0; i < Math.min(n, 5000); i++) h += heights.get(i) ?? tall; return h; };
    const extras = [];
    for (const a of els(draw).filter((k) => /Anchor$/.test(nameOf(k))).slice(0, 200)) {
      const from = el1(a, 'from'), end = el1(a, 'to'), ext = el1(a, 'ext'), row = num(from, 'row'), col = num(from, 'col');
      const place = { dx: num(from, 'colOff') / 12700, dy: num(from, 'rowOff') / 12700, ...(end ? { to: { row: num(end, 'row'), col: num(end, 'col'), dx: num(end, 'colOff') / 12700, dy: num(end, 'rowOff') / 12700 } } : {}) };
      const width = ext ? Number(attr(ext, 'cx')) / 12700 : across(num(end, 'col')) + num(end, 'colOff') / 12700 - across(num(from, 'col')) - num(from, 'colOff') / 12700, height = ext ? Number(attr(ext, 'cy')) / 12700 : down(num(end, 'row')) + num(end, 'rowOff') / 12700 - down(row) - num(from, 'rowOff') / 12700;
      if (!(width > 4 && height > 4) && !(find(a, 'cxnSp').length && Math.max(width, height) > 4)) continue;
      for (const pic of find(a, 'pic').slice(0, 1)) { const data = files[to[attr(el1(pic, 'blipFill', 'blip'), 'embed')]], image = data && pictureOf(data); const cut = el1(pic, 'blipFill', 'srcRect'), crop = ['l', 't', 'r', 'b'].map((k) => Number(attr(cut, k)) / 1e5 || 0); if (image) extras.push({ t: 'img', row, col, width, height, ...place, image, ...(crop.some(Boolean) ? { crop } : {}), alt: attr(el1(pic, 'nvPicPr', 'cNvPr'), 'descr') || '' }); }
      for (const c of find(a, 'chart').slice(0, 1)) { const p = to[attr(c, 'id')], tree = p && get(p); if (tree) extras.push({ t: 'chart', row, col, width, height, ...place, read: () => { fillChart(tree); return readChart(tree, paint, look, textOf, 10); } }); }
      // Text boxes and shapes, alone or inside of a group.
      const group = els(a, 'grpSp')[0], frame = el1(group, 'grpSpPr', 'xfrm'), n = (el, k) => Number(attr(el, k)) || 0, o = el1(frame, 'chOff'), size = el1(frame, 'chExt');
      for (const sp of [...find(a, 'sp'), ...find(a, 'cxnSp')].slice(0, 100)) {
        let at = { row, col, width, height, ...place };
        if (group && n(size, 'cx') && n(size, 'cy')) { const x = el1(sp, 'spPr', 'xfrm'), kx = width / n(size, 'cx'), ky = height / n(size, 'cy'); at = { row, col, dx: place.dx + (n(el1(x, 'off'), 'x') - n(o, 'x')) * kx, dy: place.dy + (n(el1(x, 'off'), 'y') - n(o, 'y')) * ky, width: n(el1(x, 'ext'), 'cx') * kx, height: n(el1(x, 'ext'), 'cy') * ky }; }
        const own = readBox(sp, at, paint, look);
        if (own) extras.push(own);
      }
    }
    return extras.length ? { extras } : {};
  }
  const run = workOut(sheets, pending, plain, old);
  sheets.forEach((s, i) => { s.dress.rules = excelRules(s.root, dressOf.extra, looksOf.color, s.rows, (src, step) => run(src, i, step)); });
  // Charts are read when their numbers are known.
  for (const s of sheets) if (s.extras) { for (const e of s.extras) if (e.read) { e.chart = e.read(); delete e.read; } s.extras = s.extras.filter((e) => e.t !== 'chart' || e.chart); if (!s.extras.length) delete s.extras; }
  /** Some programs leave out of a chart the numbers that it shows, and only say where they are. */
  function fillChart(tree) {
    for (const ref of [...find(tree, 'numRef'), ...find(tree, 'strRef')]) {
      const text = nameOf(ref) === 'strRef', kind = text ? 'strCache' : 'numCache', m = /^(?:'((?:[^']|'')+)'|([^!']+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(textOf(el1(ref, 'f')).trim()), s = m && sheets.find((k) => k.name === (m[1]?.replace(/''/g, "'") ?? m[2]));
      if (!s || find(ref, 'pt').length) continue;
      const [x0, y0] = [colIndex(m[3]), m[4] - 1], [x1, y1] = m[5] ? [colIndex(m[5]), Math.min(m[6] - 1, s.rows.length - 1)] : [x0, y0], pts = [];
      let i = 0, code = '';
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1 && i < 5000; x++, i++) { const c = s.rows[y]?.[x]; if (!c || c.v === '') continue; code ||= c.f || ''; pts.push(`<pt idx="${i}"><v>${esc(text ? shownText(c) : String(c.t === 'd' ? toSerial(c.v, old) ?? '' : c.v))}</v></pt>`); }
      if (pts.length) ref.kids = [...ref.kids.filter((k) => nameOf(k) !== kind), parseXml(`<${kind}>${code && !text ? `<formatCode>${esc(code)}</formatCode>` : ''}${pts.join('')}</${kind}>`)];
    }
  }
  return { sheets: sheets.map(({ strong, root, ...s }) => { for (const [x, y] of strong) if (s.rows[y]?.[x]) s.rows[y][x].b = true; return trimSheet(s); }) };
}
/** The name that joins copies of one formula, on the cell that has it written. */
const si0 = (c) => { const f = el1(c, 'f'); return f && attr(f, 't') === 'shared' && textOf(f).trim() ? attr(f, 'si') : null; };

function workOut(sheets, pending, plain, old) {
  const key = (s, x, y) => `${s},${x},${y}`;
  const todo = new Map(pending.map((p) => [key(p.sheet, p.x, p.y), p]));
  const solve = (p) => {
    if (p.state === 'done') return p.value;
    if (p.state === 'busy') return undefined; // it asks for itself
    p.state = 'busy';
    p.value = run(p.src, p.sheet, p);
    p.state = 'done';
    return p.value;
  };
  const run = calculator({
    sheets: sheets.map((s) => s.name),
    size: (s) => sheets[s].rows.length,
    cell: (s, x, y) => {
      const p = todo.get(key(s, x, y));
      if (p) return solve(p);
      const c = sheets[s].rows[y]?.[x];
      if (!c) return null;
      return c.time ?? (c.t === 'd' ? toSerial(c.v, old) ?? undefined : c.v);
    },
  });
  for (const p of pending) {
    const v = solve(p);
    sheets[p.sheet].rows[p.y][p.x] = typeof v === 'number' ? plain(v, p.fmt) : typeof v === 'boolean' ? { v, t: 'b' } : { v: v ?? `=${moved(p)}`, t: 's' };
  }
  todo.clear();
  return run;
}
/** A copied formula, with its cells moved as Excel would. */
const moved = ({ src, dx, dy }) => (!dx && !dy ? src : src.replace(/"[^"]*"|'[^']*'|(?<![\w.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g, (all, a, c, b, r) => (c ? `${a}${a ? c : colName(Math.max(0, colIndex(c) + dx))}${b}${b ? r : Math.max(1, Number(r) + dy)}` : all)));
const rich = (si) => (el1(si, 'r') ? els(si, 'r').map((r) => textOf(el1(r, 't'))).join('') : textOf(el1(si, 't'))).replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** Excel counts days. Day 60 (Feb 29, 1900) never existed, but Excel thinks it did. */
function serialDate(n, old) {
  if (!Number.isFinite(n) || n < 0 || n > 2958466) return { v: n, t: 'n' };
  if (n < 1 && !old) { const s = Math.round(n * 86400); return { v: [s / 3600, (s / 60) % 60, s % 60].map((k) => String(Math.floor(k)).padStart(2, '0')).join(':'), t: 's', time: n }; }
  const days = old ? n + 1462 : n < 60 ? n + 1 : n;
  const d = new Date(Math.round((days - 25569) * 86400) * 1000).toISOString().slice(0, 19);
  return { v: d.endsWith('T00:00:00') ? d.slice(0, 10) : d, t: 'd' };
}
function toSerial(v, old) {
  const ms = Date.parse(/T/.test(v) ? `${v}Z` : `${v}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  const n = ms / 86400000 + 25569;
  if (old) return Math.round((n - 1462) * 1e8) / 1e8;
  return n >= 61 ? Math.round(n * 1e8) / 1e8 : null;
}

/** The paper and its edges, as somebody left them. */
function paperTags({ margin, head = 21, foot = 21, size, flat, pages, scale }) {
  const inch = (v) => Math.round((v / 72) * 1000) / 1000, code = size && Object.entries(SIZES).find(([, [w, h]]) => Math.abs(w - size[0]) < 2 && Math.abs(h - size[1]) < 2)?.[0];
  return `<pageMargins left="${inch(margin[3])}" right="${inch(margin[1])}" top="${inch(margin[0])}" bottom="${inch(margin[2])}" header="${inch(head)}" footer="${inch(foot)}"/><pageSetup${code ? ` paperSize="${code}"` : ''}${scale && scale !== 1 && !pages ? ` scale="${Math.round(scale * 100)}"` : ''}${pages ? ` fitToWidth="${pages[0]}" fitToHeight="${pages[1]}"` : ''}${flat ? ' orientation="landscape"' : ''}/>`;
}
export function writeXlsx(book) { const work = xlsxSteps(book); for (;;) { const { done, value } = work.next(); if (done) return value; } }
/** The same, some rows at a time. */
export function* xlsxSteps(book) {
  // Each different way of being shown is written once: the first ones are always there.
  const known = (list) => { const at = new Map(list.map((x, i) => [x, i])); return { list, of: (x) => { if (!at.has(x)) at.set(x, list.push(x) - 1); return at.get(x); } }; };
  const fmts = known(['General']), base = book.sheets.find((s) => s.dress)?.dress.base || { size: 11, face: 'Calibri' }, fonts = known([`<font><sz val="${base.size}"/><name val="${esc(base.face || 'Calibri')}"/></font>`]), borders = known(['<border><left/><right/><top/><bottom/><diagonal/></border>']), fills = known(['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']), xfs = known(['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']);
  const argb = (c) => `FF${c.slice(1).toUpperCase()}`;
  const kindOf = (l) => (l.twice ? 'double' : l.dash ? (l.dash[0] < 1 ? 'dotted' : l.w > 1 ? 'mediumDashed' : 'dashed') : l.w <= 0.25 ? 'hair' : l.w <= 1 ? 'thin' : l.w <= 1.8 ? 'medium' : 'thick');
  const lineOf = (k, l) => (l ? `<${k} style="${kindOf(l)}"><color rgb="${argb(l.color)}"/></${k}>` : `<${k}/>`);
  const styleOf = ({ f, long }, worn) => {
    const { b, i, u, s, size, face, fill, color, align, up, wrap, shrink, indent, turn, lines } = worn || {}, nth = f ? fmts.of(f) : 0, num = nth ? 163 + nth : 0;
    const font = b || i || u || s || size || face || color ? fonts.of(`<font>${b ? '<b/>' : ''}${i ? '<i/>' : ''}${s ? '<strike/>' : ''}${u ? '<u/>' : ''}<sz val="${size || base.size}"/>${color ? `<color rgb="${argb(color)}"/>` : ''}<name val="${esc(face || base.face || 'Calibri')}"/></font>`) : 0, edge = lines ? borders.of(`<border>${['left', 'right', 'top', 'bottom'].map((k) => lineOf(k, lines[k])).join('')}<diagonal/></border>`) : 0, back = fill ? fills.of(`<fill><patternFill patternType="solid"><fgColor rgb="${argb(fill)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const tall = up || (long ? 'top' : ''), folds = wrap || long, tilt = turn ? (turn < 0 ? 90 - turn : turn) : 0, place = align || tall || folds || shrink || indent || tilt ? `<alignment${align || indent ? ` horizontal="${align || 'left'}"` : ''}${tall ? ` vertical="${tall}"` : ''}${tilt ? ` textRotation="${Math.round(tilt)}"` : ''}${folds ? ' wrapText="1"' : ''}${indent ? ` indent="${Math.round(indent)}"` : ''}${shrink && !folds ? ' shrinkToFit="1"' : ''}/>` : '';
    return xfs.of(`<xf numFmtId="${num}" fontId="${font}" fillId="${back}" borderId="${edge}" xfId="0"${edge ? ' applyBorder="1"' : ''}${num ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${back ? ' applyFill="1"' : ''}${place ? ` applyAlignment="1">${place}</xf>` : '/>'}`);
  };
  const names = new Set();
  const list = book.sheets.map((s0, i) => {
    const s = trimSheet(s0);
    let name = (s.name || `Sheet${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || `Sheet${i + 1}`;
    for (let k = 2; names.has(name.toLowerCase()); k++) name = `${name.slice(0, 27)} (${k})`;
    names.add(name.toLowerCase());
    return { ...s, name };
  });
  const over = xlsxFloats(list), files = { ...over.files };
  for (const [i, s] of list.entries()) {
    yield;
    const { dress } = s, worn = wornBy(s, base), n = Math.max(widthOf(s), ...(dress ? s.rows.map((r, y) => reachOf(s, y, r.length)) : [0]), dress ? Math.min(400, ...[Math.max(0, ...dress.cols.keys()) + 1]) : 0);
    const digit = Math.max(4, Math.floor(base.size * 0.7416 * (base.k?.[0] || 0.9))), wide = (x) => Math.round(((dress.cols.get(x) ?? dress.col) / 0.75 / digit) * 100) / 100;
    const cols = Array.from({ length: n }, (_, x) => { if (dress) return `<col min="${x + 1}" max="${x + 1}" width="${Math.max(0.1, wide(x))}" customWidth="1"${s.hiddenCols?.has(x) ? ' hidden="1"' : ''}/>`; let m = 8; for (let y = 0; y < s.rows.length && y < 500; y++) m = Math.max(m, Math.min(60, Math.max(...shownText(s.rows[y][x]).split('\n').map((l) => l.length)) + 2)); return `<col min="${x + 1}" max="${x + 1}" width="${m}" customWidth="1"${s.hiddenCols?.has(x) ? ' hidden="1"' : ''}/>`; }).join('');
    const written = [], rowOf = (r, y) => {
      const cells = Array.from({ length: reachOf(s, y, r.length) }, (_, x) => {
        const c = r[x], wears = worn(x, y, c), ref = `${colName(x)}${y + 1}`, styled = (how) => { const k = styleOf(how || {}, wears); return k ? ` s="${k}"` : ''; };
        if (!c || c.v === '' || c.v == null) return seenEmpty(wears) ? `<c r="${ref}"${styled()}/>` : '';
        if (c.t === 'n' && Number.isFinite(c.v)) return `<c r="${ref}"${styled({ f: c.f })}><v>${c.v}</v></c>`;
        if (c.t === 'b') return `<c r="${ref}"${styled()} t="b"><v>${c.v ? 1 : 0}</v></c>`;
        if (c.t === 'd') { const d = toSerial(c.v); if (d != null) return `<c r="${ref}"${styled({ f: c.f || (Number.isInteger(d) ? 'yyyy-mm-dd' : 'yyyy-mm-dd hh:mm:ss') })}><v>${d}</v></c>`; }
        const long = c.t === 's' && (c.v.includes('\n') || (!dress && c.v.length > 58));
        return `<c r="${ref}"${styled({ long })} t="inlineStr"><is><t xml:space="preserve">${esc(String(c.v).slice(0, 32767))}</t></is></c>`;
      }).join('');
      const ht = dress?.tall[y]; return cells || (ht && dress.fixed.has(y)) ? `<row r="${y + 1}"${ht ? ` ht="${Math.round(ht * 100) / 100}"${dress.fixed.has(y) ? ' customHeight="1"' : ''}` : ''}${s.hiddenRows?.has(y) ? ' hidden="1"' : ''}>${cells}</row>` : '';
    };
    for (const [y, r] of s.rows.entries()) { if (y % 60 === 59) yield; written.push(rowOf(r, y)); }
    const rows = written.join('');
    const merges = (s.merges || []).map(([a, b, c, d]) => `<mergeCell ref="${colName(a)}${b + 1}:${colName(c)}${d + 1}"/>`).join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${xmlHead}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${dress?.print?.pages ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ''}${dress?.frozen ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${dress.frozen}" topLeftCell="A${dress.frozen + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : ''}${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData>${merges ? `<mergeCells count="${s.merges.length}">${merges}</mergeCells>` : ''}${dress?.print?.margin ? paperTags(dress.print) : ''}${over.tags[i] || ''}</worksheet>`;
  }
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return yield* zipSteps({
    '[Content_Types].xml': `${xmlHead}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${over.types.filter((t) => t.startsWith('<Default')).join('')}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${over.types.filter((t) => t.startsWith('<Override')).join('')}</Types>`,
    '_rels/.rels': `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${xmlHead}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${list.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden && list.some((k) => !k.hidden) ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${list.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${xmlHead}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fmts.list.length > 1 ? `<numFmts count="${fmts.list.length - 1}">${fmts.list.slice(1).map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.list.length}">${fonts.list.join('')}</fonts><fills count="${fills.list.length}">${fills.list.join('')}</fills><borders count="${borders.list.length}">${borders.list.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.list.length}">${xfs.list.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ...files,
  });
}
