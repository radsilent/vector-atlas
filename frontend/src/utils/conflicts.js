function hasPointGeometry(feature) {
  const lon = Number(feature?.geometry?.coordinates?.[0]);
  const lat = Number(feature?.geometry?.coordinates?.[1]);
  return Number.isFinite(lon) && Number.isFinite(lat);
}

export function isConflictLikeFeature(feature) {
  if (!hasPointGeometry(feature)) return false;
  const p = feature?.properties || {};
  const kind = String(p.kind || '').toLowerCase();
  const type = String(p.type || p.event_type || '').toLowerCase();
  const source = String(p.source || '').toLowerCase();
  const title = String(p.title || p.label || '').toLowerCase();

  if (kind.includes('conflict')) return true;
  if (type.includes('conflict') || type.includes('battle')) return true;
  if (source.includes('acled') || source.includes('ucdp')) return true;
  if (title.includes('conflict')) return true;
  return false;
}

export function normalizeConflictFeature(feature, fallbackSource = 'External') {
  const p = feature?.properties || {};
  const source = p.source || fallbackSource;
  const label = p.title || p.label || `Conflict (${source})`;
  return {
    ...feature,
    id: feature?.id ?? `${String(source).toLowerCase().replace(/\s+/g, '-')}-${feature?.geometry?.coordinates?.join('-')}`,
    properties: {
      ...p,
      kind: 'conflict',
      label,
      source,
      country: p.country || p.location || '',
      fatalities: p.fatalities ?? p.estimated_deaths ?? 0,
    },
  };
}

/**
 * Interleave conflict features by source so capped renders still include
 * minority sources in the first N points.
 */
export function interleaveConflictsBySource(features) {
  const buckets = new Map();
  for (const feature of features || []) {
    const sourceKey = String(feature?.properties?.source || 'Unknown');
    if (!buckets.has(sourceKey)) buckets.set(sourceKey, []);
    buckets.get(sourceKey).push(feature);
  }
  const keys = [...buckets.keys()].sort((a, b) => buckets.get(b).length - buckets.get(a).length);
  const out = [];
  let added = true;
  while (added) {
    added = false;
    for (const key of keys) {
      const arr = buckets.get(key);
      if (arr?.length) {
        out.push(arr.shift());
        added = true;
      }
    }
  }
  return out;
}
