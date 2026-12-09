import { assembleWorldState } from '../services/worldStateAssembler.js';
import { runGeopoliticalMobilityPlanning, hashScenarioWorld } from '../engine/geopoliticalMobilityPlanningEngine.js';
import { getCachedPlan, setCachedPlan } from '../engine/planCache.js';

self.onmessage = (e) => {
  const { type, scenario, simulation, conflictGeoJSON, requestId, bypassCache } = e.data || {};
  if (type !== 'plan') return;
  try {
    const worldState = assembleWorldState({ scenario, simulation, conflictGeoJSON });
    const key = hashScenarioWorld(scenario, worldState, simulation);
    if (!bypassCache) {
      const hit = getCachedPlan(key);
      if (hit) {
        self.postMessage({ type: 'result', requestId, key, cached: true, ...hit });
        return;
      }
    }
    const out = runGeopoliticalMobilityPlanning(scenario, worldState, simulation);
    const payload = { plans: out.plans, export: out.export, error: out.error };
    if (!out.error) setCachedPlan(key, payload);
    self.postMessage({ type: 'result', requestId, key, cached: false, ...payload });
  } catch (err) {
    self.postMessage({ type: 'error', requestId, message: String(err?.message || err) });
  }
};
