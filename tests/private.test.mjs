// The page asks for nothing outside this folder, and everything it asks for is here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const own = walk(join(root, 'app')).filter((f) => /\.(m?js|css)$/.test(f) && !/[\\/]vendor[\\/]/.test(f));
const pages = walk(root).filter((f) => f.endsWith('.html') && !/node_modules/.test(f));

// The ones let through are names that office files carry inside, or links that only a person opens.
test('our code names no address outside this folder and sends nothing', () => {
  assert.ok(own.length > 5);
  for (const f of own) {
    const s = readFileSync(f, 'utf8'), name = relative(root, f);
    assert.doesNotMatch(s, /https?:\/\/(?!www\.w3\.org|schemas\.openxmlformats\.org|purl\.org|github\.com|127\.0\.0\.1|x['/])/, name);
    assert.doesNotMatch(s, /sendBeacon|XMLHttpRequest|new WebSocket/, name);
  }
});
test('every module, style and font it asks for is here', () => {
  for (const f of own) for (const [, a, b, c] of readFileSync(f, 'utf8').matchAll(/(?:from |import |import\()'([^'$]+)'|new URL\('([^'$]+)', import\.meta|url\("?([^")]+)"?\)/g)) {
    const to = a || b || c; if (/^(data:|#|node:)/.test(to) || /^[a-z]+$/.test(to)) continue;
    assert.match(to, /^\.\.?\//, `${relative(root, f)} asks for ${to}: with a path from the start, a copy in a folder of a site breaks`);
    assert.ok(existsSync(join(dirname(f), to)), `${relative(root, f)} asks for ${to}`);
  }
});
test('each page is closed to other sites, and its files are here', () => {
  assert.ok(pages.length);
  for (const f of pages) {
    const s = readFileSync(f, 'utf8'); assert.match(s, /Content-Security-Policy" content="default-src 'none'/);
    for (const [, to] of s.matchAll(/(?:src|href)="([^"#]+)"/g)) { assert.doesNotMatch(to, /^(https?:|\/)/, to); if (!/^data:/.test(to)) assert.ok(existsSync(join(dirname(f), to)), to); }
  }
});
// A page with no picture of its own arrives in a chat as a bare link.
test('each page has a title, a line and a picture to show when someone sends it', () => {
  for (const f of pages) {
    const s = readFileSync(f, 'utf8'), name = relative(root, f), og = (k) => new RegExp(`<meta property="og:${k}" content="([^"]+)">`).exec(s)?.[1];
    for (const k of ['title', 'description', 'image:alt']) assert.ok(og(k), `${name}: og:${k}`);
    const at = /^https:\/\/.+\/(docs\/.+\.jpg)$/.exec(og('image') || ''); assert.ok(at, `${name}: og:image, with its full address`);
    const b = readFileSync(join(root, at[1])); assert.ok(b.length < 300000, 'WhatsApp leaves out a heavy picture');
    let i = 2; while (b[i] === 0xff && ![0xc0, 0xc1, 0xc2].includes(b[i + 1])) i += 2 + b.readUInt16BE(i + 2);
    assert.deepEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [Number(og('image:width')), Number(og('image:height'))], 'its size');
  }
});
