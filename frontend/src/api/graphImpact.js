/**
 * Graph Query API — impact analysis (downstream failure propagation).
 * Returns null when the endpoint is unavailable so the UI can fall back
 * to local-only impact metrics.
 *
 * In dev, /v2/graph is proxied to graph-query-api (localhost:8092).
 * In prod, set VITE_GRAPH_API_BASE (e.g. /api/v2-graph) if graph-query-api is proxied.
 */

const GRAPH_API_BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GRAPH_API_BASE) || '';

export function lensGraphToApiGraph(nodes, edges) {
  return {
    nodes: (nodes || []).map((node) => ({
      id: node.id,
      type: node.kind ?? node.type,
      label: node.label,
    })),
    edges: (edges || []).map((edge) => ({
      from: edge.from,
      to: edge.to,
      type: edge.type,
      weight: typeof edge.distance_km === 'number' ? edge.distance_km : 1,
    })),
  };
}

export async function fetchImpact(lensGraph, failedNodeId) {
  if (!failedNodeId || !lensGraph?.nodes?.length) return null;

  const graph = lensGraphToApiGraph(lensGraph.nodes, lensGraph.edges);
  const base = GRAPH_API_BASE || '';
  const url = `${base}/v2/graph/query/impact`.replace(/([^:]\/)\/+/g, '$1');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ graph, failed_node: failedNodeId }),
    });
    if (!res.ok) return null;

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const text = await res.text();
    if (!contentType.includes('application/json')) return null;

    return JSON.parse(text);
  } catch {
    return null;
  }
}
