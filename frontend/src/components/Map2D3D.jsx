/**
 * Map2D3D — Cesium viewer with 2D/3D switch, nodes, edges, cables, events.
 * Supports click popups, hover tooltips, clustering, and flyTo.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { LAYER_MAP, EDGE_TYPE_MAP, OVERLAY_COLORS } from '../layerRegistry.js';
import { conflictPointsToRegions } from '../utils/conflictRegions.js';
import MapDebugOverlay from './MapDebugOverlay.jsx';

/** scaleByDistance for point entities — readable from globe to street level */
const POINT_SCALE = new Cesium.NearFarScalar(500_000, 1.2, 20_000_000, 0.6);
/** Events/disasters: larger scale at close zoom so dots stay visible when clusters break */
const EVENT_POINT_SCALE = new Cesium.NearFarScalar(100_000, 1.8, 15_000_000, 0.85);

const DEFAULT_CENTER = { longitude: 0, latitude: 0, height: 20_000_000 };
const NODE_COLORS = Object.fromEntries(
  Object.entries(LAYER_MAP).map(([id, cfg]) => [id, cfg.color])
);

/** Entity caps per layer — avoids freeze with large datasets. Event/data caps at 25k. */
const MAX_ENTITIES = {
  nodes: 8000,
  edges: 6000,
  cables: 500,
  liveEvents: 25_000,
  conflicts: 25_000,
  conflictRegions: 25,
  conflictPorts: 1000,
  flights: 2000,
  vessels: 2000,
  news: 25_000,
  aiPerLayer: 500,
};
const CESIUM_ION_TOKEN = import.meta.env.VITE_CESIUM_ION_TOKEN || '';
const CABLE_ENDPOINT_SNAP_KM = 175;
const DEFAULT_WORLD_RECTANGLE = Cesium.Rectangle.fromDegrees(-180, -70, 180, 85);
/**
 * Cesium World Terrain (Ion). Set `VITE_CESIUM_USE_WORLD_TERRAIN=false` to force ellipsoid only
 * (fixes JSON.parse / render crashes when Ion or terrain tiles return HTML or error bodies).
 * Still requires `VITE_CESIUM_ION_TOKEN` when enabled.
 */
