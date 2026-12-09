import React, { useState } from 'react';
import { colors, fonts, touchTarget } from '../theme.js';

const btnBase = {
  minHeight: touchTarget.minHeight,
  minWidth: touchTarget.minWidth,
  padding: '10px 16px',
  fontSize: 12,
  borderRadius: 6,
  fontWeight: 600,
  cursor: 'pointer',
};

export default function MapListItem({ cfg, enabled, count, onToggle, error, onFocus }) {
  const [showDesc, setShowDesc] = useState(false);
  const hasData = count != null && count > 0;
  const isLoading = count == null;
  const canFocus = hasData && onFocus;
  const statusColor = isLoading ? colors.pending : (!hasData ? colors.fail : colors.pass);
  const statusIcon = isLoading ? '…' : (!hasData ? '○' : '●');

  return (
    <div style={{
      marginBottom: 8, padding: '10px 12px', borderRadius: 6,
      background: enabled ? `${cfg.color}12` : colors.surfaceAlt,
      border: `1px solid ${enabled ? `${cfg.color}30` : colors.border}`,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: cfg.color, flexShrink: 0 }} />
        <span style={{ flex: 1, fontSize: 13, color: colors.textPrimary }}>{cfg.label}</span>
        <span style={{ fontSize: 11, fontFamily: fonts.mono, padding: '4px 8px', borderRadius: 4, background: `${statusColor}15`, color: colors.textSecondary }}>
          {statusIcon} {count != null ? count : '…'}
        </span>
      </div>
      {error && <div style={{ fontSize: 10, color: colors.textMuted, marginTop: 6 }}>{error.slice(0, 100)}…</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => onToggle(cfg.id)}
          aria-label={`${enabled ? 'Hide' : 'Load'} ${cfg.label}`}
          style={{
            ...btnBase,
            background: enabled ? cfg.color : colors.surfaceAlt, color: enabled ? '#fff' : colors.textSecondary,
            border: enabled ? 'none' : `1px solid ${colors.border}`,
          }}
        >
          {enabled ? 'Hide' : 'Show'}
        </button>
        {canFocus && (
          <button
            type="button"
            onClick={() => onFocus(cfg.id)}
            aria-label={`Fly to ${cfg.label} extent`}
            style={{
              ...btnBase,
              background: colors.surfaceAlt, color: colors.accent, border: `1px solid ${colors.border}`,
            }}
          >
            Focus
          </button>
        )}
        {cfg.description && (
          <button
            type="button"
            onClick={() => setShowDesc(!showDesc)}
            aria-label={showDesc ? 'Hide info' : 'Show info'}
            aria-expanded={showDesc}
            style={{
              ...btnBase,
              background: showDesc ? colors.accent : colors.surfaceAlt, color: showDesc ? '#fff' : colors.textSecondary, border: 'none',
            }}
          >
            Info
          </button>
        )}
      </div>
      {showDesc && cfg.description && (
        <div style={{ marginTop: 8, padding: 10, fontSize: 11, color: colors.textSecondary, background: colors.surface, borderRadius: 6, border: `1px solid ${colors.border}` }}>
          {cfg.description} {cfg.source && <div style={{ marginTop: 4, color: colors.textMuted }}>Source: {cfg.source}</div>}
        </div>
      )}
    </div>
  );
}
