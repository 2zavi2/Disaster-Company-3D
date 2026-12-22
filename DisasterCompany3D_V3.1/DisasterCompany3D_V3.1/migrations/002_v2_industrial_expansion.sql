-- Disaster Company 3D – V2.0 „Industrial Expansion“ Datenbankmigration (PostgreSQL)
-- Additiv und wiederholbar: bestehende Spielstände, Konten und Belohnungsprotokolle bleiben unverändert.
-- Es werden ausschließlich Spalten/Tabellen/Indizes ergänzt – nichts wird gelöscht oder überschrieben.

-- 1) Berufe & Spezialisierungen pro Spieler (XP-Karte: { "<beruf>": { "xp": 123 } })
ALTER TABLE players ADD COLUMN IF NOT EXISTS professions JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE players ADD COLUMN IF NOT EXISTS active_profession TEXT NOT NULL DEFAULT 'lagerarbeiter';

-- 2) Firmen
CREATE TABLE IF NOT EXISTS companies (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#f2c230',
  logo_shape TEXT NOT NULL DEFAULT 'hex',
  logo_icon TEXT NOT NULL DEFAULT 'wrench',
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0),
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES players(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS company_members (
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  player_id UUID NOT NULL UNIQUE REFERENCES players(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'mitglied',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_company_members_company ON company_members(company_id);

CREATE TABLE IF NOT EXISTS company_invites (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  from_player UUID REFERENCES players(id) ON DELETE SET NULL,
  to_player UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'offen',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  answered_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_company_invites_to ON company_invites(to_player, status);
CREATE INDEX IF NOT EXISTS idx_company_invites_company ON company_invites(company_id, status);

-- 3) Idempotente Firmen-Beiträge pro Auftrag (Doppelbelohnungsschutz)
CREATE TABLE IF NOT EXISTS company_rewards (
  order_id TEXT NOT NULL,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  room_code TEXT,
  order_type TEXT,
  money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, company_id)
);

-- 4) Berufs-XP-Log pro Auftrag/Spieler (zusätzlicher Schutz gegen doppelte Gutschrift)
CREATE TABLE IF NOT EXISTS profession_rewards (
  order_id TEXT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  profession TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, player_id)
);
