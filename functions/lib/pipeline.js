/**
 * Vector Atlas data pipelines: source -> mapping -> duty exposure -> trade graph.
 *
 * A pipeline spec (JSON, stored per pipeline):
 *   {
 *     source:   { kind: 'upload' } | { kind: 'feed', feed: 'federal-register' | 'border' },
 *     mapping:  { hts, origin, value, mode, crossing, pickup, delivery, quantity, reference, date }  // column names
 *     defaults: { origin, mode, usmca },
 *     schedule: 'manual' | 'daily'
 *   }
 * Every node and link a run writes carries that run's id, so each fact traces back to the
 * pipeline, input version and run that produced it.
 */
import { snapshotCode, digits, dotted } from './hts-core.js';
import { getLayers } from './layers.js';
import { cachedJson } from './tariff-http.js';
import { loadPlaces, resolvePlace, nearestHubs, HUB_TYPES_FOR_MODE, HUB_TYPES_AT_CROSSING, MAX_HUB_MILES } from './hubs.js';
import { parseRate, landedCost, countryDutyPercent } from '../../frontend/src/tariffs/calc.js';

export const FIELDS = ['hts', 'origin', 'value', 'mode', 'crossing', 'pickup', 'delivery', 'quantity', 'reference', 'date'];
export const MAX_ROWS = 5000;
const MAX_CODES = 150;

const ISO = {
  MX: 'Mexico', CA: 'Canada', CN: 'China', VN: 'Vietnam', IN: 'India', JP: 'Japan', KR: 'South Korea', TW: 'Taiwan',
  DE: 'European Union', FR: 'European Union', IT: 'European Union', NL: 'European Union', ES: 'European Union', BE: 'European Union',
  IE: 'European Union', PL: 'European Union', AT: 'European Union', SE: 'European Union', BR: 'Brazil', TH: 'Thailand',
  MY: 'Malaysia', ID: 'Indonesia', PH: 'the Philippines', GB: 'the United Kingdom', UK: 'the United Kingdom', CH: 'Switzerland',
  TR: 'Türkiye', AU: 'Australia', SG: 'Singapore', HK: 'Hong Kong, China', BD: 'Bangladesh', KH: 'Cambodia', PK: 'Pakistan',
};
const EU = /^(austria|belgium|bulgaria|croatia|cyprus|czechia|czech republic|denmark|estonia|finland|france|germany|greece|hungary|ireland|italy|latvia|lithuania|luxembourg|malta|netherlands|poland|portugal|romania|slovakia|slovenia|spain|sweden)$/i;

/** Likely Section 232 program from the HTS chapter or heading. A hint, flagged as such. */
export function likely232(code) {
  const d = digits(code);
  const h4 = d.slice(0, 4); const ch = d.slice(0, 2);
  if (['72', '73', '76', '74'].includes(ch)) return '9903.82.02';
  if (['8703'].includes(h4) || d.startsWith('870431') || d.startsWith('870421')) return '9903.94.01';
  if (h4 === '8708') return '9903.94.05';
  if (['8701', '8704'].includes(h4)) return '9903.74.01';
  if (h4 === '8702') return '9903.74.02';
  if (h4 === '4407') return '9903.76.01';
  if (['8541', '8542'].includes(h4)) return '9903.79.01';
  return null;
}

/** Guess the mapping from column names. */
export function autoMap(columns) {
  const pick = (re) => columns.find((c) => re.test(c)) || '';
  return {
    hts: pick(/\b(hts|hs|tariff|harmon|commodity)\b|hts.?code|hs.?code/i),
    origin: pick(/^(?!.*(city|location|address|zip|site)).*(origin|country|coo\b)/i),
    value: pick(/value|amount|price|invoice|cost|usd/i),
    mode: pick(/\bmode\b|transport|shipping.?method/i),
    crossing: pick(/crossing|port.?of.?entry|\bport\b|border/i),
    pickup: pick(/pick.?up|ship.?from|shipper|origin.?(city|location|address|zip|site)|load.?(city|location)/i),
    delivery: pick(/deliver|destination|\bdest\b|consignee|ship.?to|drop|receiver/i),
    quantity: pick(/qty|quantity|units|pieces|pcs/i),
    reference: pick(/\b(ref|reference|po|order|shipment|load|bol|id)\b/i),
    date: pick(/date|eta|ship.?day/i),
  };
}

