-- Cost guards for the Workers AI image check.
-- ai_usage: estimated neurons spent per UTC day; rows older than a week are deleted by the hourly cleanup.
CREATE TABLE IF NOT EXISTS ai_usage (
  day     INTEGER PRIMARY KEY,
  neurons INTEGER NOT NULL DEFAULT 0
);
-- image_checks: the answer of the check per file content (SHA-256), reused for 30 days.
-- frames = 1 when every frame of a GIF was checked. No file names, alt text, owners or addresses.
CREATE TABLE IF NOT EXISTS image_checks (
  sha256     TEXT PRIMARY KEY,
  nsfw       INTEGER NOT NULL,
  frames     INTEGER NOT NULL DEFAULT 0,
  checked_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS image_checks_checked_at ON image_checks (checked_at);
