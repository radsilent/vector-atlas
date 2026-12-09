/**
 * GET /api/tariffs/border
 * Live commercial (truck) lane wait times at US land ports from CBP, with approximate
 * map positions for each crossing.
 */
import { json, cachedJson } from '../../lib/tariff-http.js';
import { CROSSINGS } from '../../lib/crossings.js';

const lane = (l = {}) => ({
  status: l.operational_status || '',
  delay: l.delay_minutes === '' || l.delay_minutes == null ? null : Number(l.delay_minutes),
  open: l.lanes_open === '' || l.lanes_open == null ? null : Number(l.lanes_open),
  updated: l.update_time || '',
});

export async function onRequestGet() {
  try {
    const rows = await cachedJson('https://bwt.cbp.gov/api/bwtnew', 300);
    const ports = rows
      .filter((r) => !['', 'N/A', '0', undefined].includes(r.commercial_vehicle_lanes?.maximum_lanes))
      .map((r) => {
        const cv = r.commercial_vehicle_lanes;
        const pos = CROSSINGS[r.port_number] || null;
        return {
          id: r.port_number,
          border: /mex/i.test(r.border) ? 'Mexico' : 'Canada',
          port: r.port_name.trim(),
          crossing: (r.crossing_name || '').trim(),
          hours: r.hours,
          status: r.port_status,
          maxLanes: Number(cv.maximum_lanes) || null,
          standard: lane(cv.standard_lanes),
          fast: lane(cv.FAST_lanes),
          lat: pos?.[0] ?? null,
          lon: pos?.[1] ?? null,
          asOf: `${r.date} ${r.time}`,
        };
      });
    return json({ ok: true, ports, source: 'U.S. Customs and Border Protection, Border Wait Times (bwt.cbp.gov)' }, { maxAge: 120 });
  } catch (e) {
    return json({ ok: false, error: `CBP border wait times failed: ${e.message}` }, { status: 502 });
  }
}
