const MAX = 48;

/** @type {Map<string, unknown>} */
const store = new Map();

export function getCachedPlan(key) {
  return store.get(key) ?? null;
}

export function setCachedPlan(key, value) {
  store.set(key, value);
  while (store.size > MAX) {
    const first = store.keys().next().value;
    store.delete(first);
  }
}

export function clearPlanCache() {
  store.clear();
}
