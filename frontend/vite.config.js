/**
 * Vector Atlas Geospatial — Primary app. Cesium + Vite.
 * Cesium static assets copied to /cesiumStatic (see Cesium docs).
 */
import { extname, resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';

/** Avoid duplicate Cesium static middleware if configureServer runs more than once */
const cesiumStaticDevAttached = Symbol('vectoratlas-cesium-static-dev');

const repoRoot = resolve(import.meta.dirname, '..');
const appDir = import.meta.dirname;
const cesiumLocal = resolve(appDir, 'node_modules/cesium/Build/Cesium');
const cesiumRoot = resolve(repoRoot, 'node_modules/cesium/Build/Cesium');
const cesiumSource = existsSync(resolve(cesiumLocal, 'ThirdParty')) ? cesiumLocal : cesiumRoot;
const cesiumBaseUrl = 'cesiumStatic';
// Cesium package root — alias to dir so "cesium" and "cesium/Build/..." resolve correctly.
const cesiumPkgRoot = existsSync(resolve(appDir, 'node_modules/cesium/package.json'))
  ? resolve(appDir, 'node_modules/cesium')
  : resolve(repoRoot, 'node_modules/cesium');

/** AI infra GeoJSON: prefer shared apps/web copy; fall back to vendored frontend/src/data or v2 layout. */
function resolveV2DataDir() {
  const marker = 'supercomputers.json';
  const candidates = [
    resolve(repoRoot, 'apps/web/src/data'),
    resolve(appDir, 'src/data'),
    resolve(repoRoot, 'v2/apps/web/src/data'),
  ];
  for (const dir of candidates) {
    if (existsSync(resolve(dir, marker))) return dir;
  }
  console.warn(
    `[vite] @v2data: missing ${marker}. Tried:\n  ${candidates.join('\n  ')}\n` +
      '  Fix: ensure apps/web/src/data exists or keep copies under frontend/src/data.',
  );
  return candidates[0];
}
const v2dataDir = resolveV2DataDir();

function stripMountedPrefix(rawUrl, prefix) {
  if (!rawUrl) return '/';
  if (rawUrl === prefix) return '/';
  if (rawUrl.startsWith(`${prefix}/`)) return rawUrl.slice(prefix.length) || '/';
  if (rawUrl.startsWith(`${prefix}?`)) return rawUrl.slice(prefix.length) || '/';
  return rawUrl;
}

function cesiumDevAssetsPlugin() {
  const mimeTypes = {
    '.css': 'text/css',
    '.gif': 'image/gif',
    '.glb': 'model/gltf-binary',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ktx2': 'image/ktx2',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.webp': 'image/webp',
    '.xml': 'application/xml',
  };

  /** Dev + preview: without this, /cesiumStatic/* falls through to index.html (wrong MIME → Cesium breaks). */
  function attachCesiumStaticMiddleware(server) {
    if (server[cesiumStaticDevAttached]) return;
    server[cesiumStaticDevAttached] = true;

    const localBase = resolve(import.meta.dirname, 'node_modules', 'cesium', 'Build', 'Cesium');
    const rootBase = resolve(repoRoot, 'node_modules', 'cesium', 'Build', 'Cesium');
    const base = existsSync(localBase) ? localBase : rootBase;

    const cesiumHandler = (req, res, next) => {
      const rawUrl = req.originalUrl || req.url || '';
      if (!(rawUrl === '/cesiumStatic' || rawUrl.startsWith('/cesiumStatic/')))
        return next();
      const stripped = stripMountedPrefix(rawUrl, '/cesiumStatic');
      let pathname = '';
      try {
        pathname = decodeURIComponent(stripped.replace(/^\/+/, '').replace(/\?.*$/, '').split('#')[0] || '');
      } catch {
        return next();
      }
      for (const dir of ['ThirdParty', 'Workers', 'Assets', 'Widgets']) {
        if (pathname.startsWith(`${dir}/`) || pathname === dir) {
          try {
            const rel = pathname.startsWith(`${dir}/`) ? pathname.slice(dir.length + 1) : '';
            const file = resolve(base, dir, rel);
            const dirResolved = resolve(base, dir);
            if (!file.startsWith(dirResolved) && file !== dirResolved) return next();
            const data = readFileSync(file);
            const ct = mimeTypes[extname(file).toLowerCase()] || 'application/octet-stream';
            res.setHeader('content-type', ct);
            res.setHeader('cache-control', 'public, max-age=3600');
            res.end(data);
          } catch (e) {
            // Do not call next(): SPA htmlFallback would return index.html and break Cesium
            // (JSON.parse / wrong MIME on .json and .css).
            if (process.env.DEBUG) {
              console.warn('[cesiumStatic] asset miss:', pathname, e?.message || e);
            }
            res.statusCode = 404;
            res.setHeader('content-type', 'text/plain; charset=utf-8');
            res.end(`Cesium static asset not found: ${pathname}`);
          }
          return;
        }
      }
      next();
    };
    // Register with .use() only — this plugin is listed first so we run before other
    // configureServer hooks; mutating connect's stack can fail across Vite versions.
    server.middlewares.use(cesiumHandler);
  }

  return {
    name: 'experimental-cesium-dev-assets',
    enforce: 'pre',
    configureServer(server) {
      attachCesiumStaticMiddleware(server);
    },
    configurePreviewServer(server) {
      attachCesiumStaticMiddleware(server);
    },
  };
}

export default defineConfig({
  envDir: repoRoot,
  plugins: [
    // Cesium static + dev APIs must register before SPA fallback; keep this first among pre plugins.
    cesiumDevAssetsPlugin(),
    react(),
    // Same as apps/web: real Connect app (not nested) so /api/acled, /api/disruptions, /v2/map/* work
    viteStaticCopy({
      targets: existsSync(resolve(cesiumSource, 'ThirdParty'))
        ? [
            { src: resolve(cesiumSource, 'ThirdParty'), dest: cesiumBaseUrl },
            { src: resolve(cesiumSource, 'Workers'), dest: cesiumBaseUrl },
            { src: resolve(cesiumSource, 'Assets'), dest: cesiumBaseUrl },
            { src: resolve(cesiumSource, 'Widgets'), dest: cesiumBaseUrl },
          ]
        : [],
    }),
  ],
  base: '/',
  optimizeDeps: {
    // Pre-bundle Cesium and @cesium/engine to avoid hundreds of on-the-fly requests that
    // cause NS_ERROR_CORRUPTED_CONTENT and empty MIME type. Workers still load from /cesiumStatic.
    // Force mersenne-twister to pre-bundle as transitive dep first (fixes dynamic require in Cesium)
    include: ['cesium', '@cesium/engine', 'mersenne-twister', '@cesium/engine > mersenne-twister', 'urijs', 'grapheme-splitter'],
    // Pre-bundled deps skip Vite's top-level `define`; without this, Cesium uses
    // import.meta.url (points at .vite/deps/) → Assets/Workers 404 as HTML → JSON.parse / MIME errors.
    esbuildOptions: {
      define: {
        __dirname: JSON.stringify('/'),
        __filename: JSON.stringify('/index.js'),
        CESIUM_BASE_URL: JSON.stringify(`/${cesiumBaseUrl}`),
      },
    },
  },
  define: {
    // Must match path Cesium uses to load Workers, Assets, ThirdParty, Widgets
    CESIUM_BASE_URL: JSON.stringify(`/${cesiumBaseUrl}`),
    // Cesium's CJS build expects __dirname; undefined in browser. Use '' so path.join works.
    __dirname: JSON.stringify(''),
  },
  resolve: {
    dedupe: ['grapheme-splitter'],
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
      '@v2data': v2dataDir,
      // Point to package root so "cesium" and "cesium/Build/..." both resolve.
      cesium: cesiumPkgRoot,
      // mersenne-twister is CommonJS-only; Cesium expects ESM default export.
      // Use ESM shim so Vite can bundle it (CJS shim's require() fails at runtime in browser)
      'mersenne-twister': resolve(import.meta.dirname, 'cesium-mersenne-shim.js'),
      // urijs is CommonJS-only; Cesium's getAbsoluteUri expects ESM default export
      urijs: resolve(import.meta.dirname, 'cesium-urijs-shim.js'),
      // grapheme-splitter is CommonJS-only; Cesium's LabelCollection expects ESM default export.
      // Use ESM shim so Vite can bundle (CJS shim's dynamic require fails at runtime in browser).
      'grapheme-splitter': resolve(import.meta.dirname, 'cesium-grapheme-splitter-shim.js'),
      // Cesium (and deps) use Node's path; polyfill for browser
      path: 'path-browserify',
    },
  },
  server: {
    port: 8082,
    strictPort: true,
    hmr: {
      protocol: 'ws',
      host: 'localhost',
      clientPort: 8082,
    },
    fs: { allow: [resolve(import.meta.dirname, '..'), resolve(repoRoot, 'node_modules')] },
    proxy: {
      '/api/telegeography/cable': {
        target: 'https://www.submarinecablemap.com',
        changeOrigin: true,
        rewrite: () => '/api/v3/cable/cable-geo.json',
      },
      '/api/land-geojson': {
        target: 'https://raw.githubusercontent.com',
        changeOrigin: true,
        rewrite: () => '/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson',
      },
      '/api/wm': {
        target: 'https://api.worldmonitor.app',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/wm/, '/api'),
      },
      '/v2/graph': {
        target: 'http://localhost:8092',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/v2\/graph/, ''),
      },
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
