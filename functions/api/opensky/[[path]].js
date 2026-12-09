/**
 * Cloudflare Pages Function: OpenSky Network ADS-B flight positions.
 * Public API, no key needed (10 req/s anonymous). Optional: OPENSKY_CLIENT_ID + OPENSKY_CLIENT_SECRET for higher limits.
 * Or proxy to WS_RELAY_URL/opensky if relay is configured.
 */

const OPENSKY_URL = 'https://opensky-network.org/api/states/all';
const CACHE_TTL = 30;

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('cache-control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

function statesToGeoJSON(states) {
  const features = (states || [])
    .filter((s) => s && s[5] != null && s[6] != null && Number.isFinite(Number(s[5])) && Number.isFinite(Number(s[6])))
    .map((s) => {
      const lon = Number(s[5]);
      const lat = Number(s[6]);
      const callsign = (s[1] || '').trim();
      const icao24 = s[0] || '';
      const velocity = Number(s[9]) || 0;
      const heading = s[10] != null && Number.isFinite(Number(s[10])) ? Number(s[10]) : null;
      const altitude = Number(s[13]) || 0;
      const origin = s[11] || '';
      const dest = s[12] || '';
      return {
        type: 'Feature',
        id: icao24,
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: {
          kind: 'flight',
          icao24,
          callsign: callsign || icao24,
          velocity,
          altitude,
          heading,
          origin,
          dest,
          source: 'OpenSky',
        },
      };
    });
  return { type: 'FeatureCollection', features };
}

export async function onRequest(context) {
  const { env, request } = context;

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

  const relayUrl = env.WS_RELAY_URL?.replace(/wss?:\/\//, 'https://').replace(/\/$/, '');
  if (relayUrl) {
    try {
      const relayRes = await fetch(`${relayUrl}/opensky`, {
        headers: {
          'user-agent': 'Vector Atlas-Engine/1.0',
          accept: 'application/json',
          ...(env.RELAY_SHARED_SECRET && {
            [env.RELAY_AUTH_HEADER || 'x-relay-key']: env.RELAY_SHARED_SECRET,
            Authorization: `Bearer ${env.RELAY_SHARED_SECRET}`,
          }),
        },
        cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
      });
      if (relayRes.ok) {
        const body = await relayRes.text();
        return new Response(body, {
          status: 200,
          headers: {
            'content-type': relayRes.headers.get('content-type') || 'application/json',
            'access-control-allow-origin': '*',
            'cache-control': `public, max-age=${CACHE_TTL}`,
          },
        });
      }
    } catch {
      /* fall through to direct OpenSky */
    }
  }

  try {
    const res = await fetch(OPENSKY_URL, {
      headers: { 'user-agent': 'Vector Atlas-Engine/1.0', accept: 'application/json' },
      cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
    });
    if (!res.ok) throw new Error(`OpenSky HTTP ${res.status}`);
    const data = await res.json();
    const states = data?.states || [];
    const fc = statesToGeoJSON(states);
    return jsonResponse({ ok: true, ...fc, total: fc.features.length });
  } catch (e) {
    return jsonResponse({
      ok: false,
      error: String(e?.message || e),
      features: [],
      type: 'FeatureCollection',
    }, { status: 200 });
  }
}
