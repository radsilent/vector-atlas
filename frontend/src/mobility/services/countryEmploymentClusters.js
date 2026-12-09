/**
 * Stylized primary employment clusters by country (for mobility / livelihood fit).
 * Not official statistics — deterministic priors for planning UX; replace with API data when available.
 * Sector ids must match WORK_SECTORS keys in livelihoodEconomics.js
 */

/** @type {Record<string, string[]>} ISO2 → ordered primary sectors (strongest first) */
export const COUNTRY_PRIMARY_SECTORS = {
  US: ['tech', 'healthcare', 'finance', 'retail', 'energy'],
  CA: ['energy', 'finance', 'tech', 'logistics', 'agriculture'],
  MX: ['manufacturing', 'logistics', 'tourism', 'agriculture', 'retail'],
  BR: ['agriculture', 'extractives', 'manufacturing', 'logistics', 'finance'],
  AR: ['agriculture', 'manufacturing', 'tech', 'logistics', 'retail'],
  GB: ['finance', 'tech', 'creative', 'healthcare', 'logistics'],
  FR: ['tourism', 'manufacturing', 'agriculture', 'finance', 'tech'],
  DE: ['manufacturing', 'logistics', 'tech', 'finance', 'energy'],
  IT: ['manufacturing', 'tourism', 'agriculture', 'tech', 'retail'],
  ES: ['tourism', 'agriculture', 'manufacturing', 'logistics', 'retail'],
  NL: ['logistics', 'agriculture', 'tech', 'finance', 'energy'],
  PL: ['manufacturing', 'logistics', 'tech', 'agriculture', 'retail'],
  SE: ['tech', 'manufacturing', 'energy', 'logistics', 'public'],
  NO: ['energy', 'logistics', 'tech', 'agriculture', 'public'],
  FI: ['tech', 'manufacturing', 'energy', 'logistics', 'public'],
  CH: ['finance', 'manufacturing', 'healthcare', 'tech', 'tourism'],
  AT: ['tourism', 'manufacturing', 'tech', 'logistics', 'energy'],
  PT: ['tourism', 'agriculture', 'manufacturing', 'tech', 'logistics'],
  GR: ['tourism', 'logistics', 'agriculture', 'energy', 'retail'],
  TR: ['manufacturing', 'tourism', 'agriculture', 'logistics', 'retail'],
  RU: ['energy', 'extractives', 'manufacturing', 'agriculture', 'logistics'],
  UA: ['agriculture', 'tech', 'manufacturing', 'logistics', 'energy'],
  IR: ['energy', 'manufacturing', 'agriculture', 'public', 'logistics'],
  IL: ['tech', 'healthcare', 'manufacturing', 'finance', 'public'],
  SA: ['energy', 'construction', 'finance', 'logistics', 'retail'],
  AE: ['finance', 'tourism', 'logistics', 'construction', 'retail'],
  EG: ['agriculture', 'tourism', 'logistics', 'manufacturing', 'energy'],
  ZA: ['extractives', 'agriculture', 'finance', 'manufacturing', 'logistics'],
  NG: ['extractives', 'agriculture', 'logistics', 'manufacturing', 'retail'],
  KE: ['agriculture', 'tourism', 'logistics', 'tech', 'finance'],
  ET: ['agriculture', 'manufacturing', 'logistics', 'retail', 'energy'],
  IN: ['tech', 'manufacturing', 'agriculture', 'healthcare', 'logistics'],
  CN: ['manufacturing', 'tech', 'logistics', 'retail', 'energy'],
  JP: ['manufacturing', 'tech', 'healthcare', 'finance', 'logistics'],
  KR: ['manufacturing', 'tech', 'logistics', 'healthcare', 'retail'],
  TW: ['tech', 'manufacturing', 'logistics', 'finance', 'energy'],
  HK: ['finance', 'logistics', 'tech', 'tourism', 'retail'],
  SG: ['finance', 'logistics', 'tech', 'manufacturing', 'energy'],
  MY: ['manufacturing', 'tech', 'agriculture', 'logistics', 'energy'],
  ID: ['agriculture', 'extractives', 'manufacturing', 'logistics', 'tourism'],
  TH: ['tourism', 'manufacturing', 'agriculture', 'logistics', 'retail'],
  VN: ['manufacturing', 'agriculture', 'logistics', 'tourism', 'energy'],
  PH: ['logistics', 'manufacturing', 'agriculture', 'tourism', 'tech'],
  AU: ['extractives', 'finance', 'agriculture', 'tech', 'logistics'],
  NZ: ['agriculture', 'tourism', 'tech', 'logistics', 'energy'],
  PK: ['agriculture', 'manufacturing', 'logistics', 'retail', 'energy'],
  BD: ['manufacturing', 'agriculture', 'logistics', 'retail', 'energy'],
  IQ: ['energy', 'public', 'agriculture', 'construction', 'logistics'],
  SY: ['agriculture', 'public', 'manufacturing', 'logistics', 'energy'],
  YE: ['agriculture', 'logistics', 'public', 'energy', 'retail'],
  SD: ['agriculture', 'extractives', 'logistics', 'public', 'manufacturing'],
  LY: ['energy', 'logistics', 'public', 'agriculture', 'construction'],
  DZ: ['energy', 'agriculture', 'manufacturing', 'logistics', 'retail'],
  MA: ['tourism', 'agriculture', 'manufacturing', 'logistics', 'energy'],
  TN: ['tourism', 'agriculture', 'manufacturing', 'logistics', 'energy'],
  CL: ['extractives', 'agriculture', 'manufacturing', 'logistics', 'energy'],
  CO: ['agriculture', 'extractives', 'manufacturing', 'logistics', 'tourism'],
  PE: ['extractives', 'agriculture', 'manufacturing', 'tourism', 'logistics'],
  VE: ['energy', 'agriculture', 'manufacturing', 'retail', 'logistics'],
};

const WEIGHT_CURVE = [0.38, 0.26, 0.2, 0.1, 0.06];

/**
 * Normalized sector weights for a country (sums to ~1).
 * @param {string} iso2
 * @returns {Record<string, number>}
 */
export function sectorWeightsForCountry(iso2) {
  const c = String(iso2 || '').toUpperCase();
  const list = COUNTRY_PRIMARY_SECTORS[c];
  if (!list?.length) return seededSectorWeights(c);
  const w = {};
  list.forEach((s, i) => {
    const add = WEIGHT_CURVE[i] ?? 0.05;
    w[s] = (w[s] || 0) + add;
  });
  const sum = Object.values(w).reduce((a, b) => a + b, 0) || 1;
  for (const k of Object.keys(w)) w[k] /= sum;
  return w;
}

function seededSectorWeights(iso2) {
  const sectors = ['tech', 'manufacturing', 'agriculture', 'logistics', 'energy', 'retail', 'finance', 'tourism'];
  let h = 0;
  for (let i = 0; i < iso2.length; i++) h = (h * 31 + iso2.charCodeAt(i)) >>> 0;
  const w = {};
  for (let i = 0; i < sectors.length; i++) {
    const x = ((h >>> (i * 3)) % 1000) / 1000;
    w[sectors[i]] = 0.08 + x * 0.22;
  }
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(w)) w[k] /= sum;
  return w;
}

/**
 * Top clusters for UI lists.
 * @param {string} iso2
 * @param {number} [n]
 * @returns {{ sector: string, weight: number }[]}
 */
export function topEmploymentClusters(iso2, n = 5) {
  const w = sectorWeightsForCountry(iso2);
  return Object.entries(w)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([sector, weight]) => ({ sector, weight }));
}
