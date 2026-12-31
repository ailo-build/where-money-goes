// A statement in PDF: only letters at places on a page. Here they become rows again, under the names of their columns.
import { amountIn, dateIn, fold } from './cells.js';
import { roleOf } from './layout.js';

/** pages: [[{ str, x, y, w, size }]] with y growing upwards. Lines from top to bottom, each cut where there is more than a space. */
export function linesOf(pages) {
  const all = [];
  pages.forEach((items, page) => {
    const rows = [];
    for (const it of [...items].filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) { const near = rows.at(-1); if (near && Math.abs(near.y - it.y) < Math.max(2, Math.min(near.size, it.size) * 0.45)) near.items.push(it); else rows.push({ y: it.y, size: it.size, page, items: [it] }); }
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x); r.segs = [];
      for (const it of r.items) { const s = r.segs.at(-1), gap = s ? it.x - s.x1 : 0; if (s && gap < Math.max(3.5, it.size * 0.62) && !(amountIn(it.str) && amountIn(s.str))) { s.str += (gap > it.size * 0.12 && !/\s$/.test(s.str) ? ' ' : '') + it.str; s.x1 = Math.max(s.x1, it.x + it.w); } else r.segs.push({ str: it.str, x: it.x, x1: it.x + it.w }); }
      for (const s of r.segs) s.str = s.str.trim();
      all.push(r);
    }
  });
  return all;
}
const CENTS = /[.,]\d{2}\)?-?\s*(?:CR|DR)?$/;
/** The day at the start of a line, in one to four words. */
function leadDay(s) { const w = s.split(/\s+/); for (let n = Math.min(5, w.length); n; n--) { const t = w.slice(0, n).join(' '); if (dateIn(t) && !(n === 1 && /^\d+$/.test(t) && t.length !== 8)) return { day: t, rest: w.slice(n).join(' ') }; } return null; }
/** A text and an amount written close together. */
function part(segs) {
  return segs.flatMap((s) => { const m = /^(.*\S)\s+(-?\(?(?:[A-Z]{0,2}\$|€)?\s?-?\d[\d.,]*[.,]\d{2}\)?-?)$/.exec(s.str); if (!m || !amountIn(m[2])) return [s]; const wide = (s.x1 - s.x) / s.str.length, at = s.x1 - m[2].length * wide; return [{ str: m[1], x: s.x, x1: at - wide }, { str: m[2], x: at, x1: s.x1 }]; });
}
const NUM = /^(?:amount|out|in|bal|type)$/;
/** { rows, yearOf }: rows for understand(), with the names of the columns first. */
export function paper(pages) {
  const lines = linesOf(pages), all = lines.map((l) => l.segs.map((s) => s.str).join(' '));
  const cents = lines.some((l) => l.segs.some((s) => amountIn(s.str) && CENTS.test(s.str)));
  let cols = null, unit = '', found = [], names = null; const flat = [];
  for (const l of lines) {
    // The names of the columns, on every page or only on the first.
    const heads = l.segs.map((s) => ({ ...s, role: roleOf(s.str)?.[0] })), roles = new Set(heads.map((h) => h.role).filter(Boolean));
    if (roles.has('date') && [...roles].some((r) => NUM.test(r)) && !l.segs.some((s) => dateIn(s.str) || (amountIn(s.str) && CENTS.test(s.str)))) { cols = heads.filter((h) => h.role); if (!names || cols.length > names.length) names = cols; continue; }
    const day = leadDay(l.segs[0]?.str || '');
    let segs = part(l.segs);
    if (day) { segs = part([{ ...l.segs[0], str: day.rest, x: l.segs[0].x + 1 }, ...l.segs.slice(1)].filter((s) => s.str)); while (segs[0] && dateIn(segs[0].str)) segs = segs.slice(1); const again = segs[0] && leadDay(segs[0].str); if (again?.rest) segs[0] = { ...segs[0], str: again.rest }; }
    const nums = (cols || names || []).filter((c) => NUM.test(c.role)), sums = [], words = [];
    for (const s of segs) {
      const a = amountIn(s.str), is = a && (CENTS.test(s.str) || (!cents && s.str.replace(/\D/g, '').length < 12));
      const near = is && nums.length ? nums.map((c) => [Math.min(Math.abs(c.x1 - s.x1), Math.abs(c.x - s.x), Math.abs((c.x + c.x1) / 2 - (s.x + s.x1) / 2)), c]).sort((p, q) => p[0] - q[0])[0] : null;
      if (is && (!nums.length || near[0] < 45)) sums.push({ ...s, col: near?.[1].role }); else words.push(s);
    }
    const text = words.map((s) => s.str).join(' ').replace(/(?:\s?\.){4,}/g, ' ').trim(), low = fold(text), prev = flat.at(-1);
    if (!day && !sums.length) {
      const inn = /\b(?:deposits?|additions|credits|abonos|depositos|ingresos|payments received)\b/.test(low), out = /\b(?:withdrawals?|subtractions|debits|charges|purchases|fees|checks paid|cargos|retiros|compras|comisiones|egresos)\b/.test(low);
      if (low.length < 60 && inn !== out && l.segs.length < 3) { unit = inn ? 'in' : 'out'; continue; }
      // What didn't fit on the line of the movement, right under it.
      if (prev?.day && prev.page === l.page && prev.low - l.y < l.size * 2.1 && Math.abs(words[0].x - prev.x) < 24 && low.length < 90 && !prev.sealed) { prev.text += ` ${text}`; prev.low = l.y; } else if (prev) prev.sealed = true;
      continue;
    }
    // Some print the day once and leave it out until the next one.
    const under = !day && sums.length && prev?.day && text && prev.page === l.page && Math.abs((words[0]?.x ?? 0) - prev.x) < 6 && !/^(?:saldo|total|subtotal|balance|opening|closing|ending|beginning)/.test(low) && nums.length;
    if (!day && !under) { if (/^(?:saldo|opening|beginning|previous|starting|total|closing|ending)/.test(low)) flat.push({ day: '', text, sums, unit: '', page: l.page, low: l.y, sealed: true }); else if (prev) prev.sealed = true; continue; }
    // A line with a day and no amount, before the table, is the heading of the statement.
    if (day && !sums.length && (!text || !cols)) continue;
    flat.push({ day: day?.day || prev.day, text, sums, unit, page: l.page, low: l.y, x: words[0]?.x ?? 0 });
  }
  if (!flat.some((f) => f.day)) return { rows: [], yearOf: null };
  const nums = names?.filter((c) => NUM.test(c.role)) || [], sided = nums.some((c) => c.role === 'out' || c.role === 'in');
  let rows;
  if (nums.length) {
    const roles = [...new Set(nums.map((c) => c.role))], title = { amount: 'Amount', out: 'Debit', in: 'Credit', bal: 'Balance', type: 'Amount' }, kinds = !sided && flat.some((f) => f.day && f.unit) && flat.every((f) => !f.day || f.unit);
    rows = [['Date', 'Description', ...roles.map((r) => title[r]), ...(kinds ? ['Type'] : [])], ...flat.map((f) => [f.day, f.text, ...roles.map((r) => f.sums.filter((s) => s.col === r).at(-1)?.str || ''), ...(kinds ? [f.unit === 'in' ? 'credit' : f.unit && 'debit'] : [])])];
  } else {
    // Without names: amounts that end at the same place are the same column.
    found = [];
    for (const f of flat) for (const s of f.sums) { const c = found.find((q) => Math.abs(q.x1 - s.x1) < 9); if (c) c.n++; else found.push({ x1: s.x1, n: 1 }); }
    found.sort((a, b) => a.x1 - b.x1);
    rows = flat.map((f) => [f.day, f.text, ...found.map((c) => f.sums.find((s) => Math.abs(s.x1 - c.x1) < 9)?.str || '')]);
  }
  return { rows, yearOf: yearFrom(all) };
}
/** A statement writes «03 ENE» in its rows and the year once, in its period. */
export function yearFrom(lines) {
  let last = null;
  const see = (y, m) => { if (y >= 1990 && y <= 2100 && (!last || y * 12 + m > last.y * 12 + last.m)) last = { y, m }; };
  for (const s of lines.slice(0, 400)) {
    const low = fold(s);
    for (const m of low.matchAll(/\b(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})\b/g)) { const [a, b, y] = m.slice(1).map(Number); see(y, a > 12 ? b : b > 12 ? a : Math.max(a, b)); }
    for (const m of low.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) see(Number(m[1]), Number(m[2]));
    for (const m of low.matchAll(/\b(\d{1,2}(?: de |[-/. ]+)?[a-z]{3,10}\.?(?:,? (?:del? )?|[-/., ]+)\d{4})\b|\b([a-z]{3,9}\.? \d{1,2},? \d{4})\b/g)) { const d = dateIn(m[1] || m[2]); if (d?.day) see(Number(d.day.slice(0, 4)), Number(d.day.slice(5, 7))); }
    for (const m of low.matchAll(/\b([a-z]{3,10})\.? (?:del? )?(\d{4})\b/g)) { const d = dateIn(`1 ${m[1]} ${m[2]}`); if (d?.day) see(Number(m[2]), Number(d.day.slice(5, 7))); }
  }
  return last ? (m) => (m > last.m ? last.y - 1 : last.y) : null;
}
