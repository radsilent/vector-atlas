/**
 * ViewModeToggle — square toggle in top-right corner.
 * Labels: 2D | 3D. Switches view mode without breaking surrounding UI.
 */
import React from 'react';
import { colors, touchTarget } from '../theme.js';
import { useIsMobile } from '../useIsMobile.js';

export default function ViewModeToggle({ viewMode = '3d', onToggle, embedded }) {
  const is3D = viewMode === '3d';
  const isMobile = useIsMobile();

  return (
    <div
      style={{
        ...(embedded ? {} : { position: 'absolute', top: 12, right: isMobile ? 12 : 156 }),
        zIndex: 1000,
        display: 'flex',
        alignItems: 'stretch',
        background: colors.surface,
        border: `1px solid ${colors.border}`,
        borderRadius: 6,
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
      }}
    >
      <button
        type="button"
        onClick={() => onToggle('2d')}
        aria-label="Switch to 2D map view"
        aria-pressed={!is3D}
        style={{
          padding: '10px 16px',
          minHeight: touchTarget.minHeight,
          minWidth: touchTarget.minWidth,
          fontSize: 13,
          fontWeight: 600,
          border: 'none',
          background: !is3D ? colors.accent : 'transparent',
          color: !is3D ? '#fff' : colors.textSecondary,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        2D
      </button>
      <button
        type="button"
        onClick={() => onToggle('3d')}
        aria-label="Switch to 3D map view"
        aria-pressed={is3D}
        style={{
          padding: '10px 16px',
          minHeight: touchTarget.minHeight,
          minWidth: touchTarget.minWidth,
          fontSize: 13,
          fontWeight: 600,
          border: 'none',
          background: is3D ? colors.accent : 'transparent',
          color: is3D ? '#fff' : colors.textSecondary,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        3D
      </button>
    </div>
  );
}
