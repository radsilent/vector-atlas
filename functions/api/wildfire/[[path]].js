/**
 * Cloudflare Pages Function: NASA FIRMS wildfire detections.
 * Requires: NASA_FIRMS_API_KEY in env (free at https://firms.modaps.eosdis.nasa.gov/api/map_key)
 * CSV endpoint: /api/area/csv/{source}/{key}/{area}
 */

const CACHE_TTL = 15 * 60;

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('cache-control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

function parseCsvToGeoJSON(csv) {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return { type: 'FeatureCollection', features: [] };
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const features = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(',');
    const row = {};
    headers.forEach((h, j) => { row[h] = vals[j]?.trim().replace(/^"|"$/g, '') ?? ''; });
    const lat = parseFloat(row.latitude ?? row.lat);
    const lon = parseFloat(row.longitude ?? row.lon ?? row.long);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    features.push({
      type: 'Feature',
      id: row.id ?? row.hotspot_id ?? `fire-${i}`,
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        kind: 'wildfire',
        label: `Fire detection`,
        brightness: parseFloat(row.bright_ti4 ?? row.brightness) || 0,
        confidence: row.confidence ?? '',
        acq_date: row.acq_date ?? '',
        source: 'NASA FIRMS',
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export async function onRequest(context) {
  const { env, request } = context;
  const key = env.NASA_FIRMS_API_KEY;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,OPTIONS',
        'access-control-allow-headers': 'content-type',
      },
    });
  }

  if (request.method !== 'GET') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, { status: 405 });
  }

  if (!key) {
    return jsonResponse({
      ok: false,
      error: 'NASA FIRMS not configured. Set NASA_FIRMS_API_KEY in Cloudflare Pages env.',
      features: [],
      type: 'FeatureCollection',
    }, { status: 200 });
  }

  const url = new URL(request.url);
  const source = url.searchParams.get('source') || 'VIIRS_NOAA20_NRT';
  const area = url.searchParams.get('area') || 'world';
  const dayRange = Math.min(5, Math.max(1, parseInt(url.searchParams.get('days') || '1', 10)));

  const apiUrl = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/${source}/${area}/${dayRange}`;

  try {
    const res = await fetch(apiUrl, {
      headers: { 'user-agent': 'Vector Atlas-Engine/1.0', accept: 'text/csv' },
      cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
    });
    if (!res.ok) throw new Error(`FIRMS HTTP ${res.status}`);
    const csv = await res.text();
    const fc = parseCsvToGeoJSON(csv);
    return jsonResponse({ ok: true, ...fc });
  } catch (e) {
    return jsonResponse({
      ok: false,
      error: String(e?.message || e),
      features: [],
      type: 'FeatureCollection',
    }, { status: 200 });
  }
}
