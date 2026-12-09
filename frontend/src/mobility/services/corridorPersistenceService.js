/**
 * Corridor closure probability between two countries 0..1.
 * @param {string} fromIso2
 * @param {string} toIso2
 * @param {number} globalEscalation -1..1
 */
export function corridorClosureProbability(fromIso2, toIso2, globalEscalation = 0) {
  const from = String(fromIso2).toUpperCase();
  const to = String(toIso2).toUpperCase();
  let h = 0;
  const key = `${from}-${to}`;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const base = 0.12 + 0.25 * ((h % 1000) / 1000);
  const esc = Math.max(-1, Math.min(1, globalEscalation));
  return Math.max(0.02, Math.min(0.95, base + 0.2 * esc));
}
