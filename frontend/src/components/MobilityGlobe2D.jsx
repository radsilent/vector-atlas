/**
 * Cesium globe for Global mobility (corridor planner) — 2D by default, optional 3D.
 * Same graph semantics as the SVG diagram (country nodes, feasible edges, path) plus
 * city / airport / disruption & conflict event layers (ACLED + Supabase disruptions API).
 */
import React, { useEffect, useRef, useState } from 'react';
import MobilityNodeColorLegend from './MobilityNodeColorLegend.jsx';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { COUNTRY_CENTROIDS } from '../mobility/data/countryCentroids.js';
import { allCityHubs } from '../mobility/data/cityHubs.js';
import { majorHubAirports } from '../mobility/data/majorHubAirports.js';
import { majorSeaports } from '../mobility/data/majorSeaports.js';
import { countryLabelWithIso, countryName } from '../mobility/data/countryNames.js';
import { mobilityScore, mobilityNodeColorCss } from '../mobility/engine/geopoliticalMobilityPlanningEngine.js';
import { conflictPointsToRegions } from '../utils/conflictRegions.js';

const CESIUM_ION_TOKEN = import.meta.env.VITE_CESIUM_ION_TOKEN || '';
const DEFAULT_WORLD_RECTANGLE = Cesium.Rectangle.fromDegrees(-180, -70, 180, 85);
const ION_SATELLITE_ASSET = 3830183;
const DEFAULT_CENTER = { longitude: 0, latitude: 15, height: 18_000_000 };
const USE_WORLD_TERRAIN = import.meta.env.VITE_CESIUM_USE_WORLD_TERRAIN !== 'false';
/** Cap point entities for WebGL performance (regions still summarize density). */
const MAX_CONFLICT_POINT_ENTITIES = 12_000;

/** @typedef {'carto-dark' | 'carto-light' | 'osm' | 'satellite'} MobilityImageryId */

function safeCesiumColor(hex, fallback = '#94a3b8') {
  const s = typeof hex === 'string' ? hex.trim() : '';
  if (!s || s.length < 4) return Cesium.Color.fromCssColorString(fallback);
  try {
    return Cesium.Color.fromCssColorString(hex);
  } catch (_) {
    return Cesium.Color.fromCssColorString(fallback);
  }
}

function clampCoord(lon, lat) {
  const lng = Number(lon);
  const la = Number(lat);
  if (!Number.isFinite(lng) || !Number.isFinite(la)) return null;
  return [Math.max(-180, Math.min(180, lng)), Math.max(-90, Math.min(90, la))];
}

function safeFromDegreesArray(positions) {
  if (!Array.isArray(positions) || positions.length < 4 || positions.length % 2 !== 0) return null;
  const out = [];
  for (let i = 0; i < positions.length; i += 2) {
    const c = clampCoord(positions[i], positions[i + 1]);
    if (!c) return null;
    out.push(c[0], c[1]);
  }
  return out;
}

function flattenRing(coords) {
  const flat = [];
  for (const p of coords) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const c = clampCoord(p[0], p[1]);
    if (!c) continue;
    flat.push(c[0], c[1]);
  }
  return flat;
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

function isViewerUsable(viewer) {
  return Boolean(viewer && typeof viewer.isDestroyed === 'function' && !viewer.isDestroyed());
}

function requestRenderIfUsable(viewer) {
  if (!isViewerUsable(viewer)) return;
  try {
    viewer.scene.requestRender();
  } catch (_) {}
}

function setCamera2DWorld(viewer) {
  if (viewer.scene.mode === Cesium.SceneMode.SCENE2D) {
    const dest = viewer.camera.getRectangleCameraCoordinates(DEFAULT_WORLD_RECTANGLE);
    if (dest) {
      viewer.camera.setView({ destination: dest });
      return;
    }
  }
  viewer.camera.setView({ destination: DEFAULT_WORLD_RECTANGLE });
}

/** @param {'2d' | '3d'} mode */
function setCameraForSceneMode(viewer, mode) {
  if (mode === '3d') {
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(DEFAULT_CENTER.longitude, DEFAULT_CENTER.latitude, DEFAULT_CENTER.height),
    });
    return;
  }
  setCamera2DWorld(viewer);
}

