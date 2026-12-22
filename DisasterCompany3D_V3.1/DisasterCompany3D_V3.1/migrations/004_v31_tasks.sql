-- Disaster Company 3D – V3.1 „Aufgaben, Foto-Modus & Grafik-Feinschliff“ Datenbankmigration (PostgreSQL)
-- Additiv und wiederholbar: bestehende Spielstände aus V1.0/V2.0/V3.0 werden weder gelöscht noch überschrieben.
-- Neu ist ausschließlich der Aufgaben-Zustand (Tages-/Wochen-Aufgaben mit Basislinie und Einlösungen,
-- Karriere-Meilensteine). Grafik-/Barrierefreiheit-Optionen liegen weiterhin in der JSONB-Spalte `graphics`.

ALTER TABLE players ADD COLUMN IF NOT EXISTS tasks JSONB NOT NULL DEFAULT '{}'::jsonb;
