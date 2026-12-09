import { fetchWithRetry } from './fetchWithRetry.js';

const BASE = '';
const PRIORITY_CONFLICT_COUNTRIES = ['Iran', 'Israel', 'Ukraine', 'Syria', 'Yemen', 'Palestine', 'Sudan'];
const COUNTRY_ALIASES = {
  Iran: ['Iran', 'Iran (Islamic Republic of)'],
};
const AIS_RELAY_HINT = 'Run the AIS relay: npm run relay:ais (needs AISSTREAM_API_KEY in .env.local).';

async function readJsonSafely(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function toAISFeatureCollection(data) {
  if (data?.type === 'FeatureCollection' && Array.isArray(data.features)) return data;

  const vessels = data?.vessels ?? data?.features ?? [];
  const features = vessels
    .filter((v) => {
      const lat = v?.geometry?.coordinates?.[1] ?? v?.lat ?? v?.latitude;
      const lon = v?.geometry?.coordinates?.[0] ?? v?.lon ?? v?.longitude;
      return Number.isFinite(Number(lat)) && Number.isFinite(Number(lon));
    })
    .map((v) => {
      const geom = v?.geometry;
      const lat = geom?.coordinates?.[1] ?? v?.lat ?? v?.latitude;
      const lon = geom?.coordinates?.[0] ?? v?.lon ?? v?.longitude;
      const props = v?.properties ?? v ?? {};
      return {
        type: 'Feature',
        id: v?.id ?? props.mmsi ?? `v-${lon}-${lat}`,
        geometry: { type: 'Point', coordinates: [Number(lon), Number(lat)] },
        properties: {
          kind: 'vessel',
          shipname: props.shipname,
          mmsi: props.mmsi,
          destination: props.destination,
          course: props.cog ?? props.course,
          cog: props.cog ?? props.course,
          source: 'AIS',
        },
      };
    });

  return { type: 'FeatureCollection', features };
}

const ACLED_LIMIT = 20000;

function getPriorityUrls(base, days) {
  const urls = [`${base}/api/acled?days=${days}&limit=${ACLED_LIMIT}`];
  for (const country of PRIORITY_CONFLICT_COUNTRIES) {
    const names = COUNTRY_ALIASES[country] || [country];
    for (const name of names) {
      urls.push(`${base}/api/acled?days=${days}&limit=${ACLED_LIMIT}&country=${encodeURIComponent(name)}`);
    }
  }
  return urls;
}

export async function fetchACLED(input = 30) {
  const options = typeof input === 'number' ? { days: input } : (input || {});
  const days = options.days ?? 30;
  const country = options.country || '';
  const usePriorityFetch = options.priorityCountries !== false && !country;

  if (!usePriorityFetch) {
    const params = new URLSearchParams();
    if (days) params.set('days', String(days));
    if (country) params.set('country', country);
    params.set('limit', String(ACLED_LIMIT));
    const res = await fetchWithRetry(`${BASE}/api/acled?${params.toString()}`, { headers: { accept: 'application/json' }, cache: 'no-store' });
    const data = await readJsonSafely(res);
    if (!res.ok) return { type: 'FeatureCollection', features: [], error: data?.error || `ACLED ${res.status}` };
    return data;
  }

  const seen = new Set();
  const features = [];
  const errors = [];

  const results = await Promise.all(getPriorityUrls(BASE, days).map(async (url) => {
    try {
      const res = await fetchWithRetry(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
      const data = await readJsonSafely(res);
      if (!res.ok) return { features: [], error: data?.error || `ACLED ${res.status}` };
      return data;
    } catch (error) {
      return { features: [], error: String(error?.message || error) };
    }
  }));

  for (const data of results) {
    if (data?.error) errors.push(data.error);
    for (const feature of data?.features ?? data?.data ?? []) {
      const id = feature?.id || `${feature?.geometry?.coordinates?.[0]}-${feature?.geometry?.coordinates?.[1]}`;
      if (seen.has(id)) continue;
      seen.add(id);
      features.push(feature);
    }
  }

  return { type: 'FeatureCollection', features, error: errors[0] };
}

export async function fetchOpenSky() {
  try {
    const res = await fetchWithRetry(`${BASE}/api/opensky`, { headers: { accept: 'application/json' } });
    const data = await readJsonSafely(res);
    if (!res.ok) {
      return { type: 'FeatureCollection', features: [], error: data?.error || `OpenSky ${res.status}` };
    }
    if (!data) {
      return { type: 'FeatureCollection', features: [], error: 'OpenSky returned invalid JSON' };
    }
    return data;
  } catch (error) {
    return { type: 'FeatureCollection', features: [], error: String(error?.message || error) };
  }
}

export async function fetchAIS() {
  const urls = import.meta.env.DEV
    ? [
        `${BASE}/api/ais/snapshot`,
        `${BASE}/api/ais`,
      ]
    : [
        `${BASE}/api/ais/snapshot`,
        `${BASE}/api/wm/ais-snapshot`,
        `${BASE}/api/ais`,
      ];

  let lastError = '';
  for (const url of urls) {
    try {
      const res = await fetchWithRetry(
        url,
        { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) },
        { maxRetries: 1 },
      );
      const data = await readJsonSafely(res);
      if (!res.ok) {
        lastError = data?.error || `AIS ${res.status}`;
        continue;
      }
      if (!data) {
        lastError = 'AIS returned invalid JSON';
        continue;
      }
      if (data?.ok === false && data?.error) {
        lastError = data.error;
        continue;
      }
      return toAISFeatureCollection(data);
    } catch (error) {
      lastError = String(error?.message || error);
    }
  }

  return { type: 'FeatureCollection', features: [], error: lastError || AIS_RELAY_HINT };
}
