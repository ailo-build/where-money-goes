// Archivos inventados: los mismos movimientos escritos como los escriben bancos de varios países. Ningún nombre de banco,
// ninguna persona y ningún dato de verdad. Para tenerlos en el disco: node tests/files.mjs carpeta
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { writeXlsx } from '../app/convertir/core/sheet/xlsx.js';

const t8 = (s) => new TextEncoder().encode(s), pad = (n) => String(n).padStart(2, '0');
const CP = { '€': 0x80, '“': 0x93, '”': 0x94, '–': 0x96 };
const w1252 = (s) => Uint8Array.from([...s], (c) => CP[c] ?? c.charCodeAt(0));
const utf16 = (s) => { const b = new Uint8Array(s.length * 2 + 2); b[0] = 0xff; b[1] = 0xfe; for (let i = 0; i < s.length; i++) { b[i * 2 + 2] = s.charCodeAt(i) & 255; b[i * 2 + 3] = s.charCodeAt(i) >> 8; } return b; };
/** 123456 → «1,234.56» o «1.234,56», con los signos que se pidan. */
export function num(c, { g = ',', d = '.', cents = true } = {}) { const a = Math.abs(c), w = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, g); return cents ? `${w}${d}${pad(a % 100)}` : w; }
const EU = { g: '.', d: ',' };

const ES = [
  ['NOMINA EMPRESA EJEMPLO SA', 1, 1845075], ['ALQUILER PISO', 2, -720000], ['SUPERMERCADO LA PALMA 0032', 3, -84315], ['CAFETERIA SOL', 4, -4550], ['GASOLINERA NORTE', 6, -60000], ['NETFLIX.COM', 8, -21900],
  ['FARMACIA CENTRAL', 9, -31240], ['LUZ RECIBO 4821', 11, -48799], ['SUPERMERCADO LA PALMA 0032', 13, -102305], ['RETIRO CAJERO 0091', 15, -100000], ['RESTAURANTE EL PATIO', 17, -56080], ['INTERNET FIBRA', 19, -59900], ['LIBRERÍA AÑO NUEVO', 23, -27550], ['COMISION MANEJO DE CUENTA', 27, -1160], ['REEMBOLSO COMPRA', 28, 27550],
];
const EN = [
  ['PAYROLL EXAMPLE INC', 1, 285033], ['RENT EXAMPLE APARTMENTS', 2, -145000], ['GROCERY OUTLET #0032', 3, -8431], ['COFFEE CORNER', 4, -455], ['SHELL OIL 57442', 6, -4817], ['NETFLIX.COM', 8, -1799],
  ['CVS PHARMACY 1032', 9, -2310], ['CITY ELECTRIC BILL', 11, -9044], ['GROCERY OUTLET #0032', 13, -10277], ['ATM WITHDRAWAL 0091', 15, -10000], ['TACO TRUCK, DOWNTOWN', 17, -1875], ['INTERNET SERVICE', 19, -6500], ['BOOKS "OLD TOWN"', 23, -2755], ['MONTHLY SERVICE CHARGE FEE', 27, -1200], ['REFUND ONLINE ORDER', 28, 2755],
];
/** Tres meses seguidos, con el saldo que va quedando. En el último la película sube de precio. */
export function moves(base = ES, { from = [2026, 1], n = 3, opening = 500000, scale = 1 } = {}) {
  const out = []; let bal = opening;
  for (let k = 0; k < n; k++) for (const [text, d, c] of base) { const cents = Math.round((c - (/NETFLIX/.test(text) && k === n - 1 ? 2000 : 0)) * scale) + (/SUPER|GROCERY/.test(text) ? -k * 137 * (scale > 1 ? 100 : 1) : 0); bal += cents; const m = from[1] - 1 + k, y = from[0] + Math.floor(m / 12); out.push({ y, m: (m % 12) + 1, d, text, cents, bal }); }
  return out;
}
export const known = (list) => ({ out: -list.filter((e) => e.cents < 0).reduce((a, e) => a + e.cents, 0), in: list.filter((e) => e.cents > 0).reduce((a, e) => a + e.cents, 0), n: list.length });
const dmy = (e, s = '/') => `${pad(e.d)}${s}${pad(e.m)}${s}${e.y}`, mdy = (e) => `${pad(e.m)}/${pad(e.d)}/${e.y}`, iso = (e) => `${e.y}-${pad(e.m)}-${pad(e.d)}`;
const q = (s) => `"${String(s).replace(/"/g, '""')}"`, sig = (e, o) => (e.cents < 0 ? '-' : '') + num(e.cents, o);
const csv = (rows, sep = ',', nl = '\r\n') => rows.map((r) => r.join(sep)).join(nl) + nl;
const MES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

