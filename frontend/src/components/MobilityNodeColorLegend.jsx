import React from 'react';
import { colors } from '../theme.js';

/**
 * Explains country-node coloring: hue = safety, saturation = quality of life.
 */
export default function MobilityNodeColorLegend({ style = {} }) {
  const box = {
    padding: '8px 10px',
    borderRadius: 8,
    background: 'rgba(6,9,14,0.94)',
    border: `1px solid ${colors.border}`,
    fontSize: 9,
    lineHeight: 1.4,
    color: colors.textSecondary,
    pointerEvents: 'none',
    zIndex: 2,
    maxWidth: 232,
    ...style,
  };
  const label = { color: colors.textMuted, marginBottom: 4, fontSize: 9 };
  const bar = { height: 9, borderRadius: 4, marginBottom: 2 };

  return (
    <div style={box} aria-hidden>
      <div style={{ fontWeight: 700, color: colors.textPrimary, marginBottom: 6, fontSize: 10 }}>Country nodes</div>
      <div style={label}>Hue — safety (peace & stability)</div>
      <div
        style={{
          ...bar,
          background: 'linear-gradient(90deg, hsl(0,72%,46%), hsl(59,72%,48%), hsl(118,72%,52%))',
        }}
      />
      <div style={{ fontSize: 8, color: colors.textDisabled, marginBottom: 8 }}>Red = lower · Green = higher</div>
      <div style={label}>Saturation — quality of life (economy & infrastructure)</div>
      <div style={{ display: 'flex', gap: 5, marginBottom: 2 }}>
        <div style={{ flex: 1, height: 9, borderRadius: 4, background: 'hsl(75, 22%, 44%)' }} title="Low QoL" />
        <div style={{ flex: 1, height: 9, borderRadius: 4, background: 'hsl(75, 86%, 52%)' }} title="High QoL" />
      </div>
      <div style={{ fontSize: 8, color: colors.textDisabled, marginBottom: 8 }}>Muted = lower · Vivid = higher</div>
      <div style={{ fontSize: 8, color: colors.textMuted }}>
        <span style={{ color: colors.accent }}>●</span> Blue ring = on selected route ·{' '}
        <span style={{ color: '#fbbf24' }}>●</span> Gold ring = origin · Size = mobility score
      </div>
    </div>
  );
}
