import React, { useState } from 'react';
import { colors, touchTarget } from '../theme.js';
import { EARTH_MONITOR_LINKS } from '../data/earthMonitor.js';

/**
 * Earth Monitor — ClimateViewer-style panel with external monitoring links
 */
export default function EarthMonitor({ compact = true }) {
  const [open, setOpen] = useState(false);

  return (
    <div style={{ marginTop: 8, border: `1px solid ${colors.border}`, borderRadius: 8, overflow: 'hidden', background: colors.surfaceAlt }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Collapse Earth Monitor' : 'Expand Earth Monitor'}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          minHeight: touchTarget.minHeight,
          padding: compact ? '12px 14px' : '14px 16px',
          cursor: 'pointer',
          userSelect: 'none',
          background: 'none',
          border: 'none',
          fontFamily: 'inherit',
          color: 'inherit',
          textAlign: 'left',
        }}
      >
        <span style={{ fontWeight: 700, fontSize: compact ? 12 : 13, color: colors.textPrimary }}>Earth Monitor</span>
        <span style={{ fontSize: 10, color: colors.textMuted, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.15s', display: 'inline-block' }} aria-hidden>▼</span>
      </button>
      {open && (
        <div style={{ padding: '8px 12px 12px', borderTop: `1px solid ${colors.border}`, maxHeight: 300, overflowY: 'auto', fontSize: 11 }}>
          <div style={{ color: colors.textMuted, marginBottom: 8, lineHeight: 1.4 }}>External monitoring resources.</div>
          {EARTH_MONITOR_LINKS.map((group) => (
            <div key={group.category} style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 11, color: colors.accent, marginBottom: 6, textTransform: 'uppercase' }}>{group.category}</div>
              {group.links.map((link) => (
                <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer"
                  style={{ display: 'block', padding: '8px 0', minHeight: 36, color: colors.textPrimary, textDecoration: 'none', lineHeight: 1.4, borderBottom: `1px solid ${colors.border}30` }}>
                  <span style={{ fontWeight: 600 }}>{link.label}</span>
                  {link.desc && <span style={{ color: colors.textMuted, marginLeft: 6 }}>— {link.desc}</span>}
                </a>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
