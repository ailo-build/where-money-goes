// What one cell of a bank's file says: a day, an amount, or neither. Nothing is guessed here: a day written 03/04/2026 comes back
// with its two halves and layout.js decides, from the whole column, which one is the month.
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const two = (n) => String(n).padStart(2, '0');
/** '2026-02-30' does not exist: null. */
export function dayOf(y, m, d) {
  if (!(y >= 1970 && y <= 2100 && m >= 1 && m <= 12 && d >= 1) || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${y}-${two(m)}-${two(d)}`;
}
const MONTH = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
const NAME = '(ene(?:ro)?|jan(?:uary)?|feb(?:rero|ruary)?|mar(?:zo|ch)?|abr(?:il)?|apr(?:il)?|may(?:o)?|june?|jun(?:io)?|july?|jul(?:io)?|ago(?:sto)?|aug(?:ust)?|sept?(?:iembre|ember)?|set(?:iembre)?|oct(?:ubre|ober)?|nov(?:iembre|ember)?|dic(?:iembre)?|dec(?:ember)?)';
const year = (y) => (y == null ? null : y.length === 2 ? 2000 + Number(y) : Number(y));
const DAY_NAME = /^(?:lun(?:es)?|mar(?:tes)?|mie(?:rcoles)?|jue(?:ves)?|vie(?:rnes)?|sab(?:ado)?|dom(?:ingo)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)[.,]* +(?=[a-z\d])/;
const SHORT = new RegExp(`^(\\d{1,2})(?: de |[-/. ]*)${NAME}\\.?(?:(?:,? (?:del? )?|[-/., ]+)(\\d{4}|\\d{2}))?$`);
const US = new RegExp(`^${NAME}\\.? ?(\\d{1,2})(?:st|nd|rd|th)?(?:,? +(\\d{4}|\\d{2}))?$`);
/** { day } when it can only be one, { a, b, y } for 03/04/2026, { d, m, y: null } without a year; null: it isn't a day. */
export function dateIn(cell) {
  if (cell && typeof cell === 'object') return cell.d ? { day: cell.d.slice(0, 10) } : null;
  if (typeof cell !== 'string') return null;
  if (cell.length < 4 || cell.length > 40 || !/\d/.test(cell)) return null;
  const s = fold(cell).replace(/[ t]+\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?\s*(?:[ap]\.? ?m\.?)?\s*(?:z|[+-]\d{2}:?\d{2}|utc|gmt)?$/, '').trim();
  // «Mar 3, 2026» is March, not a Tuesday: the name of the day is only taken off when the cell doesn't read as it is.
  return written(s) || (DAY_NAME.test(s) ? written(s.replace(DAY_NAME, '')) : null);
}
function written(s) {
  let m = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/.exec(s) || /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(s);
  if (m) { const day = dayOf(Number(m[1]), Number(m[2]), Number(m[3])); return day ? { day } : null; }
  m = /^(\d{1,2})([-/. ])(\d{1,2})\2(\d{4}|\d{2})$/.exec(s);
  if (m) return Number(m[1]) && Number(m[3]) ? { a: Number(m[1]), b: Number(m[3]), y: year(m[4]) } : null;
  m = /^(\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) return Number(m[1]) && Number(m[2]) && Number(m[1]) <= 31 && Number(m[2]) <= 31 ? { a: Number(m[1]), b: Number(m[2]), y: null } : null;
  m = SHORT.exec(s);
  if (m) return named(m[1], m[2], m[3]);
  m = US.exec(s);
  return m ? named(m[2], m[1], m[3]) : null;
}
const named = (d, name, y) => { const m = MONTH[name.slice(0, 3)]; if (y == null) return Number(d) >= 1 && Number(d) <= 31 ? { d: Number(d), m, y: null } : null; const day = dayOf(year(y), m, Number(d)); return day ? { day } : null; };

export const CODES = 'USD EUR MXN CUP COP ARS CLP PEN VES BOB PYG UYU BRL CRC GTQ HNL NIO DOP CAD GBP CHF PAB'.split(' ');
const CODE = CODES.join('|');
const SIGNS = [['US$', 'USD'], ['U$S', 'USD'], ['MX$', 'MXN'], ['R$', 'BRL'], ['S/.', 'PEN'], ['S/', 'PEN'], ['RD$', 'DOP'], ['Bs.', 'BOB'], ['€', 'EUR'], ['£', 'GBP'], ['₡', 'CRC'], ['₲', 'PYG'], ['$', '$']];
// Letters that are money only in front of a number.
const LETTERS = [[/^Q\.? ?(?=[-\d.])/, 'GTQ'], [/^L\.? ?(?=[-\d.])/, 'HNL'], [/^C\$/, 'NIO'], [/^B\/\.?/, 'PAB'], [/^Bs(?=[ \d-])/, 'BOB'], [/^Gs\.?/, 'PYG'], [/^\$U(?!S)/, 'UYU'], [/ ?M\.?N\.?$/, 'MXN']];
/** What is written as an amount: { digits, neg, side, coin } or null. side: 'in' | 'out' when it carries CR/DR. A number of a sheet: { n }. */
export function amountIn(cell) {
  if (typeof cell === 'number') return Number.isFinite(cell) ? { n: cell, neg: cell < 0, coin: '' } : null;
  if (typeof cell !== 'string') return null;
  let s = cell.normalize('NFKC').replace(/[\u2212\u2013\u2010\u2011]/g, '-').trim(), neg = false, coin = '', side = null;
  if (!s || s.length > 40 || !/\d/.test(s)) return null;
  let m = /\s*(CR|DR|DB)\.?$/i.exec(s);
  if (m) { side = /^c/i.test(m[1]) ? 'in' : 'out'; s = s.slice(0, m.index).trim(); }
  for (let turn = 0; turn < 4; turn++) {
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
    if (s[0] === '-') { neg = true; s = s.slice(1).trim(); } else if (s[0] === '+') s = s.slice(1).trim();
    if (s.endsWith('-')) { neg = true; s = s.slice(0, -1).trim(); }
    if ((m = new RegExp(`^(${CODE})\\b\\s*|\\s*\\b(${CODE})$`).exec(s) || new RegExp(`(\\d)(${CODE})$`).exec(s))) { const code = m[0].match(/[A-Z]{3}/)[0]; coin = code; s = s.replace(code, '').trim(); }
    for (const [re, c] of LETTERS) if (re.test(s)) { coin ||= c; s = s.replace(re, '').trim(); }
    for (const [sign, c] of SIGNS) if (s.startsWith(sign) || s.endsWith(sign)) { coin ||= c; s = (s.startsWith(sign) ? s.slice(sign.length) : s.slice(0, -sign.length)).trim(); break; }
  }
  if (!/^(?:\d[\d.,'’ ]*|[.,]\d+)$/.test(s) || / (?!\d{3}(?!\d))/.test(s) || /[.,'’]$/.test(s)) return null;
  return { digits: s.replace(/[ '’]/g, ''), neg, side, coin };
}
/** From every amount of the file, which mark starts the cents: { dec } or { ask: '1.250' } when nothing in the file says it. */
export function marksIn(list) {
  const votes = { '.': 0, ',': 0 }, unsure = { '.': '', ',': '' };
  let bare = false;
  for (const s of list) {
    const dots = s.split('.').length - 1, commas = s.split(',').length - 1;
    if (!dots && !commas) { if (s.length > 3) bare = true; continue; }
    if (dots && commas) { votes[s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',']++; continue; }
    const mark = dots ? '.' : ',', other = dots ? ',' : '.';
    if (dots + commas > 1) { votes[other]++; continue; }
    const [before, after] = s.split(mark);
    if (after.length !== 3 || !before || /^0/.test(before)) votes[mark]++; else unsure[mark] ||= s;
  }
  if (votes['.'] && votes[',']) return { ask: list.find((s) => /^\d{1,3}[.,]\d{3}$/.test(s)) || list.find((s) => /[.,]/.test(s)), dec: votes['.'] >= votes[','] ? '.' : ',' };
  if (votes['.'] || votes[',']) { const dec = votes['.'] ? '.' : ','; return unsure[dec] ? { dec, ask: unsure[dec] } : { dec }; }
  if (unsure['.'] && unsure[',']) return { dec: '.', ask: unsure['.'] };
  const mark = unsure['.'] ? '.' : unsure[','] ? ',' : '';
  if (!mark) return { dec: '.' };
  return { dec: mark === '.' ? ',' : '.', ...(bare ? { ask: unsure[mark] } : {}) };
}
/** Whole cents, without a sign; null when it doesn't fit how this file writes numbers. */
export function centsOf(amount, dec) {
  if (amount.n != null) { const c = Math.round(Number((Math.abs(amount.n) * 100).toPrecision(15))); return c <= 1e14 ? c : null; }
  const cut = amount.digits.split(dec), group = dec === '.' ? ',' : '.';
  if (cut.length > 2) return null;
  const parts = cut[0].split(group);
  if (cut[1]?.includes(group) || (parts.length > 1 && (parts[0].length > 3 || !parts[0] || parts.slice(1).some((p, i, a) => p.length !== 3 && !(p.length === 2 && i < a.length - 1))))) return null;
  const whole = parts.join(''), rest = cut[1] || '';
  if (whole.length > 13) return null;
  return Number(whole || 0) * 100 + Number(rest.slice(0, 2).padEnd(2, '0') || 0) + (rest[2] >= '5' ? 1 : 0);
}
