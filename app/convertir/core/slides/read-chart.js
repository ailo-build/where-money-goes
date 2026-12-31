// The charts of a slide, from the numbers that they keep: bars, lines, areas, pies and points.
//
// chart { kind: 'bar'|'line'|'area'|'pie'|'dots'|'radar', title, labels, axis?, axis2?, under?: { min, max, off, grid, title, format },
//         series: [ { name, values, color, colors?: [], kind?, second?, marks?, linked?, at?: x of each point, sizes? } ], across?, stacked?: 'sum'|'all', hole?, legend?, says?, format? }
import { els, el1, attr, find, nameOf } from '../xml.js';
import { shownText } from '../sheet/model.js';

const KINDS = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'pie', ofPieChart: 'pie', scatterChart: 'dots', bubbleChart: 'dots', radarChart: 'radar' };
export function readChart(root, paint, theme, textOf, usual = 18) {
  const chart = el1(root, 'chart'), area = el1(chart, 'plotArea'), plots = els(area).filter((k) => KINDS[nameOf(k)]);
  if (!plots.length) return null;
  const accent = (i) => paint.color({ name: 'x', attrs: {}, kids: [{ name: 'schemeClr', attrs: { val: `accent${(i % 6) + 1}` }, kids: [] }] })?.color || '#4472c4';
  const points = (el, asText) => {
    const cache = find(el, asText ? 'strCache' : 'numCache')[0] || find(el, 'numCache')[0] || find(el, 'strLit')[0] || find(el, 'numLit')[0] || find(el, 'lvl')[0];
    const out = [], code = textOf(el1(cache, 'formatCode'));
    for (const p of els(cache, 'pt')) { const v = textOf(el1(p, 'v')), at = Number(attr(p, 'idx')) || 0; if (at >= 0 && at < 5000) out[at] = asText ? (code && code !== 'General' && Number.isFinite(Number(v)) && v !== '' ? shownText({ v: Number(v), t: 'n', f: code }) : v) : Number(v); }
    return { out: Array.from(out), code };
  };
  // Each plot goes with one axis of values; a second one, at the other side, has its own scale.
  const axes = els(area, 'valAx'), idOf = (k) => attr(el1(k, 'axId'), 'val'), axisOf = (p) => els(p, 'axId').map((k) => axes.find((a) => idOf(a) === attr(k, 'val'))).filter(Boolean).at(-1), main = axisOf(plots[0]);
  const said = (el) => !!el && !/^(0|false)$/.test(attr(el, 'val') ?? '1');
  const off = (a) => said(el1(a, 'delete')) || attr(el1(a, 'tickLblPos'), 'val') === 'none', words = (a) => find(el1(a, 'title', 'tx'), 't').map(textOf).join('').trim();
  const axis = (a) => { if (!a) return undefined; const lim = (k) => { const v = attr(el1(a, 'scaling', k), 'val'); return v != null && Number.isFinite(Number(v)) ? Number(v) : undefined; }, code = attr(el1(a, 'numFmt'), 'formatCode'), linkedTo = attr(el1(a, 'numFmt'), 'sourceLinked'); return { min: lim('min'), max: lim('max'), step: Number(attr(el1(a, 'majorUnit'), 'val')) || undefined, off: off(a), grid: !!el1(a, 'majorGridlines'), title: words(a), ...(code && code !== 'General' && linkedTo !== '1' ? { format: code } : {}) }; };
  const series = [];
  let labels = [], format = '', format2 = '';
  for (const p of plots) for (const s of els(p, 'ser')) {
    const kind = KINDS[nameOf(p)], values = points(el1(s, 'val') || el1(s, 'yVal')), names = el1(s, 'cat') || el1(s, 'xVal');
    if (names) { const l = points(names, true).out; if (l.length > labels.length) labels = l; }
    // Each axis shows its numbers as those of its own series are.
    if (values.code && values.code !== 'General') { if (axisOf(p) === main) format ||= values.code; else format2 ||= values.code; }
    const at = kind === 'dots' ? points(names).out : null, sizes = nameOf(p) === 'bubbleChart' ? points(el1(s, 'bubbleSize')).out : null, style = attr(el1(p, 'scatterStyle'), 'val') || attr(el1(p, 'radarStyle'), 'val') || '', dot = attr(el1(s, 'marker', 'symbol'), 'val'), drawn = paint.fill(el1(s, 'spPr', 'ln'));
    // The marks and the lines that each one has, as the kind of chart and the series itself say.
    const marks = dot ? dot !== 'none' : kind === 'line' ? said(el1(p, 'marker')) : kind === 'radar' ? style === 'marker' : true, linked = kind === 'dots' && !sizes && drawn !== null && style !== 'marker';
    const i = series.length, sp = el1(s, 'spPr'), own = (/line|radar|dots/.test(kind) && !sizes ? paint.fill(el1(sp, 'ln')) : null) || paint.fill(sp), colors = [];
    for (const d of els(s, 'dPt')) { const f = paint.fill(el1(d, 'spPr')); if (f) colors[Number(attr(el1(d, 'idx'), 'val')) || 0] = f.color || f.stops?.[0].color; }
    const curved = said(el1(s, 'smooth'));
    series.push({ ...(axisOf(p) && axisOf(p) !== main && kind !== 'pie' ? { second: true } : {}), ...(curved ? { curved } : {}), name: find(el1(s, 'tx'), 'v').map(textOf)[0] || '', values: values.out, color: own?.color || own?.stops?.[0].color || accent(i), colors: kind === 'pie' ? values.out.map((_, k) => colors[k] || accent(k)) : colors.length ? colors : undefined, kind, ...(at && at.some(Number.isFinite) ? { at } : {}), ...(sizes ? { sizes } : {}), ...(marks ? { marks } : {}), ...(linked ? { linked } : {}), ...(kind === 'radar' && style === 'filled' ? { filled: true } : {}) });
  }
  if (!series.some((s) => s.values.some(Number.isFinite))) return null;
  const n = Math.max(...series.map((s) => s.values.length)), first = plots[0], group = attr(el1(first, 'grouping'), 'val'), title = el1(chart, 'title');
  labels = Array.from({ length: n }, (_, i) => labels[i] ?? String(i + 1));
  const says = plots.some((p) => [el1(p, 'dLbls'), ...els(p, 'ser').map((s) => el1(s, 'dLbls'))].some((d) => d && ['showVal', 'showPercent'].some((k) => attr(el1(d, k), 'val') === '1')));
  const parts = plots.some((p) => [el1(p, 'dLbls'), ...els(p, 'ser').map((s) => el1(s, 'dLbls'))].some((d) => attr(el1(d, 'showPercent'), 'val') === '1'));
  const sizes = [el1(root, 'txPr'), ...find(area, 'catAx'), ...find(area, 'valAx'), el1(chart, 'legend')].map((k) => Number(attr(find(k, 'defRPr')[0], 'sz')) / 100).filter((v) => v > 0);
  const inks = [el1(root, 'txPr'), ...find(area, 'catAx').map((k) => el1(k, 'txPr')), ...find(area, 'valAx').map((k) => el1(k, 'txPr')), el1(chart, 'legend', 'txPr'), el1(title, 'txPr') || el1(title, 'tx')].map((k) => (find(k, 'defRPr')[0] ? paint.fill(find(k, 'defRPr')[0]) : null)?.color).filter(Boolean);
  const beside = plots.map(axisOf).find((a) => a && a !== main), under = kindsUnder(area, main);
  return { ...(main ? { axis: axis(main) } : {}), ...(beside ? { axis2: { ...(format2 ? { format: format2 } : {}), ...axis(beside) } } : {}), ...(under ? { under: { off: off(under), title: words(under), ...(nameOf(under) === 'valAx' ? { min: axis(under).min, max: axis(under).max } : {}) } } : {}), ink: inks[0], size: sizes[0] || usual, kind: KINDS[nameOf(first)], title: title ? find(title, 't').map(textOf).join('') || (series.length === 1 ? series[0].name : '') : series.length === 1 && attr(el1(chart, 'autoTitleDeleted'), 'val') !== '1' ? series[0].name : '', labels, series, gap: Number(attr(el1(first, 'gapWidth'), 'val') ?? 150) / 100, across: attr(el1(first, 'barDir'), 'val') === 'bar', stacked: group === 'stacked' ? 'sum' : group === 'percentStacked' ? 'all' : undefined, hole: nameOf(first) === 'doughnutChart' ? (Number(attr(el1(first, 'holeSize'), 'val')) || 50) / 100 : 0, legend: el1(chart, 'legend') ? attr(el1(chart, 'legend', 'legendPos'), 'val') || 'r' : '', says, parts, format };
}
/** The axis with the names, or the other one of numbers in a chart of points. */
const kindsUnder = (area, main) => els(area).find((k) => /^(cat|date|ser)Ax$/.test(nameOf(k))) || els(area, 'valAx').find((k) => k !== main);
