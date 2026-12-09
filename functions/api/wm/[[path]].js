/**
 * Cloudflare Pages Function: Proxy to World Monitor public API.
 * Forwards /api/wm/* to https://api.worldmonitor.app/api/*
 * Enables AIS, seismology, and other endpoints when local relay/config isn't set.
 *
 * Endpoints (examples):
 *   GET /api/wm/ais-snapshot
 *   GET /api/wm/seismology/v1/list-earthquakes
 *   GET /api/wm/aviation/v1/list-airport-delays
 */

const WM_BASE = 'https://api.worldmonitor.app';

export async function onRequest({ params, request }) {
  const path = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');
  if (!path) {
    return new Response(JSON.stringify({ ok: false, error: 'Specify path, e.g. /api/wm/ais-snapshot' }), {
      status: 400,
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
    });
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
      },
    });
  }

  const url = new URL(request.url);
  const upstream = `${WM_BASE}/api/${path}${url.search || ''}`;

  try {
    const res = await fetch(upstream, {
      method: request.method,
      headers: {
        'user-agent': 'Vector Atlas-Engine/1.0',
        accept: request.headers.get('accept') || 'application/json',
      },
      cf: { cacheTtl: 60, cacheEverything: true },
    });
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: {
        'content-type': res.headers.get('content-type') || 'application/json',
        'access-control-allow-origin': '*',
        'cache-control': res.ok ? 'public, max-age=60' : 'no-store',
      },
    });
  } catch (e) {
    return new Response(
      JSON.stringify({ ok: false, error: String(e?.message || e), features: [], type: 'FeatureCollection' }),
      { status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } }
    );
  }
}
