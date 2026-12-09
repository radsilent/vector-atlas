/**
 * Earth Monitor — external monitoring resources (ClimateViewer-style)
 */

export const EARTH_MONITOR_LINKS = [
  {
    category: 'Alerts & Disaster',
    links: [
      { label: 'GDACS', url: 'https://www.gdacs.org/', desc: 'Global Disaster Alert Coordination' },
      { label: 'RSOE-EDIS', url: 'https://www.bbk.bme.hu/hir/emergency/', desc: 'Emergency and Disaster Information' },
      { label: 'NASA FIRMS', url: 'https://firms.modaps.eosdis.nasa.gov/map/', desc: 'Fire Information' },
      { label: 'USGS Earthquakes', url: 'https://earthquake.usgs.gov/earthquakes/map/', desc: 'Real-time earthquakes' },
    ],
  },
  {
    category: 'Flight Tracking',
    links: [
      { label: 'FlightRadar24', url: 'https://www.flightradar24.com/', desc: 'Live flight tracker' },
      { label: 'ADSB Exchange', url: 'https://globe.adsbexchange.com/', desc: 'ADS-B tracking' },
      { label: 'FlightAware', url: 'https://www.flightaware.com/live/', desc: 'Flight tracking' },
    ],
  },
  {
    category: 'Marine & Shipping',
    links: [
      { label: 'MarineTraffic', url: 'https://www.marinetraffic.com/', desc: 'Ship tracking' },
      { label: 'VesselFinder', url: 'https://www.vesselfinder.com/', desc: 'AIS positions' },
    ],
  },
  {
    category: 'Satellite & Weather',
    links: [
      { label: 'NASA Worldview', url: 'https://worldview.earthdata.nasa.gov/', desc: 'Satellite imagery' },
      { label: 'Zoom Earth', url: 'https://zoom.earth/', desc: 'Weather maps' },
      { label: 'Ventusky', url: 'https://www.ventusky.com/', desc: 'Wind and weather' },
      { label: 'Nullschool', url: 'https://earth.nullschool.net/', desc: 'Wind visualization' },
    ],
  },
  {
    category: 'Space & Research',
    links: [
      { label: 'Stuff In Space', url: 'https://stuffin.space/', desc: 'Satellite tracking' },
      { label: 'NOAA Space Weather', url: 'https://www.swpc.noaa.gov/', desc: 'Space weather' },
    ],
  },
];
