export async function onRequestGet() {
  const upstream = 'https://www.submarinecablemap.com/api/v3/cable/cable-geo.json';
  const res = await fetch(upstream, {
    cf: {
      cacheTtl: 60 * 60 * 24, // 24h
      cacheEverything: true,
    },
  });

  return new Response(res.body, {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') || 'application/json',
      'cache-control': 'public, max-age=86400',
      // Allow browser fetch from same-origin. If you want to restrict, replace * with your domain.
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
    },
  });
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-allow-headers': 'content-type',
    },
  });
}
