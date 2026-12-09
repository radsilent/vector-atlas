import { fetchWithRetry } from './fetchWithRetry.js';
const CABLE_API = '/api/telegeography/cable';
const EMPTY = { type: 'FeatureCollection', features: [] };
let cached = null;
export async function loadSubmarineCables() {
  if (cached) return cached;
  try {
    const res = await fetchWithRetry(CABLE_API);
    if (!res.ok) return { routes: EMPTY };
    const geojson = await res.json();
    if (geojson?.type !== 'FeatureCollection' || !Array.isArray(geojson?.features)) return { routes: EMPTY };
    cached = { routes: geojson };
    return cached;
  } catch (e) {
    return { routes: EMPTY };
  }
}
