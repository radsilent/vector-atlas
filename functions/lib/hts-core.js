// Shared HTS helpers for the tariff lookup endpoint and the alerts worker.
import { cachedJson } from './tariff-http.js';

export const HTS = 'https://hts.usitc.gov/reststop/search?keyword=';
export const clean = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
export const digits = (h) => String(h || '').replace(/[^0-9]/g, '');
export const dotted = (d) => [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join('.');

// "The duty provided in the applicable subheading + 25%" -> 25
export function addOnPercent(text) {
  const t = clean(text);
  const plus = t.match(/\+\s*(\d+(?:\.\d+)?)\s*%/);
  if (plus) return Number(plus[1]);
  const only = t.match(/^(\d+(?:\.\d+)?)\s*%$/);
  return only ? Number(only[1]) : null;
}

// Rate for program code S or S+ (USMCA) in the Special column.
export function usmcaRate(special) {
  for (const [, rate, codes] of clean(special).matchAll(/([^()]+?)\s*\(([^)]*)\)/g)) {
    const list = codes.split(',').map((c) => c.trim());
    if (list.includes('S') || list.includes('S+')) return rate.trim();
  }
  return null;
}

export const refsIn = (footnotes) => [...new Set((footnotes || []).map((f) => clean(f.value)).join(' ').match(/99\d\d\.\d\d\.\d\d/g) || [])];

/**
 * The current tariff picture for one code: the line that carries its rate (the code itself
 * or the nearest parent with a rate), and the Chapter 99 add-ons linked to it.
 */
export async function snapshotCode(code, ttl = 3600) {
  const want = digits(code);
  const rows = await cachedJson(HTS + encodeURIComponent(dotted(want.slice(0, 8))), ttl);
  const lines = (Array.isArray(rows) ? rows : []).filter((r) => want.startsWith(digits(r.htsno)) || digits(r.htsno).startsWith(want));
  const own = lines.find((r) => digits(r.htsno) === want);
  const rated = lines.filter((r) => clean(r.general) && want.startsWith(digits(r.htsno))).sort((a, b) => digits(b.htsno).length - digits(a.htsno).length)[0];
  if (!rated) return null;
  const refs = [...new Set([...refsIn(rated.footnotes), ...refsIn(own?.footnotes)])].sort();
  const addOns = {};
  for (const ref of refs) {
    try {
      const hit = (await cachedJson(HTS + encodeURIComponent(ref), ttl)).find((x) => x.htsno === ref);
      addOns[ref] = hit ? { rate: clean(hit.general), percent: addOnPercent(hit.general), description: clean(hit.description).slice(0, 200) } : { rate: '', percent: null, description: '' };
    } catch { addOns[ref] = { rate: '', percent: null, description: '' }; }
  }
  return {
    code: dotted(want),
    description: clean(own?.description || rated.description),
    rateLine: rated.htsno,
    general: clean(rated.general),
    usmca: usmcaRate(rated.special),
    column2: clean(rated.other),
    addOns,
  };
}
