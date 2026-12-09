/**
 * GET /api/tariffs/hts?q=<HTS code or product words>
 * Official USITC Harmonized Tariff Schedule search, plus the Chapter 99 provisions
 * (Section 232, 301 and similar add-on duties) that each line's footnotes point to.
 */
import { json, cachedJson } from '../../lib/tariff-http.js';
import { HTS, clean, digits, usmcaRate, addOnPercent } from '../../lib/hts-core.js';

const TTL = 6 * 3600;

const stem = (w) => w.toLowerCase().replace(/(ies)$/, 'y').replace(/(es|s)$/, '');

// The USITC keyword search matches any word, so re-rank: lines whose own text (or a parent
// heading's) contains every word first, then fewer, and keep parent headings for context.
function rank(q, rows) {
  const terms = [...new Set(q.split(/[^a-z0-9]+/i).filter((w) => w.length >= 3).map(stem))];
  if (!terms.length) return rows;
  const byCode = new Map(rows.map((r) => [digits(r.hts), r]));
  const context = (r) => {
    let text = r.description.toLowerCase();
    const d = digits(r.hts);
    for (let n = d.length - 2; n >= 4; n -= 2) { const p = byCode.get(d.slice(0, n)); if (p) text += ` ${p.description.toLowerCase()}`; }
    return text;
  };
  const scored = rows.map((r, i) => {
    const own = r.description.toLowerCase();
    const ctx = context(r);
    const matched = terms.filter((t) => ctx.includes(t)).length;
    const ownHits = terms.filter((t) => own.includes(t)).length;
    return { r, i, matched, ownHits };
  }).filter((x) => x.matched > 0 && (x.r.general || digits(x.r.hts).length === 10) && !/^9[89]/.test(digits(x.r.hts)));
  scored.sort((a, b) => b.matched - a.matched || b.ownHits - a.ownHits || a.i - b.i);
  const keep = scored.slice(0, 25).map((x) => x.r);
  const parents = new Set();
  for (const r of keep) { const d = digits(r.hts); for (let n = d.length - 2; n >= 4; n -= 2) if (byCode.has(d.slice(0, n))) parents.add(d.slice(0, n)); }
  const out = [...keep];
  for (const p of parents) if (!keep.includes(byCode.get(p))) out.push(byCode.get(p));
  // Group each best match under its headings, best groups first.
  const order = new Map(keep.map((r, i) => [digits(r.hts), i]));
  const groupRank = (r) => { const d = digits(r.hts); let best = Infinity; for (const [k, i] of order) if (k.startsWith(d) || d.startsWith(k.slice(0, 4))) best = Math.min(best, i); return best; };
  return out.sort((a, b) => groupRank(a) - groupRank(b) || digits(a.hts).localeCompare(digits(b.hts)));
}

export async function onRequestGet({ request }) {
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 80);
  if (q.length < 2) return json({ ok: false, error: 'Type at least 2 characters.' }, { status: 400 });
  try {
    const rows = await cachedJson(HTS + encodeURIComponent(q), TTL);
    const isCode = /^[\d.\s]+$/.test(q);
    const all = (Array.isArray(rows) ? rows : []).map((r) => {
      const notes = (r.footnotes || []).map((f) => clean(f.value)).filter(Boolean);
      const refs = [...new Set(notes.join(' ').match(/99\d\d\.\d\d\.\d\d/g) || [])];
      return {
        hts: r.htsno || '',
        indent: Number(r.indent) || 0,
        description: clean(r.description),
        general: clean(r.general),
        special: clean(r.special),
        column2: clean(r.other),
        units: r.units || [],
        usmca: usmcaRate(r.special),
        footnotes: notes,
        addOnRefs: refs,
      };
    });
    const results = (isCode ? all : rank(q, all)).slice(0, 60);
    // 10-digit statistical lines carry no rate; it lives on the 8-digit line above them.
    const known = new Map(all.map((r) => [digits(r.hts), r]));
    const missing = [...new Set(results.filter((r) => !r.general && digits(r.hts).length === 10).map((r) => digits(r.hts).slice(0, 8)))].slice(0, 10);
    await Promise.all(missing.filter((d) => !known.get(d)?.general).map(async (d) => {
      const code = `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}`;
      try {
        const hit = (await cachedJson(HTS + encodeURIComponent(code), TTL)).find((x) => x.htsno === code);
        if (hit) known.set(d, { hts: code, general: clean(hit.general), special: clean(hit.special), column2: clean(hit.other), usmca: usmcaRate(hit.special),
          addOnRefs: [...new Set((hit.footnotes || []).map((f) => clean(f.value)).join(' ').match(/99\d\d\.\d\d\.\d\d/g) || [])] });
      } catch { /* leave the line without a rate */ }
    }));
    for (const r of results) {
      if (r.general || digits(r.hts).length !== 10) continue;
      const parent = known.get(digits(r.hts).slice(0, 8));
      if (parent?.general) {
        Object.assign(r, { general: parent.general, special: parent.special, column2: parent.column2, usmca: parent.usmca, rateFrom: parent.hts });
        r.addOnRefs = [...new Set([...r.addOnRefs, ...(parent.addOnRefs || [])])];
      }
    }
    // Look up the Chapter 99 provisions the footnotes reference (capped, cached).
    const refs = [...new Set(results.flatMap((r) => r.addOnRefs))].slice(0, 12);
    const addOns = {};
    await Promise.all(refs.map(async (code) => {
      try {
        const hit = (await cachedJson(HTS + encodeURIComponent(code), TTL)).find((x) => x.htsno === code);
        if (hit) addOns[code] = { code, description: clean(hit.description), rate: clean(hit.general), percent: addOnPercent(hit.general) };
      } catch { /* leave it out; the UI shows the bare reference */ }
    }));
    return json({ ok: true, query: q, results, addOns, source: 'USITC Harmonized Tariff Schedule (hts.usitc.gov)' }, { maxAge: 600 });
  } catch (e) {
    return json({ ok: false, error: `HTS lookup failed: ${e.message}` }, { status: 502 });
  }
}
