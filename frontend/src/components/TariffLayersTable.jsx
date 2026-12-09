/** Reference table of the tariff layers above the base duty: country duties and Section 232 programs. */
import React, { useState } from 'react';
import { colors, fonts } from '../theme.js';
import { card, Badge } from '../tariffs/ui.jsx';

const th = { textAlign: 'left', fontSize: 11, color: colors.textSecondary, fontWeight: 600, padding: '6px 8px', borderBottom: `1px solid ${colors.borderMuted}`, position: 'sticky', top: 0, background: colors.surface };
const td = { fontSize: 12, padding: '6px 8px', borderBottom: `1px solid ${colors.borderMuted}`, verticalAlign: 'top' };

export default function TariffLayersTable({ layers, origin }) {
  const [filter, setFilter] = useState('');
  if (!layers.countries.length && !layers.programs.length) return null;
  const countries = layers.countries.filter((c) => c.country.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div style={{ ...card, marginTop: 16 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>Tariff layers above the base duty</div>
      <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 10, lineHeight: 1.5 }}>
        Read live from the US tariff schedule (Chapter 99). {layers.rules.join(' ')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
            <b style={{ fontSize: 13 }}>Country duties, Section 301 ({layers.countries.length})</b>
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter countries"
              style={{ fontSize: 12, padding: '4px 8px', background: colors.surfaceElevated, color: colors.textPrimary, border: `1px solid ${colors.borderMuted}`, borderRadius: 4, width: 150 }} />
          </div>
          <div style={{ maxHeight: 340, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Origin</th><th style={th}>Duty</th><th style={th}>Heading</th></tr></thead>
              <tbody>
                {countries.map((c) => (
                  <tr key={c.heading} style={{ background: c.country === origin ? colors.surfaceElevated : undefined }}>
                    <td style={td}>{c.country}{c.note && <div style={{ color: colors.textSecondary, fontSize: 11 }}>{c.note}</div>}{c.extra && <div style={{ color: colors.textSecondary, fontSize: 11 }}>{c.extra.note}</div>}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}><Badge tone="bad">{c.kind === 'cap' ? `up to ${c.percent}%` : `+${c.percent}%`}</Badge></td>
                    <td style={{ ...td, fontFamily: fonts.mono }}>{c.heading}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <b style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>Section 232 product programs</b>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Products</th><th style={th}>Duty</th><th style={th}>Heading</th></tr></thead>
            <tbody>
              {layers.programs.map((p) => (
                <tr key={p.heading}>
                  <td style={td}>{p.label}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}><Badge tone="bad">{p.percent != null ? `+${p.percent}%` : 'see schedule'}</Badge></td>
                  <td style={{ ...td, fontFamily: fonts.mono }}>{p.heading}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 11, color: colors.textSecondary, marginTop: 8, lineHeight: 1.5 }}>
            Which products fall in each program is set by the US notes to Chapter 99 (notes 16, 33, 37, 38, 39). Lower rates apply
            to some partners (UK, EU, Japan, South Korea, Taiwan) and to USMCA-qualifying vehicles and parts. Confirm the program
            with your customs broker.
          </div>
        </div>
      </div>
    </div>
  );
}
