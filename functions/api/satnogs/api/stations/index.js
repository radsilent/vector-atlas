export async function onRequestGet() {
  const upstream = new URL('https://network.satnogs.org/api/stations/');

  const res = await fetch(upstream.toString(), {
    cf: { cacheTtl: 60 * 60 * 12, cacheEverything: true },
  });

  return new Response(res.body, {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') || 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=43200',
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
