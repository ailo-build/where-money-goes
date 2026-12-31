// .ofx and .qfx: the file made for programs. Its days, signs and identifiers are written one way only, so there is nothing to ask.
import { amountIn, centsOf, dayOf, marksIn } from './cells.js';
import { plain } from './read.js';
export function ofx(text) {
  const field = (s, k) => { const m = new RegExp(`<${k}>([^<\\r\\n]*)`, 'i').exec(s); return m ? plain(m[1]).trim() : ''; };
  const coin = field(text, 'CURDEF').toUpperCase().slice(0, 3), blocks = text.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]);
  const sums = blocks.map((b) => amountIn(field(b, 'TRNAMT'))), dec = marksIn(sums.map((a) => a?.digits).filter(Boolean)).dec, entries = [], bad = [];
  blocks.forEach((b, i) => {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(field(b, 'DTPOSTED')), day = m && dayOf(Number(m[1]), Number(m[2]), Number(m[3])), a = sums[i], cents = a ? centsOf(a, dec) : null, name = field(b, 'NAME') || field(b, 'PAYEE'), memo = field(b, 'MEMO');
    if (!day || cents == null) { bad.push({ row: i + 1, text: [field(b, 'DTPOSTED'), name || memo, field(b, 'TRNAMT')].filter(Boolean).join('  ').slice(0, 300), why: day ? 'amount' : 'date' }); return; }
    entries.push({ day, cents: a.neg ? -cents : cents, text: name || memo, more: name && memo !== name ? memo : '', bal: null, coin, row: i + 1, uid: field(b, 'FITID') || undefined });
  });
  return entries.length || bad.length ? { entries, bad, check: null, notes: 0 } : { error: 'NO_ROWS' };
}
