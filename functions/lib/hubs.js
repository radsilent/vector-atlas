/**
 * Locations for pipelines: resolve a pickup, delivery or crossing to a point, then find the nearest
 * freight hubs (BTS NTAD seaports, rail ramps, air cargo, Ro/Ro, truck parking) to link in the graph.
 * No geocoder: a location resolves only against real places we hold (hub names and cities, CBP
 * land ports) or explicit "lat, lon". Anything else is reported as unresolved, never guessed.
 */
import { getFreightLocations } from '../api/freight/locations.js';
import { CROSSINGS } from './crossings.js';
import { cachedJson } from './tariff-http.js';

export const MAX_HUB_MILES = 150;

/** Which hub types matter for a mode, at a pickup or delivery. */
export const HUB_TYPES_FOR_MODE = { ocean: ['port'], air: ['air'], rail: ['rail'], truck: ['rail', 'parking'] };
/** At a land border crossing: where trailers and containers transfer, and where trucks stage. */
export const HUB_TYPES_AT_CROSSING = ['rail', 'parking'];

export function miles(a, b) {
  const R = 3958.8; const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r; const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export async function loadPlaces() {
  const [{ locations: hubs }, raw] = await Promise.all([
    getFreightLocations(),
    cachedJson('https://bwt.cbp.gov/api/bwtnew', 300).catch(() => []),
  ]);
  const crossings = [];
  for (const p of raw || []) {
    const pos = CROSSINGS[p.port_number];
    if (!pos) continue;
    crossings.push({ name: `${p.port_name}${p.crossing_name ? ` ${p.crossing_name}` : ''}`.trim(), port: p.port_name, lat: pos[0], lon: pos[1] });
  }
  // Index cities and names for exact-ish lookups.
  const byKey = new Map();
  const add = (k, place) => { const key = norm(k); if (key && !byKey.has(key)) byKey.set(key, place); };
  for (const c of crossings) { add(c.name, { ...c, label: c.name }); add(c.port, { ...c, label: c.port }); }
  for (const h of hubs) {
    add(h.name, { lat: h.lat, lon: h.lon, label: h.name });
    if (h.city) { add(`${h.city} ${h.state}`, { lat: h.lat, lon: h.lon, label: `${h.city}, ${h.state}` }); add(h.city, { lat: h.lat, lon: h.lon, label: `${h.city}, ${h.state}` }); }
  }
  return { hubs, crossings, byKey };
}

/** "27.5, -99.5" | a hub/crossing name | "City" | "City, ST" -> { lat, lon, label } or null. */
export function resolvePlace(text, places) {
  const t = String(text || '').trim();
  if (!t) return null;
  const m = t.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (m) {
    const lat = Number(m[1]); const lon = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon, label: t } : null;
  }
  const key = norm(t);
  if (places.byKey.has(key)) return places.byKey.get(key);
  const noState = norm(t.replace(/,\s*[A-Za-z]{2}$/, ''));
  if (places.byKey.has(noState)) return places.byKey.get(noState);
  // Crossing names in files are often short ("Laredo", "Otay Mesa", "Ambassador Bridge").
  const c = places.crossings.find((x) => norm(x.name).includes(key) || key.includes(norm(x.port)));
  return c ? { lat: c.lat, lon: c.lon, label: c.name } : null;
}

/** Nearest hub of each wanted type within MAX_HUB_MILES. */
export function nearestHubs(point, places, types) {
  const out = [];
  for (const type of types) {
    let best = null; let bestD = Infinity;
    for (const h of places.hubs) {
      if (h.type !== type) continue;
      const d = miles(point, h);
      if (d < bestD) { bestD = d; best = h; }
    }
    if (best && bestD <= MAX_HUB_MILES) out.push({ hub: best, miles: Math.round(bestD * 10) / 10 });
  }
  return out;
}
