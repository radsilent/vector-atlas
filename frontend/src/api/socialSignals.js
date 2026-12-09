/**
 * Social Signals Intelligence API — query, regions, trending.
 * Dev: Vite plugin serves /api/social-signals/* at same origin.
 * Prod: Cloudflare Pages Function at /api/social-signals/*.
 *
 * Use VITE_API_BASE to point to a different backend (e.g. proxy or standalone API).
 */

import { fetchWithRetry } from './fetchWithRetry.js';

function getApiBase() {
  const explicit = import.meta.env?.VITE_API_BASE;
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim().replace(/\/$/, '');
  }
  const baseUrl = typeof import.meta.env?.BASE_URL === 'string' ? import.meta.env.BASE_URL : '';
  return baseUrl.replace(/\/$/, '') || '';
}

const BASE = getApiBase();

/**
 * Fetch top trending events.
 * @param {Object} opts
 * @param {string[]} [opts.sources] - news, events, conflict, disruption
 * @param {string} [opts.timeRange] - 24h, 7d
 * @param {number} [opts.limit] - max events
 */
export async function fetchSocialSignalsTrending(opts = {}) {
  const params = new URLSearchParams();
  if (opts.sources?.length) params.set('sources', opts.sources.join(','));
  params.set('timeRange', opts.timeRange || '24h');
  params.set('limit', String(opts.limit ?? 15));

  const url = BASE ? `${BASE}/api/social-signals/trending?${params}` : `/api/social-signals/trending?${params}`;
  const res = await fetchWithRetry(url, {
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Social signals trending ${res.status}`);
  return res.json();
}

/**
 * Fetch social signal events with geospatial filters.
 * @param {Object} opts
 * @param {string} [opts.bbox] - minLon,minLat,maxLon,maxLat
 * @param {string} [opts.center] - lon,lat
 * @param {number} [opts.radius] - km
 * @param {string} [opts.keywords] - comma-separated
 * @param {string} [opts.eventType] - conflict, disaster, protest, infrastructure, news
 * @param {string[]} [opts.sources] - news, events, conflict, disruption
 * @param {string} [opts.timeRange] - 24h, 7d, 30d
 * @param {number} [opts.limit] - max events
 */
export async function fetchSocialSignalsQuery(opts = {}) {
  const params = new URLSearchParams();
  if (opts.bbox) params.set('bbox', opts.bbox);
  if (opts.center) params.set('center', opts.center);
  if (opts.radius != null) params.set('radius', String(opts.radius));
  if (opts.keywords) params.set('keywords', opts.keywords);
  if (opts.eventType) params.set('eventType', opts.eventType);
  if (opts.sources?.length) params.set('sources', opts.sources.join(','));
  if (opts.timeRange) params.set('timeRange', opts.timeRange || '24h');
  params.set('limit', String(opts.limit ?? 100));

  const url = BASE ? `${BASE}/api/social-signals/query?${params}` : `/api/social-signals/query?${params}`;
  const res = await fetchWithRetry(url, {
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Social signals query ${res.status}`);
  return res.json();
}

/**
 * Fetch trending disruption regions.
 * @param {Object} opts
 * @param {string} [opts.timeRange] - 24h, 7d
 * @param {number} [opts.limit] - max regions
 */
export async function fetchSocialSignalsRegions(opts = {}) {
  const params = new URLSearchParams();
  if (opts.sources?.length) params.set('sources', opts.sources.join(','));
  params.set('timeRange', opts.timeRange || '24h');
  params.set('limit', String(opts.limit ?? 20));

  const url = BASE ? `${BASE}/api/social-signals/regions?${params}` : `/api/social-signals/regions?${params}`;
  const res = await fetchWithRetry(url, {
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Social signals regions ${res.status}`);
  return res.json();
}
