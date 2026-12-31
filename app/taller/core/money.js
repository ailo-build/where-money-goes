// The sums of the page. Everything is counted in whole numbers (cents, thousandths of a unit), never in fractions, so the
// total is right to the last cent. Each line is rounded on its own: what a person adds up by hand gives the same total.
//   price: whole number in the smallest coin (1250 = 12.50). qty: thousandths (1500 = 1.5). percent: thousandths (16000 = 16%).
export const QTY = 3, PERCENT = 3, MOST = 1e15;
// Ours, not the browser's: that list changes between versions, and a saved 1250 can't become 12.50 after an update.
const NO_CENTS = new Set(['JPY', 'KRW', 'CLP', 'PYG', 'VND']);
/** How many decimals that currency uses: 2 in dollars, 0 in Chilean pesos. */
export const decimals = (currency) => (NO_CENTS.has(currency) ? 0 : 2);
/** n / d to the nearest whole; a half goes up. Both positive. */
const divide = (n, d) => (n * 2n + d) / (d * 2n);
export const lineTotal = (qty, price) => divide(BigInt(qty) * BigInt(price), 1000n);

/** items: [{ qty, price }] · discount: { kind: 'percent' | 'amount', value } or null · tax: thousandths of a percent or null.
    The discount comes off first and the tax goes on what is left. */
export function sums({ items, discount, tax }) {
  const lines = items.map((i) => (i.price == null ? 0n : lineTotal(i.qty ?? 0, i.price)));
  const subtotal = lines.reduce((a, b) => a + b, 0n);
  let off = 0n;
  if (discount?.value) off = discount.kind === 'percent' ? divide(subtotal * BigInt(discount.value), 100_000n) : BigInt(discount.value);
  const over = off > subtotal;
  if (over) off = subtotal;
  const add = tax ? divide((subtotal - off) * BigInt(tax), 100_000n) : 0n;
  const total = subtotal - off + add;
  return { lines: lines.map(Number), subtotal: Number(subtotal), discount: Number(off), tax: Number(add), total: Number(total), over, big: total > BigInt(MOST) || subtotal > BigInt(MOST) };
}

const marks = new Map();
/** The decimal and the thousands mark of a place: «.» and «,» in Mexico, «,» and «.» in Spain. */
export function marksOf(locale) {
  if (!marks.has(locale)) { const p = new Intl.NumberFormat(locale, { useGrouping: 'always' }).formatToParts(1234567.8); marks.set(locale, { decimal: p.find((x) => x.type === 'decimal')?.value || '.', group: p.find((x) => x.type === 'group')?.value || ',' }); }
  return marks.get(locale);
}
/** What someone typed («$1,250.50», «1.250,5», «1250») as a whole number with that many decimals. null: nothing there. NaN: it can't be read.
    grouped: with one mark and exactly three digits after it, it's thousands («1.500» is a price of 1500). */
export function parse(text, places, locale, grouped = false) {
  const all = String(text ?? '').trim();
  if (!all) return null;
  // A sign or a word before («$ 80», «S/ 80») and after («80 pesos») is fine. Between digits it isn't: «3 m2» is not 32.
  const [, before = '', dot = '', digits] = /^(\D*?)([.,]?)(\d[\s\S]*)$/.exec(all) || [];
  if (!digits || /[-−]/.test(before)) return NaN;
  const s = ((/\p{L}$/u.test(before) ? '' : dot) + digits).replace(/\D+$/, '').replace('٫', ',');
  if (/[^\d.,'’\s]/.test(s) || /\s(?!\d{3}(?!\d))/.test(s)) return NaN;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')), clean = (x) => x.replace(/\D/g, '');
  let whole = clean(s), rest = '';
  if (last >= 0) {
    const mark = s[last], after = s.slice(last + 1), times = s.split(mark).length - 1, other = mark === '.' ? ',' : '.';
    const before = clean(s.slice(0, last));
    const thousands = times > 1 || (after.length === 3 && !s.includes(other) && /[1-9]/.test(before) && before.length <= 3 && (grouped || mark === marksOf(locale).group));
    if (!thousands) { whole = before; rest = after; }
  }
  if (rest.length > places) { const cut = BigInt((whole || '0') + rest.slice(0, places)) + (rest[places] >= '5' ? 1n : 0n); return cut > BigInt(MOST) ? NaN : Number(cut); }
  const n = BigInt((whole || '0') + rest.padEnd(places, '0'));
  return n > BigInt(MOST) ? NaN : Number(n);
}
const tidy = (s) => s.replace(/[\u202f\u2009]/g, '\u00a0');
/** 1250 as «12.50», the way that place writes it. */
export const plain = (n, places, locale, fixed = false) => tidy(new Intl.NumberFormat(locale, { useGrouping: 'always', minimumFractionDigits: fixed ? places : 0, maximumFractionDigits: places }).format(n / 10 ** places));
// Signs that our letters for the PDF don't have: those go with their code, on the screen too.
const CODE = new Set(['CRC', 'PYG', 'TRY', 'VND', 'NGN']);
// Where nobody writes cents unless there are some.
const WHOLE = new Set(['COP', 'CRC', 'IDR', 'HUF', 'CUP']);
const writers = new Map();
/** An amount with its sign. exact: this quote has cents somewhere, so all of its amounts show them. 'short': cents only when there are some. */
export function money(n, currency, locale, exact = true) {
  const places = decimals(currency), show = exact === 'short' ? (n % 10 ** places ? places : 0) : WHOLE.has(currency) && !exact ? 0 : places, k = `${locale} ${currency} ${show}`;
  if (!writers.has(k)) writers.set(k, new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: CODE.has(currency) ? 'code' : 'narrowSymbol', useGrouping: 'always', minimumFractionDigits: show, maximumFractionDigits: places }));
  return tidy(writers.get(k).format(n / 10 ** places));
}
export const hasCents = (currency, ...amounts) => { const unit = 10 ** decimals(currency); return amounts.flat().some((n) => n % unit !== 0); };
/** The same price in a currency with other decimals: 12.50 stays 12.50, or becomes 13 where there are no cents. */
export const rescale = (n, from, to) => (n == null ? n : Math.round((n * 10 ** decimals(to)) / 10 ** decimals(from)));
