// The old Office files (.doc, .xls, .ppt) are a small disk inside a file: sectors, chains and names.
import { Fail } from './fail.js';

/** { name: () => bytes } of the root folder. */
export function readOle(b) {
  if (b.length < 1024 || b[0] !== 0xd0 || b[1] !== 0xcf) throw new Fail('DAMAGED');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), size = 1 << v.getUint16(30, true), mini = 1 << v.getUint16(32, true), cut = v.getUint32(56, true);
  if (size < 512 || size > 4096 || mini !== 64) throw new Fail('DAMAGED');
  const most = Math.ceil(b.length / size), sector = (i) => b.subarray((i + 1) * size, (i + 2) * size), int = (part, i) => (part.length >= i * 4 + 4 ? (part[i * 4] | (part[i * 4 + 1] << 8) | (part[i * 4 + 2] << 16) | (part[i * 4 + 3] << 24)) >>> 0 : 0xffffffff);
  const own = [];
  for (let i = 0; i < 109; i++) own.push(v.getUint32(76 + i * 4, true));
  for (let next = v.getUint32(68, true), n = 0; next < most && n < most; n++) { const s = sector(next); for (let i = 0; i < size / 4 - 1; i++) own.push(int(s, i)); next = int(s, size / 4 - 1); }
  const fat = own.filter((i) => i < most).slice(0, most).map(sector), after = (i) => { const s = fat[Math.floor(i / (size / 4))]; return s ? int(s, i % (size / 4)) : 0xffffffff; };
  const join = (parts, long) => { const out = new Uint8Array(Math.min(long ?? Infinity, parts.reduce((a, p) => a + p.length, 0))); let at = 0; for (const p of parts) { if (at >= out.length) break; const k = p.subarray(0, out.length - at); out.set(k, at); at += k.length; } return out; };
  const chain = (i, long) => { const parts = []; for (let n = 0; i < most && n < most; n++, i = after(i)) parts.push(sector(i)); return join(parts, long); };
  const dir = chain(v.getUint32(48, true)), d = new DataView(dir.buffer), files = {};
  let small = null, smallFat = null;
  for (let at = 0; at + 128 <= dir.length; at += 128) {
    const kind = dir[at + 66], long = Math.min(64, d.getUint16(at + 64, true)), start = d.getUint32(at + 116, true), bytes = d.getUint32(at + 120, true);
    const name = new TextDecoder('utf-16le').decode(dir.subarray(at, at + Math.max(0, long - 2)));
    if (kind === 5) small = () => chain(start, bytes);
    if (kind !== 2 || files[name]) continue;
    files[name] = () => {
      if (bytes >= cut) return chain(start, bytes);
      if (typeof small === 'function') { small = small(); smallFat = chain(v.getUint32(60, true)); }
      const parts = [], end = small ? small.length / mini : 0;
      for (let i = start, n = 0; i < end && n < end; n++, i = int(smallFat, i)) parts.push(small.subarray(i * mini, (i + 1) * mini));
      return join(parts, bytes);
    };
  }
  return files;
}
/** What an old Office file is, by the names inside: 'xls', 'doc', 'ppt', or null. `b` can be only its beginning. */
export function kindOfOle(b) {
  const wide = (s) => [...s].flatMap((c) => [c.charCodeAt(0), 0]), at = (o, k) => k.every((c, i) => b[o + i] === c) && b[o + k.length] === 0;
  const names = [['Workbook', 'xls'], ['Book', 'xls'], ['WordDocument', 'doc'], ['PowerPoint Document', 'ppt'], ['EncryptedPackage', 'locked']].map(([n, id]) => [wide(n), id]);
  for (let o = 512; o + 128 <= b.length; o += 128) for (const [k, id] of names) if (at(o, k)) return id;
  return null;
}
