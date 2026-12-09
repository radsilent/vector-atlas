import { haversineKm, haversineKmBetweenCountries } from './mobilityFeasibleGraph.js';
import { migrationApprovalFriction } from './migrationPolicyService.js';
import { countryName } from '../data/countryNames.js';

/**
 * @param {number} km
 */
function travelDaysTypical(km) {
  if (!Number.isFinite(km) || km < 0) return 5;
  if (km < 800) return 2;
  if (km < 2500) return 5;
  if (km < 7000) return 10;
  if (km < 12000) return 18;
  return 24;
}

const LOGISTICS_WEEKS = { low: 6, medium: 4, high: 2.5 };

/**
 * Heuristic months per leg: travel + household logistics + visas / settlement paperwork.
 * Not legal advice — for planning orientation only.
 *
 * @param {string[]} path ISO2 sequence
 * @param {import('../types.js').MobilityScenario} scenario
 * @param {import('../types.js').SimulationModifiers} simulation
 * @param {{ cityStops?: import('../types.js').CityHub[] }} [opts] when provided and same length as path, distances use city hubs
 * @returns {{
 *   legs: object[],
 *   totalMonthsTypical: number,
 *   summary: string,
 *   disclaimer: string,
 * }}
 */
export function buildRelocationTimeline(path, scenario, simulation = {}, opts = {}) {
  if (!path || path.length < 2) {
    return {
      legs: [],
      totalMonthsTypical: 0,
      summary: 'No relocation legs — origin and destination are the same or path is empty.',
      disclaimer:
        'Illustrative schedule only. Real timelines depend on visas, consulates, housing markets, and personal circumstances.',
    };
  }

  const capLevel = scenario.capitalMobilityLevel || 'medium';
  const baseLogisticsWeeks = LOGISTICS_WEEKS[capLevel] ?? LOGISTICS_WEEKS.medium;
  const capitalEase = { low: 1.15, medium: 1, high: 0.88 }[capLevel] ?? 1;
  const migTight = 1 + 0.45 * Math.max(0, simulation.migrationRegimeTighteningDelta ?? 0);

  const exitPref = scenario.exitCorridorPreference || 'any';
  /** Sea / yacht exits are slower and often need more berth & clearance lead time (stylized). */
  let travelDayScale = 1;
  let logisticsWeekScale = 1;
  let adminMonthsPerLegBump = 0;
  if (exitPref === 'commercial_sea') {
    travelDayScale = 1.55;
    logisticsWeekScale = 1.22;
  } else if (exitPref === 'private_yacht_port') {
    travelDayScale = 2;
    logisticsWeekScale = 1.12;
    adminMonthsPerLegBump = 0.42;
  }
  const logisticsWeeks = baseLogisticsWeeks * logisticsWeekScale;

  const cityStops = opts.cityStops;
  const useCities =
    Array.isArray(cityStops) && cityStops.length === path.length && cityStops.every((c) => c && Number.isFinite(c.lon) && Number.isFinite(c.lat));

  const legs = [];
  let cumulative = 0;

  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i];
    const to = path[i + 1];
    const km = useCities
      ? haversineKm([cityStops[i].lon, cityStops[i].lat], [cityStops[i + 1].lon, cityStops[i + 1].lat])
      : haversineKmBetweenCountries(from, to);
    const friction = migrationApprovalFriction(from, to, scenario.citizenships);
    const travelDays = Math.min(140, Math.round(travelDaysTypical(km) * travelDayScale));
    const travelMonths = travelDays / 30;
    const logisticsMonths = logisticsWeeks / 4.345;
    const administrativeMonths = (1.2 + friction * 14) * migTight * capitalEase + adminMonthsPerLegBump;
    const legTotal = travelMonths + logisticsMonths + administrativeMonths;
    cumulative += legTotal;

    const fromCity = useCities ? cityStops[i] : null;
    const toCity = useCities ? cityStops[i + 1] : null;

    legs.push({
      step: i + 1,
      from,
      to,
      fromCityId: fromCity?.id ?? null,
      toCityId: toCity?.id ?? null,
      fromCityName: fromCity?.name ?? null,
      toCityName: toCity?.name ?? null,
      fromName: countryName(from),
      toName: countryName(to),
      distanceKm: Math.round(km),
      travelDaysTypical: travelDays,
      logisticsWeeksTypical: Math.round(logisticsWeeks * 10) / 10,
      administrativeMonthsTypical: Math.round(administrativeMonths * 10) / 10,
      legTotalMonthsTypical: Math.round(legTotal * 10) / 10,
      cumulativeMonthsTypical: Math.round(cumulative * 10) / 10,
      approvalFriction: Math.round(friction * 1000) / 1000,
    });
  }

  const total = Math.round(cumulative * 10) / 10;
  const years = (total / 12).toFixed(1);

  const seaClause =
    exitPref === 'commercial_sea'
      ? ' Modeled with longer travel legs for commercial sea (ferry / cruise / cargo-passenger where available).'
      : exitPref === 'private_yacht_port'
        ? ' Modeled with slower travel and extra clearance/berth overhead for private or chartered vessels via major ports.'
        : '';

  return {
    legs,
    totalMonthsTypical: total,
    summary: `Typical modeled time from first move to settled in final country: about ${total} months (~${years} years), excluding long appeals or employer transfers.${seaClause}`,
    disclaimer:
      'Illustrative schedule only. Replace with counsel-backed dates for visas, tax residency, and school enrollment. Maritime timing varies sharply by route, season, berth availability, and port state.',
  };
}
