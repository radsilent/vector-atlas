import React, { useState } from 'react';
import { colors, fonts } from '../theme.js';
import { button } from '../tariffs/ui.jsx';

/** User guide: what each part of Vector Atlas does and how to use it, with jump links into the app. */

const SECTIONS = [
  {
    id: 'start', title: 'Getting started', tab: null,
    intro: 'Vector Atlas tracks US tariffs for trucking and logistics teams: what a product pays at the border, what is changing, and what a load costs to bring in. Every figure comes from live public sources: the USITC Harmonized Tariff Schedule, the Federal Register and CBP Border Wait Times. Nothing is simulated.',
    steps: [
      'Look around without an account: the world view, tariff lookup, tariff alerts, landed cost and border lanes are open to everyone.',
      'Sign in with your email to save things. You get a 6-digit code by email; there is no password. Signing in unlocks watched codes with email alerts, pipelines and the trade graph.',
      'Use the tabs along the top. On a phone they sit along the bottom.',
    ],
    note: 'Vector Atlas is an early tool, not customs advice. Confirm classifications and duties with a licensed customs broker before you rely on them.',
  },
  {
    id: 'globe', title: 'World view', tab: 'globe',
    intro: 'A 3D globe of the US tariff picture.',
    steps: [
      'Countries are shaded by the extra duty their goods face (the Section 301 country-of-origin layer). Click a country for its rate and the legal heading.',
      'Dots on the US borders are commercial truck crossings, colored by the current CBP wait. Click one for the wait times.',
      'Lines are the main trade lanes into the US; squares are major ports.',
      'Switch the map between Satellite, Dark and Light at the top left, and jump to World, US-Mexico, US-Canada or Asia.',
      'The right-hand panel lists the slowest crossings right now and the latest tariff actions.',
    ],
  },
  {
    id: 'lookup', title: 'Tariff lookup', tab: 'lookup',
    intro: 'Find the duty on a product in the official Harmonized Tariff Schedule.',
    steps: [
      'Search by HTS code (for example 4011.20) or by words (for example "truck tires").',
      'Each line shows the general rate, the USMCA rate for qualifying Mexican and Canadian goods, and any Chapter 99 add-ons the schedule links to it.',
      'Click Landed cost on a line to price a load of it.',
      'Click Watch to save the code. Signed in, you get an email when its rates or add-ons change, or when a new Federal Register notice cites it.',
    ],
    note: 'Section 232 duties (steel, aluminum, copper, autos and parts) are set by product lists and are not always linked to a line in the schedule. Check the landed cost table for them.',
  },
  {
    id: 'alerts', title: 'Tariff alerts', tab: 'alerts',
    intro: 'New and upcoming tariff actions from the Federal Register: USTR, CBP, the International Trade Administration and the President.',
    steps: [
      'Filter by keyword (a product word or HTS code, for example steel or 8708), by country, and by how many days back to look.',
      'Open any notice on federalregister.gov for the full text.',
      'Watched codes and the daily email digest are managed from Tariff lookup (sign in first). Digests go out once a day, around 6 am Pacific, only when something changed.',
    ],
  },
  {
    id: 'cost', title: 'Landed cost', tab: 'cost',
    intro: 'Duties and fees for one load.',
    steps: [
      'Enter the HTS code, country of origin, customs value and mode (truck, rail, ocean or air). Add freight and insurance if you want an all-in figure.',
      'The calculator adds the general duty, the Section 301 country duty, any Section 232 program you tick, the Merchandise Processing Fee (MPF) and, for ocean loads, the Harbor Maintenance Fee.',
      'Tick USMCA for qualifying goods from Mexico or Canada; the general duty and MPF drop away.',
      'Copy the summary to paste into a quote or an email.',
    ],
    note: 'Antidumping and countervailing duties are not included. Fee amounts follow the current CBP fiscal year.',
  },
  {
    id: 'lanes', title: 'Border lanes', tab: 'lanes',
    intro: 'Live commercial truck wait times at every US-Mexico and US-Canada land crossing, from CBP.',
    steps: [
      'The map and list refresh every 5 minutes. Standard and FAST lane waits are shown where CBP reports them.',
      'Recent tariff actions that name Mexico or Canada appear alongside, so you can see what affects each border.',
    ],
  },
  {
    id: 'hubs', title: 'Freight hubs', tab: 'hubs',
    intro: 'Pickup and drop points across the US: the 150 principal seaports, rail intermodal ramps (container and trailer terminals), air cargo terminals, Ro/Ro vehicle terminals and interstate truck parking, from the BTS National Transportation Atlas Database.',
    steps: [
      'Turn types on and off with the colored chips, filter by state, and search by name, city, railroad, operator or highway.',
      'Type any US city (Dallas, TX), a crossing or coordinates (27.5, -99.5) in the distance box to list the nearest hubs first, with miles.',
      'Click a row for the address, railroads, operators or truck spaces, and a Google Maps link.',
      'Click Show on globe to fly the world view to it. The same hubs are layers on the world view; seaports and rail ramps are on by default.',
    ],
    note: 'These are federal records, some last updated between 2018 and 2022. Call ahead to confirm hours and services before you send a truck.',
  },
  {
    id: 'pipelines', title: 'Pipelines', tab: 'pipelines',
    intro: 'Pipelines turn your shipment files, or a live feed, into priced, checked data in the trade graph. You can build and change them by describing what you want. Sign in to use them.',
    steps: [
      'Click New and describe the pipeline in a sentence. Attach a CSV or Excel file of loads if you have one; any column names work.',
      'The AI picks the source (your file, tariff notices or border waits), names the pipeline, maps your columns and sets a schedule, then explains its plan. Check it, adjust anything, and click Create and build.',
      'The build graph shows each stage with live counts. Click a stage to see its details on the right; the map stage is editable.',
      'The tabs at the bottom show the data at each stage (Preview), the column types (Schema), the health checks run on every build, and the build history.',
      'To change a pipeline, type in the Ask AI bar, for example "treat rows with no mode as rail". It lists exactly what would change; nothing changes until you click Apply and rebuild.',
      'Upload new version adds a new file without losing the old one. Schedule daily rebuilds it every morning.',
      'Map a pickup, delivery or crossing column and each load is linked in the trade graph to its nearest freight hubs within 150 miles: seaports for ocean, air cargo for air, rail ramps for rail, and rail ramps plus truck parking for truck and at border crossings. Locations can be any US city (City, ST), a crossing or hub name, or coordinates (32.78, -96.80); any that do not match are listed in the health checks.',
    ],
    prompts: [
      'Price our northbound truck loads from Mexico. They qualify for USMCA. Rebuild it daily.',
      'Every morning, pull new Federal Register tariff notices and link them to the countries they name',
      'Track truck wait times at the border crossings',
      'treat rows with no mode as rail',
      'stop running it automatically',
    ],
    note: 'Section 232 on file rows is inferred from the tariff chapter and is labelled as inferred. Up to 25 pipelines per account and 5,000 rows per file.',
  },
  {
    id: 'graph', title: 'Trade graph', tab: 'graph',
    intro: 'Everything your pipelines produce, connected: shipments, HTS codes, countries, tariff programs, crossings and tariff notices.',
    steps: [
      'Click any object (a dot) for its properties, its links grouped by type, and which build produced it.',
      'Click any link (a line) to see what it connects and what it means, for example a shipment subject to a Section 232 program, with the rate and dollars.',
      'Double-click an object, or choose Investigation, to start from just that object and expand outward one step at a time.',
      'Use the left panel to search, hide object or link types, and browse lists.',
      'Customize colors objects by type, duty rate, origin or pipeline, sizes them by links, value or duties, and changes the layout and labels. Save a setup under Views.',
      'Switch to Table for a sortable list with the columns you choose.',
      'On a country, code or program, the what-if box shows what a rate change would cost across your loads.',
    ],
  },
  {
    id: 'faq', title: 'Questions', tab: null,
    qa: [
      ['Where does the data come from?', 'The USITC Harmonized Tariff Schedule (hts.usitc.gov), the Federal Register API and CBP Border Wait Times, fetched live. Nothing in the tool is invented or sample data.'],
      ['Who can see my pipelines and watched codes?', 'Only you. They are tied to the email you signed in with.'],
      ['I did not get the sign-in code.', 'Check spam for a message from alerts@alerts.vectorstreamsystems.com. Codes last 10 minutes, and you can ask for up to 4 an hour.'],
      ['The AI proposed something wrong.', 'Click Discard, or edit the proposal before you create the pipeline. Ask AI never changes anything until you click Apply and rebuild.'],
      ['Why is a duty missing?', 'Some duties are set outside the tariff schedule (Section 232 product lists, antidumping and countervailing orders). Add Section 232 in Landed cost and check with your broker for the rest.'],
    ],
  },
];

