// Word (.docx) to the common document shape.
import { unzip } from '../zip.js';
import { parseXml, els, el1, attr, textOf, nameOf, find } from '../xml.js';
import { tidyRuns, safeHref, numeral, ownMarks, isSerif, lookOf, symbol } from './model.js';
import { pictureOf } from '../metafile.js';
import { readChart } from '../slides/read-chart.js';
import { painter, readTheme } from '../slides/colors.js';
import { Fail } from '../fail.js';

const on = (el) => !!el && !/^(0|false|off|none)$/i.test(attr(el, 'val') ?? 'true');
const twips = (v) => (v == null || !Number.isFinite(Number(v)) ? undefined : Number(v) / 20);

export function readDocx(bytes) {
  const zip = unzip(bytes);
  const rootRels = rels(zip, '_rels/.rels');
  const mainPath = Object.values(rootRels).find((r) => /officeDocument$/.test(r.type))?.target || 'word/document.xml';
  if (!zip[mainPath]) throw new Fail('DAMAGED');
  const dir = mainPath.slice(0, mainPath.lastIndexOf('/') + 1);
  const part = (name) => (zip[dir + name] ? parseXml(zip[dir + name]) : null);
  let links = rels(zip, `${dir}_rels/${mainPath.slice(dir.length)}.rels`, dir);
  const letters = readLetters(part('theme/theme1.xml'));
  const styles = readStyles(part('styles.xml'), letters);
  const numbering = readNumbering(part('numbering.xml'));
  const notes = readNotes(part('footnotes.xml'), 'footnote', readNotes(part('endnotes.xml'), 'endnote', new Map()));
  const usedNotes = [];
  const body = el1(parseXml(zip[mainPath]), 'body');
  if (!body) throw new Fail('DAMAGED');

  function runProps(rPr, base = {}) {
    const r = { ...base };
    for (const e of els(rPr)) {
      switch (nameOf(e)) {
        case 'b': r.b = on(e) || undefined; break;
        case 'i': r.i = on(e) || undefined; break;
        case 'u': r.u = (attr(e, 'val') !== 'none') || undefined; break;
        case 'strike': case 'dstrike': r.s = on(e) || undefined; break;
        case 'caps': r.caps = on(e) || undefined; break;
        case 'vanish': r.hidden = on(e) || undefined; break;
        case 'vertAlign': r.sup = attr(e, 'val') === 'superscript' || undefined; r.sub = attr(e, 'val') === 'subscript' || undefined; break;
        case 'color': { const v = attr(e, 'val'); r.color = /^[0-9a-f]{6}$/i.test(v) && v !== '000000' ? `#${v.toLowerCase()}` : undefined; break; }
        case 'sz': r.size = Number(attr(e, 'val')) / 2 || undefined; break;
        case 'rFonts': Object.assign(r, letters(e)); break;
        case 'rStyle': { const s = styles.get(attr(e, 'val')); if (s) Object.assign(r, s.run, r); break; }
        default:
      }
    }
    return r;
  }

  function image(relId, width, height, alt) {
    const link = links[relId];
    const data = link && !link.external ? zip[link.target] : null;
    if (!data) return null;
    const image = pictureOf(data);
    if (!image) return null;
    return { image, alt: alt || '', width, height };
  }

  function drawing(e, out) {
    for (const c of find(e, 'chart').slice(0, 1)) {
      const at = links[attr(c, 'id')]?.target, size = find(e, 'extent')[0], width = Number(attr(size, 'cx')) / 12700, height = Number(attr(size, 'cy')) / 12700;
      if (!zip[at] || !(width > 4 && height > 4)) continue;
      const look = readTheme(part('theme/theme1.xml')), chart = readChart(parseXml(zip[at]), painter(look, { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }, () => null), look, textOf, 10);
      if (chart) out.push({ boxed: [{ t: 'chart', chart, width, height }] });
    }
    for (const blip of find(e, 'blip')) {
      const ext = find(e, 'extent')[0] || find(e, 'ext')[0];
      const alt = attr(find(e, 'docPr')[0], 'descr') || '';
      const im = image(attr(blip, 'embed'), Number(attr(ext, 'cx')) / 12700 || undefined, Number(attr(ext, 'cy')) / 12700 || undefined, alt);
      if (im) out.push(im);
    }
    for (const box of find(e, 'txbxContent')) out.push({ boxed: blocksOf(box) });
  }

  function runs(el, base, out = []) {
    let inField = 0, fieldText = false, code = '';
    for (const e of els(el)) {
      switch (nameOf(e)) {
        case 'r': {
          const pr = runProps(el1(e, 'rPr'), base);
          for (const c of els(e)) {
            const n = nameOf(c);
            if (n === 'fldChar') {
              const k = attr(c, 'fldCharType');
              if (k === 'begin') { inField++; fieldText = false; code = ''; } else if (k === 'separate') fieldText = true; else if (k === 'end') { inField = Math.max(0, inField - 1); fieldText = false; }
            } else if (n === 'instrText') code += textOf(c);
            else if (inField && !fieldText) continue;
            else if (pr.hidden) continue;
            else if (n === 't') out.push({ ...pr, text: pr.caps ? textOf(c).toUpperCase() : textOf(c), ...(inField ? counter(code) : {}) });
            else if (n === 'tab' || n === 'ptab') out.push({ ...pr, text: '\t' });
            else if (n === 'noBreakHyphen') out.push({ ...pr, text: '\u2011' });
            else if (n === 'sym') out.push({ ...pr, text: symbol(parseInt(attr(c, 'char'), 16)) });
            else if (n === 'br') out.push(attr(c, 'type') === 'page' ? { pageBreak: true } : { br: true });
            else if (n === 'cr') out.push({ br: true });
            else if (n === 'drawing' || n === 'pict' || n === 'object') {
              if (n === 'drawing') drawing(c, out);
              else for (const v of find(c, 'imagedata')) { const im = image(attr(v, 'id'), ...vmlSize(find(c, 'shape')[0])); if (im) out.push(im); }
            } else if (n === 'AlternateContent') {
              const pick = el1(c, 'Choice') || el1(c, 'Fallback');
              const before = out.length;
              for (const d of find(pick, 'drawing')) drawing(d, out);
              if (out.length === before) for (const v of find(el1(c, 'Fallback'), 'imagedata')) { const im = image(attr(v, 'id')); if (im) out.push(im); }
            } else if (n === 'footnoteReference' || n === 'endnoteReference') {
              const id = `${n === 'endnoteReference' ? 'e' : 'f'}${attr(c, 'id')}`;
              if (notes.has(id)) { usedNotes.push(notes.get(id)); out.push({ text: String(usedNotes.length), sup: true }); }
            }
          }
          break;
        }
        case 'hyperlink': {
          const link = links[attr(e, 'id')];
          const href = link?.external ? safeHref(link.target) : '';
          runs(e, { ...base, ...(href ? { href } : {}) }, out);
          break;
        }
        case 'fldSimple': { const own = counter(attr(e, 'instr')); runs(e, { ...base, ...own }, out); break; }
        case 'ins': case 'smartTag': case 'sdt': case 'sdtContent': case 'moveTo': case 'dir': case 'bdo':
          runs(e, base, out);
          break;
        case 'oMath': case 'oMathPara': out.push({ ...base, text: textOf(e) }); break;
        default: // deletions, bookmarks, comments
      }
    }
    return out;
  }

  function paragraph(e) {
    const pPr = el1(e, 'pPr');
    const style = styles.get(attr(el1(pPr, 'pStyle'), 'val')) || styles.get('#default') || { run: styles.get('#base') };
    const jc = attr(el1(pPr, 'jc'), 'val') ?? style.align;
    const align = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[jc];
    const outline = attr(el1(pPr, 'outlineLvl'), 'val') ?? style.level;
    const level = outline != null && Number(outline) < 9 ? Math.min(6, Number(outline) + 1) : 0;
    const heading = level > 0;
    const all = runs(e, { ...style.run });
    // Headings already look like headings: their size and color go apart, for a format that can keep them.
    const look = heading ? lookOf(all) : {}, own = style.run || {};
    const list = heading ? all.map((r) => (r.text ? { ...r, size: undefined, b: look.look?.b ? undefined : r.b, i: r.i === own.i ? undefined : r.i, color: r.color === own.color ? undefined : r.color } : r)) : all;
    const out = [];
    if (on(el1(pPr, 'pageBreakBefore'))) out.push({ t: 'break' });
    let cur = [];
    const push = (last) => {
      const rs = tidyRuns(cur);
      cur = [];
      const only = rs.filter((r) => r.image);
      if (only.length && rs.every((r) => r.image || !r.text?.trim())) { for (const r of only) out.push({ t: 'img', image: r.image, alt: r.alt, width: r.width, height: r.height, align }); return; }
      if (!rs.length && !last) return;
      if (heading && rs.length) out.push({ t: 'h', level, runs: rs, align, ...look });
      else out.push({ t: 'p', runs: rs, ...(align ? { align } : {}) });
    };
    for (const r of list) {
      if (r.pageBreak) { push(false); out.push({ t: 'break' }); } else if (r.boxed) { push(false); out.push(...r.boxed); } else cur.push(r);
    }
    push(out.length === 0 || cur.length > 0);
    // Here a part ends. The next one opens a page, unless it says it goes on in this one and the page is the same.
    const ends = sections.indexOf(el1(pPr, 'sectPr')) + 1;
    if (ends > 0 && ends < sections.length) {
      const [was, next] = [pages[ends - 1], pages[ends]], turned = was && next && (Math.abs(was.width - next.width) > 1 || Math.abs(was.height - next.height) > 1);
      if (turned || attr(el1(sections[ends], 'type'), 'val') !== 'continuous') out.push({ t: 'break', ...(next ? { next: ends } : {}) });
    }
    const numPr = el1(pPr, 'numPr');
    const numId = attr(el1(numPr, 'numId'), 'val') ?? style.numId;
    if (numId && numId !== '0') {
      const ilvl = Number(attr(el1(numPr, 'ilvl'), 'val') ?? style.ilvl ?? 0);
      const lvl = numbering(numId, ilvl);
      if (heading) {
        const title = lvl?.mark && out.find((b) => b.t === 'h');
        if (title) title.runs = tidyRuns([{ ...title.runs[0], text: `${lvl.mark} `, br: undefined, image: undefined }, ...title.runs]);
        return out;
      }
      if (lvl) lvl.indent = leftOf(pPr) ?? style.indent ?? lvl.indent;
      if (lvl) return out.map((b) => (b.t === 'p' || b.t === 'img' ? { item: true, ilvl, numId, ...lvl, block: b } : b));
    }
    return out;
  }

  function table(e) {
    const widths = els(el1(e, 'tblGrid'), 'gridCol').map((g) => twips(attr(g, 'w')) || 0);
    const rows = [];
    const open = []; // vertical merges still running, by column
    let head = 0;
    for (const tr of rowsOf(e)) {
      if (on(el1(tr, 'trPr', 'tblHeader')) && head === rows.length) head++;
      const row = [];
      let col = Number(attr(el1(tr, 'trPr', 'gridBefore'), 'val') || 0);
      for (let k = 0; k < col; k++) row.push({ blocks: [] });
      for (const tc of cellsOf(tr)) {
        const tcPr = el1(tc, 'tcPr');
        const span = Math.max(1, Number(attr(el1(tcPr, 'gridSpan'), 'val')) || 1);
        const merge = el1(tcPr, 'vMerge');
        const fill = attr(el1(tcPr, 'shd'), 'fill');
        if (merge && attr(merge, 'val') !== 'restart' && open[col]) { open[col].rowspan = (open[col].rowspan || 1) + 1; } else {
          const cell = { blocks: blocksOf(tc) };
          if (span > 1) cell.colspan = span;
          if (/^[0-9a-f]{6}$/i.test(fill || '') && !/^ffffff$/i.test(fill)) cell.fill = `#${fill.toLowerCase()}`;
          row.push(cell);
          for (let k = col; k < col + span; k++) open[k] = merge ? cell : null;
        }
        col += span;
      }
      rows.push(row);
    }
    return { t: 'table', head, rows, ...(widths.some(Boolean) ? { widths } : {}) };
  }
  const through = (el, name) => els(el).flatMap((k) => (nameOf(k) === name ? [k] : ['sdt', 'sdtContent', 'ins', 'customXml'].includes(nameOf(k)) ? through(k, name) : []));
  const rowsOf = (e) => through(e, 'tr');
  const cellsOf = (e) => through(e, 'tc');

  function blocksOf(el) {
    const flat = [];
    for (const e of els(el)) {
      const n = nameOf(e);
      if (n === 'p') flat.push(...paragraph(e));
      else if (n === 'tbl') flat.push(table(e));
      else if (['sdt', 'sdtContent', 'ins', 'customXml'].includes(n)) flat.push(...blocksOf(e));
      else if (n === 'AlternateContent') flat.push(...blocksOf(el1(e, 'Choice') || el1(e, 'Fallback')));
    }
    return nestLists(byIndent(flat));
  }

  // Each part of the document can have a page of its own (a wide table on a page lying down).
  const sections = [...els(body, 'p').map((p) => el1(p, 'pPr', 'sectPr')).filter(Boolean), el1(body, 'sectPr')];
  const pages = sections.map(pageOf);
  const blocks = trimEmpty(blocksOf(body));
  if (usedNotes.length) {
    blocks.push({ t: 'hr' });
    blocks.push({ t: 'list', ordered: true, start: 1, items: usedNotes.map((n) => blocksOf(n)) });
  }
  const running = sections.map((sect, i) => pages[i] && runningOf(sect));
  for (const b of blocks) if (b.next) { b.page = pages[b.next]; b.running = running[b.next] || undefined; delete b.next; }
  const core = zip['docProps/core.xml'] ? parseXml(zip['docProps/core.xml']) : null;
  return { title: textOf(el1(core, 'title')).trim() || undefined, page: pages[0], blocks, ...(running[0] ? { running: running[0] } : {}) };

  function pageOf(sect) {
    const size = el1(sect, 'pgSz'), mar = el1(sect, 'pgMar'), width = twips(attr(size, 'w')), height = twips(attr(size, 'h'));
    return width > 100 && height > 100 && width < 3000 && height < 3000
      ? { width, height, margin: ['top', 'right', 'bottom', 'left'].map((k) => Math.max(18, Math.abs(twips(attr(mar, k)) ?? 72))) } : undefined;
  }
  /** Header and footer of a part: the ones it doesn't name are those of the part before. Each is a file of its own, with its own pictures. */
  function runningOf(sect) {
    const mar = el1(sect, 'pgMar');
    const read = (kind, type) => {
      const ref = sections.slice(0, sections.indexOf(sect) + 1).flatMap((k) => els(k, `${kind}Reference`)).findLast((r) => (attr(r, 'type') || 'default') === type);
      const path = ref && mainLinks[ref.attrs['r:id'] ?? attr(ref, 'id')]?.target;
      if (!path || !zip[path]) return undefined;
      const at = path.lastIndexOf('/') + 1;
      links = rels(zip, `${path.slice(0, at)}_rels/${path.slice(at)}.rels`, path.slice(0, at));
      const blocks = trimEmpty(blocksOf(parseXml(zip[path])));
      links = mainLinks;
      return blocks.length ? blocks : undefined;
    };
    const mainLinks = links;
    const header = read('header', 'default'), footer = read('footer', 'default');
    const first = on(el1(sect, 'titlePg')) ? { header: read('header', 'first'), footer: read('footer', 'first') } : undefined;
    if (!header && !footer && !first?.header && !first?.footer) return null;
    return { header, footer, first, top: twips(attr(mar, 'header')) ?? 36, bottom: twips(attr(mar, 'footer')) ?? 36 };
  }
}
/** The fields that count pages. The rest keep the text they had. */
export function counter(code) { const m = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.exec(code || ''); return m ? { page: /^page$/i.test(m[1]) ? 'n' : 'of' } : {}; }

