/** Small shared pieces for the tariff pages. */
import React from 'react';
import { colors, fonts, radii } from '../theme.js';

export const page = { flex: 1, minHeight: 0, overflow: 'auto', padding: '20px 24px 40px' };
export const card = {
  background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: radii.md, padding: 16,
};
export const label = { fontSize: 12, color: colors.textSecondary, display: 'block', marginBottom: 6 };
export const input = {
  width: '100%', minWidth: 0, padding: '10px 12px', minHeight: 40, fontSize: 14, fontFamily: fonts.sans,
  background: colors.surfaceElevated, color: colors.textPrimary, border: `1px solid ${colors.border}`,
  borderRadius: radii.sm, outline: 'none', boxSizing: 'border-box',
};
export const button = (primary = true) => ({
  padding: '10px 16px', minHeight: 40, fontSize: 13, fontWeight: 600, borderRadius: radii.sm, cursor: 'pointer',
  background: primary ? colors.primary : colors.surfaceElevated, color: primary ? '#fff' : colors.textSecondary,
  border: primary ? 'none' : `1px solid ${colors.border}`, whiteSpace: 'nowrap',
});

export function Header({ title, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>{title}</h1>
      {children && <p style={{ margin: 0, color: colors.textSecondary, fontSize: 13, maxWidth: 820, lineHeight: 1.5 }}>{children}</p>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children, title }) {
  const tones = {
    neutral: [colors.pendingBg, colors.textSecondary],
    good: [colors.passBg, colors.pass],
    warn: [colors.warnBg, colors.warn],
    bad: [colors.failBg, colors.fail],
    info: [colors.primaryMuted, colors.primaryHover],
  };
  const [bg, fg] = tones[tone] || tones.neutral;
  return (
    <span title={title} style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: bg, color: fg, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

export function Notice({ tone = 'warn', children }) {
  const c = tone === 'bad' ? colors.fail : tone === 'good' ? colors.pass : tone === 'info' ? colors.primaryHover : colors.warn;
  return (
    <div style={{ borderLeft: `3px solid ${c}`, background: colors.surfaceElevated, padding: '10px 12px', fontSize: 12, color: colors.textSecondary, borderRadius: 4, lineHeight: 1.5 }}>
      {children}
    </div>
  );
}

export function Source({ children }) {
  return <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 12 }}>Source: {children}</div>;
}

export function Spinner({ text = 'Loading' }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: colors.textMuted, fontSize: 13, padding: 16 }}>
      <div style={{ width: 16, height: 16, border: `2px solid ${colors.border}`, borderTopColor: colors.primary, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} aria-hidden />
      {text}
    </div>
  );
}
