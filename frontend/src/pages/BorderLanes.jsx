/**
 * Cross-border lanes: live commercial truck waits at US-Mexico and US-Canada ports (CBP),
 * on a map, with the latest tariff actions that name Mexico or Canada.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { colors, fonts } from '../theme.js';
import { borderWaits, tariffActions } from '../tariffs/api.js';
import { page, card, button, Header, Badge, Notice, Source, Spinner } from '../tariffs/ui.jsx';

const REFRESH_MS = 5 * 60 * 1000;

function tone(p) {
  if (!/open/i.test(p.status)) return ['bad', colors.fail, 'Closed'];
  const d = p.standard.delay;
  if (d == null) return ['neutral', colors.pending, p.standard.status || 'No report'];
  if (d <= 15) return ['good', colors.pass, `${d} min`];
  if (d <= 45) return ['warn', colors.warn, `${d} min`];
  return ['bad', colors.fail, `${d} min`];
}

function popupHtml(p) {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lane = (n, l) => `<div>${n}: <b>${l.delay != null ? `${l.delay} min` : esc(l.status || 'no report')}</b>${l.open != null ? `, ${l.open} lane${l.open === 1 ? '' : 's'} open` : ''}</div>`;
  return `<div style="font:12px/1.5 sans-serif;min-width:180px"><b>${esc(p.port)}${p.crossing ? `, ${esc(p.crossing)}` : ''}</b>
    <div style="color:#666">${esc(p.border)} border · ${esc(p.hours)}</div>${lane('Standard trucks', p.standard)}${lane('FAST trucks', p.fast)}
    <div style="color:#888">${esc(p.standard.updated || p.asOf)}</div></div>`;
}

function useLeafletMap(ports) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([39, -98], 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 12, className: 'va-dark-tiles',
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    if (!layer.current) return;
    layer.current.clearLayers();
    for (const p of ports) {
      if (p.lat == null) continue;
      const [, c] = tone(p);
      L.circleMarker([p.lat, p.lon], { radius: 7, color: '#0d1117', weight: 1.5, fillColor: c, fillOpacity: 0.95 })
        .bindPopup(popupHtml(p)).addTo(layer.current);
    }
  }, [ports]);
  return { el, map };
}

export default function BorderLanes() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [border, setBorder] = useState('Mexico');
  const [actions, setActions] = useState({ Mexico: null, Canada: null });

  async function load() {
    try { setData(await borderWaits()); setError(''); }
    catch (e) { setError(e.message); }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (actions[border]) return;
    tariffActions({ q: border, days: 120 })
      .then((d) => {
        const named = d.actions.filter((a) => new RegExp(border, 'i').test(`${a.title} ${a.abstract}`));
        setActions((s) => ({ ...s, [border]: named.slice(0, 8) }));
      })
      .catch(() => setActions((s) => ({ ...s, [border]: [] })));
  }, [border]); // eslint-disable-line react-hooks/exhaustive-deps

  const ports = useMemo(() => (data?.ports || []).filter((p) => p.border === border)
    .sort((a, b) => (b.standard.delay ?? -1) - (a.standard.delay ?? -1)), [data, border]);
  const { el, map } = useLeafletMap(ports);

  useEffect(() => {
    if (!map.current) return;
    map.current.setView(border === 'Mexico' ? [30.2, -105] : [46.5, -92], border === 'Mexico' ? 5 : 4);
  }, [border, map]);

  return (
    <div style={page}>
      <Header title="Cross-border lanes">
        Live commercial truck waits at US land ports from CBP, refreshed every 5 minutes, next to the latest tariff
        actions that name {border}. Goods that qualify under USMCA can cross duty-free on most lines.
      </Header>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        {['Mexico', 'Canada'].map((b) => (
          <button key={b} type="button" onClick={() => setBorder(b)} style={button(border === b)}>US-{b} border</button>
        ))}
        <button type="button" onClick={load} style={button(false)}>Refresh</button>
        <span style={{ fontSize: 12, color: colors.textMuted }}>
          <Badge tone="good">15 min or less</Badge> <Badge tone="warn">16 to 45 min</Badge> <Badge tone="bad">over 45 min or closed</Badge>
        </span>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, alignItems: 'start' }}>
        <style>{'.va-dark-tiles{filter:invert(1) hue-rotate(180deg) brightness(0.85) contrast(0.9)}'}</style>
        <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
          <div ref={el} style={{ height: 460, width: '100%', background: colors.bg }} aria-label={`Map of US-${border} commercial crossings`} />
        </div>

        <div style={{ ...card, padding: 0, maxHeight: 460, overflow: 'auto' }}>
          {!data && !error && <Spinner text="Loading border waits" />}
          {ports.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: colors.textSecondary, fontSize: 11, textTransform: 'uppercase' }}>
                  {['Crossing', 'Standard', 'FAST', 'Lanes'].map((h) => <th key={h} style={{ padding: '10px 12px', borderBottom: `1px solid ${colors.border}`, position: 'sticky', top: 0, background: colors.surface }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {ports.map((p) => {
                  const [t, , text] = tone(p);
                  return (
                    <tr key={p.id} style={{ borderBottom: `1px solid ${colors.borderMuted}`, cursor: p.lat != null ? 'pointer' : 'default' }}
                      onClick={() => p.lat != null && map.current?.setView([p.lat, p.lon], 10)}>
                      <td style={{ padding: '8px 12px' }}>{p.port}{p.crossing && <div style={{ fontSize: 11, color: colors.textMuted }}>{p.crossing}</div>}</td>
                      <td style={{ padding: '8px 12px' }}><Badge tone={t}>{text}</Badge></td>
                      <td style={{ padding: '8px 12px', fontFamily: fonts.mono, fontSize: 12 }}>{p.fast.delay != null ? `${p.fast.delay} min` : ''}</td>
                      <td style={{ padding: '8px 12px', fontFamily: fonts.mono, fontSize: 12 }}>{p.standard.open ?? ''}{p.maxLanes ? ` / ${p.maxLanes}` : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div style={{ marginTop: 16, maxWidth: 980 }}>
        <h2 style={{ fontSize: 14, margin: '0 0 8px', color: colors.textSecondary }}>Latest tariff actions naming {border}</h2>
        {!actions[border] && <Spinner text="Checking the Federal Register" />}
        {actions[border]?.length === 0 && <Notice tone="info">No tariff actions naming {border} in the last 120 days.</Notice>}
        <div style={{ display: 'grid', gap: 8 }}>
          {actions[border]?.map((a) => (
            <a key={a.id} href={a.url} target="_blank" rel="noreferrer" style={{ ...card, padding: 12, color: colors.textPrimary, textDecoration: 'none', fontSize: 13 }}>
              <Badge>{a.published}</Badge>{a.effective && <> <Badge tone="warn">Effective {a.effective}</Badge></>} <span style={{ fontWeight: 600 }}>{a.title}</span>
            </a>
          ))}
        </div>
      </div>
      <Source>{data?.source || 'CBP Border Wait Times (bwt.cbp.gov)'}; Federal Register; map positions approximate</Source>
    </div>
  );
}
