// Errors carry a code, never a sentence. The screen turns the code into words
// with texts.json (key "error.CODE"), so the core has no language of its own.
export class Fail extends Error {
  constructor(code, data = {}) { super(code); this.name = 'Fail'; this.code = code; this.data = data; }
}
// What each browser says when a piece of the site didn't arrive. The file has no fault in that.
export const unloaded = (err) => /dynamically imported module|importing a module script|failed to fetch|load failed|networkerror|fetching of the wasm/i.test(err?.message || '');
