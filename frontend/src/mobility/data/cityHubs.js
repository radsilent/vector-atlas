import { COUNTRY_CENTROIDS, MOBILITY_GRAPH_COUNTRIES } from './countryCentroids.js';

/**
 * Capital + optional extra hubs per graph country (lon/lat deg).
 * Used for city-level visualization and path labeling; feasibility remains country-level.
 */
const COUNTRY_CAPITALS = {
  US: { name: 'Washington', lon: -77.0369, lat: 38.9072 },
  CA: { name: 'Ottawa', lon: -75.6972, lat: 45.4215 },
  MX: { name: 'Mexico City', lon: -99.1332, lat: 19.4326 },
  BR: { name: 'Brasília', lon: -47.8825, lat: -15.7942 },
  AR: { name: 'Buenos Aires', lon: -58.3816, lat: -34.6037 },
  GB: { name: 'London', lon: -0.1276, lat: 51.5074 },
  FR: { name: 'Paris', lon: 2.3522, lat: 48.8566 },
  DE: { name: 'Berlin', lon: 13.405, lat: 52.52 },
  IT: { name: 'Rome', lon: 12.4964, lat: 41.9028 },
  ES: { name: 'Madrid', lon: -3.7038, lat: 40.4168 },
  NL: { name: 'Amsterdam', lon: 4.9041, lat: 52.3676 },
  PL: { name: 'Warsaw', lon: 21.0122, lat: 52.2297 },
  SE: { name: 'Stockholm', lon: 18.0686, lat: 59.3293 },
  NO: { name: 'Oslo', lon: 10.7522, lat: 59.9139 },
  DK: { name: 'Copenhagen', lon: 12.5683, lat: 55.6761 },
  FI: { name: 'Helsinki', lon: 24.9384, lat: 60.1699 },
  CH: { name: 'Zürich', lon: 8.5417, lat: 47.3769 },
  AT: { name: 'Vienna', lon: 16.3738, lat: 48.2082 },
  PT: { name: 'Lisbon', lon: -9.1393, lat: 38.7223 },
  GR: { name: 'Athens', lon: 23.7275, lat: 37.9838 },
  TR: { name: 'Istanbul', lon: 28.9784, lat: 41.0082 },
  RU: { name: 'Moscow', lon: 37.6173, lat: 55.7558 },
  UA: { name: 'Kyiv', lon: 30.5234, lat: 50.4501 },
  IR: { name: 'Tehran', lon: 51.389, lat: 35.6892 },
  IL: { name: 'Tel Aviv', lon: 34.7818, lat: 32.0853 },
  SA: { name: 'Riyadh', lon: 46.6753, lat: 24.7136 },
  AE: { name: 'Dubai', lon: 55.2708, lat: 25.2048 },
  EG: { name: 'Cairo', lon: 31.2357, lat: 30.0444 },
  ZA: { name: 'Johannesburg', lon: 28.0473, lat: -26.2041 },
  NG: { name: 'Lagos', lon: 3.3792, lat: 6.5244 },
  KE: { name: 'Nairobi', lon: 36.8219, lat: -1.2921 },
  ET: { name: 'Addis Ababa', lon: 38.7469, lat: 9.032 },
  IN: { name: 'New Delhi', lon: 77.209, lat: 28.6139 },
  CN: { name: 'Beijing', lon: 116.4074, lat: 39.9042 },
  JP: { name: 'Tokyo', lon: 139.6917, lat: 35.6895 },
  KR: { name: 'Seoul', lon: 126.978, lat: 37.5665 },
  TW: { name: 'Taipei', lon: 121.5654, lat: 25.033 },
  HK: { name: 'Hong Kong', lon: 114.1733, lat: 22.2783 },
  SG: { name: 'Singapore', lon: 103.8198, lat: 1.3521 },
  MY: { name: 'Kuala Lumpur', lon: 101.6869, lat: 3.139 },
  ID: { name: 'Jakarta', lon: 106.8451, lat: -6.2088 },
  TH: { name: 'Bangkok', lon: 100.5018, lat: 13.7563 },
  VN: { name: 'Ho Chi Minh City', lon: 106.6297, lat: 10.8231 },
  PH: { name: 'Manila', lon: 120.9842, lat: 14.5995 },
  AU: { name: 'Sydney', lon: 151.2093, lat: -33.8688 },
  NZ: { name: 'Auckland', lon: 174.7633, lat: -36.8485 },
  PK: { name: 'Karachi', lon: 67.0011, lat: 24.8607 },
  BD: { name: 'Dhaka', lon: 90.4125, lat: 23.8103 },
  IQ: { name: 'Baghdad', lon: 44.3661, lat: 33.3152 },
  SY: { name: 'Damascus', lon: 36.2765, lat: 33.5138 },
  YE: { name: "Sana'a", lon: 44.2075, lat: 15.3694 },
  SD: { name: 'Khartoum', lon: 32.5599, lat: 15.5007 },
  LY: { name: 'Tripoli', lon: 13.1913, lat: 32.8872 },
  DZ: { name: 'Algiers', lon: 3.0588, lat: 36.7538 },
  MA: { name: 'Casablanca', lon: -7.5898, lat: 33.5731 },
  TN: { name: 'Tunis', lon: 10.1815, lat: 36.8065 },
  CL: { name: 'Santiago', lon: -70.6693, lat: -33.4489 },
  CO: { name: 'Bogotá', lon: -74.0721, lat: 4.711 },
  PE: { name: 'Lima', lon: -77.0428, lat: -12.0464 },
  VE: { name: 'Caracas', lon: -66.9036, lat: 10.4806 },
};

