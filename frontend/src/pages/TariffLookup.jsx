/**
 * Tariff lookup: search the official HTS by code or product words and see the base
 * duty, the USMCA rate, and the Chapter 99 add-on duties (Section 232, 301 and similar).
 */
import React, { useEffect, useState } from 'react';
import { colors, fonts } from '../theme.js';
import { searchHts, loadWatchlist, toggleWatch, syncWatchlist } from '../tariffs/api.js';
import EmailAlertsPanel from '../components/EmailAlertsPanel.jsx';
import SignInPanel from '../components/SignInPanel.jsx';
import { page, card, input, button, Header, Badge, Notice, Source, Spinner } from '../tariffs/ui.jsx';

const EXAMPLES = ['7318.15', 'steel bolts', 'aluminum sheet', 'truck tires', 'lithium batteries', '8708.99'];

function AddOn({ code, info }) {
  if (!info) return <Badge tone="neutral" title="Chapter 99 provision">{code}</Badge>;
  const pct = info.percent != null ? `+${info.percent}%` : info.rate || 'see note';
  return (
    <span title={info.description} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <Badge tone="bad">{pct}</Badge>
      <span style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textSecondary }}>{code}</span>
    </span>
  );
}

export default function TariffLookup({ onCost, initialQuery = '' }) {
  const [q, setQ] = useState(initialQuery);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [watch, setWatch] = useState(loadWatchlist());
  const [watchError, setWatchError] = useState('');
  const [needSignIn, setNeedSignIn] = useState(false);
  const onWatchErr = (e) => { if (e.signin) { setNeedSignIn(true); setWatchError(''); } else setWatchError(e.message); };

  useEffect(() => {
    const on = () => setWatch(loadWatchlist());
    window.addEventListener('vectoratlas-watchlist', on);
    syncWatchlist().then(() => setNeedSignIn(false)).catch((e) => { if (!e.signin) setWatchError(e.message); });
    return () => window.removeEventListener('vectoratlas-watchlist', on);
  }, []);

  async function run(term = q) {
    const t = term.trim();
    if (t.length < 2) return;
    setQ(t); setLoading(true); setError('');
    try { setData(await searchHts(t)); }
    catch (e) { setError(e.message); setData(null); }
    finally { setLoading(false); }
  }

  useEffect(() => { if (initialQuery) run(initialQuery); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = data?.results || [];
  return (
    <div style={page}>
      <Header title="Tariff lookup">
        Search the official US Harmonized Tariff Schedule by HTS code or product. See the base duty, the USMCA rate
        for Mexico and Canada, and the extra Section 232, 301 and other Chapter 99 duties the schedule links to each line.
      </Header>

      <form onSubmit={(e) => { e.preventDefault(); run(); }} style={{ display: 'flex', gap: 8, maxWidth: 720, marginBottom: 10 }}>
        <input
          style={input} value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="HTS code (e.g. 7318.15) or product (e.g. steel bolts)" aria-label="HTS code or product"
        />
        <button type="submit" style={button(true)}>Search</button>
      </form>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {EXAMPLES.map((x) => (
          <button key={x} type="button" onClick={() => run(x)} style={{ ...button(false), minHeight: 30, padding: '4px 10px', fontWeight: 500, fontSize: 12 }}>{x}</button>
        ))}
        {watch.codes.length > 0 && <span style={{ fontSize: 12, color: colors.textMuted, alignSelf: 'center', marginLeft: 8 }}>Watching:</span>}
        {watch.codes.map((c) => (
          <button key={c} type="button" onClick={() => run(c)} style={{ ...button(false), minHeight: 30, padding: '4px 10px', fontSize: 12, fontFamily: fonts.mono, color: colors.primaryHover }}>{c}</button>
        ))}
      </div>

      {watchError && <div style={{ marginBottom: 12, maxWidth: 900 }}><Notice tone="bad">{watchError}</Notice></div>}
      {needSignIn ? <SignInPanel onDone={() => setNeedSignIn(false)} /> : <EmailAlertsPanel watch={watch} />}
      {loading && <Spinner text="Searching the tariff schedule" />}
      {error && <Notice tone="bad">{error}</Notice>}
      {data && !loading && rows.length === 0 && <Notice tone="info">No tariff lines matched "{data.query}". Try fewer words or a shorter code.</Notice>}

      {rows.length > 0 && !loading && (
        <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 820 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: colors.textSecondary, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                {['HTS code', 'Description', 'General duty', 'USMCA', 'Add-on duties', ''].map((h) => (
                  <th key={h} style={{ padding: '10px 12px', borderBottom: `1px solid ${colors.border}` }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const heading = !r.general && !r.hts.match(/\.\d\d\.\d\d$/);
                const watched = watch.codes.includes(r.hts);
                return (
                  <tr key={`${r.hts}-${i}`} style={{ borderBottom: `1px solid ${colors.borderMuted}`, verticalAlign: 'top' }}>
                    <td style={{ padding: '10px 12px', fontFamily: fonts.mono, whiteSpace: 'nowrap', color: r.general ? colors.textPrimary : colors.textSecondary }}>{r.hts || ''}</td>
                    <td style={{ padding: '10px 12px', paddingLeft: 12 + Math.min(r.indent, 4) * 14, color: heading ? colors.textSecondary : colors.textPrimary }}>
                      {r.description}
                      {r.units?.length > 0 && r.general && <span style={{ color: colors.textMuted, fontSize: 11 }}> ({r.units.join(', ')})</span>}
                    </td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {r.general}
                      {r.rateFrom && <div style={{ fontSize: 10, fontWeight: 400, color: colors.textMuted }}>rate set at {r.rateFrom}</div>}
                    </td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{r.usmca ? <Badge tone="good">{r.usmca}</Badge> : ''}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {r.addOnRefs.map((c) => <AddOn key={c} code={c} info={data.addOns[c]} />)}
                      </div>
                    </td>
                    <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', textAlign: 'right' }}>
                      {r.general && r.hts && (
                        <>
                          <button type="button" onClick={() => toggleWatch('codes', r.hts).then(() => setWatchError('')).catch(onWatchErr)} style={{ ...button(false), minHeight: 30, padding: '4px 10px', fontSize: 12, marginRight: 6 }}>
                            {watched ? 'Watching' : 'Watch'}
                          </button>
                          <button type="button" onClick={() => onCost?.(r.hts)} style={{ ...button(true), minHeight: 30, padding: '4px 10px', fontSize: 12 }}>Landed cost</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ marginTop: 16, maxWidth: 820 }}>
        <Notice>
          Rates come straight from the official schedule. Add-on duties show only where the schedule links them to the line.
          Section 232 duties on steel, aluminum, copper, autos and parts apply by product list, and country-wide tariffs
          (for example IEEPA duties) apply by origin, so check those too. Confirm the classification and the final rate with
          your customs broker before quoting.
        </Notice>
      </div>
      <Source>{data?.source || 'USITC Harmonized Tariff Schedule (hts.usitc.gov)'}</Source>
    </div>
  );
}
