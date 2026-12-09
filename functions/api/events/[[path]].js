/**
 * Cloudflare Pages Function: Live events — earthquakes, disasters.
 * USGS Earthquakes (no API key) + GDACS disasters (no API key).
 *
 * Endpoints:
 *   GET /api/events/earthquakes?period=day|week
 *   GET /api/events/disasters
 *   GET /api/events/all — combined GeoJSON for map overlay
 */

const USGS_DAY = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';
const USGS_WEEK = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson';
const GDACS_URL = 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH';

const CACHE_TTL = 5 * 60; // 5 min for earthquakes (USGS updates every min)

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('cache-control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Vector Atlas-Engine-Events/1.0', accept: 'application/json' },
    cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
    ...opts,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const MIN_EARTHQUAKE_MAGNITUDE = 4;

function usgsToNodes(fc) {
  const features = (fc?.features || []).filter((f) => (f.properties?.mag ?? 0) > MIN_EARTHQUAKE_MAGNITUDE);
  return {
    type: 'FeatureCollection',
    features: features.map((f) => {
      const [lon, lat] = f.geometry?.coordinates || [0, 0];
      const props = f.properties || {};
      const mag = props.mag || 0;
      const id = f.id || `usgs:${lon}:${lat}:${props.time}`;
      return {
        type: 'Feature',
        id,
        geometry: f.geometry,
        properties: {
          id,
          kind: 'earthquake',
          label: props.title || `M${mag} Earthquake`,
          magnitude: mag,
          place: props.place || '',
          time: props.time,
          updated: props.updated,
          url: props.url || '',
          source: 'USGS',
        },
      };
    }),
  };
}

function gdacsToNodes(data) {
  let events = data?.features;
  if (!Array.isArray(events)) events = Array.isArray(data) ? data : [];
  const features = events
    .filter((e) => e.geometry?.coordinates && e.geometry.coordinates.length >= 2)
    .map((e) => {
      const [lon, lat] = e.geometry.coordinates;
      const props = e.properties || {};
      return {
        type: 'Feature',
        id: e.id || `gdacs:${props.eventid || ''}`,
        geometry: e.geometry,
        properties: {
          id: e.id,
          kind: 'disaster',
          label: props.eventname || props.eventtype || 'Disaster',
          eventType: props.eventtype || '',
          severity: props.severity || '',
          country: props.country || '',
          source: 'GDACS',
        },
      };
    });
  return { type: 'FeatureCollection', features };
}

export async function onRequest({ params, request }) {
  const path = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');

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

  const url = new URL(request.url);
  const period = url.searchParams.get('period') || 'day';

  try {
    if (path === 'earthquakes' || url.pathname.endsWith('/earthquakes')) {
      const usgsUrl = period === 'week' ? USGS_WEEK : USGS_DAY;
      const data = await fetchJson(usgsUrl);
      const fc = usgsToNodes(data);
      return jsonResponse({
        ok: true,
        type: 'earthquakes',
        ...fc,
        source: 'USGS',
        period,
      });
    }

    if (path === 'disasters' || url.pathname.endsWith('/disasters')) {
      let gdacs = { features: [] };
      try {
        gdacs = await fetchJson(GDACS_URL);
      } catch {
        // GDACS can be flaky
      }
      const fc = gdacsToNodes(gdacs);
      return jsonResponse({
        ok: true,
        type: 'disasters',
        ...fc,
        source: 'GDACS',
      });
    }

    if (path === 'all' || path === '' || path === '/') {
      const [eqRes, disRes] = await Promise.allSettled([
        fetchJson(period === 'week' ? USGS_WEEK : USGS_DAY),
        fetchJson(GDACS_URL).catch(() => ({ features: [] })),
      ]);

      const eqFc = eqRes.status === 'fulfilled' ? usgsToNodes(eqRes.value) : { type: 'FeatureCollection', features: [] };
      const disFc = disRes.status === 'fulfilled' ? gdacsToNodes(disRes.value) : { type: 'FeatureCollection', features: [] };

      const combined = {
        type: 'FeatureCollection',
        features: [...(eqFc.features || []), ...(disFc.features || [])],
      };

      return jsonResponse({
        ok: true,
        ...combined,
        earthquakes: eqFc.features?.length || 0,
        disasters: disFc.features?.length || 0,
      });
    }

    return jsonResponse({ ok: false, error: 'Unknown route' }, { status: 404 });
  } catch (e) {
    return jsonResponse(
      { ok: false, error: String(e?.message || e) },
      { status: 500 }
    );
  }
}
