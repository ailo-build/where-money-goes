// The charts of OpenDocument, from the numbers that they keep inside. For their shape, see read-chart.js.
import { els, el1, attr, find, textOf } from '../xml.js';

const COLORS = ['#004586', '#ff420e', '#ffd320', '#579d1c', '#7e0021', '#83caff', '#314004', '#aecf00', '#4b1f6f', '#ff950e', '#c5000b', '#0084d1'];
const KINDS = { bar: 'bar', line: 'line', area: 'area', circle: 'pie', ring: 'pie', scatter: 'dots', bubble: 'dots', radar: 'radar', 'filled-radar': 'radar' };
const letters = (s) => [...s].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;

export function readOdfChart(root) {
  const chart = find(root, 'chart').find((c) => attr(c, 'class')), kindOf = (el) => KINDS[(attr(el, 'class') || '').replace(/^.*:/, '')], area = el1(chart, 'plot-area'), base = kindOf(chart);
  if (!base || !area) return null;
  const styles = new Map(find(root, 'style').map((s) => [attr(s, 'name'), s])), has = (el, part, key) => attr(el1(styles.get(attr(el, 'style-name')), `${part}-properties`), key);
  const cells = [], cols = { n: 0 };
  for (const r of find(el1(chart, 'table'), 'table-row')) { const row = []; for (const c of els(r).filter((k) => /table-cell$/.test(k.name))) for (let k = Math.min(200, Number(attr(c, 'number-columns-repeated')) || 1); k > 0; k--) row.push({ v: attr(c, 'value') != null ? Number(attr(c, 'value')) : NaN, t: els(c, 'p').map(textOf).join(' ') }); cells.push(row); cols.n = Math.max(cols.n, row.length); if (cells.length > 5000) break; }
  /** The cells that an address names: "local-table.$B$2:.$B$5" */
  const range = (at) => {
    const m = /\$?([A-Z]{1,3})\$?(\d+)(?::[^$A-Z]*(?:[^.]*\.)?\$?([A-Z]{1,3})\$?(\d+))?\s*$/.exec(String(at || '').split(' ')[0]);
    if (!m) return [];
    const [x0, y0, x1, y1] = [letters(m[1]), m[2] - 1, letters(m[3] || m[1]), (m[4] || m[2]) - 1], out = [];
    for (let y = y0; y <= Math.min(y1, y0 + 5000); y++) for (let x = x0; x <= Math.min(x1, x0 + 200); x++) out.push(cells[y]?.[x] || { v: NaN, t: '' });
    return out;
  };
  const inside = (el) => /local-table/.test(attr(el, 'values-cell-range-address') || '');
  const list = els(area, 'series'), axes = els(area, 'axis'), names = find(area, 'categories')[0];
  // Those that point to a sheet outside keep a copy here, one column each.
  const series = list.map((s, i) => {
    const kind = kindOf(s) || base, values = (inside(s) || cells.length < 2 ? range(attr(s, 'values-cell-range-address')) : cells.slice(1).map((r) => r[i + 1] || { v: NaN })).map((c) => c.v), color = (el) => (/line|radar/.test(kind) && has(el, 'graphic', 'stroke') !== 'none' ? has(el, 'graphic', 'stroke-color') : null) || has(el, 'graphic', 'fill-color') || has(el, 'graphic', 'stroke-color');
    const own = [], name = inside(s) || cells.length < 2 ? range(attr(s, 'label-cell-address'))[0]?.t : cells[0]?.[i + 1]?.t;
    for (const p of els(s, 'data-point')) for (let k = Math.min(5000, Number(attr(p, 'repeated')) || 1); k > 0; k--) own.push(attr(p, 'style-name') ? color(p) : undefined);
    return { ...(/spline/.test(has(area, 'chart', 'interpolation') || has(s, 'chart', 'interpolation') || '') ? { curved: true } : {}), name: name || '', values, color: color(s) || COLORS[i % 12], ...(inside(s) ? {} : { valuesAt: attr(s, 'values-cell-range-address'), nameAt: attr(s, 'label-cell-address') }), colors: kind === 'pie' ? values.map((_, k) => own[k] || COLORS[k % 12]) : own.some(Boolean) ? own : undefined, kind };
  });
  if (!series.some((s) => s.values.some(Number.isFinite))) return null;
  const n = Math.max(...series.map((s) => s.values.length)), said = names ? range(attr(names, 'cell-range-address')) : [], from = said.length ? said : cells.slice(1).map((r) => r[0] || { t: '' }), title = el1(chart, 'title'), legend = el1(chart, 'legend');
  const shows = [area, ...list].map((s) => has(s, 'chart', 'data-label-number')).filter((v) => v && v !== 'none'), size = [legend, ...axes].map((k) => parseFloat(has(k || { attrs: {}, kids: [] }, 'text', 'font-size'))).find((v) => v > 0);
  return {
    ink: [legend, ...axes].map((k) => k && has(k, 'text', 'color')).find(Boolean), size: size || 10, kind: base, title: title ? find(title, 'p').map(textOf).join(' ').trim() : '', labels: Array.from({ length: n }, (_, i) => from[i]?.t || String(i + 1)), series,
    ...(/local-table/.test(attr(names, 'cell-range-address') || 'local-table') ? {} : { labelsAt: attr(names, 'cell-range-address') }),
    gap: Number(axes.map((a) => has(a, 'chart', 'gap-width')).find((v) => v != null) ?? 100) / 100, across: has(area, 'chart', 'vertical') === 'true', stacked: has(area, 'chart', 'percentage') === 'true' ? 'all' : has(area, 'chart', 'stacked') === 'true' ? 'sum' : undefined, hole: /ring/.test(attr(chart, 'class')) ? 0.5 : 0,
    legend: legend ? { bottom: 'b', top: 't', start: 'l', end: 'r' }[attr(legend, 'legend-position')] || 'r' : '', says: shows.length > 0, parts: shows.some((v) => /percentage/.test(v)), format: '',
  };
}
