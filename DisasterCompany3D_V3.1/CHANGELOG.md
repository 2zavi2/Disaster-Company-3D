# Changelog – Disaster Company 3D

Alle wichtigen Änderungen je Version. Die Datenbank wird bei jedem Update rein additiv migriert
(`IF NOT EXISTS`); Spielstände, Konten und Belohnungen bleiben erhalten.

## V3.1.0 – „Aufgaben, Foto-Modus & Grafik-Feinschliff“ (22.12.2026)

### Neu
- **Aufgaben-Zentrale:** 3 Tagesaufgaben, 3 Wochenaufgaben und 10 Karriere-Meilensteine.
  Der Fortschritt wird aus den vorhandenen Lebenszeit-Statistiken abgeleitet (Basislinie je Zeitraum),
  Belohnungen werden serverseitig über `POST /api/tasks/claim` genau einmal gutgeschrieben.
- **Auftrags-Editor in der Lobby:** Der Host stellt eine feste Reihenfolge aus bis zu 5 Auftragstypen
  der aktiven Karte zusammen (keine Doppelten). Der Plan ist als Code teilbar (`DCK1-typ1.typ2`),
  wird serverseitig geprüft und in `room.settings.orderChain` gespeichert.
  `generateOrder` arbeitet die Kette zuerst ab; nicht verfügbare Typen fallen auf Zufall zurück.
- **Foto-Modus:** Taste `P` (änderbar), HUD-Button 📸 oder Pausenmenü. Freie Kamera per Ziehen,
  Zoom per Mausrad/Regler, Blickfeld 30–100°, 6 Filter (Original, Schwarz-Weiß, Sepia, Warm, Kühl, Kräftig),
  HUD wird ausgeblendet, PNG-Speicherung mit Filter.
- **Barrierefreiheit & Komfort:** Farbenblind-Hilfe (Deuteranopie, Protanopie, Tritanopie; CSS-Filter
  auf der 3D-Szene), „Weniger Bewegung“ (kein Kamerawackeln, Partikelbudget −55 %, ruhigere Oberfläche),
  „Größere Schrift“ (18 px Basisschrift). Alle Optionen werden im Profil gespeichert.
- **PC-Grafik-Check:** „Auf meinen PC anpassen“ misst ca. 3 s echte Framezeiten der Menü-3D-Szene,
  empfiehlt ein Profil (`recommendGraphicsFromMeasurement`, mit Sicherheitsfaktor 0,8 für die Spielwelt),
  wendet es an und misst erneut.
- **Grafik-Schnellumschaltung im Pausenmenü:** Profil, Auflösung, FPS-Limit und automatische Optimierung
  direkt im Pausenmenü änderbar; Änderungen werden sofort übernommen und gespeichert.
- **Auto-Optimierung mit Notfall-Stufe:** Die Qualitätssteuerung senkt bei anhaltend niedriger FPS
  stufenweise Auflösung, Schatten, Partikel, Sichtweite, Qualität, Kantenglättung, Detail und Beleuchtung
  bis hinunter zu Pixelverhältnis 75 % (Notfall-Stufe). Anhebung erst nach 10 s stabiler Leistung.
- **Migration `004_v31_tasks.sql`:** neue Spalte `players.tasks JSONB NOT NULL DEFAULT '{}'` (additiv).

### Behoben
- **Taste `P` öffnete den Foto-Modus nicht:** `fotoMode` fehlte in den Aktionslisten des `InputManager`
  (`actions` und `pressActions` in `client/src/input.js`). Dadurch gelangte kein Tastendruck in die
  Eingabe-Warteschlange. Jetzt registriert; im Browser geprüft (öffnen, schließen mit `P` und `Esc`).
- **`P`/`Esc` nach Reglerbedienung im Foto-Modus wirkungslos:** `isTyping()` behandelte jedes `<input>`
  als Textfeld, auch die Foto-Regler für Blickfeld und Abstand. Jetzt werden nur echte Textfelder
  (und Textbereiche) als Tippen gewertet; Regler, Schalter und Buttons blockieren `P`/`Esc` nicht mehr.
  Gleiches gilt für die `Esc`-Pausenprüfung in `client/src/main.js`. Pfeiltasten bedienen fokussierte
  Regler/Auswahlfelder jetzt selbst (z. B. Blickfeld 72° → 74° mit Pfeil rechts), statt blockiert zu werden
  oder die Kamera zu drehen.
