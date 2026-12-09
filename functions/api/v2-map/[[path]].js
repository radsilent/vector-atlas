/**
 * Cloudflare Pages Function: v2-map multi-layer lens API.
 * Fetches from real public APIs with Cloudflare edge caching:
 *
 * NODE TYPES (12 layers):
 *   - facility       : PeeringDB data centers
 *   - ixp            : PeeringDB internet exchange points
 *   - landing_point  : TeleGeography submarine cable landings
 *   - asn            : CAIDA AS Rank autonomous systems
 *   - wlcg           : LHC computing grid sites (CERN + Tier-1)
 *   - nuclear        : OSM nuclear power plants
 *   - port           : OSM shipping ports
 *   - mineral        : OSM critical mineral mines
 *   - airport        : OSM international airports (IATA-coded)
 *   - substation     : OSM high-voltage electrical substations
 *   - refinery       : OSM oil refineries
 *   - university     : OSM research universities
 *
 * EDGE SEMANTICS:
 *   - connectivity   : digital/network links (facilities, IXPs, cables)
 *   - compute        : computing grid connections (WLCG backbone)
 *   - research       : academic/research collaborations
 *   - power          : electrical grid relationships
 *   - logistics      : transport & shipping routes
 *   - supply_chain   : raw materials to processing
 */

const PDB_FAC_BASE = 'https://www.peeringdb.com/api/fac';
const PDB_IX_URL = 'https://www.peeringdb.com/api/ix?limit=500';
const PDB_IXFAC_URL = 'https://www.peeringdb.com/api/ixfac?limit=5000';
const TELEGEOGRAPHY_URL = 'https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json';
const CAIDA_GRAPHQL_URL = 'https://api.asrank.caida.org/v2/graphql';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

const ALL_LAYERS = ['facility', 'landing_point', 'ixp', 'asn', 'wlcg', 'nuclear', 'port', 'mineral', 'airport', 'ftz', 'substation', 'refinery', 'university'];

const LAYER_BUDGETS = {
  facility: 0.18,
  landing_point: 0.10,
  ixp: 0.10,
  asn: 0.10,
  wlcg: 0.02,
  nuclear: 0.08,
  port: 0.08,
  mineral: 0.07,
  airport: 0.08,
  ftz: 0.06,
  substation: 0.07,
  refinery: 0.06,
  university: 0.06,
};

// FTZ/SEZ (Logistics) — World Bank SEZ sample; in production use Supabase trade_zones
const FTZ_SAMPLE = [
  { id: 'ftz:jebel-ali', kind: 'ftz', label: 'Jebel Ali Free Zone', lat: 25.0657, lon: 55.2093, country: 'AE', city: 'Dubai' },
  { id: 'ftz:shanghai-waigaoqiao', kind: 'ftz', label: 'Shanghai Waigaoqiao FTZ', lat: 31.352, lon: 121.5918, country: 'CN', city: 'Shanghai' },
  { id: 'ftz:rotterdam', kind: 'ftz', label: 'Port of Rotterdam SEZ', lat: 51.9225, lon: 4.4792, country: 'NL', city: 'Rotterdam' },
  { id: 'ftz:singapore', kind: 'ftz', label: 'Singapore Free Trade Zone', lat: 1.2644, lon: 103.822, country: 'SG', city: 'Singapore' },
  { id: 'ftz:manaus', kind: 'ftz', label: 'Manaus Free Zone', lat: -3.119, lon: -60.0217, country: 'BR', city: 'Manaus' },
  { id: 'ftz:shannon', kind: 'ftz', label: 'Shannon Free Zone', lat: 52.7019, lon: -8.9246, country: 'IE', city: 'Shannon' },
  { id: 'ftz:incheon', kind: 'ftz', label: 'Incheon Free Economic Zone', lat: 37.3825, lon: 126.661, country: 'KR', city: 'Incheon' },
  { id: 'ftz:jnpt', kind: 'ftz', label: 'JNPT SEZ', lat: 18.95, lon: 72.95, country: 'IN', city: 'Mumbai' },
  { id: 'ftz:zhongguancun', kind: 'ftz', label: 'Zhongguancun Science Park', lat: 39.9828, lon: 116.3057, country: 'CN', city: 'Beijing' },
  { id: 'ftz:bangalore-stpi', kind: 'ftz', label: 'Bangalore IT Park (STPI)', lat: 12.9716, lon: 77.5946, country: 'IN', city: 'Bangalore' },
  { id: 'ftz:coega', kind: 'ftz', label: 'Coega IDZ', lat: -33.7985, lon: 25.6877, country: 'ZA', city: 'Port Elizabeth' },
  { id: 'ftz:neom', kind: 'ftz', label: 'NEOM', lat: 27.95, lon: 35.3, country: 'SA', city: 'Tabuk' },
  { id: 'ftz:djibouti', kind: 'ftz', label: 'Djibouti International FTZ', lat: 11.548, lon: 43.145, country: 'DJ', city: 'Djibouti' },
  { id: 'ftz:hong-kong', kind: 'ftz', label: 'Hong Kong', lat: 22.3193, lon: 114.1694, country: 'HK', city: 'Hong Kong' },
  { id: 'ftz:queretaro', kind: 'ftz', label: 'Queretaro IMMEX Zone', lat: 20.5888, lon: -100.39, country: 'MX', city: 'Queretaro' },
  { id: 'ftz:thames', kind: 'ftz', label: 'Thames Freeport', lat: 51.47, lon: 0.35, country: 'GB', city: 'London' },
  { id: 'ftz:clark', kind: 'ftz', label: 'Clark Freeport Zone', lat: 15.185, lon: 120.547, country: 'PH', city: 'Angeles' },
  { id: 'ftz:hsinchu', kind: 'ftz', label: 'Hsinchu Science Park', lat: 24.7866, lon: 121.0073, country: 'TW', city: 'Hsinchu' },
  { id: 'ftz:copenhagen', kind: 'ftz', label: 'Copenhagen — Nordic & EU gateway hub', lat: 55.6761, lon: 12.5683, country: 'DK', city: 'Copenhagen' },
  { id: 'ftz:oslo', kind: 'ftz', label: 'Greater Oslo — Nordic relocation hub', lat: 59.9139, lon: 10.7522, country: 'NO', city: 'Oslo' },
  { id: 'ftz:stockholm', kind: 'ftz', label: 'Stockholm — Nordic relocation hub', lat: 59.3293, lon: 18.0686, country: 'SE', city: 'Stockholm' },
];

const WLCG_SITES = [
  { id: 'cern', name: 'CERN Tier-0', tier: 0, lat: 46.234169, lon: 6.051404, city: 'Meyrin', country: 'Switzerland' },
  { id: 'pic', name: 'PIC', tier: 1, lat: 41.2861022, lon: 1.9824173, city: 'Barcelona', country: 'Spain' },
  { id: 'bnl', name: 'Brookhaven National Lab (BNL)', tier: 1, lat: 40.8688223, lon: -72.8817841, city: 'Upton, NY', country: 'USA' },
  { id: 'kit', name: 'KIT GridKa', tier: 1, lat: 49.0970709, lon: 8.4303607, city: 'Karlsruhe', country: 'Germany' },
  { id: 'ral', name: 'RAL Tier-1', tier: 1, lat: 51.570862, lon: -1.315498, city: 'Didcot', country: 'United Kingdom' },
  { id: 'fnal', name: 'Fermilab (FNAL)', tier: 1, lat: 41.8422582, lon: -88.245782, city: 'Batavia, IL', country: 'USA' },
  { id: 'triumf', name: 'TRIUMF', tier: 1, lat: 49.2472455, lon: -123.2295664, city: 'Vancouver', country: 'Canada' },
  { id: 'kisti-gsdc', name: 'KISTI-GSDC', tier: 1, lat: 36.3651843, lon: 127.3593597, city: 'Daejeon', country: 'South Korea' },
  { id: 'infn-cnaf', name: 'INFN-CNAF', tier: 1, lat: 44.4938203, lon: 11.3426327, city: 'Bologna', country: 'Italy' },
  { id: 'sara-nikhef', name: 'SARA-NIKHEF', tier: 1, lat: 52.3562065, lon: 4.9508436, city: 'Amsterdam', country: 'Netherlands' },
  { id: 'ccin2p3', name: 'CC-IN2P3', tier: 1, lat: 45.7826872, lon: 4.865227, city: 'Lyon', country: 'France' },
  { id: 'ncbj', name: 'NCBJ (National Centre for Nuclear Research)', tier: 1, lat: 52.1235698, lon: 21.3403476, city: 'Otwock', country: 'Poland' },
  { id: 'ru-t1', name: 'RU-T1 (NRC KI)', tier: 1, lat: 55.625578, lon: 37.6063916, city: 'Moscow', country: 'Russia' },
  { id: 'jinr', name: 'JINR (Joint Institute for Nuclear Research)', tier: 1, lat: 56.7569292, lon: 37.2179525, city: 'Dubna', country: 'Russia' },
];

