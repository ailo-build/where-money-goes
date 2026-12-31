// The text boxes and shapes that float over the cells: one form for all, from Excel old and new and from OpenDocument.
//
// box  { t: 'box', row, col, dx, dy, to?, width, height, name: of the shape, adj?, turn?, fx?, fy?, fill?: color, alpha?, line?: { color, w, dash? },
//        anchor: 't' | 'ctr' | 'b', paras: [ { align?, runs: [ { text, b?, i?, u?, color?, size, font? } | { br } ] } ] }       points; the size is the one in the file
import { els, el1, attr, textOf, nameOf, find } from '../xml.js';
import { escapeXml as esc } from '../xml.js';
import { shapeOf, textRoom, adjustments, OPEN } from '../slides/shapes.js';
import { odLength } from '../doc/read-odt.js';
import { fitted, footed, tallness } from '../slides/read-pptx.js';

const EMU = 12700, INSET = [7.2, 3.6, 7.2, 3.6];
const plain = () => (n, d) => d;
/** What a box says, or '' when it is only a drawing. */
export const boxText = (e) => e.paras.map((p) => p.runs.map((r) => (r.br ? '\n' : r.text)).join('')).join('\n').trim();
/** Worth showing: it says something or something of it is seen. */
export const boxSeen = (e) => !!(boxText(e) || e.fill || e.line);

/** As a thing of a slide, which draw.js knows how to draw. `k` is the scale of the sheet on its page. */
export function boxItem(e, x, y, w, h, k = 1) {
  const adj = e.adj || plain(), said = boxText(e), room = said && textRoom(e.name, w, h, adj);
  const turns = e.turn || e.fx || e.fy ? [{ cx: x + w / 2, cy: y + h / 2, deg: e.turn || 0, fx: !!e.fx, fy: !!e.fy }] : [];
  const paras = !said ? null : e.paras.map((p) => {
    const words = p.runs.filter((r) => r.text), first = words[0] || { size: 10 }, size = Math.max(...words.map(fitted), 0) || fitted(first);
    return { runs: p.runs.map((r) => (r.br ? r : { text: r.text, size: fitted(r), color: r.color || '#000000', ...footed(r.font), ...(r.b ? { b: true } : {}), ...(r.i ? { i: true } : {}), ...(r.u ? { u: true } : {}) })), size, grow: tallness(words.length ? words : [first]), align: p.align, left: 0, first: 0, before: 0, after: 0, lead: 1 };
  });
  return {
    x, y, w, h, turns, paths: shapeOf(e.name, w, h, adj), fill: e.fill && !OPEN.test(e.name) ? { color: e.fill, alpha: e.alpha ?? 1 } : undefined, line: e.line ? { ...e.line, w: e.line.w * k } : undefined,
    ...(paras ? { text: { paras, inset: INSET.map((v, i) => v * k + (room ? room[i] : 0)), anchor: e.anchor, wrap: true, scale: k } } : {}),
  };
}
/** Its words as paragraphs, for a document. */
export const boxBlocks = (e) => (boxText(e) ? e.paras.filter((p) => p.runs.some((r) => r.text?.trim())).map((p) => ({ t: 'p', runs: p.runs.map(({ size, font, ...r }) => r), ...(p.align ? { align: p.align } : {}) })) : []);

