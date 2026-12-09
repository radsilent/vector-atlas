// GeoJSON mirrors apps/web/src/data/*.json — kept under frontend/src/data so Vite resolves without @v2data.
// When updating datasets, sync: cp apps/web/src/data/*.json frontend/src/data/
import supercomputersData from '../data/supercomputers.json';
import aiStartupHubsData from '../data/aiStartupHubs.json';
import semiconductorFabsData from '../data/semiconductorFabs.json';
import aiCompaniesData from '../data/aiCompanies.json';
import researchLabsData from '../data/researchLabs.json';
import cloudRegionsData from '../data/cloudRegions.json';
import datacentersData from '../data/datacenters.json';
import forecastCoGData from '../data/forecastCoG.json';

const EMPTY_FC = { type: 'FeatureCollection', features: [] };
let cached = null;

export function loadAIInfrastructureData() {
  if (cached) return cached;
  try {
    cached = {
      supercomputers: supercomputersData || EMPTY_FC,
      aiStartupHubs: aiStartupHubsData || EMPTY_FC,
      semiconductorFabs: semiconductorFabsData || EMPTY_FC,
      aiCompanies: aiCompaniesData || EMPTY_FC,
      researchLabs: researchLabsData || EMPTY_FC,
      cloudRegions: cloudRegionsData || EMPTY_FC,
      datacenters: datacentersData || EMPTY_FC,
      forecastCoG: (forecastCoGData && typeof forecastCoGData === 'object')
        ? {
            type: 'FeatureCollection',
            features: forecastCoGData.features || [],
            methodology: forecastCoGData.methodology,
            region_centroids: forecastCoGData.region_centroids,
            data_sources: forecastCoGData.data_sources,
          }
        : EMPTY_FC,
    };
    return cached;
  } catch {
    return {
      supercomputers: EMPTY_FC, aiStartupHubs: EMPTY_FC, semiconductorFabs: EMPTY_FC,
      aiCompanies: EMPTY_FC, researchLabs: EMPTY_FC, cloudRegions: EMPTY_FC, datacenters: EMPTY_FC, forecastCoG: EMPTY_FC,
    };
  }
}
