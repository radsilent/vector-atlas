/**
 * Notification Connections — route OSINT events to external tools via webhooks and connectors.
 * Coming soon.
 */
import React from 'react';
import { useIsMobile } from '../useIsMobile.js';
import { colors, spacing, radii, fonts } from '../theme.js';

/** Diagram: event-driven pipeline from triggers to external delivery. */
function ConnectionFlowDiagram() {
  const w = 520;
  const h = 180;
  const col1 = 100;
  const col2 = 260;
  const col3 = 420;
  const midY = h / 2;

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} style={{ maxWidth: w, overflow: 'visible' }} aria-hidden>
      <defs>
        <marker id="arrow-conn" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0 0 L8 4 L0 8 Z" fill={colors.textMuted} />
        </marker>
        <linearGradient id="boxGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={colors.surfaceElevated} />
          <stop offset="100%" stopColor={colors.surface} />
        </linearGradient>
      </defs>
      {/* Triggers */}
      <rect x={20} y={midY - 28} width={col1 - 30} height={56} rx={6} fill="url(#boxGrad)" stroke={colors.border} strokeWidth={1} />
      <text x={col1 / 2 + 5} y={midY - 6} textAnchor="middle" fill={colors.textPrimary} fontSize={11} fontWeight={600}>Triggers</text>
      <text x={col1 / 2 + 5} y={midY + 10} textAnchor="middle" fill={colors.textMuted} fontSize={10}>Events · Alerts</text>
      <line x1={col1} y1={midY} x2={col2 - 60} y2={midY} stroke={colors.border} strokeWidth={1} markerEnd="url(#arrow-conn)" />
      {/* Workflow engine */}
      <rect x={col2 - 70} y={midY - 32} width={140} height={64} rx={6} fill="url(#boxGrad)" stroke={colors.primary} strokeWidth={1.5} />
      <text x={col2} y={midY - 10} textAnchor="middle" fill={colors.textPrimary} fontSize={11} fontWeight={600}>Workflow</text>
      <text x={col2} y={midY + 6} textAnchor="middle" fill={colors.textMuted} fontSize={10}>Route · Transform</text>
      <line x1={col2 + 70} y1={midY} x2={col3 - 55} y2={midY} stroke={colors.border} strokeWidth={1} markerEnd="url(#arrow-conn)" />
      {/* Connectors */}
      <rect x={col3 - 55} y={midY - 28} width={110} height={56} rx={6} fill="url(#boxGrad)" stroke={colors.border} strokeWidth={1} />
      <text x={col3} y={midY - 8} textAnchor="middle" fill={colors.textPrimary} fontSize={11} fontWeight={600}>Connectors</text>
      <text x={col3} y={midY + 8} textAnchor="middle" fill={colors.textMuted} fontSize={10}>Slack · Email · Webhook</text>
    </svg>
  );
}

export default function NotificationConnectionsPage() {
  const isMobile = useIsMobile();

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: spacing[5],
        background: colors.bg,
        fontFamily: fonts.sans,
        overflow: 'auto',
      }}
    >
      <div
        style={{
          maxWidth: 560,
          width: '100%',
          padding: spacing[5],
          background: colors.surface,
          border: `1px solid ${colors.border}`,
          borderRadius: radii.lg,
          boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
        }}
      >
        <h2 style={{ fontSize: isMobile ? 22 : 26, fontWeight: 700, color: colors.primary, margin: '0 0 16px', textAlign: 'center' }}>
          Notification Connections
        </h2>
        <p style={{ fontSize: 14, color: colors.textSecondary, lineHeight: 1.6, margin: '0 0 24px', textAlign: 'center' }}>
          Connect OSINT events and alerts to external systems via an event-driven pipeline: triggers emit payloads, a workflow layer routes and transforms them, and connectors deliver to Slack, email, or custom webhooks.
        </p>
        <div style={{ marginBottom: 24, overflow: 'visible' }}>
          <ConnectionFlowDiagram />
        </div>
        <p style={{ fontSize: 13, color: colors.textMuted, margin: 0, textAlign: 'center' }}>
          This feature is currently in development.
        </p>
      </div>
    </div>
  );
}
