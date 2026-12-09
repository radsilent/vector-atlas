/**
 * The signed-in user's trade graph.
 *   GET /api/graph                       nodes and links (up to 4,000 nodes)
 *   GET /api/graph/impact?node=<id>&delta=<pct>
 *       shipments tied to a country, HTS code or tariff program, their current duties, and
 *       the extra cost if that duty rose by <delta> points ("what does this change hit")
 *   GET /api/graph/node?id=<id>          one node, its links and the run that wrote it (lineage)
 */
import { json } from '../../lib/tariff-http.js';
import { whoIs } from '../../lib/identity.js';

const parse = (r) => ({ ...r, props: JSON.parse(r.props || '{}') });

export async function onRequestGet({ request, env, params }) {
  const owner = await whoIs(request, env);
  if (!owner) return json({ ok: false, signin: true, error: 'Sign in to see your trade graph.' }, { status: 401 });
  const url = new URL(request.url);
  const action = (params.path || [])[0];

  if (!action) {
    const { results: nodes } = await env.DB.prepare('SELECT id, type, label, props, run_id FROM nodes WHERE owner = ? LIMIT 4000').bind(owner).all();
    const { results: edges } = await env.DB.prepare('SELECT src, dst, type, props FROM edges WHERE owner = ? LIMIT 12000').bind(owner).all();
    return json({ ok: true, nodes: nodes.map(parse), edges: edges.map(parse) });
  }

  if (action === 'node') {
    const nid = url.searchParams.get('id') || '';
    const n = await env.DB.prepare('SELECT * FROM nodes WHERE owner = ? AND id = ?').bind(owner, nid).first();
    if (!n) return json({ ok: false, error: 'Not found' }, { status: 404 });
    const { results: out } = await env.DB.prepare('SELECT e.dst id, e.type, n.label, n.type ntype FROM edges e LEFT JOIN nodes n ON n.owner = e.owner AND n.id = e.dst WHERE e.owner = ? AND e.src = ? LIMIT 200').bind(owner, nid).all();
    const { results: inc } = await env.DB.prepare('SELECT e.src id, e.type, n.label, n.type ntype FROM edges e LEFT JOIN nodes n ON n.owner = e.owner AND n.id = e.src WHERE e.owner = ? AND e.dst = ? LIMIT 200').bind(owner, nid).all();
    const run = n.run_id ? await env.DB.prepare('SELECT r.id, r.started_at, r.input_version, p.name pipeline FROM pipeline_runs r JOIN pipelines p ON p.id = r.pipeline_id WHERE r.id = ?').bind(n.run_id).first() : null;
    return json({ ok: true, node: parse(n), out, in: inc, lineage: run });
  }

  if (action === 'impact') {
    const nid = url.searchParams.get('node') || '';
    const delta = Math.max(-100, Math.min(200, Number(url.searchParams.get('delta')) || 0));
    // Shipments one hop away (shipment -> node), or two hops through an HTS code (shipment -> hts -> program).
    const { results } = await env.DB.prepare(`
      SELECT DISTINCT s.id, s.label, s.props FROM nodes s
      WHERE s.owner = ?1 AND s.type = 'Shipment' AND (
        EXISTS (SELECT 1 FROM edges e WHERE e.owner = ?1 AND e.src = s.id AND e.dst = ?2)
        OR EXISTS (SELECT 1 FROM edges a JOIN edges b ON b.owner = a.owner AND b.src = a.dst
                   WHERE a.owner = ?1 AND a.src = s.id AND b.dst = ?2)
      ) LIMIT 5000`).bind(owner, nid).all();
    const ships = results.map(parse);
    const value = ships.reduce((t, s) => t + (s.props.value || 0), 0);
    const duties = ships.reduce((t, s) => t + (s.props.duties || 0), 0);
    const extra = (value * delta) / 100;
    return json({
      ok: true, node: nid, delta, shipments: ships.length,
      value: Math.round(value * 100) / 100, duties: Math.round(duties * 100) / 100, extra: Math.round(extra * 100) / 100,
      top: ships.sort((a, b) => (b.props.duties || 0) - (a.props.duties || 0)).slice(0, 25).map((s) => ({ id: s.id, label: s.label, ...s.props })),
    });
  }
  return json({ ok: false, error: 'Not found' }, { status: 404 });
}
