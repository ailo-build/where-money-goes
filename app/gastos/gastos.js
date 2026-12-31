// Where the money went, from the file a bank lets you download. The file is read here (worker.js, pdf.js), the sums live in
// core/look.js and nothing leaves this browser. Nothing is kept either, unless the person asks for it (core/store.js).
import { h, $, iconButton, toast, say, dialog, segment, pickFiles, download, canShare } from '../taller/ui/dom.js';
import { icon } from '../taller/ui/icons.js';
import { t, loadTexts, getLang } from '../taller/ui/texts.js';
import { regionOf, localeOf } from '../taller/ui/place.js';
import { marksOf } from '../taller/core/money.js';
import { mark } from './ui/marks.js';
import { changes, coins, doubles, join, months, repeats, ruleOf, shops, study, tiles, totals } from './core/look.js';
import { GROUPS, nameOf } from './core/sort.js';
import { isKept, load, readRules, save, wipe, writeRules } from './core/store.js';

const ACCEPT = '.csv,.tsv,.txt,.tab,.xls,.xlsx,.ods,.ofx,.qfx,.pdf,.html,text/csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const app = $('#app'), full = (on) => document.documentElement.classList.toggle('taller-lleno', on);
if (isKept()) full(true);
const region = regionOf(navigator.languages || [], Intl.DateTimeFormat().resolvedOptions().timeZone || '');
const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

/** What is open. files: [{ id, name, print, n, bad, check }] · entries · again: the ones two files share · mine: { id: group } */
const empty = () => ({ files: [], entries: [], again: [], mine: {} });
let doc = empty(), rules = readRules(), kept = false, sample = false;
let now = { at: 'look' }, month = '', coin = '', list = [], view = [], called = new Map();
const shop = (key) => called.get(key) || nameOf(key);

// ---- how it is written ---------------------------------------------------------------------------------------------------------------
const loc = () => localeOf(getLang(), region);
const SIGN = { USD: '$', MXN: '$', COP: '$', ARS: '$', CLP: '$', CUP: '$', EUR: '€', GBP: '£', PEN: 'S/ ', BRL: 'R$', $: '$' };
let whole = false; // no cents anywhere in this file: they aren't shown
const digits = (c) => { const { decimal, group } = marksOf(loc()), a = Math.abs(c); return String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, group) + (whole ? '' : decimal + String(a % 100).padStart(2, '0')); };
/** The sign of the money only when the file says which one it is. */
const cash = (c, plus = false) => { const s = SIGN[coin] ?? (coin ? `${coin}\u00a0` : ''), n = digits(c); return `${c < 0 ? '−' : plus && c > 0 ? '+' : ''}${s === '€' ? `${n}\u00a0€` : s + n}`; };
const share = (c, all) => { const p = (c / all) * 100; return p >= 99.5 && c < all ? '99%' : p < 1 && c ? '<1%' : `${Math.round(p)}%`; };
const made = new Map(), date = (day, o) => { const k = getLang() + JSON.stringify(o); if (!made.has(k)) made.set(k, new Intl.DateTimeFormat(loc(), { ...o, timeZone: 'UTC' })); return made.get(k).format(new Date(`${day}T12:00:00Z`)); };
const thisYear = (s) => list.every((e) => e.day.slice(0, 4) === s.slice(0, 4));
const cap = (s) => s.charAt(0).toLocaleUpperCase(loc()) + s.slice(1);
const dayName = (d) => date(d, { day: 'numeric', month: 'short', ...(thisYear(d) ? {} : { year: 'numeric' }) });
const monthName = (m, short) => cap(date(`${m}-01`, { month: short ? 'short' : 'long', ...(short || thisYear(m) ? {} : { year: 'numeric' }) })).replace('.', '');
/** A month in the middle of a sentence: «noviembre», «November». */
const midMonth = (m, short) => { const s = monthName(m, short); return getLang() === 'es' ? s.toLocaleLowerCase('es') : s; };
const group = (id) => t(`g.${id}`);
const count = (n) => (n === 1 ? t('n.one') : t('n', { n: n.toLocaleString(loc()) }));
const box = (cls, ...kids) => h('section', { class: cls }, kids);

// ---- the sums, again after every change -----------------------------------------------------------------------------------------------------
function sums() {
  const all = coins(doc.entries); if (!all.includes(coin)) coin = all[0] || '';
  const mineOnly = doc.entries.filter((e) => (e.coin || '') === coin);
  list = study(mineOnly, { rules, mine: doc.mine }); whole = mineOnly.length > 0 && mineOnly.every((e) => e.cents % 100 === 0);
  called = new Map(list.map((e) => [e.key, e])); for (const [k, e] of called) called.set(k, nameOf(k, e.text));
  if (month && !list.some((e) => e.day.startsWith(month))) month = '';
  view = month ? list.filter((e) => e.day.startsWith(month)) : list;
}

