import { getCountryIntelligenceBaseline } from './countryIntelligenceService.js';
import { sectorWeightsForCountry, topEmploymentClusters } from './countryEmploymentClusters.js';

/** Human labels for work-sector selector */
export const WORK_SECTORS = {
  general: 'General / mixed / undecided',
  tech: 'Technology & IT',
  finance: 'Finance, law & professional services',
  healthcare: 'Healthcare & life sciences',
  manufacturing: 'Manufacturing & industry',
  energy: 'Energy & utilities',
  agriculture: 'Agriculture & food systems',
  logistics: 'Logistics, trade & transport',
  creative: 'Creative, media & marketing',
  education: 'Education & research',
  public: 'Public sector & NGOs',
  extractives: 'Mining, oil & gas',
  tourism: 'Hospitality & tourism',
  retail: 'Retail & consumer services',
  construction: 'Construction & real estate',
};

/**
 * Relative cost-of-living pressure 0..1 (higher = more USD/month needed). Stylized index.
 * @param {string} iso2
 */
export function costOfLivingPressureIndex(iso2) {
  const c = String(iso2 || '').toUpperCase();
  let h = 2166136261;
  for (let i = 0; i < c.length; i++) {
    h ^= c.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hiCost = new Set(['CH', 'SG', 'HK', 'AE', 'US', 'AU', 'JP', 'KR', 'IL', 'NO', 'DK']);
  const midCost = new Set(['GB', 'FR', 'DE', 'NL', 'SE', 'CA', 'IT', 'ES', 'NZ', 'TW']);
  if (hiCost.has(c)) return 0.72 + ((h >>> 0) % 80) / 400;
  if (midCost.has(c)) return 0.45 + ((h >>> 8) % 100) / 400;
  return 0.22 + ((h >>> 16) % 120) / 400;
}

/**
 * How well does destination employment structure match the user's sector? 0..1
 * @param {string} countryIso2
 * @param {string} workSector
 */
export function sectorAlignmentScore(countryIso2, workSector) {
  const ws = String(workSector || 'general').toLowerCase();
  if (ws === 'general') return 0.55;
  const w = sectorWeightsForCountry(countryIso2);
  const direct = w[ws] ?? 0;
  const adjacency = {
    tech: ['finance', 'logistics', 'manufacturing'],
    finance: ['tech', 'construction', 'logistics'],
    healthcare: ['education', 'public'],
    education: ['healthcare', 'public'],
  };
  let bonus = 0;
  const adj = adjacency[ws];
  if (adj) {
    for (const a of adj) {
      if (w[a]) bonus += 0.04 * w[a];
    }
  }
  return Math.min(1, 0.15 + 2.2 * direct + bonus);
}

/**
 * Remote work reduces need for local sector depth.
 * @param {'none'|'partial'|'full'} remoteWorkCapability
 */
export function remoteWorkMitigation(remoteWorkCapability) {
  const m = { none: 0, partial: 0.35, full: 0.72 };
  return m[remoteWorkCapability] ?? 0;
}

/**
 * Composite job prospect index 0..1 given geopolitical accessibility and language fit.
 * @param {string} countryIso2
 * @param {import('../types.js').MobilityScenario} scenario
 * @param {import('../types.js').CountryWorldSignals} signals
 */
export function localJobProspectIndex(countryIso2, scenario, signals) {
  const align = sectorAlignmentScore(countryIso2, scenario.workSector || 'general');
  const remote = remoteWorkMitigation(scenario.remoteWorkCapability);
  const effectiveAlign = align * (1 - remote) + 0.72 * remote;
  const mig = signals?.migrationAccessibility ?? 0.5;
  const econ = signals?.economicResilience ?? 0.5;
  const lang = scenario.languageAdaptabilityScore ?? 0.5;
  return Math.max(0, Math.min(1, 0.35 * effectiveAlign + 0.25 * mig + 0.22 * econ + 0.18 * lang));
}

/** Baseline monthly burn for modeling (min 1 USD to avoid div-by-zero). */
export function baselineMonthlySpendUsd(scenario) {
  return Math.max(1, Number(scenario.monthlyEssentialSpendUsd) || 3500);
}

/**
 * Liquid assets used for runway math: explicit USD, or months × baseline spend.
 * @param {import('../types.js').MobilityScenario} scenario
 */
export function effectiveLiquidAssetsUsd(scenario) {
  const burn = baselineMonthlySpendUsd(scenario);
  const mode = scenario.financialInputMode || 'liquid_assets';
  if (mode === 'runway_months') {
    const months = Math.max(0, Number(scenario.runwayMonthsBaseline) || 0);
    return months * burn;
  }
  return Math.max(0, Number(scenario.liquidAssetsUsd) || 0);
}

/**
 * Months of runway from liquid assets vs spend, adjusted for destination COL.
 * @param {import('../types.js').MobilityScenario} scenario
 */
export function runwayMonthsAtDestination(scenario, destinationIso2) {
  const assets = effectiveLiquidAssetsUsd(scenario);
  const burn = baselineMonthlySpendUsd(scenario);
  const col = costOfLivingPressureIndex(destinationIso2);
  const baselineCol = 0.42;
  const adjustedBurn = burn * (0.55 + 0.45 * (col / baselineCol));
  if (assets <= 0) return 0;
  return assets / adjustedBurn;
}

/**
 * 0..1 comfort from financial cushion when not seeking local work.
 * @param {import('../types.js').MobilityScenario} scenario
 * @param {string} destinationIso2
 */
export function passiveIncomeCushionScore(scenario, destinationIso2) {
  const months = runwayMonthsAtDestination(scenario, destinationIso2);
  const long = Math.min(1, months / 36);
  const mid = Math.min(1, months / 18);
  return Math.max(0, Math.min(1, 0.35 * long + 0.65 * mid));
}

/**
 * Livelihood viability for ranking destinations 0..1
 * @param {string} countryIso2
 * @param {import('../types.js').MobilityScenario} scenario
 * @param {import('../types.js').CountryWorldSignals} signals
 */
export function livelihoodViabilityScore(countryIso2, scenario, signals) {
  const needWork = Boolean(scenario.requiresLocalEmployment);
  if (needWork) {
    return localJobProspectIndex(countryIso2, scenario, signals);
  }
  const cushion = passiveIncomeCushionScore(scenario, countryIso2);
  const pol = signals?.politicalStability ?? 0.5;
  const inf = signals?.infrastructureContinuity ?? 0.5;
  return Math.max(0, Math.min(1, 0.5 * cushion + 0.28 * pol + 0.22 * inf));
}

/**
 * Rich summary for export + UI
 * @param {string} countryIso2
 * @param {import('../types.js').MobilityScenario} scenario
 * @param {import('../types.js').CountryWorldSignals} signals
 */
export function buildLivelihoodEconomicsSummary(countryIso2, scenario, signals) {
  const iso = String(countryIso2 || '').toUpperCase();
  const clusters = topEmploymentClusters(iso, 6);
  const align = sectorAlignmentScore(iso, scenario.workSector || 'general');
  const prospects = localJobProspectIndex(iso, scenario, signals);
  const col = costOfLivingPressureIndex(iso);
  const months = runwayMonthsAtDestination(scenario, iso);
  const intel = getCountryIntelligenceBaseline(iso);
  const needWork = Boolean(scenario.requiresLocalEmployment);

  let narrative;
  if (needWork) {
    narrative =
      align >= 0.62
        ? 'Destination employment mix is a solid match for your sector; focus on visa pathways and language proof.'
        : align >= 0.42
          ? 'Sector fit is moderate — plan for pivot, credential recognition, or remote hybrid income.'
          : 'Sector fit is weak — expect longer job search or consider adjacent roles / remote-first employers.';
  } else {
    narrative =
      months >= 24
        ? 'Runway vs modeled spend looks comfortable for a non-worker / passive-income posture at this destination.'
        : months >= 12
          ? 'Runway is workable but thin for shocks — prioritize low-friction banking and stable housing.'
          : 'Runway is tight — favor lower COL corridors or defer moves until liquidity improves.';
  }

  return {
    country: iso,
    requiresLocalEmployment: needWork,
    workSector: scenario.workSector || 'general',
    workSectorLabel: WORK_SECTORS[scenario.workSector] || WORK_SECTORS.general,
    topIndustryClusters: clusters.map((c) => ({
      sector: c.sector,
      label: WORK_SECTORS[c.sector] || c.sector,
      weight: c.weight,
    })),
    sectorAlignmentScore: align,
    localJobProspectIndex: prospects,
    costOfLivingPressureIndex: col,
    runwayMonthsModeled: Math.round(months * 10) / 10,
    financialInputMode: scenario.financialInputMode || 'liquid_assets',
    runwayMonthsBaseline: Number(scenario.runwayMonthsBaseline) || 0,
    liquidAssetsUsd: effectiveLiquidAssetsUsd(scenario),
    monthlyEssentialSpendUsd: Number(scenario.monthlyEssentialSpendUsd) || 0,
    economicDepthPrior: intel.economicDepth,
    narrative,
  };
}
