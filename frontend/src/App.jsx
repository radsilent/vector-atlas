/**
 * Vector Atlas: tariff tracking for trucking and logistics.
 * The 3D globe is the home screen. The older OSINT pages (mobility, conflict map, data
 * explorer, social signals) are still in src/pages but no longer in the navigation.
 */
import React, { lazy, Suspense, useEffect, useState } from 'react';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { useIsMobile } from './useIsMobile.js';
import { colors, fonts, touchTarget } from './theme.js';
import TariffLookup from './pages/TariffLookup.jsx';

// After a deploy, an open tab may ask for a chunk that no longer exists; reload once to get the new build.
function lazyPage(load) {
  return lazy(() => load().catch((e) => {
    if (!sessionStorage.getItem('va.chunkReload')) { sessionStorage.setItem('va.chunkReload', '1'); window.location.reload(); return new Promise(() => {}); }
    throw e;
  }).then((m) => { sessionStorage.removeItem('va.chunkReload'); return m; }));
}
const TradeGlobe = lazyPage(() => import('./pages/TradeGlobe.jsx'));
const TariffAlerts = lazyPage(() => import('./pages/TariffAlerts.jsx'));
const LandedCost = lazyPage(() => import('./pages/LandedCost.jsx'));
const BorderLanes = lazyPage(() => import('./pages/BorderLanes.jsx'));
const Pipelines = lazyPage(() => import('./pages/Pipelines.jsx'));
const TradeGraph = lazyPage(() => import('./pages/TradeGraph.jsx'));
const UserGuide = lazyPage(() => import('./pages/UserGuide.jsx'));
const FreightHubs = lazyPage(() => import('./pages/FreightHubs.jsx'));

const TABS = [
  { id: 'globe', label: 'World view', short: 'Globe' },
  { id: 'lookup', label: 'Tariff lookup', short: 'Lookup' },
  { id: 'alerts', label: 'Tariff alerts', short: 'Alerts' },
  { id: 'cost', label: 'Landed cost', short: 'Cost' },
  { id: 'lanes', label: 'Border lanes', short: 'Lanes' },
  { id: 'hubs', label: 'Freight hubs', short: 'Hubs' },
  { id: 'pipelines', label: 'Pipelines', short: 'Data' },
  { id: 'graph', label: 'Trade graph', short: 'Graph' },
  { id: 'guide', label: 'User guide', short: 'Guide' },
];

const tabStyle = (isActive, isMobile) => ({
  fontSize: isMobile ? 13 : 13,
  fontWeight: 500,
  color: isActive ? colors.primary : colors.textSecondary,
  padding: isMobile ? '10px 8px' : '10px 16px',
  minHeight: touchTarget.minHeight,
  borderRadius: 6,
  background: isActive ? colors.primaryMuted : 'transparent',
  border: 'none',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
});

const fallback = (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, gap: 12, padding: 24 }}>
    <div style={{ width: 24, height: 24, border: `2px solid ${colors.border}`, borderTopColor: colors.primary, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} aria-hidden />
  </div>
);

function tabFromHash() {
  const h = window.location.hash.replace('#', '');
  return TABS.some((t) => t.id === h) ? h : 'globe';
}

export default function App() {
  const [activeTab, setActiveTab] = useState(tabFromHash);
  const [costCode, setCostCode] = useState('');
  const [hubFocus, setHubFocus] = useState(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    const label = TABS.find((t) => t.id === activeTab)?.label;
    document.title = `${label} · Vector Atlas`;
    if (window.location.hash !== `#${activeTab}`) window.history.replaceState(null, '', `#${activeTab}`);
  }, [activeTab]);

  useEffect(() => {
    const on = () => setActiveTab(tabFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const openCost = (hts) => { setCostCode(hts); setActiveTab('cost'); };

  const tabs = TABS.map((t) => (
    <button
      key={t.id}
      type="button"
      onClick={() => setActiveTab(t.id)}
      style={{ ...tabStyle(activeTab === t.id, isMobile), ...(isMobile ? { flex: 1 } : null) }}
      aria-current={activeTab === t.id ? 'page' : undefined}
    >
      {isMobile ? t.short : t.label}
    </button>
  ));

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: colors.bg, color: colors.textPrimary, fontFamily: fonts.sans, overflow: 'hidden' }}>
      <nav style={{ flexShrink: 0, minHeight: isMobile ? 48 : 44, display: 'flex', alignItems: 'center', gap: 4, padding: isMobile ? '0 12px' : '0 14px', borderBottom: `1px solid ${colors.border}`, background: colors.surface, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 800, fontSize: 14, letterSpacing: 0.4, marginRight: 12 }}>Vector Atlas</span>
        {!isMobile && <span style={{ fontSize: 11, color: colors.textMuted, marginRight: 16 }}>Tariff tracking for trucking and logistics</span>}
        {!isMobile && tabs}
      </nav>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingBottom: isMobile ? 'calc(56px + env(safe-area-inset-bottom))' : 0 }}>
        <ErrorBoundary>
          <Suspense fallback={fallback}>
            {activeTab === 'globe' && <TradeGlobe onOpen={setActiveTab} focus={hubFocus} />}
            {activeTab === 'hubs' && <FreightHubs onShow={(l) => { setHubFocus({ ...l, at: Date.now() }); setActiveTab('globe'); }} />}
            {activeTab === 'lookup' && <TariffLookup onCost={openCost} />}
            {activeTab === 'alerts' && <TariffAlerts />}
            {activeTab === 'cost' && <LandedCost key={costCode} initialCode={costCode} />}
            {activeTab === 'lanes' && <BorderLanes />}
            {activeTab === 'pipelines' && <Pipelines onOpenGraph={() => setActiveTab('graph')} />}
            {activeTab === 'graph' && <TradeGraph onOpenPipelines={() => setActiveTab('pipelines')} />}
            {activeTab === 'guide' && <UserGuide onOpen={setActiveTab} />}
          </Suspense>
        </ErrorBoundary>
      </div>

      {isMobile && (
        <nav aria-label="Primary navigation" style={{ position: 'fixed', bottom: 0, left: 0, right: 0, height: 'calc(56px + env(safe-area-inset-bottom))', display: 'flex', alignItems: 'center', background: colors.surface, borderTop: `1px solid ${colors.border}`, paddingBottom: 'env(safe-area-inset-bottom)', zIndex: 1000 }}>
          {tabs}
        </nav>
      )}
    </div>
  );
}
