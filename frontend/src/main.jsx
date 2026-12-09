/**
 * Experimental OSINT — Cesium-based 2D/3D geospatial platform.
 * Set Cesium base URL before dynamically loading the app entrypoint.
 */
const cesiumBaseUrl = typeof CESIUM_BASE_URL !== 'undefined' ? CESIUM_BASE_URL : '/cesiumStatic'; // eslint-disable-line no-undef

// Ensure Cesium can find Workers, Assets, ThirdParty, Widgets (must run before Cesium loads)
if (typeof window !== 'undefined') window.CESIUM_BASE_URL = cesiumBaseUrl;
if (typeof globalThis !== 'undefined') globalThis.CESIUM_BASE_URL = cesiumBaseUrl;

// Catch script/import load failures (NS_ERROR_CORRUPTED_CONTENT, MIME type)
window.addEventListener('error', (e) => {
  const msg = e?.message || '';
  const isScriptLoad = e?.target?.tagName === 'SCRIPT' || /Loading failed|dynamically imported|MIME type|NS_ERROR/i.test(msg);
  if (isScriptLoad) {
    console.warn('[App] Script/import load error:', msg);
  }
}, true);

// Catch Cesium RequestErrorEvent and tile/imagery load failures (e.g. during Vite reconnect).
// Prevents "Uncaught (in promise)" and helps avoid "Rendering has stopped" when tiles fail.
window.addEventListener('unhandledrejection', (event) => {
  const reason = event?.reason;
  if (!reason) return;

  const msg = reason?.message ?? reason?.toString?.() ?? '';
  const isImportFail = typeof msg === 'string' && /Loading failed|dynamically imported|error loading/.test(msg);
  if (isImportFail) {
    console.warn('[App] Import load failed:', msg);
  }

  // Cesium RequestErrorEvent: { statusCode, response, responseHeaders } (may be undefined)
  const isCesiumRequestError =
    typeof reason === 'object' &&
    reason !== null &&
    ('statusCode' in reason || 'response' in reason || 'responseHeaders' in reason);

  // Image load errors: Event with img target, or Event-like object (duck-typing for cross-realm safety)
  const isTileImageError =
    typeof reason === 'object' &&
    reason !== null &&
    (reason instanceof Event || (reason.target != null && (reason.target instanceof HTMLImageElement || reason.target?.tagName === 'IMG')));

  if (isCesiumRequestError || isTileImageError) {
    event.preventDefault();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    const displayMsg = reason?.message ?? reason?.toString?.();
    if (typeof displayMsg === 'string' && displayMsg && displayMsg !== '[object Object]') {
      console.warn('[Cesium] Tile/imagery request failed (transient, e.g. Vite restart):', displayMsg);
    } else {
      console.warn('[Cesium] Tile/imagery request failed (transient). Refresh the page if the map stops rendering.');
    }
  }
});

void import('./renderApp.jsx');
