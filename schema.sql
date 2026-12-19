CREATE TABLE IF NOT EXISTS country_stats (
  day TEXT NOT NULL,
  country TEXT NOT NULL,
  submissions INTEGER NOT NULL DEFAULT 0,
  score_sum INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, country)
);

CREATE TABLE IF NOT EXISTS daily_locks (
  day TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (day, ip_hash)
);

CREATE TABLE IF NOT EXISTS daily_quota (
  day TEXT PRIMARY KEY,
  eval_count INTEGER NOT NULL DEFAULT 0
);
