function isAssetPath(pathname) {
  return pathname.startsWith('/assets/')
    || pathname.startsWith('/cesiumStatic/')
    || /\/[^/]+\.[a-z0-9]+$/i.test(pathname);
}

function acceptsHtml(request) {
  const accept = request.headers.get('accept') || '';
  return accept.includes('text/html');
}

function buildAssetRequest(request, url) {
  const headers = new Headers();
  const range = request.headers.get('range');
  if (range) headers.set('range', range);

  return new Request(new URL(`${url.pathname}${url.search}`, url.origin), {
    method: request.method,
    headers,
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  if (url.pathname.startsWith('/api/')) {
    return new Response('Not Found', { status: 404 });
  }

  const asset = await env.ASSETS.fetch(buildAssetRequest(request, url));
  if (asset.ok) return asset;

  // Never serve the SPA shell for asset-like paths, otherwise browsers
  // receive HTML with 200 and surface MIME/JSON parse failures.
  if (isAssetPath(url.pathname) || (request.method !== 'GET' && request.method !== 'HEAD') || !acceptsHtml(request)) {
    return asset;
  }

  return env.ASSETS.fetch(new Request(new URL('/index.html', url.origin)));
}
