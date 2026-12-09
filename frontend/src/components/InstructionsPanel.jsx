import React, { useState, useId } from 'react';
import { colors, radii, touchTarget } from '../theme.js';

/**
 * ClimateViewer-style instructions panel
 */
export default function InstructionsPanel({ compact = true }) {
  const [open, setOpen] = useState(false);
  const contentId = useId();

  return (
    <div style={{ marginTop: 8, border: `1px solid ${colors.border}`, borderRadius: radii.md, overflow: 'hidden', background: colors.surfaceAlt, fontSize: 12 }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={contentId}
        aria-label={open ? 'Collapse map instructions' : 'Expand map instructions'}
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
          fontSize: 'inherit',
        }}
      >
        <span style={{ fontWeight: 700, fontSize: compact ? 11 : 12, color: colors.textPrimary }}>Instructions</span>
        <span style={{ fontSize: 9, color: colors.textMuted, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.15s', display: 'inline-block' }} aria-hidden>▼</span>
      </button>
      {open && (
        <div id={contentId} role="region" aria-label="Map controls and touch instructions" style={{ padding: '8px 12px 12px', borderTop: `1px solid ${colors.border}`, color: colors.textSecondary, lineHeight: 1.6 }}>
          <div style={{ fontWeight: 600, fontSize: 10, color: colors.textMuted, marginBottom: 6, textTransform: 'uppercase' }}>View Controls</div>
          <table style={{ width: '100%', fontSize: 10 }}>
            <tbody>
              <tr><td style={{ padding: '2px 8px 2px 0', color: colors.textMuted }}>Left click + drag</td><td>Pan</td></tr>
              <tr><td style={{ padding: '2px 8px 2px 0', color: colors.textMuted }}>Right click + drag / Scroll</td><td>Zoom</td></tr>
              <tr><td style={{ padding: '2px 8px 2px 0', color: colors.textMuted }}>Middle click / Ctrl + drag</td><td>Rotate</td></tr>
            </tbody>
          </table>
          <div style={{ fontWeight: 600, fontSize: 10, color: colors.textMuted, marginTop: 10, marginBottom: 6, textTransform: 'uppercase' }}>Touch</div>
          <table style={{ width: '100%', fontSize: 10 }}>
            <tbody>
              <tr><td style={{ padding: '2px 8px 2px 0', color: colors.textMuted }}>One finger</td><td>Pan</td></tr>
              <tr><td style={{ padding: '2px 8px 2px 0', color: colors.textMuted }}>Pinch</td><td>Zoom</td></tr>
              <tr><td style={{ padding: '2px 8px 2px 0', color: colors.textMuted }}>Two finger drag</td><td>Tilt / rotate</td></tr>
            </tbody>
          </table>
          <div style={{ marginTop: 10, fontSize: 9, color: colors.textMuted }}>Uses WebGL. Chrome, Firefox, Safari, Edge.</div>
        </div>
      )}
    </div>
  );
}
