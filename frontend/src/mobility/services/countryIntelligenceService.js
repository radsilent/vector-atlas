/**
 * Country intelligence baselines (deterministic seed layer). Replace with API-backed service when available.
 * Explicit tiers encode “stable institutions + capacity” vs fragile states so autonomous routing
 * does not randomly prefer arbitrary ISO codes from a hash.
 * @param {string} iso2
 * @returns {{ baselineStability: number, economicDepth: number, governanceQuality: number }}
 */
export function getCountryIntelligenceBaseline(iso2) {
  const c = String(iso2 || '').toUpperCase();
  const preset = INTEL_PRESETS[c];
  if (preset) return { ...preset };

  // Fallback: hash-like spread for any future graph nodes without presets
  let h = 0;
  for (let i = 0; i < c.length; i++) h = (h * 31 + c.charCodeAt(i)) >>> 0;
  const n = (x) => 0.35 + 0.65 * (x % 997) / 997;
  return {
    baselineStability: n(h),
    economicDepth: n(h ^ 0x9e3779b9),
    governanceQuality: n(h ^ 0xdeadbeef),
  };
}

/** @type {Record<string, { baselineStability: number, economicDepth: number, governanceQuality: number }>} */
const T = {
  /** Strong rule-of-law, high-income / high-capacity defaults */
  h: { baselineStability: 0.88, economicDepth: 0.87, governanceQuality: 0.9 },
  /** Major democracies / hubs with solid institutions */
  hm: { baselineStability: 0.8, economicDepth: 0.82, governanceQuality: 0.84 },
  /** Middle income / mixed governance — viable but not “best in class” for wellbeing routing */
  m: { baselineStability: 0.62, economicDepth: 0.64, governanceQuality: 0.66 },
  /** Elevated fragility or sanctions stress */
  l: { baselineStability: 0.42, economicDepth: 0.48, governanceQuality: 0.46 },
  /** Severe conflict / state fragility priors (ACLED still layers on top) */
  vl: { baselineStability: 0.28, economicDepth: 0.36, governanceQuality: 0.3 },
};

const INTEL_PRESETS = {
  NO: T.h,
  DK: T.h,
  CH: T.h,
  NZ: T.h,
  AU: T.h,
  CA: T.h,
  JP: T.h,
  DE: T.h,
  NL: T.h,
  SE: T.h,
  FI: T.h,
  AT: T.h,
  SG: T.h,
  KR: T.h,
  US: T.hm,
  GB: T.hm,
  FR: T.hm,
  IT: T.hm,
  ES: T.hm,
  PT: T.hm,
  IL: T.hm,
  TW: T.hm,
  HK: T.hm,
  AE: T.hm,
  PL: T.hm,
  MY: T.hm,
  SA: T.hm,
  GR: T.hm,
  BR: T.m,
  MX: T.m,
  AR: T.m,
  CL: T.m,
  CO: T.m,
  PE: T.m,
  ZA: T.m,
  TR: T.m,
  TH: T.m,
  VN: T.m,
  PH: T.m,
  ID: T.m,
  IN: T.m,
  CN: T.m,
  KE: T.m,
  EG: T.m,
  BD: T.m,
  NG: T.m,
  ET: T.m,
  PK: T.m,
  TN: T.m,
  MA: T.m,
  DZ: T.m,
  VE: T.l,
  IR: T.l,
  IQ: T.l,
  RU: T.l,
  LY: T.l,
  UA: T.m,
  SY: T.vl,
  YE: T.vl,
  SD: T.vl,
};
