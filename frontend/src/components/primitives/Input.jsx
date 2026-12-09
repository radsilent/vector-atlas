/**
 * Reusable Input primitive with consistent styling and accessibility.
 */
import React from 'react';
import { colors, radii, fonts, touchTarget } from '../../theme.js';

const baseStyle = {
  padding: '12px 14px',
  minHeight: touchTarget.minHeight,
  fontSize: 16,
  fontFamily: fonts.sans,
  border: `1px solid ${colors.border}`,
  borderRadius: radii.sm,
  background: colors.surfaceAlt,
  color: colors.textPrimary,
  outline: 'none',
  width: '100%',
  minWidth: 0,
};

export default function Input({
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  error,
  ...rest
}) {
  const style = {
    ...baseStyle,
    ...(error && {
      borderColor: colors.fail,
      boxShadow: `0 0 0 1px ${colors.fail}`,
    }),
  };

  return (
    <input
      style={style}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      aria-invalid={!!error}
      {...rest}
    />
  );
}