// ---- bringing files -----------------------------------------------------------------------------------------------------------------------------
let line = Promise.resolve(), busy = false;
const wait = (on) => { busy = on; $('.taller').classList.toggle('busy', on); app.setAttribute('aria-busy', String(on)); };
function away(job) {
  return new Promise((ok, no) => {
    let w; try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch { return ok(null); }
    let ready = false; const end = (f) => { w.terminate(); f(); };
    w.onmessage = ({ data }) => { if (data.ready) { ready = true; w.postMessage(job); return; } end(() => (data.error ? no(Object.assign(new Error(data.what), { code: data.error })) : ok(data.out))); };
    // It didn't arrive, or this browser has no workers of this kind: the page does it.
    w.onerror = (e) => { e.preventDefault?.(); end(() => (ready ? no(Object.assign(new Error('worker'), { code: 'DAMAGED' })) : ok(null))); };
  });
}
/** Reads one file, asking what it doesn't say. null: the person left the question. */
async function read(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()), answers = {}; let password, pages = null, isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  const { gather } = isPdf ? await import('./core/read.js') : {};
  for (let turn = 0; turn < 8; turn++) {
    let result;
    if (isPdf) {
      if (!pages) {
        const { pagesOf } = await import('./pdf.js');
        try { pages = await pagesOf(bytes, password); } catch (err) { if (err.code !== 'PASSWORD' && err.code !== 'BAD_PASSWORD') throw err; if (password) toast(t('error.BAD_PASSWORD'), 'error'); password = await askPassword(file.name); if (password == null) return null; continue; }
      }
      const { paper } = await import('./core/paper.js'), p = paper(pages);
      if (!p.rows.length) throw Object.assign(new Error('no rows'), { code: 'NO_TABLE' });
      result = gather([p.rows], { today: today(), answers, yearOf: p.yearOf });
    } else {
      const job = { bytes, today: today(), answers };
      const out = (await away(job)) || (await (await import('./worker.js')).work(job));
      if (out.pdf) { isPdf = true; continue; }
      result = out.result;
    }
    if (result.error) throw Object.assign(new Error(result.error), { code: result.error });
    if (!result.ask) return result;
    wait(false);
    const said = await question(result.ask, file.name);
    if (said == null) return null;
    wait(true); answers[result.ask.kind] = said;
    if (result.ask.kind === 'marks') answers.dec = said;
  }
  throw Object.assign(new Error('too many questions'), { code: 'NO_TABLE' });
}
async function askPassword(name) {
  const input = h('input', { type: 'password', autocomplete: 'off' });
  wait(false);
  const v = await dialog(t('password'), h('div', { class: 'field' }, h('label', {}, t('password.of', { name }), input)), [{ value: 'yes', label: t('password.go'), main: true }]);
  wait(true);
  return v === 'yes' ? input.value : null;
}
const printOf = async (f) => { try { const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())); return Array.from(d.subarray(0, 12), (x) => x.toString(16).padStart(2, '0')).join(''); } catch { return `${f.name}|${f.size}|${f.lastModified}`; } };
const later = (files, o) => (line = line.then(() => add(files, o)).catch((err) => { wait(false); console.error(err); say(err); }));
async function add(files, { free = false } = {}) {
  files = [...files]; if (!files.length) return;
  // What is on the screen goes only when there is something to put in its place.
  let clean = sample || free;
  let news = 0, shared = 0; const failed = [];
  wait(true);
  for (const f of files.slice(0, 60)) {
    try {
      const print = await printOf(f);
      if (!clean && doc.files.some((x) => x.print === print)) { failed.push([f.name, 'SAME']); continue; }
      const got = await read(f); if (!got) continue;
      if (clean) { doc = empty(); month = ''; sample = free; clean = false; }
      const id = `f${Date.now().toString(36)}${doc.files.length}`, fresh = got.entries.map((e, i) => ({ ...e, id: `${id}-${i}`, file: id })), { added, again } = join(doc.entries, fresh);
      doc.files.push({ id, name: f.name.slice(0, 120), print, n: got.entries.length, bad: got.bad.slice(0, 2000), badN: got.bad.length, check: got.check });
      doc.entries = [...doc.entries, ...added]; doc.again.push(...again); news += added.length; shared += again.length;
    } catch (err) { if (!err?.code) console.error(err); failed.push([f.name, err?.code || 'DAMAGED']); }
  }
  wait(false);
  if (news || shared) { now = { at: 'look' }; await keepUp(); draw(true); }
  if (failed.length) { const why = (c) => { const s = t(`error.${c}`); return s === `error.${c}` ? t('error.DAMAGED') : s; }; if (files.length === 1) toast(why(failed[0][1]), 'error'); else dialog(t('failed'), h('ul', { class: 'g-lista' }, failed.map(([n, c]) => h('li', {}, h('b', {}, n), h('span', { class: 'soft small' }, why(c))))), [{ value: '', label: t('ok'), main: true }]); }
  else if (shared) toast(t('shared', { n: shared }));
}
const choose = async () => { if (!busy) later(await pickFiles({ accept: ACCEPT, multiple: true })); };
async function example() { const { exampleFile } = await import('./core/example.js'); later([exampleFile(getLang(), t('example.file'))], { free: true }); }
async function keepUp() { if (!kept) return; try { await save({ ...doc }); } catch (err) { console.error(err); say({ code: 'NO_ROOM' }); } }

