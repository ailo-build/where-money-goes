// What floats over the cells of a sheet we write: pictures, and charts that Excel can still edit.
import { escapeXml as esc, xmlHead } from '../xml.js';
import { boxXml } from './boxes.js';
import { colName, colIndex, widthOf } from './model.js';

const EMU = 12700, NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main', NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart', NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', NS_X = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
export const extOf = (type) => ({ 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' })[type];
const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.slice(1).toUpperCase() : '4472C4'), fill = (c) => `<a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill>`;

/** "Ventas.$B$2:.$B$7" as "'Ventas'!$B$2:$B$7", when that sheet is in the book. */
export function cellsOf(address, names) {
  const m = /^\$?(?:'((?:[^']|'')+)'|([^'.!:]+))\.\$?([A-Z]{1,3})\$?(\d+)(?::(?:[^:]*\.)?\$?([A-Z]{1,3})\$?(\d+))?$/.exec(String(address || '').trim()), name = m && (m[1]?.replace(/''/g, "'") ?? m[2]);
  if (!name || !names.has(name)) return '';
  const at = (c, r) => `$${colName(colIndex(c))}$${r}`;
  return `'${name.replace(/'/g, "''")}'!${at(m[3], m[4])}${m[5] ? `:${at(m[5], m[6])}` : ''}`;
}

