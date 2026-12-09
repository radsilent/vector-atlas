/**
 * Trade graph: an object explorer and link-analysis canvas over the user's trade objects
 * (shipments, HTS codes, countries, tariff programs, crossings, tariff notices).
 * Left: object types, link types and an object list. Centre: the graph or a table.
 * Right: the selected object (properties, links, lineage, what-if) or the selected link.
 * Click a node or a link for its details; double-click a node to expand it.
 * Customizable: colour by, size by, labels, layout, visible types, table columns, saved views.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Graph from 'graphology';
import Sigma from 'sigma';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import { colors, fonts } from '../theme.js';
import { graphApi, money } from '../tariffs/api.js';
import { page, input, button, Header, Notice, Spinner } from '../tariffs/ui.jsx';
import SignInPanel from '../components/SignInPanel.jsx';

const TYPES = {
  Shipment: { color: '#60a5fa', label: 'Shipments', icon: 'S' },
  HTSCode: { color: '#34d399', label: 'HTS codes', icon: 'H' },
  Country: { color: '#fbbf24', label: 'Countries', icon: 'C' },
  TariffProgram: { color: '#f87171', label: 'Tariff programs', icon: 'T' },
  Crossing: { color: '#a78bfa', label: 'Crossings', icon: 'X' },
  Document: { color: '#94a3b8', label: 'Tariff notices', icon: 'D' },
  Hub: { color: '#f97316', label: 'Freight hubs', icon: 'P' },
};
const LINK_HELP = {
  CLASSIFIED_AS: 'The shipment is classified under this HTS code.',
  ORIGINATES_IN: 'The goods originate in this country.',
  SUBJECT_TO: 'A tariff program applies. On a shipment link, the amount is what it adds to that load.',
  LINKED_ADD_ON: 'The tariff schedule links this HTS code to this Chapter 99 heading.',
  ENTERS_VIA: 'The load crosses into the US at this port or crossing.',
  CITES: 'This Federal Register notice names the code or country.',
  NEAR_HUB: 'The nearest freight hub of this kind to the load\'s pickup, delivery or border crossing, with the straight-line miles (BTS National Transportation Atlas Database).',
};
const IMPACT_TYPES = ['Country', 'TariffProgram', 'HTSCode'];
const PALETTE = ['#60a5fa', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#f87171', '#22d3ee', '#fb923c', '#a3e635', '#e879f9'];
const DEFAULT_STYLE = { colorBy: 'type', sizeBy: 'links', labels: 'auto', layout: 'force', edgeLabels: false, tableCols: {} };
const VIEWS_KEY = 'va.graph.views';
const MONEY_KEYS = /^(value|duty|duties|fees|section232|countryDuty|amount)$/;

const typeColor = (t) => TYPES[t]?.color || '#888';
const linkName = (t) => t.replaceAll('_', ' ').toLowerCase();
const fmt = (k, v) => (v == null || v === '' ? '' : typeof v === 'number' && MONEY_KEYS.test(k) ? money(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function rateColor(pct) {
  if (pct == null || Number.isNaN(pct)) return '#4b5563';
  const t = Math.max(0, Math.min(1, pct / 30));
  const a = t < 0.5 ? [52, 211, 153] : [251, 191, 36]; const b = t < 0.5 ? [251, 191, 36] : [248, 113, 113];
  const u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * u)).join(',')})`;
}
function nodeRate(n) {
  if (n.type === 'Shipment') return n.props.effectiveRate;
  const m = String(n.props.duty ?? n.props.percent ?? '').match(/[\d.]+/);
  return m ? Number(m[0]) : null;
}
function drawHover(ctx, d, settings) {
  const size = settings.labelSize; const font = settings.labelFont;
  ctx.font = `600 ${size}px ${font}`;
  const label = d.label || '';
  const w = ctx.measureText(label).width + 12; const h = size + 10;
  ctx.fillStyle = 'rgba(13,17,23,0.95)'; ctx.strokeStyle = d.color;
  ctx.beginPath(); ctx.roundRect(d.x + d.size + 4, d.y - h / 2, w, h, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e5e7eb'; ctx.fillText(label, d.x + d.size + 10, d.y + size / 3);
  ctx.beginPath(); ctx.arc(d.x, d.y, d.size + 2, 0, Math.PI * 2); ctx.fillStyle = d.color; ctx.fill();
}
const loadViews = () => { try { return JSON.parse(localStorage.getItem(VIEWS_KEY) || '[]'); } catch { return []; } };
const edgeKey = (e) => `${e.src}|${e.dst}|${e.type}`;

export default function TradeGraph({ onOpenPipelines }) {
  const [data, setData] = useState(null);
  const [signin, setSignin] = useState(false);
  const [error, setError] = useState('');
  const [hiddenTypes, setHiddenTypes] = useState(new Set());
  const [hiddenLinks, setHiddenLinks] = useState(new Set());
  const [mode, setMode] = useState('all');
  const [canvas, setCanvas] = useState(new Set());
  const [view, setView] = useState('graph');
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [search, setSearch] = useState('');
  const [listType, setListType] = useState('Shipment');
  const [sel, setSel] = useState(null); // node id
  const [selEdge, setSelEdge] = useState(null); // edge key
  const [panel, setPanel] = useState('');
  const [views, setViews] = useState(loadViews);

  const load = () => graphApi.all().then((d) => { setData(d); setSignin(false); }).catch((e) => (e.signin ? setSignin(true) : setError(e.message)));
  useEffect(() => { load(); }, []);

  const byId = useMemo(() => new Map((data?.nodes || []).map((n) => [n.id, n])), [data]);
  const edgeById = useMemo(() => new Map((data?.edges || []).map((e) => [edgeKey(e), e])), [data]);
  const adj = useMemo(() => {
    const m = new Map();
    for (const e of data?.edges || []) {
      if (!m.has(e.src)) m.set(e.src, []); if (!m.has(e.dst)) m.set(e.dst, []);
      m.get(e.src).push({ id: e.dst, type: e.type, dir: 'out', key: edgeKey(e) }); m.get(e.dst).push({ id: e.src, type: e.type, dir: 'in', key: edgeKey(e) });
    }
    return m;
  }, [data]);
  const rollup = useMemo(() => {
    const r = new Map();
    for (const n of data?.nodes || []) {
      if (n.type !== 'Shipment') continue;
      const add = (id) => { const x = r.get(id) || { value: 0, duties: 0 }; x.value += n.props.value || 0; x.duties += n.props.duties || 0; r.set(id, x); };
      add(n.id);
      for (const l of adj.get(n.id) || []) { add(l.id); for (const l2 of adj.get(l.id) || []) if (l2.dir === 'out' && byId.get(l2.id)?.type === 'TariffProgram') add(l2.id); }
    }
    return r;
  }, [data, adj, byId]);
  const counts = useMemo(() => { const c = {}; for (const n of data?.nodes || []) c[n.type] = (c[n.type] || 0) + 1; return c; }, [data]);
  useEffect(() => { if (data && !counts[listType]) { const first = Object.keys(TYPES).find((t) => counts[t]); if (first) setListType(first); } }, [counts]); // eslint-disable-line react-hooks/exhaustive-deps
  const linkCounts = useMemo(() => { const c = {}; for (const e of data?.edges || []) c[e.type] = (c[e.type] || 0) + 1; return c; }, [data]);

  const visibleIds = useMemo(() => {
    if (!data) return [];
    const base = mode === 'all' ? data.nodes.map((n) => n.id) : [...canvas];
    return base.filter((id) => byId.has(id) && !hiddenTypes.has(byId.get(id).type));
  }, [data, mode, canvas, hiddenTypes, byId]);

  const addToCanvas = (ids) => setCanvas((c) => { const n = new Set(c); ids.forEach((i) => n.add(i)); return n; });
  const pick = (id) => { setSel(id); setSelEdge(null); if (mode === 'investigation' && id) addToCanvas([id]); };
  const pickEdge = (k) => { setSelEdge(k); setSel(null); };
  const expand = (id) => {
    if (!id) return;
    const ns = (adj.get(id) || []).filter((l) => !hiddenLinks.has(l.type)).map((l) => l.id);
    const wasAll = mode === 'all';
    if (wasAll) setMode('investigation');
    setCanvas((c) => { const n = new Set(wasAll ? [] : c); n.add(id); ns.forEach((i) => n.add(i)); return n; });
    setSel(id); setSelEdge(null);
  };
  const saveView = () => {
    const name = window.prompt('Name this view');
    if (!name) return;
    const v = { name: name.slice(0, 60), mode, canvas: [...canvas], hiddenTypes: [...hiddenTypes], hiddenLinks: [...hiddenLinks], style, view };
    const next = [...views.filter((x) => x.name !== v.name), v];
    setViews(next); localStorage.setItem(VIEWS_KEY, JSON.stringify(next));
  };
  const applyView = (v) => {
    setMode(v.mode); setCanvas(new Set(v.canvas)); setHiddenTypes(new Set(v.hiddenTypes)); setHiddenLinks(new Set(v.hiddenLinks));
    setStyle({ ...DEFAULT_STYLE, ...v.style }); setView(v.view || 'graph'); setPanel('');
  };
  const deleteView = (name) => { const next = views.filter((x) => x.name !== name); setViews(next); localStorage.setItem(VIEWS_KEY, JSON.stringify(next)); };

  if (signin) {
    return (
      <div style={page}>
        <Header title="Trade graph">Your shipments, codes, countries and tariff programs as one connected graph.</Header>
        <SignInPanel onDone={load} />
      </div>
    );
  }
  if (!data) return <div style={{ padding: 20 }}>{error ? <Notice tone="bad">{error}</Notice> : <Spinner text="Loading your graph" />}</div>;
  if (!data.nodes.length) {
    return (
      <div style={page}>
        <Header title="Trade graph">Your shipments, codes, countries and tariff programs as one connected graph.</Header>
        <div style={{ fontSize: 13, color: colors.textSecondary }}>Your graph is empty. Run a pipeline to add objects.</div>
        <div style={{ marginTop: 10 }}><button type="button" style={button(true)} onClick={onOpenPipelines}>Build a pipeline</button></div>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const listed = data.nodes.filter((n) => n.type === listType && (!q || n.label.toLowerCase().includes(q) || JSON.stringify(n.props).toLowerCase().includes(q))).slice(0, 300);
  const tb = { ...button(false), height: 28, padding: '0 10px', fontSize: 12 };
  const seg = (on) => ({ ...tb, background: on ? colors.primaryMuted : 'transparent', borderColor: on ? colors.primary : colors.border, color: on ? colors.textPrimary : colors.textSecondary });
  const sectionHead = { padding: '10px 10px 4px', fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: colors.textSecondary };

  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0, background: colors.bg }}>
      <aside style={{ width: 260, flex: 'none', borderRight: `1px solid ${colors.border}`, background: colors.surface, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: 10 }}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search objects and properties" style={{ ...input, padding: '6px 9px', fontSize: 12 }} />
        </div>
        <div style={{ ...sectionHead, paddingTop: 0 }}>OBJECT TYPES</div>
        {Object.entries(TYPES).filter(([t]) => counts[t]).map(([t, v]) => (
          <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', background: listType === t ? colors.primaryMuted : 'transparent', cursor: 'pointer' }} onClick={() => setListType(t)}>
            <span style={{ width: 20, height: 20, borderRadius: 5, background: v.color, color: '#0b0f14', fontSize: 11, fontWeight: 800, display: 'grid', placeItems: 'center' }}>{v.icon}</span>
            <span style={{ flex: 1, fontSize: 12, fontWeight: listType === t ? 700 : 500 }}>{v.label}</span>
            <span style={{ fontSize: 11, color: colors.textSecondary, fontFamily: fonts.mono }}>{counts[t]}</span>
            <button type="button" title={hiddenTypes.has(t) ? 'Show on canvas' : 'Hide on canvas'} onClick={(e) => { e.stopPropagation(); setHiddenTypes((h) => { const n = new Set(h); n.has(t) ? n.delete(t) : n.add(t); return n; }); }}
              style={{ border: 0, background: 'transparent', color: hiddenTypes.has(t) ? colors.textMuted : colors.textSecondary, cursor: 'pointer', fontSize: 11, width: 34 }}>{hiddenTypes.has(t) ? 'off' : 'on'}</button>
          </div>
        ))}
        <div style={sectionHead}>LINK TYPES</div>
        {Object.entries(linkCounts).map(([t, c]) => (
          <label key={t} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 10px', fontSize: 11, cursor: 'pointer' }} title={LINK_HELP[t]}>
            <input type="checkbox" checked={!hiddenLinks.has(t)} onChange={() => setHiddenLinks((h) => { const n = new Set(h); n.has(t) ? n.delete(t) : n.add(t); return n; })} />
            <span style={{ flex: 1 }}>{linkName(t)}</span>
            <span style={{ color: colors.textSecondary, fontFamily: fonts.mono }}>{c}</span>
          </label>
        ))}
        <div style={sectionHead}>{TYPES[listType]?.label.toUpperCase()}{q ? ' MATCHING' : ''}</div>
        <div style={{ flex: 1, overflow: 'auto', borderTop: `1px solid ${colors.borderMuted}` }}>
          {listed.map((n) => (
            <button key={n.id} type="button" onClick={() => pick(n.id)} onDoubleClick={() => expand(n.id)} title="Click to open, double-click to expand on the canvas"
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 10px', border: 0, borderBottom: `1px solid ${colors.borderMuted}`, background: sel === n.id ? colors.primaryMuted : 'transparent', color: colors.textPrimary, cursor: 'pointer' }}>
              <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.label}</div>
              <div style={{ fontSize: 11, color: colors.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitle(n)}</div>
            </button>
          ))}
          {!listed.length && <div style={{ padding: 10, fontSize: 12, color: colors.textSecondary }}>No matches.</div>}
        </div>
      </aside>

      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderBottom: `1px solid ${colors.border}`, background: colors.surface, flexWrap: 'wrap', position: 'relative' }}>
          <b style={{ fontSize: 14, marginRight: 6 }}>Trade graph</b>
          <button type="button" style={seg(view === 'graph')} onClick={() => setView('graph')}>Graph</button>
          <button type="button" style={seg(view === 'table')} onClick={() => setView('table')}>Table</button>
          <span style={{ width: 10 }} />
          <button type="button" style={seg(mode === 'all')} onClick={() => setMode('all')} title="Every object in your graph">All objects</button>
          <button type="button" style={seg(mode === 'investigation')} onClick={() => setMode('investigation')} title="Only the objects you add and expand">Investigation{canvas.size ? ` (${canvas.size})` : ''}</button>
          {view === 'graph' && (
            <>
              <span style={{ width: 10 }} />
              <button type="button" style={tb} disabled={!sel} onClick={() => expand(sel)} title="Add the selected object's links to the canvas">Expand</button>
              {mode === 'investigation' && <button type="button" style={tb} disabled={!sel} onClick={() => { setCanvas((c) => { const n = new Set(c); n.delete(sel); return n; }); setSel(null); }}>Remove</button>}
              {mode === 'investigation' && <button type="button" style={tb} onClick={() => { setCanvas(new Set()); setSel(null); setSelEdge(null); }}>Clear</button>}
            </>
          )}
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: 11, color: colors.textSecondary }}>{visibleIds.length} objects · click a node or link for details</span>
          <button type="button" style={seg(panel === 'customize')} onClick={() => setPanel(panel === 'customize' ? '' : 'customize')}>Customize</button>
          <button type="button" style={seg(panel === 'views')} onClick={() => setPanel(panel === 'views' ? '' : 'views')}>Views{views.length ? ` (${views.length})` : ''}</button>
          {panel === 'customize' && <Customize style={style} setStyle={setStyle} onClose={() => setPanel('')} />}
          {panel === 'views' && <Views views={views} onSave={saveView} onApply={applyView} onDelete={deleteView} onReset={() => { setStyle(DEFAULT_STYLE); setHiddenTypes(new Set()); setHiddenLinks(new Set()); setMode('all'); setPanel(''); }} />}
        </div>
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {view === 'graph' ? (
            <Canvas data={data} byId={byId} visibleIds={visibleIds} hiddenLinks={hiddenLinks} style={style} rollup={rollup} sel={sel} selEdge={selEdge} search={q}
              onSelect={pick} onSelectEdge={pickEdge} onExpand={expand} empty={mode === 'investigation' && !canvas.size} />
          ) : (
            <TableView nodes={data.nodes.filter((n) => mode === 'all' || canvas.has(n.id))} type={listType} setType={setListType} counts={counts} style={style} setStyle={setStyle} sel={sel} onSelect={pick} search={q} />
          )}
          {view === 'graph' && <Legend style={style} counts={counts} hiddenTypes={hiddenTypes} />}
        </div>
      </main>

      {sel && byId.has(sel) && <ObjectView key={sel} node={byId.get(sel)} links={adj.get(sel) || []} byId={byId} edgeById={edgeById} onPick={pick} onPickEdge={pickEdge} onExpand={expand} onClose={() => setSel(null)} />}
      {selEdge && edgeById.has(selEdge) && <LinkView edge={edgeById.get(selEdge)} byId={byId} onPick={pick} onClose={() => setSelEdge(null)} />}
    </div>
  );
}

function subtitle(n) {
  const p = n.props;
  if (n.type === 'Shipment') return `${p.hts} · ${p.origin || 'no origin'} · ${money(p.value)} · duties ${money(p.duties)}`;
  if (n.type === 'HTSCode') return `${p.general || ''}${p.usmca ? ` · USMCA ${p.usmca}` : ''} · ${p.description || ''}`;
  if (n.type === 'Country') return p.duty ? `country duty ${p.duty}` : 'no country duty';
  if (n.type === 'TariffProgram') return [p.heading, p.percent != null ? `${p.percent}%` : p.rate].filter(Boolean).join(' · ');
  if (n.type === 'Crossing') return p.standardDelay != null ? `${p.standardDelay} min truck wait · ${p.border || ''}` : 'crossing';
  if (n.type === 'Document') return `${p.type || ''} · ${p.published || ''}`;
  return '';
}

function Canvas({ data, byId, visibleIds, hiddenLinks, style, rollup, sel, selEdge, search, onSelect, onSelectEdge, onExpand, empty }) {
  const box = useRef(null);
  const sigma = useRef(null);
  const positions = useRef(new Map());
  const cb = useRef({});
  cb.current = { onSelect, onSelectEdge, onExpand };
  const [hoverEdge, setHoverEdge] = useState(null);

  useEffect(() => {
    if (!box.current || !visibleIds.length) return undefined;
    const vis = new Set(visibleIds);
    const g = new Graph({ type: 'directed', multi: true });
    for (const id of visibleIds) {
      const n = byId.get(id);
      const p = positions.current.get(`${style.layout}:${id}`);
      g.addNode(id, { label: n.label.length > 42 ? `${n.label.slice(0, 40)}…` : n.label, x: p?.x ?? Math.random() * 100, y: p?.y ?? Math.random() * 100, size: 5, color: typeColor(n.type), ntype: n.type });
    }
    for (const e of data.edges) {
      if (hiddenLinks.has(e.type) || !vis.has(e.src) || !vis.has(e.dst)) continue;
      g.addEdgeWithKey(edgeKey(e), e.src, e.dst, { size: 2.2, color: 'rgba(148,163,184,0.45)', label: linkName(e.type), etype: e.type });
    }
    const fresh = visibleIds.filter((id) => !positions.current.has(`${style.layout}:${id}`)).length;
    if (style.layout === 'force') {
      if (fresh) forceAtlas2.assign(g, { iterations: fresh === visibleIds.length ? 300 : 120, settings: { ...forceAtlas2.inferSettings(g), gravity: 1, scalingRatio: 8, barnesHutOptimize: g.order > 400 } });
    } else {
      const groups = {};
      g.forEachNode((id, a) => { (groups[a.ntype] = groups[a.ntype] || []).push(id); });
      Object.keys(TYPES).filter((t) => groups[t]).forEach((t, ti) => {
        const ids = groups[t].sort((a, b) => g.getNodeAttribute(a, 'label').localeCompare(g.getNodeAttribute(b, 'label')));
        ids.forEach((id, i) => {
          if (style.layout === 'rings') { const r = 40 + ti * 45; const a = (i / ids.length) * Math.PI * 2 + ti * 0.4; g.mergeNodeAttributes(id, { x: Math.cos(a) * r, y: Math.sin(a) * r }); }
          else g.mergeNodeAttributes(id, { x: ti * 120, y: -(i - ids.length / 2) * 14 });
        });
      });
    }
    g.forEachNode((id, a) => positions.current.set(`${style.layout}:${id}`, { x: a.x, y: a.y }));
    const s = new Sigma(g, box.current, {
      enableEdgeEvents: true, doubleClickZoomingRatio: 1, zIndex: true, renderEdgeLabels: style.edgeLabels, edgeLabelColor: { color: '#9ca3af' }, edgeLabelSize: 10,
      labelColor: { color: '#e5e7eb' }, labelSize: 12, defaultEdgeType: 'arrow', defaultDrawNodeHover: drawHover,
      labelRenderedSizeThreshold: style.labels === 'all' ? 0 : style.labels === 'none' ? 1e9 : g.order > 300 ? 9 : 4,
    });
    s.on('clickNode', ({ node }) => cb.current.onSelect(node));
    s.on('doubleClickNode', ({ node, event }) => { event.preventSigmaDefault?.(); cb.current.onExpand(node); });
    s.on('clickEdge', ({ edge }) => cb.current.onSelectEdge(edge));
    const setCursor = (c) => { if (box.current) box.current.style.cursor = c; };
    s.on('enterEdge', ({ edge }) => { setHoverEdge(edge); setCursor('pointer'); });
    s.on('leaveEdge', () => { setHoverEdge(null); setCursor(''); });
    s.on('enterNode', () => setCursor('pointer'));
    s.on('leaveNode', () => setCursor(''));
    s.on('clickStage', () => { cb.current.onSelect(null); cb.current.onSelectEdge(null); });
    sigma.current = s;
    return () => { s.kill(); sigma.current = null; };
  }, [visibleIds, hiddenLinks, style.layout, style.edgeLabels, style.labels, data, byId]);

  useEffect(() => {
    const s = sigma.current;
    if (!s) return;
    const g = s.getGraph();
    const sizeOf = (id) => {
      if (style.sizeBy === 'links') return Math.min(18, 3 + Math.sqrt(g.degree(id)) * 2.2);
      const v = rollup.get(id)?.[style.sizeBy === 'value' ? 'value' : 'duties'] || 0;
      return Math.min(22, 3 + Math.sqrt(v) / (style.sizeBy === 'value' ? 40 : 15));
    };
    const colorOf = (id) => {
      const n = byId.get(id);
      if (style.colorBy === 'rate') return rateColor(nodeRate(n));
      if (style.colorBy === 'pipeline') return n.props.pipeline ? PALETTE[hash(n.props.pipeline) % PALETTE.length] : '#4b5563';
      if (style.colorBy === 'origin') { const o = n.type === 'Country' ? n.label : n.props.origin; return o ? PALETTE[hash(o) % PALETTE.length] : '#4b5563'; }
      return typeColor(n.type);
    };
    g.forEachNode((id) => g.mergeNodeAttributes(id, { size: sizeOf(id), color: colorOf(id) }));
    const edgeEnds = selEdge && g.hasEdge(selEdge) ? new Set(g.extremities(selEdge)) : null;
    const near = sel && g.hasNode(sel) ? new Set([sel, ...g.neighbors(sel)]) : edgeEnds;
    s.setSetting('nodeReducer', (n, a) => {
      const out = { ...a };
      const hit = !search || a.label.toLowerCase().includes(search) || JSON.stringify(byId.get(n)?.props || {}).toLowerCase().includes(search);
      if (!hit || (near && !near.has(n))) { out.color = '#273040'; out.label = ''; out.zIndex = 0; }
      if (n === sel || edgeEnds?.has(n)) { out.highlighted = true; out.zIndex = 2; }
      if (n === sel) out.size = a.size + 4;
      return out;
    });
    s.setSetting('edgeReducer', (e, a) => {
      if (e === selEdge) return { ...a, color: '#fbbf24', size: 3.5, forceLabel: true, zIndex: 3 };
      if (e === hoverEdge) return { ...a, color: '#e5e7eb', size: 3, forceLabel: true, zIndex: 2 };
      if (!near) return a;
      const [src, dst] = g.extremities(e);
      return sel && (src === sel || dst === sel) ? { ...a, color: '#e5e7eb', size: 2, forceLabel: true } : { ...a, color: 'rgba(148,163,184,0.08)', label: '' };
    });
    s.refresh();
  }, [style.colorBy, style.sizeBy, sel, selEdge, hoverEdge, search, rollup, byId, visibleIds, style.layout, style.labels, style.edgeLabels]);

  return (
    <div style={{ position: 'absolute', inset: 0, backgroundColor: '#070a10', backgroundImage: `radial-gradient(${colors.borderMuted} 1px, transparent 1px)`, backgroundSize: '18px 18px' }}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {empty && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
          <div style={{ textAlign: 'center', color: colors.textSecondary, fontSize: 13, maxWidth: 360 }}>
            Your investigation is empty. Pick an object on the left to add it, then double-click it (or press Expand) to bring in what it links to.
          </div>
        </div>
      )}
    </div>
  );
}

function Legend({ style, counts, hiddenTypes }) {
  const box = { position: 'absolute', left: 10, bottom: 10, background: 'rgba(13,17,23,0.9)', border: `1px solid ${colors.border}`, borderRadius: 6, padding: '6px 9px', fontSize: 11, display: 'flex', gap: 10, flexWrap: 'wrap', maxWidth: '70%' };
  if (style.colorBy === 'rate') {
    return <div style={box}><span>Duty rate</span>{[0, 10, 20, 30].map((p) => <span key={p} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: '50%', background: rateColor(p) }} />{p}%{p === 30 ? '+' : ''}</span>)}<span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: '50%', background: '#4b5563' }} />no rate</span></div>;
  }
  if (style.colorBy !== 'type') return <div style={box}>Coloured by {style.colorBy === 'pipeline' ? 'source pipeline' : 'origin country'}; grey has none</div>;
  return (
    <div style={box}>
      {Object.entries(TYPES).filter(([t]) => counts[t] && !hiddenTypes.has(t)).map(([t, v]) => (
        <span key={t} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: '50%', background: v.color }} />{v.label}</span>
      ))}
    </div>
  );
}

function Popover({ children, right = 12 }) {
  return <div style={{ position: 'absolute', top: '100%', right, zIndex: 20, marginTop: 4, width: 280, background: colors.surfaceElevated, border: `1px solid ${colors.border}`, borderRadius: 8, padding: 12, boxShadow: '0 8px 24px rgba(0,0,0,0.5)', fontSize: 12, display: 'grid', gap: 10 }}>{children}</div>;
}
function Choice({ label: l, value, options, onChange }) {
  return (
    <div>
      <div style={{ color: colors.textSecondary, marginBottom: 4 }}>{l}</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {options.map(([v, t]) => (
          <button key={v} type="button" onClick={() => onChange(v)} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 5, cursor: 'pointer', border: `1px solid ${value === v ? colors.primary : colors.border}`, background: value === v ? colors.primaryMuted : 'transparent', color: colors.textPrimary }}>{t}</button>
        ))}
      </div>
    </div>
  );
}
function Customize({ style, setStyle, onClose }) {
  const set = (k) => (v) => setStyle((s) => ({ ...s, [k]: v }));
  return (
    <Popover right={90}>
      <Choice label="Colour by" value={style.colorBy} onChange={set('colorBy')} options={[['type', 'Object type'], ['rate', 'Duty rate'], ['origin', 'Origin'], ['pipeline', 'Pipeline']]} />
      <Choice label="Size by" value={style.sizeBy} onChange={set('sizeBy')} options={[['links', 'Links'], ['value', 'Customs value'], ['duties', 'Duties paid']]} />
      <Choice label="Layout" value={style.layout} onChange={set('layout')} options={[['force', 'Network'], ['rings', 'Rings by type'], ['columns', 'Columns by type']]} />
      <Choice label="Object labels" value={style.labels} onChange={set('labels')} options={[['auto', 'Auto'], ['all', 'Always'], ['none', 'On hover']]} />
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={style.edgeLabels} onChange={(e) => set('edgeLabels')(e.target.checked)} />Show link names</label>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <button type="button" style={{ ...button(false), height: 26, fontSize: 11 }} onClick={() => setStyle(DEFAULT_STYLE)}>Reset style</button>
        <button type="button" style={{ ...button(true), height: 26, fontSize: 11 }} onClick={onClose}>Done</button>
      </div>
    </Popover>
  );
}
function Views({ views, onSave, onApply, onDelete, onReset }) {
  return (
    <Popover>
      <div style={{ color: colors.textSecondary }}>A view saves the canvas, filters, style and table columns in this browser.</div>
      {views.map((v) => (
        <div key={v.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" onClick={() => onApply(v)} style={{ flex: 1, textAlign: 'left', padding: '5px 8px', borderRadius: 5, border: `1px solid ${colors.border}`, background: 'transparent', color: colors.textPrimary, cursor: 'pointer' }}>
            <b>{v.name}</b><div style={{ color: colors.textSecondary, fontSize: 11 }}>{v.mode === 'investigation' ? `${v.canvas.length} objects` : 'all objects'} · {v.view}</div>
          </button>
          <button type="button" onClick={() => onDelete(v.name)} style={{ border: 0, background: 'transparent', color: colors.textMuted, cursor: 'pointer' }} title="Delete view">✕</button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" style={{ ...button(true), height: 26, fontSize: 11 }} onClick={onSave}>Save current view</button>
        <button type="button" style={{ ...button(false), height: 26, fontSize: 11 }} onClick={onReset}>Reset all</button>
      </div>
    </Popover>
  );
}

function TableView({ nodes, type, setType, counts, style, setStyle, sel, onSelect, search }) {
  const rows = nodes.filter((n) => n.type === type && (!search || n.label.toLowerCase().includes(search) || JSON.stringify(n.props).toLowerCase().includes(search)));
  const allCols = useMemo(() => { const s = new Set(); rows.slice(0, 200).forEach((n) => Object.keys(n.props).forEach((k) => s.add(k))); return [...s]; }, [rows]);
  const cols = style.tableCols[type]?.filter((c) => allCols.includes(c)) || allCols.slice(0, 9);
  const [pickCols, setPickCols] = useState(false);
  const [sort, setSort] = useState(null);
  const sorted = sort ? [...rows].sort((a, b) => { const x = a.props[sort.k]; const y = b.props[sort.k]; const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? '')); return sort.asc ? r : -r; }) : rows;
  const toggleCol = (c) => setStyle((s) => { const cur = s.tableCols[type] || cols; const next = cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]; return { ...s, tableCols: { ...s.tableCols, [type]: next } }; });
  const th = { textAlign: 'left', padding: '7px 10px', color: colors.textSecondary, borderBottom: `1px solid ${colors.border}`, whiteSpace: 'nowrap', position: 'sticky', top: 0, background: colors.surface, fontSize: 11, cursor: 'pointer' };
  const td = { padding: '5px 10px', whiteSpace: 'nowrap', borderBottom: `1px solid ${colors.borderMuted}`, fontFamily: fonts.mono, fontSize: 11, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' };
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: 4, padding: '6px 10px', borderBottom: `1px solid ${colors.border}`, alignItems: 'center', flexWrap: 'wrap', position: 'relative' }}>
        {Object.entries(TYPES).filter(([t]) => counts[t]).map(([t, v]) => (
          <button key={t} type="button" onClick={() => { setType(t); setSort(null); }} style={{ padding: '4px 9px', fontSize: 11, borderRadius: 5, cursor: 'pointer', border: `1px solid ${type === t ? v.color : colors.border}`, background: type === t ? `${v.color}22` : 'transparent', color: colors.textPrimary }}>{v.label}</button>
        ))}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: colors.textSecondary }}>{rows.length} rows</span>
        <button type="button" style={{ ...button(false), height: 26, fontSize: 11 }} onClick={() => setPickCols(!pickCols)}>Columns</button>
        {pickCols && (
          <Popover>
            <div style={{ color: colors.textSecondary }}>Columns for {TYPES[type]?.label}</div>
            <div style={{ display: 'grid', gap: 4, maxHeight: 260, overflow: 'auto' }}>
              {allCols.map((c) => <label key={c} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={cols.includes(c)} onChange={() => toggleCol(c)} />{c}</label>)}
            </div>
            <button type="button" style={{ ...button(true), height: 26, fontSize: 11 }} onClick={() => setPickCols(false)}>Done</button>
          </Popover>
        )}
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr><th style={th}>label</th>{cols.map((c) => <th key={c} style={th} onClick={() => setSort((s) => ({ k: c, asc: s?.k === c ? !s.asc : true }))}>{c}{sort?.k === c ? (sort.asc ? ' ▲' : ' ▼') : ''}</th>)}</tr></thead>
          <tbody>
            {sorted.slice(0, 1000).map((n) => (
              <tr key={n.id} onClick={() => onSelect(n.id)} style={{ cursor: 'pointer', background: sel === n.id ? colors.primaryMuted : undefined }}>
                <td style={{ ...td, fontFamily: fonts.sans, fontWeight: 600 }}>{n.label}</td>
                {cols.map((c) => <td key={c} style={{ ...td, textAlign: typeof n.props[c] === 'number' ? 'right' : 'left' }}>{fmt(c, n.props[c]) || <span style={{ color: colors.textMuted }}>null</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Side({ children }) {
  return <aside style={{ width: 340, flex: 'none', borderLeft: `1px solid ${colors.border}`, background: colors.surface, overflow: 'auto', fontSize: 12 }}>{children}</aside>;
}
function Section({ title, children }) {
  return (
    <div style={{ padding: '10px 14px', borderBottom: `1px solid ${colors.borderMuted}` }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: colors.textSecondary, marginBottom: 6 }}>{title.toUpperCase()}</div>
      {children}
    </div>
  );
}
function ObjChip({ node, onPick }) {
  const t = TYPES[node?.type] || {};
  return (
    <button type="button" onClick={() => node && onPick(node.id)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', padding: 8, borderRadius: 6, border: `1px solid ${colors.border}`, background: colors.surfaceElevated, color: colors.textPrimary, cursor: 'pointer' }}>
      <span style={{ width: 24, height: 24, borderRadius: 6, background: t.color, color: '#0b0f14', fontWeight: 800, fontSize: 11, display: 'grid', placeItems: 'center', flex: 'none' }}>{t.icon}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 10, color: t.color, fontWeight: 700 }}>{(t.label || node?.type || '').replace(/s$/, '').toUpperCase()}</span>
        <span style={{ display: 'block', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node?.label || 'unknown'}</span>
      </span>
    </button>
  );
}

function LinkView({ edge, byId, onPick, onClose }) {
  const props = Object.entries(edge.props || {}).filter(([, v]) => v !== null && v !== '');
  return (
    <Side>
      <div style={{ padding: 14, borderBottom: `1px solid ${colors.border}`, display: 'flex', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: '#fbbf24' }}>LINK</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{linkName(edge.type)}</div>
        </div>
        <button type="button" onClick={onClose} style={{ border: 0, background: 'transparent', color: colors.textSecondary, cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>
      <Section title="Connects">
        <ObjChip node={byId.get(edge.src)} onPick={onPick} />
        <div style={{ textAlign: 'center', color: colors.textSecondary, margin: '4px 0' }}>↓ {linkName(edge.type)}</div>
        <ObjChip node={byId.get(edge.dst)} onPick={onPick} />
      </Section>
      <Section title="What it means"><div style={{ color: colors.textSecondary }}>{LINK_HELP[edge.type] || 'A relationship written by a pipeline.'}</div></Section>
      <Section title="Properties">
        {props.length ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px' }}>
            {props.map(([k, v]) => (
              <React.Fragment key={k}>
                <span style={{ color: colors.textSecondary }}>{k}</span>
                <span style={{ fontFamily: fonts.mono }}>{k === 'percent' ? `${v}%` : k === 'likely' ? (v ? 'yes, inferred from the HTS chapter' : 'no') : fmt(k, v)}</span>
              </React.Fragment>
            ))}
          </div>
        ) : <span style={{ color: colors.textMuted }}>No properties on this link.</span>}
      </Section>
    </Side>
  );
}

function ObjectView({ node, links, byId, edgeById, onPick, onPickEdge, onExpand, onClose }) {
  const [d, setD] = useState(null);
  const [delta, setDelta] = useState(10);
  const [impact, setImpact] = useState(null);
  const [open, setOpen] = useState({});
  const canImpact = IMPACT_TYPES.includes(node.type);
  useEffect(() => { graphApi.node(node.id).then(setD).catch(() => {}); }, [node.id]);
  useEffect(() => { if (canImpact) graphApi.impact(node.id, delta).then(setImpact).catch(() => {}); }, [node.id, delta, canImpact]);

  const groups = {};
  for (const l of links) { const k = `${l.dir === 'out' ? '' : '← '}${linkName(l.type)}`; (groups[k] = groups[k] || []).push(l); }
  const props = Object.entries(node.props).filter(([, v]) => v !== null && v !== '');
  const t = TYPES[node.type] || {};
  return (
    <Side>
      <div style={{ padding: 14, borderBottom: `1px solid ${colors.border}`, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <span style={{ width: 34, height: 34, borderRadius: 8, background: t.color, color: '#0b0f14', fontWeight: 800, display: 'grid', placeItems: 'center', flex: 'none' }}>{t.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: t.color }}>{(t.label || node.type).replace(/s$/, '').toUpperCase()}</div>
          <div style={{ fontSize: 15, fontWeight: 700, wordBreak: 'break-word' }}>{node.label}</div>
        </div>
        <button type="button" onClick={onClose} style={{ border: 0, background: 'transparent', color: colors.textSecondary, cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>
      <div style={{ padding: '10px 14px', display: 'flex', gap: 6, borderBottom: `1px solid ${colors.border}` }}>
        <button type="button" style={{ ...button(true), height: 26, fontSize: 11 }} onClick={() => onExpand(node.id)}>Expand on canvas</button>
        {node.props.url && <a href={node.props.url} target="_blank" rel="noreferrer" style={{ ...button(false), height: 26, fontSize: 11, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Open notice</a>}
      </div>
      <Section title="Properties">
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px' }}>
          {props.map(([k, v]) => (
            <React.Fragment key={k}>
              <span style={{ color: colors.textSecondary }}>{k}</span>
              <span style={{ fontFamily: fonts.mono, wordBreak: 'break-word' }}>{fmt(k, v)}</span>
            </React.Fragment>
          ))}
        </div>
        {node.props.programLikely && <div style={{ marginTop: 6, color: colors.warn }}>Section 232 inferred from the HTS chapter. Confirm with your broker.</div>}
      </Section>
      {canImpact && impact && (
        <Section title="What-if impact">
          <div>{impact.shipments} loads · value {money(impact.value)} · duties and fees now {money(impact.duties)}</div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            If this duty rose by
            <input type="number" value={delta} min={-100} max={200} step={0.5} onChange={(e) => setDelta(Number(e.target.value))} style={{ ...input, width: 70, padding: '3px 6px' }} />
            points
          </label>
          <div style={{ marginTop: 6, fontSize: 14 }}>Extra cost: <b>{money(impact.extra)}</b></div>
          {impact.top.slice(0, 6).map((s) => (
            <button key={s.id} type="button" onClick={() => onPick(s.id)} style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginTop: 4, background: 'transparent', border: 0, color: colors.textPrimary, cursor: 'pointer', padding: 0, fontSize: 12 }}>
              <span>{s.label} · {s.hts}</span><span style={{ fontFamily: fonts.mono }}>{money(s.duties)}</span>
            </button>
          ))}
        </Section>
      )}
      <Section title={`Linked objects (${links.length})`}>
        {Object.entries(groups).map(([k, ls]) => (
          <div key={k} style={{ marginBottom: 6 }}>
            <button type="button" onClick={() => setOpen((o) => ({ ...o, [k]: o[k] === false }))} style={{ display: 'flex', justifyContent: 'space-between', width: '100%', border: 0, background: 'transparent', color: colors.textSecondary, cursor: 'pointer', padding: '3px 0', fontSize: 11, fontWeight: 700 }}>
              <span>{open[k] === false ? '▸' : '▾'} {k}</span><span>{ls.length}</span>
            </button>
            {open[k] !== false && ls.slice(0, 40).map((l) => {
              const o = byId.get(l.id);
              const amt = edgeById.get(l.key)?.props?.amount;
              return (
                <div key={l.key} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button type="button" onClick={() => onPick(l.id)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 7, textAlign: 'left', border: 0, background: 'transparent', color: colors.textPrimary, cursor: 'pointer', padding: '3px 0 3px 10px', fontSize: 12 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: typeColor(o?.type), flex: 'none' }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o?.label || l.id}</span>
                    {amt != null && <span style={{ marginLeft: 'auto', fontFamily: fonts.mono, color: colors.textSecondary }}>{money(amt)}</span>}
                  </button>
                  <button type="button" title="Link details" onClick={() => onPickEdge(l.key)} style={{ border: 0, background: 'transparent', color: colors.textMuted, cursor: 'pointer', fontSize: 11 }}>link</button>
                </div>
              );
            })}
          </div>
        ))}
      </Section>
      {d?.lineage && (
        <Section title="Lineage">
          <div style={{ color: colors.textSecondary }}>
            Written by pipeline <b style={{ color: colors.textPrimary }}>{d.lineage.pipeline}</b>, build {d.lineage.id.slice(-10)}{d.lineage.input_version ? `, input v${d.lineage.input_version}` : ''}, {d.lineage.started_at} UTC.
          </div>
        </Section>
      )}
    </Side>
  );
}
