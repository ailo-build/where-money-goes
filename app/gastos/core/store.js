// What stays in this browser. Movements, only when the person asks to keep them; the groups they corrected, when they say so.
// One tap erases everything (wipe).
import { GROUPS } from './sort.js';
const RULES = 'gastos.rules', KEPT = 'gastos.kept';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const box = () => new Promise((ok, no) => { const r = indexedDB.open('gastos', 1); r.onupgradeneeded = () => r.result.createObjectStore('all'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx(mode, run) { const db = await box(); try { return await new Promise((ok, no) => { const t = db.transaction('all', mode), r = run(t.objectStore('all')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
const VALID = new Set([...GROUPS, 'own', 'in']);
/** What comes back is data from outside: it is checked before it is used. */
export function rulesFrom(raw) { const out = {}; if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [k, v] of Object.entries(raw).slice(0, 5000)) if (k.length <= 80 && VALID.has(v)) out[k] = v; return out; }
export const readRules = () => rulesFrom(read(RULES));
export const writeRules = (r) => write(RULES, Object.keys(r).length ? r : null);
export const isKept = () => read(KEPT) === 1;
export function whole(raw) {
  if (!raw || !Array.isArray(raw.files) || !Array.isArray(raw.entries)) return null;
  const entries = raw.entries.filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.day) && Number.isSafeInteger(e.cents) && typeof e.text === 'string' && typeof e.id === 'string');
  return entries.length ? { files: raw.files.filter((f) => f && typeof f.name === 'string' && Array.isArray(f.bad)), entries, again: Array.isArray(raw.again) ? raw.again : [], mine: rulesFrom(raw.mine) } : null;
}
export async function save(state) { await tx('readwrite', (s) => s.put(state, 'state')); if (!write(KEPT, 1)) throw new Error('no room'); }
export const load = async () => (isKept() ? whole(await tx('readonly', (s) => s.get('state')).catch(() => null)) : null);
export async function wipe(rules = true) { write(KEPT, null); if (rules) write(RULES, null); await tx('readwrite', (s) => s.clear()); }
