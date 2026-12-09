/**
 * Data pipelines workspace: shipments files and live feeds -> duty exposure -> the trade graph.
 * Left: pipelines. Centre: the build graph of a pipeline's stages. Right: the selected stage.
 * Bottom: the data at that stage (preview, schema), health checks and build history.
 */
import React, { useEffect, useState } from 'react';
import { colors, fonts } from '../theme.js';
import { pipelinesApi, money } from '../tariffs/api.js';
import { readTable } from '../tariffs/readTable.js';
import { graphApi } from '../tariffs/api.js';
import { page, card, label, input, button, Header, Badge, Notice, Spinner } from '../tariffs/ui.jsx';
import SignInPanel from '../components/SignInPanel.jsx';

const FIELD_LABELS = {
  hts: 'HTS code', origin: 'Country of origin', value: 'Customs value (USD)', mode: 'Transport mode',
  crossing: 'Port or crossing', pickup: 'Pickup location', delivery: 'Delivery location', quantity: 'Quantity', reference: 'Load or PO reference', date: 'Ship date',
};
const SOURCES = [
  ['upload', 'Shipments file', 'CSV or Excel of loads: HTS code, origin, value. Priced line by line and added to the graph.'],
  ['federal-register', 'Tariff notices feed', 'New Federal Register tariff documents, linked to the codes and countries in your graph.'],
  ['border', 'Border waits feed', 'CBP truck wait times at every land crossing, as Crossing nodes.'],
];
const STATUS = { pass: colors.pass, warn: colors.warn, fail: colors.fail, ok: colors.pass, failed: colors.fail, running: colors.warn };
const KIND_COLOR = { source: '#60a5fa', transform: '#a78bfa', dataset: '#34d399', ontology: '#fbbf24' };
const th = { textAlign: 'left', padding: '6px 10px', color: colors.textSecondary, borderBottom: `1px solid ${colors.border}`, whiteSpace: 'nowrap', position: 'sticky', top: 0, background: colors.surface, fontWeight: 600, fontSize: 11 };
const td = { padding: '5px 10px', whiteSpace: 'nowrap', borderBottom: `1px solid ${colors.borderMuted}`, fontFamily: fonts.mono, fontSize: 11 };

function ago(ts) {
  if (!ts) return '';
  const t = new Date(`${ts.replace(' ', 'T')}Z`).getTime();
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}
function runMs(r) {
  if (!r?.finished_at) return null;
  return new Date(`${r.finished_at.replace(' ', 'T')}Z`) - new Date(`${r.started_at.replace(' ', 'T')}Z`);
}
function inferType(values) {
  const v = values.filter((x) => x != null && String(x).trim() !== '');
  if (!v.length) return 'empty';
  if (v.every((x) => /^\d{4}\.\d{2}(\.\d{2}){0,2}$|^\d{6,10}$/.test(String(x).trim()))) return 'hts';
  if (v.every((x) => /^\d{4}-\d{2}-\d{2}/.test(String(x)))) return 'date';
  if (v.every((x) => !Number.isNaN(Number(String(x).replace(/[$,]/g, ''))))) return 'number';
  return 'string';
}
function Dot({ color, size = 8 }) {
  return <span style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', background: color, flex: 'none' }} />;
}
function Stat({ k, v, strong }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, padding: '3px 0' }}>
      <span style={{ color: colors.textSecondary }}>{k}</span>
      <span style={{ fontFamily: fonts.mono, color: strong ? colors.textPrimary : colors.textPrimary, fontWeight: strong ? 700 : 400 }}>{v}</span>
    </div>
  );
}

export default function Pipelines({ onOpenGraph }) {
  const [list, setList] = useState(null);
  const [signin, setSignin] = useState(false);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = () => pipelinesApi.list().then((d) => {
    setList(d.pipelines); setSignin(false);
    setOpenId((cur) => cur || d.pipelines[0]?.id || null);
    if (!d.pipelines.length) setCreating(true);
  }).catch((e) => (e.signin ? setSignin(true) : setError(e.message)));
  useEffect(() => { load(); }, []);

  if (signin) {
    return (
      <div style={page}>
        <Header title="Data pipelines">Bring in your shipments and live trade feeds, price every load, and build a trade graph you can query.</Header>
        <SignInPanel onDone={() => load()} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0, background: colors.bg }}>
      <aside style={{ width: 250, flex: 'none', borderRight: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', minHeight: 0, background: colors.surface }}>
        <div style={{ padding: '12px 12px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textSecondary, fontWeight: 700 }}>Pipelines</span>
          <button type="button" onClick={() => setCreating(true)} style={{ ...button(true), height: 26, padding: '0 10px', fontSize: 12 }}>New</button>
        </div>
        <div style={{ overflow: 'auto', flex: 1 }}>
          {!list && <div style={{ padding: 12 }}><Spinner text="Loading" /></div>}
          {list?.map((p) => {
            const kind = p.spec.source.kind === 'upload' ? 'upload' : p.spec.source.feed;
            const st = p.last?.status;
            const active = p.id === openId && !creating;
            return (
              <button key={p.id} type="button" onClick={() => { setOpenId(p.id); setCreating(false); }}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px', border: 0, borderLeft: `3px solid ${active ? colors.primary : 'transparent'}`, background: active ? colors.primaryMuted : 'transparent', color: colors.textPrimary, cursor: 'pointer' }}>
                <div style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 13, fontWeight: 600 }}>
                  <Dot color={STATUS[st] || colors.textMuted} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                </div>
                <div style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2, paddingLeft: 15 }}>
                  {SOURCES.find((s) => s[0] === kind)?.[1]} · {p.schedule === 'daily' ? 'daily' : 'manual'}{p.last ? ` · ${ago(p.last.started)}` : ''}
                </div>
              </button>
            );
          })}
        </div>
      </aside>
      <main style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {error && <div style={{ padding: 12 }}><Notice tone="bad">{error}</Notice></div>}
        {creating && (
          <div style={page}>
            <Header title="New pipeline">
              Pick a source, describe what you want in plain words, and the AI drafts the mapping and schedule. Check it, then build.
            </Header>
            <NewPipeline onCancel={() => setCreating(false)} onDone={(id) => { setCreating(false); setOpenId(id); load(); }} />
          </div>
        )}
        {!creating && openId && <Workspace key={openId} id={openId} onChanged={load} onDeleted={() => { setOpenId(null); load(); }} onOpenGraph={onOpenGraph} />}
        {!creating && !openId && list && <div style={{ padding: 24, color: colors.textSecondary, fontSize: 13 }}>Pick a pipeline on the left, or start a new one.</div>}
      </main>
    </div>
  );
}

