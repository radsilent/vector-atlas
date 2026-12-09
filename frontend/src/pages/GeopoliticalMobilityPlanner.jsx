import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { colors, fonts, panel } from '../theme.js';
import { MOBILITY_GRAPH_COUNTRIES, COUNTRY_CENTROIDS } from '../mobility/data/countryCentroids.js';
import { citiesInCountry, defaultCityForCountry } from '../mobility/data/cityHubs.js';
import { countryLabelWithIso, countryName } from '../mobility/data/countryNames.js';
import { mobilityScore, mobilityNodeColorCss } from '../mobility/engine/geopoliticalMobilityPlanningEngine.js';
import MobilityNodeColorLegend from '../components/MobilityNodeColorLegend.jsx';
import MobilityWorldRankingsPanel, { RANKINGS_PANEL_W } from '../components/MobilityWorldRankingsPanel.jsx';
import CitizenshipCountryPicker from '../components/CitizenshipCountryPicker.jsx';
import { useMobilityPlanningWorker } from '../mobility/hooks/useMobilityPlanningWorker.js';
import { WORK_SECTORS } from '../mobility/services/livelihoodEconomics.js';
import { enumerateFeasibleUndirectedEdges } from '../mobility/services/mobilityFeasibleGraph.js';
import {
  deriveSystematicStressSimulation,
  mergeSystematicAndAdjustments,
} from '../mobility/services/systematicStressSimulation.js';
import { fetchACLED } from '../api/liveData.js';
import { fetchDisruptions } from '../api/disruptions.js';
import { interleaveConflictsBySource } from '../utils/conflicts.js';

const MobilityGlobe2D = React.lazy(() => import('../components/MobilityGlobe2D.jsx'));

