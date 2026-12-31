// Small helpers for the screens of the tools. Text always goes in as text, never as HTML.
// Panels and notices go inside .taller, so its style sheet (/taller/taller.css) never touches the rest of the page.
import { icon } from './icons.js';
import { t } from './texts.js';

/** h('button', { class: 'x', onclick }, 'Text', child) */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((c) => c != null && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}
export const $ = (s, root = document) => root.querySelector(s);
export const casa = () => $('.taller') || document.body;
/** A button that is only an icon. Its name is for screen readers and the tooltip. */
export const iconButton = (name, label, onclick, extra = {}) => h('button', { type: 'button', ...extra, class: `ico ${extra.class || ''}`, 'aria-label': label, title: label, onclick }, icon(name));

let timer, born = 0;
/** A short notice. With a panel open it goes inside it: anything behind a panel can't be seen or read aloud. */
export function toast(message, kind = 'info') {
  $('#toast')?.remove();
  born = performance.now();
  const note = h('div', { id: 'toast', class: 'toast', role: kind === 'error' ? 'alert' : 'status', data: { kind }, onclick: (e) => e.currentTarget.remove() }, message), panel = $('.taller dialog[open] .body'), acts = panel && $('.acts', panel);
  if (acts) acts.before(note); else (panel || casa()).append(note);
  clearTimeout(timer);
  timer = setTimeout(() => $('#toast')?.remove(), kind === 'error' ? 8000 : 3200);
}
export const say = (err) => { if (!err?.code) console.error(err); toast(t(`error.${err?.code || 'DAMAGED'}`, err?.data), 'error'); };

/** A panel: centered on a computer, from the bottom on a phone. Resolves with the pressed value. */
export function dialog(title, body, buttons = []) {
  return new Promise((resolve) => {
    const d = h('dialog', { 'aria-label': title },
      h('div', { class: 'head' }, h('h2', {}, title), iconButton('x', t('close'), () => d.close(''))),
      h('div', { class: 'body' }, body),
      buttons.length ? h('div', { class: 't-pie' }, buttons.map((b) => h('button', { type: 'button', class: `t-btn ${b.main ? 'main' : ''}`, onclick: () => d.close(b.value) }, b.label))) : null);
    d.addEventListener('close', () => { d.remove(); resolve(d.returnValue); });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(''); });
    d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input:not([type="checkbox"])') && buttons.some((b) => b.main)) { e.preventDefault(); d.close(buttons.find((b) => b.main).value); } });
    // A panel that opens again because of a mistake says which one.
    const why = $('#toast[data-kind="error"]');
    if (why && performance.now() - born < 200) $('.body', d).append(why);
    casa().append(d);
    d.showModal();
    // A panel that asks for one thing (a name, a password) is ready to type in: the cursor is not on the close button.
    const asks = d.querySelectorAll('.body input');
    if (asks.length === 1 && asks[0].matches('.field > input') && buttons.some((b) => b.main)) { asks[0].focus(); asks[0].select(); }
    d.close = ((close) => (v) => { close.call(d, v ?? ''); })(HTMLDialogElement.prototype.close);
  });
}
/** Choose one of a few. */
export function segment(name, options, value, onpick) {
  const box = h('div', { class: 'seg', role: 'group', 'aria-label': name }, options.map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: (e) => { for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); onpick(v); } }, label)));
  return box;
}
export function pickFiles({ accept = '', multiple = false, capture } = {}) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, hidden: true, ...(capture ? { capture } : {}) });
    const done = (v) => { resolve(v); input.remove(); };
    input.addEventListener('change', () => done([...input.files]));
    input.addEventListener('cancel', () => done([]));
    casa().append(input);
    input.click();
  });
}
export function download(bytes, name, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = h('a', { href: url, download: name });
  casa().append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export const asFile = (f) => new File([f.bytes], f.name.split('/').pop(), { type: f.type || 'application/octet-stream' });
export const canShare = (files) => { try { return !!navigator.canShare?.({ files }); } catch { return false; } };
export const weight = (n) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`);