function eventPointStyle(feature) {
  const p = feature?.properties || {};
  const sev = String(p.severity || '').toLowerCase();
  const ty = String(p.type || p.event_type || '').toLowerCase();
  const src = String(p.source || '').toLowerCase();
  if (sev === 'critical') return { fill: '#b91c1c', pixelSize: 12 };
  if (sev === 'warning') return { fill: '#ea580c', pixelSize: 10 };
  if (ty.includes('conflict') || src.includes('acled') || p.kind === 'conflict') return { fill: '#ef4444', pixelSize: 10 };
  return { fill: '#38bdf8', pixelSize: 8 };
}

function buildEventDescription(feature) {
  const p = feature?.properties || {};
  const esc = (s) => (s == null || s === '' ? '' : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  const rows = [
    ['Source', p.source || '—'],
    ['Type', p.type || p.event_type || '—'],
    ['Severity', p.severity || '—'],
    ['Location', p.location || p.country || '—'],
    ['Title', (p.title || p.label || p.notes || '').slice(0, 200)],
  ]
    .filter(([, v]) => v && v !== '—')
    .map(([k, v]) => `<tr><td style="padding:2px 8px 2px 0;color:#94a3b8">${esc(k)}</td><td>${esc(v)}</td></tr>`)
    .join('');
  return rows ? `<table style="font-size:12px;border-collapse:collapse"><tbody>${rows}</tbody></table>` : '';
}

function createCartoLight() {
  return new Cesium.UrlTemplateImageryProvider({
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    credit: '© CARTO',
    maximumLevel: 19,
  });
}

function createCartoDark() {
  return new Cesium.UrlTemplateImageryProvider({
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    credit: '© CARTO',
    maximumLevel: 19,
  });
}

function createOsm() {
  return new Cesium.UrlTemplateImageryProvider({
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    credit: '© OpenStreetMap',
    maximumLevel: 19,
  });
}

/**
 * @param {MobilityImageryId} id
 * @returns {Promise<import('cesium').ImageryProvider | null>}
 */
async function createImageryProviderById(id) {
  if (id === 'carto-light') return createCartoLight();
  if (id === 'carto-dark') return createCartoDark();
  if (id === 'osm') {
    try {
      return createOsm();
    } catch (_) {
      return createCartoDark();
    }
  }
  if (id === 'satellite') {
    if (!CESIUM_ION_TOKEN || CESIUM_ION_TOKEN.length < 10) return createCartoDark();
    try {
      return await Cesium.IonImageryProvider.fromAssetId(ION_SATELLITE_ASSET);
    } catch (_) {
      return createCartoDark();
    }
  }
  return createCartoDark();
}

function edgeOnPath(a, b, pathArr) {
  for (let i = 0; i < pathArr.length - 1; i++) {
    if (pathArr[i] === a && pathArr[i + 1] === b) return true;
    if (pathArr[i] === b && pathArr[i + 1] === a) return true;
  }
  return false;
}

/**
 * @param {{
 *   worldState: object | null,
 *   edges: Array<[string, string]>,
 *   countryPath: string[],
 *   scenario: { originCountry: string },
 *   conflictFc: import('geojson').FeatureCollection | null,
 *   activePlan: string,
 *   showCities: boolean,
 *   showAirports: boolean,
 *   showSeaports: boolean,
 *   showConflicts: boolean,
 *   imageryProviderId: MobilityImageryId,
 *   viewMode: '2d' | '3d',
 * }} props
 */
export default function MobilityGlobe2D({
  worldState,
  edges = [],
  countryPath = [],
  scenario,
  conflictFc = null,
  activePlan,
  showCities,
  showAirports,
  showSeaports = false,
  showConflicts,
  imageryProviderId = 'satellite',
  viewMode = '2d',
}) {
  const containerRef = useRef(null);
  const viewerRef = useRef(null);
  const lastImageryIdRef = useRef(null);
  /** Basemap at first mount — avoids swapping from hardcoded CARTO when default is Ion satellite */
  const [initialImageryProviderId] = useState(() => imageryProviderId);
  /** Scene mode at first mount (prop `viewMode` updates via morph effect below). */
  const [initialViewMode] = useState(() => viewMode);
  const [viewerReady, setViewerReady] = useState(false);
  const [initError, setInitError] = useState(null);
  const [renderError, setRenderError] = useState(null);

  useEffect(() => {
    if (!containerRef.current) return;
    setInitError(null);
    setRenderError(null);
    Cesium.Ion.defaultAccessToken = CESIUM_ION_TOKEN;

    let viewer;
    let resizeObserver;
    let cancelled = false;
    let canvas = null;
    let onContextLost = null;
    let onContextRestored = null;
    let onRenderError = null;

    (async () => {
      let imageryProvider;
      try {
        imageryProvider = await createImageryProviderById(initialImageryProviderId);
      } catch (_) {
        try {
          imageryProvider = createCartoDark();
        } catch {
          imageryProvider = createCartoLight();
        }
      }
      if (cancelled || !containerRef.current) return;

      let terrainProvider = new Cesium.EllipsoidTerrainProvider({});
      const useWorldTerrain = USE_WORLD_TERRAIN && CESIUM_ION_TOKEN && CESIUM_ION_TOKEN.length > 10;
      if (useWorldTerrain) {
        try {
          const worldTp = await Cesium.createWorldTerrainAsync({ requestWaterMask: true, requestVertexNormals: true });
          const readyP = worldTp?.readyPromise;
          if (readyP && typeof readyP.then === 'function') {
            await readyP;
          }
          terrainProvider = worldTp;
        } catch (terrainErr) {
          console.warn('[MobilityGlobe2D] World terrain unavailable:', terrainErr?.message || terrainErr);
          terrainProvider = new Cesium.EllipsoidTerrainProvider({});
        }
      }
      if (cancelled || !containerRef.current) return;

      try {
        const initial3d = initialViewMode === '3d';
        viewer = new Cesium.Viewer(containerRef.current, {
          baseLayerPicker: false,
          geocoder: false,
          homeButton: false,
          sceneModePicker: false,
          navigationHelpButton: false,
          animation: false,
          timeline: false,
          fullscreenButton: false,
          infoBox: true,
          selectionIndicator: true,
          imageryProvider,
          terrainProvider,
          sceneMode: initial3d ? Cesium.SceneMode.SCENE3D : Cesium.SceneMode.SCENE2D,
          requestRenderMode: true,
          useDefaultRenderLoop: true,
          targetFrameRate: 30,
        });
        viewer.scene.globe.show = true;
        viewer.scene.globe.baseColor = safeCesiumColor('#0a0d14');
        viewer.scene.globe.enableLighting = false;
        const hasWorldTerrain = terrainProvider && !(terrainProvider instanceof Cesium.EllipsoidTerrainProvider);
        viewer.scene.globe.depthTestAgainstTerrain = initial3d && hasWorldTerrain;
        setCameraForSceneMode(viewer, initialViewMode);

        viewer.scene.preUpdate.addEventListener((scene) => {
          if (scene.mode !== Cesium.SceneMode.SCENE2D) return;
          try {
            const maxCoord = scene.mapProjection.project(new Cesium.Cartographic(Math.PI, Cesium.Math.PI_OVER_TWO));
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

        try {
          viewer.scene.globe.tileLoadProgressEvent.addEventListener(() => {
            requestRenderIfUsable(viewer);
          });
        } catch (_) {}

        canvas = viewer.scene.canvas;
        onContextLost = (e) => {
          e.preventDefault();
          console.warn('[MobilityGlobe2D] WebGL context lost — refresh the page to restore the map.');
        };
        onContextRestored = () => {
          console.info('[MobilityGlobe2D] WebGL context restored.');
        };
        canvas?.addEventListener('webglcontextlost', onContextLost);
        canvas?.addEventListener('webglcontextrestored', onContextRestored);

        const onProviderError = (err) => {
          const msg = err?.message ?? err?.toString?.() ?? String(err);
          if (!msg || msg === '[object Object]') return;
          console.warn('[MobilityGlobe2D] Imagery/terrain request failed (may be transient):', msg);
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

        onRenderError = (_scene, err) => {
          if (!cancelled) {
            const msg = err?.message ?? err?.toString?.() ?? String(err);
            const friendly =
              msg.includes('InvalidStateError') || msg.includes('not, or is no longer, usable')
                ? 'WebGL/context issue (often fixed by refreshing).'
                : msg || 'Map rendering stopped.';
            setRenderError(friendly);
          }
        };
        try {
          viewer.scene.renderError.addEventListener(onRenderError);
        } catch (_) {}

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
        lastImageryIdRef.current = initialImageryProviderId;
        viewer.resize();
        setViewerReady(true);
        requestAnimationFrame(() => {
          if (!cancelled && isViewerUsable(viewer)) {
            try {
              viewer.resize();
              setCameraForSceneMode(viewer, initialViewMode);
              requestRenderIfUsable(viewer);
            } catch (_) {}
          }
        });
      } catch (err) {
        const msg = err?.message || String(err);
        const isInvalidState =
          msg.includes('InvalidStateError') || msg.includes('not, or is no longer, usable');
        if (!cancelled) {
          setInitError(
            isInvalidState
              ? 'Map rendering failed (WebGL/context). Try refreshing or disabling hardware acceleration.'
              : msg,
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      viewerRef.current = null;
      resizeObserver?.disconnect?.();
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

  // 2D ↔ 3D (same viewer; morph + camera)
  useEffect(() => {
    const v = viewerRef.current;
    if (!isViewerUsable(v) || !viewerReady) return;
    try {
      const hasWorldTerrain = v.terrainProvider && !(v.terrainProvider instanceof Cesium.EllipsoidTerrainProvider);
      v.scene.globe.depthTestAgainstTerrain = viewMode === '3d' && hasWorldTerrain;
      const targetMode = viewMode === '3d' ? Cesium.SceneMode.SCENE3D : Cesium.SceneMode.SCENE2D;
      if (v.scene.mode !== targetMode) {
        if (viewMode === '3d') v.scene.morphTo3D(0);
        else v.scene.morphTo2D(0);
      }
      setCameraForSceneMode(v, viewMode);
    } catch (e) {
      console.warn('[MobilityGlobe2D] scene mode update failed:', e?.message || e);
      return;
    }
    try {
      v.resize();
    } catch (_) {
      return;
    }
    requestRenderIfUsable(v);
  }, [viewMode, viewerReady]);

  // Imagery switch
  useEffect(() => {
    const v = viewerRef.current;
    if (!isViewerUsable(v) || !viewerReady || !imageryProviderId) return;
    if (imageryProviderId === lastImageryIdRef.current) return;
    let cancelled = false;
    (async () => {
      const provider = await createImageryProviderById(imageryProviderId);
      if (cancelled || !provider || !isViewerUsable(v)) return;
      if (provider.readyPromise) {
        try {
          await provider.readyPromise;
        } catch (_) {
          return;
        }
      }
      if (cancelled || !isViewerUsable(v) || !provider.tilingScheme) return;
      try {
        const newLayer = await Cesium.ImageryLayer.fromProviderAsync(provider);
        if (cancelled || !newLayer || !isViewerUsable(v)) return;
        newLayer.show = true;
        v.imageryLayers.add(newLayer, 0);
        const p = newLayer.imageryProvider;
        if (p?.errorEvent) {
          p.errorEvent.addEventListener((err) => {
            const msg = err?.message ?? err?.toString?.() ?? String(err);
            if (msg && msg !== '[object Object]') {
              console.warn('[MobilityGlobe2D] Imagery tile request failed (may be transient):', msg);
            }
          });
        }
        const oldBase = v.imageryLayers.get(1);
        if (oldBase) {
          try {
            v.imageryLayers.remove(oldBase);
          } catch (_) {}
        }
        lastImageryIdRef.current = imageryProviderId;
        requestRenderIfUsable(v);
      } catch (_) {}
    })();
    return () => {
      cancelled = true;
    };
  }, [imageryProviderId, viewerReady]);

  // Entities
  useEffect(() => {
    const v = viewerRef.current;
    if (!isViewerUsable(v) || !viewerReady || !worldState) return;

    try {
      v.entities.removeAll();
    } catch (_) {
      return;
    }

    const pathSet = new Set(countryPath);
    const origin = String(scenario?.originCountry || '').toUpperCase().slice(0, 2);

    try {
      for (const [a, b] of edges) {
        const ca = COUNTRY_CENTROIDS[a];
        const cb = COUNTRY_CENTROIDS[b];
        if (!ca || !cb) continue;
        const arr = safeFromDegreesArray([ca[0], ca[1], cb[0], cb[1]]);
        if (!arr) continue;
        const onPath = countryPath.length > 1 && edgeOnPath(a, b, countryPath);
        v.entities.add({
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(arr),
            width: onPath ? 3.2 : 0.9,
            material: onPath
              ? new Cesium.PolylineDashMaterialProperty({
                  color: safeCesiumColor('#38bdf8'),
                  dashLength: 14.0,
                  gapColor: Cesium.Color.TRANSPARENT,
                })
              : Cesium.Color.fromCssColorString('#94a3b8').withAlpha(0.14),
          },
        });
      }

      for (const iso of Object.keys(COUNTRY_CENTROIDS)) {
        const cc = COUNTRY_CENTROIDS[iso];
        if (!cc) continue;
        const c = clampCoord(cc[0], cc[1]);
        if (!c) continue;
        const ms = mobilityScore(iso, worldState);
        const { fill, safety, qol } = mobilityNodeColorCss(iso, worldState);
        const onRoute = pathSet.has(iso);
        const isOrigin = iso === origin;
        const r = 4 + ms * 12;
        const pixelSize = Math.max(5, Math.min(22, r * 1.35));
        const fillCol = safeCesiumColor(fill);
        const pointColor = fillCol.withAlpha(0.92);
        const outlineColor = isOrigin
          ? safeCesiumColor('#fbbf24')
          : onRoute
            ? safeCesiumColor('#1f6feb')
            : Cesium.Color.BLACK.withAlpha(0.5);
        const outlineW = isOrigin ? 2 : onRoute ? 2 : 1;

        v.entities.add({
          position: Cesium.Cartesian3.fromDegrees(c[0], c[1], 0),
          name: countryLabelWithIso(iso),
          description: `<div style="font-size:12px">${countryName(iso)} · safety ${(safety * 100).toFixed(0)}% · QoL ${(qol * 100).toFixed(0)}% · mobility ${(ms * 100).toFixed(0)}%</div>`,
          point: {
            pixelSize: pixelSize + (isOrigin ? 4 : 0),
            color: pointColor,
            outlineColor,
            outlineWidth: outlineW,
          },
          label: {
            text: countryName(iso),
            font: '10px system-ui,sans-serif',
            fillColor: Cesium.Color.WHITE.withAlpha(0.88),
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 3,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new Cesium.Cartesian2(0, -pixelSize - 8),
            show: true,
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 4_500_000),
          },
        });
      }

      if (showCities) {
        for (const city of allCityHubs()) {
          const c = clampCoord(city.lon, city.lat);
          if (!c) continue;
          v.entities.add({
            position: Cesium.Cartesian3.fromDegrees(c[0], c[1], 0),
            name: `${city.name} · ${countryName(city.countryIso2)}`,
            point: {
              pixelSize: 5,
              color: Cesium.Color.fromCssColorString('#a5b4fc').withAlpha(0.85),
              outlineColor: Cesium.Color.BLACK.withAlpha(0.4),
              outlineWidth: 1,
            },
          });
        }
      }

      if (showAirports) {
        for (const ap of majorHubAirports()) {
          const c = clampCoord(ap.lon, ap.lat);
          if (!c) continue;
          v.entities.add({
            position: Cesium.Cartesian3.fromDegrees(c[0], c[1], 0),
            name: `${ap.iata} — ${ap.name}`,
            point: {
              pixelSize: 7,
              color: Cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.95),
              outlineColor: Cesium.Color.WHITE.withAlpha(0.9),
              outlineWidth: 1,
            },
            label: {
              text: ap.iata,
              font: '10px system-ui,sans-serif',
              fillColor: Cesium.Color.fromCssColorString('#fde68a'),
              outlineColor: Cesium.Color.BLACK,
              outlineWidth: 2,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              pixelOffset: new Cesium.Cartesian2(0, -12),
              show: true,
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 3_000_000),
            },
          });
        }
      }

      if (showSeaports) {
        for (const sp of majorSeaports()) {
          const c = clampCoord(sp.lon, sp.lat);
          if (!c) continue;
          v.entities.add({
            position: Cesium.Cartesian3.fromDegrees(c[0], c[1], 0),
            name: `${sp.code} — ${sp.name}`,
            description: `<div style="font-size:12px">Major gateway port · ${sp.name}</div>`,
            point: {
              pixelSize: 7,
              color: Cesium.Color.fromCssColorString('#14b8a6').withAlpha(0.92),
              outlineColor: Cesium.Color.WHITE.withAlpha(0.85),
              outlineWidth: 1,
            },
            label: {
              text: sp.code,
              font: '10px system-ui,sans-serif',
              fillColor: Cesium.Color.fromCssColorString('#99f6e4'),
              outlineColor: Cesium.Color.BLACK,
              outlineWidth: 2,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              pixelOffset: new Cesium.Cartesian2(0, -12),
              show: true,
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 3_000_000),
            },
          });
        }
      }

      if (showConflicts && conflictFc?.features?.length) {
        const regions = conflictPointsToRegions(conflictFc);
        for (let i = 0; i < regions.features.length; i++) {
          const feature = regions.features[i];
          const ring = normalizePolygonRing(feature?.geometry?.coordinates?.[0]);
          if (ring.length < 4) continue;
          const flat = safeFromDegreesArray(flattenRing(ring));
          if (!flat || flat.length < 6) continue;
          const polyPositions = Cesium.Cartesian3.fromDegreesArray(flat);
          if (!polyPositions?.length) continue;
          v.entities.add({
            polygon: {
              hierarchy: new Cesium.PolygonHierarchy(polyPositions),
              material: safeCesiumColor('#dc2626').withAlpha(0.14),
            },
          });
          v.entities.add({
            polyline: {
              positions: polyPositions,
              width: 1.8,
              material: safeCesiumColor('#dc2626').withAlpha(0.55),
            },
          });
        }

        const feats = conflictFc.features.slice(0, MAX_CONFLICT_POINT_ENTITIES);
        for (let i = 0; i < feats.length; i++) {
          const f = feats[i];
          const coords = f?.geometry?.coordinates;
          if (!Array.isArray(coords) || coords.length < 2) continue;
          const c = clampCoord(coords[0], coords[1]);
          if (!c) continue;
          const sty = eventPointStyle(f);
          const title = String(
            f?.properties?.title || f?.properties?.label || f?.properties?.notes || f?.properties?.type || 'Event',
          );
          v.entities.add({
            position: Cesium.Cartesian3.fromDegrees(c[0], c[1], 0),
            name: title,
            description: buildEventDescription(f),
            point: {
              pixelSize: sty.pixelSize,
              color: safeCesiumColor(sty.fill).withAlpha(0.92),
              outlineColor: Cesium.Color.WHITE,
              outlineWidth: 2,
            },
          });
        }
      }

    } catch (err) {
      console.warn('[MobilityGlobe2D] entity sync failed:', err?.message || err);
    }

    requestRenderIfUsable(v);
  }, [
    viewerReady,
    worldState,
    edges,
    countryPath,
    scenario,
    conflictFc,
    activePlan,
    showCities,
    showAirports,
    showSeaports,
    showConflicts,
  ]);

  if (initError) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontSize: 12, color: '#f85149' }}>
        Cesium map failed to start: {initError}
      </div>
    );
  }

  return (
    <div style={{ flex: 1, width: '100%', minHeight: 280, position: 'relative' }} aria-label="Cesium globe with mobility corridors and disruption events">
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      <MobilityNodeColorLegend style={{ position: 'absolute', top: 8, left: 8, zIndex: 2 }} />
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
            fontSize: 12,
            borderRadius: 8,
            zIndex: 20,
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            maxWidth: 'min(420px, 92vw)',
            textAlign: 'center',
          }}
          role="alert"
        >
          <span>{renderError}</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              flexShrink: 0,
              padding: '4px 12px',
              borderRadius: 6,
              background: 'rgba(255,255,255,0.25)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.5)',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            Refresh
          </button>
        </div>
      ) : null}
    </div>
  );
}
