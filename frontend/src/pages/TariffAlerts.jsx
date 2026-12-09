/**
 * Tariff change alerts: new and upcoming tariff actions from the Federal Register
 * (USTR, CBP, Commerce, ITC, White House), filterable by product, country and date.
 */
import React, { useEffect, useState } from 'react';
import { colors } from '../theme.js';
import { tariffActions, loadWatchlist, toggleWatch } from '../tariffs/api.js';
import { page, card, label, input, button, Header, Badge, Notice, Source, Spinner } from '../tariffs/ui.jsx';

const COUNTRIES = ['Any country', 'Mexico', 'Canada', 'China', 'Vietnam', 'India', 'European Union', 'Japan', 'South Korea', 'Brazil'];
const TOPICS = ['steel', 'aluminum', 'copper', 'lumber', 'trucks', 'auto parts', 'semiconductors', 'USMCA', 'Section 301', 'Section 232', 'antidumping'];

const typeName = { Rule: 'Rule', 'Proposed Rule': 'Proposed rule', Notice: 'Notice', 'Presidential Document': 'Presidential action' };

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(`${dateStr}T12:00:00`);
  return Math.round((d - new Date()) / 86400000);
}

function Action({ a }) {
  const until = daysUntil(a.effective);
  return (
    <div style={{ ...card, padding: 14 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6, alignItems: 'center' }}>
        {a.upcoming && <Badge tone="warn" title="On public inspection, publishes in the Federal Register shortly">Publishes {a.published}</Badge>}
        {!a.upcoming && <Badge>{a.published}</Badge>}
        <Badge tone={a.type === 'Presidential Document' ? 'bad' : 'info'}>{typeName[a.type] || a.type}</Badge>
        {until != null && until >= 0 && <Badge tone="bad">Takes effect {until === 0 ? 'today' : `in ${until} day${until === 1 ? '' : 's'}`} ({a.effective})</Badge>}
        {until != null && until < 0 && <Badge tone="neutral">Effective {a.effective}</Badge>}
      </div>
      <a href={a.url} target="_blank" rel="noreferrer" style={{ color: colors.textPrimary, fontWeight: 600, fontSize: 14, textDecoration: 'none', lineHeight: 1.4 }}>{a.title}</a>
      {a.abstract && <p style={{ margin: '6px 0 0', fontSize: 12, color: colors.textSecondary, lineHeight: 1.5 }}>{a.abstract.length > 420 ? `${a.abstract.slice(0, 420)}…` : a.abstract}</p>}
      <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 6 }}>{a.agencies.join(', ')}</div>
    </div>
  );
}

export default function TariffAlerts() {
  const [keyword, setKeyword] = useState('');
  const [country, setCountry] = useState('Any country');
  const [days, setDays] = useState(90);
  const [kind, setKind] = useState('tariffs');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [watch, setWatch] = useState(loadWatchlist());

  useEffect(() => {
    const on = () => setWatch(loadWatchlist());
    window.addEventListener('vectoratlas-watchlist', on);
    return () => window.removeEventListener('vectoratlas-watchlist', on);
  }, []);

  async function run(k = keyword, c = country, d = days, t = kind) {
    const q = [k.trim(), c === 'Any country' ? '' : c].filter(Boolean).join(' ');
    setLoading(true); setError('');
    try { setData(await tariffActions({ q, days: d, kind: t })); }
    catch (e) { setError(e.message); setData(null); }
    finally { setLoading(false); }
  }

  useEffect(() => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiveSoon = (data?.actions || []).filter((a) => { const u = daysUntil(a.effective); return u != null && u >= 0; });
  const rest = (data?.actions || []).filter((a) => !effectiveSoon.includes(a));
  const kw = keyword.trim();

  return (
    <div style={page}>
      <Header title="Tariff change alerts">
        New and upcoming tariff actions from the Federal Register: proclamations, executive orders, USTR and Commerce
        notices, CBP rules and antidumping cases. Documents on public inspection appear before they are published.
      </Header>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['tariffs', 'Tariff actions'], ['remedies', 'Antidumping and countervailing'], ['all', 'Everything']].map(([v, t]) => (
          <button key={v} type="button" onClick={() => { setKind(v); run(keyword, country, days, v); }} style={button(kind === v)}>{t}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); run(); }} style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 2fr) minmax(150px, 1fr) minmax(120px, 1fr) auto', gap: 8, alignItems: 'end', maxWidth: 900, marginBottom: 10 }}>
        <label><span style={label}>Product or keyword</span><input style={input} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="e.g. steel, 8708, trucks" /></label>
        <label><span style={label}>Country</span>
          <select style={input} value={country} onChange={(e) => { setCountry(e.target.value); run(keyword, e.target.value, days); }}>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label><span style={label}>Published in the last</span>
          <select style={input} value={days} onChange={(e) => { setDays(Number(e.target.value)); run(keyword, country, Number(e.target.value)); }}>
            {[30, 90, 180, 365].map((d) => <option key={d} value={d}>{d} days</option>)}
          </select>
        </label>
        <button type="submit" style={button(true)}>Search</button>
      </form>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        {TOPICS.map((t) => (
          <button key={t} type="button" onClick={() => { setKeyword(t); run(t); }} style={{ ...button(false), minHeight: 30, padding: '4px 10px', fontWeight: 500, fontSize: 12 }}>{t}</button>
        ))}
        {watch.keywords.map((t) => (
          <button key={`w-${t}`} type="button" onClick={() => { setKeyword(t); run(t); }} style={{ ...button(false), minHeight: 30, padding: '4px 10px', fontSize: 12, color: colors.primaryHover }}>★ {t}</button>
        ))}
        {kw && (
          <button type="button" onClick={() => toggleWatch('keywords', kw)} style={{ ...button(false), minHeight: 30, padding: '4px 10px', fontSize: 12 }}>
            {watch.keywords.includes(kw) ? `Stop watching "${kw}"` : `Watch "${kw}"`}
          </button>
        )}
      </div>

      {loading && <Spinner text="Checking the Federal Register" />}
      {error && <Notice tone="bad">{error}</Notice>}

      {data && !loading && (
        <div style={{ display: 'grid', gap: 18, maxWidth: 980 }}>
          {data.upcoming.length > 0 && (
            <section>
              <h2 style={{ fontSize: 14, margin: '0 0 8px', color: colors.warn }}>Publishing soon ({data.upcoming.length})</h2>
              <div style={{ display: 'grid', gap: 8 }}>{data.upcoming.map((a) => <Action key={`u-${a.id}`} a={a} />)}</div>
            </section>
          )}
          {effectiveSoon.length > 0 && (
            <section>
              <h2 style={{ fontSize: 14, margin: '0 0 8px', color: colors.fail }}>Taking effect soon ({effectiveSoon.length})</h2>
              <div style={{ display: 'grid', gap: 8 }}>{effectiveSoon.map((a) => <Action key={a.id} a={a} />)}</div>
            </section>
          )}
          <section>
            <h2 style={{ fontSize: 14, margin: '0 0 8px', color: colors.textSecondary }}>
              Published in the last {data.days} days ({rest.length}, newest first)
            </h2>
            {rest.length === 0 ? <Notice tone="info">Nothing matched. Try a broader keyword or a longer period.</Notice>
              : <div style={{ display: 'grid', gap: 8 }}>{rest.map((a) => <Action key={a.id} a={a} />)}</div>}
          </section>
        </div>
      )}
      <Source>{data?.source || 'Federal Register (federalregister.gov)'}</Source>
    </div>
  );
}
