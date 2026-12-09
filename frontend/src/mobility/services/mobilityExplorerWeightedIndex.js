/**
 * Single composite for sorting mobility corpus tables (Data Explorer · Global mobility rankings).
 * Blends path mobility, map node color drivers (hue/sat), live conflict intensity, and intelligence priors.
 *
 * Weights sum to 1. Higher = more favorable on a “stability + mobility + capacity” read.
 */
export const MOBILITY_EXPLORER_WEIGHTED_INDEX_WEIGHTS = {
  mobilityScore: 0.25,
  mapSafety: 0.2,
  mapQoL: 0.2,
  liveConflictCalm: 0.15,
  governanceQuality: 0.1,
  priorInstEcon: 0.1,
};

function clamp01(x) {
  const n = Number(x);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/**
 * @param {object} p
 * @param {number} [p.mobilityScore]
 * @param {number} [p.mapSafety] — same as {@link countrySafetyScore} / map hue driver
 * @param {number} [p.mapQoL] — same as {@link countryQualityOfLifeScore} / map saturation driver
 * @param {number} [p.conflictIntensity] — live ACLED + disruptions aggregate 0..1 (same as explorer conflict nodes)
 * @param {number} [p.governanceQuality] — intelligence prior
 * @param {number} [p.instStability] — intelligence prior (baseline institutional stability)
 * @param {number} [p.econDepth] — intelligence prior (economic depth)
 * @returns {number} 0..1
 */
export function mobilityExplorerWeightedIndex(p) {
  const w = MOBILITY_EXPLORER_WEIGHTED_INDEX_WEIGHTS;
  const mob = clamp01(p.mobilityScore);
  const safe = clamp01(p.mapSafety);
  const qol = clamp01(p.mapQoL);
  const ci = clamp01(p.conflictIntensity);
  const gov = clamp01(p.governanceQuality);
  const inst = clamp01(p.instStability);
  const econ = clamp01(p.econDepth);
  const priorBlend = 0.5 * inst + 0.5 * econ;
  return (
    w.mobilityScore * mob +
    w.mapSafety * safe +
    w.mapQoL * qol +
    w.liveConflictCalm * (1 - ci) +
    w.governanceQuality * gov +
    w.priorInstEcon * priorBlend
  );
}

export function mobilityExplorerWeightedIndexTooltip() {
  const w = MOBILITY_EXPLORER_WEIGHTED_INDEX_WEIGHTS;
  return [
    `Weighted sort index (0–1): ${(w.mobilityScore * 100).toFixed(0)}% path mobility`,
    `${(w.mapSafety * 100).toFixed(0)}% map hue (safety / stability)`,
    `${(w.mapQoL * 100).toFixed(0)}% map saturation (QoL / infrastructure)`,
    `${(w.liveConflictCalm * 100).toFixed(0)}% inverse live conflict intensity (ACLED + conflict-like disruptions)`,
    `${(w.governanceQuality * 100).toFixed(0)}% governance prior`,
    `${(w.priorInstEcon * 100).toFixed(0)}% mean(institutional stability, economic depth) priors`,
  ].join(' · ');
}
