/**
 * X (Twitter) API v2 recent search helper for Social Signals.
 * Fetches geo-tagged tweets and converts to event format.
 * Requires: TWITTER_BEARER_TOKEN (X API v2 Basic tier or higher).
 */

const DEFAULT_QUERY = 'earthquake OR flood OR disaster OR protest OR supply chain -is:retweet';
const API_URL = 'https://api.twitter.com/2/tweets/search/recent';

/**
 * Fetch recent tweets from X API v2 and convert to event objects.
 * Only includes geo-tagged tweets (place centroid or coordinates).
 * @param {string} bearerToken - X API v2 bearer token
 * @param {{ keywords?: string, timeRange?: string }} opts
 * @returns {Promise<Array<{ id: string, lon: number, lat: number, title: string, label: string, link: string, eventType: string, source: string, sourceCategory: string, timestamp: string | null }>>}
 */
export async function fetchTwitterEvents(bearerToken, opts = {}) {
  if (!bearerToken || typeof bearerToken !== 'string' || !bearerToken.trim()) {
    return [];
  }
  const token = bearerToken.trim();
  const keywords = (opts.keywords || '').trim();
  const timeRange = opts.timeRange || '24h';
  const hours = timeRange === '7d' ? 168 : 24;
  const start = new Date(Date.now() - hours * 60 * 60 * 1000);
  const startTime = start.toISOString();

  const baseQuery = keywords
    ? `(${keywords.split(/[,\s]+/).filter(Boolean).slice(0, 5).join(' OR ')}) has:geo`
    : `${DEFAULT_QUERY} has:geo`;

  const params = new URLSearchParams({
    query: `${baseQuery} -is:retweet`,
    max_results: '50',
    start_time: startTime,
    'tweet.fields': 'created_at,geo',
    expansions: 'geo.place_id',
    'place.fields': 'geo',
  });

  const res = await fetch(`${API_URL}?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'VectorAtlas/1.0',
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const text = await res.text();
    console.warn(`[twitter] X API ${res.status}: ${text.slice(0, 200)}`);
    return [];
  }

  const data = await res.json();
  const tweets = data.data || [];
  const places = new Map();
  for (const p of data.includes?.places || []) {
    if (p?.id && p?.geo?.bbox) places.set(p.id, p);
  }

  const events = [];
  for (const t of tweets) {
    let lon = null;
    let lat = null;
    if (t.geo?.coordinates?.coordinates?.length >= 2) {
      [lon, lat] = t.geo.coordinates.coordinates;
    } else if (t.geo?.place_id) {
      const place = places.get(t.geo.place_id);
      if (place?.geo?.bbox) {
        const bbox = place.geo.bbox;
        lon = (bbox[0] + bbox[2]) / 2;
        lat = (bbox[1] + bbox[3]) / 2;
      }
    }
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const text = (t.text || '').slice(0, 280);
    const link = `https://x.com/i/status/${t.id}`;
    events.push({
      id: `twitter-${t.id}`,
      lon,
      lat,
      title: text,
      label: text.slice(0, 120),
      link,
      eventType: 'news',
      source: 'Twitter',
      sourceCategory: 'news',
      timestamp: t.created_at || null,
    });
  }
  return events;
}
