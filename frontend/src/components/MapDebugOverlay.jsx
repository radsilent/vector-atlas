/**
 * MapDebugOverlay — Developer tools for the Cesium map.
 * Shows FPS, entity count, imagery/terrain status.
 * Enable via VITE_MAP_DEBUG=1 or URL ?debug=map
 */
import React, { useEffect, useRef, useState } from 'react';

export function useMapDebug() {
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      if (import.meta.env?.VITE_MAP_DEBUG === '1' || import.meta.env?.VITE_MAP_DEBUG === 'true') return true;
      const params = new URLSearchParams(window.location.search);
      return params.get('debug') === 'map';
    } catch (_) {
      return false;
    }
  });
  return [enabled, () => setEnabled((p) => !p)];
}

export default function MapDebugOverlay({ viewer, style = {} }) {
  const [stats, setStats] = useState({ fps: 0, entityCount: 0, imageryStatus: '—', terrainStatus: '—' });
  const countRef = useRef(0);
  const lastFpsTimeRef = useRef(performance.now());
  const lastStatsRef = useRef({ fps: -1, entityCount: -1, imageryStatus: '', terrainStatus: '' });

  useEffect(() => {
    if (!viewer || typeof viewer.isDestroyed !== 'function' || viewer.isDestroyed()) return;

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      countRef.current += 1;
      const elapsed = now - lastFpsTimeRef.current;
      const last = lastStatsRef.current;

      let fps = last.fps;
      if (elapsed >= 500) {
        fps = Math.round((countRef.current * 1000) / elapsed);
        countRef.current = 0;
        lastFpsTimeRef.current = now;
      }

      let entityCount = last.entityCount;
      try {
        entityCount = viewer.entities.values.length;
      } catch (_) {}

      let imageryStatus = last.imageryStatus;
      try {
        const baseLayer = viewer.imageryLayers?.get(0);
        imageryStatus = baseLayer?.show ? 'OK' : 'hidden';
      } catch (_) {
        imageryStatus = '?';
      }

      let terrainStatus = last.terrainStatus;
      try {
        const tp = viewer.terrainProvider;
        const isEllipsoid = tp && tp.constructor?.name === 'EllipsoidTerrainProvider';
        terrainStatus = isEllipsoid ? 'ellipsoid' : 'world';
      } catch (_) {
        terrainStatus = '?';
      }

      const next = { fps, entityCount, imageryStatus, terrainStatus };
      if (next.fps !== last.fps || next.entityCount !== last.entityCount || next.imageryStatus !== last.imageryStatus || next.terrainStatus !== last.terrainStatus) {
        lastStatsRef.current = next;
        setStats(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [viewer]);

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 12,
        left: 12,
        padding: '8px 12px',
        fontFamily: 'ui-monospace, monospace',
        fontSize: 11,
        color: '#94a3b8',
        background: 'rgba(15, 23, 42, 0.92)',
        border: '1px solid #334155',
        borderRadius: 6,
        zIndex: 100,
        minWidth: 140,
        ...style,
      }}
      aria-label="Map debug info"
    >
      <div style={{ fontWeight: 600, marginBottom: 4, color: '#e2e8f0' }}>Debug</div>
      <div>FPS: {stats.fps}</div>
      <div>Entities: {stats.entityCount}</div>
      <div>Imagery: {stats.imageryStatus}</div>
      <div>Terrain: {stats.terrainStatus}</div>
    </div>
  );
}
