import { resolveMobilityGraphIso2 } from '../data/countryIsoResolve.js';

/**
 * Weight one event using source fields (fatalities when present).
 * @param {Record<string, unknown>} [props]
 */
function eventWeightFromProperties(props) {
  const fatal = Number(props?.fatalities ?? props?.FATALITIES ?? 0);
  const wFatal = Number.isFinite(fatal) && fatal > 0 ? Math.log1p(fatal) : 0;
  return 1 + wFatal;
}

/**
 * Facade: geopolitical signal ingestion. Does not duplicate providers — consumes
 * pre-aggregated conflict / event summaries passed from the UI (e.g. ACLED GeoJSON).
 * Resolves `properties.country` from ISO2 or full country names (ACLED/UCDP) into
 * mobility-graph ISO2 codes, then aggregates intensity using event counts plus
 * log-scaled fatalities when available.
 *
 * @param {{ features?: Array<{ properties?: Record<string, unknown> }> } | null} conflictGeoJSON
 * @returns {Record<string, number>} country ISO2 (upper) → normalized conflict intensity 0..1
 */
export function aggregateConflictIntensityByCountry(conflictGeoJSON) {
  const weights = {};
  const feats = conflictGeoJSON?.features || [];
  for (const f of feats) {
    const p = f?.properties || {};
    const raw =
      p.country_iso ||
      p.iso2 ||
      p.country_code ||
      p.country ||
      p.COUNTRY ||
      '';
    const iso = resolveMobilityGraphIso2(raw);
    if (!iso) continue;
    const w = eventWeightFromProperties(p);
    weights[iso] = (weights[iso] || 0) + w;
  }
  const vals = Object.values(weights);
  const max = Math.max(1e-9, ...vals);
  const out = {};
  for (const [k, v] of Object.entries(weights)) {
    out[k] = Math.min(1, v / max);
  }
  return out;
}