/** Una hoja de PDF como la da pdf.js: letras con su lugar. cells: [[x, texto, 'r' si acaba en x]] */
export function page(rows, { top = 760, step = 14, size = 9 } = {}) { return rows.flatMap((cells, i) => (cells || []).map(([x, str, end]) => { const w = str.length * size * 0.5; return { str, x: end ? x - w : x, y: top - i * step, w, size }; })); }

export function layouts() {
  const es = moves(), en = moves(EN, { opening: 210000 }), clp = moves(ES, { opening: 90000000, scale: 100 }), back = (l) => [...l].reverse(), all = [];
  const put = (name, bytes, list, more = {}) => all.push({ name, bytes, ...known(list), last: list.at(-1), ...more });
  put('mx-cargos-y-abonos.csv', t8(csv([['Cuenta terminada en 0000'], ['Periodo: 01/01/2026 al 31/03/2026'], [], ['Fecha', 'Descripción', 'Referencia', 'Cargos', 'Abonos', 'Saldo'], ...es.map((e, i) => [dmy(e), e.text, String(700100 + i), e.cents < 0 ? q(num(e.cents)) : '', e.cents > 0 ? q(num(e.cents)) : '', q(num(e.bal))])])), es);
  put('mx-importe-con-signo.csv', t8(csv([['Fecha', 'Concepto', 'Importe'], ...back(es).map((e) => [dmy(e), e.text, q(`${e.cents < 0 ? '-' : ''}$${num(e.cents)}`)])])), es);
  put('es-punto-y-coma-windows.csv', w1252(csv([['Movimientos de la cuenta'], [], ['F. Operación', 'F. Valor', 'Concepto', 'Importe', 'Saldo', 'Divisa'], ...back(es).map((e) => [dmy(e), dmy(e), e.text, sig(e, EU), num(e.bal, EU), 'EUR'])], ';')), es, { coin: 'EUR' });
  const cell = (v, t) => (v == null ? null : { v, t, ...(t === 'd' ? { f: 'dd/mm/yyyy' } : t === 'n' ? { f: '#,##0.00' } : {}) });
  put('es-libro.xlsx', writeXlsx({ sheets: [{ name: 'Movimientos', rows: [[cell('Consulta de movimientos', 's')], [], [cell('Titular', 's'), cell('Ejemplo', 's')], [], ['Fecha valor', 'Fecha', 'Concepto', 'Movimiento', 'Importe', 'Divisa', 'Disponible'].map((x) => cell(x, 's')), ...back(es).map((e) => [cell(iso(e), 'd'), cell(iso(e), 'd'), cell(e.text, 's'), cell('Pago con tarjeta', 's'), cell(e.cents / 100, 'n'), cell('EUR', 's'), cell(e.bal / 100, 'n')])] }] }), es, { coin: 'EUR' });
  put('us-checking-type.csv', t8(csv([['Details', 'Posting Date', 'Description', 'Amount', 'Type', 'Balance', 'Check or Slip #'], ...back(en).map((e) => [e.cents < 0 ? 'DEBIT' : 'CREDIT', mdy(e), q(e.text), (e.cents / 100).toFixed(2), 'ACH_DEBIT', (e.bal / 100).toFixed(2), ''])], ',', '\n')), en);
  put('us-no-names.csv', t8(csv(back(en).map((e) => [q(mdy(e)), q((e.cents / 100).toFixed(2)), q('*'), q(''), q(e.text)]), ',', '\n')), en);
  const card = [...en.filter((e) => e.cents < 0), { y: 2026, m: 3, d: 29, text: 'PAYMENT THANK YOU - WEB', cents: 40000 }];
  put('us-card-purchases-positive.csv', t8(csv([['Transaction Date', 'Post Date', 'Description', 'Category', 'Amount'], ...back(card).map((e) => [mdy(e), mdy({ ...e, d: e.d + 1 }), q(e.text), 'Merchandise', (-e.cents / 100).toFixed(2)])], ',', '\n')), card);
  put('us-debit-credit-iso.csv', t8(csv([['Date', 'Transaction', 'Name', 'Debit', 'Credit'], ...en.map((e) => [iso(e), e.cents < 0 ? 'DEBIT' : 'CREDIT', q(e.text), e.cents < 0 ? (-e.cents / 100).toFixed(2) : '', e.cents > 0 ? (e.cents / 100).toFixed(2) : ''])], ',', '\n')), en);
  put('co-valor-y-tipo.txt', t8(csv([['Fecha', 'Descripción', 'Tipo', 'Valor'], ...clp.map((e) => [dmy(e), e.text, e.cents < 0 ? 'Débito' : 'Crédito', `$ ${num(e.cents, EU)}`])], '\t')), clp);
  put('cl-sin-centavos.csv', w1252(csv([['Fecha', 'Descripción', 'Cargos (CLP)', 'Abonos (CLP)', 'Saldo (CLP)'], ...clp.map((e) => [dmy(e, '-'), e.text, e.cents < 0 ? `$${num(e.cents, { g: '.', cents: false })}` : '$0', e.cents > 0 ? `$${num(e.cents, { g: '.', cents: false })}` : '$0', `$${num(e.bal, { g: '.', cents: false })}`])], ';')), clp);
  put('ar-menos-al-final.csv', w1252(csv([['Fecha', 'Movimiento', 'Débito', 'Crédito', 'Saldo'], ...es.map((e) => [dmy(e), e.text, e.cents < 0 ? `$ ${num(e.cents, EU)}-` : '', e.cents > 0 ? `$ ${num(e.cents, EU)}` : '', `$ ${num(e.bal, EU)}`]), ['', 'Total', '', '', '']], ';')), es);
  put('pe-parentesis.csv', t8(csv([['Fecha', 'Descripción', 'Monto'], ...es.map((e) => [dmy(e), e.text, q(e.cents < 0 ? `(S/ ${num(e.cents)})` : `S/ ${num(e.cents)}`)])])), es, { coin: 'PEN' });
  put('us-programs.ofx', t8(`OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>USD<BANKTRANLIST><DTSTART>20260101<DTEND>20260331\r\n${en.map((e, i) => `<STMTTRN><TRNTYPE>${e.cents < 0 ? 'DEBIT' : 'CREDIT'}<DTPOSTED>${iso(e).replace(/-/g, '')}120000[-5:EST]<TRNAMT>${(e.cents / 100).toFixed(2)}<FITID>A${1000 + i}<NAME>${e.text.replace(/&/g, '&amp;')}</STMTTRN>`).join('\r\n')}\r\n</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`), en, { coin: 'USD' });
  put('es-programas.qfx', t8(`<?xml version="1.0"?><?OFX OFXHEADER="200"?><OFX><CURDEF>EUR</CURDEF><BANKTRANLIST>${es.map((e, i) => `<STMTTRN><TRNTYPE>OTHER</TRNTYPE><DTPOSTED>${iso(e).replace(/-/g, '')}</DTPOSTED><TRNAMT>${(e.cents / 100).toFixed(2).replace('.', ',')}</TRNAMT><FITID>${i}</FITID><MEMO>${e.text}</MEMO></STMTTRN>`).join('')}</BANKTRANLIST></OFX>`), es, { coin: 'EUR' });
  put('mx-pagina-con-nombre-de-libro.xls', t8(`<html><body><table><tr><td colspan="4">Estado de cuenta</td></tr></table><table border=1><tr><th>Fecha</th><th>Descripci&oacute;n</th><th>Retiros</th><th>Dep&oacute;sitos</th><th>Saldo</th></tr>${es.map((e) => `<tr><td>${dmy(e)}</td><td>${e.text}</td><td>${e.cents < 0 ? num(e.cents) : '&nbsp;'}</td><td>${e.cents > 0 ? num(e.cents) : '&nbsp;'}</td><td>${num(e.bal)}</td></tr>`).join('')}</table></body></html>`), es);
  put('mx-utf16-tabuladores.txt', utf16(csv([['Día', 'Concepto', 'Cargo', 'Abono', 'Saldo'], ...es.map((e) => [dmy(e), e.text, e.cents < 0 ? num(e.cents) : '', e.cents > 0 ? num(e.cents) : '', num(e.bal)])], '\t')), es);
  put('do-sin-signos-con-saldo.csv', t8(csv([['Fecha', 'Descripción', 'Monto', 'Balance'], ['01/01/2026', 'SALDO ANTERIOR', '', q(num(500000))], ...es.map((e) => [dmy(e), e.text, q(num(e.cents)), q(num(e.bal))])])), es);
  put('ve-meses-con-nombre.txt', t8(csv([['Fecha', 'Detalle', 'Monto', 'D/C'], ...es.map((e) => [`${pad(e.d)} ${MES[e.m - 1]} ${e.y}`, e.text, num(e.cents, EU), e.cents < 0 ? 'D' : 'C'])], '|')), es);
  put('uy-sin-nombres-con-saldo.csv', t8(csv(es.map((e) => [dmy(e), e.text, num(e.cents, EU), num(e.bal, EU)]), ';')), es, { ask: 'sign-first' });
  // Los PDF, como letras con su lugar.
  const head = (y, m) => [[[40, 'ESTADO DE CUENTA']], [[40, `Periodo del 01 de ${m} de ${y} al 31 de marzo de ${y}`]], []];
  const parts = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
  all.push({ name: 'mx-estado.pdf', ...known(es), last: es.at(-1), pages: parts(es, 20).map((l, i) => page([...(i ? [] : head(2026, 'enero')), [[40, 'FECHA'], [110, 'DESCRIPCION'], [400, 'CARGOS', 'r'], [480, 'ABONOS', 'r'], [560, 'SALDO', 'r']], ...(i ? [] : [[[110, 'SALDO ANTERIOR'], [560, num(500000), 'r']]]), ...l.flatMap((e) => [[[40, `${pad(e.d)} ${MES[e.m - 1]}`], [110, e.text], [e.cents < 0 ? 400 : 480, num(e.cents), 'r'], [560, num(e.bal), 'r']], ...(/SUPER/.test(e.text) ? [[[110, 'REF 0098 CIUDAD EJEMPLO']]] : [])]), [], [[280, `Página ${i + 1} de 3`]]])) });
  const ins = en.filter((e) => e.cents > 0), outs = en.filter((e) => e.cents < 0), short = (e) => `${pad(e.m)}/${pad(e.d)}`, usHead = [[40, 'DATE'], [100, 'DESCRIPTION'], [560, 'AMOUNT', 'r']];
  all.push({ name: 'us-statement-in-parts.pdf', ...known(en), last: { ...en.filter((e) => e.cents < 0).at(-1) }, pages: [page([[[40, 'January 1, 2026 through March 31, 2026']], [[40, 'Beginning Balance'], [560, '$2,100.00', 'r']], [], [[40, 'DEPOSITS AND ADDITIONS']], usHead, ...ins.map((e) => [[40, short(e)], [100, e.text], [560, num(e.cents), 'r']]), [[40, 'Total Deposits and Additions'], [560, `$${num(known(en).in)}`, 'r']]]), ...parts(outs, 25).map((l, i) => page([[[40, i ? 'ELECTRONIC WITHDRAWALS (continued)' : 'ELECTRONIC WITHDRAWALS']], usHead, ...l.map((e) => [[40, short(e)], [100, e.text], [560, num(e.cents), 'r']])]))] });
  return all;
}
/** Muchos renglones, para medir. */
export function big(n = 50_000) { const l = moves(ES.flatMap((e) => Array.from({ length: 40 }, () => e)), { from: [2018, 1], n: Math.ceil(n / ES.length / 40), opening: 9e9 }).slice(0, n); return { bytes: t8(csv([['Fecha', 'Concepto', 'Importe', 'Saldo'], ...l.map((e) => [dmy(e), e.text, q(sig(e)), q((e.bal < 0 ? '-' : '') + num(e.bal))])])), ...known(l) }; }
if (process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href) { mkdirSync(process.argv[2], { recursive: true }); for (const f of layouts()) if (f.bytes) writeFileSync(`${process.argv[2]}/${f.name}`, f.bytes); writeFileSync(`${process.argv[2]}/grande-50000.csv`, big().bytes); }
