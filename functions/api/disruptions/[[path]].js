/**
 * Cloudflare Pages Function: Supply chain disruptions and news events.
 * Returns GeoJSON FeatureCollection for map overlay.
 * Data is read from Supabase public.disruptions (seeded by scripts/seed-disruptions.js).
 * Env: SUPABASE_URL, SUPABASE_ANON_KEY (or VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY).
 *
 * GET /api/disruptions — list all (GeoJSON)
 * GET /api/disruptions/list — same
 */

const CACHE_TTL = 5 * 60; // 5 min

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('cache-control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

function rowsToGeoJSON(rows) {
  if (!Array.isArray(rows)) return { type: 'FeatureCollection', features: [] };
  const features = rows
    .filter((r) => {
      const lat = Number(r.lat);
      const lng = Number(r.lng);
      return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
    })
    .map((r, i) => ({
      type: 'Feature',
      id: r.id || `disruption-${i}`,
      geometry: { type: 'Point', coordinates: [Number(r.lng), Number(r.lat)] },
      properties: {
        id: r.id,
        kind: 'disruption',
        label: r.title || 'Disruption',
        title: r.title,
        severity: r.severity || 'Info',
        type: r.type || 'Policy',
        location: r.location,
        description: r.description,
        status: r.status,
        source: 'Disruptions',
        fatalities: r.estimated_deaths ?? null,
        estimated_deaths: r.estimated_deaths ?? null,
      },
    }));
  return { type: 'FeatureCollection', features };
}

export async function onRequest(context) {
  const { env, request } = context;
  const url = new URL(request.url);
  const path = Array.isArray(context.params.path) ? context.params.path.join('/') : (context.params.path || '');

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

  const baseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL || '';
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '';

  if (!baseUrl || !anonKey) {
    return jsonResponse(rowsToGeoJSON([]), { status: 200 });
  }

  try {
    const apiUrl = `${baseUrl.replace(/\/$/, '')}/rest/v1/disruptions?select=id,title,severity,type,location,description,status,lat,lng,estimated_deaths&order=created_date.desc&limit=500`;
    const res = await fetch(apiUrl, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) {
      const text = await res.text();
      console.warn('[disruptions] Supabase error', res.status, text);
      return jsonResponse(rowsToGeoJSON([]), { status: 200 });
    }
    const rows = await res.json();
    const geojson = rowsToGeoJSON(rows);
    return jsonResponse(geojson);
  } catch (e) {
    console.warn('[disruptions] fetch failed', e?.message || e);
    return jsonResponse(rowsToGeoJSON([]), { status: 200 });
  }
}
