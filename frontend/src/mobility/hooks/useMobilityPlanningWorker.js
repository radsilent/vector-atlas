import { useCallback, useEffect, useRef, useState } from 'react';
import { getCachedPlan, setCachedPlan } from '../engine/planCache.js';

/**
 * Runs geopolitical mobility planning in a Web Worker with optional main-thread fallback.
 * @param {import('../types.js').MobilityScenario} scenario
 * @param {import('../types.js').SimulationModifiers} simulation
 * @param {import('geojson').FeatureCollection | null} conflictGeoJSON
 * @param {{ bypassCache?: boolean }} [options] — bypassCache: skip worker plan cache (e.g. “Recompute now”)
 */
export function useMobilityPlanningWorker() {
  const workerRef = useRef(null);
  const requestSeqRef = useRef(0);
  const latestRequestIdRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [lastError, setLastError] = useState(null);

  useEffect(() => {
    try {
      workerRef.current = new Worker(new URL('../workers/geopoliticalMobilityPlanning.worker.js', import.meta.url), {
        type: 'module',
      });
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const runPlan = useCallback((scenario, simulation, conflictGeoJSON, options = {}) => {
    const bypassCache = Boolean(options.bypassCache);
    const requestId = ++requestSeqRef.current;
    latestRequestIdRef.current = requestId;

    setLastError(null);
    setBusy(true);
    return new Promise((resolve, reject) => {
      const w = workerRef.current;
      if (!w) {
        import('../services/worldStateAssembler.js').then(({ assembleWorldState }) =>
          import('../engine/geopoliticalMobilityPlanningEngine.js').then((eng) => {
            if (requestId !== latestRequestIdRef.current) {
              resolve({ ignored: true });
              return;
            }
            const worldState = assembleWorldState({ scenario, simulation, conflictGeoJSON });
            const key = eng.hashScenarioWorld(scenario, worldState, simulation);
            if (!bypassCache) {
              const hit = getCachedPlan(key);
              if (hit) {
                setBusy(false);
                resolve({ type: 'result', requestId, key, cached: true, ...hit });
                return;
              }
            }
            const out = eng.runGeopoliticalMobilityPlanning(scenario, worldState, simulation);
            const payload = { plans: out.plans, export: out.export, error: out.error };
            if (!out.error) setCachedPlan(key, payload);
            setBusy(false);
            resolve({
              type: 'result',
              requestId,
              key,
              cached: false,
              ...payload,
            });
          }),
        ).catch((e) => {
          if (requestId === latestRequestIdRef.current) {
            setBusy(false);
            setLastError(String(e));
          }
          reject(e);
        });
        return;
      }
      const onMsg = (ev) => {
        if (ev.data?.requestId !== requestId) return;
        if (ev.data?.type === 'result') {
          w.removeEventListener('message', onMsg);
          w.removeEventListener('error', onErr);
          if (requestId !== latestRequestIdRef.current) {
            resolve({ ignored: true });
            return;
          }
          setBusy(false);
          resolve(ev.data);
        } else if (ev.data?.type === 'error') {
          w.removeEventListener('message', onMsg);
          w.removeEventListener('error', onErr);
          if (requestId !== latestRequestIdRef.current) {
            resolve({ ignored: true });
            return;
          }
          setBusy(false);
          setLastError(ev.data.message);
          reject(new Error(ev.data.message));
        }
      };
      const onErr = () => {
        w.removeEventListener('message', onMsg);
        w.removeEventListener('error', onErr);
        if (requestId !== latestRequestIdRef.current) {
          resolve({ ignored: true });
          return;
        }
        setBusy(false);
        reject(new Error('Worker failed'));
      };
      w.addEventListener('message', onMsg);
      w.addEventListener('error', onErr);
      w.postMessage({ type: 'plan', requestId, bypassCache, scenario, simulation, conflictGeoJSON });
    });
  }, []);

  return { runPlan, busy, lastError };
}