const leftOf = (pPr) => { const i = el1(pPr, 'ind'); return twips(attr(i, 'left') ?? attr(i, 'start')); };
/** Styles such as "List Bullet 2" are lists of their own, only further in: they go inside the one before. */
export function byIndent(flat) {
  let seen = [], shift = new Map();
  for (const it of flat) {
    if (!it.item) { seen = []; shift = new Map(); continue; }
    const own = it.ilvl;
    if (!shift.has(it.numId)) {
      const last = seen.at(-1), peer = seen.findLast((o) => Math.abs(o.indent - it.indent) <= 6);
      shift.set(it.numId, !last ? 0 : Math.max(0, (peer ? peer.ilvl : last.indent < it.indent - 6 ? last.ilvl + 1 : own) - own));
    }
    it.ilvl = own + shift.get(it.numId);
    seen.push(it);
  }
  return flat;
}

/** Word stores lists as loose paragraphs with a level: put them back together. */
export function nestLists(flat) {
  const out = [];
  let i = 0;
  const take = (level) => {
    const first = flat[i];
    const list = { t: 'list', ordered: first.ordered, start: first.start, items: [] }, marks = [];
    while (i < flat.length && flat[i].item) {
      const it = flat[i];
      if (it.ilvl < level || (it.ilvl === level && it.numId !== first.numId)) break;
      if (it.ilvl > level) { const sub = take(it.ilvl); if (!list.items.length) { list.items.push([]); marks.push(''); } list.items.at(-1).push(sub); continue; }
      list.items.push([it.block]);
      marks.push(it.mark || '');
      i++;
    }
    if (list.ordered && first.mark) Object.assign(list, ownMarks(marks, list.start));
    return list;
  };
  while (i < flat.length) {
    if (!flat[i].item) { out.push(flat[i++]); continue; }
    out.push(take(flat[i].ilvl));
  }
  return out;
}