function Copy({ text }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" style={{ ...button(false), height: 24, fontSize: 11, padding: '0 8px' }}
      onClick={() => { navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}>
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

export default function UserGuide({ onOpen }) {
  const [active, setActive] = useState('start');
  const go = (id) => { setActive(id); document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      <aside style={{ width: 210, flex: 'none', borderRight: `1px solid ${colors.border}`, background: colors.surface, padding: '16px 10px', overflow: 'auto' }} className="guide-toc">
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, color: colors.textMuted, padding: '0 8px 8px' }}>USER GUIDE</div>
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" onClick={() => go(s.id)}
            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '7px 8px', borderRadius: 6, border: 0, cursor: 'pointer', fontSize: 13,
              background: active === s.id ? colors.border : 'transparent', color: active === s.id ? colors.textPrimary : colors.textSecondary }}>
            {s.title}
          </button>
        ))}
      </aside>
      <main style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: '24px 28px 60px' }}>
        <div style={{ maxWidth: 780 }}>
          <h1 style={{ fontSize: 22, margin: '0 0 6px' }}>Vector Atlas user guide</h1>
          <p style={{ color: colors.textSecondary, fontSize: 14, margin: '0 0 24px' }}>How each part of the tool works, with links straight to it.</p>
          {SECTIONS.map((s) => (
            <section key={s.id} id={`guide-${s.id}`} style={{ padding: '18px 0 22px', borderTop: `1px solid ${colors.border}`, scrollMarginTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <h2 style={{ fontSize: 17, margin: 0, flex: 1 }}>{s.title}</h2>
                {s.tab && onOpen && <button type="button" style={{ ...button(true), height: 28, fontSize: 12 }} onClick={() => onOpen(s.tab)}>Open {s.title}</button>}
              </div>
              {s.intro && <p style={{ fontSize: 14, lineHeight: 1.6, margin: '0 0 10px', color: colors.textPrimary }}>{s.intro}</p>}
              {s.steps && (
                <ol style={{ margin: '0 0 10px', paddingLeft: 22, fontSize: 14, lineHeight: 1.6, color: colors.textSecondary }}>
                  {s.steps.map((t) => <li key={t} style={{ marginBottom: 4 }}>{t}</li>)}
                </ol>
              )}
              {s.prompts && (
                <div style={{ margin: '10px 0', padding: 12, border: `1px solid #a78bfa55`, borderRadius: 8, background: 'rgba(167,139,250,0.06)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, color: '#a78bfa', marginBottom: 8 }}>PROMPTS TO TRY</div>
                  {s.prompts.map((t) => (
                    <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0' }}>
                      <code style={{ flex: 1, fontFamily: fonts.mono, fontSize: 12, color: colors.textPrimary }}>{t}</code>
                      <Copy text={t} />
                    </div>
                  ))}
                </div>
              )}
              {s.qa && s.qa.map(([q, a]) => (
                <div key={q} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{q}</div>
                  <div style={{ fontSize: 14, lineHeight: 1.6, color: colors.textSecondary }}>{a}</div>
                </div>
              ))}
              {s.note && <div style={{ fontSize: 12, lineHeight: 1.5, color: colors.textMuted, borderLeft: `2px solid ${colors.border}`, paddingLeft: 10 }}>{s.note}</div>}
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
