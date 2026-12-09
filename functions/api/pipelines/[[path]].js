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

/** Workers AI answers either { response } (older) or an OpenAI-style chat.completion. */
function aiText(out) {
  const r = out?.response ?? out?.result?.response ?? out?.choices?.[0]?.message?.content ?? out?.result?.choices?.[0]?.message?.content;
  if (r && typeof r === 'object') return JSON.stringify(r);
  return typeof r === 'string' ? r : typeof out === 'string' ? out : '';
}

/** Merge only the keys the AI says to change onto the current spec, so earlier choices survive. */
function applyChanges(current, ch, cols) {
  const next = JSON.parse(JSON.stringify(current));
  if (ch.source && typeof ch.source === 'object' && ch.source.kind) next.source = ch.source.kind === 'upload' ? { kind: 'upload' } : { kind: 'feed', feed: ch.source.feed === 'border' ? 'border' : 'federal-register' };
  if (ch.mapping && typeof ch.mapping === 'object') for (const f of FIELDS) if (f in ch.mapping) next.mapping[f] = !ch.mapping[f] || (cols.length && !cols.includes(ch.mapping[f])) ? '' : String(ch.mapping[f]);
  if (ch.defaults && typeof ch.defaults === 'object') for (const k of ['origin', 'mode', 'usmca']) if (k in ch.defaults) next.defaults[k] = ch.defaults[k];
  if (ch.schedule === 'daily' || ch.schedule === 'manual') next.schedule = ch.schedule;
  return validateSpec(next, cols.length ? cols : null);
}

async function draft(env, { description, columns, sample, current, hasInput }) {
  const cols = (columns || []).map(String).slice(0, 80);
  const base = current ? validateSpec(current, cols.length ? cols : null) : validateSpec({ mapping: autoMap(cols), source: { kind: cols.length ? 'upload' : 'feed', feed: 'federal-register' } }, cols.length ? cols : null);
  if (!current && cols.length) base.mapping = { ...autoMap(cols), ...base.mapping };
  const fallback = { spec: base, by: 'rules', name: null, explanation: '' };
  if (!env.AI) return current ? { ...fallback, note: 'AI is unavailable right now, so nothing was changed.' } : fallback;
  const fieldHelp = `Fields a shipments file can map (to an EXACT column name, or "" for none): ${FIELDS.join(', ')}.
pickup and delivery are location columns (a city, a hub or terminal name, or coordinates) used to link each load to its nearest seaports, rail ramps, air cargo terminals and truck parking; crossing is the US port of entry.
Defaults: origin = country assumed when a row has none ("" for none); mode = truck|rail|ocean|air, used when a row has no mode; usmca = true only if the user says the goods qualify for USMCA.
Sources: {"kind":"upload"} prices a shipments file; {"kind":"feed","feed":"federal-register"} tracks new tariff notices; {"kind":"feed","feed":"border"} tracks CBP truck border waits.
Schedule: "daily" rebuilds automatically every morning; "manual" only when the user clicks Build.`;
  const prompt = current
    ? `You edit a tariff data pipeline for a US trucking or logistics team.
Current pipeline: ${JSON.stringify(current)}
${fieldHelp}
Return ONLY one JSON object: {"changes": {...}, "explanation": "..."}.
"changes" holds ONLY what the user's request asks to change, using any of the keys source, mapping, defaults, schedule (and name if they ask to rename). Do not repeat settings that stay the same, and never invent a value the user did not ask for. Only set defaults.origin if the user explicitly says which country to assume for rows that have none. If the request changes nothing, return {"changes": {}, "explanation": "why"}.
"explanation" is one plain sentence describing the change.
Columns in the file: ${JSON.stringify(cols)}
Sample rows: ${JSON.stringify((sample || []).slice(0, 3)).slice(0, 1500)}
User request: ${String(description || '').slice(0, 1200)}`
    : `You build tariff data pipelines for US trucking, freight brokerage and import logistics teams. The user wants a NEW pipeline.
${fieldHelp}
Return ONLY one JSON object with keys: name, source, mapping, defaults, schedule, explanation.
- name: a short pipeline name (max 6 words).
- source:${cols.length ? ' A file is attached, so use "upload" unless the user clearly asks for a feed.' : ' No file is attached.'}
- mapping (uploads only): every field, mapped to an exact column or "".
- defaults: leave origin "" and usmca false unless the user says otherwise.
- schedule: "daily" if the user wants it refreshed or monitored automatically, else "manual".
- explanation: one or two plain sentences telling the user what the pipeline will do.
Columns: ${JSON.stringify(cols)}
Sample rows: ${JSON.stringify((sample || []).slice(0, 3)).slice(0, 1500)}
User request: ${String(description || '').slice(0, 1200)}`;
  try {
    const out = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: [{ role: 'user', content: prompt }], max_tokens: 700, temperature: 0 });
    const text = aiText(out);
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return current ? { ...fallback, note: 'The AI answer was not usable, so nothing was changed. Try rewording the request.' } : { ...fallback, note: 'The AI answer was not usable; columns were matched by name.' };
    const raw = JSON.parse(m[0]);
    if (current) {
      const ch = raw.changes && typeof raw.changes === 'object' ? raw.changes : {};
      const spec = applyChanges(base, ch, cols);
      const needsFile = spec.source.kind === 'upload' && !hasInput;
      return { spec, by: 'ai', name: ch.name ? String(ch.name).slice(0, 80) : null, explanation: String(raw.explanation || '').slice(0, 400), needsFile };
    }
    if (raw.source?.kind === 'upload' && !cols.length) return { ...fallback, spec: validateSpec({ ...raw, source: { kind: 'upload' } }), by: 'ai', name: raw.name || null, explanation: raw.explanation || '', needsFile: true };
    const spec = validateSpec(raw, cols.length ? cols : null);
    if (spec.source.kind === 'upload') for (const f of FIELDS) if (!spec.mapping[f] && base.mapping?.[f]) spec.mapping[f] = base.mapping[f];
    return { spec, by: 'ai', name: String(raw.name || '').slice(0, 80) || null, explanation: String(raw.explanation || '').slice(0, 400) };
  } catch (e) {
    return { ...fallback, note: `AI drafting unavailable (${String(e.message || e).slice(0, 80)})${current ? ', so nothing was changed' : '; columns were matched by name'}.` };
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
      if (spec.source.kind === 'upload' && !cols) {
        const has = await env.DB.prepare('SELECT 1 FROM pipeline_inputs WHERE pipeline_id = ? LIMIT 1').bind(p.id).first();
        if (!has) return json({ ok: false, error: 'This change makes it a shipments-file pipeline, but no file has been uploaded. Upload a file with the change, or keep the feed.' }, { status: 400 });
      }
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
