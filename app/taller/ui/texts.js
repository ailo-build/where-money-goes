// Every word on the screen comes from app/gastos/textos.json, in Spanish and English.
// The language is <html data-lang>, and the event «idioma» says when it changes (app/base/idioma.js).
let all = {};
export async function loadTexts(url) { const r = await fetch(url); if (!r.ok) throw new Error('texts ' + r.status); all = { ...all, ...(await r.json()) }; }
export const getLang = () => (document.documentElement.dataset.lang === 'en' ? 'en' : 'es');
/** With { n: 3 }, puts 3 where the text says {n}. */
export function t(key, vars) { return tIn(getLang(), key, vars); }
/** The same in a chosen language: a document can go out in one that isn't the page's. */
export function tIn(lang, key, vars) {
  const s = all[key]?.[lang] ?? all[key]?.es;
  if (s == null) { if (/^error\./.test(key) && key !== 'error.DAMAGED') return tIn(lang, 'error.DAMAGED'); console.warn('text missing:', key); return key; }
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '') : s;
}
export const locale = () => getLang();
