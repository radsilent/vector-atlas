/**
 * Landed cost for one load: goods value + freight + duties + add-on tariffs + customs fees.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { colors, fonts } from '../theme.js';
import { searchHts, rateLineFor, money, tariffLayers } from '../tariffs/api.js';
import { landedCost, parseRate, FEES, countryDutyPercent } from '../tariffs/calc.js';
import TariffLayersTable from '../components/TariffLayersTable.jsx';
import { page, card, label, input, button, Header, Badge, Notice, Source, Spinner } from '../tariffs/ui.jsx';

const TOP_ORIGINS = ['Mexico', 'Canada', 'China', 'Vietnam', 'India', 'Japan', 'South Korea', 'Taiwan', 'European Union'];
const NO_LAYER = 'Other (no country duty)';
const MODES = [
  ['truck', 'Truck (land border)'],
  ['rail', 'Rail (land border)'],
  ['ocean', 'Ocean'],
  ['air', 'Air'],
];

function Field({ name, children }) {
  return <label style={{ display: 'block' }}><span style={label}>{name}</span>{children}</label>;
}

function Row({ name, value, strong, muted }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: `1px solid ${colors.borderMuted}`, fontWeight: strong ? 700 : 400, color: muted ? colors.textMuted : colors.textPrimary, fontSize: strong ? 15 : 13 }}>
      <span>{name}</span><span style={{ fontFamily: fonts.mono }}>{value}</span>
    </div>
  );
}

export default function LandedCost({ initialCode = '' }) {
  const [code, setCode] = useState(initialCode);
  const [line, setLine] = useState(null);
  const [addOnInfo, setAddOnInfo] = useState({});
  const [checked, setChecked] = useState({});
  const [lookup, setLookup] = useState({ loading: false, error: '' });
  const [f, setF] = useState({
    origin: 'Mexico', mode: 'truck', value: '', usmca: false, extraPercent: '', program: '',
    freightToBorder: '', freightAfterBorder: '', insurance: '', brokerFee: '', quantity: '',
  });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function findCode(c = code) {
    const t = c.trim();
    if (!t) return;
    setLookup({ loading: true, error: '' });
    try {
      const data = await searchHts(t);
      const hit = rateLineFor(t, data.results);
      if (!hit) throw new Error(`No tariff line with a duty rate matches ${t}. Use the full 8 or 10 digit code.`);
      // Add-on references can sit on the rate line or on its more detailed lines.
      const prefix = hit.hts.replace(/[^0-9]/g, '');
      const refs = [...new Set(data.results.filter((r) => r.hts.replace(/[^0-9]/g, '').startsWith(prefix)).flatMap((r) => r.addOnRefs))];
      setLine({ ...hit, refs });
      setAddOnInfo(data.addOns);
      setLookup({ loading: false, error: '' });
    } catch (e) {
      setLine(null);
      setLookup({ loading: false, error: e.message });
    }
  }

  useEffect(() => { if (initialCode) findCode(initialCode); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [layers, setLayers] = useState({ countries: [], programs: [], rules: [], error: '' });
  useEffect(() => {
    tariffLayers().then((d) => setLayers({ ...d, error: '' })).catch((e) => setLayers((s) => ({ ...s, error: e.message })));
  }, []);
  const origins = useMemo(() => {
    const names = layers.countries.map((c) => c.country);
    const top = TOP_ORIGINS.filter((o) => names.includes(o) || !names.length);
    return [...top, ...names.filter((n) => !top.includes(n)), NO_LAYER];
  }, [layers.countries]);
  const countryLayer = layers.countries.find((c) => c.country === f.origin) || null;
  const program = layers.programs.find((p) => p.heading === f.program) || null;

  // Tick the add-ons whose text names the origin country; the user can change them.
  useEffect(() => {
    if (!line) return;
    const next = {};
    for (const r of line.refs) {
      const d = addOnInfo[r]?.description || '';
      next[r] = new RegExp(`product of ${f.origin}`, 'i').test(d) || (f.origin === 'China' && /china/i.test(d));
    }
    setChecked(next);
  }, [line, addOnInfo, f.origin]);

  const usmcaPossible = line?.usmca != null && (f.origin === 'Mexico' || f.origin === 'Canada');
  const base = line ? parseRate(line.general) : { percent: null, hasSpecific: false };
  const usmcaRate = line?.usmca ? parseRate(line.usmca).percent : null;

  const effectiveBase = f.usmca && usmcaPossible ? (usmcaRate ?? 0) : base.percent ?? 0;
  const countryPct = countryDutyPercent(countryLayer, { basePercent: effectiveBase, section232: Boolean(program), usmca: Boolean(f.usmca && usmcaPossible) });

  const result = useMemo(() => landedCost({
    value: f.value,
    baseRatePercent: f.usmca && usmcaPossible ? (usmcaRate ?? 0) : base.percent ?? 0,
    usmca: Boolean(f.usmca && usmcaPossible),
    addOnPercents: line ? line.refs.filter((r) => checked[r]).map((r) => addOnInfo[r]?.percent ?? 0) : [],
    extraPercent: f.extraPercent,
    section232Percent: program?.percent ?? 0,
    countryPercent: countryPct,
    mode: f.mode,
    freightToBorder: f.freightToBorder,
    freightAfterBorder: f.freightAfterBorder,
    insurance: f.insurance,
    brokerFee: f.brokerFee,
    quantity: f.quantity,
  }), [f, line, checked, addOnInfo, base.percent, usmcaRate, usmcaPossible, program, countryPct]);

  const summary = line ? [
    `Landed cost estimate, HTS ${line.hts}, origin ${f.origin}, ${MODES.find((m) => m[0] === f.mode)[1]}`,
    `Goods value ${money(Number(f.value) || 0)}`,
    `Duty ${money(result.duty)}; Section 232 ${money(result.section232)}${program ? ` (${program.heading} +${program.percent}%)` : ''}; country duty ${money(result.countryDuty)} (${countryPct}%); linked add-ons ${money(result.addOns)} (${result.addOnPercent}%); MPF ${money(result.mpf)}; HMF ${money(result.hmf)}`,
    `Freight ${money(result.freight)}; insurance and broker ${money(result.other)}`,
    `Total landed cost ${money(result.total)}${result.perUnit != null ? `; per unit ${money(result.perUnit)}` : ''}`,
  ].join('\n') : '';

  return (
    <div style={page}>
      <Header title="Landed cost calculator">
        Price a load before you quote it: goods value plus freight, the duty for the HTS line, any Section 232 or 301
        add-on tariffs, and the customs processing fees ({FEES.fiscalYear}).
      </Header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, alignItems: 'start' }}>
        <div style={{ ...card, display: 'grid', gap: 12 }}>
          <form onSubmit={(e) => { e.preventDefault(); findCode(); }} style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
            <Field name="HTS code">
              <input style={{ ...input, fontFamily: fonts.mono }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. 7318.15.20" />
            </Field>
            <button type="submit" style={button(true)}>Look up</button>
          </form>
          {lookup.loading && <Spinner text="Looking up the duty rate" />}
          {lookup.error && <Notice tone="bad">{lookup.error}</Notice>}
          {line && (
            <div style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 1.5 }}>
              <span style={{ fontFamily: fonts.mono, color: colors.textPrimary }}>{line.hts}</span> {line.description}
              <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Badge tone="info">General {line.general}</Badge>
                {line.usmca && <Badge tone="good">USMCA {line.usmca}</Badge>}
                {line.column2 && <Badge>Column 2 {line.column2}</Badge>}
              </div>
              {base.hasSpecific && <div style={{ marginTop: 6 }}><Notice>This line also has a per-unit (specific) duty that the calculator does not include. Add it under other costs.</Notice></div>}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field name="Country of origin">
              <select style={input} value={f.origin} onChange={set('origin')}>{origins.map((o) => <option key={o}>{o}</option>)}</select>
            </Field>
            <Field name="How it enters the US">
              <select style={input} value={f.mode} onChange={set('mode')}>{MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            </Field>
          </div>
          {usmcaPossible && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={f.usmca} onChange={set('usmca')} />
              Goods qualify as USMCA originating (USMCA rate, no MPF)
            </label>
          )}
          <Field name="Customs value of the goods (USD)">
            <input style={input} type="number" min="0" step="0.01" value={f.value} onChange={set('value')} placeholder="e.g. 48000" />
          </Field>

          {line?.refs.length > 0 && (
            <div>
              <span style={label}>Add-on tariffs linked to this line</span>
              <div style={{ display: 'grid', gap: 6 }}>
                {line.refs.map((r) => (
                  <label key={r} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: colors.textSecondary }}>
                    <input type="checkbox" checked={Boolean(checked[r])} onChange={(e) => setChecked((s) => ({ ...s, [r]: e.target.checked }))} style={{ marginTop: 2 }} />
                    <span>
                      <span style={{ fontFamily: fonts.mono, color: colors.textPrimary }}>{r}</span>{' '}
                      {addOnInfo[r]?.percent != null ? <Badge tone="bad">+{addOnInfo[r].percent}%</Badge> : <Badge>{addOnInfo[r]?.rate || 'rate in note'}</Badge>}{' '}
                      {(addOnInfo[r]?.description || '').slice(0, 160)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <Field name="Section 232 product program">
            <select style={input} value={f.program} onChange={set('program')}>
              <option value="">Not covered by Section 232</option>
              {layers.programs.map((p) => <option key={p.heading} value={p.heading}>{p.label} ({p.percent != null ? `+${p.percent}%` : 'see schedule'}, {p.heading})</option>)}
            </select>
          </Field>
          <div style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 1.5 }}>
            {layers.error && <Notice tone="bad">Tariff layers unavailable: {layers.error}</Notice>}
            {!layers.error && (program
              ? <>Section 232 applies, so the country duty does not (9903.05.90). Partner deals can lower 232 rates (UK, EU, Japan, South Korea, Taiwan); check with your broker.</>
              : countryLayer
                ? <>Country duty for {countryLayer.country}: <b style={{ color: colors.textPrimary }}>{countryPct}%</b> ({countryLayer.heading}{countryLayer.kind === 'cap' ? `, tops the total up to ${countryLayer.percent}%` : `, +${countryLayer.percent}%`}{countryLayer.extra ? `, plus ${countryLayer.extra.percent}% under ${countryLayer.extra.heading}` : ''}){f.usmca && usmcaPossible ? '; USMCA goods are excepted' : ''}.</>
                : <>No country duty for this origin.</>)}
          </div>
          <Field name="Other add-on tariffs, % of value (anything not listed above)">
            <input style={input} type="number" min="0" step="0.1" value={f.extraPercent} onChange={set('extraPercent')} placeholder="0" />
          </Field>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field name="Freight to the border (USD)"><input style={input} type="number" min="0" value={f.freightToBorder} onChange={set('freightToBorder')} placeholder="0" /></Field>
            <Field name="Freight after the border (USD)"><input style={input} type="number" min="0" value={f.freightAfterBorder} onChange={set('freightAfterBorder')} placeholder="0" /></Field>
            <Field name="Insurance (USD)"><input style={input} type="number" min="0" value={f.insurance} onChange={set('insurance')} placeholder="0" /></Field>
            <Field name="Broker and other fees (USD)"><input style={input} type="number" min="0" value={f.brokerFee} onChange={set('brokerFee')} placeholder="0" /></Field>
            <Field name="Units in the load (for per-unit cost)"><input style={input} type="number" min="0" value={f.quantity} onChange={set('quantity')} placeholder="optional" /></Field>
          </div>
        </div>

        <div style={{ ...card, position: 'sticky', top: 0 }}>
          <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 4 }}>Landed cost</div>
          <div style={{ fontSize: 30, fontWeight: 700, fontFamily: fonts.mono, marginBottom: 4 }}>{money(result.total)}</div>
          <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 12 }}>
            Duties and fees are <b style={{ color: colors.textPrimary }}>{result.effectiveRate}%</b> of the goods value
            {result.perUnit != null && <> · <b style={{ color: colors.textPrimary }}>{money(result.perUnit)}</b> per unit</>}
          </div>
          <Row name="Goods value" value={money(Number(f.value) || 0)} />
          <Row name="Freight" value={money(result.freight)} />
          <Row name="Insurance, broker and other" value={money(result.other)} />
          <Row name={`Duty (${f.usmca && usmcaPossible ? `USMCA ${line?.usmca}` : line?.general || 'no rate yet'})`} value={money(result.duty)} />
          <Row name={`Section 232${program ? ` (+${program.percent}%)` : ''}`} value={money(result.section232)} muted={!program} />
          <Row name={`Country duty, Section 301 (${countryPct}%)`} value={money(result.countryDuty)} muted={!countryPct} />
          <Row name={`Linked and other add-ons (${result.addOnPercent}%)`} value={money(result.addOns)} />
          <Row name={f.usmca && usmcaPossible ? 'Merchandise processing fee (USMCA exempt)' : 'Merchandise processing fee'} value={money(result.mpf)} />
          <Row name="Harbor maintenance fee (ocean only)" value={money(result.hmf)} muted={f.mode !== 'ocean'} />
          <Row name="Total duties and fees" value={money(result.dutiesAndFees)} strong />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" disabled={!summary} onClick={() => navigator.clipboard?.writeText(summary)} style={{ ...button(false), opacity: summary ? 1 : 0.5 }}>Copy summary</button>
          </div>
          <div style={{ marginTop: 12 }}>
            <Notice>
              An estimate for quoting, not a customs entry. MPF {FEES.mpfRate * 100}% with a {money(FEES.mpfMin)} minimum and {money(FEES.mpfMax)} maximum
              per formal entry; entries under $2,500 may qualify for informal entry with lower fees. Antidumping and countervailing
              duties are not included.
            </Notice>
          </div>
        </div>
      </div>
      <TariffLayersTable layers={layers} origin={f.origin} />
      <Source>USITC Harmonized Tariff Schedule; CBP customs user fees for {FEES.fiscalYear}</Source>
    </div>
  );
}
