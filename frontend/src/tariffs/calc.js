/**
 * Landed cost math for a US import. Pure functions, no network.
 * Fee figures: CBP user fee notice for fiscal year 2027 (effective Oct 1, 2026).
 */
export const FEES = {
  fiscalYear: 'FY2027 (from Oct 1, 2026)',
  mpfRate: 0.003464,
  mpfMin: 34.58,
  mpfMax: 670.86,
  hmfRate: 0.00125,
};

/** "Free" -> 0, "2.5%" -> 2.5, "5.7¢/kg + 2%" -> 2 with hasSpecific. */
export function parseRate(text) {
  const t = String(text ?? '').trim();
  if (!t) return { percent: null, hasSpecific: false };
  if (/^free\b/i.test(t)) return { percent: 0, hasSpecific: false };
  const pct = t.match(/(\d+(?:\.\d+)?)\s*%/);
  const hasSpecific = /¢|\$|\/(kg|t|no|liter|doz|pr|m2|kg\b)|per\b/i.test(t.replace(/(\d+(?:\.\d+)?)\s*%/, ''));
  return { percent: pct ? Number(pct[1]) : (hasSpecific ? 0 : null), hasSpecific };
}

export function mpf(value, { usmca = false } = {}) {
  if (usmca) return 0; // USMCA-originating goods are exempt from the MPF
  if (!(value > 0)) return 0;
  return Math.round(Math.min(FEES.mpfMax, Math.max(FEES.mpfMin, value * FEES.mpfRate)) * 100) / 100;
}

export function hmf(value, mode) {
  return mode === 'ocean' && value > 0 ? value * FEES.hmfRate : 0;
}

/**
 * Country-of-origin duty (Section 301, U.S. note 52) as a percent of value.
 * layer: { kind: 'add' | 'cap', percent, extra? } from /api/tariffs/layers, or null.
 * 'cap' countries top the total up to the cap; goods under a Section 232 program and
 * USMCA-qualifying goods from Mexico or Canada pay none.
 */
export function countryDutyPercent(layer, { basePercent = 0, section232 = false, usmca = false } = {}) {
  if (!layer || section232 || usmca) return 0;
  const extra = layer.extra?.percent || 0;
  if (layer.kind === 'cap') return Math.max(0, layer.percent - (basePercent || 0)) + extra;
  return layer.percent + extra;
}

const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const round2 = (x) => Math.round(x * 100) / 100;

/**
 * input: { value, baseRatePercent, addOnPercents: number[], extraPercent, usmca,
 *          section232Percent, countryPercent,
 *          mode, freightToBorder, freightAfterBorder, insurance, brokerFee, quantity }
 */
export function landedCost(input) {
  const value = n(input.value);
  const base = input.usmca ? 0 : n(input.baseRatePercent);
  const addOnPct = (input.addOnPercents || []).reduce((s, p) => s + n(p), 0) + n(input.extraPercent);
  const duty = value * base / 100;
  const addOns = value * addOnPct / 100;
  const s232 = value * n(input.section232Percent) / 100;
  const country = value * n(input.countryPercent) / 100;
  const mpfFee = mpf(value, { usmca: input.usmca });
  const hmfFee = hmf(value, input.mode);
  const freight = n(input.freightToBorder) + n(input.freightAfterBorder);
  const other = n(input.insurance) + n(input.brokerFee);
  const dutiesAndFees = duty + addOns + s232 + country + mpfFee + hmfFee;
  const total = value + freight + other + dutiesAndFees;
  const qty = n(input.quantity);
  return {
    duty: round2(duty),
    addOns: round2(addOns),
    addOnPercent: round2(addOnPct),
    section232: round2(s232),
    countryDuty: round2(country),
    mpf: round2(mpfFee),
    hmf: round2(hmfFee),
    freight: round2(freight),
    other: round2(other),
    dutiesAndFees: round2(dutiesAndFees),
    total: round2(total),
    effectiveRate: value > 0 ? round2((dutiesAndFees / value) * 100) : 0,
    perUnit: qty > 0 ? round2(total / qty) : null,
  };
}
