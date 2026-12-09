export async function onRequest({ params, request, env }) {
  // Proxy to a deployed prediction backend (FastAPI), so the frontend can call /api/prediction/* in production.
  // Configure in Cloudflare Pages env:
  //   PREDICTION_API_BASE=https://<your-backend-host>
  const base = (env && (env.PREDICTION_API_BASE || env.BACKEND_URL)) ? String(env.PREDICTION_API_BASE || env.BACKEND_URL) : '';
  if (!base) {
    return new Response(
      JSON.stringify({ error: 'Missing PREDICTION_API_BASE (set in Cloudflare Pages env).' }),
      { status: 500, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } },
    );
  }

  const path = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');
  const url = new URL(request.url);
  const upstream = new URL(base.replace(/\/$/, '') + '/' + path.replace(/^\//, ''));
  upstream.search = url.search;

  const res = await fetch(upstream.toString(), {
    method: request.method,
    headers: request.headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
  });

  // Pass through response (keep content-type).
  const headers = new Headers(res.headers);
  headers.set('access-control-allow-origin', '*');
  headers.set('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');

  return new Response(res.body, { status: res.status, headers });
}
