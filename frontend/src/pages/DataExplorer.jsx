import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useIsMobile } from '../useIsMobile.js';
import { colors, spacing, radii, fonts, panel, touchTarget } from '../theme.js';
import { LAYER_CONFIG, LAYER_MAP, EDGE_TYPE_MAP } from '../layerRegistry.js';
import { fetchHeadlines } from '../api/feed.js';
import { fetchACLED } from '../api/liveData.js';
import { fetchDisruptions } from '../api/disruptions.js';
import { fetchImpact } from '../api/graphImpact.js';
import { getCoordinatesFromHeadline } from '../utils/geoLookup.js';
import { interleaveConflictsBySource, isConflictLikeFeature, normalizeConflictFeature } from '../utils/conflicts.js';
import {
  NODE_COLUMNS,
  EDGE_COLUMNS,
  HISTORICAL_COLUMNS,
  MOBILITY_WORLD_COLUMNS,
  getColumnIds,
  getColumnLabels,
  getColumnTooltips,
} from '../schema/dataExplorerColumns.js';
import { assembleWorldState } from '../mobility/services/worldStateAssembler.js';
import { aggregateConflictIntensityByCountry } from '../mobility/services/geopoliticalSignalStore.js';
import { getCountryIntelligenceBaseline } from '../mobility/services/countryIntelligenceService.js';
import {
  mobilityScore,
  countrySafetyScore,
  countryQualityOfLifeScore,
} from '../mobility/engine/geopoliticalMobilityPlanningEngine.js';
import { MOBILITY_GRAPH_COUNTRIES } from '../mobility/data/countryCentroids.js';
import { countryLabelWithIso } from '../mobility/data/countryNames.js';
import { enumerateFeasibleUndirectedEdges } from '../mobility/services/mobilityFeasibleGraph.js';
import { allCityHubs } from '../mobility/data/cityHubs.js';
import { WORK_SECTORS } from '../mobility/services/livelihoodEconomics.js';
import { mobilityExplorerWeightedIndex } from '../mobility/services/mobilityExplorerWeightedIndex.js';
import { exportToCSV, exportToJSON, downloadBlob } from '../utils/exportData.js';
import { useDebounce } from '../hooks/useDebounce.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import Section from '../components/Section.jsx';
import Button from '../components/primitives/Button.jsx';
import Input from '../components/primitives/Input.jsx';

const PORT_EDGE_TYPES = new Set([
  'port_to_ixp', 'port_to_facility', 'port_to_refinery', 'shipping_route',
  'landing_to_ixp', 'landing_to_facility', 'facility_to_landing', 'ixp_to_landing',
  'airport_to_port', 'refinery_to_port', 'ftz_to_port', 'port_power',
]);

async function fetchJsonSafe(url, init) {
  const r = await fetch(url, init);
  const text = await r.text();
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  const jsonCt = ct.includes('application/json') || ct.includes('+json');
  const trimmed = text.trim();
  const looksJson = /^[\[{]/.test(trimmed);
  if (!r.ok) {
    const preview = trimmed.slice(0, 200);
    throw new Error(`HTTP ${r.status}: ${preview || r.statusText || 'request failed'}`);
  }
  if (!jsonCt && !looksJson) {
    const preview = trimmed.slice(0, 120);
    throw new Error(
      `expected JSON but got ${ct || '(no content-type)'}; first bytes: ${JSON.stringify(preview)}`,
    );
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(
      `invalid JSON (${ct || 'no content-type'}): ${e?.message || e}; first bytes: ${JSON.stringify(trimmed.slice(0, 80))}`,
    );
  }
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getNearestPortNetwork(eventCoords, nodes, edges, opts = {}) {
  const { maxPorts = 25, maxRadiusKm = 2000 } = opts;
  const ports = nodes.filter((n) => (n.kind === 'port') && typeof n.lat === 'number' && typeof n.lon === 'number');
  const distances = new Map();
  for (const p of ports) {
    const d = haversineKm(eventCoords.lat, eventCoords.lon, p.lat, p.lon);
    if (d <= maxRadiusKm) distances.set(p.id, d);
  }
  const sorted = [...distances.entries()].sort((a, b) => a[1] - b[1]).slice(0, maxPorts);
  const portIds = new Set(sorted.map(([id]) => id));
  const portNodes = sorted.map(([id]) => nodes.find((n) => n.id === id)).filter(Boolean);
  const portEdges = edges.filter((e) => {
    const t = e.type || '';
    const isPortEdge = t.includes('port') || t === 'shipping_route';
    return isPortEdge && portIds.has(e.from) && portIds.has(e.to);
  });
  const distMap = new Map(sorted);
  return { ports: portNodes, portEdges, portIds, distances: distMap };
}

function computeImpact(selectedId, nodes, edges) {
  if (!selectedId) return null;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const nodeEdges = edges.filter((e) => e.from === selectedId || e.to === selectedId);
  const neighborIds = new Set();
  for (const e of nodeEdges) {
    if (e.from === selectedId) neighborIds.add(e.to);
    if (e.to === selectedId) neighborIds.add(e.from);
  }
  const neighbors = [...neighborIds].map((id) => nodeMap.get(id)).filter(Boolean);
  const degreeMap = new Map();
  for (const e of edges) {
    degreeMap.set(e.from, (degreeMap.get(e.from) || 0) + 1);
    degreeMap.set(e.to, (degreeMap.get(e.to) || 0) + 1);
  }
  const degrees = [...degreeMap.values()].sort((a, b) => a - b);
  const myDegree = nodeEdges.length;
  const percentile = degrees.length > 0 ? Math.round((degrees.filter((d) => d < myDegree).length / degrees.length) * 100) : 0;
  const wouldIsolate = [];
  for (const nid of neighborIds) {
    const other = edges.filter((e) => (e.from === nid || e.to === nid) && e.from !== selectedId && e.to !== selectedId);
    if (other.length === 0) {
      const n = nodeMap.get(nid);
      if (n) wouldIsolate.push(n);
    }
  }
  const avgDist = nodeEdges.length > 0 ? Math.round((nodeEdges.reduce((s, e) => s + (e.distance_km || 0), 0) / nodeEdges.length) * 100) / 100 : 0;
  return {
    degree: myDegree,
    percentile,
    neighborCount: neighborIds.size,
    neighbors: neighbors.slice(0, 20),
    wouldIsolate,
    edgesRemoved: nodeEdges.length,
    edgePct: edges.length > 0 ? Math.round((nodeEdges.length / edges.length) * 100) : 0,
    avgDistance: avgDist,
  };
}

const PAGE_SIZE = 100;
const CACHE_KEY = 'vectoratlas.experimental.dataexplorer.live';
const CACHE_TTL_MS = 90_000;

function getCachedLens() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { nodes, edges, ts } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL_MS) return null;
    return { nodes: Array.isArray(nodes) ? nodes : [], edges: Array.isArray(edges) ? edges : [] };
  } catch {
    return null;
  }
}

