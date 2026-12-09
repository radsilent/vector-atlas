/**
 * MapPopup — formatted popup for clicked map entities.
 * Displays structured attribute data, no raw JSON.
 */
import React from 'react';
import { colors, radii, fonts } from '../theme.js';

function formatValue(val) {
  if (val == null || val === '') return '—';
  if (typeof val === 'number' && !Number.isInteger(val)) return val.toFixed(2);
  return String(val);
}

function AttributeRow({ label, value }) {
  const v = formatValue(value);
  if (v === '—') return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 11, marginTop: 4 }}>
      <span style={{ color: colors.textMuted, flexShrink: 0 }}>{label}</span>
      <span style={{ color: colors.textPrimary, textAlign: 'right', wordBreak: 'break-word' }}>{v}</span>
    </div>
  );
}

export default function MapPopup({ entity, position, onClose, onFlyTo }) {
  if (!entity) return null;

  const { type, data, layerLabel } = entity;

  const handleFlyTo = () => {
    const pos = entity.position;
    if (pos?.longitude != null && pos?.latitude != null) {
      onFlyTo?.(pos.longitude, pos.latitude);
    }
    onClose?.();
  };

  return (
    <div
      role="dialog"
      aria-label="Entity details"
      style={{
        position: 'absolute',
        left: position?.x ?? 16,
        top: position?.y ?? 16,
        minWidth: 220,
        maxWidth: 320,
        padding: 12,
        borderRadius: radii.md,
        background: colors.surface,
        border: `1px solid ${colors.border}`,
        boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
        zIndex: 1000,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>
            {data?.label || data?.title || data?.properties?.label || data?.properties?.title || 'Untitled'}
          </div>
          <div style={{ fontSize: 10, color: colors.textMuted, marginTop: 2 }}>{layerLabel}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close popup"
          style={{
            background: 'none',
            border: 'none',
            color: colors.textMuted,
            cursor: 'pointer',
            fontSize: 14,
            padding: '0 4px',
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>

      <div style={{ fontSize: 11, color: colors.textSecondary }}>
        {type === 'node' && (
          <>
            <AttributeRow label="Kind" value={data?.kind} />
            <AttributeRow label="Country" value={data?.country} />
            <AttributeRow label="ID" value={data?.id} />
          </>
        )}
        {type === 'event' && (
          <>
            <AttributeRow label="Event type" value={data?.type || data?.properties?.type || 'Earthquake/Disaster'} />
            <AttributeRow label="Magnitude" value={data?.mag ?? data?.properties?.mag} />
            <AttributeRow label="Source" value={data?.source || data?.properties?.source} />
          </>
        )}
        {type === 'conflict' && (
          <>
            <AttributeRow label="Date" value={data?.event_date ?? data?.properties?.event_date} />
            <AttributeRow label="Country" value={data?.country || data?.properties?.country} />
            <AttributeRow label="Event type" value={data?.event_type || data?.properties?.event_type} />
            <AttributeRow label="Fatalities" value={data?.fatalities ?? data?.properties?.fatalities} />
            <AttributeRow label="Source" value={data?.source || data?.properties?.source || 'ACLED'} />
          </>
        )}
        {type === 'conflict-port' && (
          <>
            <AttributeRow label="Port" value={data?.port_label || data?.properties?.port_label} />
            <AttributeRow label="Distance from conflict" value={data?.distance_km != null ? `${data.distance_km} km` : (data?.properties?.distance_km != null ? `${data.properties.distance_km} km` : null)} />
            <AttributeRow label="Related conflicts" value={data?.related_conflict_count ?? data?.properties?.related_conflict_count} />
          </>
        )}
        {type === 'news' && (
          <>
            <AttributeRow label="Date" value={(data?.pubDate ?? data?.properties?.pubDate ?? data?.event_date ?? data?.properties?.event_date)
              ? new Date(data.pubDate || data.properties?.pubDate || data.event_date || data.properties?.event_date).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
              : null} />
            <AttributeRow label="Source" value={data?.source || data?.properties?.source} />
            <AttributeRow label="Title" value={data?.title ? String(data.title).slice(0, 100) : (data?.properties?.title ? String(data.properties.title).slice(0, 100) : null)} />
          </>
        )}
        {type === 'flight' && (
          <>
            <AttributeRow label="Callsign" value={data?.callsign || data?.properties?.callsign} />
            <AttributeRow label="Altitude" value={data?.geo_altitude != null ? `${data.geo_altitude} m` : (data?.properties?.geo_altitude != null ? `${data.properties.geo_altitude} m` : null)} />
            <AttributeRow label="Velocity" value={data?.velocity != null ? `${Math.round(data.velocity)} km/h` : (data?.properties?.velocity != null ? `${Math.round(data.properties.velocity)} km/h` : null)} />
          </>
        )}
        {type === 'vessel' && (
          <>
            <AttributeRow label="Ship" value={data?.shipname || data?.properties?.shipname} />
            <AttributeRow label="MMSI" value={data?.mmsi || data?.properties?.mmsi} />
            <AttributeRow label="Speed" value={data?.sog != null ? `${data.sog} kn` : (data?.properties?.sog != null ? `${data.properties.sog} kn` : null)} />
          </>
        )}
        {type === 'cable' && (
          <>
            <AttributeRow label="Cable" value={data?.name || data?.properties?.name || data?.id} />
            <AttributeRow label="Length" value={data?.length_km != null ? `${data.length_km} km` : (data?.properties?.length_km != null ? `${data.properties.length_km} km` : null)} />
          </>
        )}
        {type === 'ai' && (
          <>
            <AttributeRow label="Type" value={layerLabel} />
            <AttributeRow label="Location" value={data?.properties?.country || data?.properties?.location} />
          </>
        )}
      </div>

      {entity.position?.longitude != null && (
        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleFlyTo}
            style={{
              fontSize: 10,
              padding: '4px 10px',
              borderRadius: radii.sm,
              background: colors.accent,
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Fly to
          </button>
          <button
            type="button"
            onClick={() => {
              const { longitude, latitude } = entity.position;
              navigator.clipboard?.writeText(`${latitude.toFixed(6)}, ${longitude.toFixed(6)}`).catch(() => {});
            }}
            style={{
              fontSize: 10,
              padding: '4px 10px',
              borderRadius: radii.sm,
              background: colors.surfaceAlt,
              color: colors.textSecondary,
              border: `1px solid ${colors.border}`,
              cursor: 'pointer',
            }}
          >
            Copy coords
          </button>
        </div>
      )}
    </div>
  );
}
