/**
 * Curated RSS feed registry — World Monitor–style breadth.
 * Tier: 1 = highest credibility (wire services, major outlets), 2 = established, 3 = specialist, 4 = niche.
 * Used by both Cloudflare feed handler and Vite dev plugin (shared source of truth).
 */

export const SOURCE_TIERS = { tier1: 1, tier2: 2, tier3: 3, tier4: 4 };

export const CATEGORIES = [
  'infrastructure',
  'tech',
  'geopolitics',
  'defense',
  'mena',
  'energy',
  'cybersecurity',
  'shipping',
  'supplychain',
  'natural',
  'thinktanks',
  'finance',
  'science',
  'health',
  'climate',
];

/** @type {{ [k: string]: Array<{ url: string, name: string, category: string, tier?: number }> }} */
export const FEED_SOURCES = {
  infrastructure: [
    { url: 'https://www.cio.com/feed/', name: 'CIO', category: 'infrastructure', tier: 3 },
    { url: 'https://www.networkworld.com/feed/', name: 'Network World', category: 'infrastructure', tier: 2 },
    { url: 'https://www.fiercetelecom.com/rss/xml', name: 'Fierce Telecom', category: 'infrastructure', tier: 3 },
    { url: 'https://www.rcrwireless.com/feed/', name: 'RCR Wireless', category: 'infrastructure', tier: 3 },
  ],
  tech: [
    { url: 'https://techcrunch.com/feed/', name: 'TechCrunch', category: 'tech', tier: 1 },
    { url: 'https://feeds.arstechnica.com/arstechnica/index', name: 'Ars Technica', category: 'tech', tier: 1 },
    { url: 'https://www.wired.com/feed/rss', name: 'Wired', category: 'tech', tier: 1 },
    { url: 'https://www.technologyreview.com/feed/', name: 'MIT Tech Review', category: 'tech', tier: 1 },
    { url: 'https://www.cnet.com/rss/news/', name: 'CNET', category: 'tech', tier: 2 },
    { url: 'https://feeds.feedburner.com/Techcrunch', name: 'TechCrunch (alt)', category: 'tech', tier: 1 },
    { url: 'https://www.siliconrepublic.com/feed', name: 'Silicon Republic', category: 'tech', tier: 3 },
  ],
  geopolitics: [
    { url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml', name: 'NYT World', category: 'geopolitics', tier: 1 },
    { url: 'https://www.theguardian.com/world/rss', name: 'The Guardian World', category: 'geopolitics', tier: 1 },
    { url: 'https://feeds.bbci.co.uk/news/world/rss.xml', name: 'BBC News', category: 'geopolitics', tier: 1 },
    { url: 'https://feeds.skynews.com/feeds/rss/world.xml', name: 'Sky News', category: 'geopolitics', tier: 1 },
    { url: 'https://foreignpolicy.com/feed/', name: 'Foreign Policy', category: 'geopolitics', tier: 1 },
    { url: 'https://www.aljazeera.com/xml/rss/all.xml', name: 'Al Jazeera', category: 'geopolitics', tier: 1 },
    { url: 'https://www.euronews.com/rss?level=theme&name=news', name: 'Euronews', category: 'geopolitics', tier: 1 },
    { url: 'https://www.france24.com/en/rss', name: 'France 24', category: 'geopolitics', tier: 1 },
    { url: 'https://www.scmp.com/rss/91/feed', name: 'South China Morning Post', category: 'geopolitics', tier: 1 },
  ],
  defense: [
    { url: 'https://breakingdefense.com/feed/', name: 'Breaking Defense', category: 'defense', tier: 1 },
    { url: 'https://warontherocks.com/feed/', name: 'War on the Rocks', category: 'defense', tier: 2 },
  ],
  mena: [
    { url: 'https://www.aljazeera.com/xml/rss/all.xml', name: 'Al Jazeera', category: 'mena', tier: 1 },
    { url: 'https://www.middleeasteye.net/rss', name: 'Middle East Eye', category: 'mena', tier: 2 },
    { url: 'https://www.timesofisrael.com/feed/', name: 'Times of Israel', category: 'mena', tier: 2 },
  ],
  energy: [
    { url: 'https://www.power-grid.com/feed/', name: 'Power Grid International', category: 'energy', tier: 3 },
    { url: 'https://www.utilitydive.com/feeds/news/', name: 'Utility Dive', category: 'energy', tier: 2 },
    { url: 'https://www.oilandgas360.com/feed/', name: 'Oil & Gas 360', category: 'energy', tier: 3 },
  ],
  cybersecurity: [
    { url: 'https://threatpost.com/feed/', name: 'Threatpost', category: 'cybersecurity', tier: 2 },
    { url: 'https://www.bleepingcomputer.com/feed/', name: 'Bleeping Computer', category: 'cybersecurity', tier: 2 },
    { url: 'https://www.securityweek.com/feed/', name: 'SecurityWeek', category: 'cybersecurity', tier: 2 },
    { url: 'https://krebsonsecurity.com/feed/', name: 'Krebs on Security', category: 'cybersecurity', tier: 2 },
    { url: 'https://www.csoonline.com/feed/', name: 'CSO Online', category: 'cybersecurity', tier: 2 },
    { url: 'https://feeds.feedburner.com/eset/blog', name: 'We Live Security', category: 'cybersecurity', tier: 3 },
    { url: 'https://www.cyberscoop.com/feed/', name: 'CyberScoop', category: 'cybersecurity', tier: 2 },
    { url: 'https://thehackernews.com/feeds/posts/default', name: 'The Hacker News', category: 'cybersecurity', tier: 2 },
  ],
  shipping: [
    { url: 'https://www.splash247.com/feed/', name: 'Splash 247', category: 'shipping', tier: 2 },
    { url: 'https://gcaptain.com/feed/', name: 'gCaptain', category: 'shipping', tier: 2 },
    { url: 'https://www.marinelink.com/rss', name: 'Marine Link', category: 'shipping', tier: 3 },
  ],
  supplychain: [
    { url: 'https://www.supplychaindive.com/feeds/news/', name: 'Supply Chain Dive', category: 'supplychain', tier: 2 },
    { url: 'https://www.freightwaves.com/feed', name: 'FreightWaves', category: 'supplychain', tier: 2 },
    { url: 'https://www.dcvelocity.com/rss', name: 'DC Velocity', category: 'supplychain', tier: 3 },
  ],
  natural: [
    { url: 'https://earthobservatory.nasa.gov/feeds/image-of-the-day.rss', name: 'NASA Earth Observatory', category: 'natural', tier: 1 },
  ],
  thinktanks: [
    { url: 'https://www.atlanticcouncil.org/feed/', name: 'Atlantic Council', category: 'thinktanks', tier: 1 },
  ],
  finance: [
    { url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', name: 'CNBC', category: 'finance', tier: 1 },
    { url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', name: 'MarketWatch', category: 'finance', tier: 1 },
  ],
  science: [
    { url: 'https://phys.org/rss-feed/', name: 'Phys.org', category: 'science', tier: 2 },
  ],
  health: [
    { url: 'https://www.statnews.com/feed/', name: 'STAT News', category: 'health', tier: 1 },
  ],
  climate: [
    { url: 'https://www.climatechangenews.com/feed/', name: 'Climate Home', category: 'climate', tier: 2 },
    { url: 'https://www.carbonbrief.org/feed/', name: 'Carbon Brief', category: 'climate', tier: 2 },
  ],
};

/** All feeds flattened for "all" category; deduplicated by URL so each feed appears once. */
export function getAllFeedsFlat() {
  const byUrl = new Map();
  for (const cat of CATEGORIES) {
    const list = FEED_SOURCES[cat];
    if (!list) continue;
    for (const f of list) {
      if (!byUrl.has(f.url)) byUrl.set(f.url, { ...f });
    }
  }
  return Array.from(byUrl.values());
}

/** Get feeds for a category (or all). */
export function getFeedsForCategory(category) {
  if (!category || category === 'all') return getAllFeedsFlat();
  const list = FEED_SOURCES[category];
  return list ? [...list] : getAllFeedsFlat();
}
