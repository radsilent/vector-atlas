import React from 'react';
import { colors } from '../theme.js';

export default class ErrorBoundary extends React.Component {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[Experimental ErrorBoundary]', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      const { fallback } = this.props;
      if (typeof fallback === 'function') {
        return fallback(this.state.error);
      }
      const err = this.state.error;
      const raw = err?.message ?? (typeof err === 'string' ? err : err?.toString?.() ?? String(err ?? ''));
      const displayMsg = (typeof raw === 'string' && raw && raw !== '[object Object]')
        ? raw
        : 'An unexpected error occurred. Try refreshing the page.';

      return (
        <div style={{
          padding: 24, margin: 16, borderRadius: 8, border: `1px solid ${colors.border}`,
          background: 'rgba(239,68,68,0.08)', color: colors.textSecondary, fontSize: 13,
        }}>
          <div style={{ fontWeight: 600, color: colors.textPrimary, marginBottom: 8 }}>Something went wrong</div>
          <pre style={{ marginBottom: 12, fontFamily: 'monospace', fontSize: 11, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {displayMsg}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{ padding: '6px 12px', borderRadius: 6, background: colors.accent, color: '#fff', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
