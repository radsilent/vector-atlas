export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const upstream = new URL('https://celestrak.org/NORAD/elements/gp.php');
  upstream.search = url.search;

  const res = await fetch(upstream.toString(), {
    cf: { cacheTtl: 60 * 60 * 6, cacheEverything: true },
  });

  return new Response(res.body, {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') || 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=21600',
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
