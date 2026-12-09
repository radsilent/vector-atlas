import React, { useState, useId } from 'react';
import { colors, spacing, radii, panel, touchTarget } from '../theme.js';

export default function Section({ title, children, defaultOpen = true, fill, headerExtra }) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  const outerStyle = {
    marginTop: spacing.md,
    padding: panel.padding,
    border: panel.border,
    borderRadius: panel.borderRadius,
    background: panel.background,
    ...(fill ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } : {}),
  };
  return (
    <div style={outerStyle}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={contentId}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          minHeight: touchTarget.minHeight,
          padding: '8px 0',
          cursor: 'pointer',
          userSelect: 'none',
          background: 'none',
          border: 'none',
          fontFamily: 'inherit',
          color: 'inherit',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>{title}</span>
          {headerExtra && <span onClick={(e) => e.stopPropagation()} role="presentation">{headerExtra}</span>}
        </span>
        <span style={{ fontSize: 11, color: colors.textMuted, transform: open ? 'rotate(0)' : 'rotate(-90deg)', display: 'inline-block', transition: 'transform 0.15s ease' }} aria-hidden>▼</span>
      </button>
      {open && (
        <div id={contentId} style={{ marginTop: spacing.sm, ...(fill ? { flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' } : {}) }} role="region" aria-label={title}>
          {children}
        </div>
      )}
    </div>
  );
}