const USE_WORLD_TERRAIN = import.meta.env.VITE_CESIUM_USE_WORLD_TERRAIN !== 'false';
const FLIGHT_ICON = svgIconDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#0ea5e9" d="M36 4c1.7 0 3 1.3 3 3v14.2l14 8.1c1.4.8 1.9 2.7 1.1 4.1-.5.9-1.5 1.5-2.6 1.5H39v9.6l7 4.2c1.4.8 1.9 2.7 1.1 4.1-.5.9-1.5 1.5-2.6 1.5H39V59c0 1.7-1.3 3-3 3s-3-1.3-3-3v-6.7h-5.5c-1.1 0-2.1-.6-2.6-1.5-.8-1.4-.3-3.3 1.1-4.1l7-4.2V34.9H12.5c-1.1 0-2.1-.6-2.6-1.5-.8-1.4-.3-3.3 1.1-4.1l14-8.1V7c0-1.7 1.3-3 3-3h8z"/></svg>',
);
const VESSEL_ICON = svgIconDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#0d9488" d="M32 4 48 28v18l-16 14L16 46V28L32 4zm0 11.2L23 29h18L32 15.2zm0 38.6 10-8.7V35H22v10.1L32 53.8z"/></svg>',
);
function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeLineStringCoordinates(coords) {
  if (!Array.isArray(coords)) return [];
  const segment = [];
  for (const point of coords) {
    const lon = Number(point?.[0]);
    const lat = Number(point?.[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    segment.push([lon, lat]);
  }
  return segment;
}

function getCableSegments(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'LineString') return [normalizeLineStringCoordinates(geometry.coordinates)];
  if (geometry.type === 'MultiLineString') {
    return geometry.coordinates.map((segment) => normalizeLineStringCoordinates(segment));
  }
  return [];
}

function snapCableSegment(segment, landingPoints) {
  if (segment.length < 2 || !landingPoints.length) return segment;
  const snapped = segment.map(([lon, lat]) => [lon, lat]);
  for (const index of [0, snapped.length - 1]) {
    const [lon, lat] = snapped[index];
    let nearest = null;
    let nearestDistance = Infinity;
    for (const landing of landingPoints) {
      const distance = haversineKm(lat, lon, landing.lat, landing.lon);
      if (distance < nearestDistance) {
        nearest = landing;
        nearestDistance = distance;
      }
    }
    if (nearest && nearestDistance <= CABLE_ENDPOINT_SNAP_KM) {
      snapped[index] = [nearest.lon, nearest.lat];
    }
  }
  return snapped;
}

function flattenDegreesArray(coords) {
  const positions = [];
  for (const [lon, lat] of coords) {
    positions.push(lon, lat);
  }
  return positions;
}

function svgIconDataUri(svg) {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/** Build HTML description for Cesium InfoBox from entity metadata */
function buildInfoBoxDescription(meta) {
  if (!meta) return '';
  const esc = (s) => (s == null || s === '' ? '' : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  const row = (label, value) => {
    if (value == null || value === '') return '';
    return `<tr><td style="padding:2px 8px 2px 0;color:#94a3b8">${esc(label)}</td><td style="padding:2px 0">${esc(String(value))}</td></tr>`;
  };
  const { type, data, layerLabel } = meta;
  const d = data || {};
  const p = d?.properties || {};
  let rows = '';
  if (type === 'node') rows = row('Kind', d.kind) + row('Country', d.country) + row('ID', d.id);
  else if (type === 'event') rows = row('Type', d.type || p.type) + row('Magnitude', d.mag ?? p.mag) + row('Source', d.source || p.source);
  else if (type === 'conflict') {
    const desc = d.notes || p.notes || d.title || p.title || d.label || p.label;
    const shortDesc = desc ? String(desc).slice(0, 160) + (String(desc).length > 160 ? '…' : '') : null;
    rows = row('Country', d.country || p.country) + row('Event type', d.event_type || p.event_type) + row('Fatalities', d.fatalities ?? p.fatalities) + row('Source', d.source || p.source || 'ACLED') + (shortDesc ? row('Description', shortDesc) : '');
  }
  else if (type === 'conflict-port') rows = row('Port', d.port_label || p.port_label) + row('Distance', d.distance_km != null ? `${d.distance_km} km` : (p.distance_km != null ? `${p.distance_km} km` : null));
  else if (type === 'news') rows = row('Source', d.source || p.source) + row('Title', (d.title || p.title || '').slice(0, 80));
  else if (type === 'flight') rows = row('Callsign', d.callsign || p.callsign) + row('Altitude', d.geo_altitude != null ? `${d.geo_altitude} m` : (p.geo_altitude != null ? `${p.geo_altitude} m` : null)) + row('Velocity', d.velocity != null ? `${Math.round(d.velocity)} km/h` : (p.velocity != null ? `${Math.round(p.velocity)} km/h` : null));
  else if (type === 'vessel') rows = row('Ship', d.shipname || p.shipname) + row('MMSI', d.mmsi || p.mmsi) + row('Speed', d.sog != null ? `${d.sog} kn` : (p.sog != null ? `${p.sog} kn` : null));
  else if (type === 'cable') rows = row('Cable', d.name || p.name || d.id) + row('Length', d.length_km != null ? `${d.length_km} km` : (p.length_km != null ? `${p.length_km} km` : null));
  else if (type === 'ai') rows = row('Type', layerLabel) + row('Location', d.country || p.country || p.location);
  if (!rows) return `<p style="margin:0;font-size:12px">${esc(layerLabel || '')}</p>`;
  return `<table style="font-size:12px;border-collapse:collapse"><tbody>${rows}</tbody></table>`;
}

/** Clamp lon/lat to valid WebGL-safe ranges. Avoids Cesium/WebGL NaN/Infinity errors. */
function clampCoord(lon, lat) {
  const lng = Number(lon);
  const latOut = Number(lat);
  if (!Number.isFinite(lng) || !Number.isFinite(latOut)) return null;
  return [
    Math.max(-180, Math.min(180, lng)),
    Math.max(-90, Math.min(90, latOut)),
  ];
}

/** Safe Cesium color from hex/css string. Falls back to default on invalid input to avoid WebGL crashes. */
function safeCesiumColor(hex, fallback = '#94a3b8') {
  const s = typeof hex === 'string' ? hex.trim() : '';
  if (!s || s.length < 4) return Cesium.Color.fromCssColorString(fallback);
  try {
    return Cesium.Color.fromCssColorString(s);
  } catch (_) {
    return Cesium.Color.fromCssColorString(fallback);
  }
}

/** Validate degrees array for Cesium.fromDegreesArray: even length >= 6, no NaN/Inf. */
function safeFromDegreesArray(positions) {
  if (!Array.isArray(positions) || positions.length < 6 || positions.length % 2 !== 0) return null;
  const out = [];
  for (let i = 0; i < positions.length; i += 2) {
    const lon = positions[i];
    const lat = positions[i + 1];
    const clamped = clampCoord(lon, lat);
    if (!clamped) return null;
    out.push(clamped[0], clamped[1]);
  }
  return out;
}

function normalizePolygonRing(coords) {
  if (!Array.isArray(coords)) return [];
  const ring = [];
  for (const point of coords) {
    const lon = Number(point?.[0]);
    const lat = Number(point?.[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    ring.push([lon, lat]);
  }
  if (ring.length < 4) return [];
  const [firstLon, firstLat] = ring[0];
  const [lastLon, lastLat] = ring[ring.length - 1];
  if (firstLon !== lastLon || firstLat !== lastLat) ring.push([firstLon, firstLat]);
  return ring;
}

function setCameraForMode(viewer, nextViewMode) {
  if (nextViewMode === '3d') {
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(DEFAULT_CENTER.longitude, DEFAULT_CENTER.latitude, DEFAULT_CENTER.height),
    });
    return;
  }

  // In 2D orthographic mode, setView(Rectangle) can mis-center. Use getRectangleCameraCoordinates
  // so the full globe is visible and properly centered.
  if (viewer.scene.mode === Cesium.SceneMode.SCENE2D) {
    const dest = viewer.camera.getRectangleCameraCoordinates(DEFAULT_WORLD_RECTANGLE);
    if (dest) {
      viewer.camera.setView({ destination: dest });
      return;
    }
  }
  viewer.camera.setView({ destination: DEFAULT_WORLD_RECTANGLE });
}

/** Cesium Ion asset IDs for Google Maps 2D Tiles (CCM content). See cesium.com/ion Asset Depot. */
const ION_ASSET_IDS = {
  /** Google Maps 2D Satellite with Labels — default Earth imagery */
  SATELLITE_WITH_LABELS: 3830183,
};

/**
 * Cesium Ion imagery — Google Maps satellite with labels (requires Ion token).
 * Asset 3830183 = Google Maps 2D Satellite with Labels.
 * Use fromAssetId() — do not call constructor directly; Ion provider loads async.
 * @see https://cesium.com/learn/cesiumjs/ref-doc/IonImageryProvider.html
 * @see https://cesium.com/blog/2025/10/02/introducing-google-maps-2d-tiles
 */
async function createIonImageryProvider(assetId = ION_ASSET_IDS.SATELLITE_WITH_LABELS) {
  return Cesium.IonImageryProvider.fromAssetId(assetId);
}

/**
 * Carto Light — CORS-enabled, no token. Fallback when Ion token is missing.
 * OSM tile server often blocks canvas/WebGL due to missing CORS headers.
 */
function createCartoLightImageryProvider() {
  return new Cesium.UrlTemplateImageryProvider({
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    credit: '© CARTO',
    maximumLevel: 19,
  });
}

/**
 * Create imagery provider with fallback chain: Ion → CARTO Light → CARTO Dark → OSM.
 * Never returns undefined — CARTO Light is the guaranteed baseline.
 * Returns Promise when using Ion (async).
 */
async function createDefaultImageryProvider() {
  if (CESIUM_ION_TOKEN && CESIUM_ION_TOKEN.length > 10) {
    try {
      return await createIonImageryProvider();
    } catch (e) {
      console.warn('[Cesium] Ion imagery failed, using CARTO:', e?.message || e);
    }
  }
  const providers = [
    () => createCartoLightImageryProvider(),
    () =>
      new Cesium.UrlTemplateImageryProvider({
        url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        credit: '© CARTO',
        maximumLevel: 19,
      }),
    () =>
      new Cesium.UrlTemplateImageryProvider({
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        credit: '© OpenStreetMap',
        maximumLevel: 19,
      }),
  ];
  for (const fn of providers) {
    try {
      return fn();
    } catch (_) {}
  }
  return createCartoLightImageryProvider();
}

/** Alias for createDefaultImageryProvider — used by some callers. */
function buildImageryConfig() {
  return createDefaultImageryProvider();
}

/** Imagery provider registry for layer toggle. Keys match imageryProviderId prop. */
const IMAGERY_PROVIDERS = {
  satellite: {
    label: 'Satellite',
    create: () => createIonImageryProvider(ION_ASSET_IDS.SATELLITE_WITH_LABELS),
    needsToken: true,
  },
  'carto-light': { label: 'Light', create: createCartoLightImageryProvider, needsToken: false },
  'carto-dark': {
    label: 'Dark',
    create: () =>
      new Cesium.UrlTemplateImageryProvider({
        url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        credit: '© CARTO',
        maximumLevel: 19,
      }),
    needsToken: false,
  },
  osm: {
    label: 'Streets',
    create: () =>
      new Cesium.UrlTemplateImageryProvider({
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        credit: '© OpenStreetMap',
        maximumLevel: 19,
      }),
    needsToken: false,
  },
};

async function createImageryProviderById(id) {
  const cfg = IMAGERY_PROVIDERS[id];
  if (!cfg) return null;
  if (cfg.needsToken && (!CESIUM_ION_TOKEN || CESIUM_ION_TOKEN.length < 10)) return null;
  try {
    const result = cfg.create();
    return result instanceof Promise ? await result : result;
  } catch (_) {
    return null;
  }
}

function isViewerUsable(viewer) {
  return Boolean(viewer && typeof viewer.isDestroyed === 'function' && !viewer.isDestroyed());
}

/** Returns true if the screen position is valid for scene.pick(). Avoids Cesium "normalized result is not a number" errors. */
function isValidPickPosition(canvas, position) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return false;
  if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return false;
  const x = Math.floor(position.x);
  const y = Math.floor(position.y);
  return x >= 0 && x < canvas.clientWidth && y >= 0 && y < canvas.clientHeight;
}

function requestRenderIfUsable(viewer) {
  if (!isViewerUsable(viewer)) return;
  try {
    viewer.scene.requestRender();
  } catch (_) {}
}

const Map2D3D = forwardRef(function Map2D3D({
  viewMode = '3d',
  nodes = [],
  landingPoints = [],
  edges = [],
  cableRoutes = null,
  liveEventsData = null,
  conflictData = null,
  conflictPortsData = null,
  flightData = null,
  vesselData = null,
  newsEventsData = null,
  aiInfraData = null,
  enabledLayers = {},
  enabledAILayers = {},
  showCables = true,
  showLiveEvents = true,
  showConflicts = true,
  showFlights = true,
  showVessels = true,
  showDisruptions = true,
  onEntityClick,
  onEntityHover,
  selectedEntityId,
  showDebug,
  imageryProviderId,
  onImageryChange,
  /** Optional: { infrastructure: true, cables: true, news: true, ... } — distinct loading messages per category */
  loadingCategories = {},
}, ref) {
  const containerRef = useRef(null);
  const viewerRef = useRef(null);
  const lastImageryProviderIdRef = useRef(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [imageryLoading, setImageryLoading] = useState(false);
  const [initError, setInitError] = useState(null);
  const [renderError, setRenderError] = useState(null);
  const onEntityClickRef = useRef(onEntityClick);
  const onEntityHoverRef = useRef(onEntityHover);
  const debugEnabled = showDebug ?? (import.meta.env?.VITE_MAP_DEBUG === '1' || import.meta.env?.VITE_MAP_DEBUG === 'true' || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === 'map'));
  useEffect(() => {
    onEntityClickRef.current = onEntityClick;
    onEntityHoverRef.current = onEntityHover;
  }, [onEntityClick, onEntityHover]);

  useImperativeHandle(ref, () => ({
    getViewer: () => viewerRef.current,
    flyToExtent(west, south, east, north) {
      const v = viewerRef.current;
      if (!isViewerUsable(v)) return;
      try {
        const rect = Cesium.Rectangle.fromDegrees(west, south, east, north);
        // In 2D orthographic mode, flyTo(Rectangle) centers incorrectly. Use getRectangleCameraCoordinates.
        if (v.scene.mode === Cesium.SceneMode.SCENE2D) {
          const dest = v.camera.getRectangleCameraCoordinates(rect);
          if (dest) {
            v.camera.flyTo({ destination: dest, duration: 1, convert: false });
          } else {
            v.camera.flyTo({ destination: rect, duration: 1 });
          }
        } else {
          v.camera.flyTo({ destination: rect, duration: 1 });
        }
      } catch (_) {}
    },
    flyToPoint(lon, lat, height = 50000) {
      const v = viewerRef.current;
      if (!isViewerUsable(v)) return;
      try {
        v.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, height), duration: 0.8 });
      } catch (_) {}
    },
  }), []);

  useEffect(() => {
    if (!containerRef.current) return;
    setInitError(null);
    setRenderError(null);
    Cesium.Ion.defaultAccessToken = CESIUM_ION_TOKEN;

    const useWorldTerrain = USE_WORLD_TERRAIN && CESIUM_ION_TOKEN && CESIUM_ION_TOKEN.length > 10;

    let viewer;
    let resizeObserver;
    let canvas;
    let onContextLost;
    let onContextRestored;
    let onRenderError;
    let cancelled = false;

    (async () => {
      let terrainProvider = new Cesium.EllipsoidTerrainProvider();
      if (useWorldTerrain) {
        try {
          const worldTp = await Cesium.createWorldTerrainAsync({ requestWaterMask: true, requestVertexNormals: true });
          const readyP = worldTp?.readyPromise;
          if (readyP && typeof readyP.then === 'function') {
            await readyP;
          }
          terrainProvider = worldTp;
        } catch (terrainErr) {
          console.warn('[Cesium] World terrain unavailable, using ellipsoid:', terrainErr?.message || terrainErr);
          terrainProvider = new Cesium.EllipsoidTerrainProvider();
        }
      }

      if (cancelled || !containerRef.current) return;

      // Always init with synchronous CARTO Light to avoid Ion race conditions.
      // The imagery switch effect applies satellite via ImageryLayer.fromProviderAsync
      // (which works reliably); passing Ion directly to Viewer can render blank until toggled.
      let imageryProvider;
      try {
        imageryProvider = createCartoLightImageryProvider();
      } catch (imgErr) {
        console.warn('[Cesium] Initial imagery failed:', imgErr?.message || imgErr);
        imageryProvider = createCartoLightImageryProvider();
      }
      if (cancelled || !containerRef.current) return;

      try {
        viewer = new Cesium.Viewer(containerRef.current, {
          baseLayerPicker: false,
          geocoder: false,
          homeButton: true,
          sceneModePicker: false,
          navigationHelpButton: true,
          animation: false,
          timeline: false,
          fullscreenButton: true,
          imageryProvider,
          terrainProvider,
          sceneMode: viewMode === '3d' ? Cesium.SceneMode.SCENE3D : Cesium.SceneMode.SCENE2D,
          requestRenderMode: true,
          targetFrameRate: 30,
          useDefaultRenderLoop: true,
        });
        viewer.scene.globe.show = true;
        viewer.scene.globe.baseColor = safeCesiumColor('#1e3a5f');
        const hasWorldTerrainInit = terrainProvider && !(terrainProvider instanceof Cesium.EllipsoidTerrainProvider);
        viewer.scene.globe.depthTestAgainstTerrain = viewMode === '3d' && hasWorldTerrainInit;
        viewer.scene.globe.enableLighting = false;
        setCameraForMode(viewer, viewMode);

        // In SCENE2D, clamp camera to valid map bounds to avoid black edges (Cesium issue #9345).
        // Y-axis formula can yield minY > maxY in 2D; ensure lo < hi so clamp doesn't oscillate.
        viewer.scene.preUpdate.addEventListener((scene) => {
          if (scene.mode !== Cesium.SceneMode.SCENE2D) return;
          try {
            const maxCoord = scene.mapProjection.project(
              new Cesium.Cartographic(Math.PI, Cesium.Math.PI_OVER_TWO)
            );
            const camera = scene.camera;
            const frustum = camera.frustum;
            if (!frustum || !Cesium.defined(frustum.left)) return;
            const rawMinX = -maxCoord.x - frustum.left;
            const rawMaxX = maxCoord.x - frustum.right;
            const rawMinY = -maxCoord.y - frustum.bottom;
            const rawMaxY = maxCoord.y - frustum.top;
            const minX = Math.min(rawMinX, rawMaxX);
            const maxX = Math.max(rawMinX, rawMaxX);
            const minY = Math.min(rawMinY, rawMaxY);
            const maxY = Math.max(rawMinY, rawMaxY);
            camera.position.x = Cesium.Math.clamp(camera.position.x, minX, maxX);
            camera.position.y = Cesium.Math.clamp(camera.position.y, minY, maxY);
          } catch (_) {}
        });

        // Entity clustering for dense point layers — show dots only (no count labels)
        const ds = viewer.dataSourceDisplay.defaultDataSource;
        if (ds?.clustering) {
          ds.clustering.enabled = true;
          ds.clustering.pixelRange = 45;
          ds.clustering.minimumClusterSize = 2;
          ds.clustering.clusterEvent.addEventListener((_clusteredEntities, cluster) => {
            cluster.label.show = false; // Prefer dots over numbers; numbers hide dots when zoomed in
            if (cluster.billboard) cluster.billboard.scaleByDistance = new Cesium.NearFarScalar(100_000, 1.2, 15_000_000, 0.6);
            if (cluster.point) cluster.point.scaleByDistance = new Cesium.NearFarScalar(100_000, 1.2, 15_000_000, 0.6);
          });
        }

        canvas = viewer.scene.canvas;
        onContextLost = (e) => {
          e.preventDefault();
          console.warn('[Cesium] WebGL context lost — reload the page to restore the map.');
        };
        onContextRestored = () => {
          console.info('[Cesium] WebGL context restored.');
        };
        canvas?.addEventListener('webglcontextlost', onContextLost);
        canvas?.addEventListener('webglcontextrestored', onContextRestored);

        // Handle imagery/terrain tile/request failures (e.g. during Vite reconnect).
        // Prevents RequestErrorEvent { statusCode, response, responseHeaders } from becoming
        // unhandled promise rejections and stopping the render loop.
        const onProviderError = (err) => {
          const msg = err?.message ?? err?.toString?.() ?? String(err);
          if (!msg || msg === '[object Object]') return; // already handled
          console.warn('[Cesium] Imagery/terrain request failed (may be transient):', msg);
        };
        try {
          const baseLayer = viewer.imageryLayers.get(0);
          if (baseLayer?.imageryProvider?.errorEvent) {
            baseLayer.imageryProvider.errorEvent.addEventListener(onProviderError);
          }
        } catch (_) {}
        try {
          if (viewer.terrainProvider?.errorEvent) {
            viewer.terrainProvider.errorEvent.addEventListener(onProviderError);
          }
        } catch (_) {}

        // With requestRenderMode, imagery/terrain tiles load asynchronously and don't trigger a render.
        // Request render when tile load queue changes so satellite layer shows when zoomed out (no toggle needed).
        try {
          viewer.scene.globe.tileLoadProgressEvent.addEventListener(() => {
            requestRenderIfUsable(viewer);
          });
        } catch (_) {}

        // When Cesium stops rendering (e.g. tile/imagery failures during Vite restart), show refresh hint.
        onRenderError = (_scene, err) => {
          if (!cancelled) {
            const msg = err?.message ?? err?.toString?.() ?? String(err);
            setRenderError(msg || 'Map rendering stopped. Refresh the page to restore.');
          }
        };
        viewer.scene.renderError.addEventListener(onRenderError);

        resizeObserver = new ResizeObserver(() => {
          if (viewerRef.current !== viewer || !isViewerUsable(viewer)) return;
          try {
            viewer.resize();
          } catch (_) {
            return;
          }
          requestRenderIfUsable(viewer);
        });
        resizeObserver.observe(containerRef.current);
        viewerRef.current = viewer;
        // Use 'carto-light' so imagery switch effect will run when imageryProviderId is satellite
        lastImageryProviderIdRef.current = 'carto-light';
        try {
          viewer.resize();
        } catch (_) {}
        setViewerReady(true);
        // Deferred resize: container may get proper dimensions after layout (e.g. when tab becomes visible)
        requestAnimationFrame(() => {
          if (!cancelled && isViewerUsable(viewer)) {
            try {
              viewer.resize();
              setCameraForMode(viewer, viewMode);
              requestRenderIfUsable(viewer);
            } catch (_) {}
          }
        });
      } catch (err) {
        const msg = err?.message || String(err);
        const isInvalidState = msg.includes('InvalidStateError') || msg.includes('not, or is no longer, usable');
        throw new Error(isInvalidState
          ? 'Map rendering failed (WebGL/context issue). Try refreshing the page or disabling hardware acceleration.'
          : msg);
      }
    })().catch((err) => {
      if (!cancelled) {
        console.error('[Cesium] Viewer init failed:', err);
        setInitError(err?.message || String(err));
      }
    });

    return () => {
      cancelled = true;
      viewerRef.current = null;
      if (resizeObserver && containerRef.current) {
        resizeObserver.disconnect();
      }
      if (viewer && onRenderError) {
        try {
          viewer.scene.renderError.removeEventListener(onRenderError);
        } catch (_) {}
      }
      if (canvas) {
        if (onContextLost) canvas.removeEventListener('webglcontextlost', onContextLost);
        if (onContextRestored) canvas.removeEventListener('webglcontextrestored', onContextRestored);
      }
      if (viewer && isViewerUsable(viewer)) {
        try {
          viewer.destroy();
        } catch (_) {}
      }
    };
  }, []);

  useEffect(() => {
    const v = viewerRef.current;
    if (!isViewerUsable(v)) return;
    const hasWorldTerrain = v.terrainProvider && !(v.terrainProvider instanceof Cesium.EllipsoidTerrainProvider);
    v.scene.globe.depthTestAgainstTerrain = viewMode === '3d' && hasWorldTerrain;
    const targetMode = viewMode === '3d' ? Cesium.SceneMode.SCENE3D : Cesium.SceneMode.SCENE2D;
    if (v.scene.mode !== targetMode) {
      if (viewMode === '3d') v.scene.morphTo3D(0);
      else v.scene.morphTo2D(0);
    }
    setCameraForMode(v, viewMode);
    try {
      v.resize();
    } catch (_) {
      return;
    }
    requestRenderIfUsable(v);
  }, [viewMode]);

  // Imagery layer switch — replace base layer when imageryProviderId changes.
  // Brief delay when switching from bootstrap layer avoids swapping during initial paint (reduces 2D flashing).
  useEffect(() => {
    const v = viewerRef.current;
    if (!isViewerUsable(v) || !imageryProviderId) return;
    if (imageryProviderId === lastImageryProviderIdRef.current) return;
    let cancelled = false;
    setImageryLoading(true);
    const delayMs = lastImageryProviderIdRef.current === 'carto-light' ? 200 : 0;
    (async () => {
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
        if (cancelled) return;
      }
      try {
        const provider = await createImageryProviderById(imageryProviderId);
        if (cancelled || !provider || !isViewerUsable(v)) {
          setImageryLoading(false);
          return;
        }
        // Ion providers load metadata (tilingScheme) asynchronously — await readyPromise
        // to avoid "can't access property tilingScheme, this._imageryProvider is undefined"
        if (provider.readyPromise) {
          try {
            await provider.readyPromise;
          } catch (readyErr) {
            if (!cancelled) console.warn('[Cesium] Imagery switch skipped: provider readyPromise failed:', readyErr?.message);
            setImageryLoading(false);
            return;
          }
        }
        if (cancelled || !isViewerUsable(v)) {
          setImageryLoading(false);
          return;
        }
        if (!provider.tilingScheme) {
          if (!cancelled) console.warn('[Cesium] Imagery switch skipped: provider not ready (tilingScheme missing)');
          setImageryLoading(false);
          return;
        }
        let newLayer;
        try {
          newLayer = await Cesium.ImageryLayer.fromProviderAsync(provider);
        } catch (layerErr) {
          if (!cancelled) console.warn('[Cesium] Imagery layer create failed:', layerErr?.message);
          setImageryLoading(false);
          return;
        }
        if (!newLayer || cancelled || !isViewerUsable(v)) {
          setImageryLoading(false);
          return;
        }
        const layers = v.imageryLayers;
        // Add new layer first so globe always has a valid base
        newLayer.show = true;
        layers.add(newLayer, 0);
        const p = newLayer.imageryProvider;
        if (p?.errorEvent) {
          p.errorEvent.addEventListener((err) => {
            const msg = err?.message ?? err?.toString?.() ?? String(err);
            if (msg && msg !== '[object Object]') {
              console.warn('[Cesium] Imagery tile request failed (may be transient):', msg);
            }
          });
        }
        const oldBase = layers.get(1);
        if (oldBase) {
          try {
            layers.remove(oldBase);
          } catch (removeErr) {
            // During HMR/context loss, old layer may be in invalid state
            if (!cancelled) console.warn('[Cesium] Imagery layer remove failed (ignored):', removeErr?.message);
          }
        }
        if (!cancelled) lastImageryProviderIdRef.current = imageryProviderId;
        requestRenderIfUsable(v);
        // Keep loading until tiles are loaded (satellite/imagery layer fetches tiles async)
        if (!cancelled && isViewerUsable(v)) {
          const waitForTiles = (attempts = 0) => {
            if (cancelled) return;
            try {
              if (v.scene.globe.tilesLoaded || attempts > 150) {
                setImageryLoading(false);
                return;
              }
            } catch (_) {
              setImageryLoading(false);
              return;
            }
            setTimeout(() => waitForTiles(attempts + 1), 100);
          };
          setTimeout(() => waitForTiles(0), 150);
        } else {
          setImageryLoading(false);
        }
      } catch (err) {
        if (!cancelled) console.warn('[Cesium] Imagery switch failed:', err?.message);
        setImageryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      setImageryLoading(false);
    };
  }, [imageryProviderId, viewerReady]);

  // Click and hover handlers
  useEffect(() => {
    if (!viewerReady) return;
    const v = viewerRef.current;
    if (!isViewerUsable(v)) return;

    const handler = new Cesium.ScreenSpaceEventHandler(v.scene.canvas);

    handler.setInputAction((click) => {
      if (!isValidPickPosition(v.scene.canvas, click.position)) {
        v.selectedEntity = undefined;
        onEntityClickRef.current?.(null);
        return;
      }
      let picked;
      try {
        picked = v.scene.pick(click.position);
      } catch (err) {
        v.selectedEntity = undefined;
        onEntityClickRef.current?.(null);
        return;
      }
      if (!Cesium.defined(picked) || !picked.id) {
        v.selectedEntity = undefined;
        onEntityClickRef.current?.(null);
        return;
      }
      const entity = picked.id;
      const meta = entity._vectoratlasData;
      if (!meta) {
        v.selectedEntity = undefined;
        onEntityClickRef.current?.(null);
        return;
      }
      v.selectedEntity = entity;
      v.infoBox.show = true;
      let carto = null;
      try {
        const pos = entity.position?.getValue?.(Cesium.JulianDate.now()) ?? entity.position;
        if (pos) carto = Cesium.Cartographic.fromCartesian(pos);
      } catch (_) {}
      onEntityClickRef.current?.({
        ...meta,
        entityId: entity.id,
        position: carto
          ? { longitude: Cesium.Math.toDegrees(carto.longitude), latitude: Cesium.Math.toDegrees(carto.latitude) }
          : null,
        screenPosition: { x: click.position.x, y: click.position.y },
      });
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    let hoverEntityId = null;
    handler.setInputAction((movement) => {
      if (!isValidPickPosition(v.scene.canvas, movement.endPosition)) {
        if (hoverEntityId) {
          hoverEntityId = null;
          onEntityHoverRef.current?.(null, null);
        }
        return;
      }
      let picked;
      try {
        picked = v.scene.pick(movement.endPosition);
      } catch (err) {
        if (hoverEntityId) {
          hoverEntityId = null;
          onEntityHoverRef.current?.(null, null);
        }
        return;
      }
      const pos = movement.endPosition;
      if (!Cesium.defined(picked) || !picked.id) {
        if (hoverEntityId) {
          hoverEntityId = null;
          onEntityHoverRef.current?.(null, null);
        }
        return;
      }
      const entity = picked.id;
      const meta = entity._vectoratlasData;
      if (!meta) {
        if (hoverEntityId) {
          hoverEntityId = null;
          onEntityHoverRef.current?.(null, null);
        }
        return;
      }
      if (entity.id === hoverEntityId) return;
      hoverEntityId = entity.id;
      const carto = entity.position
        ? (() => {
            const p = typeof entity.position.getValue === 'function'
              ? entity.position.getValue(Cesium.JulianDate.now())
              : entity.position;
            try {
              return p ? Cesium.Cartographic.fromCartesian(p) : null;
            } catch (_) {
              return null;
            }
          })()
        : null;
      onEntityHoverRef.current?.({
        ...meta,
        entityId: entity.id,
        position: carto
          ? { longitude: Cesium.Math.toDegrees(carto.longitude), latitude: Cesium.Math.toDegrees(carto.latitude) }
          : null,
      }, { x: pos.x, y: pos.y });
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    return () => {
      handler.destroy();
    };
  }, [viewerReady]);

  /** Memoize conflict regions (convex hull etc.) — expensive, avoid recomputing when conflictData unchanged */
  const conflictRegions = React.useMemo(() => {
    if (!conflictData?.features?.length) return { type: 'FeatureCollection', features: [] };
    return conflictPointsToRegions(conflictData);
  }, [conflictData]);

  // Sync entities — debounced to coalesce rapid updates during load (avoids removeAll+repopulate flashes).
  const ENTITY_SYNC_DEBOUNCE_MS = 100;
  useEffect(() => {
    const v = viewerRef.current;
    if (!isViewerUsable(v)) return;

    let rafId = 0;
    let debounceId = 0;
    const runSync = () => {
      rafId = 0;
      if (!isViewerUsable(v)) return;
      try {
        v.entities.removeAll();
        const hasWorldTerrain = v.terrainProvider && !(v.terrainProvider instanceof Cesium.EllipsoidTerrainProvider);
        const useGroundClamping = viewMode === '3d' && hasWorldTerrain;
        v.scene.globe.depthTestAgainstTerrain = useGroundClamping;

      const landingPointCoords = landingPoints
        .filter((n) => Number.isFinite(n?.lon) && Number.isFinite(n?.lat))
        .map((n) => ({ id: n.id, lon: n.lon, lat: n.lat }));

      const cappedNodes = nodes.slice(0, MAX_ENTITIES.nodes);
      const cappedEdges = edges.slice(0, MAX_ENTITIES.edges);

    const nodeById = new Map();
    for (const n of cappedNodes) {
      if (!Number.isFinite(n?.lon) || !Number.isFinite(n?.lat)) continue;
      if (enabledLayers[n.kind] === false) continue;
      nodeById.set(n.id, n);
      const cc = clampCoord(n.lon, n.lat);
      if (!cc) continue;
      const color = NODE_COLORS[n.kind] || LAYER_MAP[n.kind]?.color || '#94a3b8';
      const nodeMeta = { type: 'node', data: n, layerLabel: LAYER_MAP[n.kind]?.label || n.kind };
      const ent = v.entities.add({
        id: `node-${n.id}`,
        position: Cesium.Cartesian3.fromDegrees(cc[0], cc[1], 0),
        point: {
          pixelSize: selectedEntityId === `node-${n.id}` ? 12 : 8,
          color: safeCesiumColor(color),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: selectedEntityId === `node-${n.id}` ? 2 : 1,
          heightReference: useGroundClamping ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
          scaleByDistance: POINT_SCALE,
        },
        name: n.label || n.id,
        description: buildInfoBoxDescription(nodeMeta),
      });
      ent._vectoratlasData = nodeMeta;
    }

    for (const e of cappedEdges) {
      const a = nodeById.get(e.from);
      const b = nodeById.get(e.to);
      if (!a || !b) continue;
      const edgeArr = safeFromDegreesArray([a.lon, a.lat, b.lon, b.lat]);
      if (!edgeArr) continue;
      const edgeHex = EDGE_TYPE_MAP[e.type]?.color || '#58a6ff';
      v.entities.add({
        id: `edge-${e.id || `${e.from}-${e.to}`}`,
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArray(edgeArr),
          clampToGround: useGroundClamping,
          width: 2,
          material: safeCesiumColor(edgeHex).withAlpha(0.6),
        },
      });
    }

    if (showCables && cableRoutes?.features?.length) {
      const cableFeatures = cableRoutes.features.slice(0, Math.ceil(MAX_ENTITIES.cables / 2));
      for (let i = 0; i < cableFeatures.length; i++) {
        const f = cableFeatures[i];
        const segments = getCableSegments(f?.geometry);
        for (let j = 0; j < segments.length; j++) {
          const snappedSegment = snapCableSegment(segments[j], landingPointCoords);
          if (snappedSegment.length < 2) continue;
          const flat = safeFromDegreesArray(flattenDegreesArray(snappedSegment));
          if (!flat || flat.length < 4) continue;
          const cableMeta = { type: 'cable', data: { ...f.properties, id: f.id }, layerLabel: 'Submarine Cables' };
          const cableEnt = v.entities.add({
            id: `cable-${i}-${j}-${f?.properties?.id || f?.id || ''}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArray(flat),
              clampToGround: useGroundClamping,
              width: 2.5,
              material: safeCesiumColor(f?.properties?.color || '#6366f1'),
            },
            name: f?.properties?.name || f?.id || 'Cable',
            description: buildInfoBoxDescription(cableMeta),
          });
          cableEnt._vectoratlasData = cableMeta;
        }
      }
    }

    const addPoints = (fc, color, prefix, pointOverrides = {}, nameFn, meta = {}) => {
      if (!fc?.features?.length) return;
      for (let i = 0; i < fc.features.length; i++) {
        const f = fc.features[i];
        const c = f?.geometry?.coordinates;
        if (!Array.isArray(c) || c.length < 2) continue;
        const cc = clampCoord(c[0], c[1]);
        if (!cc) continue;
        const baseName = f?.properties?.label || f?.properties?.title || '';
        const name = nameFn ? nameFn(f, baseName) : baseName;
        const pointMeta = { type: meta.type || 'point', data: { ...f.properties, geometry: f.geometry, id: f.id }, layerLabel: meta.layerLabel || prefix };
        const ent = v.entities.add({
          id: `${prefix}-${i}-${f?.id || f?.properties?.id || ''}`,
          position: Cesium.Cartesian3.fromDegrees(cc[0], cc[1], 0),
          point: {
            pixelSize: 8,
            color: safeCesiumColor(color),
            heightReference: useGroundClamping ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
            scaleByDistance: POINT_SCALE,
            ...pointOverrides,
          },
          name,
          description: buildInfoBoxDescription(pointMeta),
        });
        ent._vectoratlasData = pointMeta;
      }
    };

    const addTrackers = (fc, prefix, image, rotationKey, fallbackColor, meta = {}) => {
      if (!fc?.features?.length) return;
      for (let i = 0; i < fc.features.length; i++) {
        const f = fc.features[i];
        const c = f?.geometry?.coordinates;
        if (!Array.isArray(c) || c.length < 2) continue;
        const cc = clampCoord(c[0], c[1]);
        if (!cc) continue;
        const rotationDeg = Number(f?.properties?.[rotationKey] ?? 0);
        const trackerMeta = { type: meta.type || prefix, data: { ...f.properties, geometry: f.geometry }, layerLabel: meta.layerLabel || prefix };
        const ent = v.entities.add({
          id: `${prefix}-${i}-${f?.id || f?.properties?.id || ''}`,
          position: Cesium.Cartesian3.fromDegrees(cc[0], cc[1], 0),
          billboard: {
            image,
            width: 20,
            height: 20,
            color: Cesium.Color.WHITE,
            rotation: Number.isFinite(rotationDeg) ? Cesium.Math.toRadians(rotationDeg) : 0,
            alignedAxis: Cesium.Cartesian3.UNIT_Z,
            verticalOrigin: Cesium.VerticalOrigin.CENTER,
            heightReference: useGroundClamping ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            scaleByDistance: new Cesium.NearFarScalar(750_000, 1.0, 20_000_000, 0.75),
          },
          point: {
            pixelSize: 6,
            color: safeCesiumColor(fallbackColor),
            outlineColor: Cesium.Color.WHITE.withAlpha(0.95),
            outlineWidth: 1,
            heightReference: useGroundClamping ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          name: f?.properties?.callsign || f?.properties?.shipname || f?.properties?.mmsi || f?.properties?.icao24 || '',
          description: buildInfoBoxDescription(trackerMeta),
        });
        ent._vectoratlasData = trackerMeta;
      }
    };

    if (showLiveEvents && liveEventsData?.features?.length) {
      const cappedEvents = { ...liveEventsData, features: liveEventsData.features.slice(0, MAX_ENTITIES.liveEvents) };
      addPoints(cappedEvents, OVERLAY_COLORS.live_events, 'event', {
        pixelSize: 10,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        scaleByDistance: EVENT_POINT_SCALE,
      }, null, { type: 'event', layerLabel: 'Earthquakes & Disasters' });
    }
    if (showConflicts && conflictData?.features?.length) {
      const conflictRegions = conflictPointsToRegions(conflictData);
      const regionFeatures = conflictRegions.features.slice(0, MAX_ENTITIES.conflictRegions);
      for (let i = 0; i < regionFeatures.length; i++) {
        const feature = regionFeatures[i];
        const ring = normalizePolygonRing(feature?.geometry?.coordinates?.[0]);
        if (ring.length < 4) continue;
        const degrees = safeFromDegreesArray(flattenDegreesArray(ring));
        if (!degrees || degrees.length < 6) continue;
        const outlineWidth = Math.min(5, 1.6 + ((feature?.properties?.eventCount || 1) * 0.04));
        v.entities.add({
          id: `conflict-region-fill-${i}-${feature?.id || ''}`,
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(degrees),
            material: safeCesiumColor('#dc2626').withAlpha(0.16),
            perPositionHeight: false,
          },
        });
        v.entities.add({
          id: `conflict-region-outline-${i}-${feature?.id || ''}`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(degrees),
            clampToGround: useGroundClamping,
            width: outlineWidth,
            material: safeCesiumColor('#dc2626').withAlpha(0.72),
          },
        });
      }
      const cappedConflicts = { ...conflictData, features: conflictData.features.slice(0, MAX_ENTITIES.conflicts) };
      addPoints(cappedConflicts, '#dc2626', 'conflict', {
        pixelSize: 14,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 3,
        scaleByDistance: new Cesium.NearFarScalar(500_000, 1.8, 20_000_000, 1.2),
      }, (f, base) => {
        const fat = Number(f?.properties?.fatalities) ?? 0;
        return fat > 0 ? `${base} — ${fat} battle death${fat !== 1 ? 's' : ''}` : base;
      }, { type: 'conflict', layerLabel: 'Conflicts (Multi-source)' });
    }
    if (showConflicts && conflictPortsData?.features?.length) {
      const cappedPorts = { ...conflictPortsData, features: conflictPortsData.features.slice(0, MAX_ENTITIES.conflictPorts) };
      addPoints(cappedPorts, '#f59e0b', 'conflict-port', {
        pixelSize: 10,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
      }, null, { type: 'conflict-port', layerLabel: 'Ports near conflicts' });
    }
    if (showFlights && flightData?.features?.length) {
      const cappedFlights = { ...flightData, features: flightData.features.slice(0, MAX_ENTITIES.flights) };
      addTrackers(cappedFlights, 'flight', FLIGHT_ICON, 'heading', '#0ea5e9', { type: 'flight', layerLabel: 'Live Flights' });
    }
    if (showVessels && vesselData?.features?.length) {
      const cappedVessels = { ...vesselData, features: vesselData.features.slice(0, MAX_ENTITIES.vessels) };
      addTrackers(cappedVessels, 'vessel', VESSEL_ICON, 'course', '#0d9488', { type: 'vessel', layerLabel: 'Vessels (AIS)' });
    }
    if (showDisruptions && newsEventsData?.features?.length) {
      const cappedNews = { ...newsEventsData, features: newsEventsData.features.slice(0, MAX_ENTITIES.news) };
      addPoints(cappedNews, '#0ea5e9', 'news', {
        pixelSize: 12,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        scaleByDistance: new Cesium.NearFarScalar(500_000, 1.5, 20_000_000, 1.0),
      }, (f, base) => {
        if (f?.properties?.type === 'Conflict') {
          const fat = Number(f?.properties?.fatalities ?? f?.properties?.estimated_deaths) ?? 0;
          return fat > 0 ? `${base} — ${fat} battle death${fat !== 1 ? 's' : ''} (UCDP)` : base;
        }
        return base;
      }, { type: 'news', layerLabel: 'News events' });
    }

    if (aiInfraData) {
      const layers = [
        ['supercomputers', 'supercomputer', '#0066ff', 'Supercomputers'],
        ['aiStartupHubs', 'ai_startup', '#ff66cc', 'AI Startup Hubs'],
        ['semiconductorFabs', 'semiconductor_fab', '#9933ff', 'Semiconductor Fabs'],
        ['datacenters', 'datacenter', '#ff3333', 'Datacenters'],
      ];
      for (const [key, layerId, color, label] of layers) {
        if (enabledAILayers[layerId] !== true) continue;
        const fc = aiInfraData[key];
        if (!fc?.features?.length) continue;
        const capped = { ...fc, features: fc.features.slice(0, MAX_ENTITIES.aiPerLayer) };
        addPoints(capped, color, `ai-${key}`, {}, null, { type: 'ai', layerLabel: label });
      }
    }
    requestRenderIfUsable(v);
      } catch (err) {
        console.warn('[Cesium] Entity sync failed (bad data or WebGL), skipping this frame:', err?.message);
      }
    };

    const scheduleSync = () => {
      if (debounceId) clearTimeout(debounceId);
      debounceId = setTimeout(() => {
        debounceId = 0;
        rafId = requestAnimationFrame(runSync);
      }, ENTITY_SYNC_DEBOUNCE_MS);
    };

    scheduleSync();
    return () => {
      if (debounceId) clearTimeout(debounceId);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [viewMode, nodes, landingPoints, edges, cableRoutes, liveEventsData, conflictData, conflictRegions, conflictPortsData, flightData, vesselData, newsEventsData, aiInfraData, enabledLayers, enabledAILayers, showCables, showLiveEvents, showConflicts, showFlights, showVessels, showDisruptions, selectedEntityId]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        minWidth: 64,
        minHeight: 200,
        overflow: 'hidden',
        isolation: 'isolate',
      }}
    >
      {/* Distinct loading messages per category — visible above map */}
      {(() => {
        const LABELS = {
          map: 'Map',
          imagery: 'Imagery',
          infrastructure: 'Infrastructure',
          cables: 'Cables',
          events: 'Events',
          conflicts: 'Conflicts',
          flights: 'Flights',
          vessels: 'Vessels',
          news: 'News',
          results: 'Results',
          ai: 'AI infrastructure',
        };
        const merged = {
          map: !viewerReady,
          imagery: imageryLoading,
          ...loadingCategories,
        };
        const active = Object.entries(merged).filter(([, v]) => v);
        if (active.length === 0 || initError) return null;
        return (
          <div
            style={{
              position: 'absolute',
              top: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              padding: '8px 14px',
              background: 'rgba(255,255,255,0.96)',
              color: '#000',
              fontSize: 10,
              fontWeight: 500,
              fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
              borderRadius: 8,
              zIndex: 100,
              boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
            }}
            aria-live="polite"
            role="status"
          >
            {active.map(([key]) => (
              <span key={key}>Loading {LABELS[key] ?? key}</span>
            ))}
          </div>
        );
      })()}
      {/* Cesium needs a visible container with dimensions; keep it mounted */}
      <div
        ref={containerRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          zIndex: 0,
        }}
      />
      {/* Debug overlay: FPS, entity count, imagery/terrain status */}
      {debugEnabled && viewerReady && viewerRef.current && (
        <MapDebugOverlay viewer={viewerRef.current} />
      )}
      {/* Non-blocking banner when Cesium render loop stops (e.g. tile failures during Vite reconnect) */}
      {renderError ? (
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 16px',
            background: 'rgba(220, 38, 38, 0.95)',
            color: '#fff',
            fontSize: 13,
            borderRadius: 8,
            zIndex: 20,
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          }}
        >
          <span>Map rendering stopped. Refresh the page to restore.</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '4px 12px',
              borderRadius: 6,
              background: 'rgba(255,255,255,0.25)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.5)',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            Refresh
          </button>
        </div>
      ) : null}
      {/* Overlay loading or error on top */}
      {initError ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: 'rgba(15,23,42,0.95)',
            color: '#e2e8f0',
            fontSize: 13,
            textAlign: 'center',
            zIndex: 10,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Map failed to load</div>
          <pre
            style={{
              marginBottom: 16,
              fontSize: 11,
              color: '#94a3b8',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              maxWidth: 400,
            }}
          >
            {initError}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              background: '#1f6feb',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            Reload page
          </button>
        </div>
      ) : !viewerReady ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#94a3b8',
            fontSize: 13,
            background: '#0f172a',
            zIndex: 25,
          }}
          aria-live="polite"
          role="status"
          aria-busy="true"
        >
          <div
            style={{
              width: 32,
              height: 32,
              border: '2px solid #334155',
              borderTopColor: '#1f6feb',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
            }}
            aria-hidden
          />
          <span style={{ marginTop: 12 }}>Loading map…</span>
        </div>
      ) : null}
    </div>
  );
});

// Cesium/WebGL does not survive HMR — force full reload when this file changes
if (import.meta.hot) {
  import.meta.hot.accept(() => import.meta.hot.invalidate());
}

export default Map2D3D;
