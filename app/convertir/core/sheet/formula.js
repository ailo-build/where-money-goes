// Programs that write spreadsheets often leave the formulas without a result:
// Excel works them out on opening. Without this, a "Total" would come out empty.
// Only what is well known is worked out. Anything else keeps its formula in sight.
import { colIndex } from './model.js';

const ERRORS = /^#(?:DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!)/;
class CellError { constructor(code) { this.code = code; } }
class Unknown extends Error {}
const bad = (code) => { throw new CellError(code); };
const MAX_VISITS = 20_000_000;

const TOKEN = /\s+|"(?:[^"]|"")*"|#(?:DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!)|(?:'(?:[^']|'')+'|[\p{L}_][\p{L}\d_.]*)!|\$?[A-Za-z]{1,3}\$?\d+(?![\p{L}\d_(.])|\$?[A-Za-z]{1,3}(?=:\$?[A-Za-z]{1,3}(?![\p{L}\d]))|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[\p{L}_][\p{L}\d_.]*|<>|<=|>=|[-+*/^&=<>%(),:]/uy;
function tokens(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src);
    if (!m) throw new Unknown();
    if (m[0].trim()) out.push(m[0]);
  }
  return out;
}

const isRef = (t) => /^\$?[A-Za-z]{1,3}\$?\d+$/.test(t || '');
const isCol = (t) => /^\$?[A-Za-z]{1,3}$/.test(t || '');
const LEVELS = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/'], ['^']];

