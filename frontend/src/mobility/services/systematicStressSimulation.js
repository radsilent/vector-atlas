import { aggregateConflictIntensityByCountry } from './geopoliticalSignalStore.js';
import { getCountryIntelligenceBaseline } from './countryIntelligenceService.js';
import { MOBILITY_GRAPH_COUNTRIES } from '../data/countryCentroids.js';

/** @typedef {import('../types.js').SimulationModifiers} SimulationModifiers */

function clamp01(x) {
  return Math.min(1, Math.max(0, x));
}

function clamp11(x) {
  return Math.min(1, Math.max(-1, x));
}

const STRESS_KEYS = /** @type {const} */ ([
  'militaryEscalationDelta',
  'migrationRegimeTighteningDelta',
  'financialFragmentationDelta',
  'supplyChainDisruptionDelta',
]);

/**
 * Derive global simulation stress from the same live layers as the map: ACLED + disruptions
 * GeoJSON, combined with deterministic country-intelligence priors (governance, economic depth).
 *
 * Values are 0..1 “systemic” deltas suitable for {@link assembleWorldState}; they represent
 * what the feeds + priors imply before any user slider adjustment.
 *
 * @param {{ features?: Array<{ properties?: Record<string, unknown> }> } | null} conflictGeoJSON
 * @param {{ graphCountries?: string[] }} [opts]
 * @returns {SimulationModifiers & { meta: Record<string, number> }}
 */
export function deriveSystematicStressSimulation(conflictGeoJSON, opts = {}) {
  const graph = opts.graphCountries?.length ? opts.graphCountries : MOBILITY_GRAPH_COUNTRIES;
  const conflictByCountry = aggregateConflictIntensityByCountry(conflictGeoJSON);

  let sumIntensity = 0;
  let sumGovFriction = 0;
  let sumFinFrag = 0;
  const n = graph.length || 1;
  let maxIntensity = 0;
  for (const iso of graph) {
    const inten = clamp01(conflictByCountry[iso] ?? 0);
    sumIntensity += inten;
    maxIntensity = Math.max(maxIntensity, inten);
    const intel = getCountryIntelligenceBaseline(iso);
    sumGovFriction += inten * (1 - intel.governanceQuality);
    sumFinFrag += inten * (1 - intel.economicDepth);
  }
  const meanIntensity = sumIntensity / n;
  const meanGovFriction = sumGovFriction / n;
  const meanFinFrag = sumFinFrag / n;

  const feats = conflictGeoJSON?.features ?? [];
  let acledCount = 0;
  let disruptionCount = 0;
  for (const f of feats) {
    const src = String(f?.properties?.source ?? '');
    if (src === 'Disruptions') disruptionCount += 1;
    else acledCount += 1;
  }
  const totalPts = Math.max(1, acledCount + disruptionCount);
  const disruptionShare = disruptionCount / totalPts;
  const volumeSignal = Math.min(1, Math.log1p(acledCount) / Math.log1p(900));

  const militaryEscalationDelta = clamp11(
    clamp01(0.42 * meanIntensity + 0.38 * maxIntensity + 0.2 * volumeSignal),
  );
  const migrationRegimeTighteningDelta = clamp11(clamp01(0.58 * meanGovFriction + 0.28 * meanIntensity));
  const financialFragmentationDelta = clamp11(clamp01(0.62 * meanFinFrag + 0.22 * meanIntensity));
  const supplyChainDisruptionDelta = clamp11(
    clamp01(0.48 * disruptionShare + 0.32 * meanIntensity + 0.2 * Math.min(1, disruptionCount / 220)),
  );

  return {
    militaryEscalationDelta,
    migrationRegimeTighteningDelta,
    financialFragmentationDelta,
    supplyChainDisruptionDelta,
    meta: {
      meanConflictIntensity: meanIntensity,
      maxConflictIntensity: maxIntensity,
      acledCount,
      disruptionCount,
      disruptionShare,
    },
  };
}

/**
 * @param {SimulationModifiers} systematic
 * @param {SimulationModifiers} adjustments — user sliders (−1..1), default extra stress
 * @returns {SimulationModifiers}
 */
export function mergeSystematicAndAdjustments(systematic, adjustments = {}) {
  /** @type {SimulationModifiers} */
  const out = {};
  for (const k of STRESS_KEYS) {
    const s = systematic[k] ?? 0;
    const a = adjustments[k] ?? 0;
    out[k] = clamp11(s + a);
  }
  return out;
}
