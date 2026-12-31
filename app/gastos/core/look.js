// The sums: what went out, what came in, by group and by month, what repeats, what changed and what looks charged twice.
// Always in whole cents. A movement is in one place only: money out, money in, or between the person's own accounts.
import { fold } from './cells.js';
import { GROUPS, guess, isMoved, isOwn, keyOf } from './sort.js';

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const same = (text) => fold(text).replace(/[^a-z0-9]/g, '');
/** Puts a file's movements next to the ones there are. What is already there, because two files share some days, is set aside once.
    The same charge twice inside one file stays twice: there the bank says it happened twice. */
export function join(old, fresh) {
  const left = new Map(), put = (k, e) => { if (left.has(k)) left.get(k).push(e); else left.set(k, [e]); }, keys = (e) => [`${e.day}|${e.cents}`];
  for (const e of old) put(keys(e)[0], e);
  const added = [], again = [];
  for (const e of fresh) {
    const list = left.get(keys(e)[0]) || [], i = list.findIndex((o) => (o.coin && e.coin && o.coin !== e.coin && o.coin !== '$' && e.coin !== '$' ? false : e.uid && o.uid ? e.uid === o.uid : e.bal != null && o.bal != null ? e.bal === o.bal : same(e.text) === same(o.text) || (keyOf(e.text) === keyOf(o.text) && keyOf(e.text).length > 4)));
    if (i >= 0) { list.splice(i, 1); again.push(e); } else added.push(e);
  }
  return { added, again };
}

