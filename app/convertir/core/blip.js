// The pictures of the old Office files (.ppt and .xls), as [MS-ODRAW] keeps them.
import { imageInfo } from './image-info.js';
import { officeDrawing } from './metafile.js';

/** The picture whose record starts at `at`: as it is, or drawn again when it is a list of strokes. */
export function blipAt(b, at) {
  if (at + 8 > b.length) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), type = d.getUint16(at + 2, true), end = Math.min(b.length, at + 8 + d.getUint32(at + 4, true));
  if (type === 0xf01a || type === 0xf01b) return officeDrawing(b.subarray(at + 24, end)) || officeDrawing(b.subarray(at + 40, end));
  if (![0xf01d, 0xf01e, 0xf01f, 0xf029, 0xf02a].includes(type)) return null;
  // One or two marks of 16 bytes, and one more byte, go before the picture.
  for (const skip of [17, 33]) {
    let data = b.subarray(at + 8 + skip, end);
    if (type === 0xf01f) data = withHeader(data);
    const info = data && imageInfo(data);
    if (info) return { bytes: data.slice(), ...info };
  }
  return null;
}

/** A picture of Windows without the start of its file: put it back. */
function withHeader(d) {
  if (d.length < 40) return null;
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), head = v.getUint32(0, true), bits = v.getUint16(14, true), colors = v.getUint32(32, true) || (bits <= 8 ? 1 << bits : 0);
  if (head < 40 || head > 200) return null;
  const out = new Uint8Array(14 + d.length), o = new DataView(out.buffer);
  out.set([0x42, 0x4d]); o.setUint32(2, out.length, true); o.setUint32(10, 14 + head + colors * 4 + (head === 40 && v.getUint32(16, true) === 3 ? 12 : 0), true); out.set(d, 14);
  return out;
}
