// Reading a big file takes a moment: it happens here, away from the screen.
import { bookOf } from './core/book.js';
import { gather, open } from './core/read.js';
export function work({ bytes, ...o }) {
  const got = open(bytes, bookOf);
  if (got.pdf) return got;
  return { result: got.done || gather(got.grids, o) };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  postMessage({ ready: true });
  self.onmessage = ({ data }) => { try { postMessage({ out: work(data) }); } catch (err) { postMessage({ error: err?.code || 'DAMAGED', what: String(err?.stack || err) }); } };
}
