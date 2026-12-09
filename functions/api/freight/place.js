/**
 * GET /api/freight/place?q=Dallas, TX
 * Resolve a place to coordinates the same way pipelines do: "lat, lon", a US land crossing, a freight
 * hub, or a US Census place ("City, ST"; a bare name only when it is unique to one state).
 */
import { json } from '../../lib/tariff-http.js';
import { loadPlaces, resolvePlace } from '../../lib/hubs.js';

export async function onRequestGet({ request }) {
  const q = (new URL(request.url).searchParams.get('q') || '').slice(0, 120);
  if (!q.trim()) return json({ ok: false, error: 'Type a place.' }, { status: 400 });
  try {
    const p = resolvePlace(q, await loadPlaces());
    return p ? json({ ok: true, place: { lat: p.lat, lon: p.lon, label: p.label } }, { maxAge: 86400 })
      : json({ ok: false, error: 'No US place by that name. Add the state (City, ST), use a crossing name, or coordinates like 27.5, -99.5.' }, { status: 404 });
  } catch (e) {
    return json({ ok: false, error: String(e.message || e) }, { status: 502 });
  }
}
