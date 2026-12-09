import { aggregateConflictIntensityByCountry } from './geopoliticalSignalStore.js';
import { getCountryIntelligenceBaseline } from './countryIntelligenceService.js';
import { infrastructureContinuityPrior } from './infrastructureRiskDataset.js';
import { economicResilienceAfterShock } from './economicShockModel.js';
import { relocationCostIndex } from './relocationCostEstimator.js';
import { MOBILITY_GRAPH_COUNTRIES } from '../data/countryCentroids.js';

/**
 * Builds WorldState from live conflict overlay + deterministic service layers.
 * @param {object} opts
 * @param {import('../types.js').MobilityScenario} opts.scenario
 * @param {import('../types.js').SimulationModifiers} [opts.simulation]
 * @param {import('geojson').FeatureCollection | null} [opts.conflictGeoJSON]
 */
export function assembleWorldState({ scenario, simulation = {}, conflictGeoJSON = null }) {
  const conflictByCountry = aggregateConflictIntensityByCountry(conflictGeoJSON);
  const byCountry = {};
  const esc = simulation.militaryEscalationDelta ?? 0;
  const migTight = simulation.migrationRegimeTighteningDelta ?? 0;
  const finFrag = simulation.financialFragmentationDelta ?? 0;
  const supply = simulation.supplyChainDisruptionDelta ?? 0;

  for (const iso of MOBILITY_GRAPH_COUNTRIES) {
    const intel = getCountryIntelligenceBaseline(iso);
    const conflict = conflictByCountry[iso] ?? 0;
    const militaryTargetExposure = Math.min(1, Math.max(0, conflict * 0.85 + 0.15 * esc));
    const economicResilience = economicResilienceAfterShock(iso, finFrag);
    let migrationAccessibility = Math.min(1, Math.max(0, intel.governanceQuality * 0.7 + 0.3 * (1 - militaryTargetExposure)));
    migrationAccessibility = Math.max(0.05, migrationAccessibility * (1 - 0.4 * Math.max(0, migTight)));
    let infrastructureContinuity = infrastructureContinuityPrior(iso) * (1 - 0.35 * Math.max(0, supply));
    infrastructureContinuity = Math.max(0.05, Math.min(1, infrastructureContinuity));
    const politicalStability = Math.min(1, Math.max(0, intel.baselineStability * (1 - 0.5 * militaryTargetExposure) + 0.1 * (1 - esc)));
    const resourceSelfSufficiency = Math.min(1, Math.max(0, 0.45 + 0.55 * intel.economicDepth - 0.2 * finFrag));
    const corridorFailureLikelihood = Math.min(1, Math.max(0, 0.25 + 0.5 * militaryTargetExposure + 0.25 * Math.max(0, supply)));

    byCountry[iso] = {
      militaryTargetExposure,
      economicResilience,
      migrationAccessibility,
      infrastructureContinuity,
      politicalStability,
      resourceSelfSufficiency,
      corridorFailureLikelihood,
    };
  }

  const relocationCostMatrix = (from, to) =>
    relocationCostIndex(from, to, scenario.capitalMobilityLevel);

  return {
    byCountry,
    relocationCostMatrix,
    migrationSaturationSignal: null,
    asOfEpochMs: Date.now(),
  };
}
