// Que cada archivo cuadre al centavo, que lo que no se entiende se diga y que nada salga del navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { big, layouts } from './files.mjs';
import { amountIn, centsOf, dateIn, marksIn } from '../app/gastos/core/cells.js';
import { gather } from '../app/gastos/core/read.js';
import { paper, yearFrom } from '../app/gastos/core/paper.js';
import { changes, coins, doubles, join, months, repeats, study, tiles, totals } from '../app/gastos/core/look.js';
import { guess, isOwn, keyOf, nameOf } from '../app/gastos/core/sort.js';
import { csv, excel, safe } from '../app/gastos/core/sheet.js';
import { rulesFrom, whole } from '../app/gastos/core/store.js';
import { exampleFile } from '../app/gastos/core/example.js';
import { work } from '../app/gastos/worker.js';
import { readXlsx } from '../app/convertir/core/sheet/xlsx.js';

const leer = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), today = '2026-12-31', b = (s) => new TextEncoder().encode(s);
const abre = (s, answers = {}) => work({ bytes: typeof s === 'string' ? b(s) : s, today, answers }).result;
const leido = (f) => { if (!f.pages) return abre(f.bytes); const p = paper(f.pages); return gather([p.rows], { today, yearOf: p.yearOf }); };
const suma = (l) => ({ out: -l.filter((e) => e.cents < 0).reduce((a, e) => a + e.cents, 0), in: l.filter((e) => e.cents > 0).reduce((a, e) => a + e.cents, 0), n: l.length });
let n = 0; const mov = (day, text, cents, more = {}) => ({ id: `m${++n}`, file: 'a', day, text, cents, more: '', bal: null, coin: '', ...more });

