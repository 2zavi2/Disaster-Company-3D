# Performance-Report – Disaster Company 3D V3.1

Stand: 22.12.2026 · Version 3.1.0 („Aufgaben, Foto-Modus & Grafik-Feinschliff“)

Dieser Bericht fasst die messbaren Werte zusammen, die in der Entwicklungsumgebung erhoben wurden.
Er trennt klar zwischen **Server-/Netzwerkmessungen** (reproduzierbar mit `scripts/benchmark.mjs`) und
**Client-/Renderwerten** (nur im Vorschau-Browser der Cloud-VM mit Software-Rendering gemessen – keine
Zielhardware). Budgets und Regeln stehen in `PERFORMANCE_GUIDELINES.md`.

## 1. Testumgebung

| Merkmal | Wert |
|---|---|
| Maschine | Linux-Container, 2 CPU-Kerne, 3.911 MB RAM |
| Node.js | v24.22.1 |
| Datenbank | PostgreSQL (eingebettet, Port 55433) |
| Server | `PORT=3002 NODE_ENV=production`, `maxPlayersPerRoomTested: 32` |
| Browser | Headless Chromium der Cloud-VM, **Software-Rendering** (SwiftShader), kein GPU-Zugriff |

## 2. Server- und Netzwerk-Benchmark V3.1

Befehl (gegen den laufenden V3.1-Server):

```bash
node scripts/benchmark.mjs --url http://127.0.0.1:3002 --players 2,8,16,32 --seconds 8 \
  --compare benchmarks/v3-reference.json --gate --out benchmarks/v3.1-server.json --label v3.1
```

Szenario: Karte `logistics`, Modus `chaos_shift`, 8 s je Spielerzahl, 20 Eingaben/s pro Client.
Rohdaten: `benchmarks/v3.1-server.json` · Referenz V3.0: `benchmarks/v3-reference.json`.

| Spieler | Snapshot Hz/Client | RX kbit/s/Client | TX kbit/s/Client | Ping p95 | Tick Ø (ms) | Physik Ø (ms) | Snapshot Ø (ms) | Aktive Props | Überlastet |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|
| 2 | 11,87 | 91,6 | 34,87 | 1,7 ms | 2,18 | 0,89 | 1,08 | 0 | nein |
| 8 | 12,50 | 147,6 | 35,10 | 1,5 ms | 1,64 | 1,06 | 0,90 | 4 | nein |
| 16 | 12,12 | 196,9 | 35,10 | 17,7 ms | 1,41 | 1,14 | 0,92 | 1 | nein |
| 32 | 10,75 | 268,0 | 35,10 | 2,4 ms | 1,79 | 2,09 | 1,32 | 3 | nein |

**Budgetprüfung:** keine Verstöße, `blocked: false`. Alle Szenarien unter den Budgets
(Tick ≤ 8 ms, Physikschritt ≤ 5 ms, Snapshotaufbau ≤ 4 ms, RX ≤ 300 kbit/s, TX ≤ 45 kbit/s,
Snapshotrate 10–20 Hz, aktive Physikkörper ≤ 190). Der höchste gemeldete Tick-Peak lag bei 251 ms
(Server-Peak seit Prozessstart, in allen vier Szenarien identisch; Ursache nicht isoliert), der gleitende
Durchschnitt blieb bei 1,4–2,2 ms.

### Vergleich mit der V3.0-Referenz

| Spieler | RX Δ | Tick Ø V3.0 → V3.1 |
|---:|---:|---:|
| 2 | −12,2 % | 0,80 → 2,18 ms (+1,38 ms) |
| 8 | −9,6 % | 0,92 → 1,64 ms (+0,72 ms) |
| 16 | −15,9 % | 1,29 → 1,41 ms (+0,12 ms) |
| 32 | +1,7 % | 1,02 → 1,79 ms (+0,77 ms) |

Einordnung: Der Downlink sinkt bei 2–16 Spielern um 10–16 % (der V3.1-Lauf sendete mehr FX-Ereignisse
im Chaos-Shift-Modus, ohne das Budget zu nähern). Der Tick-Durchschnitt liegt um 0,1–1,4 ms höher,
absolut aber deutlich unter dem 8-ms-Budget. Die Läufe sind nur eingeschränkt vergleichbar: Die
V3.0-Referenz entstand bei 6–7 gleichzeitig aktiven Räumen (63 Spieler), der V3.1-Lauf bei 1–4 Räumen;
außerdem ist die Maschine eine geteilte 2-Kern-VM. Weitere Teamwork-Referenzwerte: `benchmarks/v3-server-teamwork.json`.

### V3.1-Auswirkung auf den Server

- **Aufgaben-Zentrale:** Das Aufgaben-Board wird nur bei Profilabruf, Aufgabenwechsel und Einlösen
  berechnet (`shared/tasks.js`) – keine Last pro Tick oder Snapshot.
- **Auftrags-Editor:** Die Kette ist serverseitig auf 5 gültige, eindeutige Auftragstypen begrenzt und
  kostet in `generateOrder` nur einen Indexzugriff. Lobby-Einstellungen werden nur im Raumzustand geführt.