/** @type {Record<string, Array<{ name: string, lon: number, lat: number }>>} */
const EXTRA_CITIES = {
  US: [
    { name: 'New York', lon: -74.006, lat: 40.7128 },
    { name: 'Los Angeles', lon: -118.2437, lat: 34.0522 },
    { name: 'Chicago', lon: -87.6298, lat: 41.8781 },
    { name: 'Miami', lon: -80.1918, lat: 25.7617 },
    { name: 'San Francisco', lon: -122.4194, lat: 37.7749 },
    { name: 'Seattle', lon: -122.3321, lat: 47.6062 },
    { name: 'Boston', lon: -71.0598, lat: 42.3601 },
    { name: 'Houston', lon: -95.3698, lat: 29.7604 },
  ],
  CA: [
    { name: 'Toronto', lon: -79.3832, lat: 43.6532 },
    { name: 'Vancouver', lon: -123.1216, lat: 49.2827 },
    { name: 'Montreal', lon: -73.5673, lat: 45.5017 },
    { name: 'Calgary', lon: -114.0719, lat: 51.0447 },
  ],
  MX: [
    { name: 'Monterrey', lon: -100.3161, lat: 25.6866 },
    { name: 'Guadalajara', lon: -103.3496, lat: 20.6597 },
    { name: 'Tijuana', lon: -117.0382, lat: 32.5149 },
    { name: 'Cancún', lon: -86.8515, lat: 21.1619 },
  ],
  BR: [
    { name: 'São Paulo', lon: -46.6333, lat: -23.5505 },
    { name: 'Rio de Janeiro', lon: -43.1729, lat: -22.9068 },
    { name: 'Belo Horizonte', lon: -43.9378, lat: -19.9167 },
    { name: 'Curitiba', lon: -49.2733, lat: -25.4284 },
    { name: 'Porto Alegre', lon: -51.2177, lat: -30.0346 },
  ],
  GB: [
    { name: 'Manchester', lon: -2.2426, lat: 53.4808 },
    { name: 'Edinburgh', lon: -3.1883, lat: 55.9533 },
    { name: 'Birmingham', lon: -1.8904, lat: 52.4862 },
    { name: 'Bristol', lon: -2.5879, lat: 51.4545 },
    { name: 'Liverpool', lon: -2.9916, lat: 53.4084 },
    { name: 'Glasgow', lon: -4.2518, lat: 55.8642 },
  ],
  FR: [
    { name: 'Lyon', lon: 4.8357, lat: 45.764 },
    { name: 'Marseille', lon: 5.3698, lat: 43.2965 },
    { name: 'Bordeaux', lon: -0.5792, lat: 44.8378 },
    { name: 'Toulouse', lon: 1.4442, lat: 43.6047 },
    { name: 'Nice', lon: 7.2620, lat: 43.7102 },
  ],
  DE: [
    { name: 'Munich', lon: 11.582, lat: 48.1351 },
    { name: 'Frankfurt', lon: 8.6821, lat: 50.1109 },
    { name: 'Hamburg', lon: 9.9937, lat: 53.5511 },
    { name: 'Cologne', lon: 6.9531, lat: 50.9352 },
    { name: 'Stuttgart', lon: 9.1829, lat: 48.7758 },
  ],
  IT: [
    { name: 'Milan', lon: 9.19, lat: 45.4642 },
    { name: 'Naples', lon: 14.2681, lat: 40.8518 },
    { name: 'Turin', lon: 7.6869, lat: 45.0703 },
    { name: 'Florence', lon: 11.2558, lat: 43.7696 },
    { name: 'Venice', lon: 12.3155, lat: 45.4408 },
  ],
  ES: [
    { name: 'Barcelona', lon: 2.1734, lat: 41.3851 },
    { name: 'Valencia', lon: -0.3763, lat: 39.4699 },
    { name: 'Seville', lon: -5.9845, lat: 37.3891 },
    { name: 'Bilbao', lon: -2.9349, lat: 43.2627 },
  ],
  NL: [
    { name: 'Rotterdam', lon: 4.4777, lat: 51.9244 },
    { name: 'The Hague', lon: 4.3007, lat: 52.0705 },
    { name: 'Utrecht', lon: 5.1214, lat: 52.0907 },
    { name: 'Eindhoven', lon: 5.4778, lat: 51.4416 },
  ],
  PL: [
    { name: 'Kraków', lon: 19.945, lat: 50.0647 },
    { name: 'Gdańsk', lon: 18.6466, lat: 54.352 },
    { name: 'Wrocław', lon: 17.0385, lat: 51.1079 },
    { name: 'Poznań', lon: 16.9252, lat: 52.4064 },
    { name: 'Łódź', lon: 19.4560, lat: 51.7592 },
  ],
  SE: [
    { name: 'Gothenburg', lon: 11.9746, lat: 57.7089 },
    { name: 'Malmö', lon: 13.0000, lat: 55.6050 },
    { name: 'Uppsala', lon: 17.6389, lat: 59.8586 },
  ],
  NO: [
    { name: 'Bergen', lon: 5.3242, lat: 60.3913 },
    { name: 'Trondheim', lon: 10.3951, lat: 63.4305 },
    { name: 'Stavanger', lon: 5.7331, lat: 58.9700 },
  ],
  DK: [
    { name: 'Aarhus', lon: 10.2039, lat: 56.1629 },
    { name: 'Odense', lon: 10.3959, lat: 55.4038 },
    { name: 'Aalborg', lon: 9.9217, lat: 57.0488 },
  ],
  FI: [
    { name: 'Tampere', lon: 23.7871, lat: 61.4978 },
    { name: 'Turku', lon: 22.2687, lat: 60.4518 },
    { name: 'Oulu', lon: 25.4712, lat: 65.0121 },
  ],
  CH: [{ name: 'Geneva', lon: 6.1432, lat: 46.2044 }, { name: 'Basel', lon: 7.5886, lat: 47.5596 }],
  AT: [
    { name: 'Graz', lon: 15.4395, lat: 47.0707 },
    { name: 'Salzburg', lon: 13.0550, lat: 47.8095 },
    { name: 'Innsbruck', lon: 11.3938, lat: 47.2692 },
  ],
  PT: [
    { name: 'Porto', lon: -8.6291, lat: 41.1579 },
    { name: 'Faro', lon: -7.9304, lat: 37.0194 },
    { name: 'Funchal', lon: -16.9058, lat: 32.6669 },
  ],
  GR: [
    { name: 'Thessaloniki', lon: 22.9444, lat: 40.6401 },
    { name: 'Patras', lon: 21.7346, lat: 38.2466 },
    { name: 'Heraklion', lon: 25.1442, lat: 35.3387 },
  ],
  TR: [
    { name: 'Ankara', lon: 32.8597, lat: 39.9334 },
    { name: 'Izmir', lon: 27.1428, lat: 38.4237 },
    { name: 'Antalya', lon: 30.7133, lat: 36.8969 },
    { name: 'Bursa', lon: 29.0608, lat: 40.1885 },
  ],
  RU: [
    { name: 'Saint Petersburg', lon: 30.3141, lat: 59.9343 },
    { name: 'Novosibirsk', lon: 82.9346, lat: 55.0084 },
    { name: 'Vladivostok', lon: 131.8855, lat: 43.1332 },
    { name: 'Kazan', lon: 49.1221, lat: 55.7887 },
    { name: 'Sochi', lon: 39.7233, lat: 43.5855 },
  ],
  UA: [
    { name: 'Lviv', lon: 24.0315, lat: 49.8397 },
    { name: 'Odesa', lon: 30.7326, lat: 46.4825 },
    { name: 'Kharkiv', lon: 36.2304, lat: 49.9935 },
    { name: 'Dnipro', lon: 35.0462, lat: 48.4647 },
  ],
  IR: [
    { name: 'Isfahan', lon: 51.6750, lat: 32.6546 },
    { name: 'Shiraz', lon: 52.5314, lat: 29.5918 },
    { name: 'Tabriz', lon: 46.2919, lat: 38.0962 },
  ],
  IL: [
    { name: 'Haifa', lon: 34.9896, lat: 32.7940 },
    { name: 'Tel Aviv', lon: 34.7818, lat: 32.0853 },
    { name: 'Beer Sheva', lon: 34.7915, lat: 31.2518 },
  ],
  SA: [
    { name: 'Jeddah', lon: 39.1825, lat: 21.4858 },
    { name: 'Mecca', lon: 39.8262, lat: 21.4225 },
    { name: 'Medina', lon: 39.6111, lat: 24.5247 },
    { name: 'Dammam', lon: 50.1022, lat: 26.4207 },
  ],
  AE: [
    { name: 'Abu Dhabi', lon: 54.3773, lat: 24.4539 },
    { name: 'Sharjah', lon: 55.4121, lat: 25.3573 },
    { name: 'Ajman', lon: 55.4456, lat: 25.4052 },
  ],
  EG: [
    { name: 'Alexandria', lon: 29.9187, lat: 31.2001 },
    { name: 'Giza', lon: 31.2089, lat: 30.0131 },
    { name: 'Luxor', lon: 32.6396, lat: 25.6872 },
  ],
  ZA: [
    { name: 'Cape Town', lon: 18.4241, lat: -33.9249 },
    { name: 'Durban', lon: 31.0292, lat: -29.8587 },
    { name: 'Pretoria', lon: 28.2283, lat: -25.7479 },
  ],
  NG: [
    { name: 'Abuja', lon: 7.4951, lat: 9.0579 },
    { name: 'Port Harcourt', lon: 7.0498, lat: 4.8156 },
    { name: 'Kano', lon: 8.5167, lat: 12.0022 },
  ],
  KE: [
    { name: 'Mombasa', lon: 39.6643, lat: -4.0437 },
    { name: 'Kisumu', lon: 34.7520, lat: -0.1022 },
  ],
  ET: [
    { name: 'Dire Dawa', lon: 41.8662, lat: 9.5930 },
    { name: 'Mekelle', lon: 39.4753, lat: 13.4967 },
  ],
  IN: [
    { name: 'Mumbai', lon: 72.8777, lat: 19.076 },
    { name: 'Bangalore', lon: 77.5946, lat: 12.9716 },
    { name: 'Chennai', lon: 80.2707, lat: 13.0827 },
    { name: 'Hyderabad', lon: 78.4867, lat: 17.3850 },
    { name: 'Kolkata', lon: 88.3639, lat: 22.5726 },
    { name: 'Pune', lon: 73.8563, lat: 18.5204 },
    { name: 'Ahmedabad', lon: 72.5714, lat: 23.0225 },
  ],
  CN: [
    { name: 'Shanghai', lon: 121.4737, lat: 31.2304 },
    { name: 'Shenzhen', lon: 114.0579, lat: 22.5431 },
    { name: 'Guangzhou', lon: 113.2644, lat: 23.1291 },
    { name: 'Chengdu', lon: 104.0665, lat: 30.5723 },
    { name: 'Wuhan', lon: 114.3055, lat: 30.5931 },
    { name: 'Xi\'an', lon: 108.9402, lat: 34.3416 },
    { name: 'Hangzhou', lon: 120.1551, lat: 30.2741 },
    { name: 'Tianjin', lon: 117.2005, lat: 39.0842 },
  ],
  JP: [
    { name: 'Osaka', lon: 135.5023, lat: 34.6937 },
    { name: 'Fukuoka', lon: 130.4017, lat: 33.5904 },
    { name: 'Nagoya', lon: 136.9066, lat: 35.1815 },
    { name: 'Sapporo', lon: 141.3469, lat: 43.0618 },
    { name: 'Yokohama', lon: 139.6380, lat: 35.4437 },
  ],
  KR: [
    { name: 'Busan', lon: 129.0756, lat: 35.1796 },
    { name: 'Incheon', lon: 126.7052, lat: 37.4563 },
    { name: 'Daegu', lon: 128.5912, lat: 35.8714 },
  ],
  TW: [
    { name: 'Kaohsiung', lon: 120.3014, lat: 22.6273 },
    { name: 'Taichung', lon: 120.6736, lat: 24.1477 },
  ],
  MY: [
    { name: 'George Town', lon: 100.3352, lat: 5.4164 },
    { name: 'Johor Bahru', lon: 103.7578, lat: 1.4927 },
    { name: 'Ipoh', lon: 101.0901, lat: 4.5975 },
  ],
  ID: [
    { name: 'Surabaya', lon: 112.7521, lat: -7.2575 },
    { name: 'Bandung', lon: 107.6191, lat: -6.9175 },
    { name: 'Medan', lon: 98.6711, lat: 3.5952 },
    { name: 'Semarang', lon: 110.4381, lat: -6.9667 },
  ],
  TH: [
    { name: 'Chiang Mai', lon: 98.9849, lat: 18.7883 },
    { name: 'Phuket', lon: 98.3984, lat: 7.8804 },
    { name: 'Khon Kaen', lon: 102.8411, lat: 16.4322 },
  ],
  VN: [
    { name: 'Hanoi', lon: 105.8412, lat: 21.0278 },
    { name: 'Da Nang', lon: 108.2022, lat: 16.0544 },
    { name: 'Can Tho', lon: 105.7469, lat: 10.0452 },
  ],
  PH: [
    { name: 'Cebu', lon: 123.8944, lat: 10.3157 },
    { name: 'Davao', lon: 125.6128, lat: 7.0731 },
    { name: 'Iloilo', lon: 122.5621, lat: 10.7202 },
  ],
  AU: [
    { name: 'Melbourne', lon: 144.9631, lat: -37.8136 },
    { name: 'Brisbane', lon: 153.0251, lat: -27.4698 },
    { name: 'Perth', lon: 115.8605, lat: -31.9505 },
    { name: 'Adelaide', lon: 138.6007, lat: -34.9285 },
    { name: 'Gold Coast', lon: 153.4000, lat: -28.0167 },
  ],
  NZ: [
    { name: 'Wellington', lon: 174.7772, lat: -41.2866 },
    { name: 'Christchurch', lon: 172.6362, lat: -43.5321 },
    { name: 'Hamilton', lon: 175.2793, lat: -37.7870 },
  ],
  PK: [
    { name: 'Lahore', lon: 74.3587, lat: 31.5204 },
    { name: 'Islamabad', lon: 73.0479, lat: 33.6844 },
    { name: 'Faisalabad', lon: 73.0846, lat: 31.4181 },
  ],
  BD: [
    { name: 'Chittagong', lon: 91.8312, lat: 22.3569 },
    { name: 'Khulna', lon: 89.5647, lat: 22.8098 },
  ],
  IQ: [
    { name: 'Basra', lon: 47.7821, lat: 30.5085 },
    { name: 'Erbil', lon: 44.0089, lat: 36.1911 },
    { name: 'Mosul', lon: 43.1300, lat: 36.3450 },
  ],
  DZ: [
    { name: 'Oran', lon: -0.6417, lat: 35.6969 },
    { name: 'Constantine', lon: 6.6147, lat: 36.3650 },
  ],
  MA: [
    { name: 'Rabat', lon: -6.8498, lat: 34.0209 },
    { name: 'Fez', lon: -4.9824, lat: 34.0181 },
    { name: 'Tangier', lon: -5.8136, lat: 35.7595 },
  ],
  CL: [
    { name: 'Valparaíso', lon: -71.6197, lat: -33.0472 },
    { name: 'Concepción', lon: -73.0498, lat: -36.8269 },
    { name: 'La Serena', lon: -71.2497, lat: -29.9027 },
  ],
  CO: [
    { name: 'Medellín', lon: -75.5636, lat: 6.2442 },
    { name: 'Cali', lon: -76.5225, lat: 3.4516 },
    { name: 'Cartagena', lon: -75.5144, lat: 10.3910 },
  ],
  PE: [
    { name: 'Arequipa', lon: -71.5350, lat: -16.4090 },
    { name: 'Trujillo', lon: -79.0290, lat: -8.1116 },
    { name: 'Cusco', lon: -71.9675, lat: -13.5319 },
  ],
  AR: [
    { name: 'Córdoba', lon: -64.1811, lat: -31.4201 },
    { name: 'Rosario', lon: -60.6393, lat: -32.9468 },
    { name: 'Mendoza', lon: -68.8272, lat: -32.8895 },
  ],
  VE: [
    { name: 'Maracaibo', lon: -71.6124, lat: 10.6427 },
    { name: 'Valencia', lon: -68.0074, lat: 10.1620 },
    { name: 'Barquisimeto', lon: -69.3226, lat: 10.0647 },
  ],
  SY: [{ name: 'Aleppo', lon: 37.1343, lat: 36.2021 }],
  YE: [{ name: 'Aden', lon: 45.0187, lat: 12.7855 }],
  SD: [{ name: 'Port Sudan', lon: 37.2164, lat: 19.6158 }],
  LY: [{ name: 'Benghazi', lon: 20.0686, lat: 32.1194 }],
  TN: [{ name: 'Sfax', lon: 10.7689, lat: 34.7406 }],
};

