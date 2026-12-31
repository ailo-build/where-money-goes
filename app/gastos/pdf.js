// The letters of a PDF and their places. pdf.js is only asked for when someone brings a statement in PDF.
import { openPdf } from './visor.js';
import { Fail } from './core/read.js';
export async function pagesOf(bytes, password) {
  const doc = await openPdf(bytes, password), pages = [];
  if (doc.numPages > 300) throw new Fail('TOO_BIG');
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), view = page.getViewport({ scale: 1 }), { items } = await page.getTextContent();
    // Turned pages too: places are the ones a person sees.
    pages.push(items.filter((t) => t.str).map((t) => { const [a, b, c, d, e, f] = t.transform, [x, y] = view.convertToViewportPoint(e, f); return { str: t.str, x, y: view.height - y, w: t.width, size: Math.hypot(c, d) || Math.hypot(a, b) || 10 }; }));
    page.cleanup();
  }
  (doc.loadingTask || doc).destroy?.();
  if (!pages.some((p) => p.some((t) => t.str.trim()))) throw new Fail('NO_TEXT');
  return pages;
}
