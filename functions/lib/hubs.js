/**
 * Locations for pipelines: resolve a pickup, delivery or crossing to a point, then find the nearest
 * freight hubs (BTS NTAD seaports, rail ramps, air cargo, Ro/Ro, truck parking) to link in the graph.
 * No geocoder: a location resolves only against real places we hold (hub names and cities, CBP
 * land ports, US Census places) or explicit "lat, lon". Anything else is reported as unresolved, never guessed.
 */
import { getFreightLocations } from '../api/freight/locations.js';
import { CROSSINGS } from './crossings.js';
import { cachedJson } from './tariff-http.js';
import { US_PLACES } from './us-places.js';

const STATES = { alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'puerto rico': 'PR' };

/** Census places, indexed once per isolate: "name|ST", and by bare name only where the name is unique to one state. */
let placeIndex = null;
function censusIndex() {
  if (placeIndex) return placeIndex;
  const byNameState = new Map(); const byName = new Map();
  for (const line of US_PLACES.split('\n')) {
    const [st, name, lat, lon, km2, inc] = line.split('|');
    const rec = { lat: Number(lat), lon: Number(lon), label: `${name}, ${st}`, rank: Number(inc) * 1e6 + Number(km2) };
    const n = name.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    byNameState.set(`${n}|${st}`, rec);
    const cur = byName.get(n);
    byName.set(n, cur ? { ...cur, states: cur.states + 1 } : { ...rec, states: 1 });
  }
  placeIndex = { byNameState, byName };
  return placeIndex;
}

/** "Dallas, TX" | "Dallas TX" | "Dallas, Texas" -> { name, st } */
function splitCityState(t) {
  const m = t.match(/^(.*?)[,\s]+([A-Za-z]{2}|[A-Za-z ]{4,})\.?\s*(?:\d{5}(?:-\d{4})?)?$/);
  if (!m) return null;
  const raw = m[2].trim().toLowerCase();
  const st = raw.length === 2 ? raw.toUpperCase() : STATES[raw];
  return st ? { name: m[1].trim(), st } : null;
}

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
  const cityStates = new Map();
  for (const h of hubs) if (h.city) { const k = norm(h.city); cityStates.set(k, (cityStates.get(k) || new Set()).add(h.state)); }
  for (const h of hubs) {
    add(h.name, { lat: h.lat, lon: h.lon, label: h.name });
    if (h.city) {
      add(`${h.city} ${h.state}`, { lat: h.lat, lon: h.lon, label: `${h.city}, ${h.state}` });
      if (cityStates.get(norm(h.city)).size === 1) add(h.city, { lat: h.lat, lon: h.lon, label: `${h.city}, ${h.state}` }); // bare city only when unambiguous
    }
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
  const census = censusIndex();
  const cs = splitCityState(t);
  if (cs) {
    const hit = census.byNameState.get(`${norm(cs.name).replace(/^(saint|st) /, (x) => x)}|${cs.st}`)
      || census.byNameState.get(`${norm(cs.name).replace(/^st /, 'saint ')}|${cs.st}`)
      || census.byNameState.get(`${norm(cs.name).replace(/^saint /, 'st ')}|${cs.st}`);
    if (hit) return hit;
  }
  const noState = norm(t.replace(/,\s*[A-Za-z]{2}$/, ''));
  if (places.byKey.has(noState)) return places.byKey.get(noState);
  const only = census.byName.get(key);
  if (only && only.states === 1) return only; // a name in several states needs its state, so no guessing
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