function setCachedLens(nodes, edges) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ nodes, edges, ts: Date.now() }));
  } catch {}
}

const ROW_HEIGHT = 44;
const VIRTUALIZE_THRESHOLD = 50;

/** Reference scenario for explorer-only world assembly (same layers as planner; neutral stress). */
const MOBILITY_PROBE_SCENARIO = {
  originCountry: 'US',
  citizenships: ['US'],
  potentialCitizenships: [],
  capitalMobilityLevel: 'medium',
  remoteWorkCapability: 'partial',
  riskToleranceScore: 0.5,
  climatePreferenceProfile: { cold: 0.33, temperate: 0.34, warm: 0.33 },
  languageAdaptabilityScore: 0.5,
  maximumRelocationSteps: 5,
  planningHorizonYears: 5,
  workSector: 'general',
  requiresLocalEmployment: false,
};

const MOBILITY_ZERO_SIM = {
  militaryEscalationDelta: 0,
  migrationRegimeTighteningDelta: 0,
  financialFragmentationDelta: 0,
  supplyChainDisruptionDelta: 0,
};

const TAB_COLUMN_DEFS = {
  nodes: NODE_COLUMNS,
  edges: EDGE_COLUMNS,
  historical: HISTORICAL_COLUMNS,
  mobility: MOBILITY_WORLD_COLUMNS,
};

const DataTable = React.memo(function DataTable({
  rows,
  columns,
  sortKey,
  sortDir,
  onSort,
  onRowClick,
  selectedRowId,
  columnLabels,
  columnTooltips,
  loading,
}) {
  const parentRef = useRef(null);
  const useVirtual = rows.length >= VIRTUALIZE_THRESHOLD;
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
    enabled: useVirtual,
  });

  if (!rows.length) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: colors.textMuted, fontSize: 13, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        {loading ? (
          <>
            <div style={{ width: 24, height: 24, border: `2px solid ${colors.border}`, borderTopColor: colors.accent, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} aria-hidden />
            <span>Loading data…</span>
          </>
        ) : (
          <>
            <span style={{ color: colors.textSecondary, fontWeight: 500 }}>No results found</span>
            <span style={{ fontSize: 12 }}>Try adjusting filters or search query.</span>
          </>
        )}
      </div>
    );
  }

  const renderRow = (row, i) => {
    const isSelected = selectedRowId != null && row.id === selectedRowId;
    const rowStyle = {
      background: isSelected ? colors.primaryMuted : i % 2 === 0 ? 'transparent' : 'rgba(139,148,158,0.04)',
      cursor: onRowClick ? 'pointer' : 'default',
    };
    return (
      <tr
        key={row.id || i}
        onClick={() => onRowClick?.(row)}
        style={rowStyle}
      >
        {columns.map((col) => (
          <td
            key={col}
            title={String(row[col] ?? '')}
            style={{
              padding: '10px 12px',
              fontSize: 12,
              color: colors.textSecondary,
              borderBottom: `1px solid ${colors.border}`,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: 280,
            }}
          >
            {row[col] != null ? String(row[col]) : '—'}
          </td>
        ))}
      </tr>
    );
  };

  const visibleRows = useVirtual ? rowVirtualizer.getVirtualItems() : null;

  return (
    <div ref={parentRef} style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col}
                onClick={() => onSort(col)}
                title={columnTooltips?.[col] ?? undefined}
                style={{
                  padding: '10px 12px',
                  minHeight: touchTarget.minHeight,
                  fontSize: 11,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  color: sortKey === col ? colors.accent : colors.textMuted,
                  cursor: 'pointer',
                  userSelect: 'none',
                  textAlign: 'left',
                  borderBottom: `1px solid ${colors.border}`,
                  background: colors.surface,
                  position: 'sticky',
                  top: 0,
                  zIndex: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {columnLabels?.[col] ?? col}
                {sortKey === col && (
                  <span style={{ marginLeft: 4, fontSize: 9 }}>
                    {sortDir === 'asc' ? '▲' : '▼'}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          style={
            useVirtual
              ? { height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }
              : undefined
          }
        >
          {useVirtual && visibleRows
            ? visibleRows.map((virtualRow) => {
                const row = rows[virtualRow.index];
                const isSelected = selectedRowId != null && row.id === selectedRowId;
                return (
                  <tr
                    key={row.id || virtualRow.key}
                    onClick={() => onRowClick?.(row)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                      background: isSelected ? colors.primaryMuted : virtualRow.index % 2 === 0 ? 'transparent' : 'rgba(139,148,158,0.04)',
                      cursor: onRowClick ? 'pointer' : 'default',
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'rgba(31,111,235,0.08)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = isSelected ? colors.primaryMuted : virtualRow.index % 2 === 0 ? 'transparent' : 'rgba(139,148,158,0.04)';
                    }}
                  >
                    {columns.map((col) => (
                      <td
                        key={col}
                        title={String(row[col] ?? '')}
                        style={{
                          padding: '4px 10px',
                          fontSize: 11,
                          color: colors.textSecondary,
                          borderBottom: `1px solid ${colors.border}`,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: 280,
                        }}
                      >
                        {row[col] != null ? String(row[col]) : '—'}
                      </td>
                    ))}
                  </tr>
                );
              })
            : rows.map((row, i) => renderRow(row, i))}
        </tbody>
      </table>
    </div>
  );
});

