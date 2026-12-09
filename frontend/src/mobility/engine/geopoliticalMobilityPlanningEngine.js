import { MOBILITY_GRAPH_COUNTRIES, COUNTRY_CENTROIDS } from '../data/countryCentroids.js';
import { migrationApprovalFriction } from '../services/migrationPolicyService.js';
import { corridorClosureProbability } from '../services/corridorPersistenceService.js';
import {
  buildLivelihoodEconomicsSummary,
  effectiveLiquidAssetsUsd,
  livelihoodViabilityScore,
} from '../services/livelihoodEconomics.js';
import { isFeasibleMobilityEdge } from '../services/mobilityFeasibleGraph.js';
import { buildRelocationTimeline } from '../services/relocationTimeline.js';
import { expandCountryPathToCityStops } from './cityPathExpansion.js';

/** @param {import('../types.js').CountryWorldSignals} s */
export function mobilityScore(country, worldState) {
  const s = worldState.byCountry[country];
  if (!s) return 0;
  const invMil = 1 - Math.min(1, Math.max(0, s.militaryTargetExposure));
  return (
    0.25 * invMil +
    0.2 * s.economicResilience +
    0.15 * s.infrastructureContinuity +
    0.15 * s.migrationAccessibility +
    0.15 * s.politicalStability +
    0.1 * s.resourceSelfSufficiency
  );
}

export function finalDestinationDurabilityScore(country, worldState) {
  const s = worldState.byCountry[country];
  if (!s) return 0;
  return (
    0.35 * s.politicalStability +
    0.25 * s.economicResilience +
    0.2 * s.infrastructureContinuity +
    0.2 * (1 - s.corridorFailureLikelihood)
  );
}

export function corridorPersistenceScore(path, worldState, globalEscalation = 0) {
  if (path.length < 2) return 1;
  let p = 1;
  for (let i = 0; i < path.length - 1; i++) {
    const c = corridorClosureProbability(path[i], path[i + 1], globalEscalation);
    p *= 1 - c;
  }
  return Math.max(0, Math.min(1, p));
}

/** Cumulative instability exposure along path (0..1 scale per step). */
export function instabilityExposureOverTime(path, worldState) {
  const series = [];
  let acc = 0;
  for (let i = 0; i < path.length; i++) {
    const s = worldState.byCountry[path[i]];
    const ex = s?.militaryTargetExposure ?? 0.5;
    acc += ex / Math.max(1, path.length);
    series.push({ step: i, country: path[i], cumulativeInstability: Math.min(1, acc), stepExposure: ex });
  }
  return series;
}

function edgeWeight(from, to, worldState, scenario, simulation) {
  if (from === to) return 0;
  const sFrom = worldState.byCountry[from];
  const sTo = worldState.byCountry[to];
  if (!sFrom || !sTo) return 1e9;
  const cost = worldState.relocationCostMatrix(from, to);
  const friction = migrationApprovalFriction(from, to, scenario.citizenships);
  const closure = corridorClosureProbability(to, from, simulation.militaryEscalationDelta ?? 0);
  const instab = 0.5 * (sFrom.militaryTargetExposure + sTo.militaryTargetExposure);
  const reversibility = 0.12 * friction;
  const liv = livelihoodViabilityScore(to, scenario, sTo);
  const livelihoodPenalty = 0.24 * (1 - liv);
  return 1.2 * cost + 1.0 * friction + 0.9 * closure + 0.8 * instab + 0.5 * reversibility + livelihoodPenalty;
}

function neighbors(country, worldState) {
  return MOBILITY_GRAPH_COUNTRIES.filter((c) => c !== country && isFeasibleMobilityEdge(country, c, worldState));
}

function dijkstra(origin, worldState, scenario, simulation, maxSteps) {
  const dist = new Map();
  const prev = new Map();
  const hops = new Map();
  for (const c of MOBILITY_GRAPH_COUNTRIES) {
    dist.set(c, Infinity);
    hops.set(c, Infinity);
  }
  dist.set(origin, 0);
  hops.set(origin, 0);
  const pq = [[0, origin, 0]];
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, u, h] = pq.shift();
    if (d !== dist.get(u) || h !== hops.get(u)) continue;
    if (h >= maxSteps) continue;
    for (const v of neighbors(u, worldState)) {
      const w = edgeWeight(u, v, worldState, scenario, simulation);
      const nd = d + w;
      const nh = h + 1;
      if (nd < dist.get(v) || (Math.abs(nd - dist.get(v)) < 1e-9 && nh < hops.get(v))) {
        dist.set(v, nd);
        hops.set(v, nh);
        prev.set(v, u);
        pq.push([nd, v, nh]);
      }
    }
  }
  return { dist, prev, hops };
}

