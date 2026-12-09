/**
 * GET /api/tariffs/layers
 * The tariff layers that sit on top of a product's base duty, read live from the USITC
 * schedule (Chapter 99):
 *   countries: the country-of-origin duties (Section 301, U.S. note 52, headings 9903.05.xx)
 *              that replaced the IEEPA tariffs on July 24, 2026
 *   programs:  the main Section 232 product programs (metals, vehicles, trucks, parts, wood,
 *              semiconductors)
 */
import { cachedJson } from './tariff-http.js';
import { HTS, clean } from './hts-core.js';

const TTL = 6 * 3600;

// Section 232 programs a trucking or logistics user is likely to meet. The rate comes live
// from the schedule; the label and scope are ours.
const PROGRAMS = [
  ['9903.82.02', 'Steel, aluminum or copper articles and listed derivatives (main tier)', 'metals'],
  ['9903.82.09', 'Copper articles and other listed metal derivatives (lower tier)', 'metals'],
  ['9903.94.01', 'Passenger vehicles and light trucks', 'vehicles'],
  ['9903.94.05', 'Parts of passenger vehicles and light trucks', 'vehicles'],
  ['9903.74.01', 'Medium- and heavy-duty trucks', 'trucks'],
  ['9903.74.08', 'Parts of medium- and heavy-duty trucks', 'trucks'],
  ['9903.74.02', 'Buses (heading 8702)', 'trucks'],
  ['9903.76.01', 'Softwood timber and lumber', 'wood'],
  ['9903.76.02', 'Upholstered wooden furniture', 'wood'],
  ['9903.76.03', 'Kitchen cabinets and vanities, and their parts', 'wood'],
  ['9903.79.01', 'Semiconductors', 'other'],
];

function parseCountryRow(r) {
  const d = clean(r.description);
  const g = clean(r.general);
  const m = d.match(/articles the product of (?:a member state of )?(?:the )?(.+?)(?:,| as provided)/i);
  if (!m) return null;
  let country = m[1].replace(/^European Union$/i, 'European Union').trim();
  const add = g.match(/\+\s*(\d+(?:\.\d+)?)\s*%/);
  const cap = g.match(/^(\d+(?:\.\d+)?)\s*%$/);
  if (add) return { country, heading: r.htsno, kind: 'add', percent: Number(add[1]), text: g };
  if (cap) return { country, heading: r.htsno, kind: 'cap', percent: Number(cap[1]), text: g };
  return null;
}

export async function getLayers() {
    const rows = await cachedJson(HTS + '9903.05', TTL);
    const seen = new Map();
    for (const r of rows || []) {
      if (!/^9903\.05\.[2-8]\d$/.test(r.htsno)) continue;
      const c = parseCountryRow(r);
      if (!c) continue;
      // Brazil has its own extra 25% (9903.05.01) on top of this layer; keep the note-52 row.
      if (!seen.has(c.country)) seen.set(c.country, c);
    }
    const brazil = (rows || []).find((r) => r.htsno === '9903.05.01');
    const countries = [...seen.values()].sort((a, b) => a.country.localeCompare(b.country));
    for (const c of countries) {
      if (/^(Mexico|Canada)$/.test(c.country)) c.note = 'USMCA-qualifying goods are excepted (9903.05.93 Canada, 9903.05.94 Mexico).';
      if (c.kind === 'cap') c.note = `Tops the total up to ${c.percent}%: lines whose base duty is already ${c.percent}% or more pay nothing extra.`;
      if (c.country === 'Brazil' && brazil) c.extra = { heading: '9903.05.01', percent: 25, note: 'Brazil also pays a separate 25% Section 301 duty (9903.05.01).' };
    }

    const programs = [];
    for (const [code, label, group] of PROGRAMS) {
      try {
        const hit = (await cachedJson(HTS + encodeURIComponent(code), TTL)).find((x) => x.htsno === code);
        const g = clean(hit?.general);
        const p = g.match(/\+\s*(?:a duty of\s*)?(\d+(?:\.\d+)?)\s*%/);
        programs.push({ heading: code, label, group, percent: p ? Number(p[1]) : null, text: g });
      } catch { programs.push({ heading: code, label, group, percent: null, text: '' }); }
    }

    return {
      ok: true,
      asOf: new Date().toISOString(),
      source: 'USITC Harmonized Tariff Schedule, Chapter 99 (hts.usitc.gov)',
      rules: [
        'Goods covered by a Section 232 program do not also pay the country duty (9903.05.90).',
        'Shipments loaded before July 24, 2026 and in transit are excepted from the country duty (9903.05.85).',
        'The IEEPA tariffs were struck down on Feb 20, 2026 and are no longer collected; this country layer replaced the temporary Section 122 surcharge on July 24, 2026.',
      ],
      countries,
      programs,
    };
}
