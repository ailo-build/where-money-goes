// The letters of a file and ours. We carry one family without feet and one with them; here, how much bigger or
// smaller ours have to be to fill the same line, and how tall a line is with the letters of the file.
import { isSerif } from './model.js';

// name, size without and with bold, height of the line, part of it under the letters
const FACES = [
  [/calibri|carlito/i, 0.9, 0.862, 1.221, 0.25], [/aptos/i, 0.95, 0.94, 1.28, 0.27], [/cambria|caladea/i, 1.007, 1.045, 1.172, 0.222],
  [/arial narrow|liberation sans narrow|condensed/i, 0.82, 0.82, 1.149, 0.212], [/arial black/i, 1.12, 1.18, 1.41, 0.31], [/impact|haettenschweiler|bebas|oswald/i, 0.82, 0.86, 1.22, 0.21],
  [/segoe/i, 0.98, 1, 1.33, 0.251], [/tahoma/i, 0.97, 1.05, 1.207, 0.207], [/verdana/i, 1.13, 1.2, 1.215, 0.21], [/trebuchet/i, 0.98, 0.99, 1.161, 0.222],
  [/century gothic|avant ?garde|futura/i, 1.05, 1.04, 1.2, 0.22], [/gill sans/i, 0.9, 0.95, 1.15, 0.23], [/candara|corbel/i, 0.92, 0.92, 1.22, 0.26], [/comic/i, 1.03, 1.06, 1.394, 0.291],
  [/open sans|noto sans/i, 1.03, 1.05, 1.362, 0.293], [/roboto/i, 0.98, 0.97, 1.172, 0.244], [/montserrat|poppins/i, 1.12, 1.13, 1.3, 0.25], [/lato/i, 0.96, 0.95, 1.2, 0.213],
  [/garamond/i, 0.96, 0.98, 1.125, 0.263], [/georgia/i, 1.11, 1.17, 1.136, 0.219], [/book antiqua|palatino/i, 1.08, 1.06, 1.25, 0.283], [/bookman|century/i, 1.1, 1.13, 1.2, 0.22], [/constantia/i, 1.05, 1.07, 1.22, 0.25],
];
const seen = new Map();
/** { serif, code, k: [plain, bold], lead, under } for the name of a letter. */
export function faceOf(name = '') {
  if (!seen.has(name)) {
    const f = FACES.find(([re]) => re.test(name)), serif = isSerif(name) && !/century gothic/i.test(name);
    seen.set(name, { serif: serif || undefined, code: /courier|consolas|mono|menlo/i.test(name) || undefined, k: f ? [f[1], f[2]] : [1, 1], lead: f ? f[3] : 1.149, under: f ? f[4] : 0.214 });
  }
  return seen.get(name);
}