test('veintiún archivos de distintos países cuadran al centavo, sin preguntar y sin perder un renglón', () => {
  const all = layouts(); assert.ok(all.length >= 21);
  for (const f of all) {
    const r = leido(f);
    assert.ok(r.entries, `${f.name}: ${JSON.stringify(r).slice(0, 200)}`);
    assert.deepEqual(suma(r.entries), { out: f.out, in: f.in, n: f.n }, f.name);
    assert.deepEqual(r.bad, [], f.name);
    if (r.check) assert.equal(r.check.ok, r.check.of, f.name + ': el saldo coincide');
    const d = `${f.last.y}-${String(f.last.m).padStart(2, '0')}-${String(f.last.d).padStart(2, '0')}`;
    assert.ok(r.entries.some((e) => e.day === d && e.cents === f.last.cents && e.text.includes(f.last.text.slice(0, 12))), f.name + ': el último, en su día');
    if (f.coin) assert.equal(coins(r.entries)[0], f.coin, f.name);
  }
});
test('cincuenta mil renglones: completos y en segundos', () => {
  const f = big(), t = performance.now(), r = abre(f.bytes), s = study(r.entries.map((e, i) => ({ ...e, id: String(i), file: 'a' })));
  assert.deepEqual(suma(r.entries), { out: f.out, in: f.in, n: f.n }); totals(s); months(s); repeats(s); doubles(s); changes(s);
  assert.ok(performance.now() - t < 15_000);
});
test('lo que el archivo no dice se pregunta con un ejemplo suyo, y la respuesta alcanza', () => {
  const dias = 'Date,Description,Amount\n03/04/2026,SHOP,-10.00\n03/04/2026,SHOP B,-12.00\n', q = abre(dias).ask;
  assert.deepEqual([q.kind, q.example, q.dmy, q.mdy], ['order', '03/04/2026', '2026-04-03', '2026-03-04']);
  assert.equal(abre(dias, { order: 'mdy' }).entries[0].day, '2026-03-04'); assert.equal(abre(dias, { order: 'dmy' }).entries[0].day, '2026-04-03');
  // El orden de los renglones, o un día que todavía no llega, ya lo dicen.
  assert.equal(abre('Date,Description,Amount\n01/02/2026,A,-1.00\n03/02/2026,B,-1.00\n02/03/2026,C,-1.00\n').entries[2].day, '2026-03-02');
  assert.equal(work({ bytes: b('Fecha,Concepto,Importe\n05/02/2026,A,-1.00\n05/02/2026,B,-1.00\n'), today: '2026-03-01' }).result.entries[0].day, '2026-02-05');
  const signo = 'Fecha,Concepto,Importe\n2026-01-03,ZZZ,12.50\n2026-01-04,YYY,13.00\n';
  assert.equal(abre(signo).ask.kind, 'sign'); assert.equal(suma(abre(signo, { sign: 'out' }).entries).out, 2550); assert.equal(suma(abre(signo, { sign: 'in' }).entries).in, 2550);
  const marca = 'Fecha;Concepto;Importe\n2026-01-03;A;-1.250\n2026-01-04;B;-1250\n';
  assert.deepEqual(abre(marca).ask, { kind: 'marks', example: '1.250' }); assert.equal(suma(abre(marca, { dec: ',' }).entries).out, 250000); assert.equal(suma(abre(marca, { dec: '.' }).entries).out, 125125);
  assert.equal(abre('Fecha,Concepto,Cargo,Abono\n03 ENE,A,12.50,\n04 FEB,B,3.00,\n').ask.kind, 'year');
  const dos = '2026-01-03,A,12.50,45.00\n2026-01-04,B,3.00,47.00\n'; assert.deepEqual(abre(dos).ask.options.map((o) => o.text), ['12.50', '45.00']);
});
test('lo que no se entiende se muestra con su renglón y no se suma', () => {
  const r = abre('Fecha,Concepto,Importe\n2026-01-03,A,-12.50\n2026-02-31,B,-3.00\n2026-01-05,C,n/a\n,D,-5.00\n2026-01-06,E,-5.00\nTotal,,-25.50\n');
  assert.deepEqual(r.bad.map((x) => [x.row, x.why]), [[3, 'date'], [4, 'amount'], [5, 'date']]); assert.equal(suma(r.entries).out, 1750);
  assert.deepEqual(abre('Date,Description,Amount,Status\n2026-01-03,A COFFEE,-12.50,Completed\n2026-01-04,B,-3.00,Declined\n').bad.map((x) => x.why), ['gone']);
  // Si falta un movimiento, el saldo lo dice.
  assert.deepEqual(abre('Fecha,Concepto,Cargo,Abono,Saldo\n2026-01-03,A,10.00,,90.00\n2026-01-04,B,10.00,,80.00\n2026-01-06,C,10.00,,50.00\n').check, { ok: 1, of: 2 });
});
test('archivos hostiles: fórmulas, vacíos, otra cosa, comillas sin cerrar', async () => {
  const f = abre('Fecha,Concepto,Importe\n2026-01-03,"=HYPERLINK(""http://x"",""a"")",-12.50\n2026-01-04,=1+1,=2+3\n2026-01-05,"+cmd|\' /C calc\'!A0",-3.00\n');
  assert.equal(f.entries.length, 2); assert.equal(f.bad[0].why, 'amount');
  const code = (x) => { try { return abre(x).error; } catch (err) { return err.code; } };
  for (const [x, c] of [['', 'EMPTY'], ['  \n\n', 'EMPTY'], ['hola\nesto no es nada\n', 'NO_TABLE'], ['Fecha,Concepto,Importe\n', 'NO_ROWS'], ['PK\u0003\u0004nada', 'DAMAGED'], [new Uint8Array([0x89, 80, 78, 71, 1, 2]), 'NOT_THIS'], [new Uint8Array(500).map((_, i) => (i % 7 ? i & 255 : 0)), 'NOT_THIS'], [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), 'DAMAGED']]) assert.equal(code(x), c, String(x).slice(0, 20));
  assert.equal(abre('Fecha,Concepto,Importe\n2026-01-03,"BAR LA 12,-12.50\n2026-01-04,B,-3.00\n').entries.length, 2);
  // Al guardar, un texto que parece fórmula sale como texto.
  const list = study(f.entries.map((e, i) => ({ ...e, id: String(i), file: 'a' }))), heads = { day: 'Fecha', text: 'Concepto', shop: 'Lugar', group: 'Tipo', amount: 'Importe', coin: 'Moneda', file: 'Archivo', count: 'Cuántos' }, o = { heads, names: (g) => g, files: new Map([['a', '=x.csv']]), groups: totals(list).groups, sheets: ['Por tipo', 'Movimientos'] };
  assert.equal(safe('=1+1'), "'=1+1"); assert.equal(safe('Pan'), 'Pan'); for (const l of csv(list, o).split('\r\n')) assert.doesNotMatch(l, /(?:^|,)"?[=+@]/);
  assert.match(csv(list, { ...o, comma: true }), /;-12,50;/);
  const libro = readXlsx(await excel(list, o)); assert.deepEqual(libro.sheets.map((s) => s.name), o.sheets); assert.equal(libro.sheets[1].rows[1][4].v, -3); assert.ok(libro.sheets[1].rows.flat().every((c) => !c?.formula));
});
test('días e importes, celda por celda', () => {
  for (const [s, d] of [['2026-01-03', '2026-01-03'], ['20260103', '2026-01-03'], ['3 de enero de 2026', '2026-01-03'], ['03 ENE 2026', '2026-01-03'], ['03-ene-26', '2026-01-03'], ['Jan 3, 2026', '2026-01-03'], ['2026-01-03T10:20:30Z', '2026-01-03'], ['3 sept 2026', '2026-09-03']]) assert.equal(dateIn(s)?.day, d, s);
  for (const s of ['2026-02-30', '12.50', 'hola 3', '1234567', '']) assert.equal(dateIn(s)?.day, undefined, s);
  for (const [s, dec, c, neg] of [['(1,234.50)', '.', 123450, true], ['1.234,50-', ',', 123450, true], ['-$1,234.5', '.', 123450, true], ['€ 12,00', ',', 1200, false], ['1 234,50', ',', 123450, false], ["1'234.50", '.', 123450, false], ['US$ 5.00', '.', 500, false], ['12.50 MXN', '.', 1250, false], ['−7.00', '.', 700, true]]) { const a = amountIn(s); assert.deepEqual([centsOf(a, dec), a.neg], [c, neg], s); }
  for (const s of ['12-34', 'A12', '1,2,3x', '12.', '$']) assert.equal(amountIn(s), null, s);
  assert.equal(centsOf({ n: 0.1 + 0.2 }, '.'), 30); assert.equal(centsOf({ digits: '1,23,4' }, '.'), null);
  assert.deepEqual(marksIn(['1.250', '45.990']), { dec: ',' }); assert.deepEqual(marksIn(['1,250.00', '3.50']), { dec: '.' });
  assert.equal(yearFrom(['Periodo del 16 dic 2025 al 15 ene 2026'])(12), 2025); assert.equal(yearFrom(['Periodo del 16 dic 2025 al 15 ene 2026'])(1), 2026);
});
test('una lista de tarjeta con las compras en positivo y otra con lo que se debe: salen como gasto', () => {
  const r = abre('Date,Description,Amount,Balance\n01/13/2026,COFFEE,5.00,105.00\n01/14/2026,GROCERY,20.00,125.00\n01/15/2026,PAYMENT THANK YOU,-100.00,25.00\n01/16/2026,TACO X,5.00,30.00\n');
  assert.deepEqual(r.entries.map((e) => e.cents), [-500, -2000, 10000, -500]); assert.deepEqual(r.check, { ok: 3, of: 3 });
  assert.equal(totals(study(r.entries.map((e, i) => ({ ...e, id: String(i), file: 'a' })))).in, 0, 'pagar la tarjeta no es una entrada');
});
test('varios archivos: lo repetido una vez, y lo cobrado dos veces dentro de uno sigue siendo dos', () => {
  const [a, c] = ['mx-cargos-y-abonos.csv', 'mx-estado.pdf'].map((x) => leido(layouts().find((f) => f.name === x)).entries), j = join(a, c);
  assert.equal(j.added.length, 0); assert.equal(j.again.length, a.length);
  const x = [mov('2026-01-03', 'Bar Uno', -500), mov('2026-01-03', 'Bar Uno', -500)]; assert.deepEqual(join(x, [...x, mov('2026-01-03', 'Bar Uno', -500)]).added.length, 1); assert.equal(join([], x).added.length, 2);
  assert.equal(doubles(study(x)).length, 1); assert.equal(doubles(study([mov('2026-01-03', 'Metro', -500), mov('2026-01-03', 'Metro', -500)])).length, 0);
  // El dinero que sale de una cuenta y llega a la otra.
  const s = totals(study([mov('2026-01-03', 'PAGO TARJETA', -9000), mov('2026-01-05', 'SU ABONO', 9000, { file: 'b' }), mov('2026-01-05', 'Cafe', -300, { file: 'b' })])); assert.deepEqual([s.out, s.in, s.owns], [300, 0, 2]);
  assert.equal(totals(study([mov('2026-01-03', 'PAGO TARJETA', -9000)])).out, 9000, 'sin el archivo de la tarjeta, sí cuenta');
});
test('los tipos salen de las palabras, y lo que la persona corrige gana', () => {
  for (const [s, g] of [['SUPERMERCADO LA PALMA 0032', 'food'], ['UBER EATS', 'eat'], ['UBER TRIP', 'move'], ['NETFLIX.COM', 'fun'], ['RETIRO CAJERO 0091', 'cash'], ['Farmacia Sol', 'health'], ['CFE SUMINISTRO', 'bills'], ['WHOLEFDS MKT', 'food'], ['COMISION POR MANEJO', 'fees'], ['XJ 991', '']]) assert.equal(guess(s), g, s);
  for (const s of ['Barbería Lola', 'Rentokil', 'Dentsu']) assert.notEqual(guess(s), 'eat', s);
  assert.ok(isOwn('Traspaso entre cuentas propias', -100)); assert.ok(!isOwn('Transferencia a Luis', -100));
  assert.equal(keyOf('COMPRA TARJ. 4821 SUPER LA PALMA 0032'), keyOf('SUPER LA PALMA 0101')); assert.equal(nameOf(keyOf('CAFETERÍA DE LA ESQUINA'), 'CAFETERÍA DE LA ESQUINA'), 'Cafetería de la Esquina');
  const l = [mov('2026-01-03', 'XJ LOCAL', -100), mov('2026-01-09', 'XJ LOCAL', 100)], k = keyOf('XJ LOCAL'), t = study(l, { rules: { [k]: 'eat' } }); assert.deepEqual(t.map((e) => e.group), ['eat', 'in']);
  assert.equal(study(l, { rules: { [k]: 'eat' }, mine: { [l[0].id]: 'own' } })[0].group, 'own');
  assert.deepEqual(rulesFrom({ a: 'eat', b: 'nada', c: 3 }), { a: 'eat' }); assert.equal(whole({ files: [], entries: [{ day: 'x' }] }), null);
});
test('lo que se repite, lo que subió, lo que cambió y los meses incompletos', () => {
  const l = []; for (const m of ['01', '02', '03', '04']) l.push(mov(`2026-${m}-02`, 'Alquiler', -50000), mov(`2026-${m}-08`, 'Netflix', m > '02' ? -2300 : -1900), mov(`2026-${m}-${m === '02' ? '11' : '20'}`, 'Super Uno', -1000 * Number(m)), mov(`2026-${m}-27`, 'Nomina', 90000)); l.push(mov('2026-05-03', 'Cafe', -500));
  const s = study(l), r = repeats(s); assert.deepEqual(r.map((x) => [x.key, x.every, x.now, x.up && [x.up.from, x.up.to, x.up.day]]), [['netflix', 'month', 2300, [1900, 2300, '2026-03-08']], ['alquiler', 'month', 50000, null]]);
  assert.deepEqual(months(s).map((m) => m.whole), [true, true, true, true, false]);
  const c = changes(s); assert.deepEqual([c.month, c.than, c.out - c.was, c.rows], ['2026-04', '2026-03', 1000, [{ id: 'food', now: 4000, before: 3000, by: 1000 }]]);
  assert.equal(changes(study([mov('2026-01-03', 'A', -1)])), null);
  assert.equal(months(study([mov('2025-11-03', 'A', -1), mov('2026-02-03', 'A', -1)])).length, 4, 'un mes sin nada también se ve');
});
test('el dibujo dice lo mismo que los números', () => {
  const v = [460, 210, 110, 90, 60, 40, 30], t = tiles(v, 1.2), all = v.reduce((a, x) => a + x, 0);
  t.forEach((r, i) => { assert.ok(Math.abs((r.w * r.h) / 10000 - v[i] / all) < 1e-9); assert.ok(r.x > -1e-9 && r.y > -1e-9 && r.x + r.w < 100 + 1e-9 && r.y + r.h < 100 + 1e-9); });
  const s = study(leido(layouts()[0]).entries.map((e, i) => ({ ...e, id: String(i), file: 'a' }))), q = totals(s); assert.equal(q.groups.reduce((a, g) => a + g.cents, 0), q.out);
});
test('el ejemplo se lee solo en los dos idiomas', async () => { for (const l of ['es', 'en']) { const r = abre(new Uint8Array(await exampleFile(l, 'x').arrayBuffer())); assert.ok(r.entries.length > 60 && !r.bad.length); const s = study(r.entries.map((e, i) => ({ ...e, id: String(i), file: 'a' }))); assert.ok(repeats(s).some((x) => x.up) && doubles(s).length === 1 && changes(s) && !totals(s).groups.some((g) => g.id === 'other')); } });
test('nada sale del dispositivo, nada se guarda sin pedirlo, y los textos están completos', () => {
  const files = ['gastos.js', 'pdf.js', 'worker.js', ...['book', 'cells', 'example', 'layout', 'look', 'ofx', 'paper', 'read', 'sheet', 'sort', 'store'].map((x) => `core/${x}.js`), 'ui/marks.js'], code = files.map((f) => leer(`app/gastos/${f}`)), all = code.join('\n');
  assert.doesNotMatch(all, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerHTML|insertAdjacentHTML|es-MX/);
  assert.equal([...all.matchAll(/\bawait save\(/g)].length, 2, 'solo al pedirlo y cuando ya se había pedido'); assert.match(code[0], /async function keepUp\(\) \{ if \(!kept\) return;/);
  assert.doesNotMatch(leer('app/gastos/gastos.css'), /!important/);
  const texts = Object.entries(JSON.parse(leer('app/gastos/textos.json'))).map(([id, x]) => ({ id: 'gastos.' + id, max: 400, ...x })), ids = new Set(texts.map((x) => x.id.slice(7)));
  for (const x of texts) for (const k of ['es', 'en']) { assert.ok(x[k].length <= x.max, x.id); assert.doesNotMatch(x[k], /—|[✓✔✅]/, x.id); }
  for (const m of code[0].matchAll(/\bt\('([\w.-]+)'/g)) assert.ok(ids.has(m[1]), m[1]);
});

test('marzo con su nombre es marzo, y las monedas que solo llevan una letra se leen', () => {
  for (const [s, d] of [['Mar 3, 2026', '2026-03-03'], ['Mar. 15, 2026', '2026-03-15'], ['Tue, Mar 3, 2026', '2026-03-03'], ['Sat, Jan 3, 2026', '2026-01-03'], ['mar 3 mar 2026', '2026-03-03'], ['martes 3 de marzo de 2026', '2026-03-03']]) assert.equal(dateIn(s)?.day, d, s);
  assert.deepEqual(dateIn('mar 03/04/2026'), { a: 3, b: 4, y: 2026 }); assert.deepEqual(dateIn('Mar 3'), { d: 3, m: 3, y: null });
  for (const [s, coin] of [['Q 1,200.00', 'GTQ'], ['-Q1,200.00', 'GTQ'], ['L 1,200.00', 'HNL'], ['C$ 1,200.00', 'NIO'], ['B/. 1,200.00', 'PAB'], ['Bs 1,200.00', 'BOB'], ['1,200.00 M.N.', 'MXN'], ['$U 1,200.00', 'UYU']]) { const a = amountIn(s); assert.deepEqual([a?.coin, a && centsOf(a, '.')], [coin, 120000], s); }
  assert.equal(amountIn('(-12.50)').neg, true); assert.equal(amountIn('12.50 cr').side, 'in'); for (const s of ['Q', 'L 4B', 'Bs As 12']) assert.equal(amountIn(s), null, s);
});
test('una tienda que se llama «New Balance» o el saldo del celular son movimientos; el saldo de la cuenta, no', () => {
  const r = abre('Fecha,Concepto,Importe\n15/03/2026,SUPER UNO,-45.00\n16/03/2026,SALDO MOVIL CLARO,-10.00\n17/03/2026,NEW BALANCE SHOES,-90.00\n18/03/2026,NEW BALANCE AS OF MAR 18,500.00\n18/03/2026,SALDO FINAL,500.00\n');
  assert.deepEqual(r.entries.map((e) => e.cents), [-4500, -1000, -9000]);
});
test('la moneda es la de lo cobrado, y la comisión que va en su columna se cuenta si el saldo la quitó', () => {
  assert.deepEqual(abre('Date,Description,Original Amount,Original Currency,Amount,Currency\n2026-03-15,HOTEL,100.00,EUR,-110.00,USD\n').entries.map((e) => [e.cents, e.coin]), [[-11000, 'USD']]);
  const r = abre('Completed Date,Description,Amount,Fee,Currency,Balance\n2026-03-13,Lidl,-45.00,0.00,EUR,955.00\n2026-03-14,Cash at ATM,-100.00,2.00,EUR,853.00\n2026-03-15,Uber,-5.00,0.00,EUR,848.00\n');
  assert.deepEqual(r.entries.map((e) => e.cents), [-4500, -10200, -500]); assert.deepEqual(r.check, { ok: 2, of: 2 });
});
test('una compra en positivo y un pago en negativo no se adivinan: se pregunta', () => {
  const s = 'Date,Description,Amount\n03/15/2026,WHOLE FOODS,45.00\n03/16/2026,ABONO XYZ,-500.00\n', q = abre(s);
  assert.equal(q.ask?.kind, 'sign'); assert.deepEqual(abre(s, { sign: 'out' }).entries.map((e) => e.cents), [-4500, 50000]);
});
test('la misma compra en dos monedas no es la misma', () => {
  assert.equal(join([mov('2026-01-03', 'Bar Uno', -500, { coin: 'USD' })], [mov('2026-01-03', 'Bar Uno', -500, { coin: 'EUR' })]).again.length, 0);
  assert.equal(join([mov('2026-01-03', 'Bar Uno', -500, { coin: '$' })], [mov('2026-01-03', 'Bar Uno', -500, { coin: 'MXN' })]).again.length, 1);
});