// ---- one question ---------------------------------------------------------------------------------------------------------------------------------
/** A whole screen for one doubt, with an example from the file. Resolves with the answer, or null when they leave. */
function question(ask, name) {
  return new Promise((resolve) => {
    const long = (d) => cap(date(d, { day: 'numeric', month: 'long', year: 'numeric' })), y = Number(today().slice(0, 4)), n = (c) => digits(c) + (ask.coin && ask.coin !== '$' ? ` ${ask.coin}` : ''), was = whole;
    whole = false;
    const kinds = {
      order: () => [t('ask.order', { x: ask.example }), ask.row, [ask.dmy && ['dmy', long(ask.dmy)], ask.mdy && ['mdy', long(ask.mdy)]]],
      sign: () => [t('ask.sign'), `${ask.text}  ${n(ask.cents)}`, [['out', t('ask.sign.out')], ['in', t('ask.sign.in')]]],
      marks: () => { const s = ask.example, m = /[.,]/.exec(s)[0], w = s.replace(/[.,]/g, ''), cut = s.lastIndexOf(m), low = `${s.slice(0, cut).replace(/[.,]/g, '')}${m}${s.slice(cut + 1)}`; return [t('ask.marks', { x: s }), '', [[m === '.' ? ',' : '.', t('ask.marks.big', { x: Number(w).toLocaleString(loc(), { useGrouping: 'always' }) })], [m, t('ask.marks.small', { x: low })]]]; },
      amount: () => [t('ask.amount'), ask.row, ask.options.map((o) => [o.value, o.text])],
      year: () => [t('ask.year', { x: ask.example }), '', [y, y - 1, y - 2].map((v) => [v, String(v)])],
    };
    const [title, row, options] = kinds[ask.kind](); whole = was;
    const done = (v) => { removeEventListener('keydown', esc); draw(true); resolve(v == null ? null : ask.kind === 'year' ? { y: v, end: ask.months.length > 1 && ask.months[0] > ask.months.at(-1) ? ask.months.at(-1) : 12 } : v); }, esc = (e) => { if (e.key === 'Escape') done(null); };
    addEventListener('keydown', esc);
    full(true); app.className = 'open'; app.dataset.at = 'ask';
    app.replaceChildren(bar(t('title'), () => done(null)), h('div', { class: 'g-pregunta' }, h('p', { class: 'soft small' }, name), h('h2', { tabindex: '-1', id: 'g-q' }, title), row && h('p', { class: 'g-renglon' }, row), h('div', { class: 'g-respuestas', role: 'group', 'aria-labelledby': 'g-q' }, options.filter(Boolean).map(([v, label]) => h('button', { type: 'button', class: 't-btn', onclick: () => done(v) }, label))), h('p', { class: 'soft small' }, t('ask.why'))));
    $('#g-q').focus();
  });
}

