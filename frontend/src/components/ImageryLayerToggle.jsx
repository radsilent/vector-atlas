/**
 * ImageryLayerToggle — Compact selector for Cesium base imagery.
 * Satellite (Ion), Light, Dark, Streets. Requires imageryProviderId + onImageryChange on Map2D3D.
 */
import React, { useState } from 'react';
import { colors, touchTarget } from '../theme.js';

const OPTIONS = [
  { id: 'satellite', label: 'Satellite' },
  { id: 'carto-light', label: 'Light' },
  { id: 'carto-dark', label: 'Dark' },
  { id: 'osm', label: 'Streets' },
];

export default function ImageryLayerToggle({ value, onChange, hasIonToken }) {
  const [open, setOpen] = useState(false);

  const available = OPTIONS.filter((o) => o.id !== 'satellite' || hasIonToken);
  const current = OPTIONS.find((o) => o.id === value) || available[0];

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label="Switch base map imagery"
        style={{
          padding: '8px 12px',
          minHeight: touchTarget.minHeight,
          fontSize: 12,
          fontWeight: 600,
          border: `1px solid ${colors.border}`,
          borderRadius: 6,
          background: colors.surface,
          color: colors.textPrimary,
          cursor: 'pointer',
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
        }}
      >
        {current?.label ?? 'Base'}
      </button>
      {open && (
        <>
          <div
            role="presentation"
            style={{ position: 'fixed', inset: 0, zIndex: 999 }}
            onClick={() => setOpen(false)}
          />
          <ul
            role="listbox"
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              marginTop: 4,
              padding: 4,
              listStyle: 'none',
              background: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: 6,
              boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
              zIndex: 1000,
              minWidth: 120,
            }}
          >
            {available.map((opt) => (
              <li key={opt.id} role="option" aria-selected={value === opt.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange?.(opt.id);
                    setOpen(false);
                  }}
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: 12,
                    textAlign: 'left',
                    border: 'none',
                    background: value === opt.id ? colors.surfaceAlt : 'transparent',
                    color: colors.textPrimary,
                    cursor: 'pointer',
                    borderRadius: 4,
                  }}
                >
                  {opt.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
