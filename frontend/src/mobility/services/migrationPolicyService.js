/**
 * Migration approval friction 0..1 (higher = harder). Extend with real policy indices when wired.
 * @param {string} fromIso2
 * @param {string} toIso2
 * @param {string[]} citizenships
 */
export function migrationApprovalFriction(fromIso2, toIso2, citizenships = []) {
  const to = String(toIso2).toUpperCase();
  const from = String(fromIso2).toUpperCase();
  const cit = new Set((citizenships || []).map((x) => String(x).toUpperCase()));
  if (cit.has(to)) return 0.08;
  if (from === to) return 0;
  // Regional rough tiers (placeholder)
  const eu = new Set(['DE', 'FR', 'IT', 'ES', 'NL', 'PL', 'SE', 'NO', 'FI', 'CH', 'AT', 'PT', 'GR']);
  if (eu.has(from) && eu.has(to)) return 0.22;
  const anglo = new Set(['US', 'CA', 'GB', 'AU', 'NZ']);
  if (anglo.has(to)) return 0.45;
  return 0.55;
}
