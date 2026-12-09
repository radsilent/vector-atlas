/**
 * Experimental OSINT Map Page — ClimateViewer-style panels + Cesium 2D/3D map.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Map2D3D from '../components/Map2D3D.jsx';
import MapPopup from '../components/MapPopup.jsx';
import MapTooltip from '../components/MapTooltip.jsx';
import MapLegend from '../components/MapLegend.jsx';
import ViewModeToggle from '../components/ViewModeToggle.jsx';
import ImageryLayerToggle from '../components/ImageryLayerToggle.jsx';
import MapListItem from '../components/MapListItem.jsx';
import Section from '../components/Section.jsx';
import Button from '../components/primitives/Button.jsx';
import Input from '../components/primitives/Input.jsx';
import EarthMonitor from '../components/EarthMonitor.jsx';
import InstructionsPanel from '../components/InstructionsPanel.jsx';
import { useIsMobile } from '../useIsMobile.js';
import { buildShareUrl, parseShareUrl } from '../utils/shareUrl.js';
import {
  LAYER_CONFIG, GROUPS, LAYER_MAP,
  defaultEnabledLayers, defaultEnabledAILayers,
  AI_INFRASTRUCTURE_LAYERS, OVERLAY_COLORS,
} from '../layerRegistry.js';
import { fetchJsonWithRetry } from '../api/fetchWithRetry.js';
import { loadSubmarineCables } from '../api/submarineCables.js';
import { loadAIInfrastructureData } from '../api/aiInfrastructure.js';
import { fetchHeadlines } from '../api/feed.js';
import { fetchEvents } from '../api/events.js';
import { fetchACLED, fetchAIS, fetchOpenSky } from '../api/liveData.js';
import { fetchDisruptions } from '../api/disruptions.js';
import { getCoordinatesFromHeadline } from '../utils/geoLookup.js';
import { interleaveConflictsBySource, isConflictLikeFeature, normalizeConflictFeature } from '../utils/conflicts.js';
import { PLAYABLE_LIVE_CHANNELS, getYouTubeEmbedUrl, getChannelLivePageUrl } from '../data/liveChannels.js';
import { colors, fonts, spacing, radii, touchTarget } from '../theme.js';

const mapApiBase = import.meta.env.PROD ? '/api/v2-map' : '/v2/map';
const CONFLICT_PORT_RADIUS_KM = 300;
const CONFLICT_PORTS_PER_EVENT = 2;

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function MapPage({ onNavigateToDataExplorer }) {
  const [viewMode, setViewMode] = useState('3d');
  const [live, setLive] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [enabledLayers, setEnabledLayers] = useState(() => defaultEnabledLayers());
  const [enabledAILayers, setEnabledAILayers] = useState(() => defaultEnabledAILayers());
  const [showCables, setShowCables] = useState(true);
  const [showLiveEvents, setShowLiveEvents] = useState(true);
  const [showConflicts, setShowConflicts] = useState(true);
  const [showDisruptions, setShowDisruptions] = useState(true);
  const [showFlights, setShowFlights] = useState(false);
  const [showVessels, setShowVessels] = useState(false);
  const hasIonToken = Boolean(import.meta.env.VITE_CESIUM_ION_TOKEN && import.meta.env.VITE_CESIUM_ION_TOKEN.length > 10);
  const [imageryProviderId, setImageryProviderId] = useState(() => (hasIonToken ? 'satellite' : 'carto-light'));

  const [cableRoutes, setCableRoutes] = useState(null);
  const [cablesLoading, setCablesLoading] = useState(false);
  const [aiInfraData, setAIInfraData] = useState(null);
  const [liveEventsData, setLiveEventsData] = useState(null);
  const [headlines, setHeadlines] = useState([]);
  const [headlinesLoading, setHeadlinesLoading] = useState(false);
  const [headlinesError, setHeadlinesError] = useState(null);
  const [feedNewsSearch, setFeedNewsSearch] = useState('');
  const [conflictData, setConflictData] = useState(null);
  const [flightData, setFlightData] = useState(null);
  const [vesselData, setVesselData] = useState(null);
  const [rightTrayTab, setRightTrayTab] = useState('news');
  const [selectedLiveChannel, setSelectedLiveChannel] = useState(PLAYABLE_LIVE_CHANNELS[0]?.id || null);
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [hoveredEntity, setHoveredEntity] = useState(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });
  const mapRef = useRef(null);
  const conflictFeatures = conflictData?.features ?? [];

  const toggleLayer = (id) => setEnabledLayers((p) => ({ ...p, [id]: !p[id] }));
  const toggleAILayer = (id) => setEnabledAILayers((p) => ({ ...p, [id]: !p[id] }));
  const toggleGroup = (group) => {
    const ids = LAYER_CONFIG.filter((l) => l.group === group);
    const allOn = ids.every((l) => enabledLayers[l.id]);
    setEnabledLayers((p) => {
      const next = { ...p };
      ids.forEach((l) => { next[l.id] = !allOn; });
      return next;
    });
  };

  const [searchParams, setSearchParams] = useSearchParams();
  const urlAppliedRef = useRef(false);
  useEffect(() => {
    if (urlAppliedRef.current) return;
    const q = searchParams.toString();
    if (!q) return;
    urlAppliedRef.current = true;
    const parsed = parseShareUrl(q);
    setViewMode(parsed.viewMode);
    setShowCables(parsed.showCables);
    setShowLiveEvents(parsed.showLiveEvents);
    setShowConflicts(parsed.showConflicts);
    setShowFlights(parsed.showFlights);
    setShowVessels(parsed.showVessels);
    setShowDisruptions(parsed.showDisruptions !== false);
    if (parsed.layers) setEnabledLayers((p) => Object.fromEntries(LAYER_CONFIG.map((l) => [l.id, !!parsed.layers[l.id]])));
    if (parsed.aiLayers) setEnabledAILayers((p) => Object.fromEntries(AI_INFRASTRUCTURE_LAYERS.map((id) => [id, !!parsed.aiLayers[id]])));
  }, [searchParams]);

  const handleShare = useCallback(() => {
    const url = buildShareUrl({
      viewMode,
      showCables,
      showLiveEvents,
      showConflicts,
      showFlights,
      showVessels,
      showDisruptions,
      layers: enabledLayers,
      aiLayers: enabledAILayers,
    });
    const q = url.split('?')[1];
    if (q) setSearchParams(new URLSearchParams(q));
    navigator.clipboard?.writeText(url).catch(() => {});
  }, [viewMode, showCables, showLiveEvents, showConflicts, showFlights, showVessels, showDisruptions, enabledLayers, enabledAILayers, setSearchParams]);

  const activeMapCount = useMemo(() => {
    let n = 0;
    if (showCables) n++;
    if (showLiveEvents) n++;
    if (showConflicts) n++;
    if (showDisruptions) n++;
    if (showFlights) n++;
    if (showVessels) n++;
    Object.values(enabledLayers).forEach((v) => { if (v) n++; });
    Object.values(enabledAILayers).forEach((v) => { if (v) n++; });
    return n;
  }, [showCables, showLiveEvents, showConflicts, showDisruptions, showFlights, showVessels, enabledLayers, enabledAILayers]);

  const clearAllMaps = useCallback(() => {
    setShowCables(false);
    setShowLiveEvents(false);
    setShowConflicts(false);
    setShowDisruptions(false);
    setShowFlights(false);
    setShowVessels(false);
    setEnabledLayers(Object.fromEntries(LAYER_CONFIG.map((l) => [l.id, false])));
    setEnabledAILayers(Object.fromEntries(AI_INFRASTRUCTURE_LAYERS.map((id) => [id, false])));
  }, []);

  const handleEntityClick = useCallback((entity) => {
    setSelectedEntity(entity);
  }, []);

  const handleEntityHover = useCallback((entity, screenPos) => {
    setHoveredEntity(entity);
    setTooltipPosition(screenPos || { x: 0, y: 0 });
  }, []);

  const handleFlyToPoint = useCallback((lon, lat) => {
    mapRef.current?.flyToPoint?.(lon, lat);
  }, []);

  const allNodes = useMemo(() => (Array.isArray(live?.nodes) ? live.nodes : []), [live]);
  const allEdges = useMemo(() => (Array.isArray(live?.edges) ? live.edges : []), [live]);
  const filteredNodes = useMemo(() =>
    allNodes.filter((n) => enabledLayers[n.kind] !== false),
  [allNodes, enabledLayers]);
  const nodeById = useMemo(() => {
    const m = new Map();
    for (const n of filteredNodes) m.set(n.id, n);
    return m;
  }, [filteredNodes]);
  const filteredEdges = useMemo(() =>
    allEdges.filter((e) => nodeById.has(e.from) && nodeById.has(e.to)),
  [allEdges, nodeById]);
  const landingPointNodes = useMemo(() =>
    allNodes.filter((n) => n?.kind === 'landing_point' && Number.isFinite(n?.lon) && Number.isFinite(n?.lat)),
  [allNodes]);
  const portNodes = useMemo(() =>
    allNodes.filter((n) => n?.kind === 'port' && Number.isFinite(n?.lon) && Number.isFinite(n?.lat)),
  [allNodes]);

  const newsEventsGeoJSON = useMemo(() => {
    const features = [];
    (headlines || []).forEach((h, i) => {
      const coords = getCoordinatesFromHeadline(h);
      if (!coords) return;
      features.push({
        type: 'Feature',
        id: `news-${i}`,
        geometry: { type: 'Point', coordinates: coords },
        properties: { label: (h?.title || '').slice(0, 80), title: h.title, link: h.link, source: h.source, pubDate: h.pubDate, event_date: h.event_date },
      });
    });
    return { type: 'FeatureCollection', features };
  }, [headlines]);

  const getLayerExtent = useCallback((layerId) => {
    const pad = 1.5;
    let minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
    const expand = (lon, lat) => {
      if (Number.isFinite(lon) && Number.isFinite(lat)) {
        minLon = Math.min(minLon, lon);
        maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      }
    };
    if (layerId === 'live_events' && liveEventsData?.features?.length) {
      liveEventsData.features.forEach((f) => {
        const c = f?.geometry?.coordinates;
        if (Array.isArray(c) && c.length >= 2) expand(c[0], c[1]);
      });
    } else if (layerId === 'conflict' && conflictFeatures?.length) {
      conflictFeatures.forEach((f) => {
        const c = f?.geometry?.coordinates;
        if (Array.isArray(c) && c.length >= 2) expand(c[0], c[1]);
      });
    } else if (layerId === 'disruption' && newsEventsGeoJSON?.features?.length) {
      newsEventsGeoJSON.features.forEach((f) => {
        const c = f?.geometry?.coordinates;
        if (Array.isArray(c) && c.length >= 2) expand(c[0], c[1]);
      });
    } else if (layerId === 'flight' && flightData?.features?.length) {
      flightData.features.forEach((f) => {
        const c = f?.geometry?.coordinates;
        if (Array.isArray(c) && c.length >= 2) expand(c[0], c[1]);
      });
    } else if (layerId === 'vessel' && vesselData?.features?.length) {
      vesselData.features.forEach((f) => {
        const c = f?.geometry?.coordinates;
        if (Array.isArray(c) && c.length >= 2) expand(c[0], c[1]);
      });
    } else if (layerId === 'submarine_cables' && cableRoutes?.features?.length) {
      cableRoutes.features.forEach((f) => {
        const coords = f?.geometry?.coordinates;
        if (!Array.isArray(coords)) return;
        const flat = f?.geometry?.type === 'MultiLineString'
          ? coords.flat()
          : coords;
        flat.forEach((pt) => {
          const lon = Array.isArray(pt) ? pt[0] : pt;
          const lat = Array.isArray(pt) ? pt[1] : pt;
          expand(lon, lat);
        });
      });
    } else if (LAYER_CONFIG.some((l) => l.id === layerId)) {
      filteredNodes.filter((n) => n.kind === layerId).forEach((n) => expand(n.lon, n.lat));
    } else if (AI_INFRASTRUCTURE_LAYERS.includes(layerId)) {
      const keyMap = { supercomputer: 'supercomputers', ai_startup: 'aiStartupHubs', semiconductor_fab: 'semiconductorFabs', datacenter: 'datacenters' };
      const fc = aiInfraData?.[keyMap[layerId]];
      fc?.features?.forEach((f) => {
        const c = f?.geometry?.coordinates;
        if (Array.isArray(c) && c.length >= 2) expand(c[0], c[1]);
      });
    }
    if (minLon > maxLon || minLat > maxLat) return null;
    const w = Math.max(2, (maxLon - minLon) * pad) || 2;
    const h = Math.max(2, (maxLat - minLat) * pad) || 2;
    const cLon = (minLon + maxLon) / 2;
    const cLat = (minLat + maxLat) / 2;
    return [cLon - w / 2, cLat - h / 2, cLon + w / 2, cLat + h / 2];
  }, [liveEventsData, conflictFeatures, newsEventsGeoJSON, flightData, vesselData, cableRoutes, filteredNodes, aiInfraData]);

  const flyToLayer = useCallback((layerId) => {
    const rect = getLayerExtent(layerId);
    if (rect && mapRef.current) {
      mapRef.current.flyToExtent(rect[0], rect[1], rect[2], rect[3]);
    } else {
      mapRef.current?.flyToPoint?.(0, 20, 20_000_000);
    }
  }, [getLayerExtent]);

  // Fetch lens (infrastructure nodes + edges)
  const fetchLens = useCallback(() => {
    setLoading(true);
    setError(null);
    const layers = LAYER_CONFIG.filter((l) => l.group !== 'AI').map((l) => l.id);
    fetchJsonWithRetry(`${mapApiBase}/lenses/live`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tenant_id: 't1', source_id: 'ui', bbox: [-180, -85, 180, 85],
        max_nodes: 2500, max_edges: 4000, max_km: 150,
        layers,
      }),
    })
      .then((data) => {
        setLive(data);
        setError(null);
      })
      .catch((e) => {
        setError(e?.message || 'Lens fetch failed');
        setLive(null);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchLens(); }, [fetchLens]);

  // Cables
  useEffect(() => {
    setCablesLoading(true);
    loadSubmarineCables()
      .then((d) => setCableRoutes(d?.routes || null))
      .finally(() => setCablesLoading(false));
  }, []);

  // AI infrastructure (sync)
  useEffect(() => {
    setAIInfraData(loadAIInfrastructureData());
  }, []);

  // Live events (earthquakes, disasters)
  useEffect(() => {
    fetchEvents({ period: 'day' })
      .then((d) => {
        const fc = d?.type === 'FeatureCollection' ? d : (d?.features ? { type: 'FeatureCollection', features: d.features } : { type: 'FeatureCollection', features: [] });
        setLiveEventsData(fc);
      })
      .catch(() => setLiveEventsData({ type: 'FeatureCollection', features: [] }));
  }, []);

  // Headlines
  const loadHeadlines = useCallback(() => {
    setHeadlinesLoading(true);
    setHeadlinesError(null);
    fetchHeadlines({ category: 'all', limit: 3000, timeRange: 'all' })
      .then((d) => setHeadlines(d?.headlines || []))
      .catch((err) => {
        setHeadlines([]);
        setHeadlinesError(err?.message || 'News feed unavailable');
      })
      .finally(() => setHeadlinesLoading(false));
  }, []);
  useEffect(() => { loadHeadlines(); }, [loadHeadlines]);

  // Conflicts (ACLED + Supabase UCDP disruptions with battle deaths)
  useEffect(() => {
    Promise.allSettled([
      fetchACLED({ days: 30 }),
      fetchDisruptions().catch(() => ({ type: 'FeatureCollection', features: [] })),
    ]).then(([acledRes, disruptionsRes]) => {
      const acled = acledRes.status === 'fulfilled' ? acledRes.value : null;
      const disruptions = disruptionsRes.status === 'fulfilled' ? disruptionsRes.value : null;
      const acledFeatures = acled?.features ?? [];
      const conflictDisruptions = (disruptions?.features ?? [])
        .filter(isConflictLikeFeature)
        .map((f) => normalizeConflictFeature(f, 'Disruptions'));
      setConflictData({
        type: 'FeatureCollection',
        features: interleaveConflictsBySource([...acledFeatures, ...conflictDisruptions]),
        error: acled?.error,
      });
    });
  }, []);

  useEffect(() => {
    fetchOpenSky().then((d) => setFlightData(d));
    fetchAIS().then((d) => setVesselData(d));
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      fetchOpenSky().then((d) => setFlightData(d));
    }, 120000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      fetchAIS().then((d) => setVesselData(d));
    }, 60000);
    return () => window.clearInterval(intervalId);
  }, []);

  const filteredHeadlines = useMemo(() => {
    const q = feedNewsSearch.trim().toLowerCase();
    if (!q) return headlines;
    return (headlines || []).filter((h) => {
      const combined = [
        h?.title,
        h?.description,
        h?.source,
        h?.category,
      ].filter(Boolean).join(' ').toLowerCase();
      return combined.includes(q);
    });
  }, [headlines, feedNewsSearch]);

  const byKind = useMemo(() => {
    const acc = {};
    for (const n of allNodes) acc[n.kind || 'unknown'] = (acc[n.kind || 'unknown'] || 0) + 1;
    return acc;
  }, [allNodes]);

  const conflictFc = { type: 'FeatureCollection', features: conflictFeatures };
  const conflictPortsData = useMemo(() => {
    if (!conflictFeatures.length || !portNodes.length) return { type: 'FeatureCollection', features: [] };
    const nearestPorts = new Map();
    for (const feature of conflictFeatures) {
      const lon = Number(feature?.geometry?.coordinates?.[0]);
      const lat = Number(feature?.geometry?.coordinates?.[1]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      const nearby = portNodes
        .map((port) => ({
          port,
          distanceKm: haversineKm(lat, lon, port.lat, port.lon),
        }))
        .filter((entry) => entry.distanceKm <= CONFLICT_PORT_RADIUS_KM)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, CONFLICT_PORTS_PER_EVENT);
      for (const { port, distanceKm } of nearby) {
        const existing = nearestPorts.get(port.id);
        if (!existing) {
          nearestPorts.set(port.id, { port, distanceKm, relatedConflictCount: 1 });
          continue;
        }
        existing.distanceKm = Math.min(existing.distanceKm, distanceKm);
        existing.relatedConflictCount += 1;
      }
    }
    return {
      type: 'FeatureCollection',
      features: Array.from(nearestPorts.values()).map(({ port, distanceKm, relatedConflictCount }) => ({
        type: 'Feature',
        id: `conflict-port-${port.id}`,
        geometry: { type: 'Point', coordinates: [port.lon, port.lat] },
        properties: {
          kind: 'port',
          label: `${port.label || 'Port'} · ${Math.round(distanceKm)} km from conflict event`,
          port_label: port.label || 'Port',
          country: port.country || '',
          distance_km: Math.round(distanceKm * 10) / 10,
          related_conflict_count: relatedConflictCount,
          source: 'Derived from ports near conflict events',
        },
      })),
    };
  }, [conflictFeatures, portNodes]);

  const isMobile = useIsMobile();
  return (
    <div style={{
      flex: 1,
      minHeight: 0,
      display: 'flex',
      flexDirection: isMobile ? 'column' : 'row',
      overflowX: 'hidden',
      overflowY: isMobile ? 'auto' : 'hidden',
      WebkitOverflowScrolling: isMobile ? 'touch' : undefined,
    }}>
      {/* LEFT PANEL */}
      <div style={{
        width: isMobile ? '100%' : 'clamp(280px, 20vw, 340px)',
        flexShrink: 0,
        padding: 12,
        borderRight: isMobile ? 'none' : `1px solid ${colors.border}`,
        borderTop: isMobile ? `1px solid ${colors.border}` : 'none',
        overflowY: isMobile ? 'visible' : 'auto',
        fontSize: 12,
        background: colors.surface,
        order: isMobile ? 3 : 0,
      }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: colors.textPrimary }}>MAP LIST</div>

        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: colors.textMuted }}>Active Maps</span>
          <span style={{ fontFamily: fonts.mono, fontSize: 10, fontWeight: 600, color: colors.accent }}>{activeMapCount}</span>
          <Button variant="secondary" size="sm" onClick={clearAllMaps} aria-label="Clear all maps" style={{ marginLeft: 'auto' }}>Clear Maps</Button>
        </div>
        <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Button onClick={handleShare} aria-label="Copy share link to clipboard" style={{ flex: 1, minWidth: 60 }}>Share</Button>
        </div>
        <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: colors.textMuted }}>Status</span>
          <span style={{ fontFamily: fonts.mono, fontSize: 10, color: loading ? colors.pending : colors.pass }}>
            {loading ? '… Loading' : `${filteredNodes.length} nodes · ${filteredEdges.length} edges`}
          </span>
        </div>
        {error && <div style={{ fontSize: 10, color: colors.fail, marginTop: 6 }}>{error}</div>}
        <Button onClick={fetchLens} loading={loading} aria-label="Refresh infrastructure data" style={{ marginTop: 8 }}>
          Refresh data
        </Button>

        <p style={{ fontSize: 10, color: colors.textMuted, marginTop: 10, marginBottom: 0, lineHeight: 1.4 }}>
          Adding additional map layers may increase rendering and loading time. Beta version.
        </p>

        <Section title="Alerts & Live" defaultOpen>
          <MapListItem cfg={{ id: 'live_events', label: 'Earthquakes & Disasters', color: '#a371f7', source: 'USGS/GDACS' }} enabled={showLiveEvents} count={liveEventsData?.features?.length ?? 0} onToggle={() => setShowLiveEvents((p) => !p)} onFocus={flyToLayer} />
          <MapListItem cfg={{ id: 'conflict', label: 'Conflicts (Multi-source)', color: '#f85149', source: 'ACLED + supplemental feeds' }} enabled={showConflicts} count={conflictFeatures.length} onToggle={() => setShowConflicts((p) => !p)} error={conflictData?.error} onFocus={flyToLayer} />
          <MapListItem cfg={{ id: 'disruption', label: 'News events', color: '#58a6ff', source: 'Feed' }} enabled={showDisruptions} count={headlines?.length ?? 0} onToggle={() => setShowDisruptions((p) => !p)} onFocus={flyToLayer} />
          <MapListItem cfg={LAYER_MAP.flight} enabled={showFlights} count={flightData?.features?.length ?? 0} onToggle={() => setShowFlights((p) => !p)} error={flightData?.error} onFocus={flyToLayer} />
          <MapListItem cfg={LAYER_MAP.vessel} enabled={showVessels} count={vesselData?.features?.length ?? 0} onToggle={() => setShowVessels((p) => !p)} error={vesselData?.error} onFocus={flyToLayer} />
        </Section>

        <Section title="Infrastructure" defaultOpen>
          {GROUPS.filter((g) => g !== 'AI' && g !== 'Live').map((group) => (
            <div key={group} style={{ marginTop: 8 }}>
              <button
                type="button"
                onClick={() => toggleGroup(group)}
                aria-label={`Toggle ${group} layer group`}
                style={{
                  fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: colors.textMuted,
                  cursor: 'pointer', marginBottom: 6, minHeight: touchTarget.minHeight, padding: '6px 0',
                  background: 'none', border: 'none', fontFamily: 'inherit', textAlign: 'left', width: '100%',
                }}
              >
                {group}
              </button>
              {LAYER_CONFIG.filter((l) => l.group === group).map((cfg) => (
                <MapListItem key={cfg.id} cfg={cfg} enabled={enabledLayers[cfg.id]} count={byKind[cfg.id] ?? 0} onToggle={toggleLayer} onFocus={flyToLayer} />
              ))}
              {group === 'Network' && (
                <MapListItem cfg={{ id: 'submarine_cables', label: 'Submarine Cables', color: '#a371f7', source: 'TeleGeography' }} enabled={showCables} count={cablesLoading ? undefined : cableRoutes?.features?.length ?? 0} onToggle={() => setShowCables((p) => !p)} onFocus={flyToLayer} />
              )}
            </div>
          ))}
        </Section>

        <Section title="AI Infrastructure" defaultOpen={false}>
          {AI_INFRASTRUCTURE_LAYERS.map((id) => {
            const cfg = LAYER_MAP[id] || { id, label: id, color: '#9933ff' };
            const keyMap = { supercomputer: 'supercomputers', ai_startup: 'aiStartupHubs', semiconductor_fab: 'semiconductorFabs', datacenter: 'datacenters' };
            const count = aiInfraData?.[keyMap[id]]?.features?.length ?? 0;
            return <MapListItem key={id} cfg={cfg} enabled={enabledAILayers[id]} count={count} onToggle={toggleAILayer} onFocus={flyToLayer} />;
          })}
        </Section>

        <EarthMonitor compact />
        <InstructionsPanel compact />
      </div>

      {/* MAP */}
      <div style={{
        flex: isMobile ? '0 0 auto' : 1,
        position: 'relative',
        minWidth: 0,
        minHeight: isMobile ? 360 : 0,
        height: isMobile ? 'clamp(360px, 54vh, 640px)' : '100%',
        order: isMobile ? 1 : 0,
      }}>
        <div style={{ position: 'absolute', top: 12, right: isMobile ? 12 : 156, zIndex: 1000, display: 'flex', gap: 8, alignItems: 'center' }}>
          <ImageryLayerToggle value={imageryProviderId} onChange={setImageryProviderId} hasIonToken={hasIonToken} />
          <ViewModeToggle viewMode={viewMode} onToggle={setViewMode} embedded />
        </div>
        <Map2D3D
          ref={mapRef}
          viewMode={viewMode}
          nodes={filteredNodes}
          landingPoints={landingPointNodes}
          edges={filteredEdges}
          cableRoutes={showCables ? cableRoutes : null}
          liveEventsData={showLiveEvents ? liveEventsData : null}
          conflictData={showConflicts ? conflictFc : null}
          conflictPortsData={showConflicts ? conflictPortsData : null}
          flightData={showFlights ? flightData : null}
          vesselData={showVessels ? vesselData : null}
          newsEventsData={showDisruptions ? newsEventsGeoJSON : null}
          aiInfraData={aiInfraData}
          enabledLayers={enabledLayers}
          enabledAILayers={enabledAILayers}
          showCables={showCables}
          showLiveEvents={showLiveEvents}
          showConflicts={showConflicts}
          showFlights={showFlights}
          showVessels={showVessels}
          showDisruptions={showDisruptions}
          imageryProviderId={imageryProviderId}
          loadingCategories={{
            infrastructure: loading,
            cables: showCables && cablesLoading,
            news: headlinesLoading,
          }}
          onEntityClick={handleEntityClick}
          onEntityHover={handleEntityHover}
          selectedEntityId={selectedEntity?.entityId}
        />
        {selectedEntity && (
          <MapPopup
            entity={selectedEntity}
            position={selectedEntity.screenPosition || { x: 16, y: 16 }}
            onClose={() => setSelectedEntity(null)}
            onFlyTo={handleFlyToPoint}
          />
        )}
        <MapTooltip
          entity={hoveredEntity}
          position={tooltipPosition}
          visible={!!hoveredEntity && !selectedEntity}
        />
        <MapLegend
          items={[
            { id: 'submarine_cables', label: 'Submarine Cables', color: OVERLAY_COLORS.submarine_cables, type: 'line', enabled: showCables },
            { id: 'live_events', label: 'Earthquakes & Disasters', color: OVERLAY_COLORS.live_events, enabled: showLiveEvents },
            { id: 'conflict', label: 'Conflicts (Multi-source)', color: '#dc2626', enabled: showConflicts },
            { id: 'conflict_port', label: 'Ports near conflicts', color: '#f59e0b', enabled: showConflicts && conflictPortsData?.features?.length > 0 },
            { id: 'news', label: 'News events', color: '#0ea5e9', enabled: showDisruptions },
            { id: 'flight', label: 'Live Flights', color: '#0ea5e9', enabled: showFlights },
            { id: 'vessel', label: 'Vessels (AIS)', color: '#0d9488', enabled: showVessels },
            ...LAYER_CONFIG.filter((l) => enabledLayers[l.id]).map((l) => ({ id: l.id, label: l.label, color: l.color, enabled: true })),
            ...AI_INFRASTRUCTURE_LAYERS.filter((aiId) => enabledAILayers[aiId]).map((aiId) => {
              const cfg = LAYER_MAP[aiId] || { id: aiId, label: aiId, color: '#9933ff' };
              return { id: `ai-${aiId}`, label: cfg.label, color: cfg.color, enabled: true };
            }),
          ]}
          compact={isMobile}
        />
      </div>

      {/* RIGHT PANEL — expanded live news */}
      <div style={{
        width: isMobile ? '100%' : 'clamp(380px, 30vw, 560px)',
        maxWidth: '100%',
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        padding: spacing.sm,
        borderLeft: isMobile ? 'none' : `1px solid ${colors.border}`,
        borderTop: isMobile ? `1px solid ${colors.border}` : 'none',
        height: isMobile ? 'min(56vh, 720px)' : '100%',
        overflow: 'hidden',
        order: isMobile ? 2 : 0,
        background: colors.surface,
      }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexShrink: 0 }}>
          {[
            { id: 'news', label: `News (${filteredHeadlines.length})` },
            { id: 'video', label: 'Video Feeds' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRightTrayTab(tab.id)}
              style={{
                flex: 1,
                minHeight: touchTarget.minHeight,
                padding: '12px 14px',
                fontSize: 13,
                fontWeight: 600,
                color: rightTrayTab === tab.id ? colors.textPrimary : colors.textMuted,
                background: rightTrayTab === tab.id ? colors.surfaceAlt : 'transparent',
                border: `1px solid ${rightTrayTab === tab.id ? colors.border : 'transparent'}`,
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {rightTrayTab === 'news' ? (
        <Section title="Live News">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: colors.textPrimary }}>
                Live news and mapped news events
              </div>
              <div style={{ fontSize: 10, color: colors.textMuted, marginTop: 2, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>{filteredHeadlines.length} visible · {headlines.length} total</span>
                {headlines.length > 0 && onNavigateToDataExplorer && (
                  <button
                    type="button"
                    onClick={onNavigateToDataExplorer}
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: colors.accent,
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 0,
                      textDecoration: 'underline',
                    }}
                  >
                    View all in Data Explorer
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={loadHeadlines}
              disabled={headlinesLoading}
              style={{
                minHeight: touchTarget.minHeight,
                minWidth: touchTarget.minWidth,
                padding: '10px 16px',
                fontSize: 12,
                border: `1px solid ${colors.border}`,
                borderRadius: radii.sm,
                background: colors.surfaceAlt,
                color: colors.textSecondary,
                cursor: headlinesLoading ? 'wait' : 'pointer',
              }}
            >
              {headlinesLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexDirection: isMobile ? 'column' : 'row' }}>
            <Input
              type="text"
              placeholder="Search live news"
              value={feedNewsSearch}
              onChange={(e) => setFeedNewsSearch(e.target.value)}
              aria-label="Search live news"
              style={{ flex: 1, minWidth: 0 }}
            />
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 14px',
              minHeight: touchTarget.minHeight,
              borderRadius: radii.sm,
              background: showDisruptions ? `${colors.accent}14` : colors.surfaceAlt,
              border: `1px solid ${showDisruptions ? `${colors.accent}44` : colors.border}`,
              color: showDisruptions ? colors.accent : colors.textMuted,
              fontSize: 10,
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}>
              Map overlay {showDisruptions ? 'ON' : 'OFF'}
            </div>
          </div>

          {headlinesLoading ? (
            <div style={{ fontSize: 11, color: colors.textMuted }}>Loading live news…</div>
          ) : headlinesError ? (
            <div style={{ fontSize: 11, color: colors.warn }}>{headlinesError}</div>
          ) : filteredHeadlines.length === 0 ? (
            <div style={{ fontSize: 11, color: colors.textMuted }}>
              {feedNewsSearch.trim() ? 'No news items match that search.' : 'No news items available.'}
            </div>
          ) : (
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 2 }}>
              {filteredHeadlines.map((h, i) => (
                <a
                  key={h.id || h.link || `${h.title || 'headline'}-${i}`}
                  href={h.link || '#'}
                  target={h.link ? '_blank' : undefined}
                  rel={h.link ? 'noopener noreferrer' : undefined}
                  style={{
                    display: 'block',
                    padding: '10px 12px',
                    borderRadius: radii.md,
                    background: colors.surfaceAlt,
                    border: `1px solid ${colors.border}`,
                    color: colors.textPrimary,
                    textDecoration: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.4 }}>
                        {h.title || h.description || 'Untitled'}
                      </div>
                      {h.description && (
                        <div style={{ fontSize: 10, color: colors.textSecondary, marginTop: 6, lineHeight: 1.45 }}>
                          {h.description}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, fontSize: 9, color: colors.textMuted }}>
                        {h.source && <span>{h.source}</span>}
                        {h.category && <span style={{ textTransform: 'capitalize' }}>{h.category}</span>}
                        {(h.pubDate || h.event_date || h.timestamp) && (
                          <span>
                            {new Date(h.pubDate || h.event_date || h.timestamp).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
                          </span>
                        )}
                      </div>
                    </div>
                    <span style={{
                      flexShrink: 0,
                      fontSize: 9,
                      fontWeight: 700,
                      color: colors.accent,
                      padding: '3px 6px',
                      borderRadius: 999,
                      background: `${colors.accent}12`,
                      border: `1px solid ${colors.accent}33`,
                    }}>
                      OPEN
                    </span>
                  </div>
                </a>
              ))}
            </div>
          )}
        </Section>
        ) : (
        <Section title="Live Video">
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: colors.textPrimary }}>
              Toggle live channel feeds in the right tray
            </div>
            <div style={{ fontSize: 10, color: colors.textMuted, marginTop: 2 }}>
              Select a channel to load the live stream.
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {PLAYABLE_LIVE_CHANNELS.map((channel) => (
              <button
                key={channel.id}
                type="button"
                onClick={() => setSelectedLiveChannel((current) => (current === channel.id ? null : channel.id))}
                style={{
                  fontSize: 12,
                  minHeight: touchTarget.minHeight,
                  minWidth: touchTarget.minWidth,
                  padding: '10px 14px',
                  borderRadius: radii.sm,
                  background: selectedLiveChannel === channel.id ? colors.accent : colors.surfaceAlt,
                  color: selectedLiveChannel === channel.id ? '#fff' : colors.textSecondary,
                  border: `1px solid ${selectedLiveChannel === channel.id ? colors.accent : colors.border}`,
                  cursor: 'pointer',
                }}
              >
                {channel.name}
              </button>
            ))}
          </div>

          {!selectedLiveChannel ? (
            <div style={{ fontSize: 11, color: colors.textMuted }}>
              Choose a channel above to show a video feed in this tray.
            </div>
          ) : (() => {
            const channel = PLAYABLE_LIVE_CHANNELS.find((entry) => entry.id === selectedLiveChannel);
            const embedUrl = channel ? getYouTubeEmbedUrl(channel) : null;
            const livePageUrl = channel ? getChannelLivePageUrl(channel) : null;
            if (!channel) return null;
            if (!embedUrl && livePageUrl) {
              return (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  minHeight: isMobile ? 220 : 320,
                  padding: 18,
                  textAlign: 'center',
                  borderRadius: radii.md,
                  background: colors.surfaceAlt,
                  border: `1px solid ${colors.border}`,
                }}>
                  <div style={{ fontSize: 12, color: colors.textSecondary }}>
                    {channel.name} does not allow embedded playback.
                  </div>
                  <a
                    href={livePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: 12,
                      padding: '8px 14px',
                      background: colors.accent,
                      color: '#fff',
                      borderRadius: radii.sm,
                      textDecoration: 'none',
                      fontWeight: 600,
                    }}
                  >
                    Watch on YouTube
                  </a>
                </div>
              );
            }
            if (!embedUrl) {
              return (
                <div style={{ fontSize: 11, color: colors.warn }}>
                  This channel is not currently available.
                </div>
              );
            }
            return (
              <div style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                minHeight: isMobile ? 220 : 280,
                borderRadius: radii.md,
                overflow: 'hidden',
                background: '#000',
                border: `1px solid ${colors.border}`,
              }}>
                <iframe
                  title={channel.name}
                  src={embedUrl}
                  style={{ width: '100%', height: '100%', border: 0 }}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope"
                  allowFullScreen
                />
                {livePageUrl && (
                  <a
                    href={livePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      position: 'absolute',
                      left: 10,
                      bottom: 10,
                      fontSize: 10,
                      color: 'rgba(255,255,255,0.88)',
                      textDecoration: 'none',
                      padding: '4px 6px',
                      borderRadius: radii.sm,
                      background: 'rgba(0,0,0,0.55)',
                    }}
                  >
                    Open on YouTube
                  </a>
                )}
              </div>
            );
          })()}
        </Section>
        )}
      </div>
    </div>
  );
}
