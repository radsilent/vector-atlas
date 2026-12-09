/**
 * Infrastructure continuity prior by country 0..1. Hook: replace with PeeringDB / grid stress indices.
 * @param {string} iso2
 */
export function infrastructureContinuityPrior(iso2) {
  const c = String(iso2).toUpperCase();
  const high = new Set(['US', 'DE', 'JP', 'SG', 'CH', 'NL', 'SE', 'KR', 'GB', 'FR']);
  const low = new Set(['YE', 'SD', 'SY', 'LY', 'VE']);
  if (high.has(c)) return 0.88;
  if (low.has(c)) return 0.35;
  let h = 0;
  for (let i = 0; i < c.length; i++) h = (h * 31 + c.charCodeAt(i)) >>> 0;
  return 0.5 + 0.35 * ((h % 1000) / 1000);
}