const CRITICAL_MINERAL_RESOURCES = 'copper|lithium|cobalt|gallium|germanium|tantalum|coltan|bauxite|silicon|silica|tin|tungsten|indium|niobium|rare_earth|neodymium';

// Top 100 container ports by TEU (Lloyd's List / World Shipping Council) — always plotted as fallback when Overpass fails
const TOP_PORTS = [
  { id: 'top200:port:1', label: 'Shanghai', country: 'China', lon: 121.47, lat: 31.23 },
  { id: 'top200:port:2', label: 'Singapore', country: 'Singapore', lon: 103.82, lat: 1.26 },
  { id: 'top200:port:3', label: 'Ningbo-Zhoushan', country: 'China', lon: 121.55, lat: 29.87 },
  { id: 'top200:port:4', label: 'Shenzhen', country: 'China', lon: 114.06, lat: 22.54 },
  { id: 'top200:port:5', label: 'Qingdao', country: 'China', lon: 120.33, lat: 36.07 },
  { id: 'top200:port:6', label: 'Guangzhou', country: 'China', lon: 113.44, lat: 23.10 },
  { id: 'top200:port:7', label: 'Busan', country: 'South Korea', lon: 129.04, lat: 35.10 },
  { id: 'top200:port:8', label: 'Tianjin', country: 'China', lon: 117.73, lat: 39.02 },
  { id: 'top200:port:9', label: 'Jebel Ali', country: 'UAE', lon: 55.07, lat: 25.00 },
  { id: 'top200:port:10', label: 'Port Klang', country: 'Malaysia', lon: 101.40, lat: 3.00 },
  { id: 'top200:port:11', label: 'Rotterdam', country: 'Netherlands', lon: 4.47, lat: 51.90 },
  { id: 'top200:port:12', label: 'Hong Kong', country: 'China', lon: 114.17, lat: 22.29 },
  { id: 'top200:port:13', label: 'Antwerp', country: 'Belgium', lon: 4.42, lat: 51.23 },
  { id: 'top200:port:14', label: 'Xiamen', country: 'China', lon: 118.08, lat: 24.45 },
  { id: 'top200:port:15', label: 'Tanjung Pelepas', country: 'Malaysia', lon: 103.55, lat: 1.37 },
  { id: 'top200:port:16', label: 'Los Angeles', country: 'United States', lon: -118.27, lat: 33.73 },
  { id: 'top200:port:17', label: 'Tanger-Med', country: 'Morocco', lon: -5.51, lat: 35.89 },
  { id: 'top200:port:18', label: 'Taicang', country: 'China', lon: 121.20, lat: 31.52 },
  { id: 'top200:port:19', label: 'Long Beach', country: 'United States', lon: -118.19, lat: 33.75 },
  { id: 'top200:port:20', label: 'Laem Chabang', country: 'Thailand', lon: 100.88, lat: 13.08 },
  { id: 'top200:port:21', label: 'Kaohsiung', country: 'Taiwan', lon: 120.28, lat: 22.62 },
  { id: 'top200:port:22', label: 'Ho Chi Minh (Saigon)', country: 'Vietnam', lon: 106.71, lat: 10.77 },
  { id: 'top200:port:23', label: 'Beibu Gulf (Qinzhou)', country: 'China', lon: 108.61, lat: 21.95 },
  { id: 'top200:port:24', label: 'New York/New Jersey', country: 'United States', lon: -74.08, lat: 40.68 },
  { id: 'top200:port:25', label: 'Mundra', country: 'India', lon: 69.72, lat: 22.82 },
  { id: 'top200:port:26', label: 'Tanjung Priok (Jakarta)', country: 'Indonesia', lon: 106.87, lat: -6.10 },
  { id: 'top200:port:27', label: 'Hamburg', country: 'Germany', lon: 9.97, lat: 53.54 },
  { id: 'top200:port:28', label: 'Colombo', country: 'Sri Lanka', lon: 79.85, lat: 6.94 },
  { id: 'top200:port:29', label: 'Hai Phong', country: 'Vietnam', lon: 106.68, lat: 20.86 },
  { id: 'top200:port:30', label: 'Cai Mep (Vung Tau)', country: 'Vietnam', lon: 107.08, lat: 10.35 },
  { id: 'top200:port:31', label: 'Jawaharlal Nehru (Mumbai)', country: 'India', lon: 72.92, lat: 18.95 },
  { id: 'top200:port:32', label: 'Rizhao', country: 'China', lon: 119.53, lat: 35.42 },
  { id: 'top200:port:33', label: 'Lianyungang', country: 'China', lon: 119.44, lat: 34.75 },
  { id: 'top200:port:34', label: 'Yingkou', country: 'China', lon: 122.25, lat: 40.67 },
  { id: 'top200:port:35', label: 'Savannah', country: 'United States', lon: -81.11, lat: 32.08 },
  { id: 'top200:port:36', label: 'Manila', country: 'Philippines', lon: 120.95, lat: 14.58 },
  { id: 'top200:port:37', label: 'Santos', country: 'Brazil', lon: -46.33, lat: -23.95 },
  { id: 'top200:port:38', label: 'Valencia', country: 'Spain', lon: -0.32, lat: 39.45 },
  { id: 'top200:port:39', label: 'Khalifa (Abu Dhabi)', country: 'UAE', lon: 54.70, lat: 24.82 },
  { id: 'top200:port:40', label: 'Dalian', country: 'China', lon: 121.65, lat: 38.92 },
  { id: 'top200:port:41', label: 'Colon', country: 'Panama', lon: -79.90, lat: 9.36 },
  { id: 'top200:port:42', label: 'Yantai', country: 'China', lon: 121.40, lat: 37.55 },
  { id: 'top200:port:43', label: 'Piraeus', country: 'Greece', lon: 23.64, lat: 37.94 },
  { id: 'top200:port:44', label: 'Algeciras', country: 'Spain', lon: -5.44, lat: 36.13 },
  { id: 'top200:port:45', label: 'Tokyo', country: 'Japan', lon: 139.77, lat: 35.62 },
  { id: 'top200:port:46', label: 'Bremen/Bremerhaven', country: 'Germany', lon: 8.58, lat: 53.54 },
  { id: 'top200:port:47', label: 'Tanjung Perak (Surabaya)', country: 'Indonesia', lon: 112.75, lat: -7.21 },
  { id: 'top200:port:48', label: 'Houston', country: 'United States', lon: -95.02, lat: 29.73 },
  { id: 'top200:port:49', label: 'Dongguan', country: 'China', lon: 113.75, lat: 23.02 },
  { id: 'top200:port:50', label: 'Balboa', country: 'Panama', lon: -79.57, lat: 8.95 },
  { id: 'top200:port:51', label: 'Gioia Tauro', country: 'Italy', lon: 15.90, lat: 38.43 },
  { id: 'top200:port:52', label: 'Port Said', country: 'Egypt', lon: 32.30, lat: 31.26 },
  { id: 'top200:port:53', label: 'Jeddah', country: 'Saudi Arabia', lon: 39.17, lat: 21.48 },
  { id: 'top200:port:54', label: 'Salalah', country: 'Oman', lon: 54.02, lat: 16.95 },
  { id: 'top200:port:55', label: 'Barcelona', country: 'Spain', lon: 2.18, lat: 41.35 },
  { id: 'top200:port:56', label: 'Felixstowe', country: 'United Kingdom', lon: 1.35, lat: 51.96 },
  { id: 'top200:port:57', label: 'Vancouver', country: 'Canada', lon: -123.11, lat: 49.28 },
  { id: 'top200:port:58', label: 'Seattle', country: 'United States', lon: -122.34, lat: 47.61 },
  { id: 'top200:port:59', label: 'Tacoma', country: 'United States', lon: -122.44, lat: 47.27 },
  { id: 'top200:port:60', label: 'Oakland', country: 'United States', lon: -122.30, lat: 37.80 },
  { id: 'top200:port:61', label: 'Virginia', country: 'United States', lon: -76.29, lat: 36.95 },
  { id: 'top200:port:62', label: 'Charleston', country: 'United States', lon: -79.93, lat: 32.79 },
  { id: 'top200:port:63', label: 'Genoa', country: 'Italy', lon: 8.93, lat: 44.41 },
  { id: 'top200:port:64', label: 'Le Havre', country: 'France', lon: 0.11, lat: 49.49 },
  { id: 'top200:port:65', label: 'Montreal', country: 'Canada', lon: -73.55, lat: 45.51 },
  { id: 'top200:port:66', label: 'Sydney', country: 'Australia', lon: 151.21, lat: -33.86 },
  { id: 'top200:port:67', label: 'Melbourne', country: 'Australia', lon: 144.93, lat: -37.84 },
  { id: 'top200:port:68', label: 'Brisbane', country: 'Australia', lon: 153.12, lat: -27.45 },
  { id: 'top200:port:69', label: 'Durban', country: 'South Africa', lon: 31.04, lat: -29.87 },
  { id: 'top200:port:70', label: 'Lagos (Apapa)', country: 'Nigeria', lon: 3.38, lat: 6.45 },
  { id: 'top200:port:71', label: 'Mombasa', country: 'Kenya', lon: 39.66, lat: -4.06 },
  { id: 'top200:port:72', label: 'Dar es Salaam', country: 'Tanzania', lon: 39.27, lat: -6.84 },
  { id: 'top200:port:73', label: 'Lima (Callao)', country: 'Peru', lon: -77.13, lat: -12.05 },
  { id: 'top200:port:74', label: 'Buenos Aires', country: 'Argentina', lon: -58.37, lat: -34.61 },
  { id: 'top200:port:75', label: 'Cartagena', country: 'Colombia', lon: -75.51, lat: 10.40 },
  { id: 'top200:port:76', label: 'Guayaquil', country: 'Ecuador', lon: -79.89, lat: -2.27 },
  { id: 'top200:port:77', label: 'San Juan', country: 'Puerto Rico', lon: -66.11, lat: 18.47 },
  { id: 'top200:port:78', label: 'Kingston', country: 'Jamaica', lon: -76.79, lat: 17.97 },
  { id: 'top200:port:79', label: 'Caucedo', country: 'Dominican Republic', lon: -69.65, lat: 18.45 },
  { id: 'top200:port:80', label: 'Freeport', country: 'Bahamas', lon: -78.70, lat: 26.52 },
  { id: 'top200:port:81', label: 'Izmir', country: 'Turkey', lon: 26.77, lat: 38.43 },
  { id: 'top200:port:82', label: 'Istanbul (Ambarli)', country: 'Turkey', lon: 28.72, lat: 40.98 },
  { id: 'top200:port:83', label: 'Haifa', country: 'Israel', lon: 34.99, lat: 32.82 },
  { id: 'top200:port:84', label: 'Ashdod', country: 'Israel', lon: 34.66, lat: 31.82 },
  { id: 'top200:port:85', label: 'Beirut', country: 'Lebanon', lon: 35.51, lat: 33.90 },
  { id: 'top200:port:86', label: 'Damietta', country: 'Egypt', lon: 31.82, lat: 31.42 },
  { id: 'top200:port:87', label: 'Alexandria', country: 'Egypt', lon: 29.90, lat: 31.20 },
  { id: 'top200:port:88', label: 'Dammam', country: 'Saudi Arabia', lon: 50.10, lat: 26.42 },
  { id: 'top200:port:89', label: 'Doha', country: 'Qatar', lon: 51.56, lat: 25.29 },
  { id: 'top200:port:90', label: 'Kuwait (Shuwaikh)', country: 'Kuwait', lon: 47.97, lat: 29.37 },
  { id: 'top200:port:91', label: 'Bahrain', country: 'Bahrain', lon: 50.55, lat: 26.20 },
  { id: 'top200:port:92', label: 'Karachi', country: 'Pakistan', lon: 66.98, lat: 24.84 },
  { id: 'top200:port:93', label: 'Chittagong', country: 'Bangladesh', lon: 91.82, lat: 22.32 },
  { id: 'top200:port:94', label: 'Chennai', country: 'India', lon: 80.29, lat: 13.10 },
  { id: 'top200:port:95', label: 'Kolkata', country: 'India', lon: 88.32, lat: 22.54 },
  { id: 'top200:port:96', label: 'Vizag', country: 'India', lon: 83.30, lat: 17.69 },
  { id: 'top200:port:97', label: 'Cochin', country: 'India', lon: 76.26, lat: 9.97 },
  { id: 'top200:port:98', label: 'Hambantota', country: 'Sri Lanka', lon: 81.02, lat: 6.12 },
  { id: 'top200:port:99', label: 'Yangon', country: 'Myanmar', lon: 96.15, lat: 16.77 },
  { id: 'top200:port:100', label: 'Bangkok', country: 'Thailand', lon: 100.53, lat: 13.72 },
  { id: 'top200:port:101', label: 'Penang', country: 'Malaysia', lon: 100.37, lat: 5.42 },
  { id: 'top200:port:102', label: 'Cebu', country: 'Philippines', lon: 123.90, lat: 10.32 },
  { id: 'top200:port:103', label: 'Davao', country: 'Philippines', lon: 125.61, lat: 7.07 },
  { id: 'top200:port:104', label: 'Belawan', country: 'Indonesia', lon: 98.69, lat: 3.78 },
  { id: 'top200:port:105', label: 'Semarang', country: 'Indonesia', lon: 110.43, lat: -6.97 },
  { id: 'top200:port:106', label: 'Makassar', country: 'Indonesia', lon: 119.43, lat: -5.13 },
  { id: 'top200:port:107', label: 'Yokohama', country: 'Japan', lon: 139.64, lat: 35.46 },
  { id: 'top200:port:108', label: 'Kobe', country: 'Japan', lon: 135.20, lat: 34.68 },
  { id: 'top200:port:109', label: 'Nagoya', country: 'Japan', lon: 136.88, lat: 35.09 },
  { id: 'top200:port:110', label: 'Osaka', country: 'Japan', lon: 135.44, lat: 34.66 },
  { id: 'top200:port:111', label: 'Keelung', country: 'Taiwan', lon: 121.74, lat: 25.13 },
  { id: 'top200:port:112', label: 'Taichung', country: 'Taiwan', lon: 120.53, lat: 24.29 },
  { id: 'top200:port:113', label: 'Incheon', country: 'South Korea', lon: 126.63, lat: 37.46 },
  { id: 'top200:port:114', label: 'Gwangyang', country: 'South Korea', lon: 127.73, lat: 34.94 },
  { id: 'top200:port:115', label: 'Tangshan', country: 'China', lon: 118.18, lat: 39.63 },
  { id: 'top200:port:116', label: 'Fuzhou', country: 'China', lon: 119.30, lat: 26.08 },
  { id: 'top200:port:117', label: 'Zhuhai', country: 'China', lon: 113.58, lat: 22.27 },
  { id: 'top200:port:118', label: 'Zhanjiang', country: 'China', lon: 110.40, lat: 21.20 },
  { id: 'top200:port:119', label: 'Beihai', country: 'China', lon: 109.12, lat: 21.48 },
  { id: 'top200:port:120', label: 'Haikou', country: 'China', lon: 110.33, lat: 20.05 },
  { id: 'top200:port:121', label: 'Foshan', country: 'China', lon: 113.12, lat: 23.02 },
  { id: 'top200:port:122', label: 'Nansha', country: 'China', lon: 113.60, lat: 22.77 },
  { id: 'top200:port:123', label: 'Wilhelmshaven', country: 'Germany', lon: 8.11, lat: 53.52 },
  { id: 'top200:port:124', label: 'Dublin', country: 'Ireland', lon: -6.23, lat: 53.35 },
  { id: 'top200:port:125', label: 'Cork', country: 'Ireland', lon: -8.47, lat: 51.90 },
  { id: 'top200:port:126', label: 'Gothenburg', country: 'Sweden', lon: 11.97, lat: 57.71 },
  { id: 'top200:port:127', label: 'Aarhus', country: 'Denmark', lon: 10.22, lat: 56.15 },
  { id: 'top200:port:128', label: 'Helsinki', country: 'Finland', lon: 24.96, lat: 60.17 },
  { id: 'top200:port:129', label: 'Tallinn', country: 'Estonia', lon: 24.75, lat: 59.45 },
  { id: 'top200:port:130', label: 'Klaipeda', country: 'Lithuania', lon: 21.13, lat: 55.71 },
  { id: 'top200:port:131', label: 'Gdansk', country: 'Poland', lon: 18.66, lat: 54.35 },
  { id: 'top200:port:132', label: 'Gdynia', country: 'Poland', lon: 18.55, lat: 54.53 },
  { id: 'top200:port:133', label: 'Saint Petersburg', country: 'Russia', lon: 30.26, lat: 59.93 },
  { id: 'top200:port:134', label: 'Novorossiysk', country: 'Russia', lon: 37.78, lat: 44.72 },
  { id: 'top200:port:135', label: 'Odessa', country: 'Ukraine', lon: 30.76, lat: 46.49 },
  { id: 'top200:port:136', label: 'Constanta', country: 'Romania', lon: 28.64, lat: 44.16 },
  { id: 'top200:port:137', label: 'Varna', country: 'Bulgaria', lon: 27.95, lat: 43.20 },
  { id: 'top200:port:138', label: 'Trieste', country: 'Italy', lon: 13.77, lat: 45.65 },
  { id: 'top200:port:139', label: 'Naples', country: 'Italy', lon: 14.27, lat: 40.84 },
  { id: 'top200:port:140', label: 'Livorno', country: 'Italy', lon: 10.32, lat: 43.55 },
  { id: 'top200:port:141', label: 'La Spezia', country: 'Italy', lon: 9.83, lat: 44.10 },
  { id: 'top200:port:142', label: 'Marsaxlokk', country: 'Malta', lon: 14.54, lat: 35.84 },
  { id: 'top200:port:143', label: 'Tangier', country: 'Morocco', lon: -5.81, lat: 35.79 },
  { id: 'top200:port:144', label: 'Casablanca', country: 'Morocco', lon: -7.62, lat: 33.60 },
  { id: 'top200:port:145', label: 'Algiers', country: 'Algeria', lon: 3.06, lat: 36.75 },
  { id: 'top200:port:146', label: 'Tunis', country: 'Tunisia', lon: 10.32, lat: 36.82 },
  { id: 'top200:port:147', label: 'Dakar', country: 'Senegal', lon: -17.47, lat: 14.69 },
  { id: 'top200:port:148', label: 'Abidjan', country: "Côte d'Ivoire", lon: -4.01, lat: 5.32 },
  { id: 'top200:port:149', label: 'Tema', country: 'Ghana', lon: -0.02, lat: 5.67 },
  { id: 'top200:port:150', label: 'Lomé', country: 'Togo', lon: 1.25, lat: 6.13 },
  { id: 'top200:port:151', label: 'Cotonou', country: 'Benin', lon: 2.43, lat: 6.36 },
  { id: 'top200:port:152', label: 'Douala', country: 'Cameroon', lon: 9.70, lat: 4.05 },
  { id: 'top200:port:153', label: 'Luanda', country: 'Angola', lon: 13.23, lat: -8.84 },
  { id: 'top200:port:154', label: 'Maputo', country: 'Mozambique', lon: 32.58, lat: -25.97 },
  { id: 'top200:port:155', label: 'Cape Town', country: 'South Africa', lon: 18.43, lat: -33.91 },
  { id: 'top200:port:156', label: 'Port Elizabeth', country: 'South Africa', lon: 25.64, lat: -33.96 },
  { id: 'top200:port:157', label: 'Walvis Bay', country: 'Namibia', lon: 14.51, lat: -22.95 },
  { id: 'top200:port:158', label: 'Auckland', country: 'New Zealand', lon: 174.77, lat: -36.85 },
  { id: 'top200:port:159', label: 'Tauranga', country: 'New Zealand', lon: 176.17, lat: -37.69 },
  { id: 'top200:port:160', label: 'Wellington', country: 'New Zealand', lon: 174.78, lat: -41.29 },
  { id: 'top200:port:161', label: 'Lyttelton', country: 'New Zealand', lon: 172.72, lat: -43.60 },
  { id: 'top200:port:162', label: 'Fremantle', country: 'Australia', lon: 115.74, lat: -32.06 },
  { id: 'top200:port:163', label: 'Adelaide', country: 'Australia', lon: 138.50, lat: -34.84 },
  { id: 'top200:port:164', label: 'Port Moresby', country: 'Papua New Guinea', lon: 147.19, lat: -9.48 },
  { id: 'top200:port:165', label: 'Noumea', country: 'New Caledonia', lon: 166.46, lat: -22.28 },
  { id: 'top200:port:166', label: 'Suva', country: 'Fiji', lon: 178.44, lat: -18.14 },
  { id: 'top200:port:167', label: 'Pago Pago', country: 'American Samoa', lon: -170.70, lat: -14.28 },
  { id: 'top200:port:168', label: 'Guam', country: 'United States', lon: 144.65, lat: 13.44 },
  { id: 'top200:port:169', label: 'San Diego', country: 'United States', lon: -117.17, lat: 32.72 },
  { id: 'top200:port:170', label: 'Port Everglades', country: 'United States', lon: -80.12, lat: 26.09 },
  { id: 'top200:port:171', label: 'Jacksonville', country: 'United States', lon: -81.66, lat: 30.33 },
  { id: 'top200:port:172', label: 'Mobile', country: 'United States', lon: -88.04, lat: 30.69 },
  { id: 'top200:port:173', label: 'New Orleans', country: 'United States', lon: -90.06, lat: 29.95 },
  { id: 'top200:port:174', label: 'Philadelphia', country: 'United States', lon: -75.14, lat: 39.93 },
  { id: 'top200:port:175', label: 'Baltimore', country: 'United States', lon: -76.58, lat: 39.27 },
  { id: 'top200:port:176', label: 'Boston', country: 'United States', lon: -71.03, lat: 42.36 },
  { id: 'top200:port:177', label: 'Halifax', country: 'Canada', lon: -63.57, lat: 44.65 },
  { id: 'top200:port:178', label: 'Saint John', country: 'Canada', lon: -66.06, lat: 45.27 },
  { id: 'top200:port:179', label: 'Prince Rupert', country: 'Canada', lon: -130.32, lat: 54.32 },
  { id: 'top200:port:180', label: 'Manzanillo', country: 'Mexico', lon: -104.32, lat: 19.05 },
  { id: 'top200:port:181', label: 'Lazaro Cardenas', country: 'Mexico', lon: -102.20, lat: 17.95 },
  { id: 'top200:port:182', label: 'Veracruz', country: 'Mexico', lon: -96.14, lat: 19.20 },
  { id: 'top200:port:183', label: 'Altamira', country: 'Mexico', lon: -97.87, lat: 22.45 },
  { id: 'top200:port:184', label: 'Puerto Cortes', country: 'Honduras', lon: -87.95, lat: 15.85 },
  { id: 'top200:port:185', label: 'Acajutla', country: 'El Salvador', lon: -89.83, lat: 13.59 },
  { id: 'top200:port:186', label: 'Santo Tomas', country: 'Guatemala', lon: -88.61, lat: 15.69 },
  { id: 'top200:port:187', label: 'Corinto', country: 'Nicaragua', lon: -87.18, lat: 12.48 },
  { id: 'top200:port:188', label: 'Puerto Limon', country: 'Costa Rica', lon: -83.03, lat: 10.00 },
  { id: 'top200:port:189', label: 'Manaus', country: 'Brazil', lon: -60.02, lat: -3.13 },
  { id: 'top200:port:190', label: 'Rio Grande', country: 'Brazil', lon: -52.10, lat: -32.03 },
  { id: 'top200:port:191', label: 'Paranagua', country: 'Brazil', lon: -48.51, lat: -25.52 },
  { id: 'top200:port:192', label: 'Montevideo', country: 'Uruguay', lon: -56.21, lat: -34.90 },
  { id: 'top200:port:193', label: 'Valparaiso', country: 'Chile', lon: -71.62, lat: -33.05 },
  { id: 'top200:port:194', label: 'San Antonio', country: 'Chile', lon: -71.62, lat: -33.59 },
  { id: 'top200:port:195', label: 'Barcelona (Venezuela)', country: 'Venezuela', lon: -64.70, lat: 10.13 },
  { id: 'top200:port:196', label: 'Maracaibo', country: 'Venezuela', lon: -71.63, lat: 10.65 },
  { id: 'top200:port:197', label: 'Barranquilla', country: 'Colombia', lon: -74.78, lat: 11.00 },
  { id: 'top200:port:198', label: 'Guayaquil (Posorja)', country: 'Ecuador', lon: -80.42, lat: -2.72 },
  { id: 'top200:port:199', label: 'Paita', country: 'Peru', lon: -81.12, lat: -5.09 },
  { id: 'top200:port:200', label: 'Iquique', country: 'Chile', lon: -70.15, lat: -20.22 },
];

