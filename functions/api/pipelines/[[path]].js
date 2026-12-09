/**
 * Pipelines for the signed-in user.
 *   GET    /api/pipelines                 list with last run
 *   POST   /api/pipelines                 { name, spec, upload?: { rows, columns, sourceName } }
 *   GET    /api/pipelines/:id             pipeline, input versions, runs (lineage)
 *   PUT    /api/pipelines/:id             { name?, spec?, upload? }  (an upload adds an input version)
 *   POST   /api/pipelines/:id/run         run now
 *   DELETE /api/pipelines/:id             delete it and the shipments it wrote
 *   GET    /api/pipelines/:id/input?version=N   first 200 rows of an input version
 *   GET    /api/pipelines/:id/output         priced shipments the latest run wrote
 *   POST   /api/pipelines/draft           { description, columns, sample } -> AI-drafted spec
 */
import { json } from '../../lib/tariff-http.js';
import { whoIs } from '../../lib/identity.js';
import { validateSpec, autoMap, runPipeline, MAX_ROWS, FIELDS } from '../../lib/pipeline.js';

const id = () => `pl_${Date.now().toString(36)}${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;

async function saveUpload(env, pipelineId, upload) {
  const rows = Array.isArray(upload?.rows) ? upload.rows.slice(0, MAX_ROWS) : null;
  const columns = Array.isArray(upload?.columns) ? upload.columns.map((c) => String(c).slice(0, 120)).slice(0, 80) : null;
  if (!rows || !columns) return null;
  const body = JSON.stringify(rows);
  if (body.length > 1_800_000) throw new Error('That file is too large. Keep uploads under about 1.5 MB or 5,000 rows.');
  const last = await env.DB.prepare('SELECT MAX(version) v FROM pipeline_inputs WHERE pipeline_id = ?').bind(pipelineId).first();
  const version = (last?.v || 0) + 1;
  await env.DB.prepare('INSERT INTO pipeline_inputs (pipeline_id, version, rows, columns, source_name) VALUES (?, ?, ?, ?, ?)')
    .bind(pipelineId, version, body, JSON.stringify(columns), String(upload.sourceName || 'upload').slice(0, 120)).run();
  return { version, columns };
}

async function draft(env, { description, columns, sample, current }) {
  const cols = (columns || []).map(String).slice(0, 80);
  const base = current ? validateSpec(current, cols.length ? cols : null) : validateSpec({ mapping: autoMap(cols), source: { kind: cols.length ? 'upload' : 'feed', feed: 'federal-register' } }, cols.length ? cols : null);
  if (!current && cols.length) base.mapping = { ...autoMap(cols), ...base.mapping };
  const fallback = { spec: base, by: 'rules', name: null, explanation: '' };
  if (!env.AI) return fallback;
  const prompt = `You build tariff data pipelines for US trucking, freight brokerage and import logistics teams.
