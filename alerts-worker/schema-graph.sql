-- Vector Atlas trade graph and pipelines. Every row belongs to one owner (email).
CREATE TABLE IF NOT EXISTS pipelines (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  spec TEXT NOT NULL,              -- JSON: source, mapping, defaults, schedule
  schedule TEXT NOT NULL DEFAULT 'manual',   -- manual | daily
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS pipelines_owner ON pipelines(owner);
-- Raw input kept per version so a run can be repeated and traced.
CREATE TABLE IF NOT EXISTS pipeline_inputs (
  pipeline_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  rows TEXT NOT NULL,              -- JSON array of objects
  columns TEXT NOT NULL,
  source_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (pipeline_id, version)
);
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL,
  input_version INTEGER NOT NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  status TEXT NOT NULL DEFAULT 'running',     -- running | ok | failed
  stats TEXT,                      -- JSON
  error TEXT
);
CREATE INDEX IF NOT EXISTS runs_pipeline ON pipeline_runs(pipeline_id, started_at);
-- Graph: typed nodes and links, stamped with the run that wrote them (lineage).
CREATE TABLE IF NOT EXISTS nodes (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,                -- e.g. hts:7318.15.20, country:Vietnam, shipment:<pipeline>:<row>
  type TEXT NOT NULL,              -- Shipment | HTSCode | Country | TariffProgram | Crossing | Document
  label TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}',
  run_id TEXT,
  PRIMARY KEY (owner, id)
);
CREATE INDEX IF NOT EXISTS nodes_type ON nodes(owner, type);
CREATE TABLE IF NOT EXISTS edges (
  owner TEXT NOT NULL,
  src TEXT NOT NULL,
  dst TEXT NOT NULL,
  type TEXT NOT NULL,              -- CLASSIFIED_AS | ORIGINATES_IN | ENTERS_VIA | SUBJECT_TO | CITES
  props TEXT NOT NULL DEFAULT '{}',
  run_id TEXT,
  PRIMARY KEY (owner, src, dst, type)
);
CREATE INDEX IF NOT EXISTS edges_dst ON edges(owner, dst);
