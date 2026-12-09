/**
 * ESM shim for grapheme-splitter (CJS-only). Cesium's LabelCollection expects ESM default export.
 * Import from the actual package path to avoid alias recursion.
 */
import GraphemeSplitter from './node_modules/grapheme-splitter/index.js';
export default GraphemeSplitter;
