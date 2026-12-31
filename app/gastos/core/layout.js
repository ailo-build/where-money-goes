// From the rows of any bank's file to its movements. It looks at the names of the columns and at what they hold, decides from the
// data how days and amounts are written, and uses the running balance, when there is one, to know what went out and what came in.
// When the file does not say something, it asks one question ({ ask }) with an example taken from it; it never picks for the person.
import { amountIn, centsOf, dateIn, dayOf, fold, marksIn } from './cells.js';
import { isIncome, isSpend } from './sort.js';

// ---- the names of the columns --------------------------------------------------------------------------------------------------------
const OUT = /\b(?:cargos?|debitos?|debe|retiros?|egresos?|salidas?|gastos?|giros?|withdrawals?|debits?|charges?|money out|paid out|spent|out)\b/;
const IN = /\b(?:abonos?|creditos?|haber|depositos?|ingresos?|entradas?|deposits?|credits?|money in|paid in|received|in)\b/;
const SKIP = /^(?:(?:no|n|nro|num|numero|number|id|folio|clave|codigo|code|sucursal|oficina|branch|cuenta|account|tarjeta|card|cheque|check|iban|bic|ref|referencia|reference|hora|time|secuencia|autorizacion|documento|slip|rut|nit)\b|.*\b(?:account (?:number|name|type)|card (?:no|number|member)|check number|numero de (?:cuenta|tarjeta|cheque))\b)/;
/** What a column holds, from its name: [role, how good a name it is]. */
export function roleOf(name) {
  const s = fold(name).replace(/[.:*#º°()[\]_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 60) return null;
  const words = s.split(' ').length;
  if (/\b(?:fecha|date|fec|fch|dia)\b/.test(s) || /^(?:f (?:valor|operacion|oper)|posted|started|completed|booked)$/.test(s)) return words > 6 ? null : ['date', /valor|value|vencimiento|due|corte/.test(s) ? 1 : /post|asiento|contable|cargo|registro|liquid|complet/.test(s) ? 2 : 3];
  if (words > 7) return null;
  if (/\b(?:saldos?|balance|bal|disponible)\b/.test(s)) return ['bal', /disponible|available/.test(s) ? 1 : 2];
  if (/\b(?:moneda|divisa|currency|ccy)\b/.test(s)) return ['coin', /original|origen|local|extranjer|foreign/.test(s) ? 0 : 1];
  if (/\b(?:categoria|category|rubro)\b/.test(s)) return ['cat', 1];
  if (/^(?:estado|status|estatus|situacion|state)$/.test(s)) return ['state', 1];
  if (/^(?:tipo|type|d \/ c|d\/c|c\/d|dc|dr\/cr|cr\/dr|naturaleza|signo|sign|indicador|indicator|credit debit indicator)\b/.test(s)) return ['type', 1];
  if (/^(?:fees?|comision|comisiones)$/.test(s)) return ['fee', 1];
  const out = OUT.test(s), into = IN.test(s);
  if (out && into) return ['type', 2];
  if (/\b(?:importe|monto|valor|amount|cantidad|cuantia|amt)\b/.test(s)) return out ? ['out', 3] : into ? ['in', 3] : ['amount', /original|local|extranjer|foreign|fee|comision/.test(s) ? 1 : 3];
  if (SKIP.test(s)) return ['skip', 1];
  if (out) return ['out', 2];
  if (into) return ['in', 2];
  if (/\b(?:descripcion|concepto|description|detalles?|details?|narrative|glosa|comercio|merchant|payee|establecimiento|leyenda)\b/.test(s)) return ['text', 3];
  if (/\b(?:movimientos?|transaccion|transaction|operacion|name|nombre|memo|beneficiario|contraparte|counterparty|observaciones|notes?|notas|informacion)\b/.test(s)) return ['text', 2];
  if (/^total$/.test(s)) return ['amount', 1];
  return null;
}
const NOTE = /^(?:saldo (?:anterior|inicial|final|al|a |del?|promedio|disponible|actual)|saldo$|(?:opening|closing|beginning|ending|starting|previous|new|current|available) balance|balance (?:forward|brought|as of|last|al)|saldos? )/;
// A shop called New Balance and the credit of a phone are movements, not the balance of the account.
const SHOP = /^(?:new balance (?!(?:as|on|at|al|for|from|of|and|is|total|amount|due|owed|in)\b)[a-z&'#]|saldo (?:movil|celular|prepago|tiempo|telcel|claro|tigo|movistar|entel|bait|unefon)\b)/;
const TOTAL = /^(?:sub)?total(?:es)?\b|^sumas?\b|^(?:numero|cantidad) de |^fin del? |^end of |^generado|^generated|^pagina|^page \d/;
const GONE = /^(?:declined|rejected|rechazad|cancelad|cancelled|canceled|failed|fallid|reversad|reverted|anulad|denegad|void)/;
const sideOf = (s) => { const x = fold(s); return /^(?:c|cr|h|\+|a|abono|credito|credit|haber|ingreso|deposito|deposit|entrada|in)\b|^\+$/.test(x) || /\b(?:abono|credit|credito|ingreso|deposit|deposito)$/.test(x) ? 'in' : /^(?:d|dr|db|-|cargo|debito|debit|debe|egreso|retiro|withdrawal|salida|gasto|sale|purchase|compra|fee|check|cheque|atm|pos|out)\b|^-$/.test(x) || /\b(?:cargo|debit|debito)$/.test(x) ? 'out' : null; };
const blank = (c) => c == null || c === '' || (typeof c === 'string' && !c.trim());
const wordsOf = (c) => (blank(c) ? '' : typeof c === 'object' ? c.d : String(c).replace(/\s+/g, ' ').trim());
export const rowText = (row) => row.map(wordsOf).filter(Boolean).join('  ');

/** The row with the names of the columns: { at, cols: [{ x, role, rank }] } or null. */
function headerOf(rows) {
  let best = null;
  for (let at = 0; at < Math.min(rows.length, 80); at++) {
    const cols = [], seen = new Set();
    rows[at].forEach((c, x) => { if (typeof c !== 'string' || dateIn(c)) return; const r = roleOf(c); if (r) { cols.push({ x, role: r[0], rank: r[1] }); if (r[0] !== 'skip') seen.add(r[0]); } });
    const money = seen.has('amount') || seen.has('out') || seen.has('in') || (seen.has('type') && cols.length > 2);
    if (!seen.has('date') || !money) continue;
    const score = seen.size * 10 + cols.length;
    if (!best || score > best.score) best = { at, cols, score };
    if (best && at > best.at + 25) break;
  }
  return best;
}
/** What the cells of a column are, whatever its name says. */
function look(rows, x) {
  let full = 0, dates = 0, sums = 0, words = 0, letters = 0, marked = 0, sides = 0;
  for (const r of rows) {
    const c = r[x]; if (blank(c)) continue;
    full++;
    if (dateIn(c)) dates++;
    else { const a = amountIn(c); if (a) { sums++; if (a.n != null ? !Number.isInteger(a.n) : /[.,]\d{1,2}$/.test(a.digits) || a.coin) marked++; } else if (typeof c === 'string') { words++; letters += Math.min(60, c.length); if (sideOf(c)) sides++; } }
  }
  return { x, full, dates, sums, words, letters: words ? letters / words : 0, marked, sides };
}

// ---- days --------------------------------------------------------------------------------------------------------------------------------
const make = (p, order, yearOf) => { const [m, d] = p.m ? [p.m, p.d] : order === 'mdy' ? [p.a, p.b] : [p.b, p.a]; return dayOf(p.y ?? yearOf(m), m, d); };
const sorted = (days) => { let up = true, down = true, moves = false; for (let i = 1; i < days.length; i++) { if (days[i] < days[i - 1]) up = false; if (days[i] > days[i - 1]) down = false; if (days[i] !== days[i - 1]) moves = true; } return (up || down) && moves; };
/** 'dmy' | 'mdy', or null when the file fits both. */
function orderOf(parts, today, yearOf) {
  const halves = parts.filter((p) => p.a);
  if (!halves.length) return 'dmy';
  const dmy = halves.filter((p) => p.a > 12).length, mdy = halves.filter((p) => p.b > 12).length;
  if (dmy && mdy) return Math.min(dmy, mdy) * 20 < Math.max(dmy, mdy) ? (dmy > mdy ? 'dmy' : 'mdy') : null;
  if (dmy) return 'dmy';
  if (mdy) return 'mdy';
  if (halves.every((p) => p.a === p.b)) return 'dmy';
  const as = (o) => halves.map((p) => make(p, o, yearOf)), a = as('dmy'), b = as('mdy'), late = (l) => l.some((d) => d > today);
  if (late(a) !== late(b)) return late(a) ? 'mdy' : 'dmy';
  // Rows in order of day only one way: that way it is. Three different days at least: fewer prove nothing.
  if (new Set(a).size >= 3 && sorted(a) !== sorted(b)) return sorted(a) ? 'dmy' : 'mdy';
  return null;
}

// ---- the balance ---------------------------------------------------------------------------------------------------------------------------
/** Goes along the running balance: +1 where it says the money came in, -1 where it went out, 0 where it can't tell. */
function walk(list) {
  const tries = [1, -1].map((dir) => {
    const says = new Array(list.length).fill(0);
    let fit = 0, of = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i], before = dir > 0 ? (i ? list[i - 1].bal : e.opening) : i + 1 < list.length ? list[i + 1].bal : e.opening;
      if (e.bal == null || before == null) continue;
      of++;
      const step = e.bal - before;
      if (Math.abs(step) === Math.abs(e.cents)) { fit++; says[i] = Math.sign(step); }
    }
    return { dir, says, fit, of };
  });
  return tries[1].fit > tries[0].fit ? tries[1] : tries[0];
}

/** rows: [[cell]] with cell: text, number or { d: day }. answers: { order, dec, sign, year, amount } from questions already asked.
    { entries: [{ day, cents (out is negative), text, more, bal, coin, row }], bad: [{ row, text, why }], check: { ok, of } | null, coins } or { ask } */
export function understand(rows, { answers = {}, today = '2100-01-01', yearOf: given = null, first = 1 } = {}) {
  const head = headerOf(rows), body = rows.slice(head ? head.at + 1 : 0), wide = body.slice(0, 5000).reduce((n, r) => Math.max(n, r.length), 0);
  if (!body.some((r) => r.some(dateIn))) return { error: head ? 'NO_ROWS' : rows.some((r) => r.some((c) => !blank(c))) ? 'NO_TABLE' : 'EMPTY' };
  const sample = body.slice(0, 2000), seen = Array.from({ length: Math.min(wide, 60) }, (_, x) => look(sample, x)), at = {};
  const isDate = (s) => s && s.dates >= Math.max(1, s.full * 0.5), isSum = (s) => s && s.sums >= Math.max(1, s.full * 0.5);
  const pick = (role, ok) => head?.cols.filter((c) => c.role === role && ok(seen[c.x])).sort((a, b) => b.rank - a.rank || a.x - b.x).map((c) => c.x) || [];
  // Its name is only believed when what it holds agrees: «Valor» is an amount in one country and a day in another.
  at.date = pick('date', isDate)[0] ?? seen.find((s) => isDate(s))?.x;
  if (at.date == null) return { error: 'NO_TABLE' };
  at.out = pick('out', (s) => isSum(s))[0]; at.in = pick('in', (s) => isSum(s) && s.x !== at.out)[0];
  at.bal = pick('bal', isSum)[0];
  at.amount = pick('amount', isSum)[0];
  at.type = pick('type', (s) => s?.words && s.sides > s.words * 0.5)[0];
  // «Cargo / Abono» can be the name of the amount itself.
  if (at.amount == null && at.out == null && at.in == null) at.amount = pick('type', isSum)[0];
  at.coin = pick('coin', (s) => s?.words)[0]; at.cat = pick('cat', (s) => s?.words)[0]; at.state = pick('state', (s) => s?.words)[0]; at.fee = at.bal == null ? undefined : pick('fee', isSum)[0];
  const taken = new Set(Object.values(at).filter((x) => x != null)), named = new Map(head?.cols.map((c) => [c.x, c.role]) || []);
  const texts = [...pick('text', (s) => s?.words), ...seen.filter((s) => !named.has(s.x) && !taken.has(s.x) && s.words > s.full * 0.4 && s.letters > 3).sort((a, b) => b.letters - a.letters).map((s) => s.x)].filter((x, i, a) => !taken.has(x) && a.indexOf(x) === i);
  // Una columna que solo dice «DEBIT» o «CREDIT» no es el lugar, aunque se llame «Details»: va después de la que cambia de un renglón a otro.
  const kinds = new Map(texts.map((x) => [x, new Set(sample.map((r) => fold(wordsOf(r[x]))).filter(Boolean)).size])), few = (x) => (kinds.get(x) < 4 ? 1 : 0);
  if (texts.some((x) => !few(x))) texts.sort((x, y) => few(x) - few(y));

  // Without names, or with one that didn't help: the columns with numbers, and the balance is the one that adds up with another.
  let split = null;
  if (at.amount == null && at.out == null && at.in == null) {
    const sums = seen.filter((s) => isSum(s) && !taken.has(s.x) && !/^(?:skip|bal)$/.test(named.get(s.x) || '') && (s.marked || !seen.some((o) => isSum(o) && o.marked))).map((s) => s.x);
    const found = sums.length + (at.bal != null ? 1 : 0) > 1 ? pairOf(sample, at.bal == null ? sums : [...sums, at.bal], at.bal) : null;
    if (found) { at.bal = found.bal; if (found.cols.length === 1) at.amount = found.cols[0]; else split = found.cols; }
    else if (sums.length === 1) at.amount = sums[0];
    else if (answers.amount != null && sums.includes(answers.amount)) at.amount = answers.amount;
    else if (sums.length) { const dated = sample.filter((q) => dateIn(q[at.date])), r = dated.find((q) => sums.filter((x) => !blank(q[x])).length > 1) || dated[0], title = (x) => (head ? wordsOf(rows[head.at][x]) : ''); return { ask: { kind: 'amount', row: rowText(r), options: sums.map((x) => ({ value: x, text: [title(x), wordsOf((blank(r[x]) ? dated.find((q) => !blank(q[x])) : r)?.[x])].filter(Boolean).join('  ') })) } }; } else return { error: 'NO_TABLE' };
  }
  const sumCols = [at.amount, at.out, at.in, at.bal, ...(split || [])].filter((x) => x != null);

  // How this file writes its numbers.
  const written = [];
  for (const r of body) for (const x of sumCols) { const a = amountIn(r[x]); if (a?.digits) written.push(a.digits); }
  const marks = marksIn(written), dec = answers.dec || marks.dec;
  if (marks.ask && !answers.dec) return { ask: { kind: 'marks', example: marks.ask } };

  // How it writes its days.
  const parts = body.map((r) => dateIn(r[at.date])), loose = parts.filter((p) => p && !p.day);
  const yearOf = given || (answers.year ? (m) => (answers.year.end && m > answers.year.end ? answers.year.y - 1 : answers.year.y) : null);
  if (loose.some((p) => p.y == null) && !yearOf) { const i = parts.findIndex((p) => p && !p.day && p.y == null); return { ask: { kind: 'year', example: wordsOf(body[i][at.date]), months: loose.filter((p) => p.m).map((p) => p.m) } }; }
  const order = answers.order || orderOf(loose, today, yearOf || (() => 2001));
  if (!order) { const i = parts.findIndex((p) => p?.a && p.a !== p.b && p.a <= 12 && p.b <= 12); return { ask: { kind: 'order', example: wordsOf(body[i][at.date]), row: rowText(body[i]), dmy: make(parts[i], 'dmy', yearOf), mdy: make(parts[i], 'mdy', yearOf) } }; }

  // Row by row.
  const entries = [], bad = [], sum = (r, x) => { if (x == null || blank(r[x])) return null; const a = amountIn(r[x]); if (!a) return { wrong: true }; const cents = centsOf(a, dec); return cents == null ? { wrong: true } : { ...a, cents }; };
  let opening = null, notes = 0;
  const wrong = (i, why) => bad.push({ row: first + (head ? head.at + 1 : 0) + i, text: rowText(body[i]).slice(0, 300), why });
  let last = body.length;
  while (last && !(parts[last - 1] && sumCols.some((x) => amountIn(body[last - 1][x])))) last--;
  body.forEach((r, i) => {
    if (r.every(blank)) return;
    const words = texts.map((x) => wordsOf(r[x])).filter(Boolean), lead = fold(words[0] || r.map(wordsOf).find((w) => w && !dateIn(w)) || ''), p = parts[i], bal = sum(r, at.bal);
    if (NOTE.test(lead) && !SHOP.test(lead)) { const v = bal?.cents != null ? bal : sum(r, at.amount) || r.map((c) => (dateIn(c) ? null : amountIn(c))).filter(Boolean).map((a) => ({ ...a, cents: centsOf(a, dec) })).at(-1); if (v?.cents != null) { const n = v.neg ? -v.cents : v.cents; if (!entries.length && /anterior|inicial|opening|beginning|starting|previous|forward|brought|last/.test(lead)) opening = n; else if (entries.length && /anterior|inicial|opening|beginning|starting|previous|forward|brought/.test(lead)) entries.at(-1).opening = n; } notes++; return; }
    if (!p) {
      const some = r.some((c, x) => (sumCols.includes(x) ? amountIn(c) : false));
      // The names of the columns again, a total, or a line of text around the table.
      if (r.filter((c) => typeof c === 'string' && roleOf(c)).length > 2 || TOTAL.test(lead) || (!some && (i >= last || r.filter((c) => !blank(c)).length < 2 || !entries.length))) { notes++; return; }
      return wrong(i, some ? 'date' : 'row');
    }
    const day = p.day || make(p, order, yearOf);
    if (!day) return wrong(i, 'date');
    if (at.state != null && GONE.test(fold(r[at.state]))) return wrong(i, 'gone');
    const out = sum(r, at.out), into = sum(r, at.in), one = sum(r, at.amount), cut = split?.map((x) => sum(r, x)), any = [out, into, one, ...(cut || [])].filter(Boolean);
    if (any.some((a) => a.wrong) || !any.length) return wrong(i, 'amount');
    const e = { day, text: words[0] || '', more: words.slice(1).filter((w) => w !== words[0]).join(' '), bal: bal?.cents == null ? null : bal.neg ? -bal.cents : bal.cents, row: first + (head ? head.at + 1 : 0) + i, coin: '', side: null, neg: false, at: null };
    if (at.fee != null) e.fee = sum(r, at.fee)?.cents || 0;
    if (at.cat != null && !blank(r[at.cat])) e.cat = wordsOf(r[at.cat]);
    if (at.coin != null && /^[A-Za-z]{3}$/.test(wordsOf(r[at.coin]))) e.coin = wordsOf(r[at.coin]).toUpperCase(); else e.coin = any.find((a) => a.coin)?.coin || '';
    if (!e.coin && bal?.coin) e.coin = bal.coin;
    if (opening != null && !entries.length) e.opening = opening;
    // Two columns: the one that is written, or both when one is only a zero.
    const from = (a, b, sa, sb) => { const x = a?.cents ? a : b?.cents ? b : a || b; e.cents = x.cents; e.neg = x.neg; e.at = x === a ? sa : sb; if (a?.cents && b?.cents) e.both = b.neg === a.neg ? b.cents : -b.cents; };
    if (out || into) from(out, into, 'out', 'in'); else if (cut) from(cut[0], cut[1], 0, 1); else { e.cents = one.cents; e.neg = one.neg; e.side = one.side || (at.type != null ? sideOf(r[at.type]) : null); }
    if (e.both != null) return wrong(i, 'amount');
    entries.push(e);
  });
  if (!entries.length) return { error: 'NO_ROWS', bad };

  // What went out and what came in.
  const along = at.bal != null ? walk(entries) : null, trusty = along && along.fit >= Math.max(2, along.of * 0.8);
  const flip = (col) => { const l = entries.filter((e) => e.at === col); return l.filter((e) => e.neg).length > l.length / 2; };
  const settle = (e, s) => { e.cents *= s; };
  if (at.out != null || at.in != null) {
    // A charge written with a minus in the column of charges is still a charge; one against all the others is money back.
    const o = flip('out'), n = flip('in');
    for (const e of entries) settle(e, e.at === 'out' ? (e.neg === o ? -1 : 1) : e.neg === n ? 1 : -1);
  } else if (split) {
    const sign = [0, 1].map((c) => (trusty ? Math.sign(entries.reduce((n, e, i) => n + (e.at === c ? along.says[i] : 0), 0)) : 0));
    if (!sign[0] && !sign[1] && !answers.sign) { const e = entries.find((x) => x.at === 0) || entries[0]; return { ask: { kind: 'sign', text: e.text, cents: e.cents, coin: e.coin, day: e.day } }; }
    if (!sign[0] && !sign[1]) sign[0] = answers.sign === 'out' ? -1 : 1;
    const s = [sign[0] || -sign[1], sign[1] || -sign[0]];
    for (const e of entries) settle(e, s[e.at]);
  } else if (entries.filter((e) => e.side).length > entries.length * 0.9 && !(entries.some((e) => e.neg) && entries.every((e) => (e.side === 'out') === e.neg || !e.cents))) {
    // Each row says which it is. If the rows also carry signs that disagree, a minus there is money going back.
    const neg = entries.filter((e) => e.neg).length, plain = !neg || neg === entries.length, signed = !plain && entries.filter((e) => e.neg === (e.side === 'out')).length > entries.length * 0.8;
    for (let i = entries.length - 1; i >= 0; i--) { const e = entries[i]; if (!e.side && plain) { bad.push({ row: e.row, text: `${e.day}  ${e.text}`, why: 'sign' }); entries.splice(i, 1); } else settle(e, plain ? (e.side === 'in' ? 1 : -1) : signed ? (e.neg ? -1 : 1) : (e.side === 'in' ? 1 : -1) * (e.neg ? -1 : 1)); }
  } else {
    const neg = entries.filter((e) => e.neg && e.cents).length, all = entries.filter((e) => e.cents).length, spent = entries.filter((e) => e.cents && isSpend(`${e.text} ${e.more}`)), down = spent.filter((e) => e.neg).length;
    const asWritten = () => entries.forEach((e) => settle(e, e.neg ? -1 : 1)), other = () => entries.forEach((e) => settle(e, e.neg ? 1 : -1));
    // Buying things is money going out: where shops, fuel and light bills carry the minus sign is how this file writes it.
    const known = spent.length >= 2 ? (down >= spent.length * 0.8 ? 'minus' : down <= spent.length * 0.2 ? 'plus' : '') : '';
    const income = entries.some((e) => !e.neg && e.cents && isIncome(`${e.text} ${e.more}`));
    if (!neg && trusty) {
      // No signs at all, but the balance goes up and down with each row. On a card the balance is what is owed: there it is upside down.
      const says = [...along.says], spentAt = entries.map((e, i) => (isSpend(`${e.text} ${e.more}`) ? says[i] : 0)).filter(Boolean), owed = spentAt.length >= 2 && spentAt.filter((s) => s > 0).length > spentAt.length * 0.8 ? -1 : 1;
      const mixed = says.some((s) => s > 0) && says.some((s) => s < 0);
      if (!mixed && owed === 1 && !spentAt.length && !answers.sign) { const e = entries[0]; return { ask: { kind: 'sign', text: e.text, cents: e.cents, coin: e.coin, day: e.day } }; }
      const by = !mixed && answers.sign && !spentAt.length ? (answers.sign === 'out' ? -1 : 1) : 0;
      // The first row has nothing before it to compare: its own words may say it («nómina», a shop). If not, it isn't counted.
      const worded = (e) => { const w = `${e.text} ${e.more}`; return isIncome(w) ? 1 : isSpend(w) ? -1 : 0; };
      for (let i = entries.length - 1; i >= 0; i--) { const e = entries[i], s = by || says[i] * owed || worded(e); if (!s && e.cents) { bad.push({ row: e.row, text: `${e.day}  ${e.text}  ${(e.cents / 100).toFixed(2)}`, why: 'sign' }); entries.splice(i, 1); } else settle(e, s || 1); }
    } else if (neg === all) asWritten();
    else if (known === 'minus' && neg) asWritten();
    else if (known === 'plus' && (neg || !income)) other();
    else if (!known && neg && neg >= all / 2 && !(spent.length && !down)) asWritten();
    else if (answers.sign) {
      if (answers.sign === 'out') { if (neg) other(); else for (let i = entries.length - 1; i >= 0; i--) { const e = entries[i]; if (isIncome(`${e.text} ${e.more}`)) { bad.push({ row: e.row, text: `${e.day}  ${e.text}  ${(e.cents / 100).toFixed(2)}`, why: 'sign' }); entries.splice(i, 1); } else settle(e, -1); } } else asWritten();
    } else { const e = entries.find((x) => !x.neg && x.cents && !isIncome(`${x.text} ${x.more}`)) || entries.find((x) => x.cents) || entries[0]; return { ask: { kind: 'sign', text: e.text, cents: e.cents, coin: e.coin, day: e.day } }; }
  }
  // Does the running balance of the file agree with what was understood? A card's balance goes the other way.
  let check = null;
  if (at.bal != null) {
    const w = walk(entries), n = entries.length; let same = 0, turned = 0, of = 0;
    for (let i = 0; i < n; i++) { const e = entries[i], before = w.dir > 0 ? (i ? entries[i - 1].bal : e.opening) : i + 1 < n ? entries[i + 1].bal : e.opening; if (e.bal == null || before == null) continue; of++; if (e.fee && e.bal - before === e.cents - e.fee) e.cents -= e.fee; /* a fee written apart that the balance did take */ if (e.bal - before === e.cents) same++; if (before - e.bal === e.cents) turned++; }
    if (of) check = { ok: Math.max(same, turned), of };
  }
  bad.sort((a, b) => a.row - b.row);
  return { entries: entries.map(({ day, cents, text, more, bal, coin, row, cat }) => ({ day, cents: cents || 0, text, more, bal, coin, row, ...(cat ? { cat } : {}) })), bad, check, notes };
}
/** Which columns are the amounts and which the balance, because row after row they add up. */
function pairOf(rows, sums, bal) {
  const all = rows.filter((r) => r.some(dateIn)).slice(0, 300), dec = marksIn(all.flatMap((r) => sums.map((x) => amountIn(r[x])?.digits).filter(Boolean))).dec;
  const num = all.map((r) => new Map(sums.map((x) => { const a = amountIn(r[x]), c = a ? centsOf(a, dec) : null; return [x, c == null ? null : a.neg ? -c : c]; })));
  let best = null;
  for (const b of bal == null ? sums : [bal]) {
    const rest = sums.filter((x) => x !== b), groups = [...rest.map((x) => [x]), ...rest.flatMap((x, i) => rest.slice(i + 1).map((y) => [x, y]))];
    for (const cols of groups) for (const dir of [1, -1]) {
      let fit = 0, of = 0;
      for (let i = 1; i < num.length; i++) { const [now, was] = dir > 0 ? [num[i], num[i - 1]] : [num[i - 1], num[i]], vals = cols.map((x) => now.get(x)).filter((v) => v); if (now.get(b) == null || was.get(b) == null || vals.length !== 1) continue; of++; if (Math.abs(now.get(b) - was.get(b)) === Math.abs(vals[0])) fit++; }
      if (fit >= 2 && fit >= (num.length - 1) * 0.8 && (!best || fit > best.fit)) best = { bal: b, cols, fit };
    }
  }
  return best;
}