function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('access-control-allow-origin', '*');
  h.set('access-control-allow-methods', 'GET,POST,OPTIONS');
  h.set('access-control-allow-headers', 'content-type');
  return new Response(JSON.stringify(obj), { status, headers: h });
}

function haversineKm(aLat, aLon, bLat, bLon) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * (Math.sin(dLon / 2) ** 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function inBbox(lat, lon, minLat, minLon, maxLat, maxLon) {
  return lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon;
}

async function fetchJsonCached(url, { cacheSeconds, method = 'GET', body = null, headers = {} }) {
  const fetchOpts = {
    method,
    cf: { cacheEverything: true, cacheTtl: cacheSeconds },
    headers: {
      'user-agent': 'Vector AtlasEngine-Pages/v2-map',
      accept: 'application/json,*/*',
      ...headers,
    },
  };
  if (body) fetchOpts.body = body;

  const res = await fetch(url, fetchOpts);
  if (!res.ok) throw new Error(`upstream HTTP ${res.status}`);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  if (text.trim().startsWith('<!doctype') || text.trim().startsWith('<html')) {
    throw new Error('upstream returned HTML');
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`invalid JSON (ct=${ct || 'unknown'})`);
  }
}

async function fetchOverpass(query) {
  const body = `data=${encodeURIComponent(query)}`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000 * (2 ** attempt)));
    try {
      return await fetchJsonCached(OVERPASS_URL, {
        cacheSeconds: 14 * 24 * 3600,
        method: 'POST',
        body,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      });
    } catch (e) {
      lastErr = e;
      if (e?.message?.includes('429')) continue;
      throw e;
    }
  }
  throw lastErr || new Error('Overpass fetch failed after retries');
}

