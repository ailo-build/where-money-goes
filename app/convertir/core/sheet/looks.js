// How the cells of a sheet look, apart from what they say.
// sheet.looks[y][x] = { fill?, color?, i?, align?: 'left' | 'center' | 'right' } or nothing
import { els, el1, attr } from '../xml.js';
import { readTheme, tinted } from '../slides/colors.js';

// The colors that old files name by number.
const EIGHT = ['000000', 'ffffff', 'ff0000', '00ff00', '0000ff', 'ffff00', 'ff00ff', '00ffff'];
export const PALETTE = [...EIGHT, ...EIGHT, ...'800000 008000 000080 808000 800080 008080 c0c0c0 808080 9999ff 993366 ffffcc ccffff 660066 ff8080 0066cc ccccff 000080 ff00ff ffff00 00ffff 800080 800000 008080 0000ff 00ccff ccffff ccffcc ffff99 99ccff ff99cc cc99ff ffcc99 3366ff 33cccc 99cc00 ffcc00 ff9900 ff6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ')];
const ORDER = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
const SIDE = { left: 'left', center: 'center', centerContinuous: 'center', right: 'right' };

/** A look with only what it says, or undefined. Letters that nobody would see on paper stay dark. */
export function tidyLook({ fill, color, i, align }) {
  const pale = color && [1, 3, 5].every((k) => parseInt(color.slice(k, k + 2), 16) > 215);
  const out = { ...(fill && fill !== '#ffffff' ? { fill } : {}), ...(color && color !== '#000000' && !(pale && (!fill || fill === '#ffffff')) ? { color } : {}), ...(i ? { i: true } : {}), ...(align ? { align } : {}) };
  return Object.keys(out).length ? out : undefined;
}

/** For Excel: the look of each style of cell, and what a table with a name adds to its cells. */
export function excelLooks(st, theme) {
  const { scheme } = theme ? readTheme(theme) : { scheme: {} };
  const own = els(el1(st, 'colors', 'indexedColors'), 'rgbColor').map((c) => (attr(c, 'rgb') || '').slice(-6));
  const color = (c) => {
    if (!c) return undefined;
    const n = attr(c, 'indexed'), named = attr(c, 'theme') != null ? scheme[ORDER[Number(attr(c, 'theme'))]] : n != null ? own[Number(n)] || PALETTE[Number(n)] : (attr(c, 'rgb') || '').slice(-6);
    return /^[0-9a-f]{6}$/i.test(named || '') ? tinted(named, Number(attr(c, 'tint')) || 0) : undefined;
  };
  const fonts = els(el1(st, 'fonts'), 'font').map((f) => ({ color: color(el1(f, 'color')), i: !!el1(f, 'i') && !/^(0|false)$/.test(attr(el1(f, 'i'), 'val') ?? '1') }));
  const fills = els(el1(st, 'fills'), 'fill').map((f) => { const p = el1(f, 'patternFill'), kind = attr(p, 'patternType'); return p ? (!kind || kind === 'none' || kind === 'gray125' ? undefined : color(el1(p, 'fgColor')) || color(el1(p, 'bgColor'))) : color(el1(f, 'gradientFill', 'stop', 'color')); });
  const cells = els(el1(st, 'cellXfs'), 'xf').map((x) => tidyLook({ ...fonts[Number(attr(x, 'fontId')) || 0], fill: fills[Number(attr(x, 'fillId')) || 0], align: SIDE[attr(el1(x, 'alignment'), 'horizontal')] }));
  /** The styles that Excel brings for a table: Medium 2 is the blue one. */
  function table(t) {
    const [a, b] = (attr(t, 'ref') || '').split(':'), info = el1(t, 'tableStyleInfo'), m = /^TableStyle(Light|Medium|Dark)(\d+)$/.exec(attr(info, 'name') || '');
    if (!b || !m) return null;
    const k = (Number(m[2]) - 1) % 7, base = scheme[k ? `accent${k}` : 'dk1'] || (k ? '4472c4' : '000000'), light = m[1] === 'Light' && Number(m[2]) < 8;
    return { a, b, head: attr(t, 'headerRowCount') !== '0', total: Number(attr(t, 'totalsRowCount')) || 0, top: light ? { b: true } : { fill: tinted(base, 0), color: '#ffffff', b: true }, band: /^(1|true)$/.test(attr(info, 'showRowStripes') || '') ? { fill: tinted(base, k ? 0.8 : 0.85) } : null };
  }
  return { cells, table, color };
}
/** Hidden rows and columns out, as in the rows themselves. */
export const keepLooks = (looks, rows, cols) => looks?.filter((_, y) => rows(y)).map((r) => r && Array.from(r).filter((_, x) => cols(x))); // Array.from: filter would leave the gaps out
