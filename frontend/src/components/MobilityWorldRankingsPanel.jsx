import React, { useMemo } from 'react';
import { colors } from '../theme.js';
import { MOBILITY_GRAPH_COUNTRIES } from '../mobility/data/countryCentroids.js';
import { countryLabelWithIso, countryName } from '../mobility/data/countryNames.js';
import {
  mobilityScore,
  countrySafetyScore,
  countryQualityOfLifeScore,
} from '../mobility/engine/geopoliticalMobilityPlanningEngine.js';
import { aggregateConflictIntensityByCountry } from '../mobility/services/geopoliticalSignalStore.js';
import { getCountryIntelligenceBaseline } from '../mobility/services/countryIntelligenceService.js';
import { mobilityExplorerWeightedIndex } from '../mobility/services/mobilityExplorerWeightedIndex.js';

/** Width of the slide-out world rankings column (px) */
export const RANKINGS_PANEL_W = 300;

function RankingBlock({ title, subtitle, rows, scoreKey, pathSet, originIso, pctDecimals = 0 }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: colors.textSecondary, marginBottom: subtitle ? 2 : 6 }}>{title}</div>
      {subtitle ? <div style={{ fontSize: 9, color: colors.textMuted, marginBottom: 6 }}>{subtitle}</div> : null}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {rows.map((row) => {
          const onPath = pathSet.has(row.iso);
          const origin = row.iso === originIso;
          const score = row[scoreKey];
          return (
            <div
              key={row.iso}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 9,
                padding: '3px 6px',
                borderRadius: 4,
                background: origin ? 'rgba(251, 191, 36, 0.14)' : onPath ? 'rgba(59, 130, 246, 0.12)' : 'transparent',
              }}
              title={`${row.label} · rank ${row.rank}`}
            >
              <span style={{ width: 28, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>#{row.rank}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {countryName(row.iso)}
                <span style={{ color: colors.textMuted, fontWeight: 500, marginLeft: 4 }}>({row.iso})</span>
              </span>
              <span style={{ width: 42, textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                {(score * 100).toFixed(pctDecimals)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Slide-out column: full corpus ranked by QoL, safety (map hue), mobility, and key world-state scalars.
 */
export default function MobilityWorldRankingsPanel({ worldState, pathSet, originIso, conflictGeoJSON = null }) {
  const sections = useMemo(() => {
    if (!worldState) return null;
    const conflictBy = aggregateConflictIntensityByCountry(conflictGeoJSON);
    const base = MOBILITY_GRAPH_COUNTRIES.map((iso) => {
      const s = worldState.byCountry[iso];
      const intel = getCountryIntelligenceBaseline(iso);
      const ci = conflictBy[iso] ?? 0;
      const mob = mobilityScore(iso, worldState);
      const safety = countrySafetyScore(iso, worldState);
      const qol = countryQualityOfLifeScore(iso, worldState);
      const weighted = mobilityExplorerWeightedIndex({
        mobilityScore: mob,
        mapSafety: safety,
        mapQoL: qol,
        conflictIntensity: ci,
        governanceQuality: intel.governanceQuality,
        instStability: intel.baselineStability,
        econDepth: intel.economicDepth,
      });
      return {
        iso,
        label: countryLabelWithIso(iso),
        weighted,
        qol,
        safety,
        mobility: mob,
        infra: s?.infrastructureContinuity ?? 0,
        econ: s?.economicResilience ?? 0,
        pol: s?.politicalStability ?? 0,
        mig: s?.migrationAccessibility ?? 0,
      };
    });
    const sortBy = (key) => [...base].sort((a, b) => b[key] - a[key]).map((row, i) => ({ ...row, rank: i + 1 }));
    return {
      byWeighted: sortBy('weighted'),
      byQol: sortBy('qol'),
      bySafety: sortBy('safety'),
      byMobility: sortBy('mobility'),
      byInfra: sortBy('infra'),
      byEcon: sortBy('econ'),
      byPol: sortBy('pol'),
      byMig: sortBy('mig'),
    };
  }, [worldState, conflictGeoJSON]);

  if (!sections) {
    return (
      <div style={{ width: RANKINGS_PANEL_W, padding: 12, fontSize: 11, color: colors.textMuted, boxSizing: 'border-box' }}>
        Assembling world signals…
      </div>
    );
  }

  return (
    <div
      style={{
        width: RANKINGS_PANEL_W,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        boxSizing: 'border-box',
      }}
    >
      <div style={{ flexShrink: 0, padding: '10px 12px 8px', borderBottom: `1px solid ${colors.border}` }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary }}>WORLD RANKINGS</div>
        <div style={{ fontSize: 9, color: colors.textMuted, marginTop: 4, lineHeight: 1.35 }}>
          Weighted index matches Data Explorer <strong>Mobility</strong> tab sort. Same composites as map nodes where noted.{' '}
          <span style={{ color: '#fbbf24' }}>■</span> origin · <span style={{ color: colors.accent }}>■</span> on active path.
        </div>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '8px 10px 14px' }}>
        <RankingBlock
          title="Weighted index"
          subtitle="Mobility + map hue/sat + live conflict + intel priors (Data Explorer default sort)"
          rows={sections.byWeighted}
          scoreKey="weighted"
          pathSet={pathSet}
          originIso={originIso}
          pctDecimals={1}
        />
        <RankingBlock
          title="Quality of life"
          subtitle="Map node saturation · economy & infrastructure"
          rows={sections.byQol}
          scoreKey="qol"
          pathSet={pathSet}
          originIso={originIso}
        />
        <RankingBlock
          title="Safety"
          subtitle="Map node hue · peace & stability"
          rows={sections.bySafety}
          scoreKey="safety"
          pathSet={pathSet}
          originIso={originIso}
        />
        <RankingBlock title="Mobility score" subtitle="Path-search composite" rows={sections.byMobility} scoreKey="mobility" pathSet={pathSet} originIso={originIso} />
        <RankingBlock title="Infrastructure continuity" rows={sections.byInfra} scoreKey="infra" pathSet={pathSet} originIso={originIso} />
        <RankingBlock title="Economic resilience" rows={sections.byEcon} scoreKey="econ" pathSet={pathSet} originIso={originIso} />
        <RankingBlock title="Political stability" rows={sections.byPol} scoreKey="pol" pathSet={pathSet} originIso={originIso} />
        <RankingBlock title="Migration accessibility" rows={sections.byMig} scoreKey="mig" pathSet={pathSet} originIso={originIso} />
      </div>
    </div>
  );
}
