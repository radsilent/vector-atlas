# Vector Atlas

Tariff tracking for trucking and logistics teams: live US duty rates, tariff change alerts,
landed cost, border crossing waits, data pipelines and a trade graph, on a 3D globe.

Live at https://vectoratlas.app

## What it does

- **World view**: a Cesium globe with the duty each country's goods face, live CBP truck waits at
  every land crossing, the main ports and the trade lanes into the US.
- **Tariff lookup**: search the official USITC Harmonized Tariff Schedule by code or product and see
  the general rate, the USMCA rate and the Chapter 99 add-ons linked to each line.
- **Tariff alerts**: new and upcoming tariff actions from the Federal Register, and daily email digests
  for the codes you watch.
- **Landed cost**: duties and fees for a load, including Section 232 programs, the Section 301
  country-of-origin duty, MPF and HMF.
- **Border lanes**: live commercial wait times at US-Mexico and US-Canada crossings.
- **Freight hubs**: the 150 principal US seaports, rail intermodal ramps, air cargo terminals, Ro/Ro terminals and truck parking (BTS National Transportation Atlas Database), searchable, nearest-first, and on the globe.
- **Pipelines**: describe a pipeline in plain words and AI drafts it. Upload a shipments file or use a
  live feed; every build prices each load, runs health checks and writes a versioned, traceable
  trade graph.
- **User guide**: how each part works, with prompts to try.
- **Trade graph**: an object explorer and link-analysis canvas over shipments, HTS codes, countries,
  tariff programs, crossings and tariff notices, with what-if impact for a rate change.

All figures come from live public sources: USITC (hts.usitc.gov), the Federal Register API and CBP
Border Wait Times. Nothing is simulated.

## Stack

- Frontend: React + Vite, Cesium, sigma.js and graphology (`frontend/`)
- API: Cloudflare Pages Functions (`functions/`), D1 for watchlists, pipelines and the graph,
  Workers AI for pipeline drafting
- Scheduled work: a Cloudflare Worker (`alerts-worker/`) that runs daily pipelines and sends alert
  email through Cloudflare Email Sending

## Run it

```bash
npm run dev            # frontend dev server on :8082
npm run build:pages    # production build into dist/
npx wrangler pages dev dist   # serve the build with the Functions
```

D1 schemas are in `alerts-worker/schema*.sql`. Secrets (`SESSION_SECRET`) are set with
`wrangler pages secret put`; none are stored in this repository.

## Note

Section 232 programs on pipeline rows are inferred from the HTS chapter and are labelled as such.
Confirm classifications and duties with a licensed customs broker before relying on them.
