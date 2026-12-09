/**
 * Convert conflict point features into polygon regions for map overlays.
 * Matches the hull/buffer behavior used in the main v2 web map so sparse
 * countries still show a visible conflict area.
 */
export function conflictPointsToRegions(conflictGeoJSON) {
  const features = conflictGeoJSON?.features || [];
  if (!features.length) return { type: 'FeatureCollection', features: [] };

  const byCountry = new Map();
  for (const feature of features) {
    if (feature?.geometry?.type !== 'Point' || !Array.isArray(feature.geometry.coordinates)) continue;
    const country = feature?.properties?.country || 'Unknown';
    if (!byCountry.has(country)) byCountry.set(country, []);
    byCountry.get(country).push(feature.geometry.coordinates);
  }

  return {
    type: 'FeatureCollection',
    features: Array.from(byCountry.entries())
      .map(([country, coords]) => {
        const ring = coords.length >= 3
          ? buildClosedHull(coords)
          : coordsToBufferRing(coords);
        if (!ring || ring.length < 4) return null;
        return {
          type: 'Feature',
          id: `conflict-region-${country.replace(/\s+/g, '-')}`,
          geometry: { type: 'Polygon', coordinates: [ring] },
          properties: {
            country,
            eventCount: coords.length,
          },
        };
      })
      .filter(Boolean),
  };
}

function buildClosedHull(points) {
  const hull = convexHull(points);
  if (!hull || hull.length < 3) return null;
  return [...hull, hull[0]];
}

function coordsToBufferRing(coords) {
  if (!coords.length) return null;
  const [lon, lat] = coords.length === 1
    ? coords[0]
    : [
      (coords[0][0] + coords[1][0]) / 2,
      (coords[0][1] + coords[1][1]) / 2,
    ];
  const radiusDeg = coords.length === 1
    ? 0.8
    : Math.max(
      0.6,
      (Math.hypot(coords[1][0] - coords[0][0], coords[1][1] - coords[0][1]) / 2) + 0.3,
    );

  const ring = [];
  const steps = 24;
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * 2 * Math.PI;
    ring.push([
      lon + ((radiusDeg * Math.cos(angle)) / Math.cos((lat * Math.PI) / 180)),
      lat + (radiusDeg * Math.sin(angle)),
    ]);
  }
  return ring;
}

function convexHull(points) {
  if (points.length < 3) return null;
  const pts = points.map(([x, y]) => ({ x, y }));

  let start = 0;
  for (let i = 1; i < pts.length; i += 1) {
    if (pts[i].y < pts[start].y || (pts[i].y === pts[start].y && pts[i].x < pts[start].x)) {
      start = i;
    }
  }

  const pivot = pts[start];
  const rest = pts
    .filter((_, index) => index !== start)
    .map((point) => ({
      ...point,
      angle: Math.atan2(point.y - pivot.y, point.x - pivot.x),
      dist: ((point.x - pivot.x) ** 2) + ((point.y - pivot.y) ** 2),
    }))
    .sort((a, b) => {
      if (Math.abs(a.angle - b.angle) < 1e-9) return a.dist - b.dist;
      return a.angle - b.angle;
    });

  const stack = [{ x: pivot.x, y: pivot.y }, { x: rest[0].x, y: rest[0].y }];
  for (let i = 1; i < rest.length; i += 1) {
    const point = { x: rest[i].x, y: rest[i].y };
    while (stack.length >= 2 && cross(stack[stack.length - 2], stack[stack.length - 1], point) <= 0) {
      stack.pop();
    }
    stack.push(point);
  }

  return stack.map((point) => [point.x, point.y]);
}

function cross(origin, a, b) {
  return ((a.x - origin.x) * (b.y - origin.y)) - ((a.y - origin.y) * (b.x - origin.x));
}
