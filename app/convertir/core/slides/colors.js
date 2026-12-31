// Colors and fills of a slide: names of the theme, and what is done to them.
import { els, el1, attr, nameOf } from '../xml.js';

const NAMES = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', grey: '808080', orange: 'ffa500', purple: '800080', cyan: '00ffff', magenta: 'ff00ff', navy: '000080', teal: '008080', maroon: '800000', silver: 'c0c0c0', lime: '00ff00', olive: '808000', dkGray: 'a9a9a9', ltGray: 'd3d3d3', darkGray: 'a9a9a9', lightGray: 'd3d3d3', darkBlue: '00008b', darkRed: '8b0000', darkGreen: '006400' };
const rgbOf = (s) => [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
export const hexOf = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  return [(max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6, l > 0.5 ? d / (2 - max - min) : d / (max + min), l];
}
function fromHsl([h, s, l]) {
  const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h * 12) % 12; return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; };
  return [f(0), f(8), f(4)];
}
/** A color with the lights and shades of Excel: from -1, black, to 1, white. */
export function tinted(hex, t) {
  if (!t) return `#${hex.toLowerCase()}`;
  const [h, s, l] = toHsl(rgbOf(hex));
  return hexOf(fromHsl([h, s, t < 0 ? l * (1 + t) : l * (1 - t) + t]));
}
const solid = (rgb) => ({ rgb, color: hexOf(rgb), alpha: 1 });
/** The lines of a pattern: which way they go, how far apart and how thick. */
function hatch(kind) {
  const ways = /[cC]ross|Grid|trellis|weave|plaid|diagBrick/.test(kind) ? (/diag|DiagCross|trellis|weave/i.test(kind) ? [45, -45] : [0, 90]) : /Brick|Check/.test(kind) ? [0, 90] : /[uU]pDiag/.test(kind) ? [-45] : /[dD]nDiag|DownDiag/.test(kind) ? [45] : /[hH]orz|wave|zigZag/.test(kind) ? [0] : /[vV]ert/.test(kind) ? [90] : null;
  return ways && { ways, step: /^(lg|wd)/.test(kind) || /Brick|cross/i.test(kind) ? 6 : /^nar/.test(kind) ? 2.2 : 3.6, w: /^(dk|wd)/.test(kind) ? 1.8 : 0.75 };
}
const IS = /^(srgb|scheme|sys|prst|scrgb|hsl)Clr$/;
export function readTheme(root) {
  const scheme = {};
  for (const c of els(el1(root, 'themeElements', 'clrScheme'))) { const v = els(c)[0]; scheme[nameOf(c)] = attr(v, 'lastClr') || attr(v, 'val') || '000000'; }
  const fmt = el1(root, 'themeElements', 'fmtScheme'), fonts = el1(root, 'themeElements', 'fontScheme');
  return { scheme, fills: els(el1(fmt, 'fillStyleLst')), lines: els(el1(fmt, 'lnStyleLst')), backs: els(el1(fmt, 'bgFillStyleLst')), effects: els(el1(fmt, 'effectStyleLst')), fonts: { major: attr(el1(fonts, 'majorFont', 'latin'), 'typeface') || '', minor: attr(el1(fonts, 'minorFont', 'latin'), 'typeface') || '' } };
}
/** Where the colors of a round fill start, as parts of its box. */
const middle = (r) => { const [l, t, rr, b] = ['l', 't', 'r', 'b'].map((k) => Number(attr(r, k)) / 100000 || 0); return [(l + 1 - rr) / 2, (t + 1 - b) / 2]; };
/** paint.color(el) and paint.fill(el): el holds srgbClr, schemeClr... or solidFill, gradFill... `ph` is the color of the style. */
export function painter(theme, map, imageOf) {
  const named = (v, ph) => { if (v === 'phClr') return ph?.rgb || [0, 0, 0]; const k = map[v] || v; return /^[0-9a-f]{6}$/i.test(theme.scheme[k] || '') ? rgbOf(theme.scheme[k]) : [0, 0, 0]; };
  function color(el, ph) {
    const c = el && (IS.test(nameOf(el)) ? el : els(el).find((k) => IS.test(nameOf(k))));
    if (!c) return null;
    const v = attr(c, 'val') || '';
    let rgb = nameOf(c) === 'schemeClr' ? named(v, ph) : nameOf(c) === 'sysClr' ? rgbOf(attr(c, 'lastClr') || (v === 'window' ? 'ffffff' : '000000')) : nameOf(c) === 'prstClr' ? rgbOf(NAMES[v] || '808080') : nameOf(c) === 'scrgbClr' ? ['r', 'g', 'b'].map((k) => 255 * Math.pow(Number(attr(c, k)) / 100000 || 0, 1 / 2.2)) : /^[0-9a-f]{6}$/i.test(v) ? rgbOf(v) : [0, 0, 0];
    let alpha = nameOf(c) === 'schemeClr' && v === 'phClr' ? ph?.alpha ?? 1 : 1;
    for (const m of els(c)) {
      const k = Number(attr(m, 'val')) / 100000;
      if (!Number.isFinite(k)) continue;
      switch (nameOf(m)) {
        case 'alpha': alpha = k; break;
        case 'lumMod': { const h = toHsl(rgb); rgb = fromHsl([h[0], h[1], Math.min(1, h[2] * k)]); break; }
        case 'lumOff': { const h = toHsl(rgb); rgb = fromHsl([h[0], h[1], Math.max(0, Math.min(1, h[2] + k))]); break; }
        case 'satMod': { const h = toHsl(rgb); rgb = fromHsl([h[0], Math.min(1, h[1] * k), h[2]]); break; }
        case 'shade': rgb = rgb.map((x) => 255 * Math.pow(Math.pow(x / 255, 2.2) * k, 1 / 2.2)); break;
        case 'tint': rgb = rgb.map((x) => 255 * Math.pow(Math.pow(x / 255, 2.2) * k + 1 - k, 1 / 2.2)); break;
        default:
      }
    }
    return { rgb, color: hexOf(rgb), alpha };
  }
  /** undefined: it says nothing. null: no fill. */
  function fill(parent, ph) {
    const f = parent && (/Fill$/.test(nameOf(parent)) ? parent : els(parent).find((k) => /^(noFill|solidFill|gradFill|blipFill|pattFill|grpFill)$/.test(nameOf(k))));
    if (!f) return undefined;
    switch (nameOf(f)) {
      case 'solidFill': return color(f, ph) || undefined;
      case 'gradFill': {
        const stops = els(el1(f, 'gsLst'), 'gs').map((g) => ({ at: Number(attr(g, 'pos')) / 100000 || 0, ...color(g, ph) })).filter((g) => g.color).sort((a, b) => a.at - b.at);
        if (!stops.length) return undefined;
        const lin = el1(f, 'lin');
        return stops.length === 1 ? stops[0] : { stops, angle: lin ? Number(attr(lin, 'ang')) / 60000 || 0 : 90, radial: !lin && !!el1(f, 'path'), ...(!lin && el1(f, 'path') ? { from: middle(el1(f, 'path', 'fillToRect')) } : {}) };
      }
      case 'blipFill': { const im = imageOf(f); const tile = el1(f, 'tile'), scale = (k) => Number(attr(tile, k)) / 100000 || 1; return im ? { image: im.image, crop: im.crop, alpha: im.alpha, ...(tile ? { tile: [scale('sx'), scale('sy'), attr(tile, 'algn') || 'tl'] } : {}) } : undefined; }
      case 'pattFill': { const [a, b] = [color(el1(f, 'fgClr'), ph), color(el1(f, 'bgClr'), ph)]; const mix = a && b ? a.rgb.map((v, i) => v * 0.35 + b.rgb[i] * 0.65) : (a || b)?.rgb; const kind = attr(f, 'prst') || '', dots = Number(/^pct(\d+)$/.exec(kind)?.[1]) / 100; if (dots && a && b) return color(el1(f, 'fgClr'), ph) && { ...solid(a.rgb.map((v, i) => v * dots + b.rgb[i] * (1 - dots))) }; const lines = a && b && hatch(kind); return lines ? { ...b, hatch: { ...lines, color: a.color, alpha: a.alpha } } : mix ? solid(mix) : undefined; }
      case 'grpFill': return undefined;
      default: return null;
    }
  }
  return { color, fill };
}