/** What a shop charges and what it gives back are taught apart. */
export const ruleOf = (e) => (e.cents > 0 ? `+${e.key}` : e.key);
/** rules: { shop: group } the person taught. mine: { id: group } for one movement alone. */
export function study(entries, { rules = {}, mine = {} } = {}) {
  const list = entries.map((e) => { const key = keyOf(e.text || e.more || ''); return { ...e, key, group: '' }; });
  const files = new Set(list.map((e) => e.file));
  const pairs = files.size > 1 ? twins(list) : new Set();
  const spentAt = new Set(list.filter((e) => e.cents < 0).map((e) => e.key));
  for (const e of list) {
    const all = `${e.text} ${e.more || ''}`, told = mine[e.id] || (Object.hasOwn(rules, ruleOf(e)) ? rules[ruleOf(e)] : '');
    if (told) e.group = told;
    else if (pairs.has(e.id) || isOwn(all, e.cents)) e.group = 'own';
    else if (e.cents >= 0) e.group = 'in';
    else e.group = guess(e.text) || guess(all) || (e.cat && guess(e.cat)) || 'other';
    if (e.group !== 'own') { if (e.cents >= 0) e.group = 'in'; else if (e.group === 'in') e.group = guess(all) || 'other'; }
    if (e.group === 'in' && spentAt.has(e.key)) e.back = true;
  }
  return list;
}
/** The same money leaving one file and arriving in another within four days, when either side says it is a transfer or a payment. */
function twins(list) {
  const out = new Map(), hit = new Set();
  for (const e of list) if (e.cents < 0) { const l = out.get(-e.cents); if (l) l.push(e); else out.set(-e.cents, [e]); }
  for (const e of list) {
    if (e.cents <= 0) continue;
    const near = (out.get(e.cents) || []).filter((o) => o.file !== e.file && !hit.has(o.id) && Math.abs(days(o.day, e.day)) <= 4 && isMoved(`${o.text} ${o.more || ''}`) && isMoved(`${e.text} ${e.more || ''}`)).sort((a, b) => Math.abs(days(a.day, e.day)) - Math.abs(days(b.day, e.day)));
    if (near[0]) { hit.add(near[0].id); hit.add(e.id); }
  }
  return hit;
}
const add = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
/** Totals of a list already studied: { out, in, own, groups: [{ id, cents, n }] from most to least }. */
export function totals(list) {
  let out = 0, into = 0, own = 0, owns = 0; const cents = new Map(), n = new Map();
  for (const e of list) { if (e.group === 'own') { own += Math.abs(e.cents); owns++; } else if (e.cents < 0) { out -= e.cents; add(cents, e.group, -e.cents); add(n, e.group, 1); } else into += e.cents; }
  return { out, in: into, own, owns, groups: [...cents].map(([id, c]) => ({ id, cents: c, n: n.get(id) })).sort((a, b) => b.cents - a.cents || GROUPS.indexOf(a.id) - GROUPS.indexOf(b.id)) };
}
/** Each month there is, with no gaps: [{ id: '2026-03', out, in, whole }]. whole: the file has it from start to end. */
export function months(list) {
  if (!list.length) return [];
  const by = new Map(); let from = list[0].day, to = from;
  for (const e of list) { const m = e.day.slice(0, 7); if (e.day < from) from = e.day; if (e.day > to) to = e.day; if (!by.has(m)) by.set(m, []); by.get(m).push(e); }
  const all = []; let [y, m] = from.split('-').map(Number); const end = to.slice(0, 7);
  for (let id = from.slice(0, 7); id <= end; id = `${y}-${String(m).padStart(2, '0')}`) { const t = totals(by.get(id) || []); all.push({ id, out: t.out, in: t.in, groups: t.groups, whole: true }); if (++m > 12) { m = 1; y++; } }
  if (Number(from.slice(8)) > 5) all[0].whole = false;
  const last = new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)), 0)).getUTCDate();
  if (Number(to.slice(8)) < last - 5) all.at(-1).whole = false;
  return all;
}
/** What moved most between the last two whole months: [{ id, now, before, by }], or null when there aren't two in a row. */
export function changes(list) {
  const all = months(list), i = all.findLastIndex((m, k) => k && m.whole && all[k - 1].whole);
  if (i < 1) return null;
  const now = new Map(all[i].groups.map((g) => [g.id, g.cents])), before = new Map(all[i - 1].groups.map((g) => [g.id, g.cents]));
  const rows = [...new Set([...now.keys(), ...before.keys()])].map((id) => ({ id, now: now.get(id) || 0, before: before.get(id) || 0 })).map((r) => ({ ...r, by: r.now - r.before })).filter((r) => r.by).sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
  return { month: all[i].id, than: all[i - 1].id, out: all[i].out, was: all[i - 1].out, rows: rows.slice(0, 4) };
}
const middle = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const EVERY = [['week', 6, 8], ['month', 26, 35], ['year', 350, 380]];
/** What is charged again and again at the same pace and for about the same: subscriptions, rent, the phone. Going to the same market every week isn't that. */
export function repeats(list) {
  const by = new Map();
  for (const e of list) if (e.cents < 0 && e.group !== 'own' && !/^(?:cash|send|food|eat|move)$/.test(e.group)) { const l = by.get(e.key); if (l) l.push(e); else by.set(e.key, [e]); }
  const end = list.reduce((d, e) => (e.day > d ? e.day : d), '');
  const found = [];
  for (const [key, all] of by) {
    if (all.length < 2 || all.length > 400) continue;
    for (const run of runs(all)) {
      const gaps = run.slice(1).map((e, i) => days(run[i].day, e.day)), pace = middle(gaps), every = EVERY.find(([, a, b]) => pace >= a && pace <= b);
      if (!every || gaps.some((g) => g < every[1] - 1 || g > every[2] + 1)) continue;
      const sure = run.length >= (every[0] === 'week' ? 4 : 3) || (run.length === 2 && every[0] !== 'week' && run[0].cents === run[1].cents && /^(?:fun|bills|home|health|learn)$/.test(run[0].group));
      if (!sure) continue;
      const now = -run.at(-1).cents, steps = []; let was = -run[0].cents;
      for (const e of run.slice(1)) { if (-e.cents !== was) { steps.push({ day: e.day, from: was, to: -e.cents }); was = -e.cents; } }
      // A light bill is different every month: that isn't a price that went up.
      const fixed = steps.length <= Math.max(1, Math.floor((run.length - 1) / 3)), up = fixed ? steps.findLast((s) => s.to > s.from) : null;
      found.push({ key, group: run.at(-1).group, every: every[0], n: run.length, now, fixed, up: up || null, last: run.at(-1).day, live: days(run.at(-1).day, end) <= every[2] + 5, ids: run.map((e) => e.id) });
    }
  }
  const monthly = (r) => (r.every === 'week' ? r.now * 4 : r.every === 'year' ? r.now / 12 : r.now);
  return found.sort((a, b) => Number(b.live) - Number(a.live) || Number(!!b.up) - Number(!!a.up) || monthly(b) - monthly(a));
}
/** One shop can charge two different things: each keeps its own line, as long as the amounts stay close to each other. */
function runs(all) {
  const lines = [];
  for (const e of [...all].sort((a, b) => (a.day < b.day ? -1 : 1))) { const c = -e.cents, l = lines.filter((q) => Math.abs(c + q.at(-1).cents) <= -q.at(-1).cents * 0.35 && days(q.at(-1).day, e.day) > 4).sort((p, q) => Math.abs(c + p.at(-1).cents) - Math.abs(c + q.at(-1).cents))[0]; if (l) l.push(e); else lines.push([e]); }
  return lines.filter((l) => l.length > 1);
}
/** The same shop, the same amount, the same day or the next one: worth a look. Small repeated things (a fare, cash) are left out. */
export function doubles(list) {
  const by = new Map();
  for (const e of list) if (e.cents < 0 && !/^(?:own|move|cash|send|fees)$/.test(e.group)) { const k = `${e.key}|${e.cents}|${e.file}`, l = by.get(k); if (l) l.push(e); else by.set(k, [e]); }
  const found = [];
  for (const l of by.values()) { if (l.length < 2 || l.length > 200) continue; l.sort((a, b) => (a.day < b.day ? -1 : 1)); let set = [l[0]]; const close = () => { if (set.length > 1 && set.length < 4) found.push({ key: set[0].key, cents: -set[0].cents, list: set }); }; for (const e of l.slice(1)) { if (days(set.at(-1).day, e.day) <= 1) set.push(e); else { close(); set = [e]; } } close(); }
  return found.sort((a, b) => b.cents - a.cents);
}
/** The currency most of the movements are in, and the others. Amounts of different currencies are never added together. */
export function coins(entries) { const m = new Map(); for (const e of entries) add(m, e.coin || '', 1); return [...m].sort((a, b) => b[1] - a[1]).map(([c]) => c); }
/** The movements of a group, put together by shop: [{ key, cents, list }]. */
export function shops(list) { const m = new Map(); for (const e of list) { const s = m.get(e.key); if (s) { s.cents += Math.abs(e.cents); s.list.push(e); } else m.set(e.key, { key: e.key, cents: Math.abs(e.cents), list: [e] }); } return [...m.values()].sort((a, b) => b.cents - a.cents); }

/** Rectangles as large as their amounts, as square as they can be: [{ x, y, w, h }] in parts of 100. ratio: how wide the box is for its height. */
export function tiles(values, ratio = 1) {
  const all = values.reduce((a, b) => a + b, 0), out = []; let x = 0, y = 0, w = ratio, h = 1, i = 0;
  const area = values.map((v) => (all ? (v / all) * ratio : 0));
  const worst = (row, side) => { const s = row.reduce((a, b) => a + b, 0); return Math.max(...row.map((a) => Math.max((side * side * a) / (s * s), (s * s) / (side * side * a)))); };
  while (i < area.length) {
    const side = Math.min(w, h), row = [area[i++]];
    while (i < area.length && worst([...row, area[i]], side) <= worst(row, side)) row.push(area[i++]);
    const thick = row.reduce((a, b) => a + b, 0) / side; let at = 0;
    for (const a of row) { const long = a / thick; out.push(w >= h ? { x, y: y + at, w: thick, h: long } : { x: x + at, y, w: long, h: thick }); at += long; }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
  }
  return out.map((t) => ({ x: (t.x / ratio) * 100, y: t.y * 100, w: (t.w / ratio) * 100, h: t.h * 100 }));
}