function reconstruct(prev, target) {
  const path = [];
  let cur = target;
  while (cur) {
    path.push(cur);
    cur = prev.get(cur);
  }
  path.reverse();
  return path;
}

/**
 * Explicit safety / lived-stability emphasis (not the same as overall mobilityScore, which weights migration access heavily).
 * Used to pick an autonomous “where would I want to end up?” target: low violence exposure, durable institutions, functioning infrastructure.
 */
export function safetyAndWellbeingScore(country, worldState) {
  const s = worldState.byCountry[country];
  if (!s) return 0;
  const calm = 1 - Math.min(1, Math.max(0, s.militaryTargetExposure));
  return (
    0.38 * calm +
    0.24 * s.politicalStability +
    0.18 * s.infrastructureContinuity +
    0.12 * s.economicResilience +
    0.08 * (1 - Math.min(1, s.corridorFailureLikelihood))
  );
}

/**
 * 0..1 “liveliness” for map nodes: present safety / quality-of-life signals plus near-term durability
 * (institutions, economy, corridor persistence). Not the same as mobilityScore (migration friction).
 */
export function nodeLivelinessScore(country, worldState) {
  const now = safetyAndWellbeingScore(country, worldState);
  const forward = finalDestinationDurabilityScore(country, worldState);
  return Math.max(0, Math.min(1, 0.52 * now + 0.48 * forward));
}

/**
 * Security / peace layer (0..1): violence exposure, institutions, corridor stress.
 * Drives map node hue (paired with {@link countryQualityOfLifeScore} for saturation).
 */
export function countrySafetyScore(country, worldState) {
  const s = worldState.byCountry[country];
  if (!s) return 0;
  const calm = 1 - Math.min(1, Math.max(0, s.militaryTargetExposure));
  return 0.48 * calm + 0.37 * s.politicalStability + 0.15 * (1 - Math.min(1, s.corridorFailureLikelihood));
}

/**
 * Material quality-of-life layer (0..1): economy, infrastructure, resources.
 */
export function countryQualityOfLifeScore(country, worldState) {
  const s = worldState.byCountry[country];
  if (!s) return 0;
  return 0.38 * s.economicResilience + 0.38 * s.infrastructureContinuity + 0.24 * s.resourceSelfSufficiency;
}

/**
 * HSL fill: hue → safety, saturation → QoL, lightness blends both (readable on dark maps).
 * @returns {{ fill: string, safety: number, qol: number }}
 */
export function mobilityNodeColorCss(country, worldState) {
  const safety = countrySafetyScore(country, worldState);
  const qol = countryQualityOfLifeScore(country, worldState);
  const hue = safety * 118;
  const sat = 28 + qol * 58;
  const light = 34 + (0.45 * safety + 0.55 * qol) * 28;
  return { fill: `hsl(${hue}, ${sat}%, ${light}%)`, safety, qol };
}

function bestAutonomousDestination(origin, scenario, worldState) {
  let best = null;
  let bestScore = -1;
  for (const c of MOBILITY_GRAPH_COUNTRIES) {
    if (c === origin) continue;
    const s = worldState.byCountry[c];
    if (!s) continue;
    const safe = safetyAndWellbeingScore(c, worldState);
    const dur = finalDestinationDurabilityScore(c, worldState);
    const liv = livelihoodViabilityScore(c, scenario, s);
    // Prioritize safety + durability; livelihood is a tie-breaker for settlement viability.
    const combined = 0.48 * safe + 0.32 * dur + 0.2 * liv;
    if (combined > bestScore) {
      bestScore = combined;
      best = c;
    }
  }
  return best;
}

/** User override or autonomous best fit (mobility + durability + livelihood). */
function resolveTargetDestination(origin, scenario, worldState) {
  const pref = String(scenario.preferredDestinationIso2 || '')
    .toUpperCase()
    .trim();
  if (pref && pref !== origin && MOBILITY_GRAPH_COUNTRIES.includes(pref)) return pref;
  return bestAutonomousDestination(origin, scenario, worldState);
}

