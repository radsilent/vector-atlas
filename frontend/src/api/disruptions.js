/**
 * Disruptions API — supply chain disruptions (UCDP conflicts) for map overlay.
 * Returns GeoJSON FeatureCollection (from Supabase via /api/disruptions).
 */

import { fetchWithRetry } from './fetchWithRetry.js';

const BASE = (typeof import.meta.env?.BASE_URL === 'string' ? import.meta.env.BASE_URL : '').replace(/\/$/, '') || '';

async function readJsonSafely(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Fetch disruptions as GeoJSON FeatureCollection for map plotting.
 * Tolerates 404 / HTML error pages (dev without plugin, preview, proxy) like fetchACLED.
 * @returns {Promise<{ type: 'FeatureCollection', features: Array }>}
 */
export async function fetchDisruptions() {
  const url = `${BASE}/api/disruptions`;
  try {
    const res = await fetchWithRetry(url, { headers: { accept: 'application/json' } }, { maxRetries: 1 });
    const data = await readJsonSafely(res);
    if (!res.ok) {
      return { type: 'FeatureCollection', features: [], error: data?.error || `Disruptions ${res.status}` };
    }
    if (data?.type === 'FeatureCollection' && Array.isArray(data.features)) return data;
    return { type: 'FeatureCollection', features: [], error: 'Disruptions returned invalid JSON' };
  } catch (e) {
    return { type: 'FeatureCollection', features: [], error: String(e?.message || e) };
  }
}