function slugify(name) {
  const s = String(name)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return s || 'City';
}

function hubFrom(iso2, row) {
  const slug = slugify(row.name);
  return {
    id: `${iso2}:${slug}`,
    countryIso2: iso2,
    name: row.name,
    lon: row.lon,
    lat: row.lat,
  };
}

/** @type {Record<string, import('../types.js').CityHub[]>} */
export const CITIES_BY_COUNTRY = (() => {
  /** @type {Record<string, import('../types.js').CityHub[]>} */
  const out = {};
  for (const iso of MOBILITY_GRAPH_COUNTRIES) {
    const cap = COUNTRY_CAPITALS[iso];
    const extra = EXTRA_CITIES[iso] || [];
    const [clon, clat] = COUNTRY_CENTROIDS[iso] || [0, 0];
    const primary = cap ? hubFrom(iso, cap) : { id: `${iso}:Hub`, countryIso2: iso, name: iso, lon: clon, lat: clat };
    const extras = extra.map((e) => hubFrom(iso, e));
    const seen = new Set([primary.id]);
    const list = [primary];
    for (const c of extras) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        list.push(c);
      }
    }
    out[iso] = list;
  }
  return out;
})();

/** @type {Map<string, import('../types.js').CityHub>} */
const BY_ID = new Map();
for (const iso of MOBILITY_GRAPH_COUNTRIES) {
  for (const c of CITIES_BY_COUNTRY[iso] || []) {
    BY_ID.set(c.id, c);
  }
}

