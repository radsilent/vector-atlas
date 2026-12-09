/**
 * Share URL utilities — encode/decode map state for shareable links
 */

export function buildShareUrl(state) {
  const params = new URLSearchParams();
  if (state.viewMode) params.set('m', state.viewMode);
  if (state.showCables) params.set('cables', '1');
  if (state.showLiveEvents) params.set('live', '1');
  if (state.showConflicts) params.set('conflicts', '1');
  if (state.showFlights) params.set('flights', '1');
  if (state.showVessels) params.set('vessels', '1');
  if (state.showDisruptions) params.set('disruptions', '1');
  if (state.layers) {
    const on = Object.entries(state.layers).filter(([, v]) => v).map(([k]) => k);
    if (on.length > 0) params.set('layers', on.join(','));
  }
  if (state.aiLayers) {
    const on = Object.entries(state.aiLayers).filter(([, v]) => v).map(([k]) => k);
    if (on.length > 0) params.set('ai', on.join(','));
  }
  const q = params.toString();
  const base = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
  return q ? `${base}?${q}` : base;
}

export function parseShareUrl(search) {
  const params = new URLSearchParams(search || '');
  const layersStr = params.get('layers');
  const aiStr = params.get('ai');
  return {
    viewMode: params.get('m') === '2d' ? '2d' : '3d',
    showCables: params.get('cables') === '1',
    showLiveEvents: params.get('live') !== '0',
    showConflicts: params.get('conflicts') === '1',
    showFlights: params.get('flights') === '1',
    showVessels: params.get('vessels') === '1',
    showDisruptions: params.get('disruptions') !== '0',
    layers: layersStr ? Object.fromEntries(layersStr.split(',').map((k) => [k, true])) : null,
    aiLayers: aiStr ? Object.fromEntries(aiStr.split(',').map((k) => [k, true])) : null,
  };
}
