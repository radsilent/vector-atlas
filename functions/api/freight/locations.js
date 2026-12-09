/**
 * GET /api/freight/locations[?type=port,rail,air,roro,parking]
 * US freight locations from the Bureau of Transportation Statistics National Transportation Atlas
 * Database (public domain, keyless ArcGIS services): principal seaports, rail intermodal ramps
 * (TOFC/COFC), air-to-truck cargo terminals, Ro/Ro terminals and interstate truck parking.
 * Normalised to { id, type, name, city, state, lat, lon, props } and cached for a day.
 */
import { json } from '../../lib/tariff-http.js';

const BASE = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services';
const clean = (s) => (s == null ? '' : String(s).trim());

const LAYERS = {
  port: {
    service: 'NTAD_Hazard_Exposure_Principal_Ports', fields: 'PORT,TYPE,PRINCIPAL_PORT', centroid: true,
    map: (a, x, y) => {
      const [name, state] = clean(a.PRINCIPAL_PORT).split(/,\s*(?=[A-Z]{2}$)/);
      return { id: `port:${a.PORT}`, name, state: state || '', lat: y, lon: x, props: { 'Port type': clean(a.TYPE), 'USACE port code': a.PORT } };
    },
  },
  rail: {
    service: 'NTAD_Intermodal_Freight_Facilities_Rail_TOFC_COFC', fields: '*',
    map: (a, x, y) => ({ id: `rail:${a.OBJECTID}`, name: clean(a.TERMINAL) === 'Seaport' && a.PORT ? `${clean(a.PORT)} rail terminal` : clean(a.TERMINAL), city: clean(a.CITY), state: clean(a.STATE), lat: a.LAT ?? y, lon: a.LON ?? x,
      props: { Railroads: clean(a.RAIL_CO), Equipment: clean(a.EQUIPMENT), Address: [clean(a.TERM_ADDRESS), clean(a.CITY), clean(a.STATE), clean(a.ZIP_CODE)].filter(Boolean).join(', '), 'Access road': clean(a.ACCESS_RD), Port: clean(a.PORT), SPLC: clean(a.SPLC) } }),
  },
  air: {
    service: 'NTAD_Intermodal_Freight_Facilities_Air_to_Truck', fields: '*',
    map: (a, x, y) => ({ id: `air:${a.OBJECTID}`, name: `${clean(a.LOCID)} air cargo`, lat: y, lon: x,
      props: { 'Airport code': clean(a.LOCID), Operators: clean(a.FACILITY_C), 'Estimated area (sq ft)': a.EST_AREA || '', 'As of': clean(a.DATE) } }),
  },
  roro: {
    service: 'NTAD_Intermodal_Freight_Facilities_Marine_Roll_on_Roll_off', fields: '*',
    map: (a, x, y) => ({ id: `roro:${a.OBJECTID}`, name: `${clean(a.PORT)}${a.TERMINAL ? `, ${clean(a.TERMINAL)}` : ''}`, city: clean(a.CITY), state: clean(a.STATE), lat: a.LAT ?? y, lon: a.LON ?? x,
      props: { 'Operated by': clean(a.OPERATED_BY), Equipment: clean(a.EQUIPMENT), Railroads: clean(a.RAIL_CO), Address: [clean(a.TERM_ADDRESS), clean(a.CITY), clean(a.STATE), clean(a.ZIP_CODE)].filter(Boolean).join(', '), 'Access road': clean(a.ACCESS_RD) } }),
  },
  parking: {
    service: 'NTAD_Truck_Stop_Parking', fields: '*',
    map: (a, x, y) => ({ id: `parking:${a.OBJECTID}`, name: clean(a.nhs_rest_stop) && !/^NHS Rest Stop or Truck Facility/i.test(clean(a.nhs_rest_stop)) ? clean(a.nhs_rest_stop) : `${clean(a.highway_route) || 'Highway'} truck parking${a.mile_post && !/^(NA|N\/A|0)?$/i.test(clean(a.mile_post)) ? `, mile ${clean(a.mile_post)}` : ''}`, city: clean(a.municipality), state: clean(a.state), lat: a.latitude ?? y, lon: a.longitude ?? x,
      props: { Highway: clean(a.highway_route), 'Mile post': clean(a.mile_post), County: clean(a.county), 'Truck spaces': a.number_of_spots ?? '' } }),
  },
};

export const FREIGHT_SOURCE = 'Bureau of Transportation Statistics, National Transportation Atlas Database';

async function fetchLayer(type) {
  const L = LAYERS[type];
  const out = [];
  for (let offset = 0; offset < 10000; offset += 2000) {
    const qs = new URLSearchParams({ where: '1=1', outFields: L.fields, outSR: '4326', resultOffset: String(offset), resultRecordCount: '2000', f: 'json' });
    if (L.centroid) { qs.set('returnCentroid', 'true'); qs.set('returnGeometry', 'false'); }
    const res = await fetch(`${BASE}/${L.service}/FeatureServer/0/query?${qs}`, { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!res.ok) throw new Error(`${type}: BTS answered HTTP ${res.status}`);
    const d = await res.json();
    if (d.error) throw new Error(`${type}: ${d.error.message}`);
    for (const f of d.features || []) {
      const g = L.centroid ? f.centroid : f.geometry;
      const row = L.map(f.attributes || {}, g?.x, g?.y);
      if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon) || !row.name) continue;
      for (const k of Object.keys(row.props)) if (row.props[k] === '' || row.props[k] == null) delete row.props[k];
      out.push({ type, city: '', state: '', ...row });
    }
    if (!d.exceededTransferLimit && (d.features || []).length < 2000) break;
  }
  return out;
}

export async function getFreightLocations(types = Object.keys(LAYERS)) {
  const results = await Promise.allSettled(types.map(fetchLayer));
  const locations = []; const errors = [];
  results.forEach((r, i) => (r.status === 'fulfilled' ? locations.push(...r.value) : errors.push(`${types[i]}: ${r.reason?.message || r.reason}`)));
  return { locations, errors };
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const want = (url.searchParams.get('type') || '').split(',').filter((t) => LAYERS[t]);
  const types = want.length ? want : Object.keys(LAYERS);
  const cache = caches.default;
  const key = new Request(`https://cache.vectoratlas.app/freight/${types.sort().join(',')}/v2`);
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const { locations, errors } = await getFreightLocations(types);
    if (!locations.length) return json({ ok: false, error: errors.join('; ') || 'No locations returned' }, { status: 502 });
    const counts = {}; for (const l of locations) counts[l.type] = (counts[l.type] || 0) + 1;
    const res = json({ ok: true, source: FREIGHT_SOURCE, counts, errors, locations });
    if (!errors.length) {
      const toCache = new Response(res.clone().body, res);
      toCache.headers.set('cache-control', 'public, max-age=86400');
      await cache.put(key, toCache);
    }
    return res;
  } catch (e) {
    return json({ ok: false, error: String(e.message || e) }, { status: 502 });
  }
}
