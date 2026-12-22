-- Disaster Company 3D – V3.0 „Performance & Chaos Update“ Datenbankmigration (PostgreSQL)
-- Additiv und wiederholbar: bestehende Spielstände aus V1.0/V2.0 werden weder gelöscht noch überschrieben.
-- Grafik-/Steuerungseinstellungen liegen weiterhin in den bestehenden JSONB-Spalten `graphics` und `controls`.
-- Neu ist ausschließlich die Rundhistorie (Auswertung, Auszeichnungen) sowie ein Index für schnellere Abfragen.

ALTER TABLE players ADD COLUMN IF NOT EXISTS round_history JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE players ADD COLUMN IF NOT EXISTS best_round JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_players_completed_orders ON players(completed_orders DESC, xp DESC);
CREATE INDEX IF NOT EXISTS idx_players_xp ON players(xp DESC);
CREATE INDEX IF NOT EXISTS idx_order_rewards_created ON order_rewards(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profession_rewards_player ON profession_rewards(player_id, created_at DESC);