async function loadFacilities(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];
  
  const maxFetch = Math.min(budget * 3, 2000);

  try {
    const all = [];
    for (let skip = 0; skip < maxFetch; skip += 50) {
      const lim = Math.min(50, maxFetch - skip);
      if (lim <= 0) break;
      const page = await fetchJsonCached(
        `${PDB_FAC_BASE}?limit=${lim}&skip=${skip}`,
        { cacheSeconds: 24 * 3600 },
      );
      const rows = page?.data || [];
      all.push(...rows);
      if (rows.length < lim) break;
    }

    for (const f of all) {
      const lat = Number(f?.latitude);
      const lon = Number(f?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const id = f?.id;
      if (id == null) continue;
      nodes.push({
        id: `pdb:fac:${id}`,
        kind: 'facility',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'peeringdb',
        label: String(f?.name || `Facility ${id}`),
        country: String(f?.country || ''),
        city: String(f?.city || ''),
        net_count: Number(f?.net_count) || 0,
        provenance: { source: 'PeeringDB', dataset: 'facilities' },
      });
      if (nodes.length >= budget) break;
    }
    if (!all.length) warnings.push('degraded: PeeringDB returned 0 facilities (rate limited)');
  } catch (e) {
    warnings.push(`degraded: PeeringDB facilities fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadLandingPoints(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];

  try {
    const lp = await fetchJsonCached(TELEGEOGRAPHY_URL, { cacheSeconds: 7 * 24 * 3600 });
    const features = Array.isArray(lp?.features) ? lp.features : [];

    for (const feat of features) {
      const coords = feat?.geometry?.coordinates;
      const lon = Number(coords?.[0]);
      const lat = Number(coords?.[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const props = feat?.properties || {};
      const pid = props.id || props.name;
      if (!pid) continue;
      nodes.push({
        id: `tg:landing:${pid}`,
        kind: 'landing_point',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'telegeography',
        label: String(props.name || pid),
        country: String(props.country || props.country_code || ''),
        provenance: {
          source: 'TeleGeography',
          dataset: 'landing_points',
          attribution: 'Submarine cable data/map © TeleGeography (submarinecablemap.com).',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: TeleGeography landing points fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadIxps(bbox, budget, tenantId, facCoords) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];

  try {
    const ixData = await fetchJsonCached(PDB_IX_URL, { cacheSeconds: 24 * 3600 });
    const ixfacData = await fetchJsonCached(PDB_IXFAC_URL, { cacheSeconds: 24 * 3600 });

    const ixRows = Array.isArray(ixData?.data) ? ixData.data : [];
    const ixfacRows = Array.isArray(ixfacData?.data) ? ixfacData.data : [];

    const ixToFacs = new Map();
    for (const row of ixfacRows) {
      const ixId = row?.ix_id;
      const facId = row?.fac_id;
      if (ixId == null || facId == null) continue;
      if (!ixToFacs.has(ixId)) ixToFacs.set(ixId, []);
      ixToFacs.get(ixId).push(facId);
    }

    for (const ix of ixRows) {
      const ixid = ix?.id;
      if (ixid == null) continue;

      const facIds = ixToFacs.get(ixid) || [];
      let lat = null, lon = null;
      for (const facId of facIds) {
        const coords = facCoords.get(facId);
        if (coords) {
          lat = coords.lat;
          lon = coords.lon;
          break;
        }
      }
      if (lat == null || lon == null) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;

      nodes.push({
        id: `pdb:ix:${ixid}`,
        kind: 'ixp',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'peeringdb',
        label: String(ix?.name || `IXP ${ixid}`),
        provenance: { source: 'PeeringDB', dataset: 'ix' },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: PeeringDB IXP fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadAsns(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];

  const gqlQuery = `{ asns(sort:"rank", first:200) { edges { node { asn asnName rank latitude longitude organization { orgName country { iso } } } } } }`;

  try {
    const data = await fetchJsonCached(CAIDA_GRAPHQL_URL, {
      cacheSeconds: 7 * 24 * 3600,
      method: 'POST',
      body: JSON.stringify({ query: gqlQuery }),
      headers: { 'content-type': 'application/json' },
    });

    const edges = data?.data?.asns?.edges;
    const rows = Array.isArray(edges) ? edges.map((e) => e?.node ?? e) : [];

    for (const asn of rows) {
      if (!asn || typeof asn !== 'object') continue;
      const lat = Number(asn?.latitude);
      const lon = Number(asn?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const asnId = asn?.asn;
      if (!asnId) continue;
      const name = asn?.asnName || '';
      const org = asn?.organization;
      const orgName = org?.orgName || '';
      let label = `AS${asnId}`;
      if (name) label = `${name} (AS${asnId})`;
      else if (orgName) label = `${orgName} (AS${asnId})`;
      nodes.push({
        id: `caida:asn:${asnId}`,
        kind: 'asn',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'caida',
        label,
        country: org?.country?.iso || '',
        provenance: { source: 'CAIDA AS Rank', dataset: 'asns' },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: CAIDA AS Rank fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

function loadWlcg(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const nodes = [];

  for (const site of WLCG_SITES) {
    if (!inBbox(site.lat, site.lon, minLat, minLon, maxLat, maxLon)) continue;
    nodes.push({
      id: `wlcg:${site.id}`,
      kind: 'wlcg',
      lon: site.lon,
      lat: site.lat,
      count: 1,
      tenant_id: tenantId,
      source_id: 'wlcg',
      label: site.name,
      tier: site.tier,
      provenance: {
        source: 'WLCG',
        dataset: 'computing_grid',
        note: `Tier-${site.tier} – ${site.city}, ${site.country}`,
      },
    });
    if (nodes.length >= budget) break;
  }

  return { nodes, warnings: [] };
}

function loadFtzes(bbox, budget) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const nodes = FTZ_SAMPLE.filter((n) => inBbox(n.lat, n.lon, minLat, minLon, maxLat, maxLon)).slice(0, budget || 50);
  return { nodes, warnings: [] };
}

async function loadNuclear(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];

  const isWorld = (maxLat - minLat > 160 && maxLon - minLon > 340);
  const bboxClause = isWorld ? '' : `[bbox:${minLat},${minLon},${maxLat},${maxLon}]`;
  const query = `[out:json][timeout:90]${bboxClause}; ( nwr[power=plant]["plant:source"=nuclear]; nwr[power=generator]["generator:source"=nuclear]; ); out center tags;`;

  try {
    const data = await fetchOverpass(query);
    const elements = Array.isArray(data?.elements) ? data.elements : [];
    const seen = new Set();

    for (const el of elements) {
      const lat = Number(el?.lat ?? el?.center?.lat);
      const lon = Number(el?.lon ?? el?.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const eid = `osm:${el?.type || 'node'}:${el?.id || ''}`;
      if (seen.has(eid)) continue;
      seen.add(eid);
      const tags = el?.tags || {};
      const name = tags.name || tags.operator || `Nuclear plant ${el?.id || ''}`;
      nodes.push({
        id: eid,
        kind: 'nuclear',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'osm',
        label: name,
        provenance: {
          source: 'OpenStreetMap',
          dataset: 'power=plant (nuclear)',
          license: 'ODbL (OpenStreetMap contributors)',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: Overpass nuclear plants fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadPorts(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];
  const seen = new Set();

  // Always add top 100 container ports in bbox (guaranteed fallback; critical for shipping lanes & impact analysis)
  for (const p of TOP_PORTS) {
    if (!inBbox(p.lat, p.lon, minLat, minLon, maxLat, maxLon)) continue;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    nodes.push({
      id: p.id,
      kind: 'port',
      lon: p.lon,
      lat: p.lat,
      count: 1,
      tenant_id: tenantId,
      source_id: 'top200',
      label: p.label,
      country: p.country,
      category: 'container',
      provenance: {
        source: "Lloyd's List / World Shipping Council",
        dataset: 'Top container ports by TEU',
        license: 'Public data',
      },
    });
    if (nodes.length >= budget) return { nodes, warnings };
  }

  const bboxStr = `${minLat},${minLon},${maxLat},${maxLon}`;
  const query = `[out:json][timeout:60];(
    nwr[industrial=port][name](${bboxStr});
    nwr[landuse=port][name](${bboxStr});
    nwr["seamark:type"="harbour"][name](${bboxStr});
  );out center tags;`;

  try {
    const data = await fetchOverpass(query);
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    for (const el of elements) {
      const lat = Number(el?.lat ?? el?.center?.lat);
      const lon = Number(el?.lon ?? el?.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const eid = `osm:port:${el?.type || 'node'}:${el?.id || ''}`;
      if (seen.has(eid)) continue;
      seen.add(eid);
      const tags = el?.tags || {};
      const name = tags.name || tags.operator || `Port ${el?.id || ''}`;
      const category = tags['seamark:harbour:category'] || tags['seamark:type'] || '';
      nodes.push({
        id: eid,
        kind: 'port',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'osm',
        label: name,
        category: category || (tags.industrial === 'port' ? 'industrial' : (tags.landuse === 'port' ? 'landuse' : 'general')),
        operator: tags.operator || '',
        provenance: {
          source: 'OpenStreetMap',
          dataset: 'industrial=port / landuse=port / seamark:type=harbour',
          license: 'ODbL (OpenStreetMap contributors)',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: Overpass ports fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadMinerals(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];
  const seen = new Set();

  const isWorld = (maxLat - minLat > 160 && maxLon - minLon > 340);
  const bboxClause = isWorld ? '' : `[bbox:${minLat},${minLon},${maxLat},${maxLon}]`;
  const query = `[out:json][timeout:120]${bboxClause};(nwr["resource"~"${CRITICAL_MINERAL_RESOURCES}",i][name];);out center tags;`;

  try {
    const data = await fetchOverpass(query);
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    for (const el of elements) {
      const lat = Number(el?.lat ?? el?.center?.lat);
      const lon = Number(el?.lon ?? el?.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const eid = `osm:mine:${el?.type || 'node'}:${el?.id || ''}`;
      if (seen.has(eid)) continue;
      seen.add(eid);
      const tags = el?.tags || {};
      const name = tags.name || tags.operator || `Mine ${el?.id || ''}`;
      const resource = tags.resource || '';
      nodes.push({
        id: eid,
        kind: 'mineral',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'osm',
        label: name,
        deposit_type: tags.landuse || tags.man_made || 'mine',
        site_status: tags['disused'] === 'yes' ? 'Disused' : (tags['abandoned'] === 'yes' ? 'Abandoned' : 'Active/Unknown'),
        mineral_type: resource,
        provenance: {
          source: 'OpenStreetMap',
          dataset: `resource=${resource}`,
          license: 'ODbL (OpenStreetMap contributors)',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: Overpass critical minerals fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadAirports(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];
  const seen = new Set();

  const isWorld = (maxLat - minLat > 160 && maxLon - minLon > 340);
  const bboxClause = isWorld ? '' : `[bbox:${minLat},${minLon},${maxLat},${maxLon}]`;
  const query = `[out:json][timeout:90]${bboxClause};(
    nwr[aeroway=aerodrome][iata][name];
    nwr[aeroway=aerodrome]["aerodrome:type"=international][name];
  );out center tags;`;

  try {
    const data = await fetchOverpass(query);
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    for (const el of elements) {
      const lat = Number(el?.lat ?? el?.center?.lat);
      const lon = Number(el?.lon ?? el?.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const eid = `osm:airport:${el?.type || 'node'}:${el?.id || ''}`;
      if (seen.has(eid)) continue;
      seen.add(eid);
      const tags = el?.tags || {};
      const name = tags.name || tags.official_name || `Airport ${el?.id || ''}`;
      const iata = tags.iata || '';
      nodes.push({
        id: eid,
        kind: 'airport',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'osm',
        label: iata ? `${name} (${iata})` : name,
        iata_code: iata,
        icao_code: tags.icao || '',
        provenance: {
          source: 'OpenStreetMap',
          dataset: 'aeroway=aerodrome',
          license: 'ODbL (OpenStreetMap contributors)',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: Overpass airports fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadSubstations(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];
  const seen = new Set();

  const isWorld = (maxLat - minLat > 160 && maxLon - minLon > 340);
  const bboxClause = isWorld ? '' : `[bbox:${minLat},${minLon},${maxLat},${maxLon}]`;
  const outLimit = isWorld ? 8000 : '';
  const query = `[out:json][timeout:90]${bboxClause};(
    nwr[power=substation][voltage~"[0-9]{6,}"][name];
    nwr[power=substation]["substation"="transmission"][name];
  );out center tags${outLimit ? ' ' + outLimit : ''};`;

  try {
    const data = await fetchOverpass(query);
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    for (const el of elements) {
      const lat = Number(el?.lat ?? el?.center?.lat);
      const lon = Number(el?.lon ?? el?.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const eid = `osm:substation:${el?.type || 'node'}:${el?.id || ''}`;
      if (seen.has(eid)) continue;
      seen.add(eid);
      const tags = el?.tags || {};
      const name = tags.name || tags.operator || `Substation ${el?.id || ''}`;
      const voltage = tags.voltage || '';
      nodes.push({
        id: eid,
        kind: 'substation',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'osm',
        label: name,
        voltage: voltage,
        operator: tags.operator || '',
        provenance: {
          source: 'OpenStreetMap',
          dataset: 'power=substation',
          license: 'ODbL (OpenStreetMap contributors)',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: Overpass substations fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadRefineries(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];
  const seen = new Set();

  const isWorld = (maxLat - minLat > 160 && maxLon - minLon > 340);
  const bboxClause = isWorld ? '' : `[bbox:${minLat},${minLon},${maxLat},${maxLon}]`;
  const query = `[out:json][timeout:90]${bboxClause};(
    nwr[man_made=petroleum_well][name];
    nwr[industrial=oil][name];
    nwr["industrial"="refinery"][name];
    nwr["man_made"="refinery"][name];
  );out center tags;`;

  try {
    const data = await fetchOverpass(query);
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    for (const el of elements) {
      const lat = Number(el?.lat ?? el?.center?.lat);
      const lon = Number(el?.lon ?? el?.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const eid = `osm:refinery:${el?.type || 'node'}:${el?.id || ''}`;
      if (seen.has(eid)) continue;
      seen.add(eid);
      const tags = el?.tags || {};
      const name = tags.name || tags.operator || `Refinery ${el?.id || ''}`;
      nodes.push({
        id: eid,
        kind: 'refinery',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'osm',
        label: name,
        operator: tags.operator || '',
        product: tags.product || 'petroleum',
        provenance: {
          source: 'OpenStreetMap',
          dataset: 'industrial=refinery',
          license: 'ODbL (OpenStreetMap contributors)',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: Overpass refineries fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

async function loadUniversities(bbox, budget, tenantId) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const warnings = [];
  const nodes = [];
  const seen = new Set();

  const isWorld = (maxLat - minLat > 160 && maxLon - minLon > 340);
  const bboxClause = isWorld ? '' : `[bbox:${minLat},${minLon},${maxLat},${maxLon}]`;
  const query = `[out:json][timeout:90]${bboxClause};(
    nwr[amenity=university]["wikidata"][name];
    nwr[amenity=university]["isced:level"~"6|7|8"][name];
  );out center tags;`;

  try {
    const data = await fetchOverpass(query);
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    for (const el of elements) {
      const lat = Number(el?.lat ?? el?.center?.lat);
      const lon = Number(el?.lon ?? el?.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!inBbox(lat, lon, minLat, minLon, maxLat, maxLon)) continue;
      const eid = `osm:university:${el?.type || 'node'}:${el?.id || ''}`;
      if (seen.has(eid)) continue;
      seen.add(eid);
      const tags = el?.tags || {};
      const name = tags.name || tags.official_name || `University ${el?.id || ''}`;
      nodes.push({
        id: eid,
        kind: 'university',
        lon, lat,
        count: 1,
        tenant_id: tenantId,
        source_id: 'osm',
        label: name,
        wikidata: tags.wikidata || '',
        website: tags.website || '',
        provenance: {
          source: 'OpenStreetMap',
          dataset: 'amenity=university',
          license: 'ODbL (OpenStreetMap contributors)',
        },
      });
      if (nodes.length >= budget) break;
    }
  } catch (e) {
    warnings.push(`degraded: Overpass universities fetch failed (${e?.message || e})`);
  }

  return { nodes, warnings };
}

function buildWlcgTopologyEdges(wlcgNodes) {
  const edges = [];
  const tier0 = wlcgNodes.find((n) => n.tier === 0);
  const tier1s = wlcgNodes.filter((n) => n.tier === 1);

  if (tier0) {
    for (const t1 of tier1s) {
      const d = haversineKm(tier0.lat, tier0.lon, t1.lat, t1.lon);
      edges.push({
        id: `edge:wlcg_backbone:${tier0.id}:${t1.id}`,
        from: tier0.id,
        to: t1.id,
        type: 'wlcg_backbone',
        semantic: 'compute',
        distance_km: Math.round(d * 100) / 100,
        evidence: { method: 'known_topology', source: 'WLCG', note: 'Tier-0 to Tier-1 backbone link' },
      });
    }
  }

  return edges;
}

// Grid index for O(1) spatial lookups when building proximity edges at scale (50k+ nodes).
// cellDeg ~ maxKm/111 so each cell is roughly maxKm km; neighbors = 3x3.
function buildNodeGrid(nodes, cellDeg) {
  const grid = new Map();
  if (!cellDeg || cellDeg <= 0) return grid;
  for (const n of nodes) {
    const lat = Number(n.lat);
    const lon = Number(n.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const key = `${Math.floor(lat / cellDeg)}_${Math.floor(lon / cellDeg)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(n);
  }
  return grid;
}

function getGridNeighborKeys(lat, lon, cellDeg) {
  const keys = new Set();
  const i = Math.floor(lat / cellDeg);
  const j = Math.floor(lon / cellDeg);
  for (let di = -1; di <= 1; di++) {
    for (let dj = -1; dj <= 1; dj++) {
      keys.add(`${i + di}_${j + dj}`);
    }
  }
  return keys;
}

function buildProximityEdges(allNodes, maxEdges, maxKm) {
  const edges = [];
  if (maxEdges <= 0 || !allNodes.length) return edges;

  const nodesByKind = {};
  for (const n of allNodes) {
    (nodesByKind[n.kind] ??= []).push(n);
  }

  const wlcgEdges = buildWlcgTopologyEdges(nodesByKind['wlcg'] || []);
  edges.push(...wlcgEdges);

  // Spatial index for large graphs: ~1 cell per maxKm so we only check nearby nodes.
  const cellDeg = Math.max(0.05, maxKm / 111);
  const gridByKind = {};
  for (const k of Object.keys(nodesByKind)) {
    gridByKind[k] = buildNodeGrid(nodesByKind[k], cellDeg);
  }

  const edgePairs = [
    // Digital infrastructure connections
    { from: 'facility', to: 'landing_point', type: 'facility_to_landing', km: maxKm, semantic: 'connectivity' },
    { from: 'facility', to: 'facility', type: 'facility_peering', km: Math.min(maxKm, 50), semantic: 'connectivity' },
    { from: 'ixp', to: 'facility', type: 'ixp_to_facility', km: Math.min(maxKm, 100), semantic: 'connectivity' },
    { from: 'ixp', to: 'landing_point', type: 'ixp_to_landing', km: maxKm, semantic: 'connectivity' },
    { from: 'ixp', to: 'ixp', type: 'ixp_peering', km: Math.max(maxKm, 500), semantic: 'connectivity' },
    { from: 'asn', to: 'ixp', type: 'asn_to_ixp', km: Math.max(maxKm, 200), semantic: 'connectivity' },
    { from: 'asn', to: 'facility', type: 'asn_to_facility', km: Math.max(maxKm, 150), semantic: 'connectivity' },
    { from: 'landing_point', to: 'landing_point', type: 'cable_route', km: Math.max(maxKm, 2000), semantic: 'connectivity' },

    // Research & computing grid
    { from: 'wlcg', to: 'facility', type: 'wlcg_to_facility', km: Math.max(maxKm, 200), semantic: 'compute' },
    { from: 'wlcg', to: 'wlcg', type: 'wlcg_tier_link', km: Math.max(maxKm, 5000), semantic: 'compute' },
    { from: 'university', to: 'wlcg', type: 'university_to_wlcg', km: Math.max(maxKm, 300), semantic: 'research' },
    { from: 'university', to: 'facility', type: 'university_to_facility', km: Math.max(maxKm, 100), semantic: 'research' },
    { from: 'university', to: 'university', type: 'research_collaboration', km: Math.max(maxKm, 1000), semantic: 'research' },

    // Power grid & energy infrastructure
    { from: 'nuclear', to: 'substation', type: 'nuclear_to_substation', km: Math.max(maxKm, 150), semantic: 'power' },
    { from: 'nuclear', to: 'facility', type: 'nuclear_to_facility', km: maxKm, semantic: 'power' },
    { from: 'substation', to: 'facility', type: 'substation_to_facility', km: Math.min(maxKm, 80), semantic: 'power' },
    { from: 'substation', to: 'substation', type: 'transmission_line', km: Math.max(maxKm, 200), semantic: 'power' },
    { from: 'refinery', to: 'substation', type: 'refinery_to_substation', km: Math.max(maxKm, 100), semantic: 'power' },

    // Logistics & supply chain — ports and cable landings to IXPs and data centers
    { from: 'port', to: 'ixp', type: 'port_to_ixp', km: maxKm, semantic: 'connectivity' },
    { from: 'port', to: 'facility', type: 'port_to_facility', km: maxKm, semantic: 'logistics' },
    { from: 'port', to: 'port', type: 'shipping_route', km: Math.max(maxKm, 3000), semantic: 'logistics' },
    { from: 'port', to: 'refinery', type: 'port_to_refinery', km: Math.max(maxKm, 150), semantic: 'logistics' },
    { from: 'landing_point', to: 'ixp', type: 'landing_to_ixp', km: maxKm, semantic: 'connectivity' },
    { from: 'landing_point', to: 'facility', type: 'landing_to_facility', km: maxKm, semantic: 'connectivity' },
    { from: 'airport', to: 'facility', type: 'airport_to_facility', km: Math.max(maxKm, 100), semantic: 'logistics' },
    { from: 'airport', to: 'port', type: 'airport_to_port', km: Math.max(maxKm, 150), semantic: 'logistics' },
    { from: 'airport', to: 'airport', type: 'flight_route', km: Math.max(maxKm, 5000), semantic: 'logistics' },
    { from: 'ftz', to: 'port', type: 'ftz_to_port', km: Math.max(maxKm, 150), semantic: 'logistics' },
    { from: 'ftz', to: 'airport', type: 'ftz_to_airport', km: Math.max(maxKm, 100), semantic: 'logistics' },

    { from: 'refinery', to: 'port', type: 'refinery_to_port', km: Math.max(maxKm, 200), semantic: 'supply_chain' },

    // Cross-domain critical infrastructure
    { from: 'airport', to: 'substation', type: 'airport_power', km: Math.min(maxKm, 50), semantic: 'power' },
    { from: 'port', to: 'substation', type: 'port_power', km: Math.min(maxKm, 80), semantic: 'power' },
    { from: 'university', to: 'airport', type: 'university_to_airport', km: Math.max(maxKm, 80), semantic: 'logistics' },
  ];

  const seen = new Set();
  const sameKindSeen = new Map();

  for (const pair of edgePairs) {
    const srcNodes = nodesByKind[pair.from] || [];
    const tgtNodes = nodesByKind[pair.to] || [];
    if (!srcNodes.length || !tgtNodes.length) continue;

    const isSameKind = pair.from === pair.to;
    const srcGrid = gridByKind[pair.from];
    const tgtGrid = gridByKind[pair.to];
    const useGrid = srcGrid && tgtGrid && (srcNodes.length > 500 || tgtNodes.length > 500);

    for (const src of srcNodes) {
      let best = null;
      let bestTgt = null;

      const candidates = useGrid
        ? (() => {
            const keys = getGridNeighborKeys(src.lat, src.lon, cellDeg);
            const out = [];
            for (const key of keys) {
              const list = tgtGrid.get(key);
              if (list) out.push(...list);
            }
            return out;
          })()
        : tgtNodes;

      for (const tgt of candidates) {
        if (isSameKind && src.id === tgt.id) continue;

        const d = haversineKm(src.lat, src.lon, tgt.lat, tgt.lon);
        if (d > pair.km) continue;

        if (isSameKind) {
          const sameKey = `${pair.type}:${src.id}`;
          if (sameKindSeen.has(sameKey)) continue;
        }

        if (best === null || d < best) {
          best = d;
          bestTgt = tgt;
        }
      }

      if (bestTgt && best !== null) {
        const key = [src.id, bestTgt.id].sort().join('|');
        const typeKey = `${pair.type}:${key}`;
        if (seen.has(typeKey)) continue;
        seen.add(typeKey);

        if (isSameKind) {
          sameKindSeen.set(`${pair.type}:${src.id}`, true);
          sameKindSeen.set(`${pair.type}:${bestTgt.id}`, true);
        }

        edges.push({
          id: `edge:${pair.type}:${src.id}:${bestTgt.id}`,
          from: src.id,
          to: bestTgt.id,
          type: pair.type,
          semantic: pair.semantic || 'proximity',
          distance_km: Math.round(best * 100) / 100,
          evidence: { method: 'nearest_neighbor', units: 'km', max_km: pair.km },
        });
        if (edges.length >= maxEdges) break;
      }
    }
    if (edges.length >= maxEdges) break;
  }

  return edges;
}

export async function onRequest({ params, request }) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
        'access-control-allow-headers': 'content-type',
      },
    });
  }

  const path = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');

  if (request.method === 'GET' && (path === 'health' || path === '/health')) {
    return jsonResponse({ ok: true, service: 'pages-v2-map', layers: ALL_LAYERS });
  }

  if (request.method === 'POST' && (path === 'lenses/live' || path === '/lenses/live')) {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'invalid JSON body' }, { status: 400 });
    }

    const bbox = Array.isArray(body?.bbox) ? body.bbox.map(Number) : null;
    if (!bbox || bbox.length !== 4 || bbox.some((x) => !Number.isFinite(x))) {
      return jsonResponse({ ok: false, error: 'bbox must be [minLon,minLat,maxLon,maxLat]' }, { status: 400 });
    }

    const fullDataset = Boolean(body?.full_dataset);
    // Full dataset: up to 100k nodes / 150k edges; sampled mode up to 10k/20k.
    const maxNodes = Math.max(1, Math.min(fullDataset ? 100000 : 10000, Number(body?.max_nodes ?? 2500) || 2500));
    const maxEdges = Math.max(0, Math.min(fullDataset ? 150000 : 20000, Number(body?.max_edges ?? 4000) || 4000));
    const maxKm = Math.max(1, Math.min(1000, Number(body?.max_km ?? 100) || 100));
    const tenantId = String(body?.tenant_id || 't1');

    const requested = Array.isArray(body?.layers) ? body.layers : ALL_LAYERS;
    const activeLayers = requested.filter((l) => ALL_LAYERS.includes(l));

    const budgets = {};
    if (fullDataset) {
      // Allow enough per-layer to hit maxNodes (e.g. 100k).
      const perLayer = Math.max(2000, Math.ceil(maxNodes / Math.max(1, activeLayers.length)));
      for (const l of activeLayers) {
        budgets[l] = perLayer;
      }
    } else {
      const totalWeight = activeLayers.reduce((s, l) => s + (LAYER_BUDGETS[l] || 0.1), 0);
      for (const l of activeLayers) {
        const w = (LAYER_BUDGETS[l] || 0.1) / totalWeight;
        const minForLayer = l === 'port' ? 200 : 5;
        budgets[l] = Math.max(minForLayer, Math.floor(maxNodes * w));
      }
    }

    const allNodes = [];
    const allWarnings = [];
    const layerCounts = {};
    const facCoords = new Map();

    // Load facilities first (needed for IXP coordinates)
    if (activeLayers.includes('facility')) {
      const result = await loadFacilities(bbox, budgets.facility, tenantId);
      for (const n of result.nodes) {
        allNodes.push(n);
        const facId = parseInt(n.id.replace('pdb:fac:', ''), 10);
        if (!isNaN(facId)) facCoords.set(facId, { lat: n.lat, lon: n.lon });
      }
      allWarnings.push(...result.warnings);
      layerCounts.facility = result.nodes.length;
    }

    // Non-Overpass layers (can run in parallel)
    const nonOverpassLayers = activeLayers.filter((l) => !['facility', 'nuclear', 'port', 'mineral'].includes(l));
    const nonOverpassResults = await Promise.allSettled(
      nonOverpassLayers.map(async (layer) => {
        let result;
        switch (layer) {
          case 'landing_point':
            result = await loadLandingPoints(bbox, budgets[layer], tenantId);
            break;
          case 'ixp':
            result = await loadIxps(bbox, budgets[layer], tenantId, facCoords);
            break;
          case 'asn':
            result = await loadAsns(bbox, budgets[layer], tenantId);
            break;
          case 'wlcg':
            result = loadWlcg(bbox, budgets[layer], tenantId);
            break;
          case 'ftz':
            result = loadFtzes(bbox, budgets[layer] || 50);
            break;
          default:
            result = { nodes: [], warnings: [`unknown layer: ${layer}`] };
        }
        return { layer, ...result };
      }),
    );

    for (const r of nonOverpassResults) {
      if (r.status === 'fulfilled') {
        const { layer, nodes, warnings } = r.value;
        allNodes.push(...nodes);
        allWarnings.push(...warnings);
        layerCounts[layer] = nodes.length;
      } else {
        const idx = nonOverpassResults.indexOf(r);
        const layer = nonOverpassLayers[idx];
        allWarnings.push(`degraded: ${layer} loader failed (${r.reason?.message || r.reason})`);
        layerCounts[layer] = 0;
      }
    }

    // Overpass layers (run sequentially with delay to avoid rate limiting)
    const overpassLayers = activeLayers.filter((l) => ['nuclear', 'port', 'mineral', 'airport', 'substation', 'refinery', 'university'].includes(l));
    for (let i = 0; i < overpassLayers.length; i++) {
      const layer = overpassLayers[i];
      if (i > 0) await new Promise((r) => setTimeout(r, 1500));
      try {
        let result;
        switch (layer) {
          case 'nuclear':
            result = await loadNuclear(bbox, budgets[layer], tenantId);
            break;
          case 'port':
            result = await loadPorts(bbox, budgets[layer], tenantId);
            break;
          case 'mineral':
            result = await loadMinerals(bbox, budgets[layer], tenantId);
            break;
          case 'airport':
            result = await loadAirports(bbox, budgets[layer], tenantId);
            break;
          case 'substation':
            result = await loadSubstations(bbox, budgets[layer], tenantId);
            break;
          case 'refinery':
            result = await loadRefineries(bbox, budgets[layer], tenantId);
            break;
          case 'university':
            result = await loadUniversities(bbox, budgets[layer], tenantId);
            break;
          default:
            result = { nodes: [], warnings: [] };
        }
        allNodes.push(...result.nodes);
        allWarnings.push(...result.warnings);
        layerCounts[layer] = result.nodes.length;
      } catch (e) {
        allWarnings.push(`degraded: ${layer} loader failed (${e?.message || e})`);
        layerCounts[layer] = 0;
      }
    }

    const edges = buildProximityEdges(allNodes, maxEdges, maxKm);

    if (!allNodes.length) {
      return jsonResponse({
        lens: 'live',
        nodes: [],
        edges: [],
        budgets: { max_nodes: maxNodes, max_edges: maxEdges },
        layer_counts: layerCounts,
        layers_available: ALL_LAYERS,
        warnings: allWarnings.length ? allWarnings : ['degraded: no real data sources available'],
      });
    }

    return jsonResponse({
      lens: 'live',
      nodes: allNodes.slice(0, maxNodes),
      edges,
      budgets: { 
        max_nodes: maxNodes, 
        max_edges: maxEdges,
        full_dataset: fullDataset,
        layer_budgets: budgets,
      },
      layer_counts: layerCounts,
      layers_available: ALL_LAYERS,
      data_mode: fullDataset ? 'full' : 'sampled',
      warnings: allWarnings,
      info: {
        sources: [
          'PeeringDB facilities',
          'TeleGeography landing points',
          'PeeringDB IXPs',
          'CAIDA AS Rank',
          'WLCG computing grid',
          'OSM nuclear power plants',
          'OSM shipping ports',
          'OSM critical mineral mines',
          'OSM international airports',
          'World Bank SEZ / US FTZ (Free Trade Zones)',
          'OSM high-voltage substations',
          'OSM oil refineries',
          'OSM research universities',
        ],
        edge_semantics: ['connectivity', 'compute', 'research', 'power', 'logistics', 'supply_chain'],
        note: fullDataset 
          ? 'Full dataset mode: all available data loaded for accurate predictions.' 
          : 'Sampled mode: data is budget-limited for faster visualization. Enable Full Dataset Mode for predictions.',
      },
    });
  }

  return jsonResponse({ ok: false, error: `Unknown route /api/v2-map/${path}` }, { status: 404 });
}