export function validateSpec(spec, columns = null) {
  const s = spec && typeof spec === 'object' ? spec : {};
  const out = {
    source: s.source?.kind === 'feed' && ['federal-register', 'border'].includes(s.source.feed) ? { kind: 'feed', feed: s.source.feed } : { kind: 'upload' },
    mapping: {},
    defaults: { origin: String(s.defaults?.origin || '').slice(0, 60), mode: ['truck', 'rail', 'ocean', 'air'].includes(s.defaults?.mode) ? s.defaults.mode : 'truck', usmca: Boolean(s.defaults?.usmca) },
    schedule: s.schedule === 'daily' ? 'daily' : 'manual',
  };
  for (const f of FIELDS) {
    const col = String(s.mapping?.[f] || '');
    out.mapping[f] = columns && col && !columns.includes(col) ? '' : col.slice(0, 120);
  }
  return out;
}

function originOf(raw, layersByName) {
  const t = String(raw || '').trim();
  if (!t) return '';
  if (ISO[t.toUpperCase()]) return ISO[t.toUpperCase()];
  if (EU.test(t)) return 'European Union';
  const hit = [...layersByName.keys()].find((n) => n.replace(/^the /i, '').toLowerCase() === t.replace(/^the /i, '').toLowerCase());
  return hit || t;
}

