import { getCountryIntelligenceBaseline } from './countryIntelligenceService.js';

/**
 * Economic resilience after simulated financial fragmentation.
 * @param {string} iso2
 * @param {number} financialFragmentationDelta -1..1 from simulation
 */
export function economicResilienceAfterShock(iso2, financialFragmentationDelta = 0) {
  const { economicDepth } = getCountryIntelligenceBaseline(iso2);
  const frag = Math.max(-1, Math.min(1, financialFragmentationDelta));
  return Math.max(0.05, Math.min(1, economicDepth * (1 - 0.35 * frag)));
}
