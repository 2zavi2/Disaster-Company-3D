# PERFORMANCE_GUIDELINES.md – Verbindliche Entwicklungsregeln ab V3.0

Diese Datei gilt für **alle zukünftigen Versionen** von Disaster Company 3D. Performance hat Vorrang vor neuen Funktionen. Jede Änderung muss gegen diese Regeln und die automatisierten Performance-Tests geprüft werden.

## Die 13 Regeln

1. **Performance hat Vorrang vor neuen Funktionen.** Eine Funktion, die die Framezeit oder Serverlast sprengt, wird nicht veröffentlicht, bevor sie optimiert wurde.
2. **Neue Funktionen müssen vor ihrer Veröffentlichung auf ihre Performance-Auswirkungen getestet werden.** Dazu gehören `npm test`, `npm run benchmark` (gegen einen laufenden Server) und eine Sichtprüfung mit F3 im Browser.
3. **Bestehende Optimierungen dürfen ohne messbaren Grund nicht entfernt werden.** Dazu zählen InstancedMesh-Batches, LOD, Object Pooling, Delta-Snapshots, Sleep-System, Ressourcen-Caches und adaptive Netzraten.
4. **Neue Objekte benötigen geeignete Detailstufen (LOD) und optimierte Kollisionsmodelle.** Prozedurale Modelle werden über die gemeinsamen Caches (`GEO`/`MATS` in `props.js`, Material-Cache in `layoutWorld.js`) geteilt, nie pro Instanz neu erzeugt.
5. **Mobile Geräte müssen bei jeder Version berücksichtigt werden.** Neue Effekte und Objekte müssen im Profil „Ultra Performance“ und auf schwachen Smartphones (30-FPS-Ziel) lauffähig bleiben.
6. **Neue Karten benötigen ein effizientes Ressourcenmanagement.** Statische Geometrie wird in 32-m-Chunks instanziert, Texturen/Materialien werden geteilt, Kartenwechsel rufen `dispose()` für Geometrien, Materialien und Texturen auf, und die Sichtweite/Schattenqualität wird über das Grafikprofil begrenzt.
7. **Neue Netzwerkfunktionen dürfen keine unnötigen Datenübertragungen verursachen.** Bewegungsdaten sind unzuverlässig (volatile), Spieler- und Fahrzeugzeilen werden als Delta übertragen, Heartbeats liefern Vollständigkeiten, wichtige Aktionen laufen weiterhin über bestätigte, serverseitig geprüfte Nachrichten.
8. **Neue Physikobjekte müssen das bestehende Sleep-System unterstützen.** Ruhende Körper werden schlafen gelegt; die aktive Körperzahl wird über das Physik-Budget begrenzt; schnelle Körper erhalten CCD; ruhende Props werden bei Berührung oder Krafteinwirkung sofort aufgeweckt.
9. **Speicherlecks müssen vor jeder Veröffentlichung behoben werden.** Neue Timer, Listener, Texturen, Geometrien, Materialien und Sockets brauchen einen Dispose-/Cleanup-Pfad. Lobbys verlassener Räume werden aufgeräumt, gemeinsame Caches werden beim letzten Renderer freigegeben.
10. **Der bisherige Spielfortschritt muss erhalten bleiben.** Datenbankmigrationen sind rein additiv (`ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`). Bestehende Spalten, Spielstände aus V1.0/V2.0 und Belohnungs-Idempotenz dürfen nicht verändert oder gelöscht werden.
11. **Alte und neue Versionen müssen unter vergleichbaren Bedingungen getestet werden.** Der Benchmark (`scripts/benchmark.mjs`) speichert Referenzwerte in `benchmarks/`; Vergleiche laufen auf derselben Maschine mit denselben Spielerzahlen (2/8/16/32) und derselben Dauer.
12. **Sichtbare Funktionen dürfen keine funktionslosen Platzhalter sein.** Jeder Button, jedes Menüfeld und jede Auszeichnung muss eine echte Funktion haben.
13. **Bei Performance-Verschlechterungen müssen die verursachenden Änderungen optimiert oder deaktiviert werden.** Ist eine Überschreitung technisch unvermeidbar, muss sie im Benchmark mit `--justify "Begründung"` dokumentiert und in `PERFORMANCE_REPORT.md` erklärt werden.

## Messbare Performance-Budgets

Die zentralen Werte stehen in `shared/catalog.js` (`PERFORMANCE_BUDGETS`) und werden von `tests/benchmark.test.js` sowie `npm run benchmark` geprüft.

| Bereich | Budget | Hinweis |
|---|---|---|
| Draw Calls – Ultra Performance | ≤ 120 | statische Instanz-Batches + niedrige Details |
| Draw Calls – Niedrig | ≤ 220 | Low-Profil |
| Draw Calls – Mittel | ≤ 350 | Standardgeräte |
| Draw Calls – Hoch | ≤ 520 | Gaming-PCs |
| Draw Calls – Ultra | ≤ 650 | starke Gaming-PCs |
| Aktive Physikkörper – schwaches Mobilgerät | ≤ 45 | Schlafzustand zählt nicht als aktiv |
| Aktive Physikkörper – Normalgerät | ≤ 110 | Laptop/Tablet |
| Aktive Physikkörper – Desktop | ≤ 190 | Gaming-PC |
| Framezeit – schwaches Smartphone | ≤ 33,4 ms (30 FPS) | Entwicklungsziel, kein garantiertes Ergebnis |
| Framezeit – Laptop | ≤ 16,7 ms (60 FPS) | Entwicklungsziel |
| Framezeit – Gaming-PC | ≤ 6,9 ms (144 FPS) | Entwicklungsziel |
| Netzwerk Downlink pro Client | ≤ 300 kbit/s (JSON-Nutzlast) | gemessen bei 15 Hz, bis 32 simulierte Clients |
| Netzwerk Uplink pro Client | ≤ 45 kbit/s (JSON-Nutzlast) | Eingaben ~20–30 Hz |
| Snapshotrate | 10–20 Hz pro Client | adaptiv bei Serverüberlast, nie unnötig hoch |
| Server-Tick (Durchschnitt) | ≤ 8 ms | pro Raum, 60-Hz-Physik |
| Physik-Schritt | ≤ 5 ms | Durchschnitt pro Raum |
| Snapshot-Aufbau | ≤ 4 ms | pro Raum |
| Gleichzeitige Räume (Zielwert) | ≤ 30 | auf ressourcenbegrenztem Hosting |

**Release-Block:** `node scripts/benchmark.mjs --gate` liefert Exit-Code 1, wenn ein Budget um mehr als 25 % überschritten ist und keine dokumentierte Begründung (`--justify "…"`, mindestens 12 Zeichen) vorliegt. Die Referenzwerte V3.0 stehen in `benchmarks/v3-reference.json`, der V2-Serververgleich in `benchmarks/v2-server-baseline.json`.

## Pflicht-Checks vor jeder Veröffentlichung

1. `npm test` – Katalog-, Bewegungs-, Physik-, Migrations-, V3- und Benchmark-Budgettests.
2. `npm run build` – Vite-Build ohne Fehler.
3. `npm run benchmark` gegen einen lokalen Server (bzw. `--url` auf die Testumgebung) mit `--gate`.
4. Browser-Sichtprüfung: Login, Menü, Lobby, Spielstart, F3-Live-Monitor, Grafik-/Steuerungsmenü, Kartenübersicht (M), Rundenauswertung, Mobile-Ansicht.
5. `PERFORMANCE_REPORT.md` aktualisieren, wenn sich Messwerte oder Budgets ändern.
