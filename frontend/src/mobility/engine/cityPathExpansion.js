import {
  citiesInCountry,
  cityIdBelongsToCountry,
  defaultCityForCountry,
  getCityById,
} from '../data/cityHubs.js';
import { haversineKm } from '../services/mobilityFeasibleGraph.js';

/**
 * Pick city in `countryIso2` minimizing great-circle distance to a target lon/lat.
 * @param {string} countryIso2
 * @param {number} lon
 * @param {number} lat
 * @returns {import('../types.js').CityHub}
 */
function nearestCityInCountryTo(countryIso2, lon, lat) {
  const list = citiesInCountry(countryIso2);
  if (!list.length) return defaultCityForCountry(countryIso2);
  let best = list[0];
  let bestD = Infinity;
  for (const c of list) {
    const d = haversineKm([c.lon, c.lat], [lon, lat]);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/**
 * Map each country on the planner path to a concrete hub city (origin / corridor / destination).
 *
 * @param {string[]} countryPath ISO2 sequence from the country-level graph
 * @param {import('../types.js').MobilityScenario} scenario
 * @returns {import('../types.js').CityHub[]}
 */
export function expandCountryPathToCityStops(countryPath, scenario) {
  if (!countryPath?.length) return [];
  const n = countryPath.length;

  /** @type {import('../types.js').CityHub[]} */
  const out = [];

  for (let i = 0; i < n; i++) {
    const country = countryPath[i];

    if (i === 0) {
      const oc = scenario.originCityId;
      if (oc && cityIdBelongsToCountry(oc, country)) {
        const city = getCityById(oc);
        if (city) {
          out.push(city);
          continue;
        }
      }
      out.push(defaultCityForCountry(country));
      continue;
    }

    const prev = out[i - 1];
    const isLast = i === n - 1;

    if (isLast) {
      const pref = scenario.preferredDestinationCityId;
      if (pref && cityIdBelongsToCountry(pref, country)) {
        const city = getCityById(pref);
        if (city) {
          out.push(city);
          continue;
        }
      }
      out.push(nearestCityInCountryTo(country, prev.lon, prev.lat));
      continue;
    }

    const nextCountry = countryPath[i + 1];
    const nextAnchor = defaultCityForCountry(nextCountry);
    out.push(nearestCityInCountryTo(country, nextAnchor.lon, nextAnchor.lat));
  }

  return out;
}