const hex = (c) => c.slice(1).toUpperCase(), solid = (c, alpha = 1) => `<a:solidFill><a:srgbClr val="${hex(c)}">${alpha < 1 ? `<a:alpha val="${Math.round(alpha * 1e5)}"/>` : ''}</a:srgbClr></a:solidFill>`;
/** For a sheet that we write. */
export function boxXml(e, id, w, h) {
  const run = (r) => (r.br ? '<a:br/>' : `<a:r><a:rPr lang="es" sz="${Math.round((r.size || 10) * 100)}"${r.b ? ' b="1"' : ''}${r.i ? ' i="1"' : ''}${r.u ? ' u="sng"' : ''}>${solid(r.color || '#000000')}${r.font ? `<a:latin typeface="${esc(r.font)}"/>` : ''}</a:rPr><a:t>${esc(r.text)}</a:t></a:r>`);
  const says = boxText(e), ALIGN = { center: 'ctr', right: 'r', justify: 'just' };
  return `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id + 1}" name="Texto ${id}"/><xdr:cNvSpPr${says ? ' txBox="1"' : ''}/></xdr:nvSpPr><xdr:spPr><a:xfrm${e.turn ? ` rot="${Math.round(e.turn * 60000)}"` : ''}${e.fx ? ' flipH="1"' : ''}${e.fy ? ' flipV="1"' : ''}><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="${esc(e.name)}"><a:avLst/></a:prstGeom>${e.fill ? solid(e.fill, e.alpha) : '<a:noFill/>'}<a:ln${e.line ? ` w="${Math.round(e.line.w * EMU)}"` : ''}>${e.line ? solid(e.line.color) : '<a:noFill/>'}</a:ln></xdr:spPr><xdr:txBody><a:bodyPr wrap="square" anchor="${e.anchor}"/><a:lstStyle/>${(says ? e.paras : [{ runs: [] }]).map((p) => `<a:p>${ALIGN[p.align] ? `<a:pPr algn="${ALIGN[p.align]}"/>` : ''}${p.runs.map(run).join('')}</a:p>`).join('')}</xdr:txBody></xdr:sp>`;
}

/** A shape of a drawing of Excel: `sp` or `cxnSp`. `place` says where it is; `paint` and `theme` are those of slides/colors.js. */
export function readBox(sp, place, paint, theme) {
  const spPr = el1(sp, 'spPr'), xfrm = el1(spPr, 'xfrm'), geom = el1(spPr, 'prstGeom'), name = attr(geom, 'prst') || 'rect', style = el1(sp, 'style'), body = el1(sp, 'txBody'), yes = (v) => v === '1' || v === 'true';
  if (yes(attr(el1(sp, 'nvSpPr', 'cNvPr') || el1(sp, 'nvCxnSpPr', 'cNvPr'), 'hidden'))) return null;
  const told = (kind) => { const r = el1(style, kind); return r && attr(r, 'idx') !== '0' ? paint.color(r) : null; }, from = (el, kind) => { const f = el && paint.fill(el); return f === undefined ? told(kind) : f; };
  const fill = OPEN.test(name) ? null : from(spPr, 'fillRef'), ln = el1(spPr, 'ln'), edge = from(ln, 'lnRef'), base = told('fontRef')?.color, one = fill?.color ? fill : fill?.stops?.[0];
  const paras = els(body, 'p').map((p) => {
    const runs = [], ends = el1(p, 'endParaRPr');
    for (const r of els(p)) {
      if (nameOf(r) === 'br') { runs.push({ br: true }); continue; }
      if (nameOf(r) !== 'r' && nameOf(r) !== 'fld') continue;
      const pr = el1(r, 'rPr'), font = attr(el1(pr, 'latin'), 'typeface') || '', text = textOf(el1(r, 't'));
      if (text) runs.push({ text, size: Number(attr(pr, 'sz')) / 100 || 11, font: (/^\+/.test(font) ? theme.fonts[/^\+mj/.test(font) ? 'major' : 'minor'] : font) || theme.fonts?.minor || 'Calibri', color: paint.fill(pr)?.color || base || '#000000', ...(yes(attr(pr, 'b')) ? { b: true } : {}), ...(yes(attr(pr, 'i')) ? { i: true } : {}), ...(attr(pr, 'u') && attr(pr, 'u') !== 'none' ? { u: true } : {}) });
    }
    const align = { ctr: 'center', r: 'right', just: 'justify' }[attr(el1(p, 'pPr'), 'algn')] || (yes(attr(el1(body, 'bodyPr'), 'anchorCtr')) ? 'center' : undefined);
    return { runs: runs.length ? runs : [{ text: ' ', size: Number(attr(ends, 'sz')) / 100 || 11, font: 'Calibri' }], ...(align ? { align } : {}) };
  });
  const box = { t: 'box', ...place, name, adj: adjustments(geom), fill: one?.color, ...(one?.alpha < 1 ? { alpha: one.alpha } : {}), line: edge?.color ? { color: edge.color, w: Number(attr(ln, 'w')) / EMU || 0.75 } : undefined, anchor: { ctr: 'ctr', b: 'b' }[attr(el1(body, 'bodyPr'), 'anchor')] || 't', paras, turn: (Number(attr(xfrm, 'rot')) || 0) / 60000, fx: yes(attr(xfrm, 'flipH')), fy: yes(attr(xfrm, 'flipV')) };
  return boxSeen(box) ? box : null;
}

