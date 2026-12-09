import { COUNTRY_NAMES } from './countryNames.js';
import { COUNTRY_CENTROIDS } from './countryCentroids.js';

const MOBILITY_ISO = new Set(Object.keys(COUNTRY_CENTROIDS));

/** English display name (from COUNTRY_NAMES) → ISO2 */
const NAME_TO_ISO = new Map();
for (const [iso, name] of Object.entries(COUNTRY_NAMES)) {
  NAME_TO_ISO.set(name.toLowerCase().trim(), iso);
}

/**
 * ACLED / UCDP / common API spellings not identical to {@link COUNTRY_NAMES}.
 * Keys are lowercased, no trailing punctuation.
 */
const EXTRA_ALIASES = {
  turkey: 'TR',
  'united states of america': 'US',
  usa: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  uk: 'GB',
  'great britain': 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  'northern ireland': 'GB',
  russia: 'RU',
  'russian federation': 'RU',
  'south korea': 'KR',
  'korea, republic of': 'KR',
  'syrian arab republic': 'SY',
  syria: 'SY',
  'iran, islamic republic of': 'IR',
  iran: 'IR',
  iraq: 'IQ',
  'venezuela (bolivarian republic of)': 'VE',
  'venezuela, bolivarian republic of': 'VE',
  venezuela: 'VE',
  türkiye: 'TR',
};

/**
 * Map a feature's country field to an ISO2 code in the mobility graph, or null.
 * Accepts ISO2, English names, and common ACLED/UCDP variants.
 *
 * @param {string | undefined | null} raw
 * @returns {string | null}
 */
export function resolveMobilityGraphIso2(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;

  const upper = s.toUpperCase();
  if (upper.length === 2 && MOBILITY_ISO.has(upper)) return upper;

  let name = s.split('(')[0].trim();
  name = name.split(',')[0].trim();
  const key = name.toLowerCase().replace(/\.$/, '');

  const alias = EXTRA_ALIASES[key];
  if (alias && MOBILITY_ISO.has(alias)) return alias;

  const fromDisplay = NAME_TO_ISO.get(key);
  if (fromDisplay && MOBILITY_ISO.has(fromDisplay)) return fromDisplay;

  return null;
}