const num = (v) => {
  const n = Number(String(v ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const modeOf = (v, d) => {
  const t = String(v || '').toLowerCase();
  if (/ocean|sea|vessel|fcl|lcl/.test(t)) return 'ocean';
  if (/air/.test(t)) return 'air';
  if (/rail|train/.test(t)) return 'rail';
  if (/truck|road|ftl|ltl/.test(t)) return 'truck';
  return d;
};

/** Write nodes and edges in batches. */
async function writeGraph(env, owner, runId, nodes, edges) {
  const stmts = [];
  for (const n of nodes.values()) {
    stmts.push(env.DB.prepare('INSERT INTO nodes (owner, id, type, label, props, run_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner, id) DO UPDATE SET label = excluded.label, props = excluded.props, run_id = excluded.run_id')
      .bind(owner, n.id, n.type, n.label, JSON.stringify(n.props || {}), runId));
  }
  for (const e of edges.values()) {
    stmts.push(env.DB.prepare('INSERT INTO edges (owner, src, dst, type, props, run_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner, src, dst, type) DO UPDATE SET props = excluded.props, run_id = excluded.run_id')
      .bind(owner, e.src, e.dst, e.type, JSON.stringify(e.props || {}), runId));
  }
  for (let i = 0; i < stmts.length; i += 80) await env.DB.batch(stmts.slice(i, i + 80));
}

/** Shipments upload -> exposure + graph. */
async function runUpload(env, owner, pipeline, spec, input, runId) {
  const t0 = Date.now();
  const allRows = JSON.parse(input.rows);
  const rows = allRows.slice(0, MAX_ROWS);
  const columns = JSON.parse(input.columns || '[]');
  const layers = await getLayers();
  const layersByName = new Map(layers.countries.map((c) => [c.country, c]));
  const programs = new Map(layers.programs.map((p) => [p.heading, p]));
  const m = spec.mapping;
  const wantsPlaces = Boolean(m.crossing || m.pickup || m.delivery);
  const places = wantsPlaces ? await loadPlaces().catch(() => null) : null;
  const geo = { resolved: 0, unresolved: 0, unresolvedNames: new Map(), hubLinks: 0, byType: {} };
  const placeOf = (text) => {
    if (!places || !String(text || '').trim()) return null;
    const p = resolvePlace(text, places);
    if (p) geo.resolved++; else { geo.unresolved++; const k = String(text).trim().slice(0, 60); geo.unresolvedNames.set(k, (geo.unresolvedNames.get(k) || 0) + 1); }
    return p;
  };

  const codes = [...new Set(rows.map((r) => digits(r[m.hts])).filter((d) => d.length >= 6))].slice(0, MAX_CODES);
  const snaps = new Map();
  const t1 = Date.now();
  for (const d of codes) {
    try { snaps.set(d, await snapshotCode(dotted(d))); } catch { snaps.set(d, null); }
  }
  const t2 = Date.now();
  // Data health, per mapped field: how many rows are empty.
  const empty = {};
  for (const [f, col] of Object.entries(m)) if (col) empty[f] = rows.filter((r) => r[col] == null || String(r[col]).trim() === '').length;
  let originDefaulted = 0; let modeDefaulted = 0; const refs = new Map();

  const nodes = new Map(); const edges = new Map();
  const node = (id, type, label, props) => { if (!nodes.has(id)) nodes.set(id, { id, type, label, props }); return id; };
  const edge = (src, dst, type, props) => edges.set(`${src}|${dst}|${type}`, { src, dst, type, props });
  const stats = { rows: rows.length, priced: 0, skipped: 0, value: 0, duties: 0, byCountry: {}, byProgram: {}, problems: [] };

  rows.forEach((r, i) => {
    const d = digits(r[m.hts]);
    const snap = snaps.get(d);
    const value = num(r[m.value]);
    if (!d || d.length < 6 || !snap || !(value > 0)) {
      stats.skipped++;
      if (stats.problems.length < 20) stats.problems.push(`Row ${i + 2}: ${!d ? 'no HTS code' : !snap ? `HTS ${r[m.hts]} not found` : 'no value'}`);
      return;
    }
    if (!r[m.origin] && spec.defaults.origin) originDefaulted++;
    if (!r[m.mode]) modeDefaulted++;
    const origin = originOf(r[m.origin] || spec.defaults.origin, layersByName);
    const layer = layersByName.get(origin) || null;
    const mode = modeOf(r[m.mode], spec.defaults.mode);
    // USMCA-originating goods: the line's USMCA rate if it has one (else its general rate) and no MPF.
    const usmcaOk = spec.defaults.usmca && /^(Mexico|Canada)$/.test(origin);
    const base = usmcaOk && snap.usmca != null ? (parseRate(snap.usmca).percent ?? 0) : (parseRate(snap.general).percent ?? 0);
    const prog = programs.get(likely232(d)) || null;
    const cPct = countryDutyPercent(layer, { basePercent: base, section232: Boolean(prog), usmca: usmcaOk });
    const cost = landedCost({ value, baseRatePercent: base, usmca: usmcaOk, section232Percent: prog?.percent ?? 0, countryPercent: cPct, mode, quantity: num(r[m.quantity]) });
    const duties = cost.dutiesAndFees;

    const ref = String(r[m.reference] || `row ${i + 2}`).slice(0, 80);
    if (m.reference && r[m.reference]) refs.set(ref, (refs.get(ref) || 0) + 1);
    const sId = node(`shipment:${pipeline.id}:${i}`, 'Shipment', ref, {
      pipeline: pipeline.name, row: i + 2, hts: snap.code, origin, mode, value, date: r[m.date] || null,
      duty: cost.duty, section232: cost.section232, countryDuty: cost.countryDuty, fees: Math.round((cost.mpf + cost.hmf) * 100) / 100,
      duties, effectiveRate: cost.effectiveRate, usmca: usmcaOk, program: prog?.heading || null, programLikely: Boolean(prog),
    });
    const hId = node(`hts:${snap.code}`, 'HTSCode', snap.code, { description: snap.description, general: snap.general, usmca: snap.usmca, rateLine: snap.rateLine });
    edge(sId, hId, 'CLASSIFIED_AS', {});
    if (origin) {
      const cId = node(`country:${origin}`, 'Country', origin, layer ? { duty: layer.kind === 'cap' ? `up to ${layer.percent}%` : `+${layer.percent}%`, heading: layer.heading } : {});
      edge(sId, cId, 'ORIGINATES_IN', {});
      if (layer) {
        const tId = node(`program:${layer.heading}`, 'TariffProgram', `Section 301 ${origin}`, { heading: layer.heading, percent: layer.percent, kind: layer.kind });
        edge(cId, tId, 'SUBJECT_TO', {});
        if (cPct > 0) edge(sId, tId, 'SUBJECT_TO', { percent: cPct, amount: cost.countryDuty });
      }
    }
    if (prog) {
      const pId = node(`program:${prog.heading}`, 'TariffProgram', `Section 232: ${prog.label}`, { heading: prog.heading, percent: prog.percent });
      edge(hId, pId, 'SUBJECT_TO', { likely: true });
      edge(sId, pId, 'SUBJECT_TO', { percent: prog.percent, amount: cost.section232, likely: true });
      stats.byProgram[prog.heading] = (stats.byProgram[prog.heading] || 0) + cost.section232;
    }
    for (const ref99 of Object.keys(snap.addOns || {})) {
      const a = snap.addOns[ref99];
      const aId = node(`program:${ref99}`, 'TariffProgram', ref99, { heading: ref99, rate: a.rate, description: a.description });
      edge(hId, aId, 'LINKED_ADD_ON', {});
    }
    const linkHubs = (point, role, types) => {
      for (const { hub, miles: mi } of nearestHubs(point, places, types)) {
        const hId2 = node(`hub:${hub.id}`, 'Hub', hub.name, { hubType: hub.type, city: hub.city, state: hub.state, lat: hub.lat, lon: hub.lon, ...hub.props });
        edge(sId, hId2, 'NEAR_HUB', { role, miles: mi });
        geo.hubLinks++; geo.byType[hub.type] = (geo.byType[hub.type] || 0) + 1;
      }
    };
    if (m.crossing && r[m.crossing]) {
      const name = String(r[m.crossing]).trim().slice(0, 80);
      const at = placeOf(name);
      edge(sId, node(`crossing:${name.toLowerCase()}`, 'Crossing', name, at ? { lat: at.lat, lon: at.lon, matched: at.label } : {}), 'ENTERS_VIA', {});
      if (at) linkHubs(at, 'crossing', HUB_TYPES_AT_CROSSING);
    }
    const modeTypes = HUB_TYPES_FOR_MODE[mode] || HUB_TYPES_FOR_MODE.truck;
    for (const [field, role] of [['pickup', 'pickup'], ['delivery', 'delivery']]) {
      if (!m[field] || !r[m[field]]) continue;
      const at = placeOf(r[m[field]]);
      if (at) linkHubs(at, role, modeTypes);
    }
    stats.priced++;
    stats.value += value;
    stats.duties += duties;
    stats.byCountry[origin || 'Unknown'] = (stats.byCountry[origin || 'Unknown'] || 0) + duties;
  });

  await env.DB.prepare('DELETE FROM edges WHERE owner = ? AND src LIKE ?').bind(owner, `shipment:${pipeline.id}:%`).run();
  await env.DB.prepare('DELETE FROM nodes WHERE owner = ? AND id LIKE ?').bind(owner, `shipment:${pipeline.id}:%`).run();
  const t3 = Date.now();
  await writeGraph(env, owner, runId, nodes, edges);
  const t4 = Date.now();
  stats.value = Math.round(stats.value * 100) / 100;
  stats.duties = Math.round(stats.duties * 100) / 100;
  stats.effectiveRate = stats.value ? Math.round((stats.duties / stats.value) * 10000) / 100 : 0;
  stats.nodes = nodes.size; stats.edges = edges.size;
  const count = (it, key) => { const o = {}; for (const x of it) o[x[key]] = (o[x[key]] || 0) + 1; return o; };
  const found = codes.filter((d) => snaps.get(d));
  const dupes = [...refs.values()].filter((n) => n > 1).length;
  stats.stages = {
    source: { rows: allRows.length, used: rows.length, columns: columns.length, version: input.version, name: input.source_name || null, ms: t1 - t0 },
    map: { mapping: m, defaults: spec.defaults, empty, originDefaulted, modeDefaulted },
    classify: { codes: codes.length, found: found.length, notFound: codes.length - found.length, ms: t2 - t1,
      list: codes.slice(0, 150).map((d) => { const sn = snaps.get(d); return { code: sn?.code || dotted(d), found: Boolean(sn), description: sn?.description?.slice(0, 120) || null, general: sn?.general || null, usmca: sn?.usmca || null, addOns: sn ? Object.keys(sn.addOns || {}).length : 0 }; }) },
    price: { priced: stats.priced, skipped: stats.skipped, value: stats.value, duties: stats.duties, effectiveRate: stats.effectiveRate, ms: t3 - t2 },
    graph: { nodesByType: count(nodes.values(), 'type'), edgesByType: count(edges.values(), 'type'), ms: t4 - t3 },
    hubs: wantsPlaces ? { resolved: geo.resolved, unresolved: geo.unresolved, unresolvedNames: [...geo.unresolvedNames.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20), links: geo.hubLinks, byType: geo.byType, maxMiles: MAX_HUB_MILES, available: Boolean(places) } : null,
  };
  const pct = (n) => (rows.length ? Math.round((n / rows.length) * 1000) / 10 : 0);
  stats.checks = [
    { name: 'Required columns mapped', status: m.hts && m.value ? 'pass' : 'fail', detail: m.hts && m.value ? 'HTS code and customs value are mapped.' : 'Map the HTS code and customs value columns.' },
    { name: 'Row limit', status: allRows.length > MAX_ROWS ? 'warn' : 'pass', detail: allRows.length > MAX_ROWS ? `Only the first ${MAX_ROWS} of ${allRows.length} rows were used.` : `${rows.length} rows, under the ${MAX_ROWS} limit.` },
    { name: 'HTS codes resolve', status: codes.length - found.length === 0 ? 'pass' : found.length ? 'warn' : 'fail', detail: `${found.length} of ${codes.length} distinct codes found in the tariff schedule.` },
    { name: 'Rows priced', status: stats.skipped === 0 ? 'pass' : stats.priced ? 'warn' : 'fail', detail: `${stats.priced} priced, ${stats.skipped} skipped (${pct(stats.skipped)}%).` },
    { name: 'Origin present', status: !m.origin && !spec.defaults.origin ? 'warn' : (empty.origin || 0) - originDefaulted > 0 ? 'warn' : 'pass', detail: m.origin ? `${empty.origin || 0} rows empty${originDefaulted ? `, ${originDefaulted} filled with the default (${spec.defaults.origin})` : ''}.` : spec.defaults.origin ? `No origin column; every row uses ${spec.defaults.origin}.` : 'No origin column and no default; country duties cannot apply.' },
    { name: 'Unique load references', status: !m.reference ? 'warn' : dupes ? 'warn' : 'pass', detail: !m.reference ? 'No reference column mapped; loads are named by row.' : dupes ? `${dupes} references appear more than once.` : 'Every reference is unique.' },
    { name: 'Locations matched to hubs', status: !wantsPlaces ? 'warn' : !places ? 'fail' : geo.unresolved ? 'warn' : 'pass',
      detail: !wantsPlaces ? 'Map a pickup, delivery or crossing column to link loads to the nearest ports, rail ramps and truck parking.'
        : !places ? 'Freight hub data could not be loaded for this build.'
        : `${geo.resolved} locations matched, ${geo.unresolved} not matched${geo.unresolved ? ` (for example ${[...geo.unresolvedNames.keys()].slice(0, 3).join(', ')}; add the state (City, ST), use a US crossing name, or "lat, lon"; places outside the US are not matched)` : ''}; ${geo.hubLinks} hub links within ${MAX_HUB_MILES} miles.` },
    { name: 'Section 232 inferred', status: Object.keys(stats.byProgram).length ? 'warn' : 'pass', detail: Object.keys(stats.byProgram).length ? 'Section 232 programs were inferred from the HTS chapter. Confirm them with your broker.' : 'No rows fall in a Section 232 chapter.' },
  ];
  return stats;
}

/** Federal Register feed -> Document nodes, linked to the countries and tariff programs they name
 *  (from the live Section 232/301 layers) and to the owner's own HTS codes and countries. */
async function runFederalRegister(env, owner, runId) {
  const qs = new URLSearchParams({ per_page: '50', order: 'newest' });
  qs.set('conditions[publication_date][gte]', new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10));
  for (const a of ['trade-representative-office-of-united-states', 'u-s-customs-and-border-protection', 'international-trade-administration', 'executive-office-of-the-president']) qs.append('conditions[agencies][]', a);
  qs.set('conditions[term]', 'tariff | duty | "Section 232" | "Section 301" | "Harmonized Tariff Schedule"');
  for (const f of ['document_number', 'title', 'abstract', 'type', 'publication_date', 'effective_on', 'html_url']) qs.append('fields[]', f);
  const docs = (await cachedJson(`https://www.federalregister.gov/api/v1/documents.json?${qs}`, 1800)).results || [];
  const layers = await getLayers().catch(() => ({ countries: [], programs: [] }));
  const { results: have } = await env.DB.prepare("SELECT id, type, label FROM nodes WHERE owner = ? AND type IN ('HTSCode', 'Country')").bind(owner).all();
  const nodes = new Map(); const edges = new Map();
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = (c) => [c.country.replace(/^the /i, ''), ...(c.country === 'European Union' ? ['EU', 'European'] : []), ...(c.country === 'China' ? ["People's Republic of China"] : [])];
  const link = (src, dst, props = {}) => edges.set(`${src}|${dst}|CITES`, { src, dst, type: 'CITES', props });
  let links = 0; let countryLinks = 0; let programLinks = 0;
  for (const d of docs) {
    const id = `doc:${d.document_number}`;
    nodes.set(id, { id, type: 'Document', label: d.title.slice(0, 140), props: { type: d.type, published: d.publication_date, effective: d.effective_on, url: d.html_url } });
    const text = `${d.title} ${d.abstract || ''}`;
    for (const c of layers.countries) {
      if (!names(c).some((n) => new RegExp(`\\b${esc(n)}\\b`, 'i').test(text))) continue;
      const cId = `country:${c.country}`;
      if (!nodes.has(cId)) nodes.set(cId, { id: cId, type: 'Country', label: c.country, props: { duty: c.kind === 'cap' ? `up to ${c.percent}%` : `+${c.percent}%`, heading: c.heading } });
      const tId = `program:${c.heading}`;
      if (!nodes.has(tId)) nodes.set(tId, { id: tId, type: 'TariffProgram', label: `Section 301 ${c.country}`, props: { heading: c.heading, percent: c.percent, kind: c.kind } });
      edges.set(`${cId}|${tId}|SUBJECT_TO`, { src: cId, dst: tId, type: 'SUBJECT_TO', props: {} });
      link(id, cId); countryLinks++;
    }
    const is232 = /section\s*232/i.test(text);
    for (const p of layers.programs) {
      const words = p.label.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 4);
      if (!is232 || !words.some((w) => text.toLowerCase().includes(w))) continue;
      const pId = `program:${p.heading}`;
      if (!nodes.has(pId)) nodes.set(pId, { id: pId, type: 'TariffProgram', label: `Section 232: ${p.label}`, props: { heading: p.heading, percent: p.percent } });
      link(id, pId); programLinks++;
    }
    for (const h of have) {
      const hit = h.type === 'HTSCode' ? text.includes(h.label.slice(0, 7)) : new RegExp(`\\b${esc(h.label.replace(/^the /i, ''))}\\b`, 'i').test(text);
      if (hit) link(id, h.id);
    }
  }
  links = [...edges.values()].filter((e) => e.type === 'CITES').length;
  await env.DB.prepare("DELETE FROM edges WHERE owner = ? AND type = 'CITES' AND src LIKE 'doc:%'").bind(owner).run();
  await writeGraph(env, owner, runId, nodes, edges);
  const byType = {}; for (const n of nodes.values()) byType[n.type] = (byType[n.type] || 0) + 1;
  const eByType = {}; for (const e of edges.values()) eByType[e.type] = (eByType[e.type] || 0) + 1;
  return { documents: docs.length, links, nodes: nodes.size, edges: edges.size,
    stages: { source: { rows: docs.length, feed: 'federal-register' }, match: { links, countryLinks, programLinks, yourObjects: have.length }, graph: { nodesByType: byType, edgesByType: eByType } },
    checks: [{ name: 'Feed reachable', status: docs.length ? 'pass' : 'fail', detail: `${docs.length} notices from the last 45 days.` }, { name: 'Linked to countries and programs', status: links ? 'pass' : 'warn', detail: `${countryLinks} links to countries and ${programLinks} to Section 232 programs named in the notices.` }] };
}

/** CBP border feed -> Crossing nodes with current waits. */
async function runBorder(env, owner, runId) {
  const raw = await cachedJson('https://bwt.cbp.gov/api/bwtnew', 300);
  const nodes = new Map();
  for (const p of raw || []) {
    const c = p.commercial_vehicle_lanes;
    if (!c || c.maximum_lanes === 'N/A') continue;
    const name = `${p.port_name}${p.crossing_name ? ` ${p.crossing_name}` : ''}`.trim();
    nodes.set(`crossing:${name.toLowerCase()}`, { id: `crossing:${name.toLowerCase()}`, type: 'Crossing', label: name, props: { border: p.border, standardDelay: Number(c.standard_lanes?.delay_minutes) || null, fastDelay: Number(c.FAST_lanes?.delay_minutes) || null, status: p.port_status } });
  }
  await writeGraph(env, owner, runId, nodes, new Map());
  return { crossings: nodes.size, nodes: nodes.size, edges: 0,
    stages: { source: { rows: (raw || []).length, feed: 'border' }, match: { crossings: nodes.size }, graph: { nodesByType: { Crossing: nodes.size }, edgesByType: {} } },
    checks: [{ name: 'Feed reachable', status: (raw || []).length ? 'pass' : 'fail', detail: `${(raw || []).length} ports reported by CBP.` }, { name: 'Commercial lanes', status: nodes.size ? 'pass' : 'warn', detail: `${nodes.size} crossings with commercial truck lanes.` }] };
}

/** Run one pipeline now. Records the run; never throws. */
export async function runPipeline(env, owner, pipelineId) {
  const p = await env.DB.prepare('SELECT * FROM pipelines WHERE id = ? AND owner = ?').bind(pipelineId, owner).first();
  if (!p) return { ok: false, error: 'Pipeline not found' };
  const spec = validateSpec(JSON.parse(p.spec));
  const input = spec.source.kind === 'upload'
    ? await env.DB.prepare('SELECT * FROM pipeline_inputs WHERE pipeline_id = ? ORDER BY version DESC LIMIT 1').bind(p.id).first()
    : { version: 0 };
  if (!input) return { ok: false, error: 'Upload a file first.' };
  const runId = `run_${Date.now().toString(36)}_${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
  await env.DB.prepare('INSERT INTO pipeline_runs (id, pipeline_id, input_version) VALUES (?, ?, ?)').bind(runId, p.id, input.version).run();
  try {
    const stats = spec.source.kind === 'upload' ? await runUpload(env, owner, p, spec, input, runId)
      : spec.source.feed === 'border' ? await runBorder(env, owner, runId)
        : await runFederalRegister(env, owner, runId);
    await env.DB.prepare("UPDATE pipeline_runs SET status = 'ok', finished_at = datetime('now'), stats = ? WHERE id = ?").bind(JSON.stringify(stats), runId).run();
    return { ok: true, runId, stats };
  } catch (e) {
    await env.DB.prepare("UPDATE pipeline_runs SET status = 'failed', finished_at = datetime('now'), error = ? WHERE id = ?").bind(String(e.message || e).slice(0, 500), runId).run();
    return { ok: false, runId, error: String(e.message || e) };
  }
}