function trimEmpty(blocks) {
  const empty = (b) => b.t === 'p' && !b.runs.length;
  while (blocks.length && empty(blocks.at(-1))) blocks.pop();
  return blocks;
}

export function rels(zip, path, dir = '') {
  const out = {};
  if (!zip[path]) return out;
  for (const r of els(parseXml(zip[path]), 'Relationship')) {
    const external = attr(r, 'TargetMode') === 'External';
    const target = attr(r, 'Target') || '';
    out[attr(r, 'Id')] = { type: attr(r, 'Type') || '', external, target: external ? target : resolvePath(dir, target) };
  }
  return out;
}
export function resolvePath(dir, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dir + target).split('/');
  const out = [];
  for (const s of parts) { if (s === '..') out.pop(); else if (s !== '.' && s !== '') out.push(s); }
  return out.join('/');
}

/** What a font says about the look of the letters. A document can name one, or point to those of its theme. */
function readLetters(theme) {
  const of = (k) => attr(el1(find(theme, k)[0], 'latin'), 'typeface') || '';
  const own = theme ? { major: of('majorFont'), minor: of('minorFont') } : {};
  return (e) => {
    const from = attr(e, 'asciiTheme') || attr(e, 'hAnsiTheme'), name = (from && own[/^major/.test(from) ? 'major' : 'minor']) || attr(e, 'ascii') || attr(e, 'hAnsi');
    return name ? { code: /courier|consolas|mono|menlo/i.test(name) || undefined, serif: isSerif(name) || undefined } : {};
  };
}

