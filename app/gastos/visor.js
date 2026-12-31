// Opens a PDF with pdf.js, to read its text or to show it.
import * as pdfjs from '../taller/vendor/pdfjs/pdf.mjs';
import { Fail } from './core/read.js';

const base = new URL('../taller/vendor/pdfjs/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.mjs`;
// pdf.js never asks again for a worker that didn't arrive, so it's brought here first.
let brought;
const bring = () => (brought ||= fetch(pdfjs.GlobalWorkerOptions.workerSrc).then((r) => { if (!r.ok) throw r; return r.arrayBuffer(); }).catch(() => { brought = null; throw new Fail('NET'); }));
export async function openPdf(bytes, password) {
  await bring();
  try { return await pdfjs.getDocument({ data: bytes.slice(), password, cMapUrl: `${base}cmaps/`, cMapPacked: true, isEvalSupported: false, enableXfa: false, verbosity: 0 }).promise; } catch (err) {
    if (err?.name === 'PasswordException') throw new Fail(password ? 'BAD_PASSWORD' : 'PASSWORD');
    throw new Fail('DAMAGED');
  }
}
/** Draws a page at a width in CSS pixels. Returns a function that stops it. */
export function paint(page, canvas, width, sharp = Math.min(3, devicePixelRatio || 1)) {
  const one = page.getViewport({ scale: 1 });
  let scale = (width / one.width) * sharp;
  scale *= Math.min(1, Math.sqrt(14e6 / (one.width * one.height * scale * scale)));
  const viewport = page.getViewport({ scale }), next = document.createElement('canvas');
  next.width = Math.round(viewport.width);
  next.height = Math.round(viewport.height);
  const task = page.render({ canvas: next, canvasContext: next.getContext('2d', { alpha: false }), viewport, background: '#ffffff' });
  // Drawn aside and swapped in whole, so zooming never flashes white.
  const done = task.promise.then(() => { canvas.width = next.width; canvas.height = next.height; canvas.getContext('2d').drawImage(next, 0, 0); next.width = 0; }, () => {});
  return { done, stop: () => task.cancel() };
}
