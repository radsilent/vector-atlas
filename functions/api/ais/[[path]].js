/**
 * Cloudflare Pages Function: AIS vessel positions.
 * Proxies to WS_RELAY_URL/ais/snapshot — relay connects to AISStream WebSocket.
 * Requires: WS_RELAY_URL + AISSTREAM_API_KEY on relay. Optional: RELAY_SHARED_SECRET.
 */

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  return new Response(JSON.stringify(obj), { status, headers: h });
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
  if (!relayUrl) {
    return jsonResponse({
      ok: false,
      error: 'AIS relay not configured. Set WS_RELAY_URL and run the AIS relay (see scripts/ais-relay.cjs) with AISSTREAM_API_KEY.',
      features: [],
      type: 'FeatureCollection',
    }, { status: 200 });
  }

  try {
    const url = new URL(request.url);
    const relayFull = `${relayUrl}/ais/snapshot${url.search || ''}`;
    const res = await fetch(relayFull, {
      headers: {
        'user-agent': 'Vector Atlas-Engine/1.0',
        accept: 'application/json',
        ...(env.RELAY_SHARED_SECRET && {
          [env.RELAY_AUTH_HEADER || 'x-relay-key']: env.RELAY_SHARED_SECRET,
          Authorization: `Bearer ${env.RELAY_SHARED_SECRET}`,
        }),
      },
      signal: AbortSignal.timeout(15000),
    });

    const body = await res.text();
    if (!res.ok) {
      return jsonResponse({
        ok: false,
        error: `Relay error: ${res.status}`,
        details: body.slice(0, 300),
        features: [],
        type: 'FeatureCollection',
      }, { status: 200 });
    }

    return new Response(body, {
      status: 200,
      headers: {
        'content-type': res.headers.get('content-type') || 'application/json',
        'access-control-allow-origin': '*',
        'cache-control': 'public, max-age=60',
      },
    });
  } catch (e) {
    const isTimeout = e?.name === 'AbortError';
    return jsonResponse({
      ok: false,
      error: isTimeout ? 'Relay timeout' : String(e?.message || e),
      features: [],
      type: 'FeatureCollection',
    }, { status: 200 });
  }
}
