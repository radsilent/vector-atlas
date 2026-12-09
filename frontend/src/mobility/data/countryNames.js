/**
 * English short names for mobility graph ISO 3166-1 alpha-2 codes.
 * Used for UI labels (not a legal jurisdiction statement for disputed areas).
 */
export const COUNTRY_NAMES = {
  US: 'United States',
  CA: 'Canada',
  MX: 'Mexico',
  BR: 'Brazil',
  AR: 'Argentina',
  GB: 'United Kingdom',
  FR: 'France',
  DE: 'Germany',
  IT: 'Italy',
  ES: 'Spain',
  NL: 'Netherlands',
  PL: 'Poland',
  SE: 'Sweden',
  NO: 'Norway',
  DK: 'Denmark',
  FI: 'Finland',
  CH: 'Switzerland',
  AT: 'Austria',
  PT: 'Portugal',
  GR: 'Greece',
  TR: 'Türkiye',
  RU: 'Russia',
  UA: 'Ukraine',
  IR: 'Iran',
  IL: 'Israel',
  SA: 'Saudi Arabia',
  AE: 'United Arab Emirates',
  EG: 'Egypt',
  ZA: 'South Africa',
  NG: 'Nigeria',
  KE: 'Kenya',
  ET: 'Ethiopia',
  IN: 'India',
  CN: 'China',
  JP: 'Japan',
  KR: 'South Korea',
  TW: 'Taiwan',
  HK: 'Hong Kong',
  SG: 'Singapore',
  MY: 'Malaysia',
  ID: 'Indonesia',
  TH: 'Thailand',
  VN: 'Vietnam',
  PH: 'Philippines',
  AU: 'Australia',
  NZ: 'New Zealand',
  PK: 'Pakistan',
  BD: 'Bangladesh',
  IQ: 'Iraq',
  SY: 'Syria',
  YE: 'Yemen',
  SD: 'Sudan',
  LY: 'Libya',
  DZ: 'Algeria',
  MA: 'Morocco',
  TN: 'Tunisia',
  CL: 'Chile',
  CO: 'Colombia',
  PE: 'Peru',
  VE: 'Venezuela',
};

/**
 * @param {string} iso2
 * @returns {string}
 */
export function countryName(iso2) {
  const c = String(iso2 || '').toUpperCase();
  return COUNTRY_NAMES[c] || c;
}

/**
 * @param {string} iso2
 * @returns {string}
 */
export function countryLabelWithIso(iso2) {
  const c = String(iso2 || '').toUpperCase();
  const n = countryName(c);
  if (n === c) return c;
  return `${n} (${c})`;
}

/**
 * Filter ISO2 codes by country name or code (for search / typeahead).
 * @param {string[]} isoList
 * @param {string} query
 * @param {number} [limit]
 * @returns {string[]}
 */
export function filterCountriesByQuery(isoList, query, limit = 12) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return [...isoList].sort((a, b) => countryName(a).localeCompare(countryName(b))).slice(0, limit);
  }
  const hits = isoList.filter((iso) => {
    const code = String(iso).toLowerCase();
    const name = countryName(iso).toLowerCase();
    return code === q || code.startsWith(q) || name.includes(q);
  });
  return hits.slice(0, limit);
}
