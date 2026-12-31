// The same movements as a table: .csv for any program or .xlsx for a spreadsheet.
import { nameOf } from './sort.js';
/** A text that a spreadsheet would take for a formula goes as text: the file of the bank could carry one. */
export const safe = (s) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const order = (list) => [...list].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
/** heads: { day, text, shop, group, amount, coin, file }, names: group id to its name. */
export function csv(list, { heads, names, files, comma = false }) {
  const sep = comma ? ';' : ',', cell = (s) => (new RegExp(`["\\r\\n${sep}]`).test(s) ? `"${s.replace(/"/g, '""')}"` : s), sum = (c) => { const s = `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`; return comma ? s.replace('.', ',') : s; };
  const rows = [['day', 'text', 'group', 'amount', 'coin', 'file'].map((k) => heads[k]), ...order(list).map((e) => [e.day, safe(e.text), names(e.group), sum(e.cents), e.coin === '$' ? '' : e.coin || '', safe(files.get(e.file) || '')])];
  return `\ufeff${rows.map((r) => r.map((c) => cell(String(c))).join(sep)).join('\r\n')}\r\n`;
}
export async function excel(list, { heads, names, files, groups, sheets }) {
  const { writeXlsx } = await import('../../convertir/core/sheet/xlsx.js');
  const s = (v) => ({ v: String(v), t: 's' }), b = (v) => ({ v: String(v), t: 's', b: true }), n = (c) => ({ v: c / 100, t: 'n', f: '#,##0.00' });
  return writeXlsx({ sheets: [
    { name: sheets[0], widths: [28, 16, 12], rows: [[b(heads.group), b(heads.amount), b(heads.count)], ...groups.map((g) => [s(names(g.id)), n(g.cents), { v: g.n, t: 'n' }])] },
    { name: sheets[1], widths: [12, 44, 26, 22, 14, 10, 26], rows: [['day', 'text', 'shop', 'group', 'amount', 'coin', 'file'].map((k) => b(heads[k])), ...order(list).map((e) => [{ v: e.day, t: 'd', f: 'yyyy-mm-dd' }, s(e.text), s(nameOf(e.key)), s(names(e.group)), n(e.cents), s(e.coin === '$' ? '' : e.coin || ''), s(files.get(e.file) || '')])] },
  ] });
}
