/**
 * Colorblind-safe palette (Paul Tol vibrant) — distinguishable for protanopia, deuteranopia, tritanopia.
 * Avoids similar purples, blues, and teals that confuse borderline colorblind users.
 */
const CB = {
  blue: '#0077bb',
  cyan: '#33bbee',
  teal: '#009988',
  orange: '#ee7733',
  red: '#cc3311',
  magenta: '#ee3377',
  amber: '#bbbb00',
  gray: '#8b949e',
};

/** Layer registry — colorblind-safe palette */
export const LAYER_CONFIG = [
  { id: 'facility', label: 'Data Centers', color: CB.blue, group: 'Network', source: 'PeeringDB' },
  { id: 'ixp', label: 'IXPs', color: CB.teal, group: 'Network', source: 'PeeringDB' },
  { id: 'landing_point', label: 'Cable Landings', color: CB.magenta, group: 'Network', source: 'TeleGeography' },
  { id: 'asn', label: 'ASN (Autonomous Systems)', color: CB.cyan, group: 'Network', source: 'CAIDA' },
  { id: 'wlcg', label: 'WLCG (Grid)', color: CB.magenta, group: 'Network', source: 'CERN' },
  { id: 'port', label: 'Ports', color: CB.gray, group: 'Logistics', source: 'OSM' },
  { id: 'airport', label: 'Airports', color: CB.cyan, group: 'Logistics', source: 'OSM' },
  { id: 'ftz', label: 'FTZ / SEZ', color: CB.orange, group: 'Logistics', source: 'World Bank' },
  { id: 'nuclear', label: 'Nuclear Plants', color: CB.amber, group: 'Energy', source: 'OSM' },
  { id: 'substation', label: 'Substations', color: CB.amber, group: 'Energy', source: 'OSM' },
  { id: 'mineral', label: 'Critical Minerals', color: CB.red, group: 'Supply Chain', source: 'USGS' },
  { id: 'refinery', label: 'Refineries', color: CB.magenta, group: 'Supply Chain', source: 'OSM' },
  { id: 'university', label: 'Universities', color: CB.blue, group: 'Research', source: 'OSM' },
  { id: 'flight', label: 'Live Flights (ADS-B)', color: CB.cyan, group: 'Live', source: 'OpenSky', description: 'Real-time aircraft positions via ADS-B.' },
  { id: 'vessel', label: 'Vessels (AIS)', color: CB.teal, group: 'Live', source: 'AISStream', description: 'Marine vessel positions via AIS. To see vessels, run the relay: npm run relay:ais (set AISSTREAM_API_KEY in .env.local).' },
  { id: 'news', label: 'News Events', color: CB.blue, group: 'Live', source: 'Feed/GDELT' },
  { id: 'conflict', label: 'Conflicts', color: CB.red, group: 'Live', source: 'ACLED/UCDP' },
  { id: 'supercomputer', label: 'Supercomputers', color: CB.magenta, group: 'AI', source: 'Top500' },
  { id: 'ai_startup', label: 'AI Startup Hubs', color: '#db61a2', group: 'AI', source: 'Startup Genome' },
  { id: 'semiconductor_fab', label: 'Semiconductor Fabs', color: CB.amber, group: 'AI', source: 'Industry' },
  { id: 'datacenter', label: 'Major Datacenters', color: CB.red, group: 'AI', source: 'Industry' },
];

/** Overlay layer colors — shared with Map2D3D for consistent legend and rendering */
export const OVERLAY_COLORS = {
  live_events: CB.orange,
  conflict: CB.red,
  disruption: CB.blue,
  submarine_cables: CB.amber,
};

