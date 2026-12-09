import { MOBILITY_GRAPH_COUNTRIES, COUNTRY_CENTROIDS } from '../data/countryCentroids.js';

/**
 * @param {[number, number]} a [lon, lat]
 * @param {[number, number]} b [lon, lat]
 */
export function haversineKm(a, b) {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * @param {string} fromIso2
 * @param {string} toIso2
 */
export function haversineKmBetweenCountries(fromIso2, toIso2) {
  const a = COUNTRY_CENTROIDS[fromIso2];
  const b = COUNTRY_CENTROIDS[toIso2];
  if (!a || !b) return NaN;
  return haversineKm(a, b);
}

/**
 * Directed feasibility as used by the planner (destination accessibility + distance cap).
 * @param {string} fromIso2
 * @param {string} toIso2
 * @param {import('../types.js').WorldState} worldState
 */
export function isFeasibleMobilityEdge(fromIso2, toIso2, worldState) {
  const sTo = worldState.byCountry[toIso2];
  if (!sTo) return false;
  if (sTo.migrationAccessibility < 0.08) return false;
  const dist = haversineKmBetweenCountries(fromIso2, toIso2);
  if (!Number.isFinite(dist) || dist > 12000) return false;
  return true;
}

/**
 * Undirected edges for map drawing: show a link if movement is feasible in at least one direction.
 * @param {import('../types.js').WorldState} worldState
 * @returns {[string, string][]}
 */
export function enumerateFeasibleUndirectedEdges(worldState) {
  const out = [];
  const nodes = MOBILITY_GRAPH_COUNTRIES;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (isFeasibleMobilityEdge(a, b, worldState) || isFeasibleMobilityEdge(b, a, worldState)) {
        out.push([a, b]);
      }
    }
  }
  return out;
}
