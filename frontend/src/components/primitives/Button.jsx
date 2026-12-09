/**
 * Reusable Button primitive with variants and accessibility.
 */
import React from 'react';
import { colors, radii, fonts, touchTarget } from '../../theme.js';

const VARIANTS = {
  primary: {
    background: colors.accent,
    color: '#fff',
    border: 'none',
  },
  secondary: {
    background: colors.surfaceAlt,
    color: colors.textSecondary,
    border: `1px solid ${colors.border}`,
  },
  ghost: {
    background: 'transparent',
    color: colors.textSecondary,
    border: 'none',
  },
};

const SIZES = {
  sm: { padding: '8px 12px', fontSize: 12, minHeight: 36, minWidth: touchTarget.minWidth },
  md: { padding: '10px 16px', fontSize: 13, minHeight: touchTarget.minHeight, minWidth: touchTarget.minWidth },
  lg: { padding: '12px 20px', fontSize: 14, minHeight: 48, minWidth: touchTarget.minWidth },
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  type = 'button',
  style,
  'aria-label': ariaLabel,
  ...rest
}) {
  const base = {
    fontFamily: fonts.sans,
    fontWeight: 600,
    borderRadius: radii.sm,
    cursor: disabled || loading ? 'not-allowed' : 'pointer',
    transition: 'all 0.15s ease',
    opacity: disabled ? 0.6 : 1,
  };
  const merged = {
    ...base,
    ...VARIANTS[variant] ?? VARIANTS.primary,
    ...SIZES[size] ?? SIZES.md,
    ...style,
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-label={ariaLabel}
      aria-busy={loading}
      style={merged}
      {...rest}
    >
      {loading ? '…' : children}
    </button>
  );
}