function planAlphaPath(origin, dest, worldState, scenario, simulation) {
  const { dist, prev } = dijkstra(origin, worldState, scenario, simulation, scenario.maximumRelocationSteps);
  if (dist.get(dest) === Infinity) return [];
  return reconstruct(prev, dest);
}

function planBetaPath(origin, worldState, scenario, simulation) {
  const path = [origin];
  let cur = origin;
  for (let step = 0; step < scenario.maximumRelocationSteps; step++) {
    const ns = neighbors(cur, worldState);
    if (!ns.length) break;
    const curScore = mobilityScore(cur, worldState);
    let best = null;
    let bestGrad = -Infinity;
    for (const n of ns) {
      const nsScore = mobilityScore(n, worldState);
      const grad = nsScore - curScore;
      const w = edgeWeight(cur, n, worldState, scenario, simulation);
      const smooth = grad / (0.15 + w);
      if (smooth > bestGrad) {
        bestGrad = smooth;
        best = n;
      }
    }
    if (!best || bestGrad < 0.01) break;
    path.push(best);
    cur = best;
  }
  return path;
}

function rationaleVectors(path, worldState) {
  return path.map((c, i) => {
    const s = worldState.byCountry[c];
    return {
      country: c,
      mobilityScore: mobilityScore(c, worldState),
      drivers: s
        ? {
            inverseMilitary: 1 - s.militaryTargetExposure,
            economicResilience: s.economicResilience,
            infrastructureContinuity: s.infrastructureContinuity,
            migrationAccessibility: s.migrationAccessibility,
            politicalStability: s.politicalStability,
            resourceSelfSufficiency: s.resourceSelfSufficiency,
          }
        : {},
      stepIndex: i,
    };
  });
}

function expectedCosts(path, worldState, scenario, simulation) {
  let total = 0;
  const phases = [];
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i];
    const to = path[i + 1];
    const c = worldState.relocationCostMatrix(from, to);
    const f = migrationApprovalFriction(from, to, scenario.citizenships);
    const edgeCost = 0.6 * c + 0.4 * f;
    total += edgeCost;
    phases.push({
      from,
      to,
      relocationCostIndex: c,
      approvalFriction: f,
      corridorSurvival: 1 - corridorClosureProbability(from, to, simulation.militaryEscalationDelta ?? 0),
    });
  }
  return { totalIndex: total, phases };
}

function timingWindows(path, scenario) {
  const years = scenario.planningHorizonYears;
  const n = Math.max(1, path.length - 1);
  const slice = years / n;
  return path.slice(1).map((country, i) => ({
    country,
    windowStartYear: i * slice,
    windowEndYear: (i + 1) * slice,
    executionUrgency: 0.35 + 0.65 * ((i + 1) / n),
  }));
}

/**
 * @param {import('../types.js').MobilityScenario} scenario
 * @param {import('../types.js').WorldState} worldState
 * @param {import('../types.js').SimulationModifiers} simulation
 */
