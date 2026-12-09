/**
 * GET /api/tariffs/actions?q=<words>&days=<1-365>&kind=tariffs|remedies|all
 * Tariff and trade actions from the Federal Register: rules, notices and presidential
 * documents from USTR, CBP, Commerce (ITA), the ITC and the White House. Also returns
 * documents on public inspection, which publish in the next business day or two.
 */
import { json, cachedJson } from '../../lib/tariff-http.js';

const FR = 'https://www.federalregister.gov/api/v1';
const AGENCIES = [
  'trade-representative-office-of-united-states',
  'u-s-customs-and-border-protection',
  'international-trade-administration',
  'international-trade-commission',
  'executive-office-of-the-president',
];
const REMEDY = /antidumping|countervailing|less than fair value|sunset review|administrative review|scope ruling|changed circumstances|new shipper|subsidy programs|fair value|five-year|\(sunset\)|\bfrom\b[^;]+;\s*(determination|scheduling|institution|termination|revocation|commission determination)/i;
// Not tariffs: ITC patent (Section 337) cases and CBP airport or port housekeeping.
const NOISE = /components thereof|receipt of complaint|section 337|public interest comments|user fee airport|ports? of entry:|customs broker license|archaeological|information collection activities|pleasure vessels|cruising licenses|exports program|traveler information|irs interest rates|initial determination|exclusion order|ethnological|cultural property|cancellation of customs broker/i;
// ITC notices titled "<product> From <country>" are dumping and subsidy injury cases.
const itcCase = (d) => (d.agencies || []).every((a) => /international trade commission/i.test(a.name || a.raw_name || '')) && /\bfrom\b/i.test(d.title);
const isRemedy = (d) => REMEDY.test(d.title) || itcCase(d);
const KINDS = {
  // Big tariff moves: proclamations, executive orders, USTR and CBP actions, Section 232 inclusions.
  tariffs: { agencies: AGENCIES, keep: (d) => !isRemedy(d) && !NOISE.test(d.title) },
  // Trade remedy cases (antidumping and countervailing duties), mostly Commerce and the ITC.
  remedies: { agencies: ['international-trade-administration', 'international-trade-commission'], keep: (d) => isRemedy(d) },
  all: { agencies: AGENCIES, keep: (d) => !NOISE.test(d.title) },
};
// Presidential documents that are about trade (skips holiday proclamations and the like).
const PRES = /import|tariff|dut(y|ies)|trade|usmca|section 232|reciprocal|sanction/i;
const TOPIC = /tariff|dut(y|ies)|section 232|section 301|ieepa|usmca|antidumping|countervailing|harmonized tariff|customs/i;

function daysAgo(n) {
  const d = new Date(Date.now() - n * 86400000);
  return d.toISOString().slice(0, 10);
}

const pick = (d) => ({
  id: d.document_number,
  title: d.title,
  type: d.type,
  abstract: d.abstract || '',
  published: d.publication_date,
  effective: d.effective_on || null,
  agencies: (d.agencies || []).map((a) => a.name || a.raw_name).filter(Boolean),
  url: d.html_url,
  pdf: d.pdf_url || null,
});

export async function onRequestGet({ request }) {
  const p = new URL(request.url).searchParams;
  const q = (p.get('q') || '').trim().slice(0, 80);
  const days = Math.min(365, Math.max(1, Number(p.get('days')) || 90));
  const kind = KINDS[p.get('kind')] ? p.get('kind') : 'tariffs';
  const { agencies, keep } = KINDS[kind];

  const fields = ['document_number', 'title', 'type', 'abstract', 'publication_date', 'effective_on', 'agencies', 'html_url', 'pdf_url'];
  const tariffTerm = 'tariff | tariffs | duties | imports | "section 232" | "section 301" | "harmonized tariff schedule" | ieepa | usmca';
  const search = ({ agencies: ags = [], types, term }) => {
    const qs = new URLSearchParams({ per_page: '100', order: 'newest' });
    qs.set('conditions[term]', term);
    qs.set('conditions[publication_date][gte]', daysAgo(days));
    for (const a of ags) qs.append('conditions[agencies][]', a);
    for (const t of types) qs.append('conditions[type][]', t);
    for (const f of fields) qs.append('fields[]', f);
    return cachedJson(`${FR}/documents.json?${qs}`, 1800).then((r) => ({ count: r.count || 0, results: r.results || [] }));
  };
  // Separate searches so a flood of one kind of notice cannot push the others out.
  const term = q ? q : (kind === 'remedies' ? 'antidumping | countervailing' : tariffTerm);
  const searches = kind === 'remedies'
    ? [search({ agencies, types: ['NOTICE', 'RULE'], term: q ? `${q} (antidumping | countervailing)` : term })]
    : [
      search({ types: ['PRESDOCU'], term }),
      search({ agencies: ['trade-representative-office-of-united-states', 'u-s-customs-and-border-protection'], types: ['RULE', 'PRORULE', 'NOTICE'], term }),
      search({ agencies: ['international-trade-administration', 'international-trade-commission'], types: ['RULE', 'PRORULE', 'NOTICE'], term }),
    ];

  try {
    const [found, pending] = await Promise.all([
      Promise.all(searches),
      cachedJson(`${FR}/public-inspection-documents/current.json`, 1800).catch(() => ({ results: [] })),
    ]);
    const seen = new Set();
    const merged = found.flatMap((f) => f.results)
      .filter((d) => (seen.has(d.document_number) ? false : seen.add(d.document_number)))
      .filter((d) => d.type !== 'Presidential Document' || PRES.test(d.title))
      .filter(keep)
      .sort((a, b) => (b.publication_date || '').localeCompare(a.publication_date || ''));
    const actions = merged.map(pick);
    const qre = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    const upcoming = (pending.results || [])
      .filter((d) => (d.agencies || []).some((a) => agencies.includes(a.slug)))
      .filter((d) => keep(d))
      .filter((d) => TOPIC.test(`${d.title} ${d.subject_1 || ''}`) && (!qre || qre.test(d.title)))
      .map((d) => ({ ...pick(d), published: d.publication_date, filed: d.filed_at || null, upcoming: true }));
    return json({ ok: true, query: q, kind, days, count: actions.length, actions, upcoming, source: 'Federal Register (federalregister.gov)' }, { maxAge: 900 });
  } catch (e) {
    return json({ ok: false, error: `Federal Register lookup failed: ${e.message}` }, { status: 502 });
  }
}