- **Sehr kurze Tastendrücke konnten zwischen zwei Frames verloren gehen:** Der `InputManager` puffert
  Tastendrücke jetzt beim Keydown (`pendingKeys`) und wertet sie im nächsten Frame aus. Das hilft
  besonders bei niedriger Bildrate (z. B. `P` auf schwachen Geräten).
- **Touch-Tasten „Gabel ▲/▼“ und „Neigen“ ohne Wirkung:** Das HTML verwendet `forkUp`/`forkDown`/`tilt`,
  der `InputManager` erwartet `vehicleUp`/`vehicleDown`/`vehicleTilt`. Die Touch-Steuerung ordnet die
  Namen jetzt zu; die drei Tasten steuern das Fahrzeug.
- **Sabotage-Menü war nicht umbelegbar:** `sabotageMenu` fehlt in `KEY_ACTIONS` und wurde beim Speichern
  verworfen. Jetzt in `KEY_ACTIONS` enthalten, in den Einstellungen änderbar und im Profil gespeichert.

### Deployment
- **Build-Befehl für Render korrigiert:** Ist `NODE_ENV=production` als Service-Variable gesetzt, gilt das auf
  Render auch beim Build. npm lässt dann `devDependencies` weg – darunter Vite – und der Build bricht mit
  `sh: 1: vite: not found` ab. Der Build-Befehl ist jetzt `npm ci --include=dev && npm run build` (`render.yaml`, README).
- **Node-Version eingegrenzt:** `engines.node` ist jetzt `>=22.12.0 <25` (Vite 8 benötigt mindestens Node 22.12;
  entwickelt und getestet mit Node 24). Render wählt damit automatisch eine passende Version.
- **ZIP-Struktur geändert:** Das Auslieferungs-ZIP enthält die Projektdateien jetzt direkt im ZIP-Stamm (kein
  übergeordneter Ordner `DisasterCompany3D_V3.1` mehr). In einen neuen, leeren Ordner entpackt entsteht genau ein
  Projektordner mit `package.json`; die doppelte Verschachtelung `DisasterCompany3D_V3.1/DisasterCompany3D_V3.1/`
  (Ursache für `npm error ENOENT .../package.json` auf Render) wird vermieden. `scripts/make-zip.mjs` prüft beim
  Bauen, dass `package.json` im ZIP-Stamm liegt.
- **README:** Repository-Aufbau und Root Directory für beide Layouts erklärt, Anleitung zum Aufräumen eines
  bestehenden Repos (doppelter Ordner, github.dev) ergänzt; Fehlerbehebung um den doppelten Ordner und den
  Render-Standardbefehl `npm install` erweitert.

### Tests
- `tests/v31.test.js`: Aufgabenlogik (deterministische Auswahl, Zeiträume, Basislinie, Einlösen genau einmal,
  öffentliche Ansicht ohne interne Zustände), Auftragsplan-Code, Room-Validierung, Reihenfolge in
  `generateOrder`, Grafikempfehlung, Notfall-Stufe, additive Migration 004 sowie ein Verhaltenstest des
  `InputManager` (kurzer Tipp, Regler-Fokus, Textfeldschutz, Touch-Fahrzeugtasten, Aktionsregister).
- Gesamtlauf: 47 Tests bestanden, 1 Datenbanktest ohne `TEST_DATABASE_URL` übersprungen;
  mit Testdatenbank (frische DB, Migrationen 002–004) 11/11 in `tests/v2.test.js` bestanden.
- Browserprüfung (Cloud-Browser): `P` öffnet und schließt den Foto-Modus, `Esc` schließt ihn ebenfalls,
  keine JavaScript-Fehler. Benchmark V3.1: alle Budgets eingehalten (`benchmarks/v3.1-server.json`).

## V3.0.0 – „Performance & Chaos Update“ (22.12.2026)

### Neu
- **Performance-Kern:** Geräteerkennung (6 Geräteklassen), 6 Grafikprofile (Ultra Performance, Niedrig, Mittel,
  Hoch, Ultra, Automatisch), FPS-Limits 30/60/90/120/144/unbegrenzt, einzeln einstellbare Werte
  (Auflösung, Schattenqualität, Partikel, Sichtweite, Texturqualität, Beleuchtung, Modelldetail 0–3,
  Netzrate 10/15/20 Hz, Reflexionen, Kantenglättung, FOV, HUD-Größe).
