/**
 * MapLegend — compact list of active layers and their colors.
 * Use inline=true for left panel; inline=false for map overlay (hideable).
 */
import React, { useState } from 'react';
import { colors, radii } from '../theme.js';

/** Layer items: { id, label, color, enabled, type? } */
export default function MapLegend({ items = [], compact, inline = false }) {
  const [hidden, setHidden] = useState(false);
  const visible = items.filter((i) => i.enabled);

  const baseStyle = {
    display: 'flex',
    flexDirection: 'column',
    gap: compact ? 4 : 6,
    padding: compact ? '8px 10px' : '10px 12px',
    background: inline ? 'transparent' : `${colors.surface}ee`,
    backdropFilter: inline ? 'none' : 'blur(8px)',
    border: inline ? 'none' : `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    boxShadow: inline ? 'none' : '0 2px 8px rgba(0,0,0,0.2)',
    maxWidth: compact ? 140 : 180,
  };

  const wrapperStyle = inline
    ? { ...baseStyle, padding: '8px 0' }
    : {
        ...baseStyle,
        position: 'absolute',
        top: 12,
        left: 12,
        zIndex: 500,
      };

  // Map overlay: when hidden, show compact "Show legend" button
  if (!inline && hidden) {
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        aria-label="Show legend"
        style={{
          ...wrapperStyle,
          cursor: 'pointer',
          padding: '8px 12px',
          alignItems: 'center',
          fontFamily: 'inherit',
          fontSize: 10,
          fontWeight: 700,
          color: colors.textMuted,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        Legend
      </button>
    );
  }

  // Nothing to show
  if (items.length === 0) return null;

  return (
    <div
      role="list"
      aria-label="Map legend"
      aria-expanded={!hidden}
      style={wrapperStyle}
    >
      {!inline && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            gap: 8,
            marginBottom: 2,
          }}
        >
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: colors.textMuted,
              textTransform: 'uppercase',
              letterSpacing: 0.5,
            }}
          >
            Legend
          </span>
          <button
            type="button"
            onClick={() => setHidden(true)}
            aria-label="Hide legend"
            style={{
              padding: '2px 6px',
              fontSize: 10,
              color: colors.textMuted,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              borderRadius: 4,
            }}
          >
            Hide
          </button>
        </div>
      )}
      {(inline || !hidden) && (
        visible.length === 0 ? (
          <div style={{ fontSize: 10, color: colors.textMuted }}>No layers visible</div>
        ) : (
          visible.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: compact ? 10 : 11,
                color: colors.textPrimary,
              }}
            >
              <span
                style={{
                  flexShrink: 0,
                  width: item.type === 'line' ? 16 : 10,
                  height: item.type === 'line' ? 3 : 10,
                  borderRadius: item.type === 'line' ? 1 : '50%',
                  background: item.color,
                }}
              />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.label}
              </span>
            </div>
          ))
        )
      )}
    </div>
  );
}