export const GROUPS = [...new Set(LAYER_CONFIG.map((l) => l.group))];
export const LAYER_MAP = Object.fromEntries(LAYER_CONFIG.map((l) => [l.id, l]));
export function defaultEnabledLayers() {
  const defaults = new Set(['facility', 'ixp', 'landing_point', 'port']);
  return Object.fromEntries(LAYER_CONFIG.map((l) => [l.id, defaults.has(l.id)]));
}
const AI_LAYERS = ['supercomputer', 'ai_startup', 'semiconductor_fab', 'datacenter'];
export function defaultEnabledAILayers() {
  return Object.fromEntries(AI_LAYERS.map((id) => [id, false]));
}
export const AI_INFRASTRUCTURE_LAYERS = AI_LAYERS;

export const EDGE_TYPE_CONFIG = [
  { id: 'facility_to_landing', label: 'DC ↔ Cable Landing', color: CB.blue, from: 'facility', to: 'landing_point' },
  { id: 'ixp_to_facility', label: 'IXP ↔ Data Center', color: CB.teal, from: 'ixp', to: 'facility' },
  { id: 'ixp_to_landing', label: 'IXP ↔ Cable Landing', color: CB.cyan, from: 'ixp', to: 'landing_point' },
  { id: 'landing_to_ixp', label: 'Cable Landing ↔ IXP', color: CB.cyan, from: 'landing_point', to: 'ixp' },
  { id: 'landing_to_facility', label: 'Cable Landing ↔ Data Center', color: CB.blue, from: 'landing_point', to: 'facility' },
  { id: 'wlcg_to_facility', label: 'WLCG ↔ Data Center', color: CB.magenta, from: 'wlcg', to: 'facility' },
  { id: 'nuclear_to_facility', label: 'Nuclear ↔ Data Center', color: CB.amber, from: 'nuclear', to: 'facility' },
  { id: 'nuclear_to_substation', label: 'Nuclear ↔ Substation', color: CB.amber, from: 'nuclear', to: 'substation' },
  { id: 'asn_to_ixp', label: 'ASN ↔ IXP', color: CB.cyan, from: 'asn', to: 'ixp' },
  { id: 'port_to_ixp', label: 'Port ↔ IXP', color: CB.gray, from: 'port', to: 'ixp' },
  { id: 'port_to_facility', label: 'Port ↔ Data Center', color: CB.gray, from: 'port', to: 'facility' },
  { id: 'port_to_refinery', label: 'Port ↔ Refinery', color: CB.gray, from: 'port', to: 'refinery' },
  { id: 'airport_to_facility', label: 'Airport ↔ Data Center', color: CB.cyan, from: 'airport', to: 'facility' },
  { id: 'airport_to_port', label: 'Airport ↔ Port', color: CB.cyan, from: 'airport', to: 'port' },
  { id: 'ftz_to_port', label: 'FTZ ↔ Port', color: CB.orange, from: 'ftz', to: 'port' },
  { id: 'ftz_to_airport', label: 'FTZ ↔ Airport', color: CB.orange, from: 'ftz', to: 'airport' },
  { id: 'substation_to_facility', label: 'Substation ↔ Data Center', color: CB.amber, from: 'substation', to: 'facility' },
  { id: 'refinery_to_port', label: 'Refinery ↔ Port', color: CB.magenta, from: 'refinery', to: 'port' },
  { id: 'refinery_to_substation', label: 'Refinery ↔ Substation', color: CB.magenta, from: 'refinery', to: 'substation' },
  { id: 'university_to_facility', label: 'University ↔ Data Center', color: CB.blue, from: 'university', to: 'facility' },
  { id: 'university_to_wlcg', label: 'University ↔ WLCG', color: CB.blue, from: 'university', to: 'wlcg' },
  { id: 'shipping_route', label: 'Shipping lanes (port ↔ port)', color: CB.gray, from: 'port', to: 'port' },
  { id: 'flight_route', label: 'Air lanes (airport ↔ airport)', color: CB.cyan, from: 'airport', to: 'airport' },
  { id: 'port_power', label: 'Port ↔ Power', color: CB.amber, from: 'port', to: 'substation' },
];

export const EDGE_TYPE_MAP = Object.fromEntries(EDGE_TYPE_CONFIG.map((edge) => [edge.id, edge]));
