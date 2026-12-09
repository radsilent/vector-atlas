/**
 * Cloudflare Pages Function: Social Signal Intelligence.
 * Query and regions endpoints — aggregates feed, events, ACLED, and disruptions.
 */

const CACHE_TTL = 5 * 60; // 5 min

const COUNTRY_CENTROIDS = {
  US: [-95.71, 37.09], UA: [31.17, 48.38], CN: [104.20, 35.86], RU: [105.32, 61.52],
  IL: [34.85, 31.05], PS: [35.20, 31.95], AF: [67.71, 33.94], SY: [38.90, 35.00],
  IQ: [43.68, 33.22], IR: [53.69, 32.43], GB: [-3.44, 55.38], FR: [2.21, 46.23],
  DE: [10.45, 51.17], JP: [138.25, 36.20], IN: [78.96, 20.59], BR: [-51.93, -14.24],
  MX: [-102.55, 23.63], YE: [48.52, 15.55], ET: [40.49, 9.15], SD: [30.22, 12.86],
  QA: [51.18, 25.28], IE: [-8.24, 53.14], EU: [10.45, 51.17], HK: [114.16, 22.28],
  SK: [19.7, 48.67], NL: [5.29, 52.13],
};

// Outlet name → country code — enables news headlines to get coordinates
const SOURCE_TO_COUNTRY = {
  CIO: 'US', 'Network World': 'US', 'Fierce Telecom': 'US', 'RCR Wireless': 'US',
  TechCrunch: 'US', 'Ars Technica': 'US', Wired: 'US', 'MIT Tech Review': 'US',
  CNET: 'US', 'Silicon Republic': 'IE', 'NYT World': 'US', 'The Guardian World': 'GB',
  'BBC News': 'GB', 'Sky News': 'GB', 'Foreign Policy': 'US', 'Al Jazeera': 'QA',
  Euronews: 'EU', 'France 24': 'FR', 'South China Morning Post': 'HK',
  'Breaking Defense': 'US', 'War on the Rocks': 'US', 'Middle East Eye': 'GB',
  'Times of Israel': 'IL', 'Power Grid International': 'US', 'Utility Dive': 'US',
  'Oil & Gas 360': 'US', Threatpost: 'US', 'Bleeping Computer': 'US',
  SecurityWeek: 'US', 'Krebs on Security': 'US', 'CSO Online': 'US',
  'We Live Security': 'SK', CyberScoop: 'US', 'The Hacker News': 'IN',
  'Splash 247': 'GB', gCaptain: 'US', 'Marine Link': 'US',
  'Supply Chain Dive': 'US', FreightWaves: 'US', 'DC Velocity': 'US',
  'NASA Earth Observatory': 'US', 'Atlantic Council': 'US', CNBC: 'US',
  MarketWatch: 'US', 'Phys.org': 'NL', 'STAT News': 'US',
  'Climate Home': 'GB', 'Carbon Brief': 'GB', 'TechCrunch (alt)': 'US',
};

function getCoordsForHeadline(h) {
  if (h?.geometry?.coordinates?.length >= 2) return h.geometry.coordinates;
  const country =
    SOURCE_TO_COUNTRY[h?.source] ?? (h?.country || '').toString().slice(0, 2).toUpperCase();
  return COUNTRY_CENTROIDS[country];
}

