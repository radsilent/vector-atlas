/**
 * Design tokens for Vector Atlas.
 * Professional dark theme with cohesive color hierarchy and 8px spacing grid.
 */
export const colors = {
  bg: '#06090e',
  surface: '#0d1117',
  surfaceElevated: '#161b22',
  surfaceOverlay: '#21262d',
  surfaceAlt: '#161b22', // alias for surfaceElevated
  border: '#30363d',
  borderMuted: '#21262d',
  textPrimary: '#e6edf3',
  textSecondary: '#8b949e',
  textMuted: '#6e7681',
  textDisabled: '#484f58',
  primary: '#1f6feb',
  primaryHover: '#388bfd',
  primaryMuted: 'rgba(31,111,235,0.15)',
  accent: '#1f6feb', // alias for primary
  secondary: '#238636',
  secondaryMuted: 'rgba(35,134,54,0.15)',
  pass: '#3fb950',
  passBg: 'rgba(63,185,80,0.12)',
  warn: '#d29922',
  warnBg: 'rgba(210,153,34,0.12)',
  fail: '#f85149',
  failBg: 'rgba(248,81,73,0.12)',
  pending: '#8b949e',
  pendingBg: 'rgba(110,118,129,0.12)',
};

export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 24,
  6: 32,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  dense: { md: 6, sm: 4 },
};

export const radii = {
  sm: 6,
  md: 8,
  lg: 12,
};

export const typography = {
  xs: { fontSize: 11, lineHeight: 1.36, fontWeight: 400 },
  sm: { fontSize: 12, lineHeight: 1.5, fontWeight: 400 },
  base: { fontSize: 13, lineHeight: 1.5, fontWeight: 400 },
  md: { fontSize: 14, lineHeight: 1.43, fontWeight: 500 },
  lg: { fontSize: 15, lineHeight: 1.4, fontWeight: 600 },
  xl: { fontSize: 16, lineHeight: 1.38, fontWeight: 600 },
  '2xl': { fontSize: 18, lineHeight: 1.33, fontWeight: 700 },
};

export const fonts = {
  sans: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "'IBM Plex Mono', 'SF Mono', ui-monospace, monospace",
};

export const panel = {
  padding: 16,
  border: '1px solid #30363d',
  borderRadius: 8,
  background: '#0d1117',
};

export const touchTarget = { minHeight: 44, minWidth: 44 };
export const breakpoints = { mobile: 768, tablet: 1024 };
