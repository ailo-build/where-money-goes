// All that a cell wears, in one place, for the programs that write sheets: what looks.js says of it, what dress.js says, and what its conditions add.
// worn(x, y, cell) -> { b, i, u, s, size, face, fill, color, align, up, wrap, shrink, indent, turn, lines } with only what differs from the usual, or null
import { underRules } from './dress.js';

const LEFT = { across: 'centerContinuous' };
export function wornBy(sheet, base = sheet.dress?.base) {
  const { looks, dress } = sheet;
  return (x, y, c) => {
    const look = looks?.[y]?.[x], style = dress?.cells[y]?.[x], more = dress?.rules.length && c ? underRules(dress.rules, c, x, y) : null;
    const out = {};
    if (c?.b || more?.b) out.b = true;
    if (look?.i || more?.i) out.i = true;
    const fill = more?.fill || look?.fill, color = more?.color || look?.color;
    if (fill) out.fill = fill;
    if (color) out.color = color;
    const side = look?.align || LEFT[style?.side];
    if (side) out.align = side;
    if (style) {
      if (style.size !== base?.size) out.size = style.size;
      if (style.face !== base?.face) out.face = style.face;
      for (const k of ['u', 's', 'up', 'wrap', 'shrink', 'indent', 'turn', 'lines']) if (style[k]) out[k] = style[k];
    }
    if (more?.s) out.s = true;
    return Object.keys(out).length ? out : null;
  };
}
/** Whether there's something to see where nothing is written. */
export const seenEmpty = (w) => !!w && !!(w.fill || w.lines);
/** How far the lines and colors of a row go, past its last word. */
export const reachOf = (sheet, y, words) => { let n = words; const cells = sheet.dress?.cells[y], looks = sheet.looks?.[y]; for (let x = Math.min(400, Math.max(cells?.length || 0, looks?.length || 0)); x > n; x--) if (looks?.[x - 1]?.fill || cells?.[x - 1]?.lines) { n = x; break; } return n; };
