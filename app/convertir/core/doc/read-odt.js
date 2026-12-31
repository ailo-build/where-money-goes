// OpenDocument text (.odt) to the common document shape.
import { unzip } from '../zip.js';
import { parseXml, els, el1, attr, textOf, nameOf, find } from '../xml.js';
import { tidyRuns, safeHref, numeral, ownMarks, isSerif, lookOf } from './model.js';
import { pictureOf } from '../metafile.js';
import { Fail } from '../fail.js';
import { readOdfChart } from '../slides/read-odf-chart.js';

export const odLength = (v) => { const m = /^(-?[\d.]+)(cm|mm|in|pt|px|pc)?$/.exec(v || ''); return m ? Number(m[1]) * { cm: 28.3465, mm: 2.83465, in: 72, pt: 1, px: 0.75, pc: 12 }[m[2] || 'pt'] : undefined; };

/** A formula in a line of text, for when it has no picture. */
const formulaText = (el) => { const out = [], walk = (e) => { for (const k of els(e)) { if (nameOf(k) === 'annotation') continue; if (/^m[ion]$|^mtext$/.test(nameOf(k))) out.push(textOf(k).trim()); else if (nameOf(k) === 'mfrac') { walk({ kids: [els(k)[0]].filter(Boolean) }); out.push('/'); walk({ kids: els(k).slice(1) }); } else walk(k); } }; walk(el); return out.join(' ').trim(); };

