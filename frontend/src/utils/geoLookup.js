/** Derive lon/lat from headline for map placement (country/city centroid).
 * Returns [longitude, latitude] in GeoJSON order. */
// GeoJSON [lon, lat]
const COUNTRY_CENTROIDS = {
  US: [-95.7129, 37.0902], CN: [104.1954, 35.8617], RU: [105.3188, 61.5240],
  GB: [-3.4360, 55.3781], FR: [2.2137, 46.2276], DE: [10.4515, 51.1657],
  JP: [138.2529, 36.2048], IN: [78.9629, 20.5937], BR: [-51.9253, 14.2350],
  AU: [133.7751, 25.2744], CA: [-106.3468, 56.1304], UA: [31.1656, 48.3794],
  IR: [53.6880, 32.4279], SA: [45.0792, 23.8859], IL: [34.8516, 31.0461],
  TR: [35.2433, 38.9637], EG: [30.8025, 26.8206], NG: [8.6753, 9.0820],
  ZA: [22.9375, 30.5595], MX: [-102.5528, 23.6345], KR: [127.7669, 35.9078],
};
// Place names in text → [lon, lat]
const PLACE_KEYWORDS = [
  ['ukraine', [31.1656, 48.3794]], ['russia', [105.3188, 61.5240]], ['china', [104.1954, 35.8617]],
  ['united states', [-95.7129, 37.0902]], ['gaza', [34.4668, 31.5017]], ['israel', [34.8516, 31.0461]],
  ['palestine', [35.2332, 31.9522]], ['iran', [53.6880, 32.4279]], ['iraq', [43.6793, 33.2232]],
  ['yemen', [48.5164, 15.5527]], ['syria', [38.9968, 34.8021]], ['lebanon', [35.8623, 33.8547]],
  ['saudi arabia', [45.0792, 23.8859]], ['egypt', [30.8025, 26.8206]], ['turkey', [35.2433, 38.9637]],
  ['europe', [10.4515, 51.1657]], ['uk ', [-3.4360, 55.3781]], ['britain', [-3.4360, 55.3781]],
  ['france', [2.2137, 46.2276]], ['germany', [10.4515, 51.1657]], ['india', [78.9629, 20.5937]],
  ['japan', [138.2529, 36.2048]], ['south korea', [127.7669, 35.9078]], ['north korea', [127.5101, 40.3399]],
  ['taiwan', [120.9605, 23.6978]], ['hong kong', [114.1095, 22.3964]], ['australia', [133.7751, 25.2744]],
  ['brazil', [-51.9253, 14.2350]], ['mexico', [-102.5528, 23.6345]], ['canada', [-106.3468, 56.1304]],
  ['nigeria', [8.6753, 9.0820]], ['south africa', [22.9375, 30.5595]], ['ethiopia', [40.4897, 9.1450]],
  ['pakistan', [69.3451, 30.3753]], ['afghanistan', [67.71, 33.9391]], ['vietnam', [108.2772, 14.0583]],
  ['indonesia', [113.9213, -0.7893]], ['philippines', [121.7740, 12.8797]], ['london', [-0.1276, 51.5074]],
  ['paris', [2.3522, 48.8566]], ['berlin', [13.405, 52.52]], ['washington', [-77.0369, 38.9072]],
  ['beijing', [116.4074, 39.9042]], ['moscow', [37.6173, 55.7558]], ['kyiv', [30.5234, 50.4501]],
  ['tehran', [51.389, 35.6892]], ['tel aviv', [34.7818, 32.0853]],
];

function extractCoordsFromText(text) {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();
  for (const [keyword, coords] of PLACE_KEYWORDS) {
    if (lower.includes(keyword)) return coords;
  }
  return null;
}

export function getCoordinatesFromHeadline(h) {
  if (h?.geometry?.coordinates?.length >= 2) return h.geometry.coordinates;
  const country = (h?.country || '').toString().toUpperCase().slice(0, 2);
  if (country && COUNTRY_CENTROIDS[country]) return COUNTRY_CENTROIDS[country];
  const text = [h?.title, h?.description].filter(Boolean).join(' ');
  return extractCoordsFromText(text);
}
