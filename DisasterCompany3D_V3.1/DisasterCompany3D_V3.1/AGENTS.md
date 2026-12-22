# AGENTS.md – Hinweise für programmierende KIs

**Pflichtlektüre:** Lies vor jeder Änderung zuerst [`PERFORMANCE_GUIDELINES.md`](PERFORMANCE_GUIDELINES.md) und halte alle 13 Regeln sowie die messbaren Budgets ein.

## Kurzregeln für Agenten

- Performance hat Vorrang vor neuen Funktionen. Keine neuen sichtbaren Platzhalter.
- Neue Objekte: LOD + vereinfachte Kollision + Sleep-Unterstützung + gemeinsame Material-/Geometrie-Caches.
- Keine Materialien, Texturen oder Geometrien pro Instanz neu anlegen. Immer `dispose()`-Pfade mitführen.
- Keine unzuverlässigen Pakete für wichtige Aktionen (Kauf, Belohnung, Auftrag, Spielstand). Bewegungsdaten bleiben volatile.
- Nichts aus bestehenden Spielständen löschen oder überschreiben. Migrationen nur additiv (`IF NOT EXISTS`).
- Jede Änderung mit `npm test` und `npm run build` prüfen; bei Server-/Netzwerk-/Physikänderungen zusätzlich `npm run benchmark` und die Referenzwerte in `benchmarks/v3-reference.json` vergleichen (`--compare benchmarks/v3-reference.json --gate`).
- Budgetüberschreitungen nicht verstecken: entweder optimieren oder mit `--justify "Begründung"` dokumentieren und in `PERFORMANCE_REPORT.md` erklären.
- Projektkonventionen: Vanilla JS ES Modules, Vite, Express 5, Socket.IO, PostgreSQL, Three.js 0.188.0, Rapier 0.21.0, prozedurale Assets, keine externen Assets/CDNs.
- Arbeitsordner und Branch aus der Chat-Umgebung respektieren; nicht pushen oder deployen, außer der Nutzer verlangt es ausdrücklich.