${current ? `The user wants to CHANGE this existing pipeline: ${JSON.stringify(current)}` : 'The user wants a NEW pipeline.'}
Return ONLY one JSON object with keys: name, source, mapping, defaults, schedule, explanation.
- name: a short pipeline name (max 6 words).
- source: {"kind":"upload"} to price a shipments/loads file, {"kind":"feed","feed":"federal-register"} to track new tariff notices, or {"kind":"feed","feed":"border"} for CBP truck border wait times.${cols.length ? ' A file is attached, so use "upload" unless the user clearly asks for a feed.' : ' No file is attached.'}
- mapping (uploads only): map each of these fields to an EXACT column name from the list, or "" if absent: ${FIELDS.join(', ')}.
- defaults: {"origin": country to assume when a row has none, or "", "mode": one of truck|rail|ocean|air, "usmca": true only if the user says goods qualify for USMCA}.
- schedule: "daily" if the user wants it refreshed or monitored automatically, else "manual".
- explanation: one or two plain sentences telling the user what the pipeline will do.
Columns: ${JSON.stringify(cols)}
Sample rows: ${JSON.stringify((sample || []).slice(0, 3)).slice(0, 1500)}
User request: ${String(description || '').slice(0, 1200)}`;
  try {
    const out = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: [{ role: 'user', content: prompt }], max_tokens: 700, temperature: 0 });
    const text = String(out?.response ?? out?.result?.response ?? (typeof out === 'object' ? JSON.stringify(out?.response ?? '') : out));
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return { ...fallback, note: 'The AI answer was not usable; columns were matched by name.' };
    const raw = JSON.parse(m[0]);
    if (raw.source?.kind === 'upload' && !cols.length && !current) return { ...fallback, spec: validateSpec({ ...raw, source: { kind: 'upload' } }), by: 'ai', name: raw.name || null, explanation: raw.explanation || '', needsFile: true };
    const spec = validateSpec(raw, cols.length ? cols : null);
    if (spec.source.kind === 'upload') for (const f of FIELDS) if (!spec.mapping[f] && base.mapping?.[f] && !(current && f in (raw.mapping || {}))) spec.mapping[f] = base.mapping[f];
    return { spec, by: 'ai', name: String(raw.name || '').slice(0, 80) || null, explanation: String(raw.explanation || '').slice(0, 400) };
  } catch (e) {
    return { ...fallback, note: `AI drafting unavailable (${String(e.message || e).slice(0, 80)}); columns were matched by name.` };
  }
}

export async function onRequest({ request, env, params }) {
  const owner = await whoIs(request, env);
  if (!owner) return json({ ok: false, signin: true, error: 'Sign in to build pipelines.' }, { status: 401 });
  const [pid, action] = params.path || [];
  const method = request.method;
  const body = ['POST', 'PUT'].includes(method) ? await request.json().catch(() => ({})) : {};

  try {
    if (pid === 'draft' && method === 'POST') return json({ ok: true, ...(await draft(env, body)) });

    if (!pid && method === 'GET') {
      const { results } = await env.DB.prepare(`SELECT p.id, p.name, p.schedule, p.spec, p.updated_at,
          (SELECT json_object('id', r.id, 'status', r.status, 'started', r.started_at, 'stats', r.stats, 'error', r.error) FROM pipeline_runs r WHERE r.pipeline_id = p.id ORDER BY r.started_at DESC LIMIT 1) last
        FROM pipelines p WHERE p.owner = ? ORDER BY p.updated_at DESC`).bind(owner).all();
      return json({ ok: true, pipelines: results.map((r) => ({ ...r, spec: JSON.parse(r.spec), last: r.last ? JSON.parse(r.last) : null })) });
    }

    if (!pid && method === 'POST') {
      const count = await env.DB.prepare('SELECT COUNT(*) n FROM pipelines WHERE owner = ?').bind(owner).first();
      if (count.n >= 25) return json({ ok: false, error: 'You can have up to 25 pipelines.' }, { status: 400 });
      const newId = id();
      const cols = Array.isArray(body.upload?.columns) ? body.upload.columns : null;
      const spec = validateSpec(body.spec, cols);
      await env.DB.prepare('INSERT INTO pipelines (id, owner, name, spec, schedule) VALUES (?, ?, ?, ?, ?)')
        .bind(newId, owner, String(body.name || 'Untitled pipeline').slice(0, 80), JSON.stringify(spec), spec.schedule).run();
      if (body.upload) await saveUpload(env, newId, body.upload);
      return json({ ok: true, id: newId });
    }

    const p = pid ? await env.DB.prepare('SELECT * FROM pipelines WHERE id = ? AND owner = ?').bind(pid, owner).first() : null;
    if (!p) return json({ ok: false, error: 'Pipeline not found' }, { status: 404 });

    if (action === 'run' && method === 'POST') {
      const out = await runPipeline(env, owner, p.id);
      return json(out, { status: out.ok ? 200 : 400 });
    }
    if (action === 'input' && method === 'GET') {
      const v = Number(new URL(request.url).searchParams.get('version')) || null;
      const row = v
        ? await env.DB.prepare('SELECT * FROM pipeline_inputs WHERE pipeline_id = ? AND version = ?').bind(p.id, v).first()
        : await env.DB.prepare('SELECT * FROM pipeline_inputs WHERE pipeline_id = ? ORDER BY version DESC LIMIT 1').bind(p.id).first();
      if (!row) return json({ ok: true, columns: [], rows: [], total: 0 });
      const rows = JSON.parse(row.rows);
      return json({ ok: true, version: row.version, sourceName: row.source_name, columns: JSON.parse(row.columns), rows: rows.slice(0, 200), total: rows.length });
    }
    if (action === 'output' && method === 'GET') {
      const { results } = await env.DB.prepare('SELECT id, label, props, run_id FROM nodes WHERE owner = ? AND id LIKE ? LIMIT 2000').bind(owner, `shipment:${p.id}:%`).all();
      const rows = results.map((n) => ({ id: n.id, reference: n.label, run: n.run_id, ...JSON.parse(n.props) })).sort((a, b) => (a.row || 0) - (b.row || 0));
      return json({ ok: true, rows: rows.slice(0, 1000), total: rows.length });
    }
    if (method === 'GET') {
      const { results: inputs } = await env.DB.prepare('SELECT version, columns, source_name, created_at, length(rows) bytes FROM pipeline_inputs WHERE pipeline_id = ? ORDER BY version DESC').bind(p.id).all();
      const { results: runs } = await env.DB.prepare('SELECT * FROM pipeline_runs WHERE pipeline_id = ? ORDER BY started_at DESC LIMIT 25').bind(p.id).all();
      return json({ ok: true, pipeline: { ...p, spec: JSON.parse(p.spec) }, inputs: inputs.map((i) => ({ ...i, columns: JSON.parse(i.columns) })), runs: runs.map((r) => ({ ...r, stats: r.stats ? JSON.parse(r.stats) : null })) });
    }
    if (method === 'PUT') {
      let cols = null;
      if (body.upload) cols = (await saveUpload(env, p.id, body.upload))?.columns || null;
      const spec = body.spec ? validateSpec(body.spec, cols) : JSON.parse(p.spec);
      await env.DB.prepare("UPDATE pipelines SET name = ?, spec = ?, schedule = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(String(body.name || p.name).slice(0, 80), JSON.stringify(spec), spec.schedule, p.id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM edges WHERE owner = ? AND src LIKE ?').bind(owner, `shipment:${p.id}:%`),
        env.DB.prepare('DELETE FROM nodes WHERE owner = ? AND id LIKE ?').bind(owner, `shipment:${p.id}:%`),
        env.DB.prepare('DELETE FROM pipeline_runs WHERE pipeline_id = ?').bind(p.id),
        env.DB.prepare('DELETE FROM pipeline_inputs WHERE pipeline_id = ?').bind(p.id),
        env.DB.prepare('DELETE FROM pipelines WHERE id = ?').bind(p.id),
      ]);
      return json({ ok: true });
    }
    return json({ ok: false, error: 'Not found' }, { status: 404 });
  } catch (e) {
    return json({ ok: false, error: String(e.message || e) }, { status: 500 });
  }
}