// ---- the screens -------------------------------------------------------------------------------------------------------------------------------------
/** These screens cover the bar of the page, so its language button is here too. */
const langButton = () => { const en = getLang() === 'es'; return h('button', { type: 'button', class: 'ico', lang: en ? 'en' : 'es', 'aria-label': en ? 'English' : 'Español', onclick: () => document.getElementById('idioma').click() }, h('b', { 'aria-hidden': 'true' }, en ? 'EN' : 'ES')); };
const bar = (title, onback, ...tools) => h('header', { class: 'barra' }, onback ? iconButton('back', t('back'), onback) : langButton(), h('h1', { tabindex: '-1' }, title), tools);
function go(at, more = {}) { history.pushState({ gastos: { at, ...more } }, ''); now = { at, ...more }; draw(true); }
addEventListener('popstate', (e) => { const panel = $('.taller dialog[open]'); if (panel) { history.pushState({ gastos: now }, ''); return panel.close(''); } if (app.dataset.at === 'ask' || !doc.entries.length) return; now = e.state?.gastos || { at: 'look' }; draw(true); });
function draw(moved = false) {
  if (!doc.entries.length) return door();
  const top = $('.g-corre')?.scrollTop || 0, old = app.dataset.at;
  sums(); full(true); app.className = 'open';
  if (now.at === 'group' && !view.some((e) => e.group === now.id)) now = { at: 'look' };
  app.dataset.at = now.at; (now.at === 'group' ? one : look)();
  if (!moved || (old === 'group' && now.at === 'look')) $('.g-corre').scrollTop = moved ? place : top;
  // Con la pantalla nueva, el foco va a su título: el botón que la abrió ya no está.
  if (document.activeElement === document.body && doc.entries.length || moved && now.at === 'group') $('.barra h1')?.focus({ preventScroll: true });
}
let place = 0;
const kit = () => [iconButton('lock', t('privacy'), privacy)];

function door() {
  full(false); app.className = 'home'; app.dataset.at = 'door';
  const demo = [[46, 58, 0, 0, 'home'], [54, 34, 46, 0, 'food'], [30, 24, 46, 34, 'eat'], [24, 24, 76, 34, 'move'], [40, 42, 0, 58, 'bills'], [36, 42, 40, 58, 'fun'], [24, 42, 76, 58, 'health']];
  app.replaceChildren(h('div', { class: 'kit-tool' }, h('h1', {}, t('title')), kit()),
    h('div', { class: 'g-puerta' }, h('div', { class: 'g-mosaico g-muestra', 'aria-hidden': 'true' }, demo.map(([w, tall, x, y, id], i) => h('span', { class: `g-tono${i + 1}`, style: { '--x': `${x}%`, '--y': `${y}%`, '--w': `${w}%`, '--h': `${tall}%`, '--n': i } }, h('i', {}, mark(id))))),
      h('div', {}, h('h2', {}, t('stage')), h('p', {}, t('stage.private'))),
      h('button', { type: 'button', class: 't-btn main', onclick: choose }, icon('open'), t('open')),
      h('button', { type: 'button', class: 'g-otra', onclick: example }, t('example')), h('p', { class: 'small soft g-tipos' }, t('kinds'))));
}

