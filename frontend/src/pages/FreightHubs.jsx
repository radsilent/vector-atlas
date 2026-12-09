/**
 * Freight hubs: every US principal seaport, rail intermodal ramp, air cargo terminal, Ro/Ro terminal
 * and interstate truck parking area from the BTS National Transportation Atlas Database.
 * Search, filter, sort by distance from a point, and jump to any location on the globe.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { colors, fonts } from '../theme.js';
import { freightLocations, HUB_TYPES } from '../tariffs/api.js';
import { page, input, button, Header, Notice, Source, Spinner } from '../tariffs/ui.jsx';

const miles = (a, b) => {
  const R = 3958.8; const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r; const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export default function FreightHubs({ onShow }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [types, setTypes] = useState({ port: true, rail: true, air: true, roro: true, parking: false });
  const [state, setState] = useState('');
  const [q, setQ] = useState('');
  const [near, setNear] = useState('');
  const [origin, setOrigin] = useState(null);
  const [nearErr, setNearErr] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => { freightLocations().then(setD).catch((e) => setError(e.message)); }, []);

  const states = useMemo(() => [...new Set((d?.locations || []).map((l) => l.state).filter(Boolean))].sort(), [d]);

  // "Near" accepts a hub name already in the list (e.g. "Laredo", "Savannah") or "lat, lon".
  const setNearFrom = (text) => {
    setNear(text); setNearErr('');
    const t = text.trim();
    if (!t) { setOrigin(null); return; }
    const m = t.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (m) { setOrigin({ lat: Number(m[1]), lon: Number(m[2]), label: t }); return; }
    const hit = (d?.locations || []).find((l) => l.name.toLowerCase() === t.toLowerCase())
      || (d?.locations || []).find((l) => l.city && l.city.toLowerCase() === t.toLowerCase())
      || (d?.locations || []).find((l) => `${l.name} ${l.city}`.toLowerCase().includes(t.toLowerCase()));
    if (hit) setOrigin({ lat: hit.lat, lon: hit.lon, label: `${hit.name}${hit.state ? `, ${hit.state}` : ''}` });
    else { setOrigin(null); setNearErr('No hub or city by that name. Type a city that has a hub, or coordinates like 27.5, -99.5.'); }
  };

  const rows = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let r = (d?.locations || []).filter((l) => types[l.type] && (!state || l.state === state)
      && words.every((w) => `${l.name} ${l.city} ${l.state} ${Object.values(l.props || {}).join(' ')}`.toLowerCase().includes(w)));
    if (origin) r = r.map((l) => ({ ...l, dist: miles(origin, l) })).sort((a, b) => a.dist - b.dist);
    else r = [...r].sort((a, b) => (a.state || 'ZZ').localeCompare(b.state || 'ZZ') || a.name.localeCompare(b.name));
    return r;
  }, [d, types, state, q, origin]);

  return (
    <div style={page}>
      <Header title="Freight hubs">
        Seaports, rail intermodal ramps, air cargo terminals, Ro/Ro terminals and truck parking across the US. Find pickup and drop points near a lane, then see them on the globe.
      </Header>
      {error && <Notice tone="bad">{error}</Notice>}
      {!d && !error && <Spinner text="Loading freight locations" />}
      {d && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>
            {Object.entries(HUB_TYPES).map(([t, h]) => (
              <button key={t} type="button" onClick={() => setTypes((s) => ({ ...s, [t]: !s[t] }))}
                style={{ fontSize: 12, padding: '5px 10px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${types[t] ? h.color : colors.borderMuted}`,
                  background: types[t] ? `${h.color}22` : 'transparent', color: types[t] ? colors.textPrimary : colors.textSecondary }}>
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: h.color, marginRight: 6 }} />
                {h.label} ({(d.counts?.[t] || 0).toLocaleString()})
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 2fr) minmax(120px, 1fr) minmax(200px, 2fr)', gap: 8, marginBottom: 6 }}>
            <input style={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, city, railroad, operator, highway" />
            <select style={input} value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">All states</option>
              {states.map((s) => <option key={s}>{s}</option>)}
            </select>
            <input style={input} value={near} onChange={(e) => setNearFrom(e.target.value)} placeholder="Sort by distance from: a city (Laredo) or 27.5, -99.5" />
          </div>
          {nearErr && <Notice tone="warn">{nearErr}</Notice>}
          <div style={{ fontSize: 12, color: colors.textSecondary, margin: '6px 0 10px' }}>
            {rows.length.toLocaleString()} locations{origin ? `, nearest to ${origin.label} first` : ''}{rows.length > 500 ? '; showing the first 500, narrow the search to see more' : ''}.
          </div>
          <div style={{ border: `1px solid ${colors.border}`, borderRadius: 8, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: colors.surface, textAlign: 'left' }}>
                  {['Type', 'Name', 'City', 'State', origin ? 'Miles' : null, 'Details', ''].filter((h) => h !== null).map((h) => <th key={h} style={{ padding: '8px 10px', fontWeight: 600, color: colors.textSecondary }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((l) => {
                  const h = HUB_TYPES[l.type];
                  const lead = l.props.Railroads || l.props.Operators || l.props['Operated by'] || l.props.Highway || l.props['Port type'] || '';
                  return (
                    <React.Fragment key={l.id}>
                      <tr style={{ borderTop: `1px solid ${colors.borderMuted}`, cursor: 'pointer' }} onClick={() => setOpen(open === l.id ? null : l.id)}>
                        <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: h.color, marginRight: 6 }} />{h.one}</td>
                        <td style={{ padding: '7px 10px', fontWeight: 600 }}>{l.name}</td>
                        <td style={{ padding: '7px 10px' }}>{l.city}</td>
                        <td style={{ padding: '7px 10px' }}>{l.state}</td>
                        {origin && <td style={{ padding: '7px 10px', fontFamily: fonts.mono }}>{Math.round(l.dist).toLocaleString()}</td>}
                        <td style={{ padding: '7px 10px', color: colors.textSecondary }}>{String(lead)}</td>
                        <td style={{ padding: '4px 10px', textAlign: 'right' }}>
                          <button type="button" style={{ ...button(false), height: 26, fontSize: 11 }} onClick={(e) => { e.stopPropagation(); onShow?.(l); }}>Show on globe</button>
                        </td>
                      </tr>
                      {open === l.id && (
                        <tr><td colSpan={origin ? 7 : 6} style={{ padding: '6px 10px 12px 28px', background: colors.surface, lineHeight: 1.6 }}>
                          {Object.entries(l.props).map(([k, v]) => <div key={k}><span style={{ color: colors.textSecondary }}>{k}:</span> {String(v)}</div>)}
                          <div style={{ color: colors.textMuted }}>{l.lat.toFixed(4)}, {l.lon.toFixed(4)} · <a href={`https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lon}`} target="_blank" rel="noreferrer" style={{ color: colors.primaryHover }}>Open in Google Maps</a></div>
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Source>{d.source}, public domain. Seaports are the 150 principal US ports by tonnage (USACE); rail ramps are TOFC/COFC terminals. Some records date from 2018 to 2022, as published.</Source>
        </>
      )}
    </div>
  );
}