/**
 * @param {string} iso2
 * @returns {import('../types.js').CityHub[]}
 */
export function citiesInCountry(iso2) {
  return CITIES_BY_COUNTRY[iso2] || [];
}

/**
 * @param {string} cityId e.g. UA:Kyiv
 * @returns {import('../types.js').CityHub | null}
 */
export function getCityById(cityId) {
  if (!cityId) return null;
  return BY_ID.get(String(cityId)) || null;
}

/**
 * @param {string} iso2
 * @returns {import('../types.js').CityHub}
 */
export function defaultCityForCountry(iso2) {
  const list = citiesInCountry(iso2);
  if (list.length) return list[0];
  const [lon, lat] = COUNTRY_CENTROIDS[iso2] || [0, 0];
  return { id: `${iso2}:Hub`, countryIso2: iso2, name: iso2, lon, lat };
}

/**
 * @param {string} cityId
 * @param {string} iso2
 */
export function cityIdBelongsToCountry(cityId, iso2) {
  const c = getCityById(cityId);
  return Boolean(c && c.countryIso2 === iso2);
}

/**
 * All city hubs in the mobility graph (for map drawing).
 * @returns {import('../types.js').CityHub[]}
 */
export function allCityHubs() {
  return MOBILITY_GRAPH_COUNTRIES.flatMap((iso) => citiesInCountry(iso));
}
