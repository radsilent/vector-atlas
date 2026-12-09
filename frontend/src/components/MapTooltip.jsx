/**
 * MapTooltip — lightweight tooltip on hover over map entities.
 */
import React from 'react';
import { colors, radii } from '../theme.js';

export default function MapTooltip({ entity, position, visible }) {
  if (!visible || !entity) return null;

  const label = entity?.data?.label
    || entity?.data?.properties?.label
    || entity?.data?.properties?.title
    || entity?.data?.properties?.callsign
    || entity?.data?.properties?.shipname
    || entity?.layerLabel
    || '';

  const text = typeof label === 'string' ? label.slice(0, 80) : String(label).slice(0, 80);
  if (!text) return null;

  return (
    <div
      role="tooltip"
      style={{
        position: 'absolute',
        left: (position?.x ?? 0) + 12,
        top: (position?.y ?? 0) + 12,
        padding: '4px 8px',
        borderRadius: radii.sm,
        background: 'rgba(12, 16, 23, 0.95)',
        border: `1px solid ${colors.border}`,
        color: colors.textPrimary,
        fontSize: 11,
        maxWidth: 220,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        pointerEvents: 'none',
        zIndex: 999,
        boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
      }}
    >
      {text}
    </div>
  );
}
