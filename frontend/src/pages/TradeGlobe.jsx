/**
 * Home: a 3D Cesium globe of the US tariff picture for trucking and logistics.
 * Countries are shaded by their country-of-origin duty, US land crossings show live truck
 * waits, the busiest seaports and the main trade lanes into US gateways are drawn on top.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { feature } from 'topojson-client';
import countriesTopo from 'world-atlas/countries-110m.json';
import { colors, fonts } from '../theme.js';
import { tariffLayers, borderWaits, tariffActions, freightLocations, HUB_TYPES } from '../tariffs/api.js';
import { majorSeaports } from '../mobility/data/majorSeaports.js';
import { Badge } from '../tariffs/ui.jsx';

const ION = import.meta.env.VITE_CESIUM_ION_TOKEN || '';

const EU = ['Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France',
  'Germany', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands',
  'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden'];
// Tariff schedule spelling -> Natural Earth spelling.
const ALIAS = { 'Türkiye': 'Turkey', 'the Bahamas': 'Bahamas', Bahamas: 'Bahamas', 'Dominican Republic': 'Dominican Rep.', 'the Philippines': 'Philippines', 'the United Arab Emirates': 'United Arab Emirates', 'the United Kingdom': 'United Kingdom' };

// Main trade lanes into US gateways: [label, from lon/lat, to lon/lat, mode].
const LANES = [
  ['Mexico to Laredo', [-100.3, 25.7], [-99.5, 27.6], 'truck'],
  ['Mexico to El Paso', [-106.4, 31.7], [-106.4, 31.8], 'truck'],
  ['Ontario to Detroit', [-79.4, 43.7], [-83.05, 42.3], 'truck'],
  ['Quebec to Champlain', [-73.6, 45.5], [-73.45, 45.0], 'truck'],
  ['Shanghai to Los Angeles', [121.5, 31.2], [-118.27, 33.74], 'ocean'],
  ['Shenzhen to Long Beach', [114.1, 22.5], [-118.2, 33.75], 'ocean'],
  ['Busan to Seattle', [129.0, 35.1], [-122.35, 47.6], 'ocean'],
  ['Ho Chi Minh City to Los Angeles', [106.7, 10.8], [-118.27, 33.74], 'ocean'],
  ['Singapore to Savannah', [103.8, 1.26], [-81.1, 32.1], 'ocean'],
  ['Rotterdam to New York', [4.1, 51.95], [-74.1, 40.67], 'ocean'],
  ['Hamburg to Charleston', [9.97, 53.54], [-79.93, 32.78], 'ocean'],
  ['Nhava Sheva to Newark', [72.95, 18.95], [-74.15, 40.69], 'ocean'],
  ['Santos to Houston', [-46.3, -23.96], [-95.27, 29.73], 'ocean'],
];

const STYLES = {
  satellite: { label: 'Satellite', make: async () => (ION.length > 10
    ? Cesium.IonImageryProvider.fromAssetId(2)
    : Cesium.ArcGisMapServerImageryProvider.fromUrl('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer')) },
  // CARTO now watermarks keyless browser tiles ("API key required"); Esri's gray canvas needs no key.
  dark: { label: 'Dark', make: async () => new Cesium.UrlTemplateImageryProvider({ url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', credit: 'Esri, HERE, Garmin, OpenStreetMap contributors', maximumLevel: 16 }) },
  light: { label: 'Light', make: async () => new Cesium.UrlTemplateImageryProvider({ url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', credit: 'Esri, HERE, Garmin, OpenStreetMap contributors', maximumLevel: 16 }) },
};

const dutyColor = (pct) => {
  if (pct == null) return null;
  if (pct >= 30) return '#dc2626';
  if (pct >= 12.5) return '#f97316';
  if (pct >= 10) return '#facc15';
  return '#22c55e';
};
const waitColor = (p) => {
  const d = p.standard?.delay;
  if (p.status === 'Closed' || d == null) return '#64748b';
  return d <= 15 ? '#22c55e' : d <= 45 ? '#facc15' : '#ef4444';
};

function Toggle({ on, onChange, children, swatch }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer', padding: '3px 0' }}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      {swatch && <span style={{ width: 10, height: 10, borderRadius: 2, background: swatch }} />}
      {children}
    </label>
  );
}

const glass = { background: 'rgba(13,17,23,0.86)', border: `1px solid ${colors.borderMuted}`, borderRadius: 8, backdropFilter: 'blur(6px)', color: colors.textPrimary };

export default function TradeGlobe({ onOpen, focus }) {
  const box = useRef(null);
  const viewer = useRef(null);
  const sources = useRef({});
  const [style, setStyle] = useState('satellite');
  const [show, setShow] = useState({ duties: true, crossings: true, ports: false, lanes: true, hub_port: true, hub_rail: true, hub_air: false, hub_roro: false, hub_parking: false });
  const [hubs, setHubs] = useState(null);
  const [data, setData] = useState({ layers: null, border: null, actions: null });
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    tariffLayers().then((layers) => setData((d) => ({ ...d, layers }))).catch((e) => setError(e.message));
    borderWaits().then((border) => setData((d) => ({ ...d, border }))).catch(() => {});
    tariffActions({ days: 30 }).then((actions) => setData((d) => ({ ...d, actions }))).catch(() => {});
  }, []);

  // Country name (Natural Earth) -> duty layer.
  const dutyByName = useMemo(() => {
    const m = new Map();
    for (const c of data.layers?.countries || []) {
      if (c.country === 'European Union') EU.forEach((n) => m.set(n, c));
      else m.set(ALIAS[c.country] || c.country, c);
    }
    return m;
  }, [data.layers]);

  // Viewer, once.
  useEffect(() => {
    if (!box.current) return undefined;
    Cesium.Ion.defaultAccessToken = ION;
    const v = new Cesium.Viewer(box.current, {
      baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
      navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false,
      infoBox: false, selectionIndicator: false, requestRenderMode: true, maximumRenderTimeChange: Infinity,
    });
    v.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0a0d14');
    v.scene.skyAtmosphere.show = true;
    v.scene.globe.showGroundAtmosphere = true;
    v.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(-98, 28, 16_500_000) });
    v.screenSpaceEventHandler.setInputAction((click) => {
      const hit = v.scene.pick(click.position);
      const e = hit?.id;
      setPicked(e?.properties ? e.properties.getValue(Cesium.JulianDate.now()) : null);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    for (const k of ['duties', 'lanes', 'ports', 'crossings', ...Object.keys(HUB_TYPES).map((t) => `hub_${t}`)]) {
      sources.current[k] = new Cesium.CustomDataSource(k);
      v.dataSources.add(sources.current[k]);
    }
    viewer.current = v;
    return () => { v.destroy(); viewer.current = null; };
  }, []);

  // Map style.
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    let cancelled = false;
    STYLES[style].make().then((p) => {
      if (cancelled || v.isDestroyed()) return;
      v.imageryLayers.removeAll();
      v.imageryLayers.addImageryProvider(p);
      v.scene.requestRender();
    }).catch(() => setError('Map tiles unavailable for this style.'));
    return () => { cancelled = true; };
  }, [style]);

  // Country duty shading.
  useEffect(() => {
    const src = sources.current.duties;
    if (!src || !data.layers) return;
    src.entities.removeAll();
    const fc = feature(countriesTopo, countriesTopo.objects.countries);
    for (const f of fc.features) {
      const name = f.properties.name;
      const layer = dutyByName.get(name);
      const pct = layer ? layer.percent + (layer.extra?.percent || 0) : null;
      const col = name === 'United States of America' ? '#3b82f6' : dutyColor(pct);
      if (!col) continue;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
      for (const poly of polys) {
        const ring = poly[0].flat();
        if (ring.length < 6) continue;
        src.entities.add({
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(ring),
            material: Cesium.Color.fromCssColorString(col).withAlpha(0.38),
            outline: false,
            arcType: Cesium.ArcType.RHUMB,
          },
          properties: name === 'United States of America'
            ? { kind: 'us', title: 'United States', body: 'Destination market. Duties are set by the US tariff schedule.' }
            : { kind: 'country', title: name, layer, pct },
        });
      }
    }
    viewer.current?.scene.requestRender();
  }, [data.layers, dutyByName]);

  // Crossings, ports, lanes.
  useEffect(() => {
    const src = sources.current.crossings;
    if (!src || !data.border) return;
    src.entities.removeAll();
    for (const p of data.border.ports || []) {
      if (p.lat == null) continue;
      src.entities.add({
        position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat),
        point: { pixelSize: 9, color: Cesium.Color.fromCssColorString(waitColor(p)), outlineColor: Cesium.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        properties: { kind: 'crossing', title: `${p.port}${p.crossing ? `, ${p.crossing}` : ''}`, port: p },
      });
    }
    viewer.current?.scene.requestRender();
  }, [data.border]);

  useEffect(() => {
    const ports = sources.current.ports;
    const lanes = sources.current.lanes;
    if (!ports || !lanes) return;
    ports.entities.removeAll();
    for (const p of majorSeaports().slice(0, 60)) {
      ports.entities.add({
        position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat),
        point: { pixelSize: 5, color: Cesium.Color.fromCssColorString('#38bdf8'), disableDepthTestDistance: Number.POSITIVE_INFINITY },
        properties: { kind: 'port', title: `Port of ${p.name}`, body: 'One of the world\'s busiest container ports.' },
      });
    }
    lanes.entities.removeAll();
    for (const [label, from, to, mode] of LANES) {
      lanes.entities.add({
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArray([...from, ...to]),
          width: mode === 'truck' ? 4 : 2.5,
          arcType: Cesium.ArcType.GEODESIC,
          granularity: Cesium.Math.RADIANS_PER_DEGREE,
          material: Cesium.Color.fromCssColorString(mode === 'truck' ? '#facc15' : '#a78bfa').withAlpha(0.85),
        },
        properties: { kind: 'lane', title: label, body: mode === 'truck' ? 'Cross-border truck lane.' : 'Ocean lane into a US gateway port.' },
      });
    }
    viewer.current?.scene.requestRender();
  }, []);

  // US freight hubs (BTS NTAD).
  useEffect(() => { freightLocations().then(setHubs).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!hubs || !viewer.current) return;
    for (const t of Object.keys(HUB_TYPES)) sources.current[`hub_${t}`]?.entities.removeAll();
    for (const l of hubs.locations) {
      const src = sources.current[`hub_${l.type}`];
      if (!src) continue;
      src.entities.add({
        id: l.id,
        position: Cesium.Cartesian3.fromDegrees(l.lon, l.lat),
        point: { pixelSize: l.type === 'parking' ? 4 : l.type === 'port' ? 8 : 6, color: Cesium.Color.fromCssColorString(HUB_TYPES[l.type].color), outlineColor: Cesium.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          scaleByDistance: new Cesium.NearFarScalar(2e5, 1.6, 1.5e7, 0.8) },
        properties: { kind: 'hub', title: l.name, hub: l },
      });
    }
    viewer.current.scene.requestRender();
  }, [hubs]);

  // Fly to a location chosen elsewhere (Freight hubs tab).
  useEffect(() => {
    if (!focus || !viewer.current) return;
    setShow((s) => ({ ...s, [`hub_${focus.type}`]: true }));
    viewer.current.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(focus.lon, focus.lat, 90_000), duration: 1.8 });
    setPicked({ kind: 'hub', title: focus.name, hub: focus });
  }, [focus]);

  // Layer visibility.
  useEffect(() => {
    for (const [k, on] of Object.entries(show)) if (sources.current[k]) sources.current[k].show = on;
    viewer.current?.scene.requestRender();
  }, [show]);

  const fly = (lon, lat, h) => viewer.current?.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, h), duration: 1.6 });
  const ports = data.border?.ports || [];
  const slowest = [...ports].filter((p) => p.standard?.delay != null).sort((a, b) => b.standard.delay - a.standard.delay).slice(0, 3);
  const recent = (data.actions?.actions || []).slice(0, 3);

  return (
    <div style={{ position: 'relative', height: '100%', minHeight: 520, background: '#05070b' }}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />

      <div style={{ ...glass, position: 'absolute', top: 14, left: 14, padding: 14, width: 290, maxWidth: 'calc(100% - 28px)' }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 2 }}>US tariff picture</div>
        <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 10, lineHeight: 1.45 }}>
          Duties by country of origin, live truck waits at the borders, and the lanes freight takes into the US.
        </div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          {Object.entries(STYLES).map(([k, s]) => (
            <button key={k} type="button" onClick={() => setStyle(k)}
              style={{ flex: 1, fontSize: 12, padding: '5px 0', borderRadius: 5, cursor: 'pointer', border: `1px solid ${style === k ? colors.accent : colors.borderMuted}`, background: style === k ? 'rgba(59,130,246,0.18)' : 'transparent', color: colors.textPrimary }}>
              {s.label}
            </button>
          ))}
        </div>
        <Toggle on={show.duties} onChange={(on) => setShow((s) => ({ ...s, duties: on }))}>Country duties</Toggle>
        {show.duties && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11, color: colors.textSecondary, margin: '2px 0 4px 24px' }}>
            {[['#22c55e', 'under 10%'], ['#facc15', '10%'], ['#f97316', '12.5%'], ['#dc2626', '30% or more']].map(([c, t]) => (
              <span key={t} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, background: c, borderRadius: 2 }} />{t}</span>
            ))}
          </div>
        )}
        <Toggle on={show.crossings} onChange={(on) => setShow((s) => ({ ...s, crossings: on }))} swatch="#22c55e">Border crossings (live waits)</Toggle>
        <Toggle on={show.lanes} onChange={(on) => setShow((s) => ({ ...s, lanes: on }))} swatch="#a78bfa">Trade lanes</Toggle>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: colors.textMuted, margin: '8px 0 2px' }}>US FREIGHT HUBS</div>
        {Object.entries(HUB_TYPES).map(([t, h]) => (
          <Toggle key={t} on={show[`hub_${t}`]} onChange={(on) => setShow((s) => ({ ...s, [`hub_${t}`]: on }))} swatch={h.color}>
            {h.label}{hubs?.counts?.[t] ? <span style={{ color: colors.textMuted }}> ({hubs.counts[t].toLocaleString()})</span> : null}
          </Toggle>
        ))}
        <Toggle on={show.ports} onChange={(on) => setShow((s) => ({ ...s, ports: on }))} swatch="#64748b">World container ports</Toggle>
        <button type="button" style={{ ...chip, marginTop: 6 }} onClick={() => onOpen('hubs')}>Search all freight hubs</button>
        <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
          <button type="button" style={chip} onClick={() => fly(-98, 28, 16_500_000)}>World</button>
          <button type="button" style={chip} onClick={() => fly(-103, 30.5, 2_600_000)}>US-Mexico</button>
          <button type="button" style={chip} onClick={() => fly(-84, 44, 2_600_000)}>US-Canada</button>
          <button type="button" style={chip} onClick={() => fly(125, 25, 9_000_000)}>Asia</button>
        </div>
        {error && <div style={{ fontSize: 11, color: '#f87171', marginTop: 8 }}>{error}</div>}
      </div>

      <div style={{ ...glass, position: 'absolute', top: 14, right: 14, padding: 14, width: 300, maxWidth: 'calc(100% - 28px)', maxHeight: 'calc(100% - 28px)', overflow: 'auto' }}>
        {picked ? <Picked p={picked} onOpen={onOpen} onClose={() => setPicked(null)} /> : (
          <>
            <div style={{ fontSize: 11, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Slowest truck crossings now</div>
            {slowest.length ? slowest.map((p) => (
              <button key={`${p.port}${p.crossing}`} type="button" onClick={() => fly(p.lon, p.lat, 120_000)} style={rowBtn}>
                <span>{p.port}{p.crossing ? `, ${p.crossing}` : ''}</span><Badge tone={p.standard.delay > 45 ? 'bad' : 'warn'}>{p.standard.delay} min</Badge>
              </button>
            )) : <div style={{ fontSize: 12, color: colors.textSecondary }}>Loading CBP wait times…</div>}
            <div style={{ fontSize: 11, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, margin: '12px 0 6px' }}>Latest tariff actions</div>
            {recent.map((a) => (
              <a key={a.id || a.url} href={a.url} target="_blank" rel="noreferrer" style={{ display: 'block', fontSize: 12, color: colors.textPrimary, textDecoration: 'none', padding: '6px 0', borderBottom: `1px solid ${colors.borderMuted}`, lineHeight: 1.4 }}>
                <span style={{ color: colors.textSecondary }}>{a.published} </span>{a.title}
              </a>
            ))}
            <button type="button" onClick={() => onOpen('alerts')} style={{ ...chip, marginTop: 10 }}>All tariff alerts</button>
            <div style={{ fontSize: 11, color: colors.textSecondary, marginTop: 10 }}>Click a country, crossing or lane for details.</div>
          </>
        )}
      </div>
    </div>
  );
}

const chip = { fontSize: 12, padding: '4px 10px', borderRadius: 999, border: `1px solid ${colors.borderMuted}`, background: 'transparent', color: colors.textPrimary, cursor: 'pointer' };
const rowBtn = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, width: '100%', fontSize: 12, padding: '6px 0', background: 'transparent', border: 0, borderBottom: `1px solid ${colors.borderMuted}`, color: colors.textPrimary, cursor: 'pointer', textAlign: 'left' };

function Picked({ p, onOpen, onClose }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{p.title}</div>
        <button type="button" onClick={onClose} style={{ ...chip, padding: '0 8px' }}>Close</button>
      </div>
      {p.kind === 'country' && (
        <div style={{ fontSize: 12, lineHeight: 1.5, marginTop: 6 }}>
          {p.layer ? (
            <>
              <div>Country duty: <b>{p.layer.kind === 'cap' ? `tops up to ${p.layer.percent}%` : `+${p.layer.percent}%`}</b>{p.layer.extra ? <> plus <b>{p.layer.extra.percent}%</b></> : null} <span style={{ fontFamily: fonts.mono, color: colors.textSecondary }}>{p.layer.heading}</span></div>
              {p.layer.note && <div style={{ color: colors.textSecondary }}>{p.layer.note}</div>}
              {p.layer.extra?.note && <div style={{ color: colors.textSecondary }}>{p.layer.extra.note}</div>}
              <div style={{ color: colors.textSecondary, marginTop: 4 }}>Goods under a Section 232 program pay that instead.</div>
            </>
          ) : <div style={{ color: colors.textSecondary }}>No country-of-origin duty listed. The base duty and any Section 232 duty still apply.</div>}
          <button type="button" onClick={() => onOpen('cost')} style={{ ...chip, marginTop: 10 }}>Price a load in the calculator</button>
        </div>
      )}
      {p.kind === 'crossing' && (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6 }}>
          <div>Standard truck lanes: <b>{p.port.standard?.delay ?? 'n/a'} min</b> ({p.port.standard?.open ?? '?'} open)</div>
          <div>FAST lanes: <b>{p.port.fast?.delay ?? 'n/a'} min</b></div>
          <div style={{ color: colors.textSecondary }}>{p.port.border} border · {p.port.status} · CBP, updated {p.port.standard?.updated || 'recently'}</div>
          <button type="button" onClick={() => onOpen('lanes')} style={{ ...chip, marginTop: 10 }}>All border lanes</button>
        </div>
      )}
      {p.kind === 'hub' && <HubDetail hub={p.hub} />}
      {['port', 'lane', 'us'].includes(p.kind) && <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 6 }}>{p.body}</div>}
    </div>
  );
}

function HubDetail({ hub }) {
  const t = HUB_TYPES[hub.type];
  return (
    <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6 }}>
      <div><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: t?.color, marginRight: 6 }} />{t?.one}{hub.city || hub.state ? ` · ${[hub.city, hub.state].filter(Boolean).join(', ')}` : ''}</div>
      {Object.entries(hub.props || {}).map(([k, v]) => <div key={k}><span style={{ color: colors.textSecondary }}>{k}:</span> {String(v)}</div>)}
      <div style={{ color: colors.textMuted, marginTop: 6 }}>{hub.lat.toFixed(4)}, {hub.lon.toFixed(4)} · Source: BTS National Transportation Atlas Database</div>
      <a href={`https://www.google.com/maps/search/?api=1&query=${hub.lat},${hub.lon}`} target="_blank" rel="noreferrer" style={{ ...chip, display: 'inline-block', marginTop: 8, textDecoration: 'none' }}>Open in Google Maps</a>
    </div>
  );
}
