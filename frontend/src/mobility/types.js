/**
 * @typedef {Object} CityHub
 * @property {string} id stable key e.g. "PL:Warsaw"
 * @property {string} countryIso2 ISO 3166-1 alpha-2
 * @property {string} name display name
 * @property {number} lon degrees
 * @property {number} lat degrees
 */

/**
 * @typedef {Object} MobilityScenario
 * @property {string} originCountry ISO 3166-1 alpha-2
 * @property {string} [originCityId] e.g. "UA:Kyiv" — must be in origin country
 * @property {string} [preferredDestinationCityId] optional fixed final city (must match preferred / target country)
 * @property {string[]} citizenships — ISO2 passports you hold (migration friction)
 * @property {string[]} [potentialCitizenships] — ISO2 for UI only (descent, naturalization, etc.)
 * @property {'low'|'medium'|'high'} capitalMobilityLevel
 * @property {'none'|'partial'|'full'} remoteWorkCapability
 * @property {number} riskToleranceScore 0..1
 * @property {{ cold?: number, temperate?: number, warm?: number }} climatePreferenceProfile sums ~1
 * @property {number} languageAdaptabilityScore 0..1
 * @property {number} maximumRelocationSteps >=1
 * @property {number} planningHorizonYears >=1
 * @property {string} [workSector] key from WORK_SECTORS (livelihoodEconomics)
 * @property {boolean} [requiresLocalEmployment] if true, optimize for local job market fit
 * @property {'liquid_assets'|'runway_months'} [financialInputMode] how savings are specified (default liquid_assets)
 * @property {number} [runwayMonthsBaseline] months of runway at baseline monthly spend (used when financialInputMode is runway_months)
 * @property {number} [liquidAssetsUsd] portable liquidity for runway modeling (used when financialInputMode is liquid_assets)
 * @property {number} [monthlyEssentialSpendUsd] home-country or baseline monthly burn in USD
 * @property {string} [preferredDestinationIso2] optional fixed final country (must be in graph)
 * @property {'any'|'commercial_sea'|'private_yacht_port'} [exitCorridorPreference]
 *   how you picture leaving / corridor mode — softens timeline heuristics for sea vs default multimodal
 */

/**
 * @typedef {Object} CountryWorldSignals
 * @property {number} militaryTargetExposure 0..1 higher = worse
 * @property {number} economicResilience 0..1
 * @property {number} migrationAccessibility 0..1
 * @property {number} infrastructureContinuity 0..1
 * @property {number} politicalStability 0..1
 * @property {number} resourceSelfSufficiency 0..1
 * @property {number} corridorFailureLikelihood 0..1
 */

/**
 * @typedef {Object} WorldState
 * @property {Record<string, CountryWorldSignals>} byCountry
 * @property {(from: string, to: string) => number} relocationCostMatrix
 * @property {number | null} migrationSaturationSignal future hook
 * @property {number} asOfEpochMs
 */

/**
 * @typedef {Object} SimulationModifiers
 * @property {number} militaryEscalationDelta -1..1 added to exposure
 * @property {number} migrationRegimeTighteningDelta -1..1 reduces accessibility
 * @property {number} financialFragmentationDelta -1..1 hits resilience
 * @property {number} supplyChainDisruptionDelta -1..1 hits infrastructure continuity
 *
 * In the Global mobility UI, effective modifiers are usually `mergeSystematicAndAdjustments()`
 * from `systematicStressSimulation.js`: a data-derived baseline (ACLED + disruptions + country priors)
 * plus user adjustment sliders.
 */

export {};
