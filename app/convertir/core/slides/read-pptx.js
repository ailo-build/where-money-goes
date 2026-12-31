// PowerPoint (.pptx): each slide as things at their place (to print it), or as text to edit.
//
// deck  { width, height, title?, slides: [ { back: fill, items, title? } ] }      points, y grows downwards
// item  { x, y, w, h, turns?: [ { cx, cy, deg, fx?, fy? } ], paths?: [ { path, fill, line } ], fill?, line?, image?, crop?, text?, table?, chart?, role? }
// fill  { color, alpha }  or  { stops, angle, radial }  or  { image, crop }
// text  { paras: [ { runs, align?, left, first, before, after, lead, exact?, bullet?: { text, color, size } } ], inset: [ l, t, r, b ], anchor, wrap, scale, fits }
import { unzip } from '../zip.js';
import { parseXml, els, el1, attr, textOf, nameOf, find } from '../xml.js';
import { rels } from '../doc/read-docx.js';
import { faceOf } from '../doc/faces.js';
import { numeral, safeHref, tidyRuns } from '../doc/model.js';
import { pictureOf } from '../metafile.js';
import { Fail } from '../fail.js';
import { adjustments, custom, box, textRoom, shapeOf, OPEN } from './shapes.js';
import { readTheme, painter } from './colors.js';
import { readChart } from './read-chart.js';

const pt = (v) => (Number(v) || 0) / 12700;
const yes = (v) => v === '1' || v === 'true';
const MAP = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
/** The numbers of the usual style of a table, one for each color of the theme and the one without color. */
const MEDIUM = ['5C22544A', '21E4AEA4', 'F5AB1C69', '00A15C55', '7DF18680', '93296810', '073A0DAA'];
const KIND = { ctrTitle: 'title', subTitle: 'body', obj: 'body', body: 'body', title: 'title' };

/** The size of the letters with ours, which take the place of those of the file. */
export const fitted = ({ size, font, b }) => (size || 18) * faceOf(font || '').k[b ? 1 : 0];
/** With feet, as wide as each other, or neither: what a run of text carries. */
export const footed = (font) => { const { serif, code } = faceOf(font || ''); return { ...(serif ? { serif } : {}), ...(code ? { code } : {}) }; };
/** How tall a line is with the letters that it was written with, against ours: the biggest of the runs says it. */
export function tallness(list) {
  const r = list.reduce((a, k) => ((k.size || 18) > (a.size || 18) ? k : a));
  return ((r.size || 18) * faceOf(r.font || '').lead) / fitted(r) / 1.2;
}

