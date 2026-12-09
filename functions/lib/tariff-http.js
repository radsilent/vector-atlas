// Shared helpers for the tariff endpoints: JSON responses and edge caching.

export function json(obj, { status = 200, maxAge = 0 } = {}) {
  const h = new Headers({ 'content-type': 'application/json; charset=utf-8' });
  h.set('cache-control', maxAge ? `public, max-age=${maxAge}` : 'no-store');
  return new Response(JSON.stringify(obj), { status, headers: h });
}

// Fetch JSON from an upstream, cached at the edge for ttl seconds.
export async function cachedJson(url, ttl, init = {}) {
  const cache = caches.default;
  const key = new Request(url, { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const res = await fetch(url, {
    ...init,
    headers: { accept: 'application/json', 'user-agent': 'VectorAtlas/1.0 (tariff tracker)', ...(init.headers || {}) },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered HTTP ${res.status}`);
  const body = await res.text();
  const data = JSON.parse(body);
  await cache.put(key, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` } }));
  return data;
}
