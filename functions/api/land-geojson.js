/**
 * Proxy for Natural Earth 50m land GeoJSON (for maritime water-only routing).
 * 50m has finer coastlines than 110m, improving land-avoidance near straits and peninsulas.
 */
const UPSTREAM = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson';

export async function onRequestGet() {
  const res = await fetch(UPSTREAM, {
    cf: { cacheTtl: 60 * 60 * 24 * 7, cacheEverything: true },
  });
  return new Response(res.body, {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') || 'application/json',
      'cache-control': 'public, max-age=604800',
      'access-control-allow-origin': '*',
    },
  });
}
