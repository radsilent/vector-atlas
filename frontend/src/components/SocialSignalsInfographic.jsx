/**
 * Social Signals Infographic — query flowing into the knowledge graph of the social network.
 * Conceptual diagram: search/query → knowledge graph → social graph with people.
 */
import React from 'react';
import { colors, fonts } from '../theme.js';

export default function SocialSignalsInfographic() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 48,
        minHeight: 420,
        background: `linear-gradient(180deg, ${colors.surface} 0%, ${colors.bg} 100%)`,
        borderRadius: 12,
        border: `1px solid ${colors.border}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 24,
          maxWidth: 640,
        }}
      >
        {/* Query input */}
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: colors.textMuted,
              textTransform: 'uppercase',
              letterSpacing: 1,
              marginBottom: 8,
            }}
          >
            Query
          </div>
          <div
            style={{
              padding: '14px 24px',
              background: colors.surfaceElevated,
              border: `2px solid ${colors.primary}`,
              borderRadius: 8,
              color: colors.textPrimary,
              fontSize: 15,
              fontFamily: fonts.sans,
            }}
          >
            Search keywords, topics, locations…
          </div>
        </div>

        {/* Flow arrow */}
        <svg width={24} height={40} viewBox="0 0 24 40" fill="none">
          <path
            d="M12 0v32m0 8l-6-6m6 6l6-6"
            stroke={colors.primary}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Knowledge graph label */}
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: colors.textMuted,
              textTransform: 'uppercase',
              letterSpacing: 1,
              marginBottom: 12,
            }}
          >
            Knowledge graph of the social network
          </div>

          {/* Social graph: people as nodes, connections as edges */}
          <svg
            width={480}
            height={220}
            viewBox="0 0 480 220"
            style={{ overflow: 'visible' }}
          >
            {/* Edges (connections between people) */}
            <g stroke={colors.border} strokeWidth={1.5} opacity={0.7}>
              <line x1={120} y1={110} x2={200} y2={80} />
              <line x1={120} y1={110} x2={200} y2={140} />
              <line x1={200} y1={80} x2={280} y2={60} />
              <line x1={200} y1={80} x2={280} y2={110} />
              <line x1={200} y1={140} x2={280} y2={110} />
              <line x1={200} y1={140} x2={280} y2={160} />
              <line x1={280} y1={60} x2={360} y2={50} />
              <line x1={280} y1={60} x2={360} y2={90} />
              <line x1={280} y1={110} x2={360} y2={90} />
              <line x1={280} y1={110} x2={360} y2={130} />
              <line x1={280} y1={160} x2={360} y2={130} />
              <line x1={280} y1={160} x2={360} y2={170} />
              <line x1={360} y1={50} x2={400} y2={110} />
              <line x1={360} y1={90} x2={400} y2={110} />
              <line x1={360} y1={130} x2={400} y2={110} />
              <line x1={360} y1={170} x2={400} y2={110} />
            </g>

            {/* People nodes (circles with person icon) */}
            {[
              { cx: 120, cy: 110, label: 'User' },
              { cx: 200, cy: 80, label: '' },
              { cx: 200, cy: 140, label: '' },
              { cx: 280, cy: 60, label: '' },
              { cx: 280, cy: 110, label: '' },
              { cx: 280, cy: 160, label: '' },
              { cx: 360, cy: 50, label: '' },
              { cx: 360, cy: 90, label: '' },
              { cx: 360, cy: 130, label: '' },
              { cx: 360, cy: 170, label: '' },
              { cx: 400, cy: 110, label: 'Output' },
            ].map((node, i) => (
              <g key={i}>
                <circle
                  cx={node.cx}
                  cy={node.cy}
                  r={node.label ? 18 : 14}
                  fill={node.label === 'Output' ? colors.primary : colors.surfaceElevated}
                  stroke={node.label ? colors.primary : colors.border}
                  strokeWidth={node.label ? 2 : 1}
                />
                {/* Simple person silhouette */}
                <circle
                  cx={node.cx}
                  cy={node.cy - 4}
                  r={4}
                  fill={node.label === 'Output' ? colors.textPrimary : colors.textMuted}
                />
                <path
                  d={`M ${node.cx - 6} ${node.cy + 2} Q ${node.cx} ${node.cy + 10} ${node.cx + 6} ${node.cy + 2}`}
                  fill="none"
                  stroke={node.label === 'Output' ? colors.textPrimary : colors.textMuted}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                {node.label && (
                  <text
                    x={node.cx}
                    y={node.cy + (node.label === 'Output' ? 36 : 32)}
                    textAnchor="middle"
                    fill={colors.textMuted}
                    fontSize={10}
                    fontWeight={600}
                  >
                    {node.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>

        {/* Caption */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            maxWidth: 520,
            textAlign: 'left',
          }}
        >
          <p
            style={{
              fontSize: 13,
              color: colors.textSecondary,
              lineHeight: 1.5,
              margin: 0,
            }}
          >
            We are building a <strong>unified data format</strong> across platforms. Events and posts are normalized into a single canonical schema (id, source, type, locale, geometry, time, content) so one query surface works everywhere.
          </p>
          <p
            style={{
              fontSize: 13,
              color: colors.textSecondary,
              lineHeight: 1.5,
              margin: 0,
            }}
          >
            Data is <strong>queried by function</strong> (search, regions, trending) and keyed by <strong>locale</strong>. Locale maps to <strong>disruption regions</strong>: platform-specific geo (place_id, bounding_box, point) is resolved into a unified locale (ISO 3166-1 / UN M.49 or custom polygons for GDACS affected areas and ACLED admin regions), so signals align with the same disruption footprints used elsewhere in the engine.
          </p>
          <p
            style={{
              fontSize: 12,
              color: colors.textMuted,
              lineHeight: 1.5,
              margin: 0,
            }}
          >
            Queries flow into the social graph. People and connections form the knowledge graph — signals propagate through the network to surface relevant intelligence.
          </p>
        </div>
      </div>
    </div>
  );
}