- **Automatische Qualitätssteuerung** mit Hysterese (Senken nach 3,5 s Unterlast, Anheben nach 10 s
  stabiler Leistung, 6,5 s Mindestabstand) und Live-Messwerten (FPS-Durchschnitt, 1 %-Low, Framezeit).
- **F3-Live-Monitor** mit FPS, Ping, Snapshotrate, Draw Calls, Dreiecken, Auflösung, Qualität, Position.
- **Chaos-Shift-Modus:** 12 Chaostypische Ereignisse, Host-Regler für Häufigkeit und Intensität,
  höchstens 3 gleichzeitige Chaos-Ereignisse. Insgesamt 30 Ereignisse (8 neue V3-Ereignisse).
- **10 neue interaktive Gegenstände** (u. a. aufblasbares Sofa, Mega-Ball, Einkaufswagen, Trampolin,
  Magnetplattform, Konfettikanone) mit LOD, einfacher Kollision und Schlafzustand.
- **Rundenauswertung** mit 7 Auszeichnungen (Mitarbeiter des Monats, Chaos-König, Karton-Meister,
  Gabelstapler-Profi, Ragdoll-Champion, Büroakrobat, Teamplayer), gespeichert in `round_history`
  und `best_round`.
- **Kartenübersicht (M)** mit Wegpunkten, erweiterte Steuerungsoptionen (Kameraentfernung, X-Invertierung,
  Gamepad-Deadzone, Touch-Größe), zusätzliche Sichtoptionen.
- **Messbare Performance-Budgets** (`PERFORMANCE_BUDGETS`), reproduzierbarer Benchmark
  (`scripts/benchmark.mjs`) mit `--compare` und `--gate`, Referenzwerte in `benchmarks/`.
- **Migration `003_v3_performance_chaos.sql`:** Spalten `round_history`, `best_round` und 4 Indizes (additiv).

## V2.0.0 – „Industrial Expansion“ (22.12.2026)

- Zweite Karte **Hafen**, **Logistikzentrum** stark erweitert (11 neue Bereiche, Etagen, Aufzug).
- **14 Fahrzeuge** (9 neue + Containerkran, Sattelanhänger, Reach-Stacker u. a.), Schäden, Werkstatt,
  Rückfahrkamera, 4 Kameramodi.
- **33 Auftragstypen** (23 neue), darunter der mehrstufige Großauftrag `giga_chain`.
- **22 Ereignisse**, **4 Spielmodi** (Teamwork, Team Battle, Disaster Mode, Sandbox).
- **8 Berufe**, **9 Sabotage-Methoden**, **80 Shop-Artikel** in 12 Kategorien, 3D-Charaktereditor.
- **Firmensystem** mit Gründung, Rollen, Einladungen, Konto, Level und Auflösung.
- Förderbänder, Sortier-/Verpackungsmaschinen, Kräne, Hebebühne, Tore, Roboterarme, Aufzug, Schiffsplattform.
- Minimap, Bestenlisten, erweiterte Statistiken, Debug-Overlay, HUD-Größe, neue Motortypen und Menümusik.
- **Migration `002_v2_industrial_expansion.sql`** (Berufe, Firmen, Belohnungsschutz-Tabellen, additiv).
- Behobene Fehler: u. a. Absturz bei Fahrzeugvorschau, fehlende Firmen-Auflösung, unvollständige
  V2-Aufträge (`buildCommon`), Kamera-Taste `B` nicht registriert, schmales Hochformat-HUD.

## V1.0.0 – Grundversion (21.12.2026)

- 3D-Logistiksimulation im Browser: Three.js, Rapier-Physik, Node.js/Express 5, Socket.IO, PostgreSQL.
- 1 Karte, 3 Fahrzeuge, 10 Auftragstypen, 7 Ereignisse, 6 Shop-Kategorien, Rangsystem, Chat,
  Lobby-Code, Reconnect, Pausenmenü, Scoreboard, Emotes, prozedurale Grafik und Geräusche.
- Konten mit gehashter PIN, Sessions, Autosave, Doppelbelohnungsschutz (`order_rewards`),
  Migration `001_init.sql`.