export function runGeopoliticalMobilityPlanning(scenario, worldState, simulation = {}) {
  const origin = String(scenario.originCountry).toUpperCase();
  if (!MOBILITY_GRAPH_COUNTRIES.includes(origin)) {
    return {
      error: `Origin ${origin} not in mobility graph corpus`,
      plans: null,
      export: null,
    };
  }
  const dest = resolveTargetDestination(origin, scenario, worldState);
  const pathAlpha = planAlphaPath(origin, dest, worldState, scenario, simulation);
  const pathBeta = planBetaPath(origin, worldState, scenario, simulation);

  function attachLivelihood(path) {
    const last = path[path.length - 1];
    const sig = last ? worldState.byCountry[last] : null;
    return last && sig ? buildLivelihoodEconomicsSummary(last, scenario, sig) : null;
  }

  function withCityStops(countryPath) {
    const cityStops = expandCountryPathToCityStops(countryPath, scenario);
    return {
      cityStops,
      relocationTimeline: buildRelocationTimeline(countryPath, scenario, simulation, { cityStops }),
    };
  }

  const alphaCities = withCityStops(pathAlpha);
  const betaCities = withCityStops(pathBeta);

  const plans = {
    PlanAlpha: {
      label: 'Minimal relocation count, high commitment',
      path: pathAlpha,
      cityStops: alphaCities.cityStops,
      mobilityScores: pathAlpha.map((c) => mobilityScore(c, worldState)),
      corridorPersistence: corridorPersistenceScore(pathAlpha, worldState, simulation.militaryEscalationDelta),
      durability: finalDestinationDurabilityScore(pathAlpha[pathAlpha.length - 1], worldState),
      instabilitySeries: instabilityExposureOverTime(pathAlpha, worldState),
      targetDestination: dest,
      livelihood: attachLivelihood(pathAlpha),
      relocationTimeline: alphaCities.relocationTimeline,
    },
    PlanBeta: {
      label: 'Staged risk-gradient relocation',
      path: pathBeta,
      cityStops: betaCities.cityStops,
      mobilityScores: pathBeta.map((c) => mobilityScore(c, worldState)),
      corridorPersistence: corridorPersistenceScore(pathBeta, worldState, simulation.militaryEscalationDelta),
      durability: finalDestinationDurabilityScore(pathBeta[pathBeta.length - 1], worldState),
      instabilitySeries: instabilityExposureOverTime(pathBeta, worldState),
      targetDestination: pathBeta[pathBeta.length - 1] || null,
      livelihood: attachLivelihood(pathBeta),
      relocationTimeline: betaCities.relocationTimeline,
    },
  };

  const primary = plans.PlanAlpha.path.length ? plans.PlanAlpha : plans.PlanBeta;
  const path = primary.path;
  const primaryCityStops = primary.cityStops || [];
  const costs = expectedCosts(path, worldState, scenario, simulation);
  const timelinePrimary = primary.relocationTimeline;
  const exitPref = scenario.exitCorridorPreference || 'any';
  const exportBundle = {
    exitCorridorPlanning: {
      preference: exitPref,
      notes:
        exitPref === 'any'
          ? 'Default multimodal (air/land/sea not distinguished in corridor graph).'
          : exitPref === 'commercial_sea'
            ? 'Timeline stretched for ferry / cruise / cargo-passenger style sea legs; verify sailings and immigration at each port.'
            : 'Timeline stretched + extra admin for private/chartered vessels clearing major commercial ports (berth, customs, flag, crew).',
    },
    relocationPhases: costs.phases,
    recommendedCountries: [...new Set(path)],
    recommendedCityStops: primaryCityStops.map((c) => ({ id: c.id, countryIso2: c.countryIso2, name: c.name, lon: c.lon, lat: c.lat })),
    rationaleVectors: rationaleVectors(path, worldState),
    riskMetrics: {
      corridorPersistenceScore: primary.corridorPersistence,
      finalDestinationDurabilityScore: primary.durability,
      instabilityExposureOverTime: primary.instabilitySeries,
    },
    expectedCosts: costs,
    timingWindows: timingWindows(path, scenario),
    relocationTimeline: timelinePrimary,
    relocationTimelinesByPlan: {
      PlanAlpha: plans.PlanAlpha.relocationTimeline,
      PlanBeta: plans.PlanBeta.relocationTimeline,
    },
    livelihoodEconomics: {
      notes:
        'Industry clusters are stylized priors for UX, not official labor statistics. Runway uses USD inputs adjusted by a synthetic COL index.',
      scenario: {
        exitCorridorPreference: exitPref,
        workSector: scenario.workSector || 'general',
        requiresLocalEmployment: Boolean(scenario.requiresLocalEmployment),
        financialInputMode: scenario.financialInputMode || 'liquid_assets',
        runwayMonthsBaseline: Number(scenario.runwayMonthsBaseline) || 0,
        liquidAssetsUsd: effectiveLiquidAssetsUsd(scenario),
        monthlyEssentialSpendUsd: Number(scenario.monthlyEssentialSpendUsd) || 0,
        preferredDestinationIso2: scenario.preferredDestinationIso2 || null,
      },
      autonomousTargetDestination: bestAutonomousDestination(origin, scenario, worldState),
      planAlphaTarget: dest,
      byPlan: {
        PlanAlpha: plans.PlanAlpha.livelihood,
        PlanBeta: plans.PlanBeta.livelihood,
      },
    },
  };

  return { plans, export: exportBundle, error: null };
}

export function hashScenarioWorld(scenario, worldState, simulation) {
  // Display-only fields must not invalidate the plan cache
  const { potentialCitizenships: _omitPotentialCit, ...scenarioForHash } = scenario || {};
  const payload = JSON.stringify({ scenario: scenarioForHash, simulation, asOf: worldState.asOfEpochMs });
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `gmp:${(h >>> 0).toString(16)}`;
}