const EXAMPLES = [
  'Price our weekly northbound loads from Mexico through Laredo. The auto parts qualify for USMCA. Refresh every morning.',
  'Watch every day for new tariff notices that affect the codes and countries in my graph.',
  'Track commercial truck wait times at every land border crossing, updated daily.',
  'Estimate duties on our ocean imports from Asia into Long Beach, run it on demand.',
];

function NewPipeline({ onCancel, onDone }) {
  const [describe, setDescribe] = useState('');
  const [table, setTable] = useState(null);
  const [fileName, setFileName] = useState('');
  const [drag, setDrag] = useState(false);
  const [spec, setSpec] = useState(null);
  const [name, setName] = useState('');
  const [explain, setExplain] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const takeTable = (t, n) => {
    if (!t.rows.length) { setError('That file has no data rows.'); return; }
    setTable(t); setFileName(n); setError('');
    if (spec?.source.kind === 'upload') setSpec(null);
  };
  const onFile = async (f) => {
    if (!f) return;
    try { takeTable(await readTable(f), f.name); } catch (e) { setError(`Could not read that file: ${e.message}`); }
  };
  const build = async () => {
    if (!describe.trim() && !table) { setError('Describe the pipeline, attach a file, or both.'); return; }
    setBusy('draft'); setError(''); setNote('');
    try {
      const d = await pipelinesApi.draft({ description: describe || 'Price the shipments in this file.', columns: table?.columns || [], sample: table?.rows.slice(0, 3) || [] });
      setSpec(d.spec);
      setName(d.name || (fileName ? fileName.replace(/\.[^.]+$/, '') : 'New pipeline'));
      setExplain(d.explanation || '');
      setNote(d.by === 'ai' ? '' : (d.note || 'Columns were matched by name.'));
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const create = async () => {
    setBusy('create'); setError('');
    try {
      const body = { name: name || 'Untitled pipeline', spec };
      if (spec.source.kind === 'upload') body.upload = { rows: table.rows, columns: table.columns, sourceName: fileName };
      const { id } = await pipelinesApi.create(body);
      await pipelinesApi.run(id).catch(() => {});
      onDone(id);
    } catch (e) { setError(e.message); setBusy(''); }
  };
  const setMap = (f, v) => setSpec((s) => ({ ...s, mapping: { ...s.mapping, [f]: v } }));
  const setSource = (id) => setSpec((s) => ({ ...s, source: id === 'upload' ? { kind: 'upload' } : { kind: 'feed', feed: id } }));
  const srcId = spec ? (spec.source.kind === 'upload' ? 'upload' : spec.source.feed) : null;
  const needFile = spec && srcId === 'upload' && !table;

  return (
    <div style={{ maxWidth: 980, display: 'grid', gap: 14 }}>
      <div style={{ ...card, display: 'grid', gap: 10, borderColor: colors.primary }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>Describe the pipeline you want</div>
        <textarea value={describe} onChange={(e) => setDescribe(e.target.value)} rows={3} style={{ ...input, resize: 'vertical', fontFamily: fonts.sans, fontSize: 14 }}
          placeholder="e.g. Price our weekly loads from Monterrey through Laredo by truck. The tires qualify for USMCA. Refresh every morning."
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) build(); }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EXAMPLES.map((x) => (
            <button key={x} type="button" onClick={() => setDescribe(x)} style={{ fontSize: 11, padding: '4px 9px', borderRadius: 999, border: `1px solid ${colors.border}`, background: 'transparent', color: colors.textSecondary, cursor: 'pointer', textAlign: 'left' }}>{x.length > 70 ? `${x.slice(0, 68)}…` : x}</button>
          ))}
        </div>
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); }}
          style={{ display: 'block', padding: 14, borderRadius: 8, border: `1.5px dashed ${drag ? colors.primary : colors.border}`, background: drag ? colors.primaryMuted : 'transparent', textAlign: 'center', fontSize: 12, color: colors.textSecondary, cursor: 'pointer' }}>
          <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} />
          {table ? <span><b style={{ color: colors.textPrimary }}>{fileName}</b> · {table.rows.length} rows · {table.columns.length} columns. Drop another file to replace it.</span>
            : <span>Drop your shipments file here (CSV or Excel), or click to browse. Any column names work; the AI maps them. Feeds need no file.</span>}
        </label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" style={button(true)} disabled={busy === 'draft'} onClick={build}>{busy === 'draft' ? 'Building with AI…' : spec ? 'Rebuild with AI' : 'Build with AI'}</button>
          <button type="button" style={button(false)} onClick={onCancel}>Cancel</button>
          <span style={{ fontSize: 11, color: colors.textMuted }}>Ctrl+Enter to build</span>
        </div>
      </div>

      {table && !spec && (
        <div style={{ ...card, padding: 0, overflow: 'auto', maxHeight: 200 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{table.columns.map((c) => <th key={c} style={th}>{c}</th>)}</tr></thead>
            <tbody>{table.rows.slice(0, 6).map((r, i) => <tr key={i}>{table.columns.map((c) => <td key={c} style={td}>{r[c]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}

      {spec && (
        <div style={{ ...card, display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: '#a78bfa' }}>AI DRAFT</span>
            <span style={{ fontSize: 12, color: colors.textSecondary }}>Check it, change anything, then create.</span>
          </div>
          {explain && <div style={{ fontSize: 13, lineHeight: 1.5 }}>{explain}</div>}
          {note && <Notice>{note}</Notice>}
          <label style={{ display: 'block' }}><span style={label}>Name</span><input style={input} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div>
            <span style={label}>Source</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
              {SOURCES.map(([id, t, d]) => (
                <button key={id} type="button" onClick={() => setSource(id)}
                  style={{ textAlign: 'left', padding: 10, borderRadius: 6, cursor: 'pointer', color: colors.textPrimary, background: srcId === id ? colors.primaryMuted : 'transparent', border: `1px solid ${srcId === id ? colors.primary : colors.borderMuted}` }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{t}</div>
                  <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>{d}</div>
                </button>
              ))}
            </div>
          </div>
          {needFile && <Notice>This pipeline prices a shipments file. Drop your shipments file in above, then click Rebuild with AI to map its columns.</Notice>}
          {srcId === 'upload' && table && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {Object.keys(FIELD_LABELS).map((f) => (
                <label key={f} style={{ display: 'block' }}>
                  <span style={label}>{FIELD_LABELS[f]}{['hts', 'value'].includes(f) ? ' (required)' : ''}</span>
                  <select style={{ ...input, borderColor: spec.mapping[f] ? colors.border : ['hts', 'value'].includes(f) ? colors.fail : colors.border }} value={spec.mapping[f] || ''} onChange={(e) => setMap(f, e.target.value)}>
                    <option value="">Not in this file</option>
                    {table.columns.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
              ))}
              <label style={{ display: 'block' }}><span style={label}>Origin when a row has none</span><input style={input} value={spec.defaults.origin} onChange={(e) => setSpec((s) => ({ ...s, defaults: { ...s.defaults, origin: e.target.value } }))} placeholder="e.g. Mexico" /></label>
              <label style={{ display: 'block' }}><span style={label}>Mode when a row has none</span>
                <select style={input} value={spec.defaults.mode} onChange={(e) => setSpec((s) => ({ ...s, defaults: { ...s.defaults, mode: e.target.value } }))}>
                  {['truck', 'rail', 'ocean', 'air'].map((m) => <option key={m}>{m}</option>)}
                </select>
              </label>
            </div>
          )}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
            {srcId === 'upload' && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={spec.defaults.usmca} onChange={(e) => setSpec((s) => ({ ...s, defaults: { ...s.defaults, usmca: e.target.checked } }))} />Mexico and Canada goods qualify for USMCA</label>}
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={spec.schedule === 'daily'} onChange={(e) => setSpec((s) => ({ ...s, schedule: e.target.checked ? 'daily' : 'manual' }))} />Run every morning (6 am PT)</label>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={button(true)} disabled={busy === 'create' || needFile || (srcId === 'upload' && (!spec.mapping.hts || !spec.mapping.value))} onClick={create}>{busy === 'create' ? 'Creating and building…' : 'Create and build'}</button>
          </div>
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

function stagesFor(p, run) {
  const s = run?.stats?.stages || {};
  const failed = run?.status === 'failed';
  const st = (warn) => (failed ? 'fail' : !run ? 'idle' : warn ? 'warn' : 'pass');
  if (p.spec.source.kind === 'upload') {
    const mapped = Object.values(p.spec.mapping || {}).filter(Boolean).length;
    const c = s.classify; const pr = s.price; const g = s.graph;
    const nodeCount = g ? Object.values(g.nodesByType).reduce((a, b) => a + b, 0) : run?.stats?.nodes;
    const edgeCount = g ? Object.values(g.edgesByType).reduce((a, b) => a + b, 0) : run?.stats?.edges;
    return {
      nodes: [
        { id: 'source', kind: 'source', type: 'Dataset', title: s.source?.name || 'Shipments file', sub: s.source ? `v${s.source.version} · ${s.source.rows} rows · ${s.source.columns} cols` : 'Raw upload', col: 0, status: failed ? 'fail' : run ? 'pass' : 'idle' },
        { id: 'map', kind: 'transform', type: 'Transform', title: 'Map columns', sub: `${mapped} of 8 fields mapped`, col: 1, status: st(!p.spec.mapping.origin && !p.spec.defaults.origin) },
        { id: 'classify', kind: 'transform', type: 'Transform', title: 'Classify HTS', sub: c ? `${c.found} of ${c.codes} codes resolved` : 'USITC tariff schedule', col: 2, status: st(c?.notFound) },
        { id: 'price', kind: 'transform', type: 'Transform', title: 'Price duties', sub: pr ? `${pr.priced} priced · ${pr.skipped} skipped` : 'Base, 232, 301, fees', col: 3, status: st(pr?.skipped) },
        { id: 'output', kind: 'dataset', type: 'Dataset', title: 'Priced shipments', sub: pr ? `${pr.priced} rows · ${money(pr.duties)}` : 'Output', col: 4, row: -0.6, status: st(false) },
        { id: 'graph', kind: 'ontology', type: 'Object graph', title: 'Trade graph', sub: nodeCount != null ? `${nodeCount} objects · ${edgeCount} links` : 'Output', col: 4, row: 0.6, status: st(false) },
      ],
      edges: [
        ['source', 'map', s.source ? `${s.source.used} rows` : ''],
        ['map', 'classify', s.source ? `${s.source.used} rows` : ''],
        ['classify', 'price', c ? `${c.codes} codes` : ''],
        ['price', 'output', pr ? `${pr.priced} rows` : ''],
        ['price', 'graph', nodeCount != null ? `${nodeCount} objects` : ''],
      ],
    };
  }
  const fr = p.spec.source.feed === 'federal-register';
  return {
    nodes: [
      { id: 'source', kind: 'source', type: 'Live feed', title: fr ? 'Federal Register API' : 'CBP border wait API', sub: s.source ? `${s.source.rows} records` : fr ? 'Tariff notices, 45 days' : 'Every land port', col: 0, status: failed ? 'fail' : run ? 'pass' : 'idle' },
      { id: 'match', kind: 'transform', type: 'Transform', title: fr ? 'Link to your graph' : 'Commercial crossings', sub: s.match ? (fr ? `${s.match.links} links` : `${s.match.crossings} crossings`) : '', col: 1, status: st(fr && !s.match?.links) },
      { id: 'graph', kind: 'ontology', type: 'Object graph', title: 'Trade graph', sub: run?.stats ? `${run.stats.nodes} objects · ${run.stats.edges} links` : 'Output', col: 2, status: st(false) },
    ],
    edges: [['source', 'match', s.source ? `${s.source.rows} records` : ''], ['match', 'graph', run?.stats ? `${run.stats.nodes} objects` : '']],
  };
}

const NW = 196; const NH = 66; const GX = 74; const PAD = 28;
function BuildGraph({ graph, selected, onSelect, height }) {
  const cols = Math.max(...graph.nodes.map((n) => n.col)) + 1;
  const W = PAD * 2 + cols * NW + (cols - 1) * GX;
  const H = Math.max(height, 220);
  const pos = {};
  for (const n of graph.nodes) pos[n.id] = { x: PAD + n.col * (NW + GX), y: H / 2 - NH / 2 + (n.row || 0) * (NH + 24) };
  const statusColor = (s) => ({ pass: colors.pass, warn: colors.warn, fail: colors.fail }[s] || colors.textMuted);
  return (
    <svg width={W} height={H} style={{ display: 'block', minWidth: W }}>
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={colors.textMuted} /></marker>
      </defs>
      {graph.edges.map(([a, b, lbl]) => {
        const s = pos[a]; const t = pos[b];
        const x1 = s.x + NW; const y1 = s.y + NH / 2; const x2 = t.x - 2; const y2 = t.y + NH / 2;
        const mx = (x1 + x2) / 2;
        return (
          <g key={`${a}-${b}`}>
            <path d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={colors.border} strokeWidth="1.6" markerEnd="url(#arr)" />
            {lbl && <text x={mx} y={(y1 + y2) / 2 - 7} textAnchor="middle" fontSize="10" fill={colors.textMuted} fontFamily={fonts.mono}>{lbl}</text>}
          </g>
        );
      })}
      {graph.nodes.map((n) => {
        const p = pos[n.id]; const sel = selected === n.id;
        return (
          <g key={n.id} transform={`translate(${p.x},${p.y})`} onClick={() => onSelect(n.id)} style={{ cursor: 'pointer' }}>
            <rect width={NW} height={NH} rx="7" fill={sel ? '#1b2433' : colors.surfaceElevated} stroke={sel ? colors.primary : colors.border} strokeWidth={sel ? 2 : 1} />
            <rect width="4" height={NH} rx="2" fill={KIND_COLOR[n.kind]} />
            <text x="14" y="18" fontSize="9.5" fill={KIND_COLOR[n.kind]} fontWeight="700" letterSpacing="0.6">{n.type.toUpperCase()}</text>
            <circle cx={NW - 14} cy="14" r="4.5" fill={statusColor(n.status)} />
            <text x="14" y="37" fontSize="13" fill={colors.textPrimary} fontWeight="600">{n.title.length > 24 ? `${n.title.slice(0, 23)}…` : n.title}</text>
            <text x="14" y="55" fontSize="11" fill={colors.textSecondary}>{n.sub.length > 30 ? `${n.sub.slice(0, 29)}…` : n.sub}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Workspace({ id, onChanged, onDeleted, onOpenGraph }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [applied, setApplied] = useState(null);
  const [sel, setSel] = useState('source');
  const [tab, setTab] = useState('preview');
  const [inputData, setInputData] = useState(null);
  const [outputData, setOutputData] = useState(null);
  const [version, setVersion] = useState(null);

  const load = async () => {
    try {
      const x = await pipelinesApi.get(id);
      setD(x);
      if (x.pipeline.spec.source.kind === 'upload') {
        pipelinesApi.input(id, version).then(setInputData).catch(() => {});
        pipelinesApi.output(id).then(setOutputData).catch(() => {});
      }
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d && version) pipelinesApi.input(id, version).then(setInputData).catch(() => {}); }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (what, fn) => { setBusy(what); setError(''); try { await fn(); await load(); onChanged(); } catch (e) { setError(e.message); } finally { setBusy(''); } };
  const build = () => act('build', async () => { const r = await pipelinesApi.run(id); if (r && r.ok === false) throw new Error(r.error || 'Build failed'); });
  const upload = (f) => f && act('upload', async () => {
    const t = await readTable(f);
    await pipelinesApi.update(id, { upload: { rows: t.rows, columns: t.columns, sourceName: f.name }, spec: d.pipeline.spec });
    setVersion(null);
    await pipelinesApi.run(id);
  });
  const saveSpec = (spec) => act('spec', async () => { await pipelinesApi.update(id, { spec }); await pipelinesApi.run(id); });

  if (!d) return <div style={{ padding: 20 }}>{error ? <Notice tone="bad">{error}</Notice> : <Spinner text="Loading pipeline" />}</div>;
  const p = d.pipeline;
  const run = d.runs[0];
  const lastOk = d.runs.find((r) => r.status === 'ok');
  const graph = stagesFor(p, lastOk || run);
  const upload_ = p.spec.source.kind === 'upload';
  const ms = runMs(run);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Header */}
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${colors.border}`, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: colors.surface }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, color: colors.textSecondary }}>Pipelines / {upload_ ? 'Shipments' : 'Feeds'}</div>
          <div style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>{p.name}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: colors.textSecondary, padding: '4px 10px', border: `1px solid ${colors.border}`, borderRadius: 999 }}>
          <Dot color={STATUS[run?.status] || colors.textMuted} />
          {run ? `${run.status === 'ok' ? 'Built' : run.status === 'failed' ? 'Build failed' : 'Building'} ${ago(run.started_at)}${ms != null ? ` · ${(ms / 1000).toFixed(1)} s` : ''}` : 'Never built'}
        </div>
        <Badge tone={p.schedule === 'daily' ? 'good' : undefined}>{p.schedule === 'daily' ? 'Scheduled daily, 6 am PT' : 'Manual builds'}</Badge>
        <div style={{ flex: 1 }} />
        <button type="button" style={button(true)} disabled={Boolean(busy)} onClick={build}>{busy === 'build' || busy === 'spec' ? 'Building…' : 'Build'}</button>
        {upload_ && (
          <label style={{ ...button(false), display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
            {busy === 'upload' ? 'Uploading…' : 'Upload new version'}
            <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm" style={{ display: 'none' }} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        )}
        <button type="button" style={button(false)} disabled={Boolean(busy)} onClick={() => act('sched', () => pipelinesApi.update(id, { spec: { ...p.spec, schedule: p.schedule === 'daily' ? 'manual' : 'daily' } }))}>
          {p.schedule === 'daily' ? 'Unschedule' : 'Schedule daily'}
        </button>
        <button type="button" style={button(false)} onClick={() => onOpenGraph()}>Open graph</button>
        <button type="button" style={{ ...button(false), color: colors.fail }} disabled={Boolean(busy)} onClick={() => { if (window.confirm(`Delete "${p.name}" and the shipments it added to the graph?`)) act('del', async () => { await pipelinesApi.remove(id); onDeleted(); }); }}>Delete</button>
      </div>
      <AskAI p={p} inputData={inputData} hasInput={d.inputs.length > 0} busy={busy} result={applied}
        onApply={(spec, name, changes) => { setApplied(null); act('spec', async () => {
          try {
            await pipelinesApi.update(id, { spec, name });
            const r = await pipelinesApi.run(id);
            const st = r.stats || {}; const pr = st.stages?.price;
            setApplied({ ok: true, text: `Applied ${changes.length} change${changes.length === 1 ? '' : 's'} and rebuilt: ${pr ? `${pr.priced} of ${pr.priced + pr.skipped} rows priced` : `${st.documents ?? st.crossings ?? 0} records`}.` });
          } catch (e) { setApplied({ ok: false, text: `Not applied: ${e.message}` }); throw e; }
        }); }} />
      {error && <div style={{ padding: '8px 16px' }}><Notice tone="bad">{error}</Notice></div>}
      {run?.status === 'failed' && run.error && <div style={{ padding: '8px 16px' }}><Notice tone="bad">Last build failed: {run.error}</Notice></div>}

      {/* Canvas + inspector */}
      <div style={{ display: 'flex', flex: '1 1 52%', minHeight: 200 }}>
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto', backgroundColor: colors.bg, backgroundImage: `radial-gradient(${colors.borderMuted} 1px, transparent 1px)`, backgroundSize: '18px 18px' }}>
          <BuildGraph graph={graph} selected={sel} onSelect={(n) => { setSel(n); setTab('preview'); }} height={260} />
        </div>
        <Inspector p={p} run={lastOk || run} sel={sel} graph={graph} inputs={d.inputs} version={version ?? inputData?.version} setVersion={setVersion} inputData={inputData} busy={busy} onSaveSpec={saveSpec} onOpenGraph={onOpenGraph} />
      </div>

      {/* Data pane */}
      <div style={{ flex: '1 1 48%', minHeight: 180, borderTop: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', background: colors.surface }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '0 10px', borderBottom: `1px solid ${colors.border}` }}>
          {[['preview', 'Preview'], ['schema', 'Schema'], ['checks', `Health checks${(lastOk || run)?.stats?.checks ? ` (${(lastOk || run).stats.checks.filter((c) => c.status !== 'pass').length})` : ''}`], ['history', `Build history (${d.runs.length})`]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} style={{ padding: '9px 12px', fontSize: 12, fontWeight: 600, border: 0, borderBottom: `2px solid ${tab === k ? colors.primary : 'transparent'}`, background: 'transparent', color: tab === k ? colors.textPrimary : colors.textSecondary, cursor: 'pointer' }}>{l}</button>
          ))}
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: 11, color: colors.textMuted }}>{graph.nodes.find((n) => n.id === sel)?.title}</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {tab === 'preview' && <Preview p={p} sel={sel} run={lastOk || run} inputData={inputData} outputData={outputData} onOpenGraph={onOpenGraph} />}
          {tab === 'schema' && <Schema p={p} sel={sel} inputData={inputData} outputData={outputData} />}
          {tab === 'checks' && <Checks run={lastOk || run} />}
          {tab === 'history' && <History runs={d.runs} inputs={d.inputs} />}
        </div>
      </div>
    </div>
  );
}

function Inspector({ p, run, sel, graph, inputs, version, setVersion, inputData, busy, onSaveSpec, onOpenGraph }) {
  const n = graph.nodes.find((x) => x.id === sel);
  const s = run?.stats?.stages || {};
  const [spec, setSpec] = useState(p.spec);
  useEffect(() => setSpec(p.spec), [p.spec]);
  const dirty = JSON.stringify(spec) !== JSON.stringify(p.spec);
  const cols = inputData?.columns || [];
  const box = { width: 310, flex: 'none', borderLeft: `1px solid ${colors.border}`, background: colors.surface, overflow: 'auto', padding: 14, fontSize: 12 };
  if (!n) return <div style={box} />;
  return (
    <div style={box}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: KIND_COLOR[n.kind] }}>{n.type.toUpperCase()}</div>
      <div style={{ fontSize: 15, fontWeight: 700, margin: '2px 0 10px' }}>{n.title}</div>

      {sel === 'source' && p.spec.source.kind === 'upload' && (
        <>
          <Stat k="Rows" v={s.source?.rows ?? '–'} />
          <Stat k="Columns" v={s.source?.columns ?? '–'} />
          <Stat k="Used in last build" v={s.source ? `${s.source.used} rows, v${s.source.version}` : '–'} />
          <div style={{ ...label, marginTop: 12 }}>Versions</div>
          <div style={{ display: 'grid', gap: 4 }}>
            {inputs.map((i) => (
              <button key={i.version} type="button" onClick={() => setVersion(i.version)} style={{ textAlign: 'left', padding: '6px 8px', borderRadius: 5, cursor: 'pointer', color: colors.textPrimary, background: version === i.version ? colors.primaryMuted : 'transparent', border: `1px solid ${version === i.version ? colors.primary : colors.borderMuted}` }}>
                <div style={{ fontWeight: 600 }}>v{i.version} · {i.source_name}</div>
                <div style={{ color: colors.textSecondary, fontSize: 11 }}>{i.created_at} UTC · {Math.round(i.bytes / 1024)} KB · {i.columns.length} cols</div>
              </button>
            ))}
          </div>
          <div style={{ color: colors.textSecondary, marginTop: 8 }}>Builds always use the newest version. Older versions stay for lineage.</div>
        </>
      )}
      {sel === 'source' && p.spec.source.kind !== 'upload' && (
        <>
          <Stat k="Records last build" v={s.source?.rows ?? '–'} />
          <div style={{ color: colors.textSecondary, marginTop: 8 }}>{p.spec.source.feed === 'federal-register' ? 'Pulls tariff and duty documents from USTR, CBP, ITA and the President published in the last 45 days.' : 'Pulls current commercial truck wait times from CBP for every land port.'}</div>
        </>
      )}

      {sel === 'map' && (
        <>
          <div style={{ display: 'grid', gap: 7 }}>
            {Object.keys(FIELD_LABELS).map((f) => (
              <label key={f} style={{ display: 'grid', gridTemplateColumns: '1fr 1.1fr', alignItems: 'center', gap: 6 }}>
                <span style={{ color: colors.textSecondary }}>{FIELD_LABELS[f]}{['hts', 'value'].includes(f) ? ' *' : ''}</span>
                <select style={{ ...input, padding: '4px 6px', fontSize: 12 }} value={spec.mapping[f] || ''} onChange={(e) => setSpec((x) => ({ ...x, mapping: { ...x.mapping, [f]: e.target.value } }))}>
                  <option value="">Not mapped</option>
                  {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            ))}
            <label style={{ display: 'grid', gridTemplateColumns: '1fr 1.1fr', alignItems: 'center', gap: 6 }}>
              <span style={{ color: colors.textSecondary }}>Default origin</span>
              <input style={{ ...input, padding: '4px 6px', fontSize: 12 }} value={spec.defaults.origin} onChange={(e) => setSpec((x) => ({ ...x, defaults: { ...x.defaults, origin: e.target.value } }))} />
            </label>
            <label style={{ display: 'grid', gridTemplateColumns: '1fr 1.1fr', alignItems: 'center', gap: 6 }}>
              <span style={{ color: colors.textSecondary }}>Default mode</span>
              <select style={{ ...input, padding: '4px 6px', fontSize: 12 }} value={spec.defaults.mode} onChange={(e) => setSpec((x) => ({ ...x, defaults: { ...x.defaults, mode: e.target.value } }))}>
                {['truck', 'rail', 'ocean', 'air'].map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={spec.defaults.usmca} onChange={(e) => setSpec((x) => ({ ...x, defaults: { ...x.defaults, usmca: e.target.checked } }))} />Mexico and Canada goods qualify for USMCA</label>
          </div>
          {s.map && <div style={{ color: colors.textSecondary, marginTop: 10 }}>Last build: {s.map.originDefaulted} rows took the default origin, {s.map.modeDefaulted} the default mode.</div>}
          <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
            <button type="button" style={button(true)} disabled={!dirty || Boolean(busy) || !spec.mapping.hts || !spec.mapping.value} onClick={() => onSaveSpec(spec)}>{busy === 'spec' ? 'Building…' : 'Save and rebuild'}</button>
            {dirty && <button type="button" style={button(false)} onClick={() => setSpec(p.spec)}>Discard</button>}
          </div>
        </>
      )}

      {sel === 'classify' && (
        <>
          <Stat k="Distinct codes" v={s.classify?.codes ?? '–'} />
          <Stat k="Resolved" v={s.classify?.found ?? '–'} />
          <Stat k="Not found" v={s.classify?.notFound ?? '–'} />
          <Stat k="Lookup time" v={s.classify ? `${(s.classify.ms / 1000).toFixed(1)} s` : '–'} />
          <div style={{ color: colors.textSecondary, marginTop: 8 }}>Each code is looked up in the official USITC Harmonized Tariff Schedule for its general and USMCA rates and the Chapter 99 add-ons it links to.</div>
        </>
      )}

      {sel === 'price' && (
        <>
          <Stat k="Rows priced" v={s.price?.priced ?? '–'} />
          <Stat k="Rows skipped" v={s.price?.skipped ?? '–'} />
          <Stat k="Customs value" v={s.price ? money(s.price.value) : '–'} />
          <Stat k="Duties and fees" v={s.price ? money(s.price.duties) : '–'} strong />
          <Stat k="Effective rate" v={s.price ? `${s.price.effectiveRate}%` : '–'} />
          {run?.stats?.byCountry && (
            <>
              <div style={{ ...label, marginTop: 12 }}>Duties by origin</div>
              {(() => {
                const e = Object.entries(run.stats.byCountry).sort((a, b) => b[1] - a[1]);
                const max = e[0]?.[1] || 1;
                return e.map(([c, v]) => (
                  <div key={c} style={{ marginBottom: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{c}</span><span style={{ fontFamily: fonts.mono }}>{money(v)}</span></div>
                    <div style={{ height: 4, background: colors.borderMuted, borderRadius: 2 }}><div style={{ width: `${(v / max) * 100}%`, height: 4, background: colors.primary, borderRadius: 2 }} /></div>
                  </div>
                ));
              })()}
            </>
          )}
          <div style={{ color: colors.textSecondary, marginTop: 8 }}>Base duty or USMCA rate, Section 232 (inferred from the chapter), the Section 301 country duty for the origin, MPF, and HMF on ocean loads.</div>
        </>
      )}

      {sel === 'output' && (
        <>
          <Stat k="Rows" v={s.price?.priced ?? '–'} />
          <Stat k="Duties and fees" v={s.price ? money(s.price.duties) : '–'} strong />
          <div style={{ color: colors.textSecondary, marginTop: 8 }}>One row per priced load, rewritten on every build. Each row carries the build ID that produced it.</div>
        </>
      )}

      {(sel === 'graph' || sel === 'match') && (
        <>
          {sel === 'match' && s.match && Object.entries(s.match).map(([k, v]) => <Stat key={k} k={k} v={v} />)}
          {sel === 'graph' && s.graph && (
            <>
              <div style={label}>Objects</div>
              {Object.entries(s.graph.nodesByType).map(([k, v]) => <Stat key={k} k={k} v={v} />)}
              <div style={{ ...label, marginTop: 10 }}>Links</div>
              {Object.entries(s.graph.edgesByType).map(([k, v]) => <Stat key={k} k={k.replaceAll('_', ' ').toLowerCase()} v={v} />)}
              <button type="button" style={{ ...button(true), marginTop: 12 }} onClick={() => onOpenGraph()}>Explore in the trade graph</button>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Table({ columns, rows, render }) {
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <thead><tr><th style={{ ...th, width: 40, color: colors.textMuted }}>#</th>{columns.map((c) => <th key={c.key || c} style={th}>{c.label || c}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td style={{ ...td, color: colors.textMuted }}>{i + 1}</td>
            {columns.map((c) => <td key={c.key || c} style={{ ...td, textAlign: c.num ? 'right' : 'left' }}>{render ? render(c, r) : String(r[c] ?? '')}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const OUTPUT_COLS = [
  { key: 'reference', label: 'reference' }, { key: 'hts', label: 'hts_code' }, { key: 'origin', label: 'origin' }, { key: 'mode', label: 'mode' },
  { key: 'value', label: 'customs_value', num: true, money: true }, { key: 'duty', label: 'base_duty', num: true, money: true },
  { key: 'section232', label: 'section_232', num: true, money: true }, { key: 'countryDuty', label: 'country_duty', num: true, money: true },
  { key: 'fees', label: 'fees', num: true, money: true }, { key: 'duties', label: 'total_duties', num: true, money: true },
  { key: 'effectiveRate', label: 'effective_rate', num: true }, { key: 'usmca', label: 'usmca' }, { key: 'program', label: 'program_232' }, { key: 'run', label: 'build_id' },
];
const outCell = (c, r) => {
  const v = r[c.key];
  if (v == null || v === '') return <span style={{ color: colors.textMuted }}>null</span>;
  if (c.money) return money(v);
  if (c.key === 'effectiveRate') return `${v}%`;
  if (c.key === 'run') return String(v).slice(-10);
  return String(v);
};

function Preview({ p, sel, run, inputData, outputData, onOpenGraph }) {
  const s = run?.stats?.stages || {};
  const pad = { padding: 14, fontSize: 12, color: colors.textSecondary };
  if (p.spec.source.kind !== 'upload') return <FeedPreview p={p} run={run} onOpenGraph={onOpenGraph} />;
  if (sel === 'source' || sel === 'map') {
    if (!inputData) return <div style={pad}><Spinner text="Loading rows" /></div>;
    const mappedCols = new Set(Object.values(p.spec.mapping).filter(Boolean));
    return (
      <>
        <div style={{ ...pad, padding: '6px 12px' }}>v{inputData.version} · {inputData.sourceName} · showing {inputData.rows.length} of {inputData.total} rows{sel === 'map' ? ' · mapped columns are highlighted' : ''}</div>
        <Table columns={inputData.columns.map((c) => ({ key: c, label: c }))} rows={inputData.rows}
          render={(c, r) => <span style={{ color: sel === 'map' && !mappedCols.has(c.key) ? colors.textMuted : undefined }}>{r[c.key] == null || r[c.key] === '' ? <span style={{ color: colors.textMuted }}>null</span> : String(r[c.key])}</span>} />
      </>
    );
  }
  if (sel === 'classify') {
    const list = s.classify?.list || [];
    if (!list.length) return <div style={pad}>Build the pipeline to see the codes it classified.</div>;
    return <Table columns={[{ key: 'code', label: 'hts_code' }, { key: 'found', label: 'resolved' }, { key: 'description', label: 'description' }, { key: 'general', label: 'general_rate' }, { key: 'usmca', label: 'usmca_rate' }, { key: 'addOns', label: 'chapter_99_links', num: true }]} rows={list}
      render={(c, r) => (c.key === 'found' ? <span style={{ color: r.found ? colors.pass : colors.fail }}>{r.found ? 'yes' : 'no'}</span> : r[c.key] == null ? <span style={{ color: colors.textMuted }}>null</span> : String(r[c.key]))} />;
  }
  if (sel === 'graph') {
    const g = s.graph;
    if (!g) return <div style={pad}>Build the pipeline to populate the graph.</div>;
    const rows = [...Object.entries(g.nodesByType).map(([k, v]) => ({ kind: 'object', type: k, count: v })), ...Object.entries(g.edgesByType).map(([k, v]) => ({ kind: 'link', type: k, count: v }))];
    return <Table columns={[{ key: 'kind', label: 'kind' }, { key: 'type', label: 'type' }, { key: 'count', label: 'count', num: true }]} rows={rows} />;
  }
  if (!outputData) return <div style={pad}><Spinner text="Loading output" /></div>;
  if (!outputData.rows.length) return <div style={pad}>No priced rows yet. Build the pipeline.</div>;
  return (
    <>
      <div style={{ ...pad, padding: '6px 12px' }}>Priced shipments · {outputData.total} rows</div>
      <Table columns={OUTPUT_COLS} rows={outputData.rows} render={outCell} />
    </>
  );
}

function Schema({ p, sel, inputData, outputData }) {
  const pad = { padding: 14, fontSize: 12, color: colors.textSecondary };
  if (p.spec.source.kind !== 'upload') return <div style={pad}>Feeds write objects straight into the trade graph; see the Trade graph tab for their properties.</div>;
  if (['source', 'map'].includes(sel)) {
    if (!inputData) return <div style={pad}><Spinner text="Loading" /></div>;
    const fieldOf = Object.fromEntries(Object.entries(p.spec.mapping).filter(([, c]) => c).map(([f, c]) => [c, f]));
    const rows = inputData.columns.map((c) => {
      const vals = inputData.rows.map((r) => r[c]);
      const nulls = vals.filter((v) => v == null || String(v).trim() === '').length;
      return { column: c, type: inferType(vals), mapped: fieldOf[c] ? FIELD_LABELS[fieldOf[c]] : '', nulls: `${nulls} (${vals.length ? Math.round((nulls / vals.length) * 100) : 0}%)`, distinct: new Set(vals.map(String)).size, sample: String(vals.find((v) => v != null && v !== '') ?? '') };
    });
    return <Table columns={[{ key: 'column', label: 'column' }, { key: 'type', label: 'inferred_type' }, { key: 'mapped', label: 'maps_to' }, { key: 'nulls', label: 'nulls', num: true }, { key: 'distinct', label: 'distinct', num: true }, { key: 'sample', label: 'sample' }]} rows={rows}
      render={(c, r) => (c.key === 'mapped' && !r.mapped ? <span style={{ color: colors.textMuted }}>not used</span> : String(r[c.key]))} />;
  }
  const types = { reference: 'string', hts: 'hts', origin: 'string', mode: 'string', value: 'decimal(USD)', duty: 'decimal(USD)', section232: 'decimal(USD)', countryDuty: 'decimal(USD)', fees: 'decimal(USD)', duties: 'decimal(USD)', effectiveRate: 'percent', usmca: 'boolean', program: 'string', run: 'string' };
  const desc = { reference: 'Load or PO reference, else the source row', hts: 'Resolved HTS code', origin: 'Country of origin after defaults', mode: 'truck, rail, ocean or air', value: 'Customs value', duty: 'Base duty (general or USMCA rate)', section232: 'Section 232 duty, inferred from the chapter', countryDuty: 'Section 301 country-of-origin duty', fees: 'MPF plus HMF', duties: 'All duties and fees', effectiveRate: 'Total as a share of value', usmca: 'Priced as USMCA-originating', program: 'Chapter 99 heading of the 232 program', run: 'Build that wrote the row (lineage)' };
  return <Table columns={[{ key: 'col', label: 'column' }, { key: 'type', label: 'type' }, { key: 'desc', label: 'description' }]} rows={OUTPUT_COLS.map((c) => ({ col: c.label, type: types[c.key], desc: desc[c.key] }))} render={(c, r) => (c.key === 'desc' ? <span style={{ fontFamily: fonts.sans }}>{r.desc}</span> : r[c.key])} />;
}

function Checks({ run }) {
  const checks = run?.stats?.checks;
  if (!checks) return <div style={{ padding: 14, fontSize: 12, color: colors.textSecondary }}>Health checks run on every build. Build the pipeline to see them.</div>;
  return (
    <div style={{ padding: 10, display: 'grid', gap: 6 }}>
      {checks.map((c) => (
        <div key={c.name} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 10px', border: `1px solid ${colors.borderMuted}`, borderRadius: 6, fontSize: 12 }}>
          <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4, color: STATUS[c.status], background: { pass: colors.passBg, warn: colors.warnBg, fail: colors.failBg }[c.status], minWidth: 34, textAlign: 'center' }}>{c.status.toUpperCase()}</span>
          <div><div style={{ fontWeight: 600 }}>{c.name}</div><div style={{ color: colors.textSecondary }}>{c.detail}</div></div>
        </div>
      ))}
      {run.stats.problems?.length > 0 && (
        <div style={{ fontSize: 12, color: colors.textSecondary, padding: '4px 2px' }}>Skipped rows: {run.stats.problems.join('; ')}</div>
      )}
    </div>
  );
}

function History({ runs, inputs }) {
  const src = Object.fromEntries(inputs.map((i) => [i.version, i.source_name]));
  return (
    <Table columns={[{ key: 'id', label: 'build_id' }, { key: 'status', label: 'status' }, { key: 'started_at', label: 'started_utc' }, { key: 'dur', label: 'duration', num: true }, { key: 'input', label: 'input' }, { key: 'rows', label: 'rows_out', num: true }, { key: 'duties', label: 'duties', num: true }, { key: 'warn', label: 'checks' }]} rows={runs}
      render={(c, r) => {
        const st = r.stats || {};
        if (c.key === 'id') return r.id.slice(-12);
        if (c.key === 'status') return <span style={{ color: STATUS[r.status] }}>{r.status}</span>;
        if (c.key === 'dur') { const m = runMs(r); return m == null ? '–' : `${(m / 1000).toFixed(1)} s`; }
        if (c.key === 'input') return r.input_version ? `v${r.input_version} ${src[r.input_version] || ''}` : 'live feed';
        if (c.key === 'rows') return st.priced ?? st.nodes ?? '–';
        if (c.key === 'duties') return st.duties != null ? money(st.duties) : '–';
        if (c.key === 'warn') { if (r.error) return <span style={{ color: colors.fail, fontFamily: fonts.sans }}>{r.error.slice(0, 60)}</span>; const w = (st.checks || []).filter((x) => x.status !== 'pass').length; return st.checks ? (w ? <span style={{ color: colors.warn }}>{w} to review</span> : <span style={{ color: colors.pass }}>all pass</span>) : '–'; }
        return String(r[c.key] ?? '');
      }} />
  );
}

function AskAI({ p, inputData, hasInput, busy, onApply, result }) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState(null);
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState('');
  const ask = async () => {
    if (!text.trim()) return;
    setWorking(true); setErr(''); setPending(null);
    try {
      const d = await pipelinesApi.draft({ description: text, columns: inputData?.columns || [], sample: inputData?.rows?.slice(0, 3) || [], current: p.spec, hasInput });
      const changes = [];
      const a = p.spec; const b = d.spec;
      if (JSON.stringify(a.source) !== JSON.stringify(b.source)) changes.push(`source: ${b.source.kind === 'upload' ? 'shipments file' : b.source.feed}`);
      for (const f of Object.keys(FIELD_LABELS)) if ((a.mapping?.[f] || '') !== (b.mapping?.[f] || '')) changes.push(`${FIELD_LABELS[f]}: ${a.mapping?.[f] || 'none'} -> ${b.mapping?.[f] || 'none'}`);
      for (const k of ['origin', 'mode', 'usmca']) if (String(a.defaults?.[k]) !== String(b.defaults?.[k])) changes.push(`default ${k}: ${a.defaults?.[k] || 'none'} -> ${b.defaults?.[k] || 'none'}`);
      if (a.schedule !== b.schedule) changes.push(`schedule: ${b.schedule}`);
      if (d.name && d.name !== p.name) changes.push(`name: ${d.name}`);
      setPending({ spec: b, name: d.name || p.name, explanation: d.explanation, changes, note: d.note, needsFile: d.needsFile });
    } catch (e) { setErr(e.message); } finally { setWorking(false); }
  };
  return (
    <div style={{ padding: '8px 16px', borderBottom: `1px solid ${colors.border}`, background: colors.surface, display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: '#a78bfa', flex: 'none' }}>ASK AI</span>
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') ask(); }}
          placeholder="Change this pipeline in words, e.g. treat rows with no mode as ocean, the Mexican goods qualify for USMCA, run it daily"
          style={{ ...input, padding: '6px 10px', fontSize: 12, flex: 1 }} />
        <button type="button" style={{ ...button(true), height: 30 }} disabled={working || Boolean(busy)} onClick={ask}>{working ? 'Thinking…' : 'Propose change'}</button>
      </div>
      {err && <Notice tone="bad">{err}</Notice>}
      {result && !pending && <Notice tone={result.ok ? 'good' : 'bad'}>{result.text}</Notice>}
      {pending && (
        <div style={{ fontSize: 12, padding: 10, borderRadius: 6, border: `1px solid #a78bfa55`, background: 'rgba(167,139,250,0.08)', display: 'grid', gap: 6 }}>
          {pending.explanation && <div>{pending.explanation}</div>}
          {pending.note && <div style={{ color: colors.textSecondary }}>{pending.note}</div>}
          {pending.needsFile && <Notice tone="warn">This would make it a shipments-file pipeline, and it has no file yet. Upload a file first (Upload new version), then ask again.</Notice>}
          {pending.changes.length ? <ul style={{ margin: 0, paddingLeft: 18, fontFamily: fonts.mono, fontSize: 11 }}>{pending.changes.map((c) => <li key={c}>{c}</li>)}</ul>
            : <div style={{ color: colors.textSecondary }}>The AI found nothing to change for that request.</div>}
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" style={{ ...button(true), height: 28 }} disabled={!pending.changes.length || pending.needsFile || Boolean(busy)} onClick={() => { onApply(pending.spec, pending.name, pending.changes); setPending(null); setText(''); }}>Apply and rebuild</button>
            <button type="button" style={{ ...button(false), height: 28 }} onClick={() => setPending(null)}>Discard</button>
          </div>
        </div>
      )}
    </div>
  );
}

function FeedPreview({ p, run, onOpenGraph }) {
  const [rows, setRows] = useState(null);
  const fr = p.spec.source.feed === 'federal-register';
  useEffect(() => {
    graphApi.all().then((g) => {
      const type = fr ? 'Document' : 'Crossing';
      const linked = new Map();
      for (const e of g.edges) if (e.type === 'CITES') linked.set(e.src, (linked.get(e.src) || 0) + 1);
      setRows(g.nodes.filter((n) => n.type === type && (!run || n.run_id === run.id)).map((n) => ({ label: n.label, ...n.props, links: linked.get(n.id) || 0 }))
        .sort((a, b) => (fr ? String(b.published).localeCompare(String(a.published)) : (b.standardDelay ?? -1) - (a.standardDelay ?? -1))));
    }).catch(() => setRows([]));
  }, [run?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!run) return <div style={{ padding: 14, fontSize: 12, color: colors.textSecondary }}>Build the pipeline to pull the live feed.</div>;
  if (!rows) return <div style={{ padding: 14 }}><Spinner text="Loading records" /></div>;
  const cols = fr
    ? [{ key: 'published', label: 'published' }, { key: 'type', label: 'type' }, { key: 'label', label: 'title' }, { key: 'effective', label: 'effective' }, { key: 'links', label: 'links_to_your_graph', num: true }, { key: 'url', label: 'source' }]
    : [{ key: 'label', label: 'crossing' }, { key: 'border', label: 'border' }, { key: 'standardDelay', label: 'truck_wait_min', num: true }, { key: 'fastDelay', label: 'fast_lane_min', num: true }, { key: 'status', label: 'status' }];
  return (
    <>
      <div style={{ padding: '6px 12px', fontSize: 12, color: colors.textSecondary }}>{rows.length} live records from {fr ? 'the Federal Register API' : 'the CBP border wait API'}, build {run.id.slice(-10)} <button type="button" style={{ ...button(false), height: 24, fontSize: 11, marginLeft: 8 }} onClick={() => onOpenGraph()}>Open graph</button></div>
      <Table columns={cols} rows={rows} render={(c, r) => (c.key === 'url' ? (r.url ? <a href={r.url} target="_blank" rel="noreferrer" style={{ color: colors.primary }}>federalregister.gov</a> : '') : c.key === 'label' ? <span style={{ fontFamily: fonts.sans }}>{r.label}</span> : r[c.key] == null || r[c.key] === '' ? <span style={{ color: colors.textMuted }}>null</span> : String(r[c.key]))} />
    </>
  );
}