- **Foto-Modus:** rein clientseitig; kein zusätzlicher Netzwerkverkehr.

## 3. Client / Rendering

Im Cloud-Browser steht kein GPU-Rendering zur Verfügung. Die Werte sind deshalb **keine** Aussage über
echte PCs oder Smartphones und belegen die 60-/30-FPS-Ziele nicht.

Gemessene Beobachtungen (Headless-Chromium, Software-Rendering):

| Messung | Wert |
|---|---|
| V2-Vorschau (400×640), hohe Szene | ca. 17–18 FPS, ca. 1.800–2.000 Draw Calls, ca. 170.000–196.000 Dreiecke, Auto-Auflösung auf 60 % |
| V3.1-Spielszene, Ultra Performance (Auflösung 75 %, Qualität Niedrig) | ca. 830–1.780 Draw Calls je Blickrichtung |
| V3.1-PC-Test (Menü-3D-Szene, Software-Rendering) | Ø 6 FPS, 1 %-Low 7 FPS → Empfehlung „Ultra Performance“ |

Die Draw-Call-Budgets (Ultra Performance ≤ 120, Niedrig ≤ 220, Mittel ≤ 350, Hoch ≤ 520, Ultra ≤ 650)
und Framezeit-Budgets (33,4 / 16,7 / 6,9 ms) können nur auf Zielhardware belastbar geprüft werden.
In `tests/benchmark.test.js` werden die Budgetdefinitionen und die gespeicherten Server-Referenzwerte
geprüft; ein Browser-Renderlauf ist nicht Teil von `npm test`.

### Umgesetzte Client-Optimierungen (V2.0–V3.1, laut Code)

- Instancing statischer Geometrie in 32-m-Chunks, LOD-Stufen, gemeinsame Geometrie-/Material-Caches,
  `dispose()` beim Kartenwechsel.
- Delta-Snapshots, adaptive Netzrate (10/15/20 Hz), Schlafzustand für ruhende Physikkörper,
  begrenzte aktive Physikkörper, Objekt-Pooling für Effekte/Partikel.
- Dynamische Renderauflösung, automatische Schattenqualität, FPS-Limit, Qualitätsprofile,
  Geräteerkennung und automatische Qualitätssteuerung mit Hysterese.
- V3.1: „Weniger Bewegung“ senkt das Partikelbudget auf 45 % (mindestens 60 Partikel) und schaltet
  Kamerawackeln ab; die Notfall-Stufe der Auto-Optimierung erlaubt Pixelverhältnis 75 %.
  Die Farbenblind-Hilfe ist ein CSS-Filter auf dem Canvas und kostet auf schwachen Geräten etwas
  GPU-Zeit; sie ist standardmäßig aus.

## 4. Ausgeführte Prüfungen (22.12.2026)

| Prüfung | Ergebnis |
|---|---|
| `node --test tests/*.test.js` | 47 bestanden, 0 fehlgeschlagen, 1 DB-Test ohne `TEST_DATABASE_URL` übersprungen |
| `TEST_DATABASE_URL=…/dc_mig_v31 node --test tests/v2.test.js` | 11 bestanden, Migrationen 002/003/004 auf frischer DB angewendet |
| `npm run build` | erfolgreich (Vite, `dist/assets/index-DoVTgdGG.js`) |
| `GET /api/status` | `{"ok":true,"version":"3.1.0","db":"ok"}` |
| Benchmark V3.1 mit `--compare benchmarks/v3-reference.json --gate` | Exit-Code 0, keine Budgetverstöße |
| Browserprüfung Foto-Modus | `P` öffnet, `P` schließt, `Esc` schließt, keine JS-Fehler; Regler-Fokus und kurze Tipps per Verhaltenstest abgedeckt |

## 5. Nicht verifiziert / offene Punkte

- **Keine Zielhardware:** echte Desktop-GPUs, schwache und starke Smartphones, Tablets und echte
  Gamepads wurden nicht getestet. Die 60-/30-FPS-Ziele sind Entwicklungsziele, keine Garantie.
- **Kein 32-Spieler-Lasttest mit echten Menschen:** Der Benchmark verwendet 32 simulierte Socket-Clients
  über 8 s; lang andauernde Runden mit 32 echten Clients und Sprach-/Netzschwankungen stehen aus.
- **Client-FPS nicht in Node messbar:** Der Benchmark deckt Server, Physik und Netzwerk ab, nicht
  Draw Calls oder Framezeiten im Browser. Dafür ist der F3-Live-Monitor bzw. der PC-Grafik-Check gedacht.
- **Keine Budgetüberschreitung dokumentiert:** Es gab im V3.1-Benchmark keinen Verstoß, daher wurde
  keine `--justify`-Begründung benötigt. Der frühe Smoke-Lauf `benchmarks/v3-smoke.json` nutzte
  vorläufige Budgetwerte und dient nicht als Referenz.