/** Text of a formula to a small tree. */
function parse(src, dx, dy) {
  const t = tokens(src);
  let i = 0;
  const eat = (x) => { if (t[i] !== x) throw new Unknown(); i++; };
  const place = (ref) => {
    const m = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(ref);
    return { x: colIndex(m[2]) + (m[1] ? 0 : dx), y: Number(m[4]) - 1 + (m[3] ? 0 : dy) };
  };
  const reference = (sheet) => {
    const a = t[i++];
    if (isRef(a)) {
      const from = place(a);
      if (t[i] !== ':') return { k: 'ref', sheet, ...from };
      i++;
      if (!isRef(t[i])) throw new Unknown();
      const to = place(t[i++]);
      return { k: 'range', sheet, x0: Math.min(from.x, to.x), x1: Math.max(from.x, to.x), y0: Math.min(from.y, to.y), y1: Math.max(from.y, to.y) };
    }
    if (isCol(a) && t[i] === ':' && isCol(t[i + 1])) {
      const col = (c) => colIndex(c.replace('$', '')) + (c[0] === '$' ? 0 : dx);
      const p = col(a), q = col(t[i + 1]);
      i += 2;
      return { k: 'range', sheet, x0: Math.min(p, q), x1: Math.max(p, q), y0: 0, y1: Infinity };
    }
    throw new Unknown();
  };
  const atom = () => {
    const x = t[i];
    if (x === undefined) throw new Unknown();
    if (x === '(') { i++; const e = level(0); eat(')'); return e; }
    if (x[0] === '"') { i++; return { k: 'val', v: x.slice(1, -1).replace(/""/g, '"') }; }
    if (ERRORS.test(x)) { i++; return { k: 'err', code: x }; }
    if (/^[\d.]/.test(x)) { i++; return { k: 'val', v: Number(x) }; }
    if (x.endsWith('!')) { i++; return reference(x.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'")); }
    if (t[i + 1] === '(') {
      i += 2;
      const args = [];
      if (t[i] === ')') { i++; return { k: 'fn', name: x.toUpperCase(), args }; }
      for (;;) {
        args.push(t[i] === ',' || t[i] === ')' ? { k: 'val', v: null } : level(0));
        if (t[i] === ',') { i++; continue; }
        eat(')');
        return { k: 'fn', name: x.toUpperCase().replace(/^_XLFN\./, ''), args };
      }
    }
    if (isRef(x) || (isCol(x) && t[i + 1] === ':')) return reference();
    if (/^(true|false)$/i.test(x)) { i++; return { k: 'val', v: /^t/i.test(x) }; }
    throw new Unknown(); // names given to ranges, tables
  };
  const signed = () => {
    if (t[i] === '-') { i++; return { k: 'neg', a: signed() }; }
    if (t[i] === '+') { i++; return signed(); }
    let e = atom();
    while (t[i] === '%') { i++; e = { k: 'pct', a: e }; }
    return e;
  };
  const level = (n) => {
    if (n === LEVELS.length) return signed();
    let a = level(n + 1);
    while (LEVELS[n].includes(t[i])) { const op = t[i++]; a = { k: 'op', op, a, b: level(n + 1) }; }
    return a;
  };
  const tree = level(0);
  if (i !== t.length) throw new Unknown();
  return tree;
}

const num = (v) => {
  if (v == null || v === '') return v == null ? 0 : bad('#VALUE!');
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  if (/^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  if (/\d/.test(v)) throw new Unknown(); // "1,234", "$5", "3/12": Excel may read a number there
  return bad('#VALUE!');
};
const str = (v) => (v == null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? String(Number(v.toPrecision(15))) : v);
const yes = (v) => (typeof v === 'string' ? (/^true$/i.test(v) ? true : /^false$/i.test(v) ? false : bad('#VALUE!')) : !!num(v));
const real = (n) => (Number.isFinite(n) ? n : bad('#NUM!'));
const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
function compare(a, b) {
  if (a == null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b == null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') { const p = a.toLowerCase(), q = b.toLowerCase(); return p < q ? -1 : p > q ? 1 : 0; }
  return Number(a) - Number(b);
}
// 1.005 is kept as 1.00499999…: round what a person reads, as Excel does.
function round(v, d, how = Math.round) {
  const s = Math.sign(v), m = Math.abs(v), k = 10 ** d;
  return real((s * how(Number((m * k).toPrecision(15)))) / k);
}
/** ">=5", "<>x", "text*" */
function matcher(want) {
  if (typeof want !== 'string') return (v) => v != null && compare(v, want) === 0;
  const m = /^(<>|<=|>=|=|<|>)?(.*)$/s.exec(want);
  const op = m[1] || '=', n = m[2].trim() !== '' && Number.isFinite(Number(m[2])) ? Number(m[2]) : null;
  if (n != null) return (v) => (typeof v !== 'number' ? op === '<>' : { '=': v === n, '<>': v !== n, '<': v < n, '>': v > n, '<=': v <= n, '>=': v >= n }[op]);
  if (op !== '=' && op !== '<>') return (v) => typeof v === 'string' && { '<': compare(v, m[2]) < 0, '>': compare(v, m[2]) > 0, '<=': compare(v, m[2]) <= 0, '>=': compare(v, m[2]) >= 0 }[op];
  if (/~/.test(m[2])) throw new Unknown();
  const re = new RegExp(`^${m[2].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '[^]*').replace(/\?/g, '[^]')}$`, 'i');
  return (v) => re.test(v == null ? '' : str(v)) === (op === '=');
}

/**
 * @param o.sheets  names of the sheets, in order
 * @param o.size    (sheet) => number of rows
 * @param o.cell    (sheet, x, y) => number | text | true/false | null when empty |
 *                  undefined when it can't be known. It may call run() again for
 *                  a cell that has a formula of its own.
 */
export function calculator({ sheets, size, cell }) {
  const byName = new Map(sheets.map((n, i) => [n.toLowerCase(), i]));
  let visits = 0;
  const sheetOf = (e, here) => { if (e.sheet === undefined) return here; const i = byName.get(e.sheet.toLowerCase()); if (i === undefined) throw new Unknown(); return i; };
  /** A cell as it is, with its error if it has one: what counts and compares goes past errors. */
  const peek = (s, x, y) => {
    if (x < 0 || y < 0) bad('#REF!');
    if (++visits > MAX_VISITS) throw new Unknown();
    const v = cell(s, x, y);
    if (v === undefined) throw new Unknown();
    return v;
  };
  const at = (s, x, y) => { const v = peek(s, x, y); if (typeof v === 'string' && ERRORS.test(v)) bad(v); return v; };
  function* walk(e, here, at = peek) {
    const s = sheetOf(e, here);
    if (e.k === 'ref') { yield at(s, e.x, e.y); return; }
    const last = Math.min(e.y1, size(s) - 1);
    for (let y = e.y0; y <= last; y++) for (let x = e.x0; x <= e.x1; x++) yield at(s, x, y);
  }
  /** Numbers of a list of arguments: in ranges only real numbers count. */
  function* numbers(args, here) {
    for (const a of args) {
      if (a.k === 'ref' || a.k === 'range') { for (const v of walk(a, here, at)) if (typeof v === 'number') yield v; } else yield num(value(a, here));
    }
  }
  const sum = (args, here) => { let n = 0; for (const v of numbers(args, here)) n += v; return n; };
  const area = (e) => { if (e?.k === 'ref') return { ...e, k: 'range', x0: e.x, x1: e.x, y0: e.y, y1: e.y }; if (e?.k !== 'range') throw new Unknown(); return e; };
  /** Cells of the range that pass every condition, as [column, row] steps from its corner. */
  function* passing(pairs, here) {
    const list = [];
    for (let i = 0; i < pairs.length; i += 2) { if (!pairs[i + 1]) throw new Unknown(); list.push([area(pairs[i]), matcher(value(pairs[i + 1], here))]); }
    const [first] = list[0];
    // Past the last row everything is empty: it only counts when every condition takes an empty cell.
    const blanks = list.every(([, ok]) => ok(null));
    if (blanks && first.y1 === Infinity) throw new Unknown();
    const last = blanks ? first.y1 : Math.min(first.y1, first.y0 + Math.max(...list.map(([r]) => size(sheetOf(r, here)) - 1 - r.y0)));
    for (let y = first.y0; y <= last; y++) for (let x = first.x0; x <= first.x1; x++) {
      if (list.every(([r, ok]) => ok(peek(sheetOf(r, here), r.x0 + x - first.x0, r.y0 + y - first.y0)))) yield [x - first.x0, y - first.y0];
    }
  }
  function* picked(target, pairs, here) {
    const r = area(target), s = sheetOf(r, here);
    for (const [dx, dy] of passing(pairs, here)) { const v = at(s, r.x0 + dx, r.y0 + dy); if (typeof v === 'number') yield v; }
  }
  const total = (list) => { let n = 0; for (const v of list) n += v; return n; };
  const mean = (list) => { let n = 0, c = 0; for (const v of list) { n += v; c++; } return c ? n / c : bad('#DIV/0!'); };
  const best = (list, take) => { let r = null; for (const v of list) r = r === null ? v : take(r, v); return r ?? 0; };

  const FN = {
    SUM: (a, h) => sum(a, h),
    AVERAGE: (a, h) => mean(numbers(a, h)),
    MIN: (a, h) => best(numbers(a, h), Math.min),
    MAX: (a, h) => best(numbers(a, h), Math.max),
    PRODUCT: (a, h) => best(numbers(a, h), (p, q) => p * q),
    COUNT: (a, h) => a.reduce((n, e) => { if (e.k !== 'ref' && e.k !== 'range') return n + (typeof value(e, h) === 'number'); for (const v of walk(e, h)) n += typeof v === 'number'; return n; }, 0),
    COUNTA: (a, h) => a.reduce((n, e) => { if (e.k !== 'ref' && e.k !== 'range') return n + 1; for (const v of walk(e, h)) n += v != null; return n; }, 0),
    COUNTIF: (a, h) => { let n = 0; for (const _ of passing(a, h)) n++; return n; },
    SUMIF: ([r, c, t], h) => total(picked(t || r, [r, c], h)),
    SUMIFS: ([t, ...p], h) => total(picked(t, p, h)),
    AVERAGEIF: ([r, c, t], h) => mean(picked(t || r, [r, c], h)),
    IF: ([c, a, b], h) => (yes(value(c, h)) ? (a ? value(a, h) : true) : b ? value(b, h) : false),
    IFERROR: ([a, b], h) => { try { return value(a, h); } catch (e) { if (e instanceof CellError) return value(b, h); throw e; } },
    AND: (a, h) => a.every((e) => yes(value(e, h))),
    OR: (a, h) => a.map((e) => yes(value(e, h))).some(Boolean),
    NOT: ([a], h) => !yes(value(a, h)),
    ROUND: ([a, d], h) => round(num(value(a, h)), d ? num(value(d, h)) : 0),
    ROUNDUP: ([a, d], h) => round(num(value(a, h)), d ? num(value(d, h)) : 0, Math.ceil),
    ROUNDDOWN: ([a, d], h) => round(num(value(a, h)), d ? num(value(d, h)) : 0, Math.floor),
    INT: ([a], h) => Math.floor(num(value(a, h))),
    ABS: ([a], h) => Math.abs(num(value(a, h))),
    SQRT: ([a], h) => real(Math.sqrt(num(value(a, h)))),
    POWER: ([a, b], h) => real(num(value(a, h)) ** num(value(b, h))),
    MOD: ([a, b], h) => { const p = num(value(a, h)), q = num(value(b, h)); return q ? p - q * Math.floor(p / q) : bad('#DIV/0!'); },
    LEN: ([a], h) => str(value(a, h)).length,
    UPPER: ([a], h) => str(value(a, h)).toUpperCase(),
    LOWER: ([a], h) => str(value(a, h)).toLowerCase(),
    TRIM: ([a], h) => str(value(a, h)).trim().replace(/ +/g, ' '),
    LEFT: ([a, n], h) => str(value(a, h)).slice(0, n ? Math.max(0, num(value(n, h))) : 1),
    RIGHT: ([a, n], h) => { const s = str(value(a, h)), k = n ? Math.max(0, num(value(n, h))) : 1; return k ? s.slice(-k) : ''; },
    MID: ([a, p, n], h) => { const k = num(value(p, h)) - 1; if (k < 0) bad('#VALUE!'); return str(value(a, h)).slice(k, k + num(value(n, h))); },
    CONCATENATE: (a, h) => a.map((e) => str(value(e, h))).join(''),
  };
  FN.COUNTIFS = FN.COUNTIF;
  /** Where a value is in a column or a row of cells: the same one, or the last that doesn't go past it (sorted lists). */
  const find = (want, n, get, exact) => {
    if (want == null || (exact && typeof want === 'string' && /[*?~]/.test(want))) throw new Unknown();
    let hit = -1;
    for (let i = 0; i < n; i++) {
      const v = get(i);
      if (v == null || rank(v) !== rank(want)) continue;
      const c = compare(v, want);
      if (exact ? c === 0 : c <= 0) hit = i;
      if (exact ? c === 0 : c > 0) break;
    }
    return hit < 0 ? bad('#N/A') : hit;
  };
  const inside = (e, h) => { const r = area(e), s = sheetOf(r, h); return { w: r.x1 - r.x0 + 1, h: Math.min(r.y1, size(s) - 1) - r.y0 + 1, get: (x, y) => at(s, r.x0 + x, r.y0 + y), key: (x, y) => peek(s, r.x0 + x, r.y0 + y) }; };
  const nth = (e, h, max) => { const k = Math.floor(num(value(e, h))); return k < 1 ? bad('#VALUE!') : k > max ? bad('#REF!') : k - 1; };
  FN.VLOOKUP = ([v, t, k, near], h) => { const r = inside(t, h), x = nth(k, h, r.w); return r.get(x, find(value(v, h), r.h, (y) => r.key(0, y), near ? !yes(value(near, h)) : false)); };
  FN.HLOOKUP = ([v, t, k, near], h) => { const r = inside(t, h), y = nth(k, h, r.h); return r.get(find(value(v, h), r.w, (x) => r.key(x, 0), near ? !yes(value(near, h)) : false), y); };
  FN.MATCH = ([v, t, how], h) => {
    const r = inside(t, h), kind = how ? num(value(how, h)) : 1;
    if (kind < 0 || (r.w > 1 && r.h > 1)) throw new Unknown();
    return find(value(v, h), r.w > 1 ? r.w : r.h, (i) => (r.w > 1 ? r.key(i, 0) : r.key(0, i)), kind === 0) + 1;
  };
  FN.INDEX = ([t, a, b], h) => {
    const r = inside(t, h), row = r.h === 1 && r.w > 1 && !b;
    return row ? r.get(nth(a, h, r.w), 0) : r.get(b ? nth(b, h, r.w) : r.w > 1 ? bad('#REF!') : 0, nth(a, h, r.h));
  };
  FN.CONCAT = (a, h) => a.map((e) => (e.k === 'range' ? [...walk(e, h, at)].map(str).join('') : str(value(e, h)))).join('');

  function value(e, here) {
    switch (e?.k) {
      case 'val': return e.v;
      case 'err': return bad(e.code);
      case 'ref': return at(sheetOf(e, here), e.x, e.y);
      case 'neg': return -num(value(e.a, here));
      case 'pct': return num(value(e.a, here)) / 100;
      case 'fn': { if (!Object.hasOwn(FN, e.name)) throw new Unknown(); return FN[e.name](e.args, here); }
      case 'op': {
        const a = value(e.a, here), b = value(e.b, here);
        switch (e.op) {
          case '&': return str(a) + str(b);
          case '+': return num(a) + num(b);
          case '-': return num(a) - num(b);
          case '*': return num(a) * num(b);
          case '/': { const p = num(a), q = num(b); return q ? p / q : bad('#DIV/0!'); }
          case '^': return real(num(a) ** num(b));
          case '=': return compare(a, b) === 0;
          case '<>': return compare(a, b) !== 0;
          case '<': return compare(a, b) < 0;
          case '>': return compare(a, b) > 0;
          case '<=': return compare(a, b) <= 0;
          default: return compare(a, b) >= 0;
        }
      }
      default: throw new Unknown();
    }
  }
  /** The result, an error text such as "#DIV/0!", or undefined when it isn't known how. */
  return function run(src, sheet, { dx = 0, dy = 0 } = {}) {
    try {
      const v = value(parse(src, dx, dy), sheet);
      return typeof v === 'number' ? Number(v.toPrecision(15)) : v ?? 0;
    } catch (e) {
      if (e instanceof CellError) return e.code;
      if (e instanceof Unknown || e instanceof RangeError || e instanceof TypeError) return undefined;
      throw e;
    }
  };
}