export function readPptx(bytes) {
  const zip = unzip(bytes), main = Object.values(rels(zip, '_rels/.rels')).find((r) => /officeDocument$/.test(r.type))?.target || 'ppt/presentation.xml';
  if (!zip[main]) throw new Fail('DAMAGED');
  const parts = new Map();
  /** A part of the file with the ones it points to. */
  function part(path) {
    if (!path || !zip[path]) return null;
    if (!parts.has(path)) { const at = path.lastIndexOf('/') + 1; parts.set(path, { path, root: parseXml(zip[path]), links: rels(zip, `${path.slice(0, at)}_rels/${path.slice(at)}.rels`, path.slice(0, at)) }); }
    return parts.get(path);
  }
  const linked = (p, kind) => part(Object.values(p?.links || {}).find((r) => r.type.endsWith(`/${kind}`))?.target);
  const show = part(main), size = el1(show.root, 'sldSz'), width = pt(attr(size, 'cx')) || 960, height = pt(attr(size, 'cy')) || 540;
  const slides = [];
  let n = Number(attr(show.root, 'firstSlideNum') ?? 1) - 1;
  for (const id of els(el1(show.root, 'sldIdLst'), 'sldId')) {
    const p = part(show.links[id.attrs['r:id'] ?? Object.entries(id.attrs).find(([k]) => /:id$/.test(k))?.[1]]?.target);
    if (!p) continue;
    n++;
    // Like a hidden sheet: whoever hid it doesn't expect to see it printed.
    if (attr(p.root, 'show') === '0' || attr(p.root, 'show') === 'false') continue;
    slides.push(slideOf(p, n));
  }
  if (!slides.length) throw new Fail('EMPTY');
  const core = zip['docProps/core.xml'] ? parseXml(zip['docProps/core.xml']) : null, title = textOf(el1(core, 'title')).trim();
  return { width, height, title: /^(powerpoint presentation|presentaci[oó]n de powerpoint)$/i.test(title) ? undefined : title || undefined, slides };

  function slideOf(slide, number) {
    const layout = linked(slide, 'slideLayout'), master = linked(layout, 'slideMaster'), theme = readTheme(linked(master, 'theme')?.root);
    const map = { ...MAP, ...(el1(master?.root, 'clrMap')?.attrs || {}) };
    for (const p of [layout, slide]) Object.assign(map, el1(p?.root, 'clrMapOvr', 'overrideClrMapping')?.attrs || {});
    const masterText = el1(master?.root, 'txStyles');
    let here = slide; // the part whose links are in use
    const imageOf = (f) => {
      const blip = el1(f, 'blip'), svg = find(blip, 'svgBlip')[0];
      const get = (el) => { const id = el && (attr(el, 'embed') ?? attr(el, 'link')), link = id && here.links[id], data = link && !link.external ? zip[link.target] : null; return data ? pictureOf(data) : null; };
      const image = get(blip) || get(svg);
      if (!image) return null;
      const cut = el1(f, 'srcRect'), crop = ['l', 't', 'r', 'b'].map((k) => Number(attr(cut, k)) / 100000 || 0), alpha = Number(attr(el1(blip, 'alphaModFix'), 'amt')) / 100000;
      return { image, ...(crop.some(Boolean) ? { crop } : {}), alpha: Number.isFinite(alpha) ? alpha : 1 };
    };
    const paint = painter(theme, map, imageOf);

    // ---- what a placeholder takes from the layout and the master --------------------------
    const holders = (p) => find(el1(p?.root, 'cSld', 'spTree'), 'ph').length ? els(el1(p.root, 'cSld', 'spTree')).filter((s) => phOf(s)) : [];
    const onLayout = holders(layout), onMaster = holders(master);
    function phOf(s) { for (const k of ['nvSpPr', 'nvPicPr', 'nvGraphicFramePr']) { const ph = el1(s, k, 'nvPr', 'ph'); if (ph) return ph; } return null; }
    function parentsOf(ph) {
      if (!ph) return [];
      const type = attr(ph, 'type') || 'obj', idx = attr(ph, 'idx');
      const a = (idx != null && onLayout.find((s) => attr(phOf(s), 'idx') === idx)) || onLayout.find((s) => (attr(phOf(s), 'type') || 'obj') === type) || (KIND[type] === 'title' && onLayout.find((s) => KIND[attr(phOf(s), 'type')] === 'title')) || null;
      const kind = KIND[(a && attr(phOf(a), 'type')) || type] || type;
      const b = onMaster.find((s) => { const t = attr(phOf(s), 'type') || 'obj'; return t === type || (KIND[t] || t) === kind; });
      return [a, b].filter(Boolean);
    }

    // ---- text ---------------------------------------------------------------------------
    function paraProps(pPr, into) {
      if (!pPr) return into;
      for (const [k, name] of [['algn', 'align'], ['marL', 'left'], ['indent', 'first']]) if (attr(pPr, k) != null) into[name] = name === 'align' ? attr(pPr, k) : pt(attr(pPr, k));
      for (const e of els(pPr)) {
        const pct = Number(attr(el1(e, 'spcPct'), 'val')) / 100000, pts = Number(attr(el1(e, 'spcPts'), 'val')) / 100;
        switch (nameOf(e)) {
          case 'lnSpc': into.lead = Number.isFinite(pct) ? { by: pct } : { pts }; break;
          case 'spcBef': into.before = Number.isFinite(pct) ? { by: pct } : { pts }; break;
          case 'spcAft': into.after = Number.isFinite(pct) ? { by: pct } : { pts }; break;
          case 'buNone': into.bullet = null; break;
          case 'buChar': into.bullet = { char: attr(e, 'char') }; break;
          case 'buAutoNum': into.bullet = { auto: attr(e, 'type') || 'arabicPeriod', start: Number(attr(e, 'startAt')) || 1 }; break;
          case 'buBlip': into.bullet = { char: '•' }; break;
          case 'buFont': into.markFont = attr(e, 'typeface') || ''; break;
          case 'buClr': into.markColor = paint.color(e)?.color; break;
          case 'buSzPct': into.markSize = Number(attr(e, 'val')) / 100000 || 1; break;
          case 'defRPr': into.run = runProps(e, { ...into.run }); break;
          default:
        }
      }
      return into;
    }
    function runProps(rPr, into, ph) {
      if (!rPr) return into;
      const v = (k) => attr(rPr, k);
      if (v('sz')) into.size = Number(v('sz')) / 100;
      if (v('b') != null) into.b = yes(v('b')) || undefined;
      if (v('i') != null) into.i = yes(v('i')) || undefined;
      if (v('u') != null) into.u = v('u') !== 'none' || undefined;
      if (v('strike') != null) into.s = v('strike') !== 'noStrike' || undefined;
      if (v('cap') != null) into.caps = v('cap') === 'all' || undefined;
      if (v('baseline') != null) { into.sup = Number(v('baseline')) > 0 || undefined; into.sub = Number(v('baseline')) < 0 || undefined; }
      const f = paint.fill(rPr, ph);
      if (f) into.color = f.color || f.stops?.[0].color || into.color;
      if (v('spc') != null) into.track = Number(v('spc')) / 100 || undefined;
      const over = el1(rPr, 'highlight');
      if (over) into.back = paint.color(over)?.color;
      const face = attr(el1(rPr, 'latin'), 'typeface');
      if (face) into.font = face;
      const link = el1(rPr, 'hlinkClick'), to = link && here.links[attr(link, 'id')];
      if (to?.external && safeHref(to.target)) into.href = safeHref(to.target);
      return into;
    }
    const levelOf = (list, lvl) => el1(list, `lvl${lvl + 1}pPr`);
    /** The text of a shape. `chain` goes from the most general style to the one of the shape. */
    function textFrom(body, { ph, parents = [], base = {}, inset } = {}) {
      if (!body) return undefined;
      const type = ph ? attr(ph, 'type') || 'obj' : '', kind = KIND[type] || (ph && attr(phOf(parents.at(-1)), 'type')) || type;
      const styles = [...(ph ? [] : [el1(show.root, 'defaultTextStyle')]), ph ? el1(masterText, kind === 'title' ? 'titleStyle' : kind === 'body' || !kind ? 'bodyStyle' : 'otherStyle') : null, ...parents.toReversed().map((s) => el1(s, 'txBody', 'lstStyle')), el1(body, 'lstStyle')].filter(Boolean);
      const boxes = [el1(body, 'bodyPr'), ...parents.map((s) => el1(s, 'txBody', 'bodyPr'))].filter(Boolean), say = (k) => boxes.map((b) => attr(b, k)).find((v) => v != null);
      const fit = boxes.map((b) => els(b).find((e) => /Autofit$/i.test(nameOf(e)))).find(Boolean), counts = [];
      const paras = els(body, 'p').map((p) => {
        const pPr = el1(p, 'pPr'), lvl = Math.min(8, Number(attr(pPr, 'lvl')) || 0), props = { run: { size: 18, ...base } };
        for (const s of styles) { paraProps(el1(s, 'defPPr'), props); paraProps(levelOf(s, lvl), props); }
        // The color of the style of the shape goes over the general one.
        if (base.color && !ph) props.run.color = base.color;
        for (const s of ph ? [] : [el1(body, 'lstStyle')]) paraProps(levelOf(s, lvl), props);
        paraProps(pPr, props);
        const runs = [], hows = [];
        for (const r of els(p)) {
          const name = nameOf(r);
          if (name === 'br') { runs.push({ br: true, size: runProps(el1(r, 'rPr'), { ...props.run }).size }); continue; }
          if (name !== 'r' && name !== 'fld' && name !== 'AlternateContent') continue;
          const own = runProps(el1(r, 'rPr'), { ...props.run });
          let text = name === 'fld' && attr(r, 'type') === 'slidenum' ? String(number) : name === 'AlternateContent' ? find(r, 't').map(textOf).join('') : textOf(el1(r, 't'));
          if (own.caps) text = text.toUpperCase();
          if (text) { runs.push(...letters(text, own)); hows.push({ ...own, font: named(own.font) }); }
        }
        const end = runProps(el1(p, 'endParaRPr'), { ...props.run }), size = Math.max(...runs.map((r) => r.size || 0), 0) || sized(end), empty = !runs.some((r) => r.text?.trim());
        const space = (v) => (v ? v.pts ?? v.by * size * 1.2 : 0);
        let bullet;
        if (props.bullet && !empty) {
          const how = { color: props.markColor || runs.find((r) => r.text)?.color, size: (runs.find((r) => r.text)?.size || size) * Math.min(1.5, props.markSize || 1) };
          if (props.bullet.auto) { counts.length = lvl + 1; const same = counts[lvl]?.auto === props.bullet.auto ? counts[lvl] : (counts[lvl] = { auto: props.bullet.auto, n: props.bullet.start - 1 }); same.n++; bullet = { text: numbered(same.n, same.auto), ...how }; } else { counts.length = lvl; bullet = { text: mark(props.bullet.char, props.markFont), ...how }; }
        } else if (!empty) counts.length = lvl;
        return { runs: tidyRuns(runs), size, grow: tallness(hows.length ? hows : [{ ...end, font: named(end.font) }]), align: { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[props.align], left: props.left || 0, first: props.first || 0, before: space(props.before), after: space(props.after), lead: props.lead?.by ?? 1, exact: props.lead?.pts, bullet, level: lvl };
      });
      if (!paras.some((p) => p.runs.some((r) => r.text?.trim()))) return undefined;
      const side = (k, d) => (say(k) != null ? pt(say(k)) : d);
      return { paras, inset: inset || [side('lIns', 7.2), side('tIns', 3.6), side('rIns', 7.2), side('bIns', 3.6)], anchor: say('anchor') || 't', wrap: say('wrap') !== 'none', scale: Number(attr(fit, 'fontScale')) / 100000 || 1, tighter: Number(attr(fit, 'lnSpcReduction')) / 100000 || 0, fits: fit ? nameOf(fit) : '', ...(Number(say('numCol')) > 1 ? { cols: Math.min(9, Number(say('numCol'))), gap: pt(say('spcCol')) } : {}), turn: { vert: 90, vert270: -90, eaVert: 90 }[say('vert')] || 0 };
    }
    const named = (font) => (/^\+m[jn]/.test(font || '+mn') ? theme.fonts[/^\+mj/.test(font || '') ? 'major' : 'minor'] : font);
    const sized = (r) => fitted({ size: r.size, font: named(r.font), b: r.b });
    function letters(text, { size, font, caps, ...how }) {
      const sym = /wingdings|webdings|symbol/i.test(font || '');
      return [{ ...how, text: sym ? [...text].map((c) => mark(c, font)).join('') : text, size: sized({ size, font, b: how.b }), ...footed(named(font)) }];
    }

    // ---- things ---------------------------------------------------------------------------
    /** Where something is, inside the groups that hold it. */
    function placeOf(xfrm, frame) {
      const off = el1(xfrm, 'off'), ext = el1(xfrm, 'ext');
      const x = pt(attr(off, 'x')), y = pt(attr(off, 'y')), w = pt(attr(ext, 'cx')), h = pt(attr(ext, 'cy'));
      const at = { x: frame.x + x * frame.kx, y: frame.y + y * frame.ky, w: w * frame.kx, h: h * frame.ky }, deg = Number(attr(xfrm, 'rot')) / 60000 || 0, fx = yes(attr(xfrm, 'flipH')), fy = yes(attr(xfrm, 'flipV'));
      const turns = deg || fx || fy ? [...frame.turns, { cx: at.x + at.w / 2, cy: at.y + at.h / 2, deg, fx, fy }] : frame.turns;
      return { ...at, turns };
    }
    const styled = (s, ref) => { const r = el1(s, 'style', ref), idx = Number(attr(r, 'idx')) || 0; return { idx, ph: r ? paint.color(r) : null }; };
    function lineOf(ln, s) {
      const { idx, ph } = styled(s, 'lnRef'), own = theme.lines[idx - 1], fill = [ln, own].map((k) => (k ? paint.fill(k, ph) : undefined)).find((v) => v !== undefined);
      if (!fill || (!ln && !idx)) return undefined;
      const end = (k) => { const t = attr(el1(ln, k), 'type'); return t && t !== 'none' ? t : undefined; };
      const w = attr(ln, 'w') ?? attr(own, 'w'), dash = attr(el1(ln, 'prstDash') || el1(own, 'prstDash'), 'val');
      return { color: fill.color || fill.stops?.[0].color || '#000000', alpha: fill.alpha ?? 1, w: Math.max(0.25, w != null ? pt(w) : 0.75), dash: dash && dash !== 'solid' ? dash : undefined, head: end('headEnd'), tail: end('tailEnd') };
    }
    /** The shadow of a shape or a picture: its own, or the one of its style. */
    function shadowOf(spPr, s) {
      const own = el1(spPr, 'effectLst'), { idx, ph } = styled(s, 'effectRef'), sh = el1(own || el1(theme.effects[idx - 1], 'effectLst'), 'outerShdw'), c = sh && paint.color(sh, ph);
      if (!c || !c.alpha) return undefined;
      const a = ((Number(attr(sh, 'dir')) / 60000 || 0) * Math.PI) / 180, d = pt(attr(sh, 'dist')), grown = ['sx', 'sy'].map((k) => Number(attr(sh, k) ?? 100000) / 100000);
      return grown.some((k) => k < 0.5 || k > 1.5) ? undefined : { color: c.color, alpha: c.alpha, blur: Math.min(60, pt(attr(sh, 'blurRad'))), dx: Math.cos(a) * d, dy: Math.sin(a) * d };
    }
    function shape(s, frame, out) {
      const ph = phOf(s), parents = parentsOf(ph), spPr = el1(s, 'spPr'), xfrm = [spPr, ...parents.map((p) => el1(p, 'spPr'))].map((p) => el1(p, 'xfrm')).find(Boolean);
      if (!xfrm || yes(attr(el1(s, 'nvSpPr', 'cNvPr') || el1(s, 'nvCxnSpPr', 'cNvPr'), 'hidden'))) return;
      const at = placeOf(xfrm, frame), geom = [spPr, ...parents.map((p) => el1(p, 'spPr'))].map((p) => el1(p, 'prstGeom') || el1(p, 'custGeom')).find(Boolean);
      const name = attr(geom, 'prst') || 'rect', open = OPEN.test(name);
      const { idx, ph: phc } = styled(s, 'fillRef');
      let fill = open ? undefined : [spPr, ...parents.map((p) => el1(p, 'spPr'))].map((p) => (p ? paint.fill(p, phc) : undefined)).find((v) => v !== undefined);
      if (fill === undefined && !open && el1(spPr, 'grpFill')) fill = frame.fill;
      if (fill === undefined && !open && idx) fill = paint.fill(theme.fills[idx - 1], phc) || (phc && { color: phc.color, alpha: phc.alpha });
      const line = lineOf([spPr, ...parents.map((p) => el1(p, 'spPr'))].map((p) => el1(p, 'ln')).find(Boolean), s);
      const paths = nameOf(geom || { name: '' }) === 'custGeom' ? custom(geom, at.w, at.h).map((k) => ({ ...k, holes: true })) : shapeOf(name, at.w, at.h, adjustments(geom));
      const text = textFrom(el1(s, 'txBody'), { ph, parents, base: { color: styled(s, 'fontRef').ph?.color || (ph ? undefined : paint.color({ name: 'x', attrs: {}, kids: [{ name: 'schemeClr', attrs: { val: 'tx1' }, kids: [] }] })?.color) } });
      const room = text && nameOf(geom || { name: '' }) !== 'custGeom' && textRoom(name, at.w, at.h, adjustments(geom));
      // In a shape that looks the other way, the free part is on the other side.
      const last = at.turns !== frame.turns ? at.turns.at(-1) : null;
      if (room) text.inset = text.inset.map((v, i) => v + room[(i % 2 ? last?.fy : last?.fx) ? (i + 2) % 4 : i]);
      const role = ph ? attr(ph, 'type') || 'obj' : '';
      if (!text && !fill && !line) return;
      out.push({ ...at, ...(fill || line ? { paths } : {}), fill: fill || undefined, line, text, role, order: true, ...(fill ? { shadow: shadowOf(spPr, s) } : {}) });
    }
    function picture(s, frame, out) {
      const ph = phOf(s), spPr = el1(s, 'spPr'), xfrm = el1(spPr, 'xfrm') || parentsOf(ph).map((p) => el1(p, 'spPr', 'xfrm')).find(Boolean), im = imageOf(el1(s, 'blipFill'));
      if (!xfrm || !im || yes(attr(el1(s, 'nvPicPr', 'cNvPr'), 'hidden'))) return;
      const at = placeOf(xfrm, frame), geom = el1(spPr, 'prstGeom'), name = attr(geom, 'prst') || 'rect', path = name !== 'rect' ? shapeOf(name, at.w, at.h, adjustments(geom))[0].path : null;
      const fill = paint.fill(spPr), line = lineOf(el1(spPr, 'ln'), s);
      out.push({ ...at, ...im, ...(path ? { clip: path } : {}), ...(fill ? { fill } : {}), ...(line ? { line } : {}), ...(fill || line ? { paths: [{ path: path || box(at.w, at.h), fill: !!fill, line: true }] } : {}), shadow: shadowOf(spPr, s), alt: attr(el1(s, 'nvPicPr', 'cNvPr'), 'descr') || '' });
    }
    function frameOf(s, frame, out) {
      const at = placeOf(el1(s, 'xfrm') || parentsOf(phOf(s)).map((p) => el1(p, 'spPr', 'xfrm')).find(Boolean), frame), data = el1(s, 'graphic', 'graphicData');
      const tbl = el1(data, 'tbl'), chart = el1(data, 'chart'), art = el1(data, 'relIds');
      if (tbl) out.push({ ...at, table: tableOf(tbl) });
      else if (chart) {
        const p = part(here.links[attr(chart, 'id')]?.target), c = p && readChart(p.root, paint, theme, textOf);
        if (c) out.push({ ...at, chart: c });
      } else if (art) {
        // A diagram brings, beside its data, the drawing that was seen last.
        const drawings = Object.values(here.links).filter((r) => /diagramDrawing$/.test(r.type)).map((r) => part(r.target)), ids = Object.values(here.links).filter((r) => /diagramData$/.test(r.type)).map((r) => r.target);
        const d = drawings[ids.indexOf(here.links[attr(art, 'dm')]?.target)] || drawings[0];
        if (d) { const was = here; here = d; tree(el1(d.root, 'spTree'), { ...frame, x: at.x, y: at.y }, out); here = was; }
      }
    }
    /** What the style of a table says of a cell: { fill, ink, b, edge(side) }. The parts further down the list win. */
    function tableLook(pr, rows, cols) {
      const id = textOf(el1(pr, 'tableStyleId')).trim().toUpperCase(), on = (k) => yes(attr(pr, k)), style = els(linked(show, 'tableStyles')?.root, 'tblStyle').find((k) => attr(k, 'styleId')?.toUpperCase() === id);
      const theirs = (name) => ({ name: 'x', attrs: {}, kids: [{ name: 'schemeClr', attrs: { val: name }, kids: [] }] });
      const spots = (x, y) => {
        const top = on('firstRow') && y === 0, end = on('lastRow') && y === rows - 1, left = on('firstCol') && x === 0, right = on('lastCol') && x === cols - 1, across = y - (on('firstRow') ? 1 : 0), along = x - (on('firstCol') ? 1 : 0);
        return [['wholeTbl', true], [along % 2 ? 'band2V' : 'band1V', on('bandCol') && !left && !right], [across % 2 ? 'band2H' : 'band1H', on('bandRow') && !top && !end], ['lastCol', right], ['firstCol', left], ['lastRow', end], ['firstRow', top]].filter((k) => k[1]).map((k) => k[0]).reverse();
      };
      if (!style) {
        // Without its style at hand: the usual one, with the color that its number stands for.
        const n = MEDIUM.indexOf(id.slice(1, 9)), plain = !id || /^\{(2D5ABB26|5940675A)/.test(id), base = theirs(n === 6 ? 'dk1' : `accent${Math.max(0, n) + 1}`), accent = paint.color(base);
        const soft = (k) => ({ color: paint.color({ ...base, kids: [{ ...base.kids[0], kids: [{ name: 'tint', attrs: { val: String(k * 100000) }, kids: [] }] }] }).color, alpha: 1 });
        return (x, y) => {
          const at = spots(x, y), strong = at.some((k) => /^(first|last)/.test(k));
          return { fill: plain ? undefined : strong ? { color: accent.color, alpha: 1 } : soft(at.includes('band1H') || at.includes('band1V') ? 0.4 : 0.2), ink: strong && !plain ? '#ffffff' : hexOfName('dk1'), b: strong && !plain, edge: () => (/^\{2D5ABB26/.test(id) ? null : { color: plain ? '#000000' : '#ffffff', w: 1 }) };
        };
      }
      const known = new Map();
      const partOf = (name) => {
        if (!known.has(name)) {
          const p = el1(style, name), cell = el1(p, 'tcStyle'), words = el1(p, 'tcTxStyle'), ref = el1(cell, 'fillRef'), box = el1(cell, 'fill'), lines = {};
          for (const e of els(el1(cell, 'tcBdr'))) {
            const ln = el1(e, 'ln'), lr = el1(e, 'lnRef'), own = lr && theme.lines[(Number(attr(lr, 'idx')) || 0) - 1], f = ln ? paint.fill(ln) : own ? paint.fill(own, paint.color(lr)) : undefined;
            lines[nameOf(e)] = f?.color ? { color: f.color, w: pt(attr(ln || own, 'w')) || 1 } : null;
          }
          known.set(name, { fill: box ? paint.fill(box) : ref ? paint.fill(theme.fills[(Number(attr(ref, 'idx')) || 0) - 1], paint.color(ref)) : undefined, ink: paint.color(words)?.color, b: attr(words, 'b') === 'on', lines });
        }
        return known.get(name);
      };
      const SIDES = ['left', 'top', 'right', 'bottom'];
      /** The line of one side as each part of the table sees it: at its edge, or between two of its cells. */
      const line = (name, x, y, i) => {
        const { lines } = partOf(name), wide = name === 'wholeTbl', row = /Row$|H$/.test(name), edge = i % 2 ? (wide ? y === (i === 1 ? 0 : rows - 1) : row || y === (i === 1 ? 0 : rows - 1)) : (wide ? x === (i ? cols - 1 : 0) : !row || x === (i ? cols - 1 : 0));
        return lines[edge ? SIDES[i] : i % 2 ? 'insideH' : 'insideV'];
      };
      return (x, y) => {
        const at = spots(x, y).map(partOf), names = spots(x, y);
        return { fill: at.map((k) => k.fill).find((k) => k !== undefined) || undefined, ink: at.map((k) => k.ink).find(Boolean) || hexOfName('dk1'), b: at.some((k) => k.b), edge(i) {
          // The neighbor on that side can have a line of its own there, as the first row does under it.
          const [nx, ny] = [x + [-1, 0, 1, 0][i], y + [0, -1, 0, 1][i]], beside = nx >= 0 && ny >= 0 && nx < cols && ny < rows ? spots(nx, ny) : [];
          const own = names.slice(0, -1).map((k) => line(k, x, y, i)).find((k) => k !== undefined), next = beside.slice(0, -1).map((k) => line(k, nx, ny, (i + 2) % 4)).find((k) => k !== undefined);
          return own ?? next ?? line('wholeTbl', x, y, i) ?? null;
        } };
      };
    }
    function tableOf(tbl) {
      const pr = el1(tbl, 'tblPr'), cols = els(el1(tbl, 'tblGrid'), 'gridCol').map((c) => pt(attr(c, 'w'))), lines = els(tbl, 'tr'), look = tableLook(pr, lines.length, cols.length), under = paint.fill(pr);
      const rows = lines.map((tr, y) => ({
        h: pt(attr(tr, 'h')),
        cells: els(tr, 'tc').map((tc, x) => {
          if (yes(attr(tc, 'hMerge')) || yes(attr(tc, 'vMerge'))) return null;
          const tcPr = el1(tc, 'tcPr'), own = paint.fill(tcPr), its = look(x, y), span = Number(attr(tc, 'gridSpan')) || 1, down = Number(attr(tc, 'rowSpan')) || 1, fill = own !== undefined ? own : its.fill || under;
          const side = (k, d) => (attr(tcPr, k) != null ? pt(attr(tcPr, k)) : d);
          const edge = (k, i) => { const ln = el1(tcPr, k), f = ln && paint.fill(ln); return f === undefined || f === null && !ln ? look(i === 2 ? x + span - 1 : x, i === 3 ? y + down - 1 : y).edge(i) : f ? { color: f.color || '#000000', w: pt(attr(ln, 'w')) || 1 } : null; };
          return { span, down, fill: fill || undefined, edges: ['lnL', 'lnT', 'lnR', 'lnB'].map(edge), anchor: attr(tcPr, 'anchor') || 't', text: textFrom(el1(tc, 'txBody'), { base: { color: its.ink, ...(its.b ? { b: true } : {}) }, inset: [side('marL', 7.2), side('marT', 3.6), side('marR', 7.2), side('marB', 3.6)] }) };
        }),
      }));
      return { cols, rows, head: yes(attr(pr, 'firstRow')) ? 1 : 0 };
    }
    function hexOfName(k) { return `#${theme.scheme[k] || '000000'}`; }
    function tree(list, frame, out) {
      for (const s of els(list)) {
        switch (nameOf(s)) {
          case 'sp': case 'cxnSp': shape(s, frame, out); break;
          case 'pic': picture(s, frame, out); break;
          case 'graphicFrame': frameOf(s, frame, out); break;
          case 'grpSp': {
            const pr = el1(s, 'grpSpPr'), xfrm = el1(pr, 'xfrm');
            if (yes(attr(el1(s, 'nvGrpSpPr', 'cNvPr'), 'hidden'))) break;
            if (!xfrm) { tree(s, frame, out); break; }
            const at = placeOf(xfrm, frame), off = el1(xfrm, 'chOff'), ext = el1(xfrm, 'chExt');
            const kx = at.w / (pt(attr(ext, 'cx')) || at.w || 1), ky = at.h / (pt(attr(ext, 'cy')) || at.h || 1);
            tree(s, { x: at.x - pt(attr(off, 'x')) * kx, y: at.y - pt(attr(off, 'y')) * ky, kx, ky, turns: at.turns, fill: paint.fill(pr) ?? frame.fill }, out);
            break;
          }
          case 'AlternateContent': {
            const known = els(el1(s, 'Choice')).some((k) => /^(sp|pic|cxnSp|grpSp)$/.test(nameOf(k)) || find(k, 'chart').length);
            tree(known ? el1(s, 'Choice') : el1(s, 'Fallback'), frame, out);
            break;
          }
          default:
        }
      }
    }
    const items = [], flat = { x: 0, y: 0, kx: 1, ky: 1, turns: [] };
    const shown = (p) => attr(p?.root, 'showMasterSp') !== '0' && attr(p?.root, 'showMasterSp') !== 'false';
    // What the master and the layout draw goes behind; their placeholders are only models.
    for (const [p, ok] of [[master, shown(slide) && shown(layout)], [layout, shown(slide)]]) {
      if (!p || !ok) continue;
      here = p;
      const own = el1(p.root, 'cSld', 'spTree');
      const list = [];
      tree({ ...own, kids: own ? els(own).filter((s) => !phOf(s)) : [] }, flat, list);
      items.push(...list.map((i) => ({ ...i, behind: true })));
    }
    here = slide;
    tree(el1(slide.root, 'cSld', 'spTree'), flat, items);
    let back;
    for (const p of [slide, layout, master]) {
      const bg = el1(p?.root, 'cSld', 'bg');
      if (!bg) continue;
      here = p;
      const ref = el1(bg, 'bgRef'), idx = Number(attr(ref, 'idx')) || 0, ph = ref && paint.color(ref);
      back = ref ? (idx > 1000 ? ((here = linked(master, 'theme') || p), paint.fill(theme.backs[idx - 1001], ph)) : paint.fill(theme.fills[idx - 1], ph)) || (ph && { color: ph.color, alpha: 1 }) : paint.fill(el1(bg, 'bgPr'));
      break;
    }
    here = slide;
    const title = items.find((i) => !i.behind && (i.role === 'title' || i.role === 'ctrTitle') && i.text);
    return { back: back || { color: '#ffffff', alpha: 1 }, items, title: title ? title.text.paras.map((p) => p.runs.map((r) => (r.br ? ' ' : r.text)).join('')).join(' ').trim() : '' };
  }
}
const WING = { a7: '▪', '6e': '■', 71: '❑', 76: '❖', d8: '➢', fc: '\u2713', a8: '□', b7: '•', 6: '□', '6c': '●', e0: '→', f0: '⇨', 77: '◆', 75: '◆' };
export function mark(char, font) {
  const c = (char || '•').codePointAt(0);
  if (/wingdings|webdings|symbol/i.test(font || '') || (c >= 0xf000 && c < 0xf100)) return WING[(c & 0xff).toString(16)] || '•';
  return char || '•';
}
export function numbered(n, how) {
  const kind = /^alphaLc/.test(how) ? 'a' : /^alphaUc/.test(how) ? 'A' : /^romanLc/.test(how) ? 'i' : /^romanUc/.test(how) ? 'I' : '1', s = numeral(n, kind);
  return /ParenBoth$/.test(how) ? `(${s})` : /ParenR$/.test(how) ? `${s})` : /Plain$/.test(how) ? s : `${s}.`;
}

/** The boxes of an old table, put back in rows and columns. */
function gridOf(items) {
  const boxes = items.filter((i) => i.w > 1 && i.h > 1 && i.role !== 'line'), ends = (k) => boxes.map((i) => i[k]).sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > 2), xs = ends('x'), ys = ends('y'), at = (list, v) => list.findLastIndex((k) => k <= v + 2);
  const rows = ys.map(() => ({ h: 0, cells: xs.map(() => null) }));
  for (const i of boxes) { const x = at(xs, i.x), y = at(ys, i.y), span = xs.filter((k) => k > i.x + 2 && k < i.x + i.w - 2).length + 1, down = ys.filter((k) => k > i.y + 2 && k < i.y + i.h - 2).length + 1; rows[y].cells[x] = { span, down, text: i.text, edges: [] }; }
  return { table: { cols: xs.map((x, i) => (xs[i + 1] ?? Math.max(...boxes.map((b) => b.x + b.w))) - x), rows, head: 0 }, role: '' };
}
/** The slides as a document to edit: the title of each one, what it says, its pictures and its tables. */
export function deckToDoc(deck) {
  const blocks = [], clean = (runs) => tidyRuns(runs.map(({ size, color, page, ...r }) => r));
  deck.slides.forEach((s, i) => {
    if (i) blocks.push({ t: 'hr' });
    const first = (it) => (/^(title|ctrTitle)$/.test(it.role) ? 0 : 1);
    const items = s.items.flatMap((it, k) => (!it.grid ? [it] : s.items.findIndex((o) => o.grid === it.grid) === k ? [gridOf(s.items.filter((o) => o.grid === it.grid))] : []));
    for (const it of items.toSorted((a, b) => first(a) - first(b))) {
      if (it.behind || ['ftr', 'dt', 'sldNum', 'hdr'].includes(it.role)) continue;
      if (it.image) { blocks.push({ t: 'img', image: it.image, alt: it.alt || '', width: Math.min(450, it.w), height: it.h * Math.min(1, 450 / (it.w || 1)) }); continue; }
      if (it.table) { blocks.push({ t: 'table', head: it.table.head, widths: it.table.cols, rows: it.table.rows.map((r) => r.cells.filter(Boolean).map((c) => ({ blocks: (c.text?.paras || [{ runs: [] }]).map((p) => ({ t: 'p', runs: clean(p.runs) })), ...(c.span > 1 ? { colspan: c.span } : {}), ...(c.down > 1 ? { rowspan: c.down } : {}) }))) }); continue; }
      if (it.chart) { blocks.push({ t: 'chart', chart: it.chart, width: Math.min(450, it.w), height: it.h * Math.min(1, 450 / (it.w || 1)) }); continue; }
      if (!it.text) continue;
      if (it.role === 'title' || it.role === 'ctrTitle') { blocks.push({ t: 'h', level: i ? 2 : 1, runs: clean(it.text.paras.flatMap((p, k) => [...(k ? [{ text: ' ' }] : []), ...p.runs.map((r) => (r.br ? { text: ' ' } : r))])).map((r) => ({ ...r, b: undefined })) }); continue; }
      const open = [];
      for (const p of it.text.paras) {
        const runs = clean(p.runs);
        if (!runs.length) continue;
        if (!p.bullet) { blocks.push({ t: 'p', runs }); open.length = 0; continue; }
        const ordered = /[\p{L}\p{N}]/u.test(p.bullet.text);
        while (open.length && (open.at(-1).level > p.level || (open.at(-1).level === p.level && open.at(-1).list.ordered !== ordered))) open.pop();
        if (!open.length || open.at(-1).level < p.level) { const list = { t: 'list', ordered, start: Number(/\d+/.exec(p.bullet.text)?.[0]) || 1, items: [] }; if (open.length) open.at(-1).list.items.at(-1).push(list); else blocks.push(list); open.push({ level: p.level, list }); }
        open.at(-1).list.items.push([{ t: 'p', runs }]);
      }
    }
  });
  return { title: deck.title || deck.slides[0].title || undefined, blocks };
}
