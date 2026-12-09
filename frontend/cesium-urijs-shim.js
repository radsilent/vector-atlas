/**
 * ESM shim for urijs (CJS-only). Cesium's getAbsoluteUri expects ESM default export.
 * Import from the actual package path to avoid alias recursion.
 */
import URI from './node_modules/urijs/src/URI.js';
export default URI;
