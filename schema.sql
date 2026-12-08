CREATE TABLE IF NOT EXISTS players (
  name TEXT PRIMARY KEY,
  is_seed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS level_scores (
  player_name TEXT NOT NULL,
  level_id INTEGER NOT NULL,
  score INTEGER NOT NULL,
  accuracy REAL NOT NULL,
  stars INTEGER NOT NULL,
  nodes INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_name, level_id),
  FOREIGN KEY (player_name) REFERENCES players(name) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_level_scores_player ON level_scores(player_name);

INSERT OR IGNORE INTO players (name, is_seed, created_at, updated_at) VALUES
  ('Klara V.', 1, 1700000000, 1700000000),
  ('Julian M.', 1, 1700000000, 1700000000),
  ('Sora T.', 1, 1700000000, 1700000000),
  ('Devon R.', 1, 1700000000, 1700000000);

INSERT OR IGNORE INTO level_scores (player_name, level_id, score, accuracy, stars, nodes, updated_at) VALUES
  ('Klara V.', 1, 1300, 100.0, 3, 2, 1700000000),
  ('Klara V.', 2, 1295, 99.5, 3, 3, 1700000000),
  ('Klara V.', 3, 1280, 98.0, 3, 6, 1700000000),
  ('Klara V.', 4, 1272, 97.2, 3, 3, 1700000000),
  ('Klara V.', 5, 1288, 98.8, 3, 4, 1700000000),
  ('Klara V.', 6, 1265, 96.5, 3, 4, 1700000000),
  ('Julian M.', 1, 1290, 99.0, 3, 2, 1700000000),
  ('Julian M.', 2, 1260, 96.0, 2, 3, 1700000000),
  ('Julian M.', 3, 1245, 94.5, 2, 6, 1700000000),
  ('Julian M.', 4, 1252, 95.2, 2, 3, 1700000000),
  ('Sora T.', 1, 1275, 97.5, 3, 2, 1700000000),
  ('Sora T.', 2, 1235, 93.5, 2, 3, 1700000000),
  ('Sora T.', 3, 1218, 91.8, 2, 6, 1700000000),
  ('Devon R.', 1, 1220, 92.0, 2, 2, 1700000000),
  ('Devon R.', 2, 1185, 88.5, 1, 3, 1700000000);