function project(lon, lat) {
  const x = ((lon + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 500;
  return [x, y];
}

const defaultScenario = {
  originCountry: 'US',
  originCityId: 'US:Los_Angeles',
  citizenships: ['US'],
  /** ISO2 list for UI only — descent, naturalization, etc.; not used in corridor friction */
  potentialCitizenships: [],
  capitalMobilityLevel: 'medium',
  remoteWorkCapability: 'partial',
  riskToleranceScore: 0.55,
  climatePreferenceProfile: { cold: 0.2, temperate: 0.5, warm: 0.3 },
  languageAdaptabilityScore: 0.5,
  maximumRelocationSteps: 5,
  planningHorizonYears: 7,
  workSector: 'tech',
  requiresLocalEmployment: true,
  financialInputMode: 'liquid_assets',
  /** Synced when switching to runway mode; months × baseline spend ⇒ modeled liquid assets */
  runwayMonthsBaseline: Math.round((20000 / 3800) * 10) / 10,
  liquidAssetsUsd: 20000,
  monthlyEssentialSpendUsd: 3800,
  preferredDestinationIso2: 'NZ',
  preferredDestinationCityId: 'NZ:Auckland',
  exitCorridorPreference: 'any',
};

/** User adjustments on top of data-derived systematic stress (default zero). */
const defaultSimAdjust = {
  militaryEscalationDelta: 0,
  migrationRegimeTighteningDelta: 0,
  financialFragmentationDelta: 0,
  supplyChainDisruptionDelta: 0,
};

/** Only these strategies are exposed in the UI / export. */
const UI_PLAN_KEYS = ['PlanAlpha', 'PlanBeta'];

function publicRouteLabel(planKey) {
  if (planKey === 'PlanAlpha') return 'Alpha';
  return 'Beta';
}

/** Remove legacy third-plan entries from old cached worker payloads. */
function stripLegacyThirdPlan(plans, exp) {
  if (!plans && exp == null) return { plans, export: exp };
  const p = plans ? { ...plans } : null;
  if (p && Object.prototype.hasOwnProperty.call(p, 'PlanGamma')) delete p.PlanGamma;
  if (!exp || typeof exp !== 'object') return { plans: p, export: exp };
  const e = { ...exp };
  if (e.relocationTimelinesByPlan && typeof e.relocationTimelinesByPlan === 'object') {
    e.relocationTimelinesByPlan = { ...e.relocationTimelinesByPlan };
    delete e.relocationTimelinesByPlan.PlanGamma;
  }
  if (e.livelihoodEconomics?.byPlan && typeof e.livelihoodEconomics.byPlan === 'object') {
    e.livelihoodEconomics = {
      ...e.livelihoodEconomics,
      byPlan: { ...e.livelihoodEconomics.byPlan },
    };
    delete e.livelihoodEconomics.byPlan.PlanGamma;
  }
  return { plans: p, export: e };
}

function hasPointGeometry(f) {
  const g = f?.geometry;
  if (g?.type !== 'Point' || !Array.isArray(g.coordinates)) return false;
  const lon = Number(g.coordinates[0]);
  const lat = Number(g.coordinates[1]);
  return Number.isFinite(lon) && Number.isFinite(lat);
}

/** ACLED + all Supabase disruption rows with coordinates (same feeds as main Map page). */
function mergeMobilityEventLayers(acledFc, disruptionsFc) {
  const acledFeatures = (acledFc?.features ?? []).map((f) => ({
    ...f,
    properties: { ...f.properties, source: f.properties?.source || 'ACLED' },
  }));
  const disruptionPoints = (disruptionsFc?.features ?? [])
    .filter(hasPointGeometry)
    .map((f) => {
      const p = f.properties || {};
      const loc = p.location;
      const countryGuess = typeof loc === 'string' && /^[A-Za-z]{2}$/.test(loc.trim()) ? loc.trim().toUpperCase() : '';
      return {
        ...f,
        properties: {
          ...p,
          source: p.source || 'Disruptions',
          country: (p.country && String(p.country).trim().toUpperCase().slice(0, 2)) || countryGuess || p.country || '',
        },
      };
    });
  return {
    type: 'FeatureCollection',
    features: interleaveConflictsBySource([...acledFeatures, ...disruptionPoints]),
  };
}

export default function GeopoliticalMobilityPlanner() {
  const [scenario, setScenario] = useState(defaultScenario);
  const [simulationAdjust, setSimulationAdjust] = useState(defaultSimAdjust);
  const [conflictFc, setConflictFc] = useState(null);
  const [plans, setPlans] = useState(null);
  const [exportBundle, setExportBundle] = useState(null);
  const [activePlan, setActivePlan] = useState('PlanAlpha');
  const [engineError, setEngineError] = useState(null);

  useEffect(() => {
    if (activePlan === 'PlanGamma') setActivePlan('PlanBeta');
  }, [activePlan]);

  const hasIonToken = Boolean(import.meta.env.VITE_CESIUM_ION_TOKEN && import.meta.env.VITE_CESIUM_ION_TOKEN.length > 10);
  const [graphVizMode, setGraphVizMode] = useState('globe');
  const [rankingsPanelOpen, setRankingsPanelOpen] = useState(true);
  const [globeShowCities, setGlobeShowCities] = useState(true);
  const [globeShowAirports, setGlobeShowAirports] = useState(true);
  const [globeShowSeaports, setGlobeShowSeaports] = useState(false);
  const [globeShowConflicts, setGlobeShowConflicts] = useState(true);
  const [globeImagery, setGlobeImagery] = useState(() => (hasIonToken ? 'satellite' : 'carto-dark'));
  /** Cesium scene: 2D orthographic default; 3D globe optional */
  const [globeSceneMode, setGlobeSceneMode] = useState('2d');
  const [worldState, setWorldState] = useState(null);
  const [graphAssembleError, setGraphAssembleError] = useState(null);

  const { runPlan, busy, lastError } = useMobilityPlanningWorker();

  useEffect(() => {
    Promise.allSettled([
      fetchACLED({ days: 30 }),
      fetchDisruptions().catch(() => ({ type: 'FeatureCollection', features: [] })),
    ]).then(([acledRes, disruptionsRes]) => {
      const acled = acledRes.status === 'fulfilled' ? acledRes.value : null;
      const disruptions = disruptionsRes.status === 'fulfilled' ? disruptionsRes.value : null;
      const merged = mergeMobilityEventLayers(
        acled?.features ? acled : { type: 'FeatureCollection', features: [] },
        disruptions || { type: 'FeatureCollection', features: [] },
      );
      setConflictFc(merged);
    });
  }, []);

  const systematicStress = useMemo(() => deriveSystematicStressSimulation(conflictFc), [conflictFc]);
  const effectiveSimulation = useMemo(
    () => mergeSystematicAndAdjustments(systematicStress, simulationAdjust),
    [systematicStress, simulationAdjust],
  );

  const recompute = useCallback(
    async (opts = {}) => {
      setEngineError(null);
      try {
        const res = await runPlan(scenario, effectiveSimulation, conflictFc, opts);
        if (res?.ignored) return;
        if (res.error) {
          setEngineError(res.error);
          setPlans(null);
          setExportBundle(null);
          return;
        }
        const { plans: nextPlans, export: nextExport } = stripLegacyThirdPlan(res.plans, res.export);
        setPlans(nextPlans);
        setExportBundle(nextExport);
      } catch (e) {
        setEngineError(String(e?.message || e));
      }
    },
    [runPlan, scenario, effectiveSimulation, conflictFc],
  );

  useEffect(() => {
    const t = setTimeout(() => {
      recompute();
    }, 180);
    return () => clearTimeout(t);
  }, [recompute]);

  const path = plans?.[activePlan]?.path || [];
  const cityStops = plans?.[activePlan]?.cityStops || [];
  const pathSet = useMemo(() => new Set(path), [path]);
  const originIso = useMemo(() => scenario.originCountry.toUpperCase().slice(0, 2), [scenario.originCountry]);

  useEffect(() => {
    setGraphAssembleError(null);
    import('../mobility/services/worldStateAssembler.js')
      .then(({ assembleWorldState }) => {
        try {
          setWorldState(assembleWorldState({ scenario, simulation: effectiveSimulation, conflictGeoJSON: conflictFc }));
        } catch (err) {
          setGraphAssembleError(String(err?.message || err));
          setWorldState(null);
        }
      })
      .catch((err) => {
        setGraphAssembleError(String(err?.message || err));
        setWorldState(null);
      });
  }, [scenario, effectiveSimulation, conflictFc]);

  const feasibleEdges = useMemo(() => {
    if (!worldState) return [];
    return enumerateFeasibleUndirectedEdges(worldState);
  }, [worldState]);

  const downloadExport = () => {
    if (!exportBundle) return;
    const blob = new Blob([JSON.stringify(exportBundle, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'geopolitical-mobility-plan.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const current = plans?.[activePlan];

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: colors.bg, color: colors.textPrimary, fontFamily: fonts.sans, overflow: 'hidden' }}>
      <header style={{ flexShrink: 0, padding: '10px 16px', borderBottom: `1px solid ${colors.border}`, background: colors.surface }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>Global mobility</div>
        {(engineError || lastError) && (
          <div style={{ marginTop: 8, fontSize: 11, color: colors.fail }}>{engineError || lastError}</div>
        )}
      </header>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'row', alignItems: 'stretch', gap: 0 }}>
        {/* LEFT — scenario + stress */}
        <aside
          style={{
            ...panel,
            width: 280,
            flexShrink: 0,
            borderRadius: 0,
            borderRight: `1px solid ${colors.border}`,
            borderBottom: 'none',
            borderTop: 'none',
            borderLeft: 'none',
            overflow: 'auto',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, marginBottom: 10 }}>MOBILITY SCENARIO</div>
          <label style={labelStyle}>Origin country</label>
          <select
            value={scenario.originCountry.toUpperCase().slice(0, 2)}
            onChange={(e) => {
              const iso = e.target.value;
              const def = defaultCityForCountry(iso);
              setScenario({ ...scenario, originCountry: iso, originCityId: def.id });
            }}
            style={inputStyle}
          >
            {[...MOBILITY_GRAPH_COUNTRIES].sort((a, b) => countryName(a).localeCompare(countryName(b))).map((iso) => (
              <option key={iso} value={iso}>
                {countryLabelWithIso(iso)}
              </option>
            ))}
          </select>
          <label style={labelStyle}>Origin city</label>
          <select
            value={
              citiesInCountry(scenario.originCountry.toUpperCase().slice(0, 2)).some((c) => c.id === scenario.originCityId)
                ? scenario.originCityId
                : defaultCityForCountry(scenario.originCountry.toUpperCase().slice(0, 2)).id
            }
            onChange={(e) => setScenario({ ...scenario, originCityId: e.target.value })}
            style={inputStyle}
          >
            {citiesInCountry(scenario.originCountry.toUpperCase().slice(0, 2)).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {countryName(c.countryIso2)}
              </option>
            ))}
          </select>
          <label style={labelStyle}>Citizenship &amp; nationality</label>
          <CitizenshipCountryPicker
            heldIso2={scenario.citizenships}
            potentialIso2={scenario.potentialCitizenships ?? []}
            countryPool={MOBILITY_GRAPH_COUNTRIES}
            onChange={({ heldIso2, potentialIso2 }) =>
              setScenario({
                ...scenario,
                citizenships: heldIso2,
                potentialCitizenships: potentialIso2,
              })
            }
          />
          <label style={labelStyle}>Capital mobility</label>
          <select
            value={scenario.capitalMobilityLevel}
            onChange={(e) => setScenario({ ...scenario, capitalMobilityLevel: e.target.value })}
            style={inputStyle}
          >
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
          </select>
          <label style={labelStyle}>Remote work</label>
          <select
            value={scenario.remoteWorkCapability}
            onChange={(e) => setScenario({ ...scenario, remoteWorkCapability: e.target.value })}
            style={inputStyle}
          >
            <option value="none">none</option>
            <option value="partial">partial</option>
            <option value="full">full</option>
          </select>
          <label style={labelStyle}>Risk tolerance {scenario.riskToleranceScore.toFixed(2)}</label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={scenario.riskToleranceScore}
            onChange={(e) => setScenario({ ...scenario, riskToleranceScore: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
          <label style={labelStyle}>Language adaptability {scenario.languageAdaptabilityScore.toFixed(2)}</label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={scenario.languageAdaptabilityScore}
            onChange={(e) => setScenario({ ...scenario, languageAdaptabilityScore: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
          <label style={labelStyle}>Max relocation steps {scenario.maximumRelocationSteps}</label>
          <input
            type="range"
            min={1}
            max={8}
            step={1}
            value={scenario.maximumRelocationSteps}
            onChange={(e) => setScenario({ ...scenario, maximumRelocationSteps: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
          <label style={labelStyle}>Planning horizon (years) {scenario.planningHorizonYears}</label>
          <input
            type="range"
            min={1}
            max={20}
            step={1}
            value={scenario.planningHorizonYears}
            onChange={(e) => setScenario({ ...scenario, planningHorizonYears: Number(e.target.value) })}
            style={{ width: '100%' }}
          />

          <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, margin: '16px 0 8px' }}>LIVELIHOOD & COST ASSUMPTIONS</div>
          <div style={{ fontSize: 10, color: colors.textMuted, marginBottom: 8, lineHeight: 1.45 }}>
            Most moves are not “private jet wealth”: use <strong>runway (months)</strong> or modest <strong>liquid assets</strong> to stress-test ordinary budgets.
            We tie destinations to your sector, local-work needs, and financial runway. Enter either liquid savings (USD) or runway in months at your baseline
            monthly spend; the model derives the other and COL-adjusts runway by destination.
          </div>
          <label style={labelStyle}>How you picture leaving (corridor)</label>
          <select
            value={scenario.exitCorridorPreference || 'any'}
            onChange={(e) => {
              const v = e.target.value;
              setScenario({ ...scenario, exitCorridorPreference: v });
              if (v === 'commercial_sea' || v === 'private_yacht_port') setGlobeShowSeaports(true);
            }}
            style={inputStyle}
          >
            <option value="any">Air, land, or mixed — don&apos;t bias timelines to sea</option>
            <option value="commercial_sea">Commercial sea — ferry, cruise, cargo-passenger where it exists</option>
            <option value="private_yacht_port">Private / chartered yacht via major commercial port</option>
          </select>
          <div style={{ fontSize: 10, color: colors.textMuted, margin: '-4px 0 10px', lineHeight: 1.4 }}>
            Sea choices stretch modeled travel and paperwork time; they don&apos;t change country graph edges. On the globe, enable <strong>Major seaports</strong>{' '}
            alongside hub airports.
          </div>
          <label style={labelStyle}>Your work / industry</label>
          <select
            value={scenario.workSector || 'general'}
            onChange={(e) => setScenario({ ...scenario, workSector: e.target.value })}
            style={inputStyle}
          >
            {Object.entries(WORK_SECTORS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <label style={labelStyle}>Need paid work in destination?</label>
          <select
            value={scenario.requiresLocalEmployment ? 'yes' : 'no'}
            onChange={(e) => setScenario({ ...scenario, requiresLocalEmployment: e.target.value === 'yes' })}
            style={inputStyle}
          >
            <option value="yes">Yes — must find local income</option>
            <option value="no">No — passive income / savings / remote-only</option>
          </select>
          <label style={labelStyle}>How to specify savings / runway</label>
          <select
            value={scenario.financialInputMode || 'liquid_assets'}
            onChange={(e) => {
              const mode = e.target.value;
              const burn = Math.max(1, Number(scenario.monthlyEssentialSpendUsd) || 3500);
              if (mode === 'runway_months') {
                const assets = Math.max(0, Number(scenario.liquidAssetsUsd) || 0);
                const months = assets > 0 ? Math.round((assets / burn) * 10) / 10 : 12;
                setScenario({ ...scenario, financialInputMode: 'runway_months', runwayMonthsBaseline: months });
              } else {
                const months = Math.max(0, Number(scenario.runwayMonthsBaseline) || 0);
                setScenario({
                  ...scenario,
                  financialInputMode: 'liquid_assets',
                  liquidAssetsUsd: Math.round(months * burn),
                });
              }
            }}
            style={inputStyle}
          >
            <option value="liquid_assets">Liquid assets (USD)</option>
            <option value="runway_months">Runway (months at baseline spend)</option>
          </select>
          {(scenario.financialInputMode || 'liquid_assets') === 'liquid_assets' ? (
            <>
              <label style={labelStyle}>Liquid assets you can move (USD)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={scenario.liquidAssetsUsd ?? ''}
                onChange={(e) => setScenario({ ...scenario, liquidAssetsUsd: e.target.value === '' ? 0 : Number(e.target.value) })}
                style={inputStyle}
                placeholder="e.g. 20000"
              />
            </>
          ) : (
            <>
              <label style={labelStyle}>Runway at baseline monthly spend (months)</label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={scenario.runwayMonthsBaseline ?? ''}
                onChange={(e) =>
                  setScenario({
                    ...scenario,
                    runwayMonthsBaseline: e.target.value === '' ? 0 : Number(e.target.value),
                  })
                }
                style={inputStyle}
                placeholder="e.g. 18"
              />
              <div style={{ fontSize: 10, color: colors.textMuted, margin: '-4px 0 8px', lineHeight: 1.4 }}>
                Implied liquid: ~$
                {Math.round(
                  Math.max(0, Number(scenario.runwayMonthsBaseline) || 0) *
                    Math.max(1, Number(scenario.monthlyEssentialSpendUsd) || 3500),
                ).toLocaleString()}{' '}
                USD (months × baseline spend below).
              </div>
            </>
          )}
          <label style={labelStyle}>Baseline monthly spend to model (USD)</label>
          <input
            type="number"
            min={0}
            step={100}
            value={scenario.monthlyEssentialSpendUsd ?? ''}
            onChange={(e) => setScenario({ ...scenario, monthlyEssentialSpendUsd: e.target.value === '' ? 0 : Number(e.target.value) })}
            style={inputStyle}
            placeholder="Housing + core costs before move"
          />
          <label style={labelStyle}>Where do you want to end up? (country)</label>
          <select
            value={scenario.preferredDestinationIso2 || ''}
            onChange={(e) => {
              const iso = e.target.value;
              if (!iso) {
                setScenario({ ...scenario, preferredDestinationIso2: '', preferredDestinationCityId: '' });
                return;
              }
              const def = defaultCityForCountry(iso);
              setScenario({
                ...scenario,
                preferredDestinationIso2: iso,
                preferredDestinationCityId: def.id,
              });
            }}
            style={inputStyle}
          >
            <option value="">Auto — safest durable destination (model)</option>
            {[...MOBILITY_GRAPH_COUNTRIES].sort((a, b) => countryName(a).localeCompare(countryName(b))).map((iso) => (
              <option key={iso} value={iso}>
                {countryLabelWithIso(iso)}
              </option>
            ))}
          </select>
          {scenario.preferredDestinationIso2 ? (
            <>
              <label style={labelStyle}>Preferred destination city</label>
              <select
                value={
                  citiesInCountry(scenario.preferredDestinationIso2).some((c) => c.id === scenario.preferredDestinationCityId)
                    ? scenario.preferredDestinationCityId
                    : defaultCityForCountry(scenario.preferredDestinationIso2).id
                }
                onChange={(e) => setScenario({ ...scenario, preferredDestinationCityId: e.target.value })}
                style={inputStyle}
              >
                {citiesInCountry(scenario.preferredDestinationIso2).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </>
          ) : null}

          <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, margin: '16px 0 8px' }}>SYSTEMATIC STRESS SIMULATION</div>
          <div style={{ fontSize: 10, color: colors.textMuted, marginBottom: 10, lineHeight: 1.45 }}>
            <strong>Data baseline</strong> from ACLED + disruptions (this tab) and country intelligence priors. Sliders add{' '}
            <em>your</em> adjustment; the model uses baseline + adjustment (clamped).
            {conflictFc?.features?.length ? (
              <span style={{ display: 'block', marginTop: 6, fontSize: 9, opacity: 0.9 }}>
                Events in window: {systematicStress.meta.acledCount} ACLED · {systematicStress.meta.disruptionCount} disruptions · mean
                graph intensity {systematicStress.meta.meanConflictIntensity.toFixed(2)}
              </span>
            ) : (
              <span style={{ display: 'block', marginTop: 6, fontSize: 9 }}>Loading events… baseline stress stays low until feeds arrive.</span>
            )}
          </div>
          <StressSlider
            label="Military escalation"
            base={systematicStress.militaryEscalationDelta}
            adj={simulationAdjust.militaryEscalationDelta}
            eff={effectiveSimulation.militaryEscalationDelta}
            set={(x) => setSimulationAdjust({ ...simulationAdjust, militaryEscalationDelta: x })}
          />
          <StressSlider
            label="Migration tightening"
            base={systematicStress.migrationRegimeTighteningDelta}
            adj={simulationAdjust.migrationRegimeTighteningDelta}
            eff={effectiveSimulation.migrationRegimeTighteningDelta}
            set={(x) => setSimulationAdjust({ ...simulationAdjust, migrationRegimeTighteningDelta: x })}
          />
          <StressSlider
            label="Financial fragmentation"
            base={systematicStress.financialFragmentationDelta}
            adj={simulationAdjust.financialFragmentationDelta}
            eff={effectiveSimulation.financialFragmentationDelta}
            set={(x) => setSimulationAdjust({ ...simulationAdjust, financialFragmentationDelta: x })}
          />
          <StressSlider
            label="Supply chain disruption"
            base={systematicStress.supplyChainDisruptionDelta}
            adj={simulationAdjust.supplyChainDisruptionDelta}
            eff={effectiveSimulation.supplyChainDisruptionDelta}
            set={(x) => setSimulationAdjust({ ...simulationAdjust, supplyChainDisruptionDelta: x })}
          />
          <button
            type="button"
            onClick={() => setSimulationAdjust({ ...defaultSimAdjust })}
            style={{
              marginTop: 6,
              width: '100%',
              padding: '6px 8px',
              borderRadius: 6,
              border: `1px solid ${colors.border}`,
              background: colors.surfaceAlt,
              color: colors.textSecondary,
              fontSize: 10,
              cursor: 'pointer',
            }}
          >
            Reset stress adjustments to 0
          </button>

          <button
            type="button"
            onClick={() => recompute({ bypassCache: true })}
            disabled={busy}
            style={{
              marginTop: 12,
              width: '100%',
              padding: 8,
              borderRadius: 8,
              border: 'none',
              background: busy ? colors.border : colors.accent,
              color: '#fff',
              fontWeight: 600,
              cursor: busy ? 'wait' : 'pointer',
              opacity: busy ? 0.75 : 1,
            }}
          >
            {busy ? 'Recomputing…' : 'Recompute now'}
          </button>
        </aside>

        {/* CENTER — 2D SVG graph (lightweight; not Cesium) */}
        <main
          style={{
            position: 'relative',
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            background: colors.surfaceAlt,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              flexShrink: 0,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              padding: '8px 10px',
              borderBottom: `1px solid ${colors.border}`,
              background: colors.surface,
              fontSize: 11,
            }}
          >
            <span style={{ color: colors.textMuted, marginRight: 4 }}>View</span>
            <button
              type="button"
              onClick={() => setGraphVizMode('diagram')}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: `1px solid ${colors.border}`,
                background: graphVizMode === 'diagram' ? 'rgba(59,130,246,0.2)' : colors.bg,
                color: colors.textPrimary,
                cursor: 'pointer',
              }}
            >
              Diagram (SVG)
            </button>
            <button
              type="button"
              onClick={() => setGraphVizMode('globe')}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: `1px solid ${colors.border}`,
                background: graphVizMode === 'globe' ? 'rgba(59,130,246,0.2)' : colors.bg,
                color: colors.textPrimary,
                cursor: 'pointer',
              }}
            >
              Globe (Cesium)
            </button>
            {graphVizMode === 'globe' ? (
              <>
                <span style={{ color: colors.border, margin: '0 4px' }}>|</span>
                <span style={{ color: colors.textMuted, marginRight: 2 }}>Scene</span>
                <button
                  type="button"
                  onClick={() => setGlobeSceneMode('2d')}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: `1px solid ${colors.border}`,
                    background: globeSceneMode === '2d' ? 'rgba(59,130,246,0.2)' : colors.bg,
                    color: colors.textPrimary,
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  2D
                </button>
                <button
                  type="button"
                  onClick={() => setGlobeSceneMode('3d')}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: `1px solid ${colors.border}`,
                    background: globeSceneMode === '3d' ? 'rgba(59,130,246,0.2)' : colors.bg,
                    color: colors.textPrimary,
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  3D
                </button>
                <span style={{ color: colors.border, margin: '0 4px' }}>|</span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={globeShowCities} onChange={(e) => setGlobeShowCities(e.target.checked)} />
                  Cities
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={globeShowAirports} onChange={(e) => setGlobeShowAirports(e.target.checked)} />
                  Hub airports
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={globeShowSeaports} onChange={(e) => setGlobeShowSeaports(e.target.checked)} />
                  Major seaports
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={globeShowConflicts} onChange={(e) => setGlobeShowConflicts(e.target.checked)} />
                  Events
                </label>
                <select
                  value={globeImagery}
                  onChange={(e) => setGlobeImagery(e.target.value)}
                  style={{
                    marginLeft: 4,
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: `1px solid ${colors.border}`,
                    background: colors.bg,
                    color: colors.textPrimary,
                    fontSize: 11,
                  }}
                >
                  <option value="satellite">Basemap: Satellite (Cesium Ion)</option>
                  <option value="carto-dark">Basemap: CARTO dark</option>
                  <option value="carto-light">Basemap: CARTO light</option>
                  <option value="osm">Basemap: OSM streets</option>
                </select>
              </>
            ) : (
              <span style={{ color: colors.textMuted, marginLeft: 4 }}>Wheel = zoom · Alt+drag (or middle mouse) = pan · use +/− on the diagram</span>
            )}
          </div>
          {/* flex:1 + minHeight:0 so Cesium (lazy) always gets a real viewport below the toolbar */}
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
            {graphVizMode === 'diagram' ? (
              <MobilityGraphVisualization
                worldState={worldState}
                edges={feasibleEdges}
                assembleError={graphAssembleError}
                countryPath={path}
                activePlan={activePlan}
                scenario={scenario}
                conflictFc={conflictFc}
                showDisruptionEvents={globeShowConflicts}
              />
            ) : (
              <Suspense
                fallback={
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.textMuted, fontSize: 12 }}>
                    Loading Cesium…
                  </div>
                }
              >
                <MobilityGlobe2D
                  worldState={worldState}
                  edges={feasibleEdges}
                  countryPath={path}
                  scenario={scenario}
                  conflictFc={conflictFc}
                  activePlan={activePlan}
                  showCities={globeShowCities}
                  showAirports={globeShowAirports}
                  showSeaports={globeShowSeaports}
                  showConflicts={globeShowConflicts}
                  imageryProviderId={globeImagery}
                  viewMode={globeSceneMode}
                />
              </Suspense>
            )}
          </div>
          <div
            style={{
              position: 'absolute',
              bottom: 10,
              left: 10,
              right: 10,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              zIndex: 4,
              pointerEvents: 'none',
            }}
          >
            {UI_PLAN_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                title="Switch path strategy"
                onClick={() => setActivePlan(k)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: `1px solid ${colors.border}`,
                  background: activePlan === k ? 'rgba(59,130,246,0.35)' : colors.surface,
                  color: colors.textPrimary,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  pointerEvents: 'auto',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
                }}
              >
                {k.replace('Plan', '')}
              </button>
            ))}
          </div>
        </main>

        {/* RIGHT — strategy inspector + slide-out world rankings */}
        <div style={{ display: 'flex', flexDirection: 'row', flexShrink: 0, alignItems: 'stretch', minHeight: 0, maxHeight: '100%' }}>
          <aside style={{ ...panel, width: 320, flexShrink: 0, borderRadius: 0, borderLeft: `1px solid ${colors.border}`, overflow: 'auto' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, marginBottom: 10 }}>STRATEGY INSPECTOR</div>
          {!current && <div style={{ fontSize: 12, color: colors.textMuted }}>Run planner to see paths.</div>}
          {current && (
            <>
              <div style={{ fontSize: 12, marginBottom: 8, lineHeight: 1.45 }}>
                <strong>Path (cities)</strong>
                <div style={{ fontSize: 11, marginTop: 4 }}>
                  {current.cityStops?.length
                    ? current.cityStops.map((hub, idx) => (
                        <span key={`${hub.id}-${idx}`}>
                          {idx > 0 ? ' → ' : ''}
                          <span title={`${hub.name} · ${countryLabelWithIso(hub.countryIso2)}`}>
                            {hub.name}, {countryName(hub.countryIso2)}
                          </span>
                        </span>
                      ))
                    : current.path.map((iso, idx) => (
                        <span key={`${iso}-${idx}`}>
                          {idx > 0 ? ' → ' : ''}
                          <span title={countryLabelWithIso(iso)}>{countryName(iso)}</span>
                        </span>
                      ))}
                </div>
              </div>
              <div style={{ fontSize: 10, color: colors.textMuted, marginBottom: 8, lineHeight: 1.45 }}>
                Country sequence:{' '}
                {current.path.map((iso, idx) => (
                  <span key={`c-${iso}-${idx}`}>
                    {idx > 0 ? ' → ' : ''}
                    <span title={countryLabelWithIso(iso)}>{countryLabelWithIso(iso)}</span>
                  </span>
                ))}
              </div>
              {current.relocationTimeline?.legs?.length > 0 && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, margin: '12px 0 6px' }}>Time to destination (modeled)</div>
                  <RelocationTimelineVisual timeline={current.relocationTimeline} />
                </>
              )}
              {current.targetDestination && (
                <div style={{ fontSize: 11, color: colors.textMuted, marginBottom: 10 }}>
                  <strong style={{ color: colors.textSecondary }}>End state</strong>: {countryName(current.targetDestination)} ({current.targetDestination})
                  {activePlan === 'PlanAlpha' && !scenario.preferredDestinationIso2
                    ? ' (model target for shortest path)'
                    : activePlan === 'PlanAlpha' && scenario.preferredDestinationIso2
                      ? ' (your fixed destination)'
                      : ' (final node this plan reached)'}
                </div>
              )}
              {current.livelihood && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, margin: '12px 0 6px' }}>Economics & job market (final stop)</div>
                  <div style={{ fontSize: 11, lineHeight: 1.5, marginBottom: 8, padding: 8, borderRadius: 8, background: colors.bg, border: `1px solid ${colors.border}` }}>
                    {current.livelihood.narrative}
                  </div>
                  <div style={{ fontSize: 10, color: colors.textMuted, marginBottom: 4 }}>Primary industry clusters (stylized)</div>
                  <ul style={{ margin: '0 0 10px', paddingLeft: 16, fontSize: 10 }}>
                    {current.livelihood.topIndustryClusters?.slice(0, 5).map((row) => (
                      <li key={row.sector}>
                        {row.label} · {(row.weight * 100).toFixed(0)}%
                      </li>
                    ))}
                  </ul>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 10 }}>
                    <MetricChip label="Sector fit" value={`${(current.livelihood.sectorAlignmentScore * 100).toFixed(0)}%`} />
                    <MetricChip label="Local job prospects" value={`${(current.livelihood.localJobProspectIndex * 100).toFixed(0)}%`} sub={!scenario.requiresLocalEmployment ? 'if you had to work' : undefined} />
                    <MetricChip label="COL pressure idx" value={current.livelihood.costOfLivingPressureIndex.toFixed(2)} sub="higher = need more USD/mo" />
                    <MetricChip label="Runway (modeled mo)" value={String(current.livelihood.runwayMonthsModeled)} sub="USD burn × COL adj" />
                  </div>
                </>
              )}
              <div style={{ fontSize: 11, color: colors.textSecondary, marginBottom: 6 }}>Corridor survival (product)</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: colors.pass }}>{(current.corridorPersistence * 100).toFixed(1)}%</div>
              <div style={{ fontSize: 11, color: colors.textSecondary, margin: '12px 0 6px' }}>Destination durability</div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{(current.durability * 100).toFixed(1)}%</div>
              <div style={{ fontSize: 11, color: colors.textSecondary, margin: '12px 0 6px' }}>Instability exposure (cumulative)</div>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11 }}>
                {current.instabilitySeries?.map((row) => (
                  <li key={row.step}>
                    {countryName(row.country)}: step {row.stepExposure.toFixed(2)} · cum {row.cumulativeInstability.toFixed(2)}
                  </li>
                ))}
              </ul>
              <div style={{ fontSize: 11, color: colors.textSecondary, margin: '12px 0 6px' }}>Score gain per move</div>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11 }}>
                {current.path.slice(1).map((c, i) => {
                  const prev = current.path[i];
                  const delta = (current.mobilityScores[i + 1] || 0) - (current.mobilityScores[i] || 0);
                  return (
                    <li key={c + i}>
                      {countryName(prev)} → {countryName(c)}: Δ {(delta * 100).toFixed(1)} pts
                    </li>
                  );
                })}
              </ul>
              {exportBundle?.timingWindows && (
                <>
                  <div style={{ fontSize: 11, color: colors.textSecondary, margin: '12px 0 6px' }}>Execution windows (years)</div>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11 }}>
                    {exportBundle.timingWindows.map((w) => (
                      <li key={w.country}>
                        {countryName(w.country)}: {w.windowStartYear.toFixed(1)}–{w.windowEndYear.toFixed(1)} (urgency {(w.executionUrgency * 100).toFixed(0)}%)
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <button
                type="button"
                onClick={downloadExport}
                style={{ marginTop: 16, width: '100%', padding: 8, borderRadius: 8, border: `1px solid ${colors.border}`, background: colors.surfaceAlt, color: colors.textPrimary, cursor: 'pointer', fontSize: 12 }}
              >
                Export JSON (phases, rationale, risk, costs, timing, timeline, livelihood)
              </button>
            </>
          )}
          </aside>
          <button
            type="button"
            onClick={() => setRankingsPanelOpen((o) => !o)}
            aria-expanded={rankingsPanelOpen}
            title={rankingsPanelOpen ? 'Hide world rankings' : 'Show world rankings'}
            style={{
              width: 26,
              flexShrink: 0,
              alignSelf: 'stretch',
              border: 'none',
              borderLeft: `1px solid ${colors.border}`,
              background: colors.surfaceAlt,
              color: colors.textMuted,
              cursor: 'pointer',
              fontSize: 18,
              lineHeight: 1,
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {rankingsPanelOpen ? '›' : '‹'}
          </button>
          <aside
            style={{
              width: rankingsPanelOpen ? RANKINGS_PANEL_W : 0,
              minWidth: 0,
              flexShrink: 0,
              transition: 'width 0.28s ease',
              overflow: 'hidden',
              background: colors.surface,
              borderLeft: rankingsPanelOpen ? `1px solid ${colors.border}` : 'none',
              display: 'flex',
              flexDirection: 'column',
            }}
            aria-hidden={!rankingsPanelOpen}
          >
            <div style={{ width: RANKINGS_PANEL_W, height: '100%', minHeight: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
              <MobilityWorldRankingsPanel worldState={worldState} pathSet={pathSet} originIso={originIso} conflictGeoJSON={conflictFc} />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

const labelStyle = { display: 'block', fontSize: 10, color: colors.textMuted, marginBottom: 4, marginTop: 8 };
const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  borderRadius: 6,
  border: `1px solid ${colors.border}`,
  background: colors.bg,
  color: colors.textPrimary,
  fontSize: 12,
  boxSizing: 'border-box',
};

function MetricChip({ label, value, sub }) {
  return (
    <div style={{ padding: '6px 8px', borderRadius: 6, background: colors.surfaceAlt, border: `1px solid ${colors.border}` }}>
      <div style={{ color: colors.textMuted, marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 700, fontSize: 12 }}>{value}</div>
      {sub && <div style={{ fontSize: 9, color: colors.textMuted, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

/** Modeled months per corridor leg (from engine relocation timeline) */
function RelocationTimelineVisual({ timeline }) {
  const total = timeline?.totalMonthsTypical ?? 0;
  if (!timeline?.legs?.length) return null;
  return (
    <div
      style={{
        fontSize: 10,
        lineHeight: 1.45,
        padding: 8,
        borderRadius: 8,
        background: colors.bg,
        border: `1px solid ${colors.border}`,
      }}
    >
      <div style={{ fontWeight: 700, color: colors.textSecondary, marginBottom: 6 }}>
        Total (modeled): ~{total} mo
        {total >= 12 ? ` (~${(total / 12).toFixed(1)} yr)` : ''}
      </div>
      <ul style={{ margin: 0, paddingLeft: 16 }}>
        {timeline.legs.map((leg) => (
          <li key={leg.step} style={{ marginBottom: 4 }}>
            <span style={{ color: colors.textPrimary }}>
              {leg.fromCityName && leg.toCityName
                ? `${leg.fromCityName} → ${leg.toCityName}`
                : `${leg.fromName} → ${leg.toName}`}
              {leg.fromCityName && leg.toCityName ? (
                <span style={{ color: colors.textMuted }}>
                  {' '}
                  ({leg.fromName} → {leg.toName})
                </span>
              ) : null}
            </span>
            <span style={{ color: colors.textMuted }}>
              {' '}
              · leg ~{leg.legTotalMonthsTypical} mo · cum ~{leg.cumulativeMonthsTypical} mo
            </span>
          </li>
        ))}
      </ul>
      {timeline.summary && <div style={{ marginTop: 8, color: colors.textMuted, fontSize: 9 }}>{timeline.summary}</div>}
      {timeline.disclaimer && (
        <div style={{ marginTop: 6, color: colors.textMuted, fontSize: 8, fontStyle: 'italic' }}>{timeline.disclaimer}</div>
      )}
    </div>
  );
}

/** Full English country name on the 2D diagram (tooltip has full detail). */
function mapLabelName(iso) {
  return countryName(iso);
}

function StressSlider({ label, base, adj, eff, set }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={labelStyle}>{label}</label>
      <div style={{ fontSize: 9, color: colors.textMuted, marginBottom: 4, lineHeight: 1.35 }}>
        From data: {Number(base).toFixed(2)} · your Δ: {Number(adj).toFixed(2)} → <strong style={{ color: colors.textSecondary }}>effective {Number(eff).toFixed(2)}</strong>
      </div>
      <input type="range" min={-1} max={1} step={0.05} value={adj} onChange={(e) => set(Number(e.target.value))} style={{ width: '100%' }} />
    </div>
  );
}

function edgeOnPath(a, b, pathArr) {
  for (let i = 0; i < pathArr.length - 1; i++) {
    if (pathArr[i] === a && pathArr[i + 1] === b) return true;
    if (pathArr[i] === b && pathArr[i + 1] === a) return true;
  }
  return false;
}

function clientToSvgPoint(svg, clientX, clientY) {
  if (!svg) return { x: 500, y: 250 };
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 500, y: 250 };
  try {
    return pt.matrixTransform(ctm.inverse());
  } catch (_) {
    return { x: 500, y: 250 };
  }
}

const btnMini = {
  width: 28,
  height: 28,
  borderRadius: 6,
  border: `1px solid ${colors.border}`,
  background: colors.surface,
  color: colors.textPrimary,
  fontSize: 16,
  fontWeight: 700,
  cursor: 'pointer',
  lineHeight: 1,
};

const MAX_SVG_EVENT_DOTS = 2800;

function svgEventDotFill(f) {
  const sev = String(f?.properties?.severity || '').toLowerCase();
  const src = String(f?.properties?.source || '').toLowerCase();
  if (sev === 'critical') return '#b91c1c';
  if (sev === 'warning') return '#ea580c';
  if (src.includes('acled') || f?.properties?.kind === 'conflict') return '#ef4444';
  return '#38bdf8';
}

function MobilityGraphVisualization({
  worldState = null,
  edges = [],
  assembleError = null,
  countryPath = [],
  activePlan,
  scenario,
  conflictFc = null,
  showDisruptionEvents = true,
}) {
  const gradId = `gmp-grad-${useId().replace(/:/g, '')}`;
  const svgRef = useRef(null);
  const panRef = useRef(null);
  const pathSet = useMemo(() => new Set(countryPath), [countryPath]);
  const [k, setK] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);

  const nodes = MOBILITY_GRAPH_COUNTRIES;

  const zoomBy = useCallback(
    (factor, centerX, centerY) => {
      setK((prevK) => {
        const newK = Math.min(10, Math.max(0.35, prevK * factor));
        const ratio = newK / prevK;
        setTx((prevTx) => centerX - (centerX - prevTx) * ratio);
        setTy((prevTy) => centerY - (centerY - prevTy) * ratio);
        return newK;
      });
    },
    [],
  );

  const resetView = useCallback(() => {
    setK(1);
    setTx(0);
    setTy(0);
  }, []);

  const onWheelNative = useCallback(
    (e) => {
      e.preventDefault();
      const svg = svgRef.current;
      const { x, y } = clientToSvgPoint(svg, e.clientX, e.clientY);
      const factor = e.deltaY > 0 ? 0.9 : 1.11;
      zoomBy(factor, x, y);
    },
    [zoomBy],
  );

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => el.removeEventListener('wheel', onWheelNative);
  }, [onWheelNative, worldState]);

  const onPointerDown = useCallback((e) => {
    const pan = e.altKey || e.button === 1;
    if (!pan) return;
    e.preventDefault();
    const svg = svgRef.current;
    const p = clientToSvgPoint(svg, e.clientX, e.clientY);
    panRef.current = { tx, ty, start: p, pointerId: e.pointerId };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}
  }, [tx, ty]);

  const onPointerMove = useCallback(
    (e) => {
      const st = panRef.current;
      if (!st || st.pointerId !== e.pointerId) return;
      const svg = svgRef.current;
      const cur = clientToSvgPoint(svg, e.clientX, e.clientY);
      setTx(st.tx + (cur.x - st.start.x));
      setTy(st.ty + (cur.y - st.start.y));
    },
    [],
  );

  const onPointerUp = useCallback((e) => {
    const st = panRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    panRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}
  }, []);

  if (assembleError) {
    return (
      <div style={{ padding: 24, color: colors.fail, fontSize: 12, flex: 1 }}>
        Could not build corridor diagram: {assembleError}
      </div>
    );
  }

  if (!worldState) {
    return (
      <div style={{ padding: 24, color: colors.textMuted, fontSize: 12, flex: 1 }}>
        Assembling corridor graph…
      </div>
    );
  }

  return (
    <div style={{ flex: 1, position: 'relative', minHeight: 320, minWidth: 0 }}>
      <svg
        ref={svgRef}
        viewBox="0 0 1000 500"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Feasible mobility corridors between countries, two dimensional"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ flex: 1, width: '100%', height: '100%', minHeight: 320, display: 'block', touchAction: 'none', cursor: 'grab' }}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0.65" />
          </linearGradient>
        </defs>
        <rect width="1000" height="500" fill="#0a0d14" />
        <g transform={`translate(${tx},${ty}) scale(${k})`}>
          {showDisruptionEvents && conflictFc?.features?.length
            ? conflictFc.features.slice(0, MAX_SVG_EVENT_DOTS).map((f, idx) => {
                const coords = f?.geometry?.coordinates;
                if (!Array.isArray(coords) || coords.length < 2) return null;
                const lon = Number(coords[0]);
                const lat = Number(coords[1]);
                if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
                const [x, y] = project(lon, lat);
                const tip = [
                  f?.properties?.title || f?.properties?.label,
                  f?.properties?.type,
                  f?.properties?.source,
                  f?.properties?.severity,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <circle
                    key={`ev-${idx}-${lon}-${lat}`}
                    cx={x}
                    cy={y}
                    r={2.4}
                    fill={svgEventDotFill(f)}
                    opacity={0.82}
                  >
                    {tip ? <title>{tip}</title> : null}
                  </circle>
                );
              })
            : null}
          {edges.map(([a, b]) => {
            const [x1, y1] = project(...COUNTRY_CENTROIDS[a]);
            const [x2, y2] = project(...COUNTRY_CENTROIDS[b]);
            const onPath = countryPath.length > 1 && edgeOnPath(a, b, countryPath);
            return (
              <line
                key={`${a}-${b}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={onPath ? `url(#${gradId})` : 'rgba(148,163,184,0.12)'}
                strokeWidth={onPath ? 2.8 : 0.55}
                style={onPath ? { strokeDasharray: '8 5', animation: 'gmp-dash 2s linear infinite' } : {}}
              />
            );
          })}
          {nodes.map((iso) => {
            const [x, y] = project(...COUNTRY_CENTROIDS[iso]);
            const ms = mobilityScore(iso, worldState);
            const { fill, safety, qol } = mobilityNodeColorCss(iso, worldState);
            const r = 4 + ms * 12;
            const onPath = pathSet.has(iso);
            const isOrigin = iso === scenario.originCountry.toUpperCase().slice(0, 2);
            const label = mapLabelName(iso);
            const tip = `${countryLabelWithIso(iso)} · safety ${(safety * 100).toFixed(0)}% · quality of life ${(qol * 100).toFixed(0)}% · mobility ${(ms * 100).toFixed(0)}%`;
            const rDraw = r + (isOrigin ? 3 : 0);
            const labelPad = rDraw + 5;
            const stroke = isOrigin ? '#fbbf24' : onPath ? colors.accent : 'rgba(0,0,0,0.45)';
            const strokeW = isOrigin ? 2 : onPath ? 2.2 : 0.5;
            return (
              <g key={iso}>
                <title>{tip}</title>
                <circle
                  cx={x}
                  cy={y}
                  r={rDraw}
                  fill={fill}
                  opacity={0.94}
                  stroke={stroke}
                  strokeWidth={strokeW}
                />
                <text x={x + labelPad} y={y + 2} fill={colors.textPrimary} fontSize={7.5} fontWeight={600} style={{ pointerEvents: 'none' }}>
                  {label}
                </text>
              </g>
            );
          })}
        </g>
        <style>{`@keyframes gmp-dash { to { stroke-dashoffset: -26; } }`}</style>
        <text x={252} y={22} fill={colors.textMuted} fontSize={10} style={{ pointerEvents: 'none' }}>
          Feasible corridors · dots = disruption/conflict events · node color = safety (hue) &amp; QoL (saturation) · size = mobility · route = {publicRouteLabel(activePlan)}
        </text>
      </svg>
      <div
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          zIndex: 2,
        }}
      >
        <button type="button" aria-label="Zoom in" style={btnMini} onClick={() => zoomBy(1.2, 500, 250)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" style={btnMini} onClick={() => zoomBy(1 / 1.2, 500, 250)}>
          −
        </button>
        <button type="button" aria-label="Reset pan and zoom" style={{ ...btnMini, fontSize: 10, fontWeight: 600 }} onClick={resetView}>
          Reset
        </button>
      </div>
      <MobilityNodeColorLegend style={{ position: 'absolute', top: 10, left: 10, zIndex: 2 }} />
    </div>
  );
}
