-- Vector Atlas tariff alerts
CREATE TABLE IF NOT EXISTS watches (
  email TEXT NOT NULL,
  hts TEXT NOT NULL,              -- dotted code as watched, e.g. 4011.20.10.05
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (email, hts)
);
CREATE TABLE IF NOT EXISTS settings (
  email TEXT PRIMARY KEY,
  email_alerts INTEGER NOT NULL DEFAULT 1,
  last_sent_at TEXT
);
-- Last known tariff picture per code, to detect rate and add-on changes.
CREATE TABLE IF NOT EXISTS snapshots (
  hts TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
-- Federal Register documents already reported for a code.
CREATE TABLE IF NOT EXISTS seen_docs (
  hts TEXT NOT NULL,
  doc TEXT NOT NULL,
  seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (hts, doc)
);
CREATE TABLE IF NOT EXISTS sent_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  subject TEXT,
  changes INTEGER,
  error TEXT
);
