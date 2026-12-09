/**
 * Expected relocation cost index 0..1 (higher = more expensive).
 * @param {string} fromIso2
 * @param {string} toIso2
 * @param {'low'|'medium'|'high'} capitalMobilityLevel
 */
export function relocationCostIndex(fromIso2, toIso2, capitalMobilityLevel = 'medium') {
  const from = String(fromIso2).toUpperCase();
  const to = String(toIso2).toUpperCase();
  if (from === to) return 0;
  const cap = { low: 1.15, medium: 1, high: 0.82 }[capitalMobilityLevel] || 1;
  let h = 0;
  for (const ch of `${from}${to}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const base = 0.25 + 0.55 * ((h % 1000) / 1000);
  return Math.min(1, base * cap);
}
