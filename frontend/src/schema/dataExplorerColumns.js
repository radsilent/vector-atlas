/**
 * Column definitions for Data Explorer tables.
 * Provides labels, tooltips, and sortability metadata.
 */

import { mobilityExplorerWeightedIndexTooltip } from '../mobility/services/mobilityExplorerWeightedIndex.js';

export const NODE_COLUMNS = [
  { id: 'label', label: 'Label', tooltip: 'Display name of the node (e.g., facility, port, news headline)', type: 'string', sortable: true },
  { id: 'kind', label: 'Type', tooltip: 'Node type: facility, ixp, port, airport, news, conflict, etc.', type: 'string', sortable: true },
  { id: 'country', label: 'Country', tooltip: 'ISO country code or full country name', type: 'string', sortable: true },
  { id: 'date', label: 'Date', tooltip: 'Event date (for news, conflicts)', type: 'string', sortable: true },
  { id: 'lat', label: 'Latitude', tooltip: 'Geographic latitude (WGS84)', type: 'number', sortable: true },
  { id: 'lon', label: 'Longitude', tooltip: 'Geographic longitude (WGS84)', type: 'number', sortable: true },
  { id: 'id', label: 'ID', tooltip: 'Unique identifier for the node', type: 'string', sortable: true },
];

export const EDGE_COLUMNS = [
  { id: 'from', label: 'From', tooltip: 'Source node ID', type: 'string', sortable: true },
  { id: 'to', label: 'To', tooltip: 'Target node ID', type: 'string', sortable: true },
  { id: 'typeLabel', label: 'Type', tooltip: 'Connection type (e.g., shipping route, facility to landing)', type: 'string', sortable: true },
  { id: 'distance_km', label: 'Distance (km)', tooltip: 'Length of the link in kilometers', type: 'number', sortable: true },
  { id: 'id', label: 'ID', tooltip: 'Unique identifier for the edge', type: 'string', sortable: true },
];

export const HISTORICAL_COLUMNS = [
  { id: 'source_type', label: 'Source', tooltip: 'Data source: ACLED, UCDP, Wildfire, or Events', type: 'string', sortable: true },
  { id: 'label', label: 'Label', tooltip: 'Event or incident description', type: 'string', sortable: true },
  { id: 'kind', label: 'Kind', tooltip: 'Event classification', type: 'string', sortable: true },
  { id: 'country', label: 'Country', tooltip: 'Country or region', type: 'string', sortable: true },
  { id: 'location', label: 'Location', tooltip: 'Specific location or admin region', type: 'string', sortable: true },
  { id: 'place', label: 'Place', tooltip: 'Place name when available', type: 'string', sortable: true },
  { id: 'date', label: 'Date', tooltip: 'Event date', type: 'string', sortable: true },
  { id: 'magnitude', label: 'Magnitude', tooltip: 'Severity or magnitude value', type: 'number', sortable: true },
  { id: 'fatalities', label: 'Fatalities', tooltip: 'Number of reported fatalities', type: 'number', sortable: true },
  { id: 'lat', label: 'Latitude', tooltip: 'Geographic latitude (WGS84)', type: 'number', sortable: true },
  { id: 'lon', label: 'Longitude', tooltip: 'Geographic longitude (WGS84)', type: 'number', sortable: true },
  { id: 'provider', label: 'Provider', tooltip: 'Data provider (e.g., NASA FIRMS)', type: 'string', sortable: true },
];

export function getColumnIds(columns) {
  return columns.map((c) => c.id);
}

export function getColumnLabels(columns) {
  return Object.fromEntries(columns.map((c) => [c.id, c.label]));
}

export function getColumnTooltips(columns) {
  return Object.fromEntries(columns.filter((c) => c.tooltip).map((c) => [c.id, c.tooltip]));
}

/** Per-country rows for Global mobility / mobility world — assembled world signals + intelligence priors */
export const MOBILITY_WORLD_COLUMNS = [
  { id: 'iso', label: 'ISO', tooltip: 'ISO 3166-1 alpha-2 (mobility graph corpus)', type: 'string', sortable: true },
  { id: 'country', label: 'Country', tooltip: 'English short name', type: 'string', sortable: true },
  {
    id: 'weightedIndex',
    label: 'Wtd index',
    tooltip: mobilityExplorerWeightedIndexTooltip(),
    type: 'number',
    sortable: true,
  },
  { id: 'conflictIntensity', label: 'Conflict', tooltip: 'Normalized event density from live ACLED + conflict-like disruptions loaded in Data Explorer (0–1)', type: 'number', sortable: true },
  { id: 'governanceQuality', label: 'Gov', tooltip: 'Intelligence prior: governance quality (0–1)', type: 'number', sortable: true },
  { id: 'instStability', label: 'Instit.', tooltip: 'Intelligence prior: institutional stability (0–1)', type: 'number', sortable: true },
  { id: 'econDepth', label: 'Econ', tooltip: 'Intelligence prior: economic depth / capacity (0–1)', type: 'number', sortable: true },
  { id: 'militaryTargetExposure', label: 'Mil.tgt', tooltip: 'Derived: military / conflict exposure stress (0–1)', type: 'number', sortable: true },
  { id: 'economicResilience', label: 'E.resil', tooltip: 'Derived: economic resilience after shock model (0–1)', type: 'number', sortable: true },
  { id: 'migrationAccessibility', label: 'Migr.', tooltip: 'Derived: migration accessibility (visas, friction) (0–1)', type: 'number', sortable: true },
  { id: 'infrastructureContinuity', label: 'Infra', tooltip: 'Derived: infrastructure continuity prior × supply stress (0–1)', type: 'number', sortable: true },
  { id: 'politicalStability', label: 'Pol.', tooltip: 'Derived: political stability under stress (0–1)', type: 'number', sortable: true },
  { id: 'resourceSelfSufficiency', label: 'Res.', tooltip: 'Derived: resource self-sufficiency (0–1)', type: 'number', sortable: true },
  { id: 'corridorFailureLikelihood', label: 'Corr.fail', tooltip: 'Derived: corridor failure likelihood (0–1)', type: 'number', sortable: true },
  { id: 'mobilityScore', label: 'Mobility', tooltip: 'Composite mobility score used in path search (0–1)', type: 'number', sortable: true },
  {
    id: 'mapSafety',
    label: 'Map hue',
    tooltip: 'Same composite as Global mobility map node hue — peace & stability (0–1, greener = higher)',
    type: 'number',
    sortable: true,
  },
  {
    id: 'mapQoL',
    label: 'Map sat.',
    tooltip: 'Same composite as Global mobility map node saturation — economy & infrastructure (0–1, more vivid = higher)',
    type: 'number',
    sortable: true,
  },
];
