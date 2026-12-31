// Type and size of an image from its first bytes, without decoding it.
export function imageInfo(b) {
  const u16 = (i) => (b[i] << 8) | b[i + 1], l16 = (i) => b[i] | (b[i + 1] << 8), u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const str = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length < 16) return null;
  if (u32(0) === 0x89504e47) return { type: 'image/png', width: u32(16), height: u32(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'image/jpeg', height: u16(i + 5), width: u16(i + 7), channels: b[i + 9] };
      if (m === 0xff || (m >= 0xd0 && m <= 0xd9) || m === 1) { i += m === 0xff ? 1 : 2; continue; }
      i += 2 + u16(i + 2);
    }
    return { type: 'image/jpeg', width: 0, height: 0 };
  }
  if (str(0, 4) === 'GIF8') return { type: 'image/gif', width: l16(6), height: l16(8) };
  if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') {
    const k = str(12, 4);
    if (k === 'VP8X') return { type: 'image/webp', width: 1 + b[24] + (b[25] << 8) + (b[26] << 16), height: 1 + b[27] + (b[28] << 8) + (b[29] << 16) };
    if (k === 'VP8L') { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { type: 'image/webp', width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 }; }
    return { type: 'image/webp', width: l16(26) & 0x3fff, height: l16(28) & 0x3fff };
  }
  if (str(0, 2) === 'BM') return { type: 'image/bmp', width: l16(18) | (l16(20) << 16), height: Math.abs(l16(22) | (l16(24) << 16)) };
  return null;
}

/** EXIF orientation of a JPEG (1 to 8). */
export function jpegOrientation(b) {
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m === 0xe1 && String.fromCharCode(...b.subarray(i + 4, i + 8)) === 'Exif') {
      const o = i + 10, le = b[o] === 0x49;
      const g16 = (k) => (le ? b[k] | (b[k + 1] << 8) : (b[k] << 8) | b[k + 1]);
      const g32 = (k) => (le ? g16(k) | (g16(k + 2) << 16) : (g16(k) << 16) | g16(k + 2));
      const d = o + g32(o + 4);
      for (let k = 0; k < g16(d); k++) if (g16(d + 2 + k * 12) === 0x112) return g16(d + 10 + k * 12) || 1;
    }
    if (m === 0xda) break;
    i += 2 + len;
  }
  return 1;
}
