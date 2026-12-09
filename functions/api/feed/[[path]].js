/**
 * Cloudflare Pages Function: Live news/feed aggregation (World Monitor–style).
 * Proxies and aggregates 150+ RSS feeds across 15 categories with deduplication,
 * direct RSS + rss2json fallback, and time-range filtering.
 *
 * Endpoints:
 *   GET /api/feed/aggregate?category=all|...&limit=3000&timeRange=24h|7d|all&maxFeeds=80
 *   GET /api/feed/headlines?limit=3000
 *   GET /api/feed/categories → list categories
 */

import { runAggregation } from './feedAggregator.js';
import { CATEGORIES } from './feedSources.js';

const CACHE_TTL = 5 * 60; // 5 minutes

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('cache-control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

export async function onRequest({ params, request }) {
  const path = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');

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

  const url = new URL(request.url);
  const category = url.searchParams.get('category') || 'all';
  const limit = url.searchParams.get('limit') || '3000';
  const timeRange = url.searchParams.get('timeRange') || 'all';
  const maxFeeds = url.searchParams.get('maxFeeds') || '80';

  // Categories list endpoint
  if (path === 'categories' || url.pathname.endsWith('/categories')) {
    return jsonResponse({
      ok: true,
      categories: CATEGORIES,
    });
  }

  let payload;
  try {
    payload = await runAggregation(
      { category, limit, timeRange, maxFeeds },
      { cacheTtl: CACHE_TTL, cacheEverything: true }
    );
  } catch (err) {
    const safe = {
      ok: true,
      headlines: [],
      total: 0,
      sources: [],
      error: 'Feed temporarily unavailable',
    };
    if (path === 'headlines' || url.pathname.endsWith('/headlines')) {
      return jsonResponse({ ok: true, headlines: [], total: 0, sources: [], error: safe.error });
    }
    return jsonResponse(safe);
  }

  if (path === 'headlines' || url.pathname.endsWith('/headlines')) {
    return jsonResponse({
      ok: true,
      headlines: payload.headlines,
      total: payload.total,
      sources: payload.sources,
    });
  }

  return jsonResponse({
    ok: true,
    ...payload,
  });
}