export function chartXml(c, names = new Set()) {
  const pie = c.kind === 'pie', dots = c.kind === 'dots', kinds = pie ? ['pie'] : [...new Set(c.series.map((s) => s.kind || c.kind))];
  const list = (tag, values, ref, text) => {
    const pts = values.map((v, i) => (text ? `<c:pt idx="${i}"><c:v>${esc(String(v ?? ''))}</c:v></c:pt>` : Number.isFinite(v) ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : '')).join(''), k = text ? 'str' : 'num', all = `${text ? '' : `<c:formatCode>${esc(c.format || 'General')}</c:formatCode>`}<c:ptCount val="${values.length}"/>${pts}`, f = cellsOf(ref, names);
    return `<c:${tag}>${f ? `<c:${k}Ref><c:f>${esc(f)}</c:f><c:${k}Cache>${all}</c:${k}Cache></c:${k}Ref>` : `<c:${k}Lit>${all}</c:${k}Lit>`}</c:${tag}>`;
  };
  const numbers = c.labels.map(Number), across = c.across && kinds.every((k) => k === 'bar');
  const beside = !pie && !across && c.series.some((s) => s.second) && c.series.some((s) => !s.second);
  const group = (kind, second) => {
    const ser = c.series.map((s, i) => {
      if (!pie && ((s.kind || c.kind) !== kind || (beside && !!s.second !== second))) return '';
      const look = kind === 'line' || (kind === 'radar' && !s.filled) ? `<c:spPr><a:ln w="28575">${fill(s.color)}</a:ln></c:spPr><c:marker><c:symbol val="${kind === 'line' && s.marks ? 'circle' : 'none'}"/>${kind === 'line' && s.marks ? `<c:size val="5"/><c:spPr>${fill(s.color)}</c:spPr>` : ''}</c:marker>` : kind === 'dots' ? `<c:spPr><a:ln w="19050">${s.linked ? fill(s.color) : '<a:noFill/>'}</a:ln></c:spPr><c:marker>${s.linked && s.marks === false ? '<c:symbol val="none"/>' : `<c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill(s.color)}</c:spPr>`}</c:marker>` : `<c:spPr>${fill(s.color)}</c:spPr>${kind === 'bar' ? '<c:invertIfNegative val="0"/>' : ''}`;
      const own = (s.colors || []).map((k, n) => (k ? `<c:dPt><c:idx val="${n}"/>${kind === 'bar' ? '<c:invertIfNegative val="0"/>' : ''}<c:bubble3D val="0"/><c:spPr>${fill(k)}</c:spPr></c:dPt>` : '')).join('');
      const name = s.name ? `<c:tx>${cellsOf(s.nameAt, names) ? `<c:strRef><c:f>${esc(cellsOf(s.nameAt, names))}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(s.name)}</c:v></c:pt></c:strCache></c:strRef>` : `<c:v>${esc(s.name)}</c:v>`}</c:tx>` : '';
      const says = c.says ? `<c:dLbls><c:showLegendKey val="0"/><c:showVal val="${c.parts ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${c.parts ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : '';
      const xs = s.at || numbers, data = dots ? `${s.at || numbers.every(Number.isFinite) ? list('xVal', xs, c.labelsAt) : ''}${list('yVal', s.values, s.valuesAt)}<c:smooth val="${s.curved ? 1 : 0}"/>` : `${list('cat', c.labels, c.labelsAt, true)}${list('val', s.values, s.valuesAt)}${kind === 'line' ? `<c:smooth val="${s.curved ? 1 : 0}"/>` : ''}`;
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name}${look}${own}${says}${data}</c:ser>`;
    }).join('');
    if (!ser) return '';
    const piled = c.stacked === 'all' ? 'percentStacked' : c.stacked ? 'stacked' : '', axes = second ? '<c:axId val="333"/><c:axId val="444"/>' : '<c:axId val="111"/><c:axId val="222"/>';
    if (kind === 'pie') return c.hole ? `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="${Math.round(Math.max(0.1, Math.min(0.9, c.hole)) * 100)}"/></c:doughnutChart>` : `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`;
    if (kind === 'dots') return `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${axes}</c:scatterChart>`;
    if (kind === 'radar') return `<c:radarChart><c:radarStyle val="${c.series.some((s) => s.filled) ? 'filled' : 'marker'}"/><c:varyColors val="0"/>${ser}${axes}</c:radarChart>`;
    if (kind === 'bar') return `<c:barChart><c:barDir val="${across ? 'bar' : 'col'}"/><c:grouping val="${piled || 'clustered'}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="${Math.round(Math.max(0, Math.min(5, c.gap ?? 1.5)) * 100)}"/>${piled ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>`;
    return `<c:${kind}Chart><c:grouping val="${piled || 'standard'}"/><c:varyColors val="0"/>${ser}${kind === 'line' ? '<c:marker val="1"/>' : ''}${axes}</c:${kind}Chart>`;
  };
  const grey = '<a:ln w="9525"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln>';
  // What was set by hand on an axis goes with it: its limits, its title and that it is not seen.
  const limits = (a) => `<c:scaling><c:orientation val="minMax"/>${['max', 'min'].map((k) => (Number.isFinite(a?.[k]) ? `<c:${k} val="${a[k]}"/>` : '')).join('')}</c:scaling><c:delete val="${a?.off ? 1 : 0}"/>`;
  const called = (a) => (a?.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:rPr sz="1000"/><a:t>${esc(a.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : ''), ticks = '<c:majorTickMark val="none"/><c:minorTickMark val="none"/>';
  const val = (id, other, pos, a) => `<c:valAx><c:axId val="${id}"/>${limits(a)}<c:axPos val="${pos}"/>${id === 222 && a?.grid !== false ? `<c:majorGridlines><c:spPr>${grey}</c:spPr></c:majorGridlines>` : ''}${called(a)}<c:numFmt formatCode="${c.stacked === 'all' ? '0%' : esc(a?.format || (id === 222 && c.format) || 'General')}" sourceLinked="0"/>${ticks}<c:tickLblPos val="nextTo"/><c:crossAx val="${other}"/><c:crosses val="${id === 444 ? 'max' : 'autoZero'}"/>${a?.step > 0 ? `<c:majorUnit val="${a.step}"/>` : ''}</c:valAx>`;
  const cat = (id, other, pos, a) => `<c:catAx><c:axId val="${id}"/>${limits({ off: a?.off })}<c:axPos val="${pos}"/>${called(a)}<c:numFmt formatCode="General" sourceLinked="0"/>${ticks}<c:tickLblPos val="low"/><c:crossAx val="${other}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const axes = pie ? '' : `${dots ? val(111, 222, 'b', c.under) : cat(111, 222, across ? 'l' : 'b', c.under)}${val(222, 111, across ? 'b' : 'l', c.axis)}`;
  const more = !beside ? '' : `${dots ? val(333, 444, 'b', { off: true }) : cat(333, 444, 'b', { off: true })}${val(444, 333, 'r', c.axis2)}`;
  const title = c.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:rPr sz="1400"/><a:t>${esc(c.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : '', order = ['area', 'bar', 'line', 'dots', 'radar', 'pie'];
  return `${xmlHead}<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="${title ? 0 : 1}"/><c:plotArea><c:layout/>${order.filter((k) => kinds.includes(k)).map((k) => group(k, false) + (beside ? group(k, true) : '')).join('')}${axes}${more}</c:plotArea>${c.legend ? `<c:legend><c:legendPos val="${/^(l|r|t|b|tr)$/.test(c.legend) ? c.legend : 'r'}"/><c:overlay val="0"/></c:legend>` : ''}<c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

/** The files of all that floats in a book, and what each sheet must say to have it. */
export function xlsxFloats(sheets) {
  const files = {}, types = new Map(), tags = [], names = new Set(sheets.map((s) => s.name));
  let pics = 0, charts = 0;
  sheets.forEach((s, i) => {
    const links = [], items = [], inside = (n) => Math.max(0, Math.round((n || 0) * EMU));
    for (const e of (s.extras || []).slice(0, 500)) {
      const id = links.length + 1, w = Math.round(e.width * EMU), h = Math.round(e.height * EMU), ext = e.t === 'img' && extOf(e.image.type);
      if (!(w > 0 && h > 0)) continue;
      let what;
      if (ext) {
        const path = `media/image${++pics}.${ext}`;
        files[`xl/${path}`] = e.image.bytes; types.set(ext, `<Default Extension="${ext}" ContentType="${e.image.type}"/>`);
        links.push(`<Relationship Id="rId${id}" Type="${NS_R}/image" Target="../${path}"/>`);
        what = `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id + 1}" name="Imagen ${id}"${e.alt ? ` descr="${esc(e.alt)}"` : ''}/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/>${e.crop ? `<a:srcRect ${['l', 't', 'r', 'b'].map((k, n) => `${k}="${Math.round(e.crop[n] * 1e5)}"`).join(' ')}/>` : ''}<a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`;
      } else if (e.t === 'chart') {
        const path = `charts/chart${++charts}.xml`;
        files[`xl/${path}`] = chartXml(e.chart, names); types.set(path, `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        links.push(`<Relationship Id="rId${id}" Type="${NS_R}/chart" Target="../${path}"/>`);
        what = `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id + 1}" name="Gráfica ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" r:id="rId${id}"/></a:graphicData></a:graphic></xdr:graphicFrame>`;
      } else if (e.t === 'box') { links.push(''); what = boxXml(e, id, w, h); } else continue;
      items.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${e.col ?? (s.rows.length ? widthOf(s) + 1 : 0)}</xdr:col><xdr:colOff>${inside(e.dx)}</xdr:colOff><xdr:row>${e.row || 0}</xdr:row><xdr:rowOff>${inside(e.dy)}</xdr:rowOff></xdr:from><xdr:ext cx="${w}" cy="${h}"/>${what}<xdr:clientData/></xdr:oneCellAnchor>`);
    }
    if (!items.length) return;
    const at = `drawing${i + 1}.xml`;
    files[`xl/drawings/${at}`] = `${xmlHead}<xdr:wsDr xmlns:xdr="${NS_X}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">${items.join('')}</xdr:wsDr>`;
    files[`xl/drawings/_rels/${at}.rels`] = `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links.join('')}</Relationships>`;
    files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/drawing" Target="../drawings/${at}"/></Relationships>`;
    types.set(at, `<Override PartName="/xl/drawings/${at}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
    tags[i] = `<drawing xmlns:r="${NS_R}" r:id="rId1"/>`;
  });
  const all = [...types.values()];
  return { files, tags, types: [...all.filter((t) => t.startsWith('<Default')), ...all.filter((t) => t.startsWith('<Override'))] };
}