export function readOdt(bytes) {
  const zip = unzip(bytes);
  if (!zip['content.xml']) throw new Fail('DAMAGED');
  const root = parseXml(zip['content.xml']);
  const common = zip['styles.xml'] ? parseXml(zip['styles.xml']) : null;
  const styles = new Map();
  for (const src of [common, root]) for (const s of find(src, 'style')) styles.set(attr(s, 'name'), s);
  const lists = new Map();
  for (const src of [common, root]) for (const s of find(src, 'list-style')) lists.set(attr(s, 'name'), s);
  const memo = new Map();
  let boxes = 0;
  // Numbers go on by list: { style, id } to the last ones given at each level.
  const counts = new Map(), outline = [];
  const titles = els(find(common, 'outline-style')[0] || find(root, 'outline-style')[0]);
  const levelOf = (defs, level) => defs.find((l) => Number(attr(l, 'level')) === level);
  /** "2.1.", "b)", "III.-": what a level shows, with the numbers of the levels above when it asks for them. */
  const markOf = (defs, level, n) => {
    const def = levelOf(defs, level), kind = def && attr(def, 'num-format');
    if (!kind) return '';
    const shown = Math.max(1, Number(attr(def, 'display-levels')) || 1), from = Math.max(1, level - shown + 1);
    const parts = Array.from({ length: level - from + 1 }, (_, i) => from + i).filter((k) => attr(levelOf(defs, k), 'num-format')).map((k) => numeral(n[k] ?? 1, attr(levelOf(defs, k), 'num-format')));
    return `${attr(def, 'num-prefix') || ''}${parts.join('.')}${attr(def, 'num-suffix') || ''}`.trim();
  };
  const faces = new Map();
  for (const src of [common, root]) for (const f of find(src, 'font-face')) faces.set(attr(f, 'name'), attr(f, 'font-family') || attr(f, 'name'));
  function letters(tp, run) {
    const own = attr(tp, 'font-family') || (attr(tp, 'font-name') && (faces.get(attr(tp, 'font-name')) || attr(tp, 'font-name'))), sz = tp?.attrs['fo:font-size'];
    if (own) { run.code = /courier|consolas|mono|menlo/i.test(own) || undefined; run.serif = (!run.code && isSerif(own)) || undefined; }
    if (/pt$/.test(sz || '')) run.size = parseFloat(sz);
    return run;
  }
  // What every paragraph starts from.
  const start = letters(el1(find(common, 'default-style').find((s) => attr(s, 'family') === 'paragraph'), 'text-properties'), {});
  function look(name, depth = 0) {
    if (!name || depth > 12) return { run: {} };
    if (memo.has(name)) return memo.get(name);
    const s = styles.get(name);
    let up = s ? look(attr(s, 'parent-style-name'), depth + 1) : { run: {} };
    if (s && attr(s, 'family') === 'paragraph' && !attr(s, 'parent-style-name')) up = { run: { ...start } };
    const out = { ...up, run: { ...up.run } };
    const tp = el1(s, 'text-properties'), pp = el1(s, 'paragraph-properties');
    if (tp) {
      const w = attr(tp, 'font-weight'), st = attr(tp, 'font-style'), u = attr(tp, 'text-underline-style'), l = attr(tp, 'text-line-through-style'), pos = attr(tp, 'text-position'), c = tp.attrs['fo:color'];
      if (w) out.run.b = /bold|[6-9]00/.test(w) || undefined;
      if (st) out.run.i = st === 'italic' || undefined;
      if (u) out.run.u = u !== 'none' || undefined;
      if (l) out.run.s = l !== 'none' || undefined;
      if (pos) { out.run.sup = /^(super|[1-9])/.test(pos) || undefined; out.run.sub = /^(sub|-)/.test(pos) || undefined; }
      if (c) out.run.color = c !== '#000000' ? c : undefined;
      const how = attr(tp, 'text-transform') || attr(tp, 'font-variant'), seen = attr(tp, 'display');
      if (how) out.run.caps = /uppercase/.test(how) || undefined;
      if (seen) out.run.hidden = seen === 'none' || undefined;
      letters(tp, out.run);
    }
    const al = attr(pp, 'text-align');
    if (al) out.align = { center: 'center', end: 'right', right: 'right', justify: 'justify' }[al];
    if (attr(pp, 'break-before') === 'page') out.breakBefore = true;
    memo.set(name, out);
    return out;
  }
  /** The runs of a paragraph, without what is hidden and with its capitals. */
  const runs = (el, base) => runsOf(el, base).flatMap(({ caps, hidden, ...r }) => (hidden && !r.boxed ? [] : [caps && r.text ? { ...r, text: r.text.toUpperCase() } : r]));
  function runsOf(el, base, out = []) {
    for (const k of el.kids) {
      if (typeof k === 'string') { out.push({ ...base, text: k.replace(/[\t\r\n ]+/g, ' ') }); continue; }
      switch (nameOf(k)) {
        case 'span': runsOf(k, { ...base, ...look(attr(k, 'style-name')).run }, out); break;
        case 'a': { const href = safeHref(attr(k, 'href')); runsOf(k, href ? { ...base, href } : base, out); break; }
        case 's': out.push({ ...base, text: ' '.repeat(Math.min(200, Number(attr(k, 'c')) || 1)) }); break;
        case 'tab': out.push({ ...base, text: '\t' }); break;
        case 'page-number': out.push({ ...base, text: textOf(k), page: 'n' }); break;
        case 'page-count': out.push({ ...base, text: textOf(k), page: 'of' }); break;
        case 'line-break': out.push({ br: true }); break;
        case 'frame': { const f = frame(k); if (f) out.push(f); break; }
        case 'note': out.push({ ...base, text: ` (${textOf(el1(k, 'note-body')).trim()})` }); break;
        case 'annotation': case 'tracked-changes': case 'bookmark': break;
        default: runsOf(k, base, out);
      }
    }
    return out;
  }
  /** What a frame holds: a picture, a chart, a formula or a box with text of its own. What floats goes on a line of its own. */
  function frame(k) {
    const width = odLength(attr(k, 'width')), height = odLength(attr(k, 'height')), href = (el) => (attr(el, 'href') || '').replace(/^\.\//, ''), inside = zip[`${href(el1(k, 'object'))}/content.xml`];
    let said = '';
    if (inside) {
      let root = null;
      try { root = parseXml(inside); } catch { /* its picture is left */ }
      const chart = root && readOdfChart(root);
      if (chart) return { boxed: [{ t: 'chart', chart, width: width || 340, height: height || 200 }] };
      if (root && nameOf(root) === 'math') said = formulaText(root);
    }
    for (const el of els(k, 'image')) {
      const data = zip[href(el)], image = data && pictureOf(data);
      if (!image) continue;
      const pic = { image, alt: textOf(el1(k, 'title')) || textOf(el1(k, 'desc')) || said, width, height };
      return width > 90 && !/^as-char$/.test(attr(k, 'anchor-type') || 'as-char') ? { boxed: [{ t: 'img', ...pic }] } : pic;
    }
    if (said) return { text: said };
    const box = el1(k, 'text-box'), list = box && (boxes += 1) < 5000 ? blocks(box) : [];
    return list.length ? { boxed: list } : null;
  }
  const named = (title, mark) => { if (mark && title.runs?.length) title.runs = tidyRuns([{ ...title.runs[0], text: `${mark} `, br: undefined, image: undefined }, ...title.runs]); };
  function blocks(el, listStyle = '', level = 1, n = []) {
    const out = [];
    for (const k of els(el)) {
      switch (nameOf(k)) {
        case 'p': case 'h': {
          const st = look(attr(k, 'style-name'));
          const heading = nameOf(k) === 'h';
          if (st.breakBefore) out.push({ t: 'break' });
          const both = runs(k, { ...st.run }), all = both.filter((r) => !r.boxed), shown = heading ? lookOf(all) : {};
          if (st.run.hidden && !both.length) break;
          const rs = tidyRuns(heading ? all.map((r) => (r.text ? { ...r, size: undefined, b: shown.look?.b ? undefined : r.b, i: r.i === st.run.i ? undefined : r.i, color: r.color === st.run.color ? undefined : r.color } : r)) : all);
          const apart = both.flatMap((r) => r.boxed || []);
          out.push(...apart);
          if (apart.length && !rs.some((r) => r.image || r.text?.trim())) break;
          const pics = rs.filter((r) => r.image);
          if (pics.length && rs.every((r) => r.image || !r.text?.trim())) out.push(...pics.map((r) => ({ t: 'img', ...r, align: st.align })));
          else out.push({ t: heading ? 'h' : 'p', ...(heading ? { level: Math.min(6, Number(attr(k, 'outline-level')) || 1), ...shown } : {}), runs: rs, ...(st.align ? { align: st.align } : {}) });
          if (heading && level === 1 && titles.length && !/^true$/.test(attr(k, 'is-list-header'))) {
            const at = Number(attr(k, 'outline-level')) || 1;
            outline[at] = Number(attr(k, 'start-value')) || (outline[at] ?? (Number(attr(levelOf(titles, at), 'start-value')) || 1) - 1) + 1;
            outline.length = at + 1;
            named(out.at(-1), markOf(titles, at, outline));
          }
          break;
        }
        case 'list': {
          const name = attr(k, 'style-name') || listStyle;
          const defs = els(lists.get(name)), def = levelOf(defs, level), ordered = nameOf(def || { name: '' }) === 'list-level-style-number' && !!attr(def, 'num-format');
          const first = Number(attr(def, 'start-value')) || 1, before = attr(k, 'continue-list');
          if (level === 1) n = (before && counts.get(before)) || (attr(k, 'continue-numbering') === 'true' && counts.get(name)) || [];
          else n.length = Math.min(n.length, level);
          let start = 0;
          const marks = [], items = els(k).filter((x) => /list-(item|header)/.test(nameOf(x))).map((it) => {
            const bare = nameOf(it) === 'list-header' || (els(it).length > 0 && els(it).every((x) => nameOf(x) === 'list')); // only a deeper list: it has no number of its own
            if (!bare) n[level] = Number(attr(it, 'start-value')) || (n[level] ?? first - 1) + 1;
            if (!bare) start ||= n[level] - marks.length;
            marks.push(bare ? '' : markOf(defs, level, n));
            const inside = blocks(it, name, level + 1, n);
            n.length = Math.min(n.length, level + 1);
            return inside;
          });
          if (level === 1) { counts.set(name, n); const id = attr(k, 'id'); if (id) counts.set(id, n); }
          start = Math.max(1, start || first);
          // Numbered headings are written as a list: they are still headings, with their number in front.
          if (items.length && items.every((it) => it[0]?.t === 'h')) { items.forEach((it, i) => { if (ordered) named(it[0], marks[i]); out.push(...it); }); break; }
          out.push({ t: 'list', ordered, start, items, ...(ordered ? ownMarks(marks, start) : {}) });
          break;
        }
        case 'table': out.push(table(k)); break;
        case 'section': case 'text-box': case 'index-body': case 'table-of-content': out.push(...blocks(k)); break;
        case 'frame': { const f = frame(k); if (f) out.push(...(f.boxed || [f.image ? { t: 'img', ...f } : { t: 'p', runs: [f] }])); break; }
        default:
      }
    }
    return out;
  }
  function table(k) {
    const rows = [];
    let head = 0;
    const walk = (el, isHead) => {
      for (const r of els(el)) {
        const n = nameOf(r);
        if (n === 'table-header-rows') { walk(r, true); continue; }
        if (n === 'table-rows') { walk(r, isHead); continue; }
        if (n !== 'table-row') continue;
        const row = [];
        for (const c of els(r, 'table-cell')) {
          const cell = { blocks: blocks(c) };
          const cs = Number(attr(c, 'number-columns-spanned')) || 1, rs = Number(attr(c, 'number-rows-spanned')) || 1;
          if (cs > 1) cell.colspan = cs;
          if (rs > 1) cell.rowspan = rs;
          const own = styles.get(attr(c, 'style-name') || attr(r, 'default-cell-style-name')), color = el1(own, 'table-cell-properties')?.attrs['fo:background-color'] || '';
          if (/^#[0-9a-f]{6}$/i.test(color) && !/^#ffffff$/i.test(color)) cell.fill = color.toLowerCase();
          for (let i = Math.min(50, Number(attr(c, 'number-columns-repeated')) || 1); i > 0; i--) row.push(cell);
        }
        if (isHead) head++;
        rows.push(row);
      }
    };
    walk(k, false);
    const own = (el) => els(el).flatMap((c) => (nameOf(c) === 'table-column' ? [c] : /^table-(columns|header-columns|column-group)$/.test(nameOf(c)) ? own(c) : []));
    const widths = own(k).flatMap((c) => Array(Math.min(60, Number(attr(c, 'number-columns-repeated')) || 1)).fill(odLength(attr(el1(styles.get(attr(c, 'style-name')), 'table-column-properties'), 'column-width')) || 0));
    const across = Math.max(...rows.map((r) => r.reduce((a, c) => a + (c.colspan || 1), 0)), 0);
    return { t: 'table', head, rows, ...(widths.length === across && widths.every(Boolean) ? { widths } : {}) };
  }
  const meta = zip['meta.xml'] ? parseXml(zip['meta.xml']) : null;
  return { title: textOf(find(meta, 'title')[0]).trim() || undefined, ...pageOf(), blocks: blocks(el1(root, 'body', 'text')) };

  /** The page and what it repeats come from the first page style. */
  function pageOf() {
    const master = find(common, 'master-page').find((m) => attr(m, 'name') === 'Standard') || find(common, 'master-page')[0];
    const layout = find(common, 'page-layout').find((l) => attr(l, 'name') === attr(master, 'page-layout-name'));
    const pp = el1(layout, 'page-layout-properties'), len = (el, k) => odLength(el?.attrs[`fo:${k}`]);
    const width = len(pp, 'page-width'), height = len(pp, 'page-height');
    if (!(width > 100 && height > 100 && width < 3000 && height < 3000)) return {};
    const side = (k) => len(pp, `margin-${k}`) ?? len(pp, 'margin') ?? 56;
    const area = (k) => { const h = el1(layout, `${k}-style`, 'header-footer-properties'); return attr(h, 'dynamic-spacing') === 'true' && len(h, 'min-height') ? len(h, 'min-height') : (len(h, 'min-height') ?? odLength(h?.attrs['svg:height']) ?? 14) + (len(h, k === 'header' ? 'margin-bottom' : 'margin-top') ?? 0); };
    const part = (k) => { const own = el1(master, k); const b = own ? blocks(own).filter((x) => x.runs?.length || !x.runs) : []; return b.length ? b : undefined; };
    const header = part('header'), footer = part('footer');
    const margin = [side('top') + (header ? area('header') : 0), side('right'), side('bottom') + (footer ? area('footer') : 0), side('left')].map((m) => Math.max(18, m));
    return { page: { width, height, margin }, ...(header || footer ? { running: { header, footer, top: side('top'), bottom: side('bottom') } } : {}) };
  }
}