function readStyles(root, letters) {
  const raw = new Map();
  for (const s of els(root, 'style')) raw.set(attr(s, 'styleId'), s);
  const done = new Map();
  // What every paragraph starts from.
  const first = el1(root, 'docDefaults', 'rPrDefault', 'rPr'), base = { ...(el1(first, 'rFonts') ? letters(el1(first, 'rFonts')) : {}) }, size = Number(attr(el1(first, 'sz'), 'val')) / 2;
  if (size) base.size = size;
  done.set('#base', base);
  const resolve = (id, depth = 0) => {
    if (done.has(id)) return done.get(id);
    const s = raw.get(id);
    if (!s || depth > 12) return null;
    const up = resolve(attr(el1(s, 'basedOn'), 'val'), depth + 1) || { run: attr(s, 'type') === 'paragraph' ? base : {} };
    const out = { run: { ...up.run }, align: up.align, level: up.level, numId: up.numId, ilvl: up.ilvl, indent: up.indent };
    const name = attr(el1(s, 'name'), 'val') || '';
    const pPr = el1(s, 'pPr');
    out.align = attr(el1(pPr, 'jc'), 'val') ?? out.align;
    out.level = attr(el1(pPr, 'outlineLvl'), 'val') ?? /^heading (\d)$/i.exec(name)?.[1] - 1;
    if (!(out.level >= 0)) out.level = /^title$/i.test(name) ? 0 : up.level;
    out.numId = attr(el1(pPr, 'numPr', 'numId'), 'val') ?? out.numId;
    out.ilvl = attr(el1(pPr, 'numPr', 'ilvl'), 'val') ?? out.ilvl;
    out.indent = leftOf(pPr) ?? out.indent;
    for (const e of els(el1(s, 'rPr'))) {
      const n = nameOf(e);
      if (n === 'b') out.run.b = on(e) || undefined;
      else if (n === 'i') out.run.i = on(e) || undefined;
      else if (n === 'rFonts') Object.assign(out.run, letters(e));
      else if (n === 'sz') out.run.size = Number(attr(e, 'val')) / 2 || undefined;
      else if (n === 'color') { const v = attr(e, 'val'); out.run.color = /^[0-9a-f]{6}$/i.test(v) && v !== '000000' ? `#${v.toLowerCase()}` : undefined; }
    }
    done.set(id, out);
    if (attr(s, 'default') === '1' && attr(s, 'type') === 'paragraph') done.set('#default', out);
    return out;
  };
  for (const id of raw.keys()) resolve(id);
  return done;
}

