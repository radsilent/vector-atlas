/**
 * Social Signals Intelligence — knowledge graph of social networks queried by location.
 * Preview with infographic + panels (Sources, Search, Explore by region).
 */
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useIsMobile } from '../useIsMobile.js';
import { colors, spacing, radii, fonts } from '../theme.js';
import {
  fetchSocialSignalsQuery,
  fetchSocialSignalsRegions,
  fetchSocialSignalsTrending,
} from '../api/socialSignals.js';
import Section from '../components/Section.jsx';
import Input from '../components/primitives/Input.jsx';
import Button from '../components/primitives/Button.jsx';
import SocialSignalsInfographic from '../components/SocialSignalsInfographic.jsx';

const EVENT_TYPES = [
  { id: 'all', label: 'All events' },
  { id: 'conflict', label: 'Conflict' },
  { id: 'disaster', label: 'Disaster' },
  { id: 'protest', label: 'Protest' },
  { id: 'infrastructure', label: 'Infrastructure' },
  { id: 'news', label: 'News' },
];

const TIME_RANGES = [
  { id: '24h', label: 'Last 24h' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
];

// Twitter/X suppressed — not rolling out yet
const SOURCES_BASE = [
  { id: 'all', label: 'All sources', alwaysAvailable: true, description: 'News, events, conflicts, disruptions' },
  { id: 'news', label: 'News (RSS)', alwaysAvailable: true, description: 'Tech, world, security headlines' },
  // { id: 'twitter', label: 'Twitter / X', alwaysAvailable: false, description: 'Geo-tagged posts (X API Basic tier)' },
  { id: 'mastodon', label: 'Mastodon', alwaysAvailable: false, description: 'API required' },
  { id: 'reddit', label: 'Reddit', alwaysAvailable: false, description: 'API required' },
  { id: 'bluesky', label: 'Bluesky', alwaysAvailable: false, description: 'API required' },
];

const selectStyle = {
  padding: '10px 12px',
  fontSize: 12,
  background: colors.surfaceAlt,
  border: `1px solid ${colors.border}`,
  borderRadius: radii.sm,
  color: colors.textPrimary,
};

function formatCoord(lat, lon) {
  if (lat == null || lon == null) return '';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lon).toFixed(1)}°${ew}`;
}

export default function SocialSignalIntelligencePage() {
  const isMobile = useIsMobile();
  const [searchQuery, setSearchQuery] = useState('');
  const [eventType, setEventType] = useState('all');
  const [timeRange, setTimeRange] = useState('24h');
  const [selectedSources, setSelectedSources] = useState(['all']);
  const [trendingEvents, setTrendingEvents] = useState([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [regions, setRegions] = useState([]);
  const [regionsLoading, setRegionsLoading] = useState(true);
  const [regionsError, setRegionsError] = useState(null);
  const [results, setResults] = useState([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState(null);
  const [selectedRegion, setSelectedRegion] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [sourcesAvailable, setSourcesAvailable] = useState(['news', 'events', 'conflict', 'disruptions']);

  const SOURCES = useMemo(
    () =>
      SOURCES_BASE.map((s) => ({
        ...s,
        available: s.alwaysAvailable || sourcesAvailable.includes(s.id),
      })),
    [sourcesAvailable]
  );

  const toggleSource = useCallback((id) => {
    setSelectedSources((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }, []);

  const effectiveSources = useMemo(
    () => {
      const avail = (id) => SOURCES_BASE.find((s) => s.id === id)?.alwaysAvailable || sourcesAvailable.includes(id);
      const s = selectedSources.filter(avail);
      if (s.length === 0) return ['all'];
      if (s.includes('all')) return [];
      return s;
    },
    [selectedSources, sourcesAvailable]
  );

  const loadTrending = useCallback(async () => {
    setTrendingLoading(true);
    try {
      const data = await fetchSocialSignalsTrending({ sources: effectiveSources, timeRange, limit: 15 });
      setTrendingEvents(data?.events ?? []);
      setLastUpdated(new Date());
      if (Array.isArray(data?.sourcesAvailable)) setSourcesAvailable(data.sourcesAvailable);
    } catch {
      setTrendingEvents([]);
    } finally {
      setTrendingLoading(false);
    }
  }, [effectiveSources, timeRange]);

  const loadRegions = useCallback(async () => {
    setRegionsLoading(true);
    setRegionsError(null);
    try {
      const data = await fetchSocialSignalsRegions({
        sources: effectiveSources,
        timeRange: '24h',
        limit: 20,
      });
      setRegions(data?.regions ?? []);
      if (Array.isArray(data?.sourcesAvailable)) setSourcesAvailable(data.sourcesAvailable);
    } catch (err) {
      setRegionsError(err?.message ?? 'Failed to load regions');
      setRegions([]);
    } finally {
      setRegionsLoading(false);
    }
  }, [effectiveSources]);

  useEffect(() => { loadTrending(); }, [loadTrending]);
  useEffect(() => { loadRegions(); }, [loadRegions]);

  const handleSearch = useCallback(async () => {
    setHasSearched(true);
    setResultsLoading(true);
    setResultsError(null);
    try {
      const data = await fetchSocialSignalsQuery({
        keywords: searchQuery.trim() || undefined,
        eventType: eventType === 'all' ? undefined : eventType,
        sources: effectiveSources,
        timeRange,
        limit: 100,
      });
      setResults(data?.events ?? []);
      setLastUpdated(new Date());
    } catch (err) {
      setResultsError(err?.message ?? 'Search failed');
      setResults([]);
    } finally {
      setResultsLoading(false);
    }
  }, [searchQuery, eventType, effectiveSources, timeRange]);

  const handleRegionClick = useCallback(
    (region) => {
      setSelectedRegion(region);
      if (region?.bbox) {
        setSearchQuery('');
        setResultsLoading(true);
        setResultsError(null);
        fetchSocialSignalsQuery({ bbox: region.bbox, sources: effectiveSources, timeRange, limit: 100 })
          .then((data) => {
            setResults(data?.events ?? []);
            setHasSearched(true);
            setLastUpdated(new Date());
          })
          .catch(() => setResults([]))
          .finally(() => setResultsLoading(false));
      }
    },
    [effectiveSources, timeRange]
  );

  const clearRegion = useCallback(() => {
    setSelectedRegion(null);
    setResults([]);
    setHasSearched(false);
  }, []);

  const layout = {
    display: 'flex',
    flexDirection: isMobile ? 'column' : 'row',
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    height: '100%',
  };

  const sidebarStyle = {
    flexShrink: 0,
    width: isMobile ? '100%' : 340,
    minWidth: isMobile ? undefined : 300,
    overflowY: 'auto',
    borderRight: isMobile ? 'none' : `1px solid ${colors.border}`,
    padding: spacing[4],
    display: 'flex',
    flexDirection: 'column',
    gap: spacing[4],
    background: colors.surface,
  };

  return (
    <div style={{ ...layout, background: colors.bg, fontFamily: fonts.sans }}>
      <aside style={sidebarStyle} role="complementary" aria-label="Filters and sources">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary, margin: 0 }}>
              Social Signals Intelligence
            </h2>
            {lastUpdated && (
              <span
                style={{ fontSize: 10, color: colors.pass, fontWeight: 600, padding: '2px 6px', background: colors.passBg, borderRadius: radii.sm }}
                title={lastUpdated.toLocaleString()}
              >
                Live
              </span>
            )}
          </div>
          <p style={{ fontSize: 12, color: colors.textMuted, margin: 0 }}>
            Building a unified data format across platforms (X, Mastodon, Reddit, Bluesky, RSS, ACLED, GDACS). Queried by function; locale maps to disruption regions. Map view coming soon.
          </p>
        </div>

        <Section title="Sources" defaultOpen>
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
            {SOURCES.map((s) => (
              <label
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: spacing[2],
                  cursor: s.available ? 'pointer' : 'not-allowed',
                  opacity: s.available ? 1 : 0.6,
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedSources.includes(s.id)}
                  onChange={() => s.available && toggleSource(s.id)}
                  disabled={!s.available}
                  aria-label={`Include ${s.label}`}
                />
                <div>
                  <span style={{ fontSize: 13, color: colors.textPrimary }}>{s.label}</span>
                  <div style={{ fontSize: 10, color: colors.textMuted }}>{s.description}</div>
                </div>
              </label>
            ))}
          </div>
        </Section>

        <Section title="Search" defaultOpen>
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
            <Input
              type="search"
              placeholder="Keywords (e.g. protest, outage, earthquake)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              aria-label="Search keywords"
            />
            <div style={{ display: 'flex', gap: spacing[2], flexWrap: 'wrap' }}>
              <select value={eventType} onChange={(e) => setEventType(e.target.value)} style={{ ...selectStyle, flex: 1, minWidth: 100 }} aria-label="Event type">
                {EVENT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <select value={timeRange} onChange={(e) => setTimeRange(e.target.value)} style={{ ...selectStyle, flex: 1, minWidth: 90 }} aria-label="Time range">
                {TIME_RANGES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <Button onClick={handleSearch} disabled={resultsLoading}>
              {resultsLoading ? 'Searching…' : 'Search'}
            </Button>
          </div>
        </Section>

        <Section title="Explore by region" defaultOpen>
          {selectedRegion && (
            <div style={{ marginBottom: spacing[2], padding: spacing[2], background: colors.primaryMuted, borderRadius: radii.sm, border: `1px solid ${colors.primary}44` }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Selected region</div>
              <div style={{ fontSize: 11, color: colors.textSecondary, marginBottom: 8 }}>
                {formatCoord(selectedRegion.centroid?.[1], selectedRegion.centroid?.[0]) || selectedRegion.label}
              </div>
              <Button onClick={clearRegion} variant="secondary" size="sm">Clear & show global</Button>
            </div>
          )}
          {regionsLoading ? (
            <div style={{ padding: 12, textAlign: 'center', color: colors.textMuted, fontSize: 12 }}>Loading…</div>
          ) : regionsError ? (
            <div style={{ padding: 12, color: colors.fail, fontSize: 12 }}>{regionsError}</div>
          ) : regions.length === 0 ? (
            <div style={{ padding: 12, color: colors.textMuted, fontSize: 12 }}>No regions with activity. Enable News and try a broader time range.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
              {regions.map((r) => {
                const [lon, lat] = r.centroid ?? [];
                const isSelected = selectedRegion?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleRegionClick(r)}
                    style={{
                      textAlign: 'left',
                      padding: spacing[3],
                      background: isSelected ? colors.primaryMuted : colors.surfaceAlt,
                      border: `1px solid ${isSelected ? colors.primary : colors.border}`,
                      borderRadius: radii.sm,
                      color: colors.textPrimary,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 2 }}>{r.activityCount} events</div>
                    <div style={{ fontSize: 11, color: colors.textMuted }}>{formatCoord(lat, lon)} · {r.eventTypes?.join(', ') || '—'}</div>
                  </button>
                );
              })}
            </div>
          )}
        </Section>
      </aside>

      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'auto' }} role="main">
        <div style={{ flex: 1, padding: spacing[4], display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <SocialSignalsInfographic />
        </div>

        <div style={{ flexShrink: 0, padding: spacing[4], borderTop: `1px solid ${colors.border}`, background: colors.surface, display: 'flex', flexDirection: 'column', gap: spacing[4] }}>
          <Section title="Top trending events" defaultOpen>
            {trendingLoading ? (
              <div style={{ padding: 24, textAlign: 'center', color: colors.textMuted, fontSize: 13 }}>Loading trending…</div>
            ) : trendingEvents.length === 0 ? (
              <div style={{ padding: 24, color: colors.textMuted, fontSize: 13 }}>No trending events. Enable News in Sources.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
                {trendingEvents.map((e, i) => (
                  <a
                    key={e.id ?? i}
                    href={e.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'block', padding: spacing[3], background: colors.surfaceAlt, border: `1px solid ${colors.border}`, borderRadius: radii.sm, color: colors.textPrimary, textDecoration: 'none' }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{(e.title || e.label || 'Untitled').slice(0, 120)}{(e.title || e.label || '').length > 120 ? '…' : ''}</div>
                    <div style={{ fontSize: 11, color: colors.textMuted }}>{e.source} · {e.eventType} · {e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</div>
                  </a>
                ))}
              </div>
            )}
          </Section>

          <Section title={hasSearched ? `Search results (${results.length})` : 'Search or select a region'} defaultOpen>
            {resultsLoading && <div style={{ padding: 24, textAlign: 'center', color: colors.textMuted, fontSize: 13 }}>Loading…</div>}
            {!resultsLoading && resultsError && <div style={{ padding: 16, color: colors.fail, fontSize: 13 }}>{resultsError}</div>}
            {!resultsLoading && !resultsError && hasSearched && results.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: colors.textMuted, fontSize: 13 }}>No events match your search.</div>}
            {!resultsLoading && !resultsError && results.length > 0 && (
              <div style={{ overflow: 'auto', maxHeight: 300 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '10px 12px', textAlign: 'left', color: colors.textMuted, fontWeight: 600, borderBottom: `1px solid ${colors.border}` }}>Event</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', color: colors.textMuted, fontWeight: 600, borderBottom: `1px solid ${colors.border}` }}>Type</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', color: colors.textMuted, fontWeight: 600, borderBottom: `1px solid ${colors.border}` }}>Source</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', color: colors.textMuted, fontWeight: 600, borderBottom: `1px solid ${colors.border}` }}>When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((e, i) => (
                      <tr key={`${e.id ?? 'ev'}-${i}`} style={{ borderBottom: `1px solid ${colors.border}` }}>
                        <td style={{ padding: '10px 12px', color: colors.textPrimary }}>
                          <a href={e.link} target="_blank" rel="noopener noreferrer" style={{ color: colors.primary, textDecoration: 'none' }}>
                            {(e.title || e.label || 'Untitled').slice(0, 80)}{(e.title || e.label || '').length > 80 ? '…' : ''}
                          </a>
                        </td>
                        <td style={{ padding: '10px 12px', color: colors.textSecondary }}>{e.eventType || e.kind || '—'}</td>
                        <td style={{ padding: '10px 12px', color: colors.textSecondary }}>{e.source || '—'}</td>
                        <td style={{ padding: '10px 12px', color: colors.textMuted, whiteSpace: 'nowrap' }}>{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!hasSearched && !resultsLoading && <div style={{ padding: 24, color: colors.textMuted, fontSize: 13 }}>Use the search bar or click a region above to see results.</div>}
          </Section>
        </div>
      </main>
    </div>
  );
}