export default function DataExplorer() {
  const mapApiBase = import.meta.env.PROD ? '/api/v2-map' : '/v2/map';

  const [allNodes, setAllNodes] = useState([]);
  const [allEdges, setAllEdges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [query, setQuery] = useState('');
  const [activeKinds, setActiveKinds] = useState(new Set());
  const [sortKey, setSortKey] = useState('label');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState('nodes');
  const [edgeTypeFilter, setEdgeTypeFilter] = useState('port_only');
  const [archiveDates, setArchiveDates] = useState([]);
  const [archiveSelectedDate, setArchiveSelectedDate] = useState('');
  const [archiveData, setArchiveData] = useState(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedHeadline, setSelectedHeadline] = useState(null);
  const [headlines, setHeadlines] = useState([]);
  const [headlinesLoading, setHeadlinesLoading] = useState(false);
  const [headlinesError, setHeadlinesError] = useState(null);
  const [conflictData, setConflictData] = useState({ type: 'FeatureCollection', features: [] });
  const [apiImpact, setApiImpact] = useState(null);
  const [apiImpactLoading, setApiImpactLoading] = useState(false);
  const impactFetchIdRef = useRef(0);
  const prevTabRef = useRef(null);
  const selectAllCheckRef = useRef(null);
  /** Hidden table columns per tab: keys `${tab}:${columnId}` */
  const [hiddenColKeys, setHiddenColKeys] = useState(() => new Set());

  const fetchLens = useCallback((skipCache = false) => {
    if (!skipCache) {
      const cached = getCachedLens();
      if (cached) {
        setAllNodes(cached.nodes);
        setAllEdges(cached.edges);
        setLoading(false);
        setError(null);
        return;
      }
    }
    setLoading(true);
    setError(null);
    fetchJsonSafe(`${mapApiBase}/lenses/live`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tenant_id: 't1',
        source_id: 'ui',
        bbox: [-180, -85, 180, 85],
        max_nodes: 2500,
        max_edges: 3500,
        max_km: 150,
      }),
    })
      .then((d) => {
        const nodes = Array.isArray(d?.nodes) ? d.nodes : [];
        const edges = Array.isArray(d?.edges) ? d.edges : [];
        setAllNodes(nodes);
        setAllEdges(edges);
        setCachedLens(nodes, edges);
        setLoading(false);
      })
      .catch((e) => {
        setError(String(e?.message || e));
        setLoading(false);
      });
  }, [mapApiBase]);

  useEffect(() => { fetchLens(); }, [fetchLens]);

  useEffect(() => {
    if (tab !== 'historical') return;
    let cancelled = false;
    fetch('/api/archive/dates')
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const dates = json.dates || [];
        setArchiveDates(dates);
        if (dates.length && !archiveSelectedDate) setArchiveSelectedDate(dates[0]);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [tab]);

  useEffect(() => {
    if (tab !== 'historical' || !archiveSelectedDate) {
      setArchiveData(null);
      return;
    }
    let cancelled = false;
    setArchiveLoading(true);
    const sources = ['acled', 'ucdp', 'wildfire', 'events'];
    Promise.all(
      sources.map((src) =>
        fetch(`/api/archive?date=${archiveSelectedDate}&source=${src}`)
          .then((r) => r.json())
          .then((json) => ({ source: src, data: json }))
          .catch(() => ({ source: src, data: { features: [] } }))
      )
    ).then((results) => {
      if (cancelled) return;
      const combined = results.flatMap(({ source, data }) =>
        (data?.features || []).map((f) => ({ _source: source, ...f }))
      );
      setArchiveData(combined);
    }).finally(() => { if (!cancelled) setArchiveLoading(false); });
    return () => { cancelled = true; };
  }, [tab, archiveSelectedDate]);

  const historicalTableRows = useMemo(() => {
    const items = Array.isArray(archiveData) ? archiveData : [];
    return items.map((item, i) => {
      const f = item;
      const p = f.properties || {};
      const src = f._source || 'unknown';
      return {
        id: f.id || `${src}-${i}`,
        source_type: src === 'acled' ? 'ACLED' : src === 'ucdp' ? 'UCDP' : src === 'wildfire' ? 'Wildfire' : 'Events',
        label: p.label || '',
        kind: p.kind || '',
        country: p.country || '',
        location: p.location || p.place || '',
        place: p.place || '',
        date: p.event_date || '',
        magnitude: p.magnitude ?? '',
        fatalities: p.fatalities ?? '',
        lat: f.geometry?.coordinates?.[1],
        lon: f.geometry?.coordinates?.[0],
        provider: p.source || (src === 'wildfire' ? 'NASA FIRMS' : ''),
      };
    });
  }, [archiveData]);

  const loadHeadlines = useCallback(() => {
    setHeadlinesLoading(true);
    setHeadlinesError(null);
    fetchHeadlines({ limit: 500, timeRange: 'all' })
      .then((data) => {
        setHeadlines(data?.headlines || []);
        setHeadlinesError(null);
      })
      .catch((err) => {
        setHeadlines([]);
        setHeadlinesError(err?.message || 'News feed unavailable');
      })
      .finally(() => setHeadlinesLoading(false));
  }, []);
  useEffect(() => { loadHeadlines(); }, [loadHeadlines]);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      fetchACLED({ days: 30 }),
      fetchDisruptions().catch(() => ({ type: 'FeatureCollection', features: [] })),
    ]).then(([acledRes, disruptionsRes]) => {
      if (cancelled) return;
      const acled = acledRes.status === 'fulfilled' ? acledRes.value : null;
      const disruptions = disruptionsRes.status === 'fulfilled' ? disruptionsRes.value : null;
      const acledFeatures = acled?.features ?? [];
      const conflictDisruptions = (disruptions?.features ?? [])
        .filter(isConflictLikeFeature)
        .map((f) => normalizeConflictFeature(f, 'Disruptions'));
      setConflictData({ type: 'FeatureCollection', features: interleaveConflictsBySource([...acledFeatures, ...conflictDisruptions]) });
    });
    return () => { cancelled = true; };
  }, []);

  const mergedNodes = useMemo(() => {
    const infra = allNodes;
    const newsNodes = (headlines || [])
      .slice(0, 500)
      .map((h, i) => {
        const coords = getCoordinatesFromHeadline(h);
        const [lon, lat] = coords || [null, null];
        const date = h?.pubDate ?? h?.event_date ?? h?.timestamp;
        return {
          id: h.id || h.link || `news-${i}`,
          label: (h.title || h.description || 'Untitled').slice(0, 120),
          kind: 'news',
          country: h?.country || '',
          date: date ? new Date(date).toISOString().slice(0, 10) : '',
          lat: lat != null ? Number(lat) : undefined,
          lon: lon != null ? Number(lon) : undefined,
        };
      });
    const conflictFeatures = conflictData?.features ?? [];
    const conflictNodes = conflictFeatures.map((f, i) => {
      const p = f.properties || {};
      const coords = f.geometry?.coordinates;
      return {
        id: f.id || `conflict-${i}`,
        label: (p.label || p.title || '').slice(0, 120) || 'Conflict',
        kind: 'conflict',
        country: p.country || p.location || '',
        date: p.event_date ? String(p.event_date).slice(0, 10) : '',
        lat: coords?.[1] != null ? Number(coords[1]) : undefined,
        lon: coords?.[0] != null ? Number(coords[0]) : undefined,
      };
    });
    return [...infra, ...newsNodes, ...conflictNodes];
  }, [allNodes, headlines, conflictData]);

  const mobilityWorldState = useMemo(() => {
    try {
      return assembleWorldState({
        scenario: MOBILITY_PROBE_SCENARIO,
        simulation: MOBILITY_ZERO_SIM,
        conflictGeoJSON: conflictData,
      });
    } catch {
      return null;
    }
  }, [conflictData]);

  const mobilityFeasibleEdgeCount = useMemo(() => {
    if (!mobilityWorldState) return 0;
    try {
      return enumerateFeasibleUndirectedEdges(mobilityWorldState).length;
    } catch {
      return 0;
    }
  }, [mobilityWorldState]);

  const mobilityCityHubCount = useMemo(() => {
    try {
      return allCityHubs().length;
    } catch {
      return 0;
    }
  }, []);

  const mobilityTableRows = useMemo(() => {
    if (!mobilityWorldState) return [];
    const conflictBy = aggregateConflictIntensityByCountry(conflictData);
    const q = (x) => Math.round(Number(x) * 10000) / 10000;
    return MOBILITY_GRAPH_COUNTRIES.map((iso) => {
      const intel = getCountryIntelligenceBaseline(iso);
      const sig = mobilityWorldState.byCountry[iso];
      if (!sig) return null;
      const conflictIntensity = conflictBy[iso] ?? 0;
      const ms = mobilityScore(iso, mobilityWorldState);
      const mapS = countrySafetyScore(iso, mobilityWorldState);
      const mapQ = countryQualityOfLifeScore(iso, mobilityWorldState);
      return {
        id: iso,
        iso,
        country: countryLabelWithIso(iso),
        weightedIndex: q(
          mobilityExplorerWeightedIndex({
            mobilityScore: ms,
            mapSafety: mapS,
            mapQoL: mapQ,
            conflictIntensity,
            governanceQuality: intel.governanceQuality,
            instStability: intel.baselineStability,
            econDepth: intel.economicDepth,
          }),
        ),
        conflictIntensity: q(conflictIntensity),
        governanceQuality: q(intel.governanceQuality),
        instStability: q(intel.baselineStability),
        econDepth: q(intel.economicDepth),
        militaryTargetExposure: q(sig.militaryTargetExposure),
        economicResilience: q(sig.economicResilience),
        migrationAccessibility: q(sig.migrationAccessibility),
        infrastructureContinuity: q(sig.infrastructureContinuity),
        politicalStability: q(sig.politicalStability),
        resourceSelfSufficiency: q(sig.resourceSelfSufficiency),
        corridorFailureLikelihood: q(sig.corridorFailureLikelihood),
        mobilityScore: q(ms),
        mapSafety: q(mapS),
        mapQoL: q(mapQ),
      };
    }).filter(Boolean);
  }, [mobilityWorldState, conflictData]);

  useEffect(() => {
    if (!selectedNodeId || !allNodes.length) {
      setApiImpact(null);
      setApiImpactLoading(false);
      return;
    }
    const id = ++impactFetchIdRef.current;
    setApiImpactLoading(true);
    setApiImpact(null);
    fetchImpact({ nodes: allNodes, edges: allEdges }, selectedNodeId).then((result) => {
      if (id !== impactFetchIdRef.current) return;
      setApiImpact(result);
      setApiImpactLoading(false);
    }).catch(() => {
      if (id !== impactFetchIdRef.current) return;
      setApiImpact(null);
      setApiImpactLoading(false);
    });
  }, [selectedNodeId, allNodes, allEdges]);

  const availableKinds = useMemo(() => {
    const fromRegistry = LAYER_CONFIG.map((l) => l.id);
    const fromData = mergedNodes.map((n) => n.kind).filter(Boolean);
    return [...new Set([...fromRegistry, ...fromData])].sort();
  }, [mergedNodes]);

  const toggleKind = useCallback((kind) => {
    setActiveKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind); else next.add(kind);
      return next;
    });
    setPage(0);
  }, []);

  const tabColumnIds = useMemo(() => getColumnIds(TAB_COLUMN_DEFS[tab]), [tab]);
  const columnLabelsForTab = useMemo(() => getColumnLabels(TAB_COLUMN_DEFS[tab]), [tab]);
  const columnTooltipsForTab = useMemo(() => getColumnTooltips(TAB_COLUMN_DEFS[tab]), [tab]);

  const visibleCurrentCols = useMemo(() => {
    const vis = tabColumnIds.filter((id) => !hiddenColKeys.has(`${tab}:${id}`));
    return vis.length ? vis : tabColumnIds.slice(0, 1);
  }, [tab, tabColumnIds, hiddenColKeys]);

  const toggleColumnVisibility = useCallback((col) => {
    setHiddenColKeys((prev) => {
      const next = new Set(prev);
      const key = `${tab}:${col}`;
      const allIds = getColumnIds(TAB_COLUMN_DEFS[tab]);
      const visible = allIds.filter((id) => !prev.has(`${tab}:${id}`));
      if (prev.has(key)) {
        next.delete(key);
        return next;
      }
      if (visible.length <= 1 && visible[0] === col) return prev;
      next.add(key);
      return next;
    });
  }, [tab]);

  const showAllColumnsForTab = useCallback(() => {
    setHiddenColKeys((prev) => {
      const next = new Set(prev);
      const allIds = getColumnIds(TAB_COLUMN_DEFS[tab]);
      for (const id of allIds) next.delete(`${tab}:${id}`);
      return next;
    });
  }, [tab]);

  const hiddenColCountForTab = useMemo(
    () => tabColumnIds.filter((id) => hiddenColKeys.has(`${tab}:${id}`)).length,
    [tab, tabColumnIds, hiddenColKeys],
  );

  const handleSort = useCallback((col) => {
    setSortKey((prev) => {
      if (prev === col) {
        setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
        return col;
      }
      setSortDir('asc');
      return col;
    });
  }, []);

  const debouncedQuery = useDebounce(query, 300);

  useEffect(() => {
    setPage(0);
  }, [debouncedQuery]);

  useEffect(() => {
    if (tab === 'mobility' && prevTabRef.current !== 'mobility') {
      setSortKey('weightedIndex');
      setSortDir('desc');
      setPage(0);
    }
    prevTabRef.current = tab;
  }, [tab]);

  useEffect(() => {
    if (!visibleCurrentCols.length) return;
    if (!visibleCurrentCols.includes(sortKey)) {
      const next = visibleCurrentCols[0];
      setSortKey(next);
      setSortDir(next === 'weightedIndex' ? 'desc' : 'asc');
    }
  }, [tab, visibleCurrentCols, sortKey]);

  const runQuery = useCallback(() => { setPage(0); }, []);

  const nodeColumns = getColumnIds(NODE_COLUMNS);
  const edgeColumns = getColumnIds(EDGE_COLUMNS);
  const historicalTableCols = getColumnIds(HISTORICAL_COLUMNS);
  const mobilityWorldCols = getColumnIds(MOBILITY_WORLD_COLUMNS);

  const filteredNodes = useMemo(() => {
    let result = mergedNodes;
    if (activeKinds.size > 0) result = result.filter((n) => activeKinds.has(n.kind));
    if (debouncedQuery.trim()) {
      const q = debouncedQuery.trim().toLowerCase();
      result = result.filter((n) =>
        (n.label || '').toLowerCase().includes(q) ||
        (n.id || '').toLowerCase().includes(q) ||
        (n.kind || '').toLowerCase().includes(q) ||
        (n.country || '').toLowerCase().includes(q) ||
        (n.date || '').toLowerCase().includes(q)
      );
    }
    const key = nodeColumns.includes(sortKey) ? sortKey : 'label';
    result = [...result].sort((a, b) => {
      const av = a[key] ?? '';
      const bv = b[key] ?? '';
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return result;
  }, [mergedNodes, activeKinds, debouncedQuery, sortKey, sortDir, nodeColumns]);

  const filteredEdges = useMemo(() => {
    let result = allEdges;
    if (edgeTypeFilter === 'port_only') {
      result = result.filter((e) => PORT_EDGE_TYPES.has(e.type || ''));
    }
    if (debouncedQuery.trim()) {
      const q = debouncedQuery.trim().toLowerCase();
      result = result.filter((e) =>
        (e.from || '').toLowerCase().includes(q) ||
        (e.to || '').toLowerCase().includes(q) ||
        (e.type || '').toLowerCase().includes(q) ||
        (e.id || '').toLowerCase().includes(q)
      );
    }
    const key = edgeColumns.includes(sortKey) ? sortKey : 'from';
    result = [...result].sort((a, b) => {
      const av = a[key] ?? '';
      const bv = b[key] ?? '';
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return result.map((e) => ({
      ...e,
      typeLabel: EDGE_TYPE_MAP[e.type]?.label ?? (e.type || '—'),
    }));
  }, [allEdges, debouncedQuery, sortKey, sortDir, edgeTypeFilter]);

  const filteredHistorical = useMemo(() => {
    let result = historicalTableRows;
    if (debouncedQuery.trim()) {
      const q = debouncedQuery.trim().toLowerCase();
      result = result.filter((r) =>
        Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(q))
      );
    }
    const key = historicalTableCols.includes(sortKey) ? sortKey : historicalTableCols[0] || 'label';
    result = [...result].sort((a, b) => {
      const av = a[key] ?? '';
      const bv = b[key] ?? '';
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return result;
  }, [historicalTableRows, historicalTableCols, debouncedQuery, sortKey, sortDir]);

  const filteredMobility = useMemo(() => {
    let result = mobilityTableRows;
    if (debouncedQuery.trim()) {
      const q = debouncedQuery.trim().toLowerCase();
      result = result.filter((r) =>
        (r.iso || '').toLowerCase().includes(q) ||
        (r.country || '').toLowerCase().includes(q)
      );
    }
    const key = mobilityWorldCols.includes(sortKey) ? sortKey : 'weightedIndex';
    result = [...result].sort((a, b) => {
      const av = a[key] ?? '';
      const bv = b[key] ?? '';
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return result;
  }, [mobilityTableRows, mobilityWorldCols, debouncedQuery, sortKey, sortDir]);

  const currentRows = tab === 'historical'
    ? filteredHistorical
    : tab === 'mobility'
      ? filteredMobility
      : (tab === 'nodes' ? filteredNodes : filteredEdges);
  const currentCols = visibleCurrentCols;
  const totalPages = Math.max(1, Math.ceil(currentRows.length / PAGE_SIZE));
  const pagedRows = useMemo(
    () => currentRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [currentRows, page]
  );

  const kindCountsMap = useMemo(() => {
    const acc = {};
    mergedNodes.forEach((n) => {
      const k = n.kind || 'unknown';
      acc[k] = (acc[k] || 0) + 1;
    });
    return acc;
  }, [mergedNodes]);

  const impact = useMemo(() => computeImpact(selectedNodeId, allNodes, allEdges), [selectedNodeId, allNodes, allEdges]);
  const selectedNode = useMemo(() => selectedNodeId ? mergedNodes.find((n) => n.id === selectedNodeId) : null, [selectedNodeId, mergedNodes]);

  const portNetwork = useMemo(() => {
    if (!selectedHeadline) return null;
    const coords = getCoordinatesFromHeadline(selectedHeadline);
    if (!coords || coords.length < 2) return null;
    const [lon, lat] = coords;
    return getNearestPortNetwork({ lat, lon }, allNodes, allEdges, { maxPorts: 25, maxRadiusKm: 2000 });
  }, [selectedHeadline, allNodes, allEdges]);

  const handleRowClick = useCallback((row) => {
    if (tab === 'nodes' && row?.id) setSelectedNodeId(row.id);
  }, [tab]);

  useEffect(() => {
    const el = selectAllCheckRef.current;
    if (el && availableKinds.length > 0) {
      el.indeterminate = activeKinds.size > 0 && activeKinds.size < availableKinds.length;
    }
  }, [activeKinds, availableKinds]);

  const isMobile = useIsMobile();
  return (
    <div style={{
      height: isMobile ? 'auto' : '100%',
      minHeight: isMobile ? 600 : undefined,
      minWidth: 0,
      display: 'grid',
      gridTemplateColumns: isMobile ? '1fr' : '220px 1fr',
      overflow: isMobile ? 'auto' : 'hidden',
      WebkitOverflowScrolling: isMobile ? 'touch' : undefined,
    }}>
      <div style={{
        padding: spacing.sm,
        borderRight: `1px solid ${colors.border}`,
        overflowY: 'auto',
        boxSizing: 'border-box',
        fontSize: 12,
      }}>
        <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: 0.2 }}>Data Explorer</div>
        <div style={{ fontSize: 10, color: colors.textSecondary, marginTop: 2, lineHeight: 1.35 }}>
          Query, filter, and inspect infrastructure feeds, archives, and <strong>Global mobility</strong> inputs (per-country signals aligned with the corridor planner).
        </div>

        <Section
          title="Dataset Summary"
          defaultOpen
          headerExtra={
            availableKinds.length > 0 ? (
              <label
                onClick={(e) => e.stopPropagation()}
                style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 10, color: colors.textMuted, fontWeight: 500 }}
              >
                <input
                  ref={selectAllCheckRef}
                  type="checkbox"
                  checked={activeKinds.size === availableKinds.length}
                  onChange={() => {
                    setActiveKinds(activeKinds.size === availableKinds.length ? new Set() : new Set(availableKinds));
                    setPage(0);
                  }}
                  style={{ accentColor: colors.accent }}
                  aria-label="Select all node types"
                />
                <span>Select all</span>
              </label>
            ) : null
          }
        >
          <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 6 }}>
            {loading ? 'Loading...' : `${mergedNodes.length} nodes (incl. news & conflicts) · ${allEdges.length} edges`}
          </div>
          <div style={{ fontSize: 10, color: colors.textMuted, marginBottom: 6, lineHeight: 1.35 }}>
            Use the checkboxes below to filter <strong>Nodes</strong> by type and to show or hide columns on the active table tab (also affects CSV export).
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {loading && mergedNodes.length === 0 && (
              <div style={{ fontSize: 11, color: colors.textMuted, fontStyle: 'italic' }}>Loading breakdown...</div>
            )}
            {availableKinds.map((kind) => {
              const count = kindCountsMap[kind] ?? 0;
              const cfg = LAYER_MAP[kind];
              const active = activeKinds.has(kind);
              return (
                <label
                  key={kind}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    minHeight: touchTarget.minHeight,
                    padding: '4px 0',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: active ? colors.textPrimary : colors.textSecondary, minWidth: 0 }}>
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleKind(kind)}
                      style={{ accentColor: cfg?.color || colors.accent, flexShrink: 0 }}
                      aria-label={`Filter nodes by ${cfg?.label || kind}`}
                    />
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: cfg?.color || colors.textMuted, flexShrink: 0, opacity: active ? 1 : 0.45 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cfg?.label || kind}</span>
                  </span>
                  <span style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, flexShrink: 0 }}>{count}</span>
                </label>
              );
            })}
          </div>
          {activeKinds.size > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setActiveKinds(new Set()); setPage(0); }}
              aria-label="Clear type filters"
              style={{ marginTop: 8, width: '100%' }}
            >
              Clear type filters
            </Button>
          )}

          <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${colors.border}` }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: colors.textSecondary, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Table columns ({tab === 'mobility' ? 'Mobility' : tab})
            </div>
            <div style={{ fontSize: 10, color: colors.textMuted, marginBottom: 8, lineHeight: 1.35 }}>
              Toggle fields in the data grid. At least one column stays visible.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 240, overflowY: 'auto' }}>
              {tabColumnIds.map((colId) => {
                const visible = !hiddenColKeys.has(`${tab}:${colId}`);
                return (
                  <label
                    key={colId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      minHeight: touchTarget.minHeight,
                      cursor: 'pointer',
                      fontSize: 11,
                      color: visible ? colors.textPrimary : colors.textMuted,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={visible}
                      onChange={() => toggleColumnVisibility(colId)}
                      style={{ accentColor: colors.accent, flexShrink: 0 }}
                      aria-label={`Show column ${columnLabelsForTab[colId] || colId}`}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={columnLabelsForTab[colId] || colId}>
                      {columnLabelsForTab[colId] || colId}
                    </span>
                  </label>
                );
              })}
            </div>
            {hiddenColCountForTab > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={showAllColumnsForTab}
                aria-label="Show all table columns"
                style={{ marginTop: 8, width: '100%' }}
              >
                Show all columns
              </Button>
            )}
          </div>
        </Section>

        <Section title="Global mobility (world table)" defaultOpen={tab === 'mobility'}>
          <div style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 1.45 }}>
            The <strong>Mobility</strong> tab lists the full per-country table: intelligence priors, live conflict intensity (same ACLED / conflict-like disruption feed as conflict nodes here), derived world-state scalars, path <em>mobility</em> score, map <em>hue</em> / <em>saturation</em> drivers (same as country nodes on <strong>Global mobility</strong>), and a <strong>weighted index</strong> column (default sort) that blends those signals. On <strong>Global mobility</strong>, systemic stress is <strong>computed from those feeds + priors</strong> (with optional slider adjustments); this explorer uses a neutral reference (no systematic or slider stress, medium capital mobility).
          </div>
          {tab === 'mobility' && (
            <ul style={{ margin: '10px 0 0', paddingLeft: 16, fontSize: 10, color: colors.textMuted, lineHeight: 1.5 }}>
              <li><strong>Scenario inputs</strong> (planner): origin country/city, citizenships, capital mobility tier, remote work, risk &amp; language sliders, climate mix, max relocation steps, planning horizon, work sector, local-employment requirement, liquid assets / monthly spend, optional fixed destination.</li>
              <li><strong>Simulation stress</strong> (planner): same four dimensions, but on the planner they combine a <strong>data-derived baseline</strong> with your slider Δ; here everything is <strong>0</strong> for a neutral table.</li>
              <li>
                <strong>Weighted index</strong>: default table sort (desc). Hover the column header for the exact weight mix (mobility, map hue/sat, inverse live conflict, governance + institutional/economic priors).
              </li>
              <li><strong>Corpus</strong>: {MOBILITY_GRAPH_COUNTRIES.length} countries · {mobilityCityHubCount} city hubs · {mobilityFeasibleEdgeCount} feasible undirected corridors · {Object.keys(WORK_SECTORS).length} work sectors.</li>
            </ul>
          )}
        </Section>

        {tab === 'historical' && (
          <Section title="Historical Archive">
            <div style={{ fontSize: 11, color: colors.textSecondary, marginBottom: 8 }}>
              Locally archived data from all sources (ACLED, UCDP, wildfires, events). Select date.
            </div>
            <label style={{ display: 'block', fontSize: 12, color: colors.textSecondary }}>
              Date
              <select
                value={archiveSelectedDate}
                onChange={(e) => setArchiveSelectedDate(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: 6,
                  minHeight: touchTarget.minHeight,
                  padding: '10px 12px',
                  borderRadius: radii.sm,
                  border: `1px solid ${colors.border}`,
                  background: colors.surfaceAlt,
                  color: colors.textPrimary,
                  fontSize: 12,
                }}
              >
                {archiveDates.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
            {Array.isArray(archiveData) && (
              <div style={{ marginTop: 8, fontSize: 11, color: colors.textMuted }}>
                {archiveData.length} rows
              </div>
            )}
          </Section>
        )}

        {tab === 'edges' && (
          <Section title="Edge type filter">
            <div style={{ fontSize: 11, color: colors.textSecondary, marginBottom: 8 }}>
              Focus on shipping-port connections; autonomous system edges are excluded when "Port edges only" is selected.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: touchTarget.minHeight, cursor: 'pointer', fontSize: 13, color: colors.textSecondary }}>
                <input
                  type="radio"
                  name="edgeTypeFilter"
                  checked={edgeTypeFilter === 'port_only'}
                  onChange={() => { setEdgeTypeFilter('port_only'); setPage(0); }}
                  style={{ accentColor: colors.accent }}
                />
                Port edges only (shipping routes, port ↔ facility, etc.)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: touchTarget.minHeight, cursor: 'pointer', fontSize: 13, color: colors.textSecondary }}>
                <input
                  type="radio"
                  name="edgeTypeFilter"
                  checked={edgeTypeFilter === 'all'}
                  onChange={() => { setEdgeTypeFilter('all'); setPage(0); }}
                  style={{ accentColor: colors.accent }}
                />
                All edge types
              </label>
            </div>
          </Section>
        )}

        <Section title="Export" defaultOpen={false}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Button
              variant="secondary"
              onClick={() => {
                const colDef = TAB_COLUMN_DEFS[tab];
                const labels = getColumnLabels(colDef);
                const blob = exportToCSV(currentRows, currentCols, labels);
                downloadBlob(blob, `vector-atlas-${tab}-export.csv`);
              }}
              aria-label={`Export filtered ${tab} as CSV`}
              style={{ width: '100%', fontSize: 12, padding: '6px 10px' }}
            >
              Export as CSV
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                const blob = exportToJSON(currentRows);
                downloadBlob(blob, `vector-atlas-${tab}-export.json`);
              }}
              aria-label={`Export filtered ${tab} as JSON`}
              style={{ width: '100%', fontSize: 12, padding: '6px 10px' }}
            >
              Export as JSON
            </Button>
          </div>
        </Section>
      </div>

      <div style={{
        display: 'flex',
        flexDirection: 'column',
        height: isMobile ? 'auto' : '100%',
        overflow: isMobile ? 'auto' : 'hidden',
        padding: spacing.md,
        boxSizing: 'border-box',
        gap: spacing.sm,
      }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
          <Input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') runQuery(); }}
            placeholder={
              tab === 'historical'
                ? 'Search archived data...'
                : tab === 'mobility'
                  ? 'Search countries — ISO code or name...'
                  : (tab === 'nodes' ? 'Search nodes — filter by name, ID, kind, or country...' : 'Search edges — filter by from, to, type...')
            }
            aria-label={tab === 'historical' ? 'Search archived data' : tab === 'mobility' ? 'Search mobility countries' : (tab === 'nodes' ? 'Search nodes' : 'Search edges')}
            style={{ flex: 1, minWidth: 0 }}
          />
          <Button
            onClick={runQuery}
            disabled={tab === 'historical' ? archiveLoading : tab === 'mobility' ? false : loading}
            loading={tab === 'historical' ? archiveLoading : tab === 'mobility' ? false : loading}
            aria-label="Run query"
            style={{ padding: '8px 18px', whiteSpace: 'nowrap' }}
          >
            Query
          </Button>
          <Button
            variant="secondary"
            onClick={() => fetchLens(true)}
            disabled={loading}
            loading={loading}
            title="Refresh data from server (bypass cache)"
            aria-label="Refresh data from server"
            style={{
              display: tab === 'historical' || tab === 'mobility' ? 'none' : undefined,
              padding: '8px 14px',
              whiteSpace: 'nowrap',
            }}
          >
            Refresh
          </Button>
        </div>

        {activeKinds.size > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {availableKinds.map((kind) => {
              const cfg = LAYER_MAP[kind];
              const active = activeKinds.has(kind);
              if (!active) return null;
              return (
                <button
                  key={kind}
                  onClick={() => toggleKind(kind)}
                  style={{
                    fontSize: 12,
                    minHeight: touchTarget.minHeight,
                    padding: '10px 14px',
                    borderRadius: 999,
                    border: `1px solid ${cfg?.color || colors.accent}55`,
                    background: `${cfg?.color || colors.accent}15`,
                    color: cfg?.color || colors.accent,
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  {cfg?.label || kind} x
                </button>
              );
            })}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex' }}>
            {['nodes', 'edges', 'historical', 'mobility'].map((t, i, arr) => {
              const isFirst = i === 0;
              const isLast = i === arr.length - 1;
              const borderRadius = isFirst && isLast
                ? radii.sm
                : isFirst
                  ? `${radii.sm}px 0 0 ${radii.sm}px`
                  : isLast
                    ? `0 ${radii.sm}px ${radii.sm}px 0`
                    : 0;
              const countLabel = t === 'historical'
                ? (archiveLoading ? '...' : filteredHistorical.length)
                : t === 'mobility'
                  ? filteredMobility.length
                  : (loading ? '...' : (t === 'nodes' ? filteredNodes.length : filteredEdges.length));
              const tabLabel = t === 'mobility' ? 'Mobility' : t;
              return (
              <button
                key={t}
                onClick={() => { setTab(t); setPage(0); }}
                style={{
                  minHeight: touchTarget.minHeight,
                  padding: '10px 14px',
                  fontSize: 13,
                  fontWeight: tab === t ? 600 : 400,
                  color: tab === t ? colors.accent : colors.textMuted,
                  background: tab === t ? colors.primaryMuted : 'transparent',
                  border: `1px solid ${tab === t ? `${colors.accent}33` : colors.border}`,
                  borderRadius,
                  cursor: 'pointer',
                  textTransform: t === 'mobility' ? 'none' : 'capitalize',
                }}
              >
                {tabLabel} ({countLabel})
              </button>
              );
            })}
          </div>
          <div style={{ fontSize: 11, color: colors.textMuted }}>
            {(tab === 'historical' ? archiveLoading : tab === 'mobility' ? false : loading) && currentRows.length === 0 ? 'Loading...' : `Page ${page + 1} of ${totalPages}`}
          </div>
        </div>

        {error && (
          <div style={{
            padding: 10,
            borderRadius: radii.sm,
            background: colors.failBg,
            color: colors.fail,
            fontSize: 12,
            border: `1px solid ${colors.fail}33`,
          }}>
            {error}
          </div>
        )}

        <div style={{
          flex: 1,
          minHeight: 0,
          border: `1px solid ${colors.border}`,
          borderRadius: radii.md,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          background: colors.surface,
        }}>
          <DataTable
            rows={pagedRows}
            columns={currentCols}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={handleSort}
            onRowClick={tab === 'nodes' ? handleRowClick : undefined}
            selectedRowId={tab === 'nodes' ? selectedNodeId : null}
            columnLabels={columnLabelsForTab}
            columnTooltips={columnTooltipsForTab}
            loading={tab === 'historical' ? archiveLoading : tab === 'mobility' ? false : loading}
          />
        </div>

        {totalPages > 1 && (
          <nav style={{ display: 'flex', justifyContent: 'center', gap: 8, alignItems: 'center' }} aria-label="Pagination">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              aria-label="Previous page"
            >
              Prev
            </Button>
            <span style={{ fontSize: 11, color: colors.textMuted, fontFamily: fonts.mono }}>
              {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, currentRows.length)} of {currentRows.length}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              aria-label="Next page"
            >
              Next
            </Button>
          </nav>
        )}

        <ErrorBoundary fallback={(err) => (
          <Section title="Impact Analysis" defaultOpen={true}>
            <div style={{ color: colors.textMuted, fontSize: 11 }}>
              Impact analysis temporarily unavailable. {err?.message || ''}
            </div>
          </Section>
        )}>
          <Section title="Impact Analysis" defaultOpen={true}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.sm, fontSize: 11 }}>
              {!selectedNodeId && !selectedHeadline && !impact && !apiImpact && !apiImpactLoading && (
                <div style={{ color: colors.textMuted, fontSize: 11, fontStyle: 'italic' }}>
                  Select a node from the table, or a news event below, to see impact metrics and nearest-port rerouting analysis.
                </div>
              )}
              {selectedNode && (
                <div style={{ padding: '6px 8px', borderRadius: radii.sm, background: colors.surfaceAlt, border: `1px solid ${colors.border}` }}>
                  <div style={{ fontWeight: 600, color: colors.textPrimary }}>{selectedNode.label || selectedNode.id}</div>
                  <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginTop: 2 }}>{selectedNode.id}</div>
                  <button
                    type="button"
                    onClick={() => { setSelectedNodeId(null); setApiImpact(null); }}
                    style={{ marginTop: 8, minHeight: touchTarget.minHeight, padding: '8px 12px', fontSize: 12, borderRadius: radii.sm, background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textSecondary, cursor: 'pointer' }}
                  >
                    Clear selection
                  </button>
                </div>
              )}
              {impact && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: colors.textSecondary }}>Degree (connections)</span>
                    <span style={{ fontFamily: fonts.mono, color: colors.textPrimary }}>{impact.degree}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: colors.textSecondary }}>Connectivity percentile</span>
                    <span style={{ fontFamily: fonts.mono, color: colors.textPrimary }}>{impact.percentile}%</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: colors.textSecondary }}>Avg edge distance</span>
                    <span style={{ fontFamily: fonts.mono, color: colors.textPrimary }}>{impact.avgDistance} km</span>
                  </div>
                  {impact.wouldIsolate.length > 0 && (
                    <div style={{ padding: '4px 8px', borderRadius: radii.sm, background: colors.failBg, color: colors.fail, fontSize: 10 }}>
                      Removal would isolate {impact.wouldIsolate.length} node(s): {impact.wouldIsolate.map((n) => n.label || n.id).join(', ')}
                    </div>
                  )}
                </>
              )}
              {apiImpactLoading && (
                <div style={{ fontSize: 10, color: colors.textMuted }}>Downstream impact...</div>
              )}
              {apiImpact && !apiImpactLoading && (
                <div style={{ paddingTop: 6, borderTop: `1px solid ${colors.border}` }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: colors.accent, marginBottom: 4 }}>Downstream impact (failure propagation)</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: colors.textSecondary }}>Nodes affected</span>
                    <span style={{ fontFamily: fonts.mono, color: colors.textPrimary }}>{apiImpact.total_impact}</span>
                  </div>
                  {apiImpact.impact_by_depth && Object.keys(apiImpact.impact_by_depth).length > 0 && (
                    <div style={{ marginTop: 4 }}>
                      {Object.entries(apiImpact.impact_by_depth)
                        .sort(([a], [b]) => Number(a) - Number(b))
                        .slice(0, 5)
                        .map(([depth, nodeIds]) => {
                          const labels = nodeIds.map((nid) => {
                            const n = allNodes.find((x) => x.id === nid);
                            return n?.label || nid;
                          });
                          return (
                            <div key={depth} style={{ marginTop: 2, fontSize: 10, color: colors.textMuted }}>
                              <span style={{ fontFamily: fonts.mono, color: colors.textSecondary }}>Depth {depth}:</span>{' '}
                              {labels.slice(0, 5).join(', ')}{labels.length > 5 ? ` +${labels.length - 5}` : ''}
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
              <div style={{ paddingTop: 6, borderTop: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: colors.accent, marginBottom: 6 }}>
                  News events - click to analyze port network and rerouting impact
                </div>
                {headlinesLoading ? (
                  <div style={{ color: colors.textMuted, fontSize: 11 }}>Loading news...</div>
                ) : headlinesError ? (
                  <div style={{ color: colors.warn, fontSize: 11 }}>{headlinesError}</div>
                ) : (headlines || []).length === 0 ? (
                  <div style={{ color: colors.textMuted, fontSize: 11 }}>No headlines available.</div>
                ) : (
                  <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(headlines || []).slice(0, 30).map((h, i) => {
                      const isSelected = selectedHeadline && (selectedHeadline.id === h.id || selectedHeadline.link === h.link);
                      return (
                        <div
                          key={h.id || h.link || i}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedHeadline(isSelected ? null : h)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedHeadline(isSelected ? null : h); } }}
                          style={{
                            display: 'block',
                            fontSize: 11,
                            color: isSelected ? colors.accent : colors.textSecondary,
                            fontWeight: isSelected ? 600 : 400,
                            lineHeight: 1.35,
                            borderBottom: `1px solid ${colors.border}`,
                            paddingBottom: 4,
                            cursor: 'pointer',
                            background: isSelected ? colors.primaryMuted : undefined,
                            borderRadius: radii.sm,
                            padding: isSelected ? 6 : 0,
                            border: isSelected ? `1px solid ${colors.accent}44` : undefined,
                          }}
                        >
                          {(h.title || h.description || 'Untitled').slice(0, 120)}
                          {(h.title || h.description || '').length > 120 ? '...' : ''}
                          {h.link && (
                            <a
                              href={h.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{ marginLeft: 6, fontSize: 10, opacity: 0.8 }}
                            >
                              ↗
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedHeadline && (
                <div style={{ paddingTop: 8, borderTop: `1px solid ${colors.border}` }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: colors.accent, marginBottom: 6 }}>
                    Rerouting impact - ports near event
                  </div>
                  {!portNetwork ? (
                    <div style={{ fontSize: 11, color: colors.textMuted }}>
                      No coordinates for this event. Select a news item with a known location.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
                      <div style={{ color: colors.textSecondary }}>
                        {portNetwork.ports.length} ports within 2000 km · {portNetwork.portEdges.length} shipping links
                      </div>
                      <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                        {portNetwork.ports.slice(0, 15).map((p) => {
                          const dist = portNetwork.distances.get(p.id);
                          const degree = portNetwork.portEdges.filter((e) => e.from === p.id || e.to === p.id).length;
                          return (
                            <div
                              key={p.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '4px 8px',
                                borderRadius: radii.sm,
                                background: colors.surfaceAlt,
                                border: `1px solid ${colors.border}`,
                                cursor: 'pointer',
                              }}
                              onClick={() => setSelectedNodeId(p.id)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedNodeId(p.id); } }}
                            >
                              <span style={{ fontWeight: 500, color: colors.textPrimary }}>{p.label || p.id}</span>
                              <span style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>
                                {dist != null ? `${Math.round(dist)} km` : ''} · {degree} links
                              </span>
                            </div>
                          );
                        })}
                        {portNetwork.ports.length > 15 && (
                          <div style={{ fontSize: 10, color: colors.textMuted }}>
                            +{portNetwork.ports.length - 15} more ports - select a port above for full impact
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedHeadline(null)}
                        style={{
                          fontSize: 12,
                          minHeight: touchTarget.minHeight,
                          padding: '10px 12px',
                          borderRadius: radii.sm,
                          border: `1px solid ${colors.border}`,
                          background: colors.surface,
                          color: colors.textMuted,
                          cursor: 'pointer',
                          alignSelf: 'flex-start',
                        }}
                      >
                        Clear event selection
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Section>
        </ErrorBoundary>
      </div>
    </div>
  );
}