function jsonResponse(obj, { status = 200 } = {}) {
  const h = new Headers();
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('cache-control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

function toEvent(item, sourceCategory) {
  const lon = item.geometry?.coordinates?.[0] ?? item.lon ?? item.longitude;
  const lat = item.geometry?.coordinates?.[1] ?? item.lat ?? item.latitude;
  if (!Number.isFinite(Number(lon)) || !Number.isFinite(Number(lat))) return null;
  const props = item.properties ?? item;
  const title = props.title ?? props.label ?? item.title ?? '';
  const ts = props.timestamp ?? props.event_date ?? props.pubDate ?? props.pub_date ?? item.pubDate;
  return {
    id: item.id ?? `ev-${lon}-${lat}-${Date.now()}`,
    lon: Number(lon),
    lat: Number(lat),
    title,
    label: (title || props.label || '').slice(0, 120),
    link: props.link ?? props.source_url ?? item.link ?? '#',
    eventType: props.kind ?? props.event_type ?? 'news',
    source: props.source ?? 'unknown',
    sourceCategory: sourceCategory ?? 'news',
    timestamp: ts ? new Date(ts).toISOString() : null,
  };
}

function sourceFilter(ev, sourcesParam) {
  if (!sourcesParam || sourcesParam.length === 0) return true;
  const cats = sourcesParam.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (cats.length === 0) return true;
  const sc = (ev?.sourceCategory || 'news').toLowerCase();
  const mapping = { news: ['news'], events: ['events'], conflict: ['conflict'], disruption: ['disruptions'] };
  for (const cat of cats) {
    const allowed = mapping[cat] ?? [cat];
    if (allowed.includes(sc)) return true;
  }
  return false;
}

function inBbox(lon, lat, bboxStr) {
  if (!bboxStr) return true;
  const [minLon, minLat, maxLon, maxLat] = bboxStr.split(',').map(Number);
  if (![minLon, minLat, maxLon, maxLat].every(Number.isFinite)) return true;
  return lon >= minLon && lat >= minLat && lon <= maxLon && lat <= maxLat;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function inRadius(lon, lat, centerStr, radiusKm) {
  if (!centerStr || radiusKm == null) return true;
  const [cx, cy] = centerStr.split(',').map(Number);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return true;
  return haversineKm(cy, cx, lat, lon) <= Number(radiusKm);
}

function matchesKeywords(text, kw) {
  if (!kw || !text) return true;
  const terms = kw
    .toLowerCase()
    .split(/[,\s]+/)
    .filter(Boolean);
  const t = (text || '').toLowerCase();
  return terms.some((term) => t.includes(term));
}

export async function onRequest({ params, request }) {
  const path = Array.isArray(params.path) ? params.path.join('/') : params.path || '';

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
  const origin = url.origin;

  try {
    if (path === 'regions') {
      const timeRange = url.searchParams.get('timeRange') || '24h';
      const limit = Math.min(50, Math.max(5, parseInt(url.searchParams.get('limit') || '20', 10) || 20));
      const sources = url.searchParams.get('sources') || '';
      const days = timeRange === '7d' ? 7 : 1;
      const fetches = [
        fetch(
          `${origin}/api/feed/aggregate?limit=200&timeRange=${timeRange === '7d' ? '7d' : '24h'}`
        ).then((r) => (r.ok ? r.json() : { headlines: [] })).catch(() => ({ headlines: [] })),
        fetch(
          `${origin}/api/events/all?period=${timeRange === '7d' ? 'week' : 'day'}`
        ).then((r) => (r.ok ? r.json() : { features: [] })).catch(() => ({ features: [] })),
        fetch(`${origin}/api/acled?days=${days}&limit=200`).then((r) =>
          r.ok ? r.json() : { features: [] }
        ).catch(() => ({ features: [] })),
        fetch(`${origin}/api/disruptions`).then((r) =>
          r.ok ? r.json() : { features: [] }
        ).catch(() => ({ features: [] })),
      ];
      const results = await Promise.all(fetches);
      const feedRes = results[0];
      const eventsRes = results[1];
      const acledRes = results[2];
      const disruptionsRes = results[3];
      const events = [];
      for (const h of feedRes?.headlines ?? []) {
        const coords = getCoordsForHeadline(h);
        if (!coords || coords.length < 2) continue;
        const ev = {
          geometry: { type: 'Point', coordinates: [Number(coords[0]), Number(coords[1])] },
          properties: { kind: 'news', title: h.title, link: h.link, source: h.source, pubDate: h.pubDate },
        };
        const e = toEvent(ev, 'news');
        if (e && sourceFilter(e, sources)) events.push(ev);
      }
      for (const f of eventsRes?.features ?? []) {
        const e = toEvent(f, 'events');
        if (e && sourceFilter(e, sources)) events.push(f);
      }
      for (const f of acledRes?.features ?? []) {
        const e = toEvent(f, 'conflict');
        if (e && sourceFilter(e, sources)) events.push(f);
      }
      for (const f of disruptionsRes?.features ?? []) {
        const e = toEvent(f, 'disruptions');
        if (e && sourceFilter(e, sources)) events.push(f);
      }
      const cellSize = 2;
      const grid = new Map();
      for (const ev of events) {
        const lon = ev?.geometry?.coordinates?.[0] ?? ev?.properties?.lon;
        const lat = ev?.geometry?.coordinates?.[1] ?? ev?.properties?.lat;
        if (!Number.isFinite(Number(lon)) || !Number.isFinite(Number(lat))) continue;
        const key = `${Math.floor(Number(lat) / cellSize)}_${Math.floor(Number(lon) / cellSize)}`;
        if (!grid.has(key)) grid.set(key, { lat: 0, lon: 0, count: 0, types: new Set() });
        const c = grid.get(key);
        c.lat += Number(lat);
        c.lon += Number(lon);
        c.count++;
        c.types.add(ev?.properties?.kind ?? ev?.properties?.event_type ?? 'event');
        grid.set(key, c);
      }
      const regions = [...grid.entries()]
        .filter(([, v]) => v.count >= 2)
        .map(([, v], i) => ({
          id: `region-${i}`,
          label: `Region (${v.count} events)`,
          centroid: [v.lon / v.count, v.lat / v.count],
          bbox: [
            v.lon / v.count - cellSize,
            v.lat / v.count - cellSize,
            v.lon / v.count + cellSize,
            v.lat / v.count + cellSize,
          ].join(','),
          activityCount: v.count,
          eventTypes: [...v.types],
        }))
        .sort((a, b) => b.activityCount - a.activityCount)
        .slice(0, limit);
      return jsonResponse({ ok: true, regions, sourcesAvailable: ['news', 'events', 'conflict', 'disruptions'] });
    }

    if (path === 'trending') {
      const timeRange = url.searchParams.get('timeRange') || '24h';
      const limit = Math.min(50, Math.max(5, parseInt(url.searchParams.get('limit') || '15', 10) || 15));
      const sources = url.searchParams.get('sources') || '';
      const days = timeRange === '7d' ? 7 : 1;
      const fetches = [
        fetch(
          `${origin}/api/feed/aggregate?limit=100&timeRange=${timeRange === '7d' ? '7d' : '24h'}`
        ).then((r) => (r.ok ? r.json() : { headlines: [] })).catch(() => ({ headlines: [] })),
        fetch(
          `${origin}/api/events/all?period=${timeRange === '7d' ? 'week' : 'day'}`
        ).then((r) => (r.ok ? r.json() : { features: [] })).catch(() => ({ features: [] })),
        fetch(`${origin}/api/acled?days=${days}&limit=100`).then((r) =>
          r.ok ? r.json() : { features: [] }
        ).catch(() => ({ features: [] })),
        fetch(`${origin}/api/disruptions`).then((r) =>
          r.ok ? r.json() : { features: [] }
        ).catch(() => ({ features: [] })),
      ];
      const results = await Promise.all(fetches);
      const feedRes = results[0];
      const eventsRes = results[1];
      const acledRes = results[2];
      const disruptionsRes = results[3];
      const all = [];
      for (const h of feedRes?.headlines ?? []) {
        const coords = getCoordsForHeadline(h);
        if (!coords) continue;
        const ev = {
          geometry: { type: 'Point', coordinates: [Number(coords[0]), Number(coords[1])] },
          properties: { kind: 'news', title: h.title, link: h.link, source: h.source, pubDate: h.pubDate },
        };
        const e = toEvent(ev, 'news');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      for (const f of eventsRes?.features ?? []) {
        const e = toEvent(f, 'events');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      for (const f of acledRes?.features ?? []) {
        const e = toEvent(f, 'conflict');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      for (const f of disruptionsRes?.features ?? []) {
        const e = toEvent(f, 'disruptions');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      all.sort(
        (a, b) =>
          (b.timestamp ? new Date(b.timestamp).getTime() : 0) -
          (a.timestamp ? new Date(a.timestamp).getTime() : 0)
      );
      const events = all.slice(0, limit);
      return jsonResponse({ ok: true, events, sourcesAvailable: ['news', 'events', 'conflict', 'disruptions'] });
    }

    if (path === 'query') {
      const bbox = url.searchParams.get('bbox');
      const center = url.searchParams.get('center');
      const radius = url.searchParams.get('radius') ? parseFloat(url.searchParams.get('radius')) : null;
      const keywords = url.searchParams.get('keywords');
      const eventType = url.searchParams.get('eventType');
      const sources = url.searchParams.get('sources') || '';
      const timeRange = url.searchParams.get('timeRange') || '24h';
      const limit = Math.min(500, Math.max(10, parseInt(url.searchParams.get('limit') || '100', 10) || 100));

      const fetches = [
        fetch(
          `${origin}/api/feed/aggregate?limit=300&timeRange=${timeRange === '30d' ? 'all' : timeRange}`
        ).then((r) => (r.ok ? r.json() : { headlines: [] })).catch(() => ({ headlines: [] })),
        fetch(
          `${origin}/api/events/all?period=${timeRange === '7d' || timeRange === '30d' ? 'week' : 'day'}`
        ).then((r) => (r.ok ? r.json() : { features: [] })).catch(() => ({ features: [] })),
        fetch(
          `${origin}/api/acled?days=${timeRange === '30d' ? 30 : timeRange === '7d' ? 7 : 1}&limit=300`
        ).then((r) => (r.ok ? r.json() : { features: [] })).catch(() => ({ features: [] })),
        fetch(`${origin}/api/disruptions`).then((r) =>
          r.ok ? r.json() : { features: [] }
        ).catch(() => ({ features: [] })),
      ];
      const results = await Promise.all(fetches);
      const feedRes = results[0];
      const eventsRes = results[1];
      const acledRes = results[2];
      const disruptionsRes = results[3];

      const all = [];
      for (const h of feedRes?.headlines ?? []) {
        const coords = getCoordsForHeadline(h);
        if (!coords) continue;
        const ev = {
          geometry: { type: 'Point', coordinates: [Number(coords[0]), Number(coords[1])] },
          properties: { kind: 'news', title: h.title, description: h.description, link: h.link, source: h.source, pubDate: h.pubDate },
        };
        const e = toEvent(ev, 'news');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      for (const f of eventsRes?.features ?? []) {
        const e = toEvent(f, 'events');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      for (const f of acledRes?.features ?? []) {
        const e = toEvent(f, 'conflict');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      for (const f of disruptionsRes?.features ?? []) {
        const e = toEvent(f, 'disruptions');
        if (e && sourceFilter(e, sources)) all.push(e);
      }
      let filtered = all.filter((e) => inBbox(e.lon, e.lat, bbox) && inRadius(e.lon, e.lat, center, radius));
      if (keywords) filtered = filtered.filter((e) => matchesKeywords((e?.title || '') + ' ' + (e?.label || ''), keywords));
      if (eventType) filtered = filtered.filter((e) => (e?.eventType || '').toLowerCase().includes(eventType.toLowerCase()));
      filtered = filtered.slice(0, limit);
      return jsonResponse({ ok: true, events: filtered, total: filtered.length, sourcesAvailable: ['news', 'events', 'conflict', 'disruptions'] });
    }

    return jsonResponse({ ok: false, error: 'Unknown route' }, { status: 404 });
  } catch (e) {
    return jsonResponse({ ok: false, error: String(e?.message || e), events: [], regions: [] }, { status: 500 });
  }
}
