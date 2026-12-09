/**
 * Cloudflare Pages Function: ACLED conflict events.
 * Requires: ACLED_ACCESS_TOKEN, or (ACLED_EMAIL + ACLED_PASSWORD) for OAuth.
 * ACLED now uses OAuth: https://acleddata.com/api-authentication
 * API: https://acleddata.com/api/acled/read
 */

const ACLED_READ_URL = 'https://acleddata.com/api/acled/read';
const ACLED_TOKEN_URL = 'https://acleddata.com/oauth/token';
const CACHE_TTL = 15 * 60;

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('cache-control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

/** Fetch OAuth access token from ACLED using email + password. */
async function fetchACLEDToken(email, password) {
  const body = new URLSearchParams({
    username: email,
    password,
    grant_type: 'password',
    client_id: 'acled',
  });
  const res = await fetch(ACLED_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = `ACLED OAuth failed: ${res.status}`;
    try {
      const j = JSON.parse(text);
      const err = j?.error_description || j?.error || j?.message;
      if (err) msg += ` — ${String(err)}`;
    } catch {
      if (text) msg += ` — ${text.slice(0, 120)}`;
    }
    throw new Error(msg);
  }
  const json = JSON.parse(text);
  return json.access_token;
}

function acledToGeoJSON(data) {
  const rows = data?.data || [];
  const features = rows
    .filter((e) => {
      const lat = Number(e.latitude ?? e.LATITUDE);
      const lon = Number(e.longitude ?? e.LONGITUDE);
      return Number.isFinite(lat) && Number.isFinite(lon);
    })
    .map((e) => {
      const lat = Number(e.latitude ?? e.LATITUDE);
      const lon = Number(e.longitude ?? e.LONGITUDE);
      const eventType = e.event_type ?? e.EVENT_TYPE ?? 'Conflict';
      const subType = e.sub_event_type ?? e.SUB_EVENT_TYPE ?? '';
      const location = e.location ?? e.LOCATION ?? e.admin1 ?? e.ADMIN1 ?? e.country ?? e.COUNTRY ?? 'Unknown';
      const country = e.country ?? e.COUNTRY ?? '';
      const admin1 = e.admin1 ?? e.ADMIN1 ?? '';
      const eventDate = e.event_date ?? e.EVENT_DATE ?? '';
      const fatalities = Number(e.fatalities ?? e.FATALITIES ?? 0) || 0;
      const notes = (e.notes ?? e.NOTES ?? '').slice(0, 500);
      return {
        type: 'Feature',
        id: e.event_id_cnty ?? e.EVENT_ID_CNTY ?? `acled-${lat}-${lon}`,
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: {
          kind: 'conflict',
          label: `${eventType}${subType ? ` - ${subType}` : ''}`,
          event_type: eventType,
          sub_event_type: subType,
          location,
          country,
          admin1,
          event_date: eventDate,
          fatalities,
          notes,
          source: 'ACLED',
          source_url: 'https://acleddata.com/data/',
        },
      };
    });
  return { type: 'FeatureCollection', features };
}

export async function onRequest(context) {
  const { env, request } = context;
  // Support both plain and VITE_ prefixed vars (Cloudflare Pages may expose either)
  let token = env.ACLED_ACCESS_TOKEN || env.VITE_ACLED_ACCESS_TOKEN || '';
  const email = (env.ACLED_EMAIL || env.VITE_ACLED_EMAIL || '').trim();
  const password = (env.ACLED_PASSWORD || env.VITE_ACLED_PASSWORD || '').trim();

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

  // Resolve token: OAuth access token, or fetch via email+password
  if (!token && email && password) {
    try {
      token = await fetchACLEDToken(email, password);
    } catch (e) {
      return jsonResponse({
        ok: false,
        error: `ACLED auth failed: ${e?.message || e}. Ensure ACLED_EMAIL and ACLED_PASSWORD match your myACLED login.`,
        features: [],
        type: 'FeatureCollection',
      }, { status: 200 });
    }
  }

  if (!token) {
    return jsonResponse({
      ok: false,
      error: 'ACLED not configured. Set ACLED_ACCESS_TOKEN, or ACLED_EMAIL + ACLED_PASSWORD in Cloudflare Pages → Settings → Environment variables (Production). See LIVE_DATA_SETUP.md.',
      features: [],
      type: 'FeatureCollection',
    }, { status: 200 });
  }

  const url = new URL(request.url);
  const days = Math.min(90, Math.max(1, parseInt(url.searchParams.get('days') || '30', 10)));
  const country = url.searchParams.get('country') || '';

  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);
  const startStr = start.toISOString().split('T')[0];
  const endStr = end.toISOString().split('T')[0];
  const eventDate = `${startStr}|${endStr}`;

  const limit = Math.min(20000, Math.max(100, parseInt(url.searchParams.get('limit') || '20000', 10) || 20000));
  const params = new URLSearchParams({
    event_type: 'Battles|Explosions/Remote violence|Violence against civilians|Protests|Riots|Strategic developments',
    // ACLED's OAuth API can return empty row arrays when `fields` projection is used.
    // Request the default object payload instead so events can be mapped reliably.
    limit: String(limit),
    event_date: eventDate,
    event_date_where: 'BETWEEN',
  });
  if (country) params.set('country', country);

  const apiUrl = `${ACLED_READ_URL}?${params.toString()}`;

  async function doFetch(authToken) {
    const headers = {
      'user-agent': 'Vector Atlas-Engine/1.0',
      accept: 'application/json',
      'Authorization': `Bearer ${authToken}`,
    };
    const res = await fetch(apiUrl, {
      headers,
      cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
    });
    return { res, needsRetry: res.status === 401 };
  }

  try {
    let { res, needsRetry } = await doFetch(token);

    // If 401 (token expired), fetch fresh token and retry once
    if (needsRetry && email && password) {
      try {
        token = await fetchACLEDToken(email, password);
        const retry = await doFetch(token);
        res = retry.res;
        needsRetry = retry.needsRetry;
      } catch (e) {
        return jsonResponse({
          ok: false,
          error: `ACLED token expired; refresh failed: ${e?.message || e}`,
          features: [],
          type: 'FeatureCollection',
        }, { status: 200 });
      }
    }

    if (!res.ok) {
      const text = await res.text();
      let errMsg = `ACLED API error: ${res.status}`;
      try {
        const j = JSON.parse(text);
        const detail = j?.error || j?.message || j?.error_description;
        if (detail) errMsg += ` — ${String(detail)}`;
      } catch {
        if (text) errMsg += ` — ${text.slice(0, 150)}`;
      }
      // OAuth can succeed while /api/acled/read returns 403 — account lacks event-level API entitlement.
      if (res.status === 403) {
        errMsg +=
          ' OAuth works but ACLED did not authorize this account for disaggregated API reads. Email access@acleddata.com (reference: myACLED login + API read 403). Run: npm run acled:verify';
      }
      return jsonResponse({
        ok: false,
        error: errMsg,
        features: [],
        type: 'FeatureCollection',
      }, { status: 200 });
    }

    const data = await res.json();
    const fc = acledToGeoJSON(data);
    return jsonResponse({ ok: true, ...fc });
  } catch (e) {
    return jsonResponse({
      ok: false,
      error: String(e?.message || e),
      features: [],
      type: 'FeatureCollection',
    }, { status: 200 });
  }
}