export function readNumbering(root) {
  const abstract = new Map(els(root, 'abstractNum').map((a) => [attr(a, 'abstractNumId'), a]));
  const nums = new Map(els(root, 'num').map((n) => [attr(n, 'numId'), n]));
  // Word counts by the list's design, so a list goes on after a paragraph in between.
  const counts = new Map(), used = new Set();
  /** The next number of a list: { ordered, start, mark, indent }. mark is what is read: "3.", "b)", "2.1.", "CLÁUSULA IV.-" */
  return (numId, ilvl) => {
    const num = nums.get(String(numId));
    if (!num) return null;
    const key = attr(el1(num, 'abstractNumId'), 'val'), abs = abstract.get(key);
    const over = (k) => els(num, 'lvlOverride').find((l) => Number(attr(l, 'ilvl')) === k);
    const level = (k) => el1(over(k), 'lvl') || els(abs, 'lvl').find((l) => Number(attr(l, 'ilvl')) === k);
    const first = (k) => Number(attr(el1(over(k), 'startOverride'), 'val') ?? attr(el1(level(k), 'start'), 'val') ?? 1);
    const lvl = level(ilvl), kind = attr(el1(lvl, 'numFmt'), 'val') || 'bullet', text = attr(el1(lvl, 'lvlText'), 'val') ?? `%${ilvl + 1}.`;
    const indent = leftOf(el1(lvl, 'pPr')) ?? 0;
    if (kind === 'bullet') return { ordered: false, start: 1, indent };
    const n = counts.get(key) || counts.set(key, []).get(key);
    if (!used.has(numId)) { used.add(numId); for (let k = 0; k < 9; k++) if (el1(over(k), 'startOverride')) n[k] = undefined; }
    n[ilvl] = n[ilvl] === undefined ? first(ilvl) : n[ilvl] + 1;
    n.length = ilvl + 1;
    if (kind === 'none' && !/[^%\d\s]/.test(text)) return null;
    const legal = on(el1(lvl, 'isLgl'));
    const mark = text.replace(/%([1-9])/g, (_, d) => {
      const k = d - 1, of = attr(el1(level(k), 'numFmt'), 'val');
      if (k > ilvl || of === 'none') return '';
      const v = (n[k] ??= first(k));
      return of === 'decimalZero' && v < 10 ? `0${v}` : numeral(v, legal ? '1' : { lowerLetter: 'a', upperLetter: 'A', lowerRoman: 'i', upperRoman: 'I' }[of]);
    }).trim();
    return { ordered: true, start: n[ilvl], mark, indent };
  };
}

export function readNotes(root, kind, into) {
  for (const n of els(root, kind)) if (!attr(n, 'type')) into.set(`${kind[0]}${attr(n, 'id')}`, n);
  return into;
}

export function vmlSize(shape) {
  const s = attr(shape, 'style') || '';
  const g = (k) => { const m = new RegExp(`(?:^|;)${k}:([\\d.]+)(pt|in|px)?`).exec(s); return m ? Number(m[1]) * ({ in: 72, px: 0.75 }[m[2]] || 1) : undefined; };
  return [g('width'), g('height')];
}
