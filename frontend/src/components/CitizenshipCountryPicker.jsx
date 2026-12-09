import React, { useCallback, useMemo, useState } from 'react';
import { colors } from '../theme.js';
import { countryLabelWithIso, countryName, filterCountriesByQuery } from '../mobility/data/countryNames.js';

function normIso2(x) {
  const s = String(x || '').toUpperCase().replace(/[^A-Z]/g, '');
  return s.length >= 2 ? s.slice(0, 2) : '';
}

function uniqOrdered(isos) {
  const seen = new Set();
  const out = [];
  for (const raw of isos || []) {
    const u = normIso2(raw);
    if (!u || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

const chipBase = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  maxWidth: '100%',
  padding: '3px 6px',
  borderRadius: 6,
  fontSize: 10,
  lineHeight: 1.25,
  border: `1px solid ${colors.border}`,
};

/**
 * Recipient-style citizenship editor: passports you hold (feeds the model) vs possible future citizenship.
 * @param {Object} props
 * @param {string[]} props.heldIso2 — used by migration friction (scenario.citizenships)
 * @param {string[]} props.potentialIso2 — notes only (descent, naturalization, investment, etc.)
 * @param {string[]} props.countryPool — valid graph countries (MOBILITY_GRAPH_COUNTRIES)
 * @param {(next: { heldIso2: string[], potentialIso2: string[] }) => void} props.onChange
 */
export default function CitizenshipCountryPicker({ heldIso2, potentialIso2, countryPool, onChange }) {
  const [query, setQuery] = useState('');
  const [addMode, setAddMode] = useState('held');
  const [openSuggest, setOpenSuggest] = useState(false);

  const held = useMemo(() => uniqOrdered(heldIso2), [heldIso2]);
  const potential = useMemo(() => uniqOrdered(potentialIso2), [potentialIso2]);

  const suggestions = useMemo(
    () => filterCountriesByQuery(countryPool, query, 10),
    [countryPool, query],
  );

  const addIso = useCallback(
    (iso) => {
      const u = normIso2(iso);
      if (!u || !countryPool.includes(u)) return;
      let nextHeld = held.filter((x) => x !== u);
      let nextPot = potential.filter((x) => x !== u);
      if (addMode === 'held') {
        nextHeld = [...nextHeld, u];
      } else {
        nextPot = [...nextPot, u];
      }
      onChange({ heldIso2: nextHeld, potentialIso2: nextPot });
      setQuery('');
      setOpenSuggest(false);
    },
    [addMode, countryPool, held, onChange, potential],
  );

  const removeHeld = useCallback(
    (iso) => {
      const u = normIso2(iso);
      onChange({ heldIso2: held.filter((x) => x !== u), potentialIso2: potential });
    },
    [held, onChange, potential],
  );

  const removePotential = useCallback(
    (iso) => {
      const u = normIso2(iso);
      onChange({ heldIso2: held, potentialIso2: potential.filter((x) => x !== u) });
    },
    [held, onChange, potential],
  );

  const modeBtn = (mode, label) => (
    <button
      key={mode}
      type="button"
      onClick={() => setAddMode(mode)}
      style={{
        flex: 1,
        padding: '4px 6px',
        borderRadius: 5,
        border: `1px solid ${addMode === mode ? colors.accent : colors.border}`,
        background: addMode === mode ? 'rgba(59,130,246,0.15)' : colors.surfaceAlt,
        color: colors.textPrimary,
        fontSize: 9,
        fontWeight: addMode === mode ? 700 : 500,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );

  return (
    <div style={{ marginTop: 0 }}>
      <div style={{ fontSize: 9, color: colors.textMuted, marginBottom: 6, lineHeight: 1.4 }}>
        Add countries like email recipients: <strong style={{ color: colors.textSecondary }}>Held</strong> passports affect corridor friction;{' '}
        <strong style={{ color: colors.textSecondary }}>Possible</strong> tracks descent, naturalization, or other routes (not modeled yet).
      </div>

      <div style={{ fontSize: 9, fontWeight: 600, color: colors.textSecondary, marginBottom: 4 }}>You hold</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8, minHeight: 22 }}>
        {held.length === 0 ? (
          <span style={{ fontSize: 9, color: colors.textMuted, fontStyle: 'italic' }}>None — add below</span>
        ) : (
          held.map((iso) => (
            <span key={`h-${iso}`} style={{ ...chipBase, background: colors.surfaceAlt }} title={countryLabelWithIso(iso)}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{countryName(iso)}</span>
              <button
                type="button"
                aria-label={`Remove ${countryName(iso)}`}
                onClick={() => removeHeld(iso)}
                style={{
                  flexShrink: 0,
                  border: 'none',
                  background: 'transparent',
                  color: colors.textMuted,
                  cursor: 'pointer',
                  padding: '0 2px',
                  fontSize: 12,
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </span>
          ))
        )}
      </div>

      <div style={{ fontSize: 9, fontWeight: 600, color: colors.textSecondary, marginBottom: 4 }}>Possible (not in model)</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8, minHeight: 22 }}>
        {potential.length === 0 ? (
          <span style={{ fontSize: 9, color: colors.textMuted, fontStyle: 'italic' }}>Optional — e.g. citizenship by descent</span>
        ) : (
          potential.map((iso) => (
            <span
              key={`p-${iso}`}
              style={{
                ...chipBase,
                background: 'rgba(148,163,184,0.08)',
                borderStyle: 'dashed',
              }}
              title={countryLabelWithIso(iso)}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{countryName(iso)}</span>
              <button
                type="button"
                aria-label={`Remove possible ${countryName(iso)}`}
                onClick={() => removePotential(iso)}
                style={{
                  flexShrink: 0,
                  border: 'none',
                  background: 'transparent',
                  color: colors.textMuted,
                  cursor: 'pointer',
                  padding: '0 2px',
                  fontSize: 12,
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </span>
          ))
        )}
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>{modeBtn('held', 'Add as held')}{modeBtn('potential', 'Add as possible')}</div>

      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpenSuggest(true);
          }}
          onFocus={() => setOpenSuggest(true)}
          onBlur={() => {
            window.setTimeout(() => setOpenSuggest(false), 180);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && suggestions[0]) {
              e.preventDefault();
              addIso(suggestions[0]);
            }
            if (e.key === 'Escape') setOpenSuggest(false);
          }}
          placeholder="Search country name or code…"
          style={{
            width: '100%',
            padding: '6px 8px',
            borderRadius: 6,
            border: `1px solid ${colors.border}`,
            background: colors.bg,
            color: colors.textPrimary,
            fontSize: 11,
            boxSizing: 'border-box',
          }}
        />
        {openSuggest && suggestions.length > 0 ? (
          <ul
            style={{
              position: 'absolute',
              zIndex: 20,
              left: 0,
              right: 0,
              top: '100%',
              margin: '2px 0 0',
              padding: 4,
              listStyle: 'none',
              maxHeight: 160,
              overflow: 'auto',
              borderRadius: 6,
              border: `1px solid ${colors.border}`,
              background: colors.surface,
              boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
            }}
          >
            {suggestions.map((iso) => (
              <li key={iso}>
                <button
                  type="button"
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={() => addIso(iso)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '5px 8px',
                    border: 'none',
                    borderRadius: 4,
                    background: 'transparent',
                    color: colors.textPrimary,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  {countryLabelWithIso(iso)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