// OpenDocument calls the usual shapes by names of its own; the ones that come from Excel keep theirs.
const NAMES = { rectangle: 'rect', 'round-rectangle': 'roundRect', ellipse: 'ellipse', circle: 'ellipse', 'isosceles-triangle': 'triangle', 'right-triangle': 'rtTriangle', diamond: 'diamond', parallelogram: 'parallelogram', hexagon: 'hexagon', 'right-arrow': 'rightArrow', 'left-arrow': 'leftArrow', 'up-arrow': 'upArrow', 'down-arrow': 'downArrow', star5: 'star5' };
const ofBox = (el) => ['custom-shape', 'rect', 'ellipse'].includes(nameOf(el)) || (nameOf(el) === 'frame' && el1(el, 'text-box'));
/** The styles of the boxes of an OpenDocument sheet, by family and name, each with those it comes from. */
export function odsBoxes(roots) {
  const styles = new Map(roots.flatMap((r) => find(r, 'style').map((s) => [`${attr(s, 'family')}/${attr(s, 'name')}`, s])));
  const props = (family, name, kind) => { const out = {}; for (let s = styles.get(`${family}/${name}`), k = 0; s && k < 10; s = styles.get(`${family}/${attr(s, 'parent-style-name')}`), k++) for (const [key, v] of Object.entries(el1(s, kind)?.attrs || {})) out[key.slice(key.indexOf(':') + 1)] ??= v; return out; };
  const color = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : undefined);
  return (cell) => cell.kids.filter((k) => typeof k === 'object' && ofBox(k)).map((el) => {
    const named = attr(el, 'style-name'), g = props('graphic', named, 'graphic-properties'), usual = props('graphic', named, 'text-properties'), body = el1(el, 'text-box') || el, geo = el1(el, 'enhanced-geometry'), type = (attr(geo, 'type') || '').replace(/^(ooxml|mso)-/, ''), frame = nameOf(el) === 'frame';
    const name = nameOf(el) === 'ellipse' ? 'ellipse' : !geo ? 'rect' : NAMES[type] || (/^ooxml-/.test(attr(geo, 'type')) ? type : 'rect');
    const paras = els(body, 'p').map((p) => {
      const runs = [], base = { ...usual, ...props('paragraph', attr(p, 'style-name'), 'text-properties') }, side = props('paragraph', attr(p, 'style-name'), 'paragraph-properties')['text-align'] || props('graphic', named, 'paragraph-properties')['text-align'];
      const kind = (t) => { const font = (t['font-family'] || t['font-name'] || '').replace(/^'|'$/g, ''); return { size: odLength(t['font-size']) || 10, font: font || 'Arial', color: color(t.color) || '#000000', ...(/bold|[6-9]00/.test(t['font-weight'] || '') ? { b: true } : {}), ...(/italic|oblique/.test(t['font-style'] || '') ? { i: true } : {}), ...(t['text-underline-style'] && t['text-underline-style'] !== 'none' ? { u: true } : {}) }; };
      const walk = (at, look) => { for (const k of at.kids) { const n = typeof k === 'object' && nameOf(k), text = !n ? k.replace(/\s+/g, ' ') : n === 's' ? ' '.repeat(Math.min(Number(attr(k, 'c')) || 1, 200)) : n === 'tab' ? ' ' : ''; if (text) runs.push({ text, ...kind(look) }); else if (n === 'line-break') runs.push({ br: true }); else if (n === 'span') walk(k, { ...look, ...props('text', attr(k, 'style-name'), 'text-properties') }); else if (n === 'a') walk(k, look); } };
      walk(p, base);
      const align = { center: 'center', end: 'right', right: 'right', justify: 'justify' }[side] || (g['textarea-horizontal-align'] === 'center' ? 'center' : undefined);
      return { runs: runs.length ? runs : [{ text: ' ', ...kind(base) }], ...(align ? { align } : {}) };
    });
    const fill = (g.fill || (frame ? 'none' : 'solid')) !== 'none' ? color(g['fill-color']) : undefined, stroke = (g.stroke || (frame ? 'none' : 'solid')) !== 'none', alpha = parseFloat(g.opacity) / 100;
    return { t: 'box', dx: odLength(attr(el, 'x')) || 0, dy: odLength(attr(el, 'y')) || 0, width: odLength(attr(el, 'width')), height: odLength(attr(el, 'height')) ?? odLength(attr(body, 'min-height')), name, fill, ...(fill && alpha < 1 ? { alpha } : {}), line: stroke ? { color: color(g['stroke-color']) || '#000000', w: odLength(g['stroke-width']) || 0.75 } : undefined, anchor: { middle: 'ctr', bottom: 'b' }[g['textarea-vertical-align']] || 't', paras, fx: attr(geo, 'mirror-horizontal') === 'true', fy: attr(geo, 'mirror-vertical') === 'true' };
  }).filter((e) => e.width > 4 && e.height > 4 && boxSeen(e));
}
/** For an OpenDocument sheet that we write: its styles go to `styles`. */
export function odsBoxXml(e, x, y, styles) {
  const pt = (v) => `${v.toFixed(2)}pt`, name = (family, inside) => { const all = `style:family="${family}">${inside}</style:style>`; if (!styles.has(all)) styles.set(all, `bx${styles.size + 1}`); return styles.get(all); };
  const g = name('graphic', `<style:graphic-properties ${e.fill ? `draw:fill="solid" draw:fill-color="${e.fill}"${e.alpha < 1 ? ` draw:opacity="${Math.round(e.alpha * 100)}%"` : ''}` : 'draw:fill="none"'} ${e.line ? `draw:stroke="solid" svg:stroke-width="${pt(e.line.w)}" svg:stroke-color="${e.line.color}"` : 'draw:stroke="none"'} draw:textarea-vertical-align="${{ ctr: 'middle', b: 'bottom' }[e.anchor] || 'top'}" draw:auto-grow-height="false" fo:wrap-option="wrap" fo:padding-left="7.2pt" fo:padding-right="7.2pt" fo:padding-top="3.6pt" fo:padding-bottom="3.6pt"/>`);
  const text = (t) => esc(t).replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`);
  const run = (r) => (r.br ? '<text:line-break/>' : `<text:span text:style-name="${name('text', `<style:text-properties fo:font-size="${pt(r.size || 10)}" fo:font-family="${esc(`'${(r.font || 'Arial').replace(/'/g, '')}'`)}" fo:color="${r.color || '#000000'}"${r.b ? ' fo:font-weight="bold"' : ''}${r.i ? ' fo:font-style="italic"' : ''}${r.u ? ' style:text-underline-style="solid"' : ''}/>`)}">${text(r.text)}</text:span>`);
  const inside = !boxText(e) ? '' : e.paras.map((p) => `<text:p text:style-name="${name('paragraph', `<style:paragraph-properties fo:text-align="${{ center: 'center', right: 'end', justify: 'justify' }[p.align] || 'start'}"/>`)}">${p.runs.map(run).join('')}</text:p>`).join('');
  const where = `draw:style-name="${g}" svg:width="${pt(e.width)}" svg:height="${pt(e.height)}" svg:x="${pt(x)}" svg:y="${pt(y)}"`;
  return e.name === 'ellipse' ? `<draw:ellipse ${where}>${inside}</draw:ellipse>` : `<draw:rect ${where}>${inside}</draw:rect>`;
}
