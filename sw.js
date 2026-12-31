// Keeps the app's own files so it opens without a connection. With one, the file on the server always wins, so your changes show
// up at once. To take this away, delete the line that asks for app/base/offline.js in index.html.
const KEEP = 'where-money-goes', HERE = new URL('./', self.location).href, WAIT = 4000;
const FILES = [
  './',
  'app/base/base.css',
  'app/base/idioma.js',
  'app/base/offline.js',
  'app/base/selector.css',
  'app/convertir/core/blip.js',
  'app/convertir/core/doc/faces.js',
  'app/convertir/core/doc/model.js',
  'app/convertir/core/doc/read-docx.js',
  'app/convertir/core/doc/read-odt.js',
  'app/convertir/core/fail.js',
  'app/convertir/core/image-info.js',
  'app/convertir/core/metafile.js',
  'app/convertir/core/ole.js',
  'app/convertir/core/sheet/boxes.js',
  'app/convertir/core/sheet/dress.js',
  'app/convertir/core/sheet/floating.js',
  'app/convertir/core/sheet/formula.js',
  'app/convertir/core/sheet/looks.js',
  'app/convertir/core/sheet/model.js',
  'app/convertir/core/sheet/ods.js',
  'app/convertir/core/sheet/worn.js',
  'app/convertir/core/sheet/xls-art.js',
  'app/convertir/core/sheet/xls.js',
  'app/convertir/core/sheet/xlsx.js',
  'app/convertir/core/slides/colors.js',
  'app/convertir/core/slides/read-chart.js',
  'app/convertir/core/slides/read-odf-chart.js',
  'app/convertir/core/slides/read-pptx.js',
  'app/convertir/core/slides/shapes-more.js',
  'app/convertir/core/slides/shapes.js',
  'app/convertir/core/xml.js',
  'app/convertir/core/zip.js',
  'app/fonts/Geist-Variable.woff2',
  'app/gastos/core/book.js',
  'app/gastos/core/cells.js',
  'app/gastos/core/example.js',
  'app/gastos/core/layout.js',
  'app/gastos/core/look.js',
  'app/gastos/core/ofx.js',
  'app/gastos/core/paper.js',
  'app/gastos/core/read.js',
  'app/gastos/core/sheet.js',
  'app/gastos/core/sort.js',
  'app/gastos/core/store.js',
  'app/gastos/gastos.css',
  'app/gastos/gastos.js',
  'app/gastos/pdf.js',
  'app/gastos/textos.json',
  'app/gastos/ui/marks.js',
  'app/gastos/visor.js',
  'app/gastos/worker.js',
  'app/taller/core/money.js',
  'app/taller/taller.css',
  'app/taller/ui/dom.js',
  'app/taller/ui/icons.js',
  'app/taller/ui/place.js',
  'app/taller/ui/texts.js',
  'app/taller/vendor/fflate.js',
  'app/taller/vendor/pdfjs/pdf.mjs',
  'app/taller/vendor/pdfjs/pdf.worker.mjs',
];

self.addEventListener('install', (e) => e.waitUntil(caches.open(KEEP).then((box) => Promise.allSettled(FILES.map((f) => box.add(f)))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(HERE) || /\.bin$/.test(e.request.url)) return; // the .bin pieces of a model are kept by the page itself
  e.respondWith(answer(e.request, (work) => e.waitUntil(work)));
});
async function answer(request, later) {
  const box = await caches.open(KEEP), kept = await box.match(request, { ignoreSearch: true });
  const fresh = fetch(request).then((r) => { if (r.ok) later(box.put(request.url.split(/[?#]/)[0], r.clone())); return r; });
  if (!kept) return fresh;
  // A connection that hardly moves counts as none.
  const slow = new Promise((ok) => setTimeout(() => ok(kept), WAIT));
  return Promise.race([fresh.catch(() => kept), slow]);
}
