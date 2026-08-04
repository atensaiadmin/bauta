-- Bauta schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,                 -- e.g. "likedaniel"
  name TEXT NOT NULL,
  admin_secret TEXT NOT NULL,          -- used by the site owner to moderate (phase 1: plaintext)
  auto_approve INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL,
  page TEXT NOT NULL,                  -- the post path, e.g. "/blog/the-conduct-of-tongues"
  parent_id INTEGER,                   -- thread replies
  handle TEXT NOT NULL,                -- generated pseudonym, e.g. "quietFox_k7x2"
  avatar_seed TEXT NOT NULL,           -- drives the deterministic "bagged" avatar
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | published | hidden
  verified INTEGER NOT NULL DEFAULT 0,     -- 1 after the reader opts to reveal (badge)
  identity_token TEXT,                 -- the commenter's browser token (pseudonym key)
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_comments_site_page ON comments(site_id, page, status);

-- Seed your testing site (run via: wrangler d1 execute bauta --local --command "...")
-- INSERT INTO sites (id, name, admin_secret) VALUES ('likedaniel', 'LikeDaniel', 'CHANGE_ME_SECRET');