const act = (name, label, onclick, extra) => iconButton(name, label, onclick, extra);
function foot() {
  const keepB = h('button', { type: 'button', class: `ico ${kept ? 'on' : ''}`, 'aria-pressed': String(kept), 'aria-label': t('keep'), title: t(kept ? 'kept' : 'keep'), onclick: keepIt }, mark(kept ? 'kept' : 'keep'));
  return h('footer', { class: 'g-pie' }, h('button', { type: 'button', class: 't-btn main', onclick: choose }, icon(sample ? 'open' : 'plus'), t(sample ? 'open' : 'more')), act('down', t('export'), exporting), !sample && keepB, act('trash', t('erase'), erase));
}
function look() {
  const sum = totals(view), all = months(list), rest = sum.in - sum.out, many = coins(doc.entries), bad = doc.files.reduce((n, f) => n + f.badN, 0), again = repeats(list), twice = doubles(list), moved = changes(list), own = view.filter((e) => e.group === 'own');
  const span = month ? monthName(month) : (() => { let a = list[0].day, b = a; for (const e of list) { if (e.day < a) a = e.day; if (e.day > b) b = e.day; } return a === b ? dayName(a) : t('span', { a: dayName(a), b: dayName(b) }); })();
  const checks = doc.files.filter((f) => f.check), ok = checks.length && checks.every((f) => f.check.ok === f.check.of), off = checks.reduce((n, f) => n + f.check.of - f.check.ok, 0);
  const row = (id, cents, extra) => h('li', {}, h('button', { type: 'button', onclick: () => { place = $('.g-corre').scrollTop; go('group', { id }); } }, h('span', { class: 'g-icono' }, mark(id)), h('span', { class: 'g-nombre' }, h('b', {}, group(id)), h('span', { class: 'g-raya' }, h('i', { style: { '--p': `${(cents / (sum.groups[0]?.cents || cents)) * 100}%` } }))), h('span', { class: 'g-cuanto' }, h('b', {}, cash(cents)), h('small', {}, extra))));
  app.replaceChildren(bar(t('short'), null, ...kit()),
    h('div', { class: 'g-corre' }, h('div', { class: 'g-hoja g-dos' }, h('div', { class: 'g-lado' },
      box('g-total', sample && h('p', { class: 'g-aviso' }, t('example.note')), many.length > 1 && segment(t('coin'), many.slice(0, 4).map((c) => [c, c || t('coin.none')]), coin, (c) => { coin = c; draw(); }),
        h('p', { class: 'soft' }, span), h('h2', {}, t('went'), h('strong', {}, cash(sum.out))),
        h('p', { class: 'g-entro' }, h('span', {}, t('came'), ' ', h('b', {}, cash(sum.in))), sum.in > 0 && h('span', {}, t('left'), ' ', h('b', {}, cash(rest, true))))),
      sum.out > 0 && mosaic(sum),
      all.length > 1 && strip(all)), h('div', { class: 'g-lado' },
      sum.out > 0 && box('g-grupos', h('h3', { class: 'sr' }, t('groups')), h('ol', { class: 'g-filas' }, sum.groups.map((g) => row(g.id, g.cents, `${share(g.cents, sum.out)} · ${count(g.n)}`)), sum.in > 0 && h('li', { class: 'g-in' }, row('in', sum.in, count(view.filter((e) => e.group === 'in').length)).firstChild))),
      h('div', { class: 'g-datos' },
        again.length > 0 && again.some((r) => r.live) && card('again', t('again'), t('again.line', { n: cash(again.filter((r) => r.live).reduce((n, r) => n + (r.every === 'week' ? r.now * 52 / 12 : r.every === 'year' ? r.now / 12 : r.now), 0)) }), again.filter((r) => r.live).map((r) => [shop(r.key), `${t(`every.${r.every}`)}${r.up ? ` · ${t('went.up', { a: cash(r.up.from), b: cash(r.up.to), m: midMonth(r.up.day.slice(0, 7), true) })}` : r.fixed ? '' : ` · ${t('varies')}`}`, cash(r.now), () => movements(shop(r.key), list.filter((e) => r.ids.includes(e.id)))])),
        moved?.rows.length > 0 && card('change', t('changed', { m: midMonth(moved.month) }), moved.out === moved.was ? t('changed.same', { m: midMonth(moved.than) }) : t(moved.out > moved.was ? 'changed.more' : 'changed.less', { n: cash(Math.abs(moved.out - moved.was)), m: midMonth(moved.than) }), moved.rows.map((r) => [group(r.id), t('from.to', { a: cash(r.before), b: cash(r.now) }), cash(r.by, true), () => { month = moved.month; if (r.now) go('group', { id: r.id }); else { month = moved.than; go('group', { id: r.id }); } }])),
        twice.length > 0 && card('twice', t('twice'), t('twice.line'), twice.map((d) => [shop(d.key), `${d.list.length} × ${cash(d.cents)} · ${dayName(d.list[0].day)}`, cash(d.cents * d.list.length), () => movements(shop(d.key), d.list)])),
        own.length > 0 && card('own', t('own'), t('own.line'), [[t('own.see'), count(own.length), '', () => movements(t('own'), own)]]),
        doc.again.length > 0 && card('rest', t('both'), t('both.line'), [[t('own.see'), count(doc.again.length), '', sharedOnes]])),
      box('g-lectura', h('h3', {}, t('read')), h('ul', {}, doc.files.map((f) => h('li', {}, h('b', {}, f.name), h('span', { class: 'soft small' }, ` ${count(f.n)}`)))),
        ok ? h('p', { class: 'g-bien' }, mark('own'), t('check.ok')) : checks.length > 0 && h('p', {}, mark('unread'), off === 1 ? t('check.off.one') : t('check.off', { n: off })),
        bad ? h('button', { type: 'button', class: 'g-mal', onclick: unread }, mark('unread'), h('span', {}, bad === 1 ? t('unread.one') : t('unread', { n: bad.toLocaleString(loc()) })), icon('forth')) : h('p', { class: 'soft' }, t('unread.none')))))), foot());
}
/** Up to four lines, and the rest when asked. */
function card(id, title, text, rows) {
  const list = h('ul', { class: 'g-lista' }), put = (all) => list.replaceChildren(...rows.slice(0, all ? 200 : 4).map(([a, b, c, fn]) => h('li', {}, h('button', { type: 'button', onclick: fn }, h('span', {}, h('b', {}, a), h('small', {}, b)), c && h('b', { class: 'g-n' }, c), icon('forth')))));
  put(rows.length === 5);
  return h('section', { class: 'g-caja', data: { de: id } }, h('h3', {}, mark(id), title), h('p', { class: 'soft small' }, text), list, rows.length > 5 && h('button', { type: 'button', class: 'g-otra', onclick: (e) => { put(true); e.currentTarget.remove(); $('button', list.children[4])?.focus(); } }, t('see.all', { n: Math.min(200, rows.length) })));
}
/** Month by month: how high it is, and its number under the one that is picked. */
function strip(all) {
  const top = Math.max(...all.map((m) => m.out), 1), picked = all.find((m) => m.id === month);
  const pick = (m) => { month = month === m ? '' : m; draw(); $(`.g-meses [data-m="${m}"]`)?.focus({ preventScroll: true }); };
  const box = h('div', { class: 'g-meses', role: 'group', 'aria-label': t('months') }, all.map((m) => h('button', { type: 'button', class: m.whole ? '' : 'g-parte', data: { m: m.id }, 'aria-pressed': String(m.id === month), 'aria-label': `${monthName(m.id)}: ${cash(m.out)}${m.whole ? '' : `, ${t('part')}`}`, title: `${monthName(m.id)}: ${cash(m.out)}`, onclick: () => pick(m.id) }, h('i', { style: { '--p': `${Math.max(2, (m.out / top) * 100)}%` } }), h('span', {}, monthName(m.id, true)))));
  requestAnimationFrame(() => { if (!box.isConnected) return; const b = $('[aria-pressed="true"]', box); box.scrollLeft = b ? b.offsetLeft - box.clientWidth / 2 : box.scrollWidth; });
  const partial = picked ? !picked.whole : all.some((m) => !m.whole);
  return h('section', { class: 'g-tira' }, box, h('p', { class: 'soft small', role: 'status' }, picked ? h('button', { type: 'button', class: 'g-otra', onclick: () => pick(month) }, t('months.all')) : t('months.pick'), partial && h('span', {}, ` ${t('part.note')}`)));
}
/** The picture: each group as big as what it took. The list under it says the same with numbers. */
function mosaic(sum) {
  const most = innerWidth < 700 ? 6 : 8, first = sum.groups.slice(0, sum.groups.length > most ? most - 1 : most).filter((g, i) => i < 2 || g.cents > sum.out * 0.02), left = sum.groups.slice(first.length), shown = left.length > 1 ? [...first, { id: 'rest', cents: left.reduce((n, g) => n + g.cents, 0), more: left.length }] : [...first, ...left];
  const wide = Math.min(innerWidth - 32, innerWidth >= 1000 ? 560 : 640), tall = innerWidth >= 1000 ? (innerHeight < 880 ? 270 : 340) : 290, spots = tiles(shown.map((g) => g.cents), wide / tall);
  return h('section', { class: 'g-mosaico', 'aria-label': t('picture') }, shown.map((g, i) => {
    const s = spots[i], w = (s.w * wide) / 100, high = (s.h * tall) / 100, size = w > 96 && high > 92 ? 'g-l' : w > 76 && high > 84 ? 'g-m' : w > 76 && high > 46 ? 'g-m g-bajo' : w > 40 && high > 70 ? 'g-s g-alto' : w > 34 && high > 34 ? 'g-s' : 'g-xs', name = g.id === 'rest' ? t('rest', { n: g.more }) : group(g.id);
    return h('button', { type: 'button', class: `g-tono${Math.min(i + 1, 8)} ${size}`, tabindex: '-1', style: { '--x': `${s.x}%`, '--y': `${s.y}%`, '--w': `${s.w}%`, '--h': `${s.h}%`, '--n': i }, 'aria-label': `${name}: ${cash(g.cents)}, ${share(g.cents, sum.out)}`, title: `${name}  ${cash(g.cents)}`, onclick: () => { if (g.id === 'rest') { $('.g-grupos').scrollIntoView({ block: 'start' }); return; } place = $('.g-corre').scrollTop; go('group', { id: g.id }); } }, h('i', {}, mark(g.id)), h('span', {}, name), h('b', {}, share(g.cents, sum.out)));
  }));
}
/** One group: its shops from most to least, and each movement behind them. */
function one() {
  const mine = view.filter((e) => e.group === now.id), all = shops(mine), total = mine.reduce((n, e) => n + Math.abs(e.cents), 0);
  const list = h('ol', { class: 'g-filas g-tiendas' }); let shown = 0;
  const more = h('button', { type: 'button', class: 't-btn', onclick: () => put() }, t('see.more'));
  const put = () => { list.append(...all.slice(shown, shown + 60).map((s) => h('li', {}, h('button', { type: 'button', onclick: () => (s.list.length === 1 ? move(s.list[0]) : movements(shop(s.key), s.list)) }, h('span', { class: 'g-nombre' }, h('b', {}, shop(s.key)), h('small', {}, s.list.length === 1 ? dayName(s.list[0].day) : count(s.list.length)), h('span', { class: 'g-raya' }, h('i', { style: { '--p': `${(s.cents / all[0].cents) * 100}%` } }))), h('span', { class: 'g-cuanto' }, h('b', {}, cash(s.cents))), icon('forth'))))); shown += 60; more.hidden = shown >= all.length; };
  put();
  app.replaceChildren(bar(group(now.id), () => (history.state?.gastos ? history.back() : (now = { at: 'look' }, draw(true)))), h('div', { class: 'g-corre' }, h('div', { class: 'g-hoja g-una' }, box('g-total', h('p', { class: 'soft' }, month ? monthName(month) : t('months.every')), h('h2', {}, h('span', { class: 'g-icono' }, mark(now.id)), h('strong', {}, cash(total)))), h('p', { class: 'soft small' }, t('fix.how')), list, more)));
}
const mine = (e) => h('li', {}, h('button', { type: 'button', onclick: () => $('.taller dialog[open]')?.close(`m:${e.id}`) }, h('span', {}, h('b', {}, dayName(e.day)), h('small', {}, e.text)), h('b', { class: 'g-n' }, cash(e.cents, e.cents > 0)), icon('forth')));
async function movements(title, of) {
  const ids = [...of].sort((a, b) => (a.day < b.day ? 1 : -1)), box = h('ul', { class: 'g-lista' }, ids.slice(0, 100).map(mine)); let n = 100;
  const more = ids.length > n && h('button', { type: 'button', class: 't-btn', onclick: () => { box.append(...ids.slice(n, n + 100).map(mine)); n += 100; more.hidden = n >= ids.length; } }, t('see.more'));
  const v = await dialog(title, [box, more]);
  if (v?.startsWith('m:')) move(list.find((e) => e.id === v.slice(2)));
}
/** One movement: what the file says, and where it belongs. One tap changes it, and the shop's other ones with it. */
async function move(e) {
  if (!e) return;
  const alike = list.filter((x) => x.key === e.key && Math.sign(x.cents) === Math.sign(e.cents)), all = h('input', { type: 'checkbox', checked: true }), ids = e.cents < 0 ? [...GROUPS, 'own'] : ['in', 'own'];
  const v = await dialog(shop(e.key), [h('p', { class: 'g-mov' }, h('strong', {}, cash(e.cents, true)), h('span', { class: 'soft' }, date(e.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), h('span', { class: 'g-renglon' }, [e.text, e.more].filter(Boolean).join('  '))),
    h('h3', {}, t('fix')), h('div', { class: 'g-chips', role: 'group', 'aria-label': t('fix') }, ids.map((g) => h('button', { type: 'button', 'aria-pressed': String(e.group === g), onclick: () => $('.taller dialog[open]').close(`g:${g}`) }, mark(g), group(g)))),
    h('label', { class: 'check' }, all, h('span', {}, alike.length > 1 ? t('fix.all', { n: alike.length, x: shop(e.key) }) : t('fix.next', { x: shop(e.key) })))]);
  if (!v?.startsWith('g:')) return;
  const g = v.slice(2), before = { rules: { ...rules }, mine: { ...doc.mine } };
  if (all.checked) { rules = { ...rules, [ruleOf(e)]: g }; for (const x of alike) delete doc.mine[x.id]; if (!sample) writeRules(rules); } else doc.mine[e.id] = g;
  await keepUp(); draw();
  toast(t('fixed', { x: shop(e.key), g: group(g) })); undoable(() => { rules = before.rules; doc.mine = before.mine; if (!sample) writeRules(rules); keepUp(); draw(); });
}
const undoable = (fn) => $('#toast')?.append(' ', h('button', { type: 'button', class: 'g-deshacer', onclick: fn }, t('undo')));

// ---- panels -----------------------------------------------------------------------------------------------------------------------------------------------
async function unread() {
  await dialog(t('unread.title'), [h('p', { class: 'soft small' }, t('unread.why')), ...doc.files.filter((f) => f.badN).map((f) => h('div', {}, h('h3', {}, f.name), h('ul', { class: 'g-lista g-crudos' }, f.bad.slice(0, 200).map((b) => h('li', {}, h('small', {}, `${t('row', { n: b.row })} · ${t(`why.${b.why}`)}`), h('span', { class: 'g-renglon' }, b.text || '·')))), f.badN > 200 && h('p', { class: 'soft small' }, t('unread.more', { n: (f.badN - 200).toLocaleString(loc()) }))))], [{ value: '', label: t('ok'), main: true }]);
}
async function sharedOnes() {
  const v = await dialog(t('both'), [h('p', { class: 'soft small' }, t('both.why')), h('ul', { class: 'g-lista' }, doc.again.slice(0, 200).map((e) => h('li', {}, h('div', { class: 'g-fila' }, h('span', {}, h('b', {}, dayName(e.day)), h('small', {}, e.text)), h('b', { class: 'g-n' }, cash(e.cents))))))], [{ value: 'count', label: t('both.count') }, { value: '', label: t('ok'), main: true }]);
  if (v === 'count') { doc.entries = [...doc.entries, ...doc.again]; doc.again = []; await keepUp(); draw(); }
}
async function give(name, bytes, type) {
  const file = new File([bytes], name, { type });
  if (matchMedia('(pointer: coarse)').matches && canShare([file])) { try { await navigator.share({ files: [file] }); return true; } catch (err) { if (err.name === 'AbortError') return false; } }
  download(bytes, name, type); return true;
}
async function exporting() {
  const v = await dialog(t('export'), h('p', { class: 'soft' }, t('export.what', { what: month ? monthName(month) : t('months.every').toLocaleLowerCase(loc()), n: count(view.length) })), [{ value: 'csv', label: 'CSV' }, { value: 'xlsx', label: 'Excel', main: true }]);
  if (!v) return;
  const { csv, excel } = await import('./core/sheet.js'), o = { heads: Object.fromEntries(['day', 'text', 'shop', 'group', 'amount', 'coin', 'file', 'count'].map((k) => [k, t(`col.${k}`)])), names: group, files: new Map(doc.files.map((f) => [f.id, f.name])), comma: marksOf(loc()).decimal === ',', groups: totals(view).groups, sheets: [t('groups'), t('moves')] }, name = `${t('export.file')} ${month || today()}`;
  const ok = v === 'xlsx' ? await give(`${name}.xlsx`, await excel(view, o), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') : await give(`${name}.csv`, new TextEncoder().encode(csv(view, o)), 'text/csv');
  if (ok) toast(t('exported'));
}
async function keepIt() {
  try { if (kept) { await wipe(false); kept = false; toast(t('unkept')); } else { await save({ ...doc }); kept = true; toast(t('kept')); } } catch (err) { console.error(err); say({ code: 'NO_ROOM' }); }
  draw(); $('.g-pie [aria-pressed]')?.focus();
}
async function erase() { try { await wipe(); } catch (err) { console.error(err); return say({ code: 'NO_ERASE' }); } doc = empty(); rules = {}; kept = sample = false; month = ''; now = { at: 'look' }; draw(true); toast(t('erased')); $('.g-puerta .main')?.focus(); }
async function privacy() {
  const some = doc.entries.length || Object.keys(rules).length;
  const v = await dialog(t('privacy'), [h('p', {}, t('privacy.site')), h('p', {}, t('privacy.kept'))], [...(some ? [{ value: 'all', label: t('erase') }] : []), { value: '', label: t('ok'), main: true }]);
  if (v === 'all') erase();
}

// ---- start ----------------------------------------------------------------------------------------------------------------------------------------------------
const main = $('.taller'); let deep = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { deep++; main.classList.add('over'); } });
addEventListener('dragleave', () => { if (--deep <= 0) { deep = 0; main.classList.remove('over'); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); deep = 0; main.classList.remove('over'); if (app.dataset.at !== 'ask' && !$('.taller dialog[open]')) later(e.dataTransfer?.files || []); });
const [, was] = await Promise.all([loadTexts(new URL('./textos.json', import.meta.url)), load()]);
if (was) { doc = { ...empty(), ...was }; kept = true; }
history.replaceState(null, '', location.href);
draw(true);
addEventListener('idioma', () => { $('.taller dialog[open]')?.close(''); if (app.dataset.at !== 'ask') draw(true); });
let wideNow = innerWidth; addEventListener('resize', () => { if (Math.abs(innerWidth - wideNow) > 40) { wideNow = innerWidth; if (app.dataset.at === 'look' && !$('.taller dialog[open]')) draw(); } });
