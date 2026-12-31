// ZIP on top of fflate (MIT), with limits so a small file can't fill the memory.
import { Deflate, unzipSync, unzlibSync, zlibSync, gunzipSync, strToU8, strFromU8 } from '../../taller/vendor/fflate.js';
import { Fail } from './fail.js';

const MAX_FILE = 300 * 1024 * 1024;
const MAX_TOTAL = 900 * 1024 * 1024;

export function unzip(bytes) {
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter(f) {
        total += f.originalSize;
        if (f.originalSize > MAX_FILE || total > MAX_TOTAL) throw new Fail('TOO_BIG');
        return !f.name.endsWith('/');
      },
    });
  } catch (err) {
    if (err instanceof Fail) throw err;
    throw new Fail('DAMAGED');
  }
}

/** Squeezed bytes that aren't a ZIP, when their real size is known: never more than that. */
export const inflate = (bytes, long) => unzlibSync(bytes, { out: new Uint8Array(Math.min(long, MAX_FILE / 3)) });
export function gunzip(bytes) {
  const n = bytes.length, long = (bytes[n - 4] | (bytes[n - 3] << 8) | (bytes[n - 2] << 16) | (bytes[n - 1] << 24)) >>> 0;
  return gunzipSync(bytes, { out: new Uint8Array(Math.min(long, MAX_FILE / 3)) });
}

/** Dots with their transparency (each row with a 0 before) as a PNG. */
export function png(rows, width, height) {
  const part = (name, data) => {
    const out = new Uint8Array(data.length + 12), v = new DataView(out.buffer);
    v.setUint32(0, data.length); out.set(strToU8(name), 4); out.set(data, 8);
    let c = ~0;
    for (let i = 4; i < data.length + 8; i++) { c ^= out[i]; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; }
    v.setUint32(data.length + 8, ~c >>> 0);
    return out;
  };
  const head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, width); v.setUint32(4, height); head.set([8, 6], 8);
  const all = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), part('IHDR', head), part('IDAT', zlibSync(rows)), part('IEND', new Uint8Array())], out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  all.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
const PART = 1 << 18;

/** entries: { 'path': Uint8Array | string }. The first can be stored raw (EPUB needs it). */
export function zip(entries, o) { const work = zipSteps(entries, o); for (;;) { const { done, value } = work.next(); if (done) return value; } }
/** The same, a part at a time: whoever calls it can let the screen breathe in between. */
export function* zipSteps(entries, { store = [] } = {}) {
  const all = [], name8 = new TextEncoder();
  let size = 22;
  for (const [name, data] of Object.entries(entries)) {
    yield;
    const bytes = typeof data === 'string' ? name8.encode(data) : data, path = name8.encode(name);
    const packed = store.includes(name) || /\.(png|jpe?g|webp|avif|gif|zip|docx|xlsx|epub|mp[34]|m4a|webm|ogg)$/i.test(name);
    const chunks = [], squeeze = packed || !bytes.length ? null : new Deflate({ level: bytes.length > 3e6 ? 3 : 6 }, (c) => chunks.push(c));
    let crc = -1;
    for (let at = 0; at < bytes.length; at += PART) {
      const end = Math.min(bytes.length, at + PART);
      for (let i = at; i < end; i++) crc = CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
      squeeze?.push(bytes.subarray(at, end), end === bytes.length);
      yield;
    }
    if (!squeeze) chunks.push(bytes);
    const long = chunks.reduce((a, c) => a + c.length, 0);
    all.push({ path, chunks, long, full: bytes.length, crc: ~crc >>> 0, how: squeeze ? 8 : 0 });
    size += 76 + path.length * 2 + long;
  }
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  /** What the two headers of a file share, from its version to the length of its name. */
  const about = (at, f) => { [20, 2048, f.how, 0, 0x5021].forEach((n, i) => v.setUint16(at + i * 2, n, true)); [f.crc, f.long, f.full].forEach((n, i) => v.setUint32(at + 10 + i * 4, n, true)); v.setUint16(at + 22, f.path.length, true); };
  let at = 0;
  for (const f of all) {
    f.at = at;
    v.setUint32(at, 0x04034b50, true); about(at + 4, f); out.set(f.path, at + 30);
    at += 30 + f.path.length;
    for (const c of f.chunks) { out.set(c, at); at += c.length; }
  }
  const from = at;
  for (const f of all) { v.setUint32(at, 0x02014b50, true); v.setUint16(at + 4, 20, true); about(at + 6, f); v.setUint32(at + 42, f.at, true); out.set(f.path, at + 46); at += 46 + f.path.length; }
  v.setUint32(at, 0x06054b50, true); v.setUint16(at + 8, all.length, true); v.setUint16(at + 10, all.length, true); v.setUint32(at + 12, at - from, true); v.setUint32(at + 16, from, true);
  return out;
}

/** Give repeated names a number: photo.png, photo-2.png ... */
export function uniqueNames(files) {
  const used = new Set();
  return files.map((f) => {
    let name = f.name;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = f.name.replace(/(\.[^.]*)?$/, (ext) => `-${i}${ext || ''}`);
    used.add(name.toLowerCase());
    return { ...f, name };
  });
}
export { strToU8, strFromU8 };
