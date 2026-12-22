-- Disaster Company 3D – V1.0 Datenbankschema (PostgreSQL)
-- Alle Spielstände werden dauerhaft in PostgreSQL gespeichert.

CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  pin_hash TEXT,
  money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  rank TEXT NOT NULL DEFAULT 'Praktikant',
  unlocked_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  customization JSONB NOT NULL DEFAULT '{}'::jsonb,
  completed_orders INTEGER NOT NULL DEFAULT 0 CHECK (completed_orders >= 0),
  playtime_seconds INTEGER NOT NULL DEFAULT 0 CHECK (playtime_seconds >= 0),
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  controls JSONB NOT NULL DEFAULT '{}'::jsonb,
  graphics JSONB NOT NULL DEFAULT '{}'::jsonb,
  audio JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_player ON sessions(player_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- Idempotente Auftragsbelohnungen: pro Auftrag und Spieler darf es nur eine Zeile geben.
CREATE TABLE IF NOT EXISTS order_rewards (
  order_id TEXT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  room_code TEXT,
  order_type TEXT,
  money INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_order_rewards_player ON order_rewards(player_id, created_at DESC);
