/**
 * News aggregation pipeline — World Monitor–style robustness.
 * - Direct RSS fetch first, rss2json fallback
 * - Deduplication by canonical link + title hash
 * - Per-feed failure isolation (no retry in same batch for same URL)
 * - Sort by date, optional time-range filter
 */

import { getFeedsForCategory, CATEGORIES } from './feedSources.js';

const CACHE_TTL = 5 * 60; // 5 minutes
const USER_AGENT = 'Vector Atlas-Engine-FeedAggregator/2.0';
const DESCRIPTION_MAX = 300;

function parseRssXmlSimple(xml) {
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/<[^>]+>/g, '').replace(/^\s+|\s+$/g, '') || '';
    const link = (block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1]?.replace(/^\s+|\s+$/g, '') || '';
    const pubDate = (block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) || [])[1] || (block.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i) || [])[1] || '';
    const desc = (block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1]?.replace(/<[^>]+>/g, '').replace(/^\s+|\s+$/g, '').slice(0, DESCRIPTION_MAX) || '';
    if (title) items.push({ title, link: link || '#', pubDate, description: desc });
  }
  // Atom support
  if (items.length === 0) {
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
    while ((match = entryRegex.exec(xml)) !== null) {
      const block = match[1];
      const title = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/<[^>]+>/g, '').replace(/^\s+|\s+$/g, '') || '';
      const linkMatch = block.match(/<link[^>]*href=["']([^"']+)["']/i) || block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
      const link = linkMatch ? (linkMatch[1] || '').trim() : '#';
      const pubDate = (block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i) || [])[1] || (block.match(/<published[^>]*>([\s\S]*?)<\/published>/i) || [])[1] || '';
      const desc = (block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) || [])[1]?.replace(/<[^>]+>/g, '').replace(/^\s+|\s+$/g, '').slice(0, DESCRIPTION_MAX) || '';
      if (title) items.push({ title, link, pubDate, description: desc });
    }
  }
  return items;
}

async function fetchFeedDirect(url, name, category, tier, fetchOpts = {}) {
  const res = await fetch(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'application/rss+xml, application/xml, text/xml, application/atom+xml' },
    ...fetchOpts,
  });
  if (!res.ok) return [];
  const xml = await res.text();
  const items = parseRssXmlSimple(xml);
  return items.map((it) => ({ ...it, source: name, category, tier }));
}

async function fetchFeedViaRss2Json(feedUrl, fetchOpts = {}) {
  const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}`;
  const res = await fetch(apiUrl, {
    headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
    ...fetchOpts,
  });
  if (!res.ok) return null;
  return res.json();
}

/** Normalize for dedupe: lowercase, trim, collapse spaces. */
function normalizeTitle(title) {
  return (title || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Normalize link: strip fragment, lowercase host. */
function normalizeLink(link) {
  if (!link || link === '#') return '';
  try {
    const u = new URL(link);
    u.hash = '';
    return u.toString().toLowerCase();
  } catch {
    return (link || '').toLowerCase();
  }
}

/** Deduplicate items by normalized link + title; keep first (newest) occurrence. */
function deduplicateItems(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const key = `${normalizeLink(it.link)}::${normalizeTitle(it.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

/**
 * Fetch one feed: try direct RSS/Atom first (no third-party), then rss2json fallback.
 * Returns array of items with source, category, tier.
 */
export async function fetchOneFeed(feed, fetchOpts = {}) {
  const { url, name, category, tier = 2 } = feed;
  try {
    const direct = await fetchFeedDirect(url, name, category, tier, fetchOpts);
    if (direct.length > 0) return direct;
  } catch {
    /* fallback to rss2json */
  }
  try {
    const data = await fetchFeedViaRss2Json(url, fetchOpts);
    if (data?.items && Array.isArray(data.items)) {
      return data.items.map((it) => ({
        title: it.title || '',
        link: it.link || '#',
        pubDate: it.pubDate || '',
        description: (it.description || '').replace(/<[^>]+>/g, '').slice(0, DESCRIPTION_MAX),
        source: name,
        category,
        tier,
      }));
    }
  } catch {
    /* skip feed */
  }
  return [];
}

/**
 * Run full aggregation: fetch all feeds for category in parallel (batched),
 * merge, dedupe, sort by date, apply time range and limit.
 * @param {{ category?: string, limit?: number, timeRange?: '24h'|'7d'|'all', maxFeeds?: number }} opts
 * @param {{ cacheTtl?: number, cacheEverything?: boolean }} fetchOpts - for Cloudflare cf
 */
export async function runAggregation(opts = {}, fetchOpts = {}) {
  const category = opts.category || 'all';
  const limit = Math.min(5000, Math.max(10, parseInt(opts.limit, 10) || 500));
  const timeRange = opts.timeRange || 'all';
  const maxFeeds = Math.min(120, Math.max(20, parseInt(opts.maxFeeds, 10) || 80));

  const feeds = getFeedsForCategory(category).slice(0, maxFeeds);
  const cf = fetchOpts.cacheTtl != null ? { cacheTtl: fetchOpts.cacheTtl, cacheEverything: !!fetchOpts.cacheEverything } : {};

  const results = await Promise.allSettled(
    feeds.map((f) =>
      fetchOneFeed(f, { cf: Object.keys(cf).length ? cf : undefined })
    )
  );

  const allItems = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) allItems.push(...r.value);
  }

  const deduped = deduplicateItems(allItems);
  deduped.sort((a, b) => {
    const da = new Date(a.pubDate || 0).getTime();
    const db = new Date(b.pubDate || 0).getTime();
    return db - da;
  });

  const now = Date.now();
  const ms24h = 24 * 60 * 60 * 1000;
  const ms7d = 7 * 24 * 60 * 60 * 1000;
  let filtered = deduped;
  if (timeRange === '24h') {
    filtered = deduped.filter((it) => now - new Date(it.pubDate || 0).getTime() < ms24h);
  } else if (timeRange === '7d') {
    filtered = deduped.filter((it) => now - new Date(it.pubDate || 0).getTime() < ms7d);
  }

  const headlines = filtered.slice(0, limit);
  return {
    headlines,
    total: filtered.length,
    category,
    sources: [...new Set(feeds.map((f) => f.name))],
    categories: CATEGORIES,
  };
}

export { CATEGORIES } from './feedSources.js';
