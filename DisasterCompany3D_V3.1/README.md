# 🏭 Disaster Company 3D – V3.1 „Aufgaben, Foto-Modus & Grafik-Feinschliff“

Ein eigenständiges, vollständig im Browser spielbares 3D-Online-Multiplayer-Logistiksimulationsspiel:
Gemeinsam mit bis zu 32 Spielern arbeitet ihr in einem großen Logistikzentrum oder im Hafen Aufträge ab,
schleppt Pakete, fahrt Gabelstapler, Radlader, Bagger, Mobilkran, Sattelzug und Containerkräne, bedient
Förderbänder, Sortier- und Verpackungsmaschinen, gründet Firmen, wählt Berufe und steigt vom Praktikanten
bis zum Geschäftsführer auf.

**Technik:** Three.js (3D-Rendering), Rapier (Physik), Node.js + Express 5, Socket.IO, PostgreSQL.
Alle 3D-Modelle, Texturen und Geräusche sind prozedural erzeugt – es werden keine externen Assets geladen.

V3.1 baut vollständig auf V3.0, V2.0 und V1.0 auf: **alle Funktionen, Konten und Spielstände bleiben erhalten.**
Die Datenbank wird beim Start automatisch und rein additiv migriert (nichts wird gelöscht oder überschrieben).

---

## Inhalt

1. [Versionsüberblick](#versionsüberblick)
2. [Neu in V3.1](#neu-in-v31)
3. [V3.0 – Performance & Chaos Update](#v30--performance--chaos-update)
4. [V2.0 – Industrial Expansion (weiterhin enthalten)](#v20--industrial-expansion-weiterhin-enthalten)
5. [Voraussetzungen & lokal starten](#voraussetzungen--lokal-starten)
6. [Umgebungsvariablen](#umgebungsvariablen)
7. [Steuerung](#steuerung)
8. [Tests, Build, Benchmark & ZIP](#tests-build-benchmark--zip)
9. [Deployment auf GitHub + Render](#deployment-auf-github--render)
10. [Update eines bestehenden Servers](#update-eines-bestehenden-servers)
11. [Projektstruktur](#projektstruktur)
12. [Datenbank, Speichern & Sicherheit](#datenbank-speichern--sicherheit)
13. [Bekannte Einschränkungen & nicht getestete Funktionen](#bekannte-einschränkungen--nicht-getestete-funktionen)
14. [Fehlerbehebung](#fehlerbehebung)

---

## Versionsüberblick

| Version | Schwerpunkt | Datenbank |
|---|---|---|
| V1.0 | Grundspiel: 1 Karte, 3 Fahrzeuge, 10 Aufträge, 7 Ereignisse, Shop, Konten | `001_init.sql` |
| V2.0 | Logistikzentrum + Hafen, 14 Fahrzeuge, 33 Aufträge, 22 Ereignisse, 4 Modi, 8 Berufe, 9 Sabotage-Methoden, 80 Shop-Artikel, Firmen, Maschinen | `002_v2_industrial_expansion.sql` |
| V3.0 | Performance-Kern (Profile, Auto-Qualität, F3-Monitor), Chaos Shift, 10 neue Gegenstände, 8 neue Ereignisse, Rundenauswertung mit 7 Auszeichnungen, Benchmark + Budgets | `003_v3_performance_chaos.sql` |
| V3.1 | Aufgaben-Zentrale, Auftrags-Editor, Foto-Modus, Barrierefreiheit, PC-Grafik-Check, Grafik-Schnellumschaltung im Pausenmenü, Auto-Optimierung mit Notfall-Stufe | `004_v31_tasks.sql` |

Ausführliche Änderungen je Version: [CHANGELOG.md](CHANGELOG.md). Messwerte und Budgets:
[PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md) und [PERFORMANCE_GUIDELINES.md](PERFORMANCE_GUIDELINES.md).

---

## Neu in V3.1

### 1. Aufgaben-Zentrale
- **3 Tagesaufgaben, 3 Wochenaufgaben, 10 Karriere-Meilensteine.** Die Auswahl je Tag/Woche ist
  deterministisch (gleicher Tag = gleiche Aufgaben für alle Spieler) und wechselt automatisch
  (Tageswechsel UTC, Wochenwechsel nach ISO 8601).
- Der Fortschritt wird aus den vorhandenen Lebenszeit-Statistiken abgeleitet: Beim Start eines Zeitraums
  wird eine Basislinie eingefroren, gezählt wird nur der Zuwachs. Karriere-Meilensteine nutzen den
  Lebenszeitwert (z. B. erster Auftrag, 25 Aufträge, 10.000 € Umsatz).
- Erfüllte Aufgaben werden in der Aufgaben-Zentrale eingelöst: `POST /api/tasks/claim` schreibt Geld und XP
  serverseitig genau einmal gut (Doppel-Einlösen wird mit HTTP 409 abgewiesen). Aufgabenbelohnungen zählen
  nicht zu `moneyEarned`/`xpEarned`, damit sie keine weiteren Aufgaben auslösen.
- Die Aufgaben-Zentrale verursacht keine Serverlast pro Tick – sie wird nur bei Profilabruf und Einlösen berechnet.

### 2. Auftrags-Editor (Lobby)
- Der Host stellt in der Lobby einen eigenen **Auftragsplan** aus bis zu **5 Auftragstypen** der aktiven Karte
  zusammen (keine Doppelten). Der Server prüft die Liste (`Room.updateSettings`, `sanitizeOrderChain`) und
  speichert sie in `room.settings.orderChain`.
- `generateOrder` arbeitet die Kette zuerst der Reihe nach ab und fällt danach auf Zufall zurück;
  Typen, die auf der Karte nicht verfügbar sind, werden übersprungen.
- Jeder Plan ist als Code teilbar: `DCK1-sort_packages.load_van` (Kopieren/Einfügen in der Lobby).

### 3. Foto-Modus
- Öffnen mit Taste **`P`** (in den Einstellungen änderbar), über den 📸-Button im HUD oder im Pausenmenü.
- Freie Kamera: Ziehen dreht die Kamera um die Spielfigur bzw. das Fahrzeug, Mausrad/Regler zoomt
  (2–16 m), Blickfeld 30–100°, 6 Filter (Original, Schwarz-Weiß, Sepia, Warm, Kühl, Kräftig).
- HUD und Crosshair werden ausgeblendet; „📸 Foto aufnehmen“ speichert ein PNG inklusive Filter
  (Dateiname `disaster-company-foto-<Zeitstempel>.png`). Schließen mit `P`, `Esc` oder Button.
- Der Modus ist rein clientseitig und erzeugt keinen zusätzlichen Netzwerkverkehr.

### 4. Barrierefreiheit & Komfort
- **Farbenblind-Hilfe:** Deuteranopie, Protanopie, Tritanopie (oder Aus). Verstärkt die Farbkontraste
  der 3D-Szene per CSS-Filter auf dem Canvas.
- **Weniger Bewegung:** kein Kamerawackeln, Partikelbudget auf 45 % (mindestens 60 Partikel), ruhigere Oberfläche.
- **Größere Schrift:** 18 px Basisschrift in Menüs und Oberfläche.
- Alle drei Optionen werden im Spielstand (`graphics`) gespeichert und bleiben beim nächsten Login erhalten.

### 5. Grafik selbst einstellen
- **PC-Grafik-Check:** „▶ PC-Test starten“ misst ca. 3 s echte Framezeiten der 3D-Menüszene, empfiehlt
  daraus ein Profil (mit Sicherheitsfaktor 0,8 für die anspruchsvollere Spielwelt), wendet es an und
  misst erneut. Das Ergebnis zeigt Vorher-/Nachher-FPS und die Empfehlung.
- **Schnellumschaltung im Pausenmenü:** Grafikprofil, Auflösung (50–100 %), FPS-Limit (30/60/90/120/144/unbegrenzt)
  und automatische Optimierung lassen sich direkt im Pausenmenü ändern, werden sofort angewendet und
  mit dem Profil gespeichert. Das Pausenmenü zeigt zudem die aktuelle Bildrate, den 1 %-Low-Wert,
  die Qualitätsstufe und die Auflösung.
- **Auto-Optimierung mit Notfall-Stufe:** Bei anhaltend niedriger FPS senkt die Qualitätssteuerung schrittweise
  Auflösung, Schatten, Partikel, Sichtweite, Qualität, Kantenglättung, Modelldetail und Beleuchtung – im
  Notfall bis Pixelverhältnis 75 %. Zurückgeschaltet wird erst nach 10 s stabiler Leistung (Hysterese).

### 6. Behobene Fehler in V3.1
- **Taste `P` öffnete den Foto-Modus nicht:** `fotoMode` fehlte in den Aktionslisten des `InputManager`
  (`client/src/input.js`). Der Tastendruck wurde zwar erkannt, aber nie als Aktion weitergereicht.
  Jetzt registriert; im Browser geprüft (öffnen, schließen mit `P` und `Esc`).
- **`P`/`Esc` nach Reglerbedienung im Foto-Modus wirkungslos:** `isTyping()` wertete jedes `<input>` als
  Textfeld, auch die Foto-Regler. Jetzt gelten nur echte Textfelder als Tippen; Regler, Schalter und
  Buttons blockieren `P`/`Esc` nicht mehr (ebenso in der `Esc`-Pausenprüfung).
- **Sehr kurze Tastendrücke bei niedriger Bildrate:** Der `InputManager` puffert Tastendrücke jetzt beim
  Keydown und wertet sie im nächsten Frame aus – so geht z. B. ein schneller `P`-Tipp nicht verloren.
- **Touch-Tasten „Gabel ▲/▼“ und „Neigen“ ohne Wirkung:** Die HTML-Namen `forkUp`/`forkDown`/`tilt` werden
  jetzt auf `vehicleUp`/`vehicleDown`/`vehicleTilt` abgebildet.
- **Sabotage-Menü nicht umbelegbar:** `sabotageMenu` steht jetzt in `KEY_ACTIONS`, ist in den Einstellungen
  änderbar und wird im Profil gespeichert. Ein Verhaltenstest prüft `P` (kurzer Tipp, Regler-Fokus,
  Textfeldschutz) und die Touch-Fahrzeugtasten direkt am `InputManager`.

---

## V3.0 – Performance & Chaos Update

### Performance-Kern
- **Geräteerkennung:** 6 Geräteklassen (schwaches/starkes Smartphone, Tablet, schwacher Laptop, Gaming-PC,
  High-End-PC) aus Bildschirm, Kernen, Speicher und GPU-Name; Software-Rendering erhält „Ultra Performance“.
- **6 Grafikprofile:** Ultra Performance, Niedrig, Mittel, Hoch, Ultra, Automatisch. Jedes Profil legt
  Qualitätsstufe, Renderauflösung, Schatten, Partikel, Sichtweite, Texturqualität, Beleuchtung,
  Modelldetail (0–3), Reflexionen, Kantenglättung und FPS-Limit fest.
- **Einzelregler in den Einstellungen:** Profil, Auflösung (Auto/50–100 %), FPS-Limit (30–144/∞),
  Schattenqualität, Partikel, Sichtweite (35–240 m), Texturqualität, Beleuchtung, Modelldetail,
  Netzrate (10/15/20 Hz), Reflexionen, Kantenglättung, Schatten an/aus, FOV (55–95°), HUD-Größe (80–130 %),
  FPS-Anzeige, automatische Optimierung.
- **Automatische Qualitätssteuerung:** misst echte Framezeiten (FPS, Durchschnitt, 1 %-Low, Peak),
  senkt nach 3,5 s Unterlast, hebt nach 10 s stabiler Leistung an, hält 6,5 s Mindestabstand ein.
- **Live-Monitor (F3 oder 🐞):** FPS, Ping, Snapshotrate, Server-Tick, Requisiten/Fahrzeuge/Spieler,
  Draw Calls, Dreiecke, Renderauflösung, Qualität, Position, Kamera, Etage.
- **Messbare Budgets:** `PERFORMANCE_BUDGETS` in `shared/catalog.js` (Draw Calls, aktive Physikkörper,
  Framezeiten, Netzwerk, Server-Tick, Physikschritt, Snapshotaufbau, Raumzahl).

### Chaos Shift, Gegenstände & Auswertung
- **Neuer Modus „Chaos Shift“:** 12 chaostypische Ereignisse, Host-Regler für Häufigkeit (4 Stufen) und
  Intensität (Sanft/Normal/Wild), höchstens 3 gleichzeitige Chaos-Ereignisse. Insgesamt enthält das Spiel
  nun **30 Ereignisse** (7 V1 + 15 V2 + 8 V3).
- **10 neue interaktive Gegenstände:** aufblasbares Sofa, Mega-Ball, Hüpfball, Einkaufswagen, Spielzeugauto,
  Rolltonne, Konfettikanone, Trampolin, Magnetplattform, Riesiger Plüsch. Jeder mit LOD, einfacher Kollision,
  Sleep-Unterstützung und gemeinsamen Caches.
- **Rundenauswertung:** 7 Auszeichnungen (Mitarbeiter des Monats, Chaos-König, Karton-Meister,
  Gabelstapler-Profi, Ragdoll-Champion, Büroakrobat, Teamplayer). Die letzten Runden und die beste Runde
  werden in `round_history` bzw. `best_round` gespeichert.
- **Kartenübersicht (M):** Übersicht der Karte mit Wegpunkten (Klick setzt einen Wegpunkt).
- **Erweiterte Steuerung:** X-Achse umkehren, Kameraentfernung, Gamepad-Deadzone, Größe der Touch-Bedienung.

### Server- und Netzwerk-Benchmark
- `scripts/benchmark.mjs` simuliert 2/8/16/32 Socket.IO-Clients, misst Snapshotrate, RX/TX pro Client,
  Ping, Tick-, Physik- und Snapshotzeiten und vergleicht mit Referenzwerten.
- `--gate` blockiert den Lauf bei deutlicher Budgetüberschreitung (Exit-Code 1), sofern keine
  dokumentierte Begründung per `--justify "…"` angegeben ist.
- Referenzwerte: `benchmarks/v3-reference.json` (V3.0), aktueller Lauf: `benchmarks/v3.1-server.json`.
  Messwerte und Grenzen: [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).

---

## V2.0 – Industrial Expansion (weiterhin enthalten)

- **Karten:** Logistikzentrum (11 neue Bereiche, Etagen, Aufzug, automatische Tore) und Hafen
  (Containerschiffe, Containerkran, Lagerhallen, LKW-Terminal, bewegliche Schiffsplattform) mit
  Kartenabstimmung und optionaler Rotation in der Lobby.
- **14 Fahrzeuge** mit eigenem Fahrverhalten, beweglichen Bauteilen, Beleuchtung, Motorsound, Schäden,
  Werkstatt-Reparatur, Rückfahrkamera und 4 Kameramodi.
- **33 Auftragstypen** (10 V1 + 23 V2), inkl. mehrstufigem Großauftrag `giga_chain`.
- **8 Berufe** mit eigenem XP/Level, Werkzeugen, Boni und Stationen.
- **9 Sabotage-Methoden** mit Abkühlung, Schutzzeiten und Host-Einzelschaltern.
- **4 klassische Spielmodi** (Teamwork, Team Battle, Disaster Mode, Sandbox) + V3.0 Chaos Shift.
- **80 Shop-Artikel** in 12 Kategorien, 3D-Charaktereditor, Tänze und Emotes.
- **Firmen:** Gründung, Logo/Farbe, Konto, Level, Rollen, Einladungen, Auflösung, Statistik.
- **Maschinen:** Förderbänder, Sortier-/Verpackungsmaschinen, Kräne mit Seil/Haken, Hebebühne, Tore,
  Roboterarme, Aufzug, Schiffsplattform.
- Minimap, Bestenlisten, erweiterte Statistiken, HUD-Größe, neue Motortypen, räumliche Geräusche, Menümusik.

---

## Voraussetzungen & lokal starten

- **Node.js ≥ 22.12** (entwickelt/getestet mit Node 24; `engines` in `package.json`: `>=22.12.0 <25`)
- **PostgreSQL ≥ 14** (getestet mit PostgreSQL 17/19)
- npm (im Lieferumfang von Node enthalten)

```bash
npm ci

# Variante A: eigener PostgreSQL-Server – Datenbank anlegen:
#   CREATE DATABASE disaster_company;
# Variante B: eingebettete Testdatenbank (Port 55432, Daten in .test-data/pg-55432/):
node scripts/dev-db.mjs 55432 disaster_company
```

`.env.example` nach `.env` kopieren und `DATABASE_URL` anpassen, z. B.:

```env
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/disaster_company
PORT=3000
NODE_ENV=development
```

```bash
npm run build     # baut den Client nach dist/
npm start         # startet Server auf http://localhost:3000 (führt Migrationen automatisch aus)
```

Entwicklungsmodus mit Hot Reload (zwei Terminals): `npm run dev` (Server, Port 3000) und `npm run dev:client`
(Vite, Port 5173). Mehrere Spieler lokal: zweites Fenster/Inkognito, beitreten per Lobby-Liste oder Code;
Beitritt per Link `http://localhost:3000/?room=CODE` möglich.

---

## Umgebungsvariablen

V3.1 benötigt **keine neuen Pflichtvariablen** gegenüber V1.0/V2.0/V3.0.

| Variable | Pflicht | Standard | Beschreibung |
|---|---|---|---|
| `DATABASE_URL` | ja | – | PostgreSQL-Verbindungs-URL, z. B. `postgres://user:pass@host:5432/disaster_company` |
| `DATABASE_SSL` | nein | `false` | `true` erzwingt TLS zur Datenbank (z. B. Render „External Database URL“) |
| `PORT` | nein | `3000` | Port des Webservers (Render setzt `PORT` automatisch) |
| `NODE_ENV` | nein | `development` | `production` aktiviert `Secure`-Cookies hinter HTTPS-Proxy |
| `TRUST_PROXY` | nein | `1` | Anzahl vertrauenswürdiger Proxy-Hops (Render: `1`) |

Sitzungen nutzen zufällige Tokens (in der DB nur als Hash gespeichert); ein `SESSION_SECRET` ist nicht erforderlich.

---

## Steuerung

| Aktion | PC (Standard) | Gamepad | Touch |
|---|---|---|---|
| Bewegen | `W A S D` | linker Stick | Joystick |
| Kamera | Maus (klicken für Mausfang) | rechter Stick | Fingerziehen |
| Springen / Fahrzeugbremse | `Leertaste` | A / ✕ | „Springen“ |
| Rennen | `Shift` | B / ○ | „Rennen“ |
| Greifen / Tragen | Linke Maustaste | RT / R2 | „Greifen“ |
| Werfen | Rechte Maustaste | LT / L2 | „Werfen“ |
| Drehen (beim Tragen) | `Q` | LB / L1 | „Drehen“ |
| Ablegen | `G` | Back / Share | „Ablegen“ |
| Interagieren (Türen, Knöpfe, Aufzug, Laderaum, Berufsstand) | `E` | X / ▢ | „Interagieren“ |
| Fahrzeug betreten/verlassen | `F` | Y / △ | „Fahrzeug“ |
| Gabel / Schaufel / Haken heben & senken | `R` / `C` | D-Pad hoch/runter | „Gabel ▲/▼“ |
| Neigen / Kippen / Kuppeln / Verriegeln | `V` | RB / R1 | „Neigen“ |
| Kran (im Fahrzeug): Schwenken / Laufkatze | `Leertaste` + `A`/`D` bzw. `W`/`S` | Stick + Taste | Touch-Buttons |
| Schubsen | `X` | LS drücken | „Schubsen“ |
| Kameraansicht wechseln | `B` (einstellbar) / Pausenmenü | – | Icon |
| **Foto-Modus** | **`P`** (einstellbar), 📸-Button, Pausenmenü | – | 📸-Button |
| Sabotage-Menü | `Z` (einstellbar) | – | 😈-Button |
| Kartenübersicht (Wegpunkt) | `M` | – | 🗺️-Button |
| Debug-Overlay | `F3` oder 🐞 | – | 🐞 |
| Chat | `T` | – | 💬 |
| Scoreboard / Spielerliste | `Tab` (halten) | Back + Start | Icon oben rechts |
| Pause | `Esc` | Start / Options | ⏸️ |

Im Foto-Modus: Ziehen = Kamera drehen, Mausrad = Zoom, `P` oder `Esc` = beenden.
Alle Tasten der Steuerungsliste (auch Pause, Chat, Spielerliste, Foto-Modus und Sabotage-Menü),
Mausempfindlichkeit, Invertierung, Kameraentfernung, Gamepad-Deadzone und Touch-Größe sind unter
**Einstellungen** änderbar. Fest belegt sind `M` (Kartenübersicht), `F3` (Debug) sowie Mausrad und
Ziehen im Foto-Modus; `Escape` löst immer die Pause aus (bzw. schließt den Foto-Modus). Schmale
Hochformat-Viewports zeigen das Spiel nur eingeschränkt; für Touch-Geräte ist Querformat gedacht.

---

## Tests, Build, Benchmark & ZIP

```bash
npm test          # Unit-/Integrations-Tests (ohne DB laufen die DB-Tests als „skipped“)
npm run build     # Produktions-Build des Clients nach dist/
npm run zip       # erstellt DisasterCompany3D_V3.1.zip (benötigt das Programm „zip“)
```

Datenbank-Migrationstest separat gegen eine leere Testdatenbank:

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/disaster_company node --test tests/v2.test.js
```

Benchmark gegen einen laufenden Server (Standard: `http://127.0.0.1:3002`):

```bash
node scripts/benchmark.mjs --players 2,8,16,32 --seconds 8 \
  --compare benchmarks/v3-reference.json --gate --out benchmarks/v3.1-server.json
```

Geprüft werden: Ränge/XP/Shop, Bewegung/Kollision, Profile/Belohnungen/Doppelbelohnungsschutz,
V2-Katalog und Karten, alle Auftragstypen beider Karten, V3-Geräteerkennung, Auto-Qualität, Hysterese,
FrameStats, Chaos-Shift-Katalog, Performance-Budgets, V3.1-Aufgabenlogik (Basislinie, Zeiträume,
Einlösen genau einmal, öffentliche Ansicht), Auftragsplan-Code und Room-Validierung, Reihenfolge in
`generateOrder`, Grafikempfehlung, Notfall-Stufe, Foto-Tasten-Registrierung sowie die additiven
Migrationen 002, 003 und 004 auf einer frischen Datenbank.

Aktueller Stand (22.12.2026): `npm test` 47 bestanden, 1 DB-Test übersprungen; mit Testdatenbank
11/11 in `tests/v2.test.js`; `npm run build` erfolgreich; Benchmark V3.1 ohne Budgetverstöße.

Das ZIP enthält alle Projektdateien (inkl. `dist`-fähigem Quellcode, Migrationen, Benchmarks, Tests und
Dokumentation), aber **keine** `node_modules`, kein `dist`, keine `.env`, keine Logs und keine `.test-data`.
Die Dateien liegen direkt im ZIP-Stamm (ohne übergeordneten Ordner): In einen **neuen, leeren** Ordner entpacken
(z. B. mit „Alle extrahieren“) – dieser Projektordner enthält `package.json` direkt. Nicht in den alten
Projektordner entpacken, sonst bleibt der doppelte Ordner `DisasterCompany3D_V3.1/DisasterCompany3D_V3.1/`.
Nach dem Entpacken: `npm ci && npm run build && npm start`. Fürs Deployment siehe
[Deployment auf GitHub + Render](#deployment-auf-github--render) (dort gilt ein abweichender Build-Befehl).

---

## Deployment auf GitHub + Render

**Repository-Aufbau (wichtig):** `package.json`, `render.yaml`, `server/`, `client/` … müssen entweder direkt
im Repository-Stamm liegen (dann **Root Directory leer**) oder gemeinsam in genau einem Unterordner
`DisasterCompany3D_V3.1/` (dann **Root Directory `DisasterCompany3D_V3.1`**). Ein doppelter Ordner wie
`DisasterCompany3D_V3.1/DisasterCompany3D_V3.1/` ist ein Fehler: Render findet dann keine `package.json`
(`npm error ENOENT .../package.json`). Der Blueprint funktioniert nur, wenn `render.yaml` im Repository-Stamm
liegt.

| Einstellung | Wert |
|---|---|
| **Root Directory** | *(leer lassen – Repository-Wurzel; oder `DisasterCompany3D_V3.1`, wenn alle Dateien in diesem Unterordner liegen)* |
| **Build Command** | `npm ci --include=dev && npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/api/status` |
| **Runtime** | Node 22.12–24 (aus `package.json` `engines`; Render wählt die neueste passende Version) |
| **Pflicht-Env** | `DATABASE_URL` (auf Render per „Add from Database“ / Blueprint automatisch) |
| **Empfohlene Env** | `NODE_ENV=production`, `TRUST_PROXY=1`, `DATABASE_SSL=false` (bei externer DB-URL `true`) |

**Warum `--include=dev`?** Auf Render sind Service-Umgebungsvariablen auch beim Build gesetzt. Mit
`NODE_ENV=production` lässt npm sonst alle `devDependencies` weg – darunter Vite. Der Build bricht dann mit
`sh: 1: vite: not found` ab. `--include=dev` installiert die Build-Werkzeuge trotzdem; `NODE_ENV=production`
bleibt für den Betrieb gesetzt.

### Bestehendes Repository aufräumen (z. B. doppelter Ordner)
Liegt im Repository schon `DisasterCompany3D_V3.1/DisasterCompany3D_V3.1/` (Log: `Using Node.js version ... via
DisasterCompany3D_V3.1/package.json`, dann `npm error ENOENT .../DisasterCompany3D_V3.1/package.json`), gibt es zwei Wege:

- **Schnell:** Root Directory auf `DisasterCompany3D_V3.1/DisasterCompany3D_V3.1` setzen und Build-/Start-Befehl
  wie in der Tabelle eintragen. Das bestehende Repository funktioniert damit sofort.
- **Sauber:** Das neue ZIP in einen **neuen, leeren** Ordner entpacken. Auf GitHub den alten Ordner
  `DisasterCompany3D_V3.1` komplett löschen – im Browser auf github.com die Taste `.` drücken (öffnet VS Code
  im Browser / github.dev), dort den Ordner löschen, dann die Dateien aus dem entpackten Ordner in den
  Repository-Stamm ziehen und committen. Alternativ GitHub Desktop verwenden. Zielstruktur: `package.json`,
  `render.yaml`, `server/`, `client/` … direkt im Repository-Stamm; Root Directory leer lassen.

Hinweis: GitHub-Web-Uploads nehmen keine Punktdateien mit; `.gitignore` und `.env.example` fehlen im Repository
meist. Für den Deploy ist das unkritisch – `.env.example` ist nur eine Vorlage, `.gitignore` schützt bei
späterer Git-Nutzung vor versehentlichem Hochladen von `node_modules`, `dist` und `.env`.

### Variante A – Blueprint (`render.yaml`)
Voraussetzung: `render.yaml` liegt im Repository-Stamm (siehe „Repository-Aufbau“). Liegen die Dateien nur
im Unterordner `DisasterCompany3D_V3.1/`, funktioniert der Blueprint nicht – nutze dann Variante B.

1. Auf [render.com](https://render.com) anmelden, GitHub verbinden.
2. **New +** → **Blueprint** → Repository wählen → **Apply**. Render legt den Web-Service `disaster-company-3d`
   und die PostgreSQL-Datenbank `disaster-company-db` (Tarif Free, Region Frankfurt) an, baut und startet automatisch.
3. Nach dem Deploy die URL öffnen; Migrationen laufen beim Start automatisch.

### Variante B – Manuell
1. **New +** → **Postgres** → Name z. B. `disaster-company-db`, Tarif Free, anlegen.
2. **New +** → **Web Service** → Repository verbinden: Root Directory leer (bzw. `DisasterCompany3D_V3.1`, wenn
   die Dateien in diesem Unterordner liegen), Build Command `npm ci --include=dev && npm run build`,
   Start Command `npm start`, Health Check `/api/status`.
3. Environment Variables: `DATABASE_URL` (Internal Database URL), `NODE_ENV=production`, `TRUST_PROXY=1`,
   `DATABASE_SSL=false`. Deploy starten.

Hinweise zum kostenlosen Tarif: Free-Web-Services schlafen nach Inaktivität (Kaltstart ~30–60 s).
Kostenlose PostgreSQL-Instanzen sind bei Render zeitlich begrenzt (gültige Render-Bedingungen prüfen);
ggf. kostenpflichtigen Tarif oder externe PostgreSQL nutzen (`DATABASE_URL`, ggf. `DATABASE_SSL=true`).

---

## Update eines bestehenden Servers

**Wichtig: Die bestehende Datenbank und ihren `DATABASE_URL` unbedingt behalten.** Nicht löschen, nicht neu
anlegen, keine Tabellen manuell leeren. Die Migrationen 002–004 ergänzen nur Spalten/Tabellen/Indizes.

1. **Backup (dringend empfohlen):** In Render → Datenbank → *Backups* bzw. per `pg_dump "$DATABASE_URL" > backup.sql`.
2. **GitHub aktualisieren:** ZIP entpacken, Inhalt in den bestehenden, mit dem Render-Service verbundenen
   Repository-Ordner kopieren (ohne `.env`, `node_modules`, `dist`, `.test-data`), dann:
   ```bash
   git status
   git add .
   git commit -m "Disaster Company 3D – V3.1 Aufgaben, Foto-Modus & Grafik-Feinschliff"
   git push
   ```
   Alternativ Dateien über die GitHub-Weboberfläche hochladen/ersetzen. Wichtig: `migrations/003_v3_performance_chaos.sql`,
   `migrations/004_v31_tasks.sql`, `shared/`, `server/`, `client/`, `scripts/`, `package.json` und `package-lock.json`.
3. **Render deployt automatisch** (bei `autoDeploy: true`), sobald der Branch gepusht ist. Sonst in Render →
   Web-Service → **Manual Deploy** → *Deploy latest commit* starten.
4. **Prüfen:** Build-Log ansehen (`npm ci --include=dev && npm run build`), Start-Log auf erfolgreiche Migrationen prüfen
   (`002`–`004`), `https://DEINE-URL/api/status` öffnen → `"version":"3.1.0"`, `"db":"ok"`.
5. **Spielstand prüfen:** Mit einem bestehenden Benutzernamen + PIN anmelden; Geld, XP, Level, Shop-Artikel,
   Statistiken und Aufgaben müssen erhalten sein bzw. additiv ergänzt werden. Danach optional eine Testrunde starten.
6. **Keine neuen Env-Variablen nötig.** Bei Problemen ist ein Rollback auf das vorherige Render-Deployment möglich;
   die Migrationen zerstören keine bestehenden Daten.

---

## Projektstruktur

```
DisasterCompany3D_V3.1/
├── README.md / CHANGELOG.md
├── PERFORMANCE_REPORT.md / PERFORMANCE_GUIDELINES.md / AGENTS.md
├── package.json / package-lock.json / render.yaml / .env.example / .gitignore
├── vite.config.js
├── benchmarks/
│   ├── v2-server-baseline.json / v3-reference.json   # Vergleichsreferenzen
│   ├── v3.1-server.json                              # V3.1-Lauf (2/8/16/32 Spieler)
│   └── v3-server-teamwork.json / v3-smoke.json
├── migrations/
│   ├── 001_init.sql                          # V1.0: players, sessions, order_rewards, schema_migrations
│   ├── 002_v2_industrial_expansion.sql       # V2.0: Berufe, Firmen, Belohnungsschutz-Tabellen
│   ├── 003_v3_performance_chaos.sql          # V3.0: round_history, best_round, Indizes
│   └── 004_v31_tasks.sql                     # V3.1: players.tasks (Aufgaben-Zustand)
├── shared/
│   ├── catalog.js               # Version, Ränge, Shop, Berufe, Modi, Aufträge, Ereignisse, Grafikprofile, Budgets
│   ├── tasks.js                 # V3.1 Aufgaben-Zentrale (Tages-/Wochen-/Karriereaufgaben, Einlösen)
│   ├── orderChain.js            # V3.1 Auftragsplan (DCK1-Code, Validierung)
│   ├── layout.js / mapBuilder.js / campus.js / harbor.js / maps.js
│   └── movement.js              # Spielerbewegung, Kollisionen
├── server/
│   ├── index.js                 # Express-App, REST-API, Socket.IO, Start/Shutdown
│   ├── config.js / db.js / migrate.js / auth.js / repository.js / profiles.js / companies.js
│   └── game/
│       ├── world.js / worldV2.js / worldV3.js   # Physik, Karten, Fahrzeuge, Maschinen, Events, Chaos Shift
│       ├── orders.js / ordersV2.js              # Auftragserzeugung (inkl. Auftragsplan), Fortschritt
│       ├── Room.js / RoomsManager.js            # Lobby, Runden, Modi, Host-Funktionen, Räume
├── client/
│   ├── index.html / public/                     # deutsche UI, Icons
│   └── src/
│       ├── main.js              # Screens, Aufgaben-Zentrale, Shop, Firma, Lobby, Einstellungen, PC-Test
│       ├── net.js / input.js    # Socket.IO; Tastatur/Maus, Gamepad, Touch
│       ├── performance.js       # Geräteerkennung, Grafikprofile, QualityController, FrameStats, Empfehlung
│       ├── game.js              # GameClient: HUD, Kamera, Foto-Modus, Kartenübersicht, Debug
│       ├── menu.js / audio.js / ui-utils.js / style.css
│       └── render/              # Welt, Fahrzeuge, Charaktere, Props, Effekte, Texturen
├── scripts/
│   ├── benchmark.mjs            # Server-/Netzwerk-Benchmark mit --compare/--gate/--justify
│   ├── dev-db.mjs               # Lokale eingebettete PostgreSQL-Testdatenbank
│   └── make-zip.mjs             # Erstellt DisasterCompany3D_V3.1.zip
└── tests/
    ├── catalog.test.js / movement.test.js / profiles.test.js
    ├── v2.test.js               # V2-Katalog, Karten, Profile, Aufträge, DB-Migration 002–004
    ├── v3.test.js               # Performance-Katalog, Geräteerkennung, Auto-Qualität, Chaos Shift, Migration 003
    ├── v31.test.js              # Aufgaben, Auftrags-Editor, Grafik-Check, Barrierefreiheit, Foto-Taste, Migration 004
    └── benchmark.test.js        # Budgetlogik und V3-Referenzwerte
```

---

## Datenbank, Speichern & Sicherheit

- **Tabellen:** `players` (Spielstände als JSON-Spalten, `version` für optimistische Sperren, u. a.
  `professions`, `active_profession`, `graphics`, `controls`, `round_history`, `best_round`, `tasks`),
  `sessions` (gehashte Tokens), `order_rewards`, `companies`, `company_members`, `company_invites`,
  `company_rewards`, `profession_rewards`, `schema_migrations`.
- **Addition in V3.1:** `players.tasks JSONB NOT NULL DEFAULT '{}'` (Aufgaben-Zustand: Zeitraum-Schlüssel,
  Basislinien, eingelöste Aufgaben). Grafik-, Steuerungs- und Barrierefreiheits-Optionen liegen weiterhin
  in der bestehenden JSONB-Spalte `graphics`.
- **PINs:** `scrypt` mit individuellem Salt, niemals im Klartext; Konten ohne PIN bleiben erreichbar,
  PIN im Profil setz-/änder-/entfernbar.
- **Sessions:** zufälliges Token im `HttpOnly`-Cookie (`dc3d_sid`, 30 Tage, in Produktion `Secure` und
  `SameSite=Lax`), DB speichert nur den Hash.
- **Speichern:** Server bleibt autoritative Quelle; Save-Chain pro Spieler, Autosave alle 30 s,
  Sofortspeichern nach Auftrag/Aufgaben-Einlösung und beim Verlassen. Doppelte Belohnungen werden über
  `order_rewards`, `company_rewards`, `profession_rewards` und den Aufgaben-Zustand abgefangen.
- **Case-insensitive Benutzernamen:** `username_key` UNIQUE; „Max“ und „max“ sind dasselbe Konto.
- **Serverprüfung:** Bewegungen, Fahrzeugaktionen, Interaktionen, Sabotage (Abkühlung, Schutz, Host-Schalter),
  Berufswechsel, Firmenrechte, Lobby-Einstellungen inkl. Auftragsplan, Aufgaben-Einlösungen und Belohnungen
  werden serverseitig geprüft.

---

## Bekannte Einschränkungen & nicht getestete Funktionen

Ehrliche Übersicht – V3.1 ist umfangreich, aber nicht jede Funktion konnte unter Realbedingungen geprüft werden:

- **Kein Live-Deploy auf Render/GitHub:** Anleitung und `render.yaml` sind vorbereitet; ein echter Push/Deploy
  wurde nicht ausgeführt (kein Push erwünscht).
- **Keine echte Zielhardware:** Kein Benchmark für FPS/Draw Calls auf echten PCs, Smartphones oder Tablets.
  Im Headless-Cloud-Browser (Software-Rendering) wurden je nach Profil ca. 6–19 FPS gemessen; die
  60-/30-FPS-Ziele sind damit **nicht** belegt. Details: [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).
- **Kein Lasttest mit 32 echten Spielern:** Der Benchmark nutzt 32 simulierte Socket-Clients über 8 s;
  lang andauernde Runden mit 32 echten Spielern stehen aus.
- **Keine echten Mobilgeräte oder Gamepads:** Touch-UI und Gamepad-Steuerung sind implementiert und über
  schmale Viewports bzw. Codeprüfung abgedeckt, aber nicht auf Hardware bedient. Hochformat ist nur
  eingeschränkt nutzbar.
- **Kein Gehörtest:** Alle Geräusche/Musik sind prozedural; in der Testumgebung ohne Audioausgabe wurde nur
  die fehlerfreie Ausführung geprüft, nicht der Klang.
- **Foto-Modus:** Öffnen/Schließen per Taste `P`, `Esc` und Button sowie Filter, Zoom und PNG-Speicherung
  wurden im Cloud-Browser geprüft; die Bildqualität auf echten Displays und sehr großen Auflösungen wurde
  nicht auf Zielhardware bewertet.
- **PC-Grafik-Check:** Die Empfehlungslogik ist mit Unit-Tests abgedeckt; der Messlauf im Cloud-Browser
  (Software-Rendering, Ø 6 FPS) empfahl korrekt „Ultra Performance“. Die Empfehlung auf echter Hardware
  (z. B. 144-Hz-Monitor) steht aus.
- **Auftragsabläufe nicht alle im Browser durchgespielt:** Alle Auftragstypen beider Karten werden automatisiert
  generiert und auf gültige Werte geprüft; das vollständige manuelle Durchspielen jedes einzelnen Auftrags
  (besonders mehrspurige Ketten und Team Battle mit echten Teams) im Browser steht aus.
- **Team Battle:** Beide Teams spielen denselben Auftragspool; Punkte erhält nur das Team mit mehr
  Beitragenden, bei Gleichstand bleibt der Auftrag punktlos. Teamzuteilung nach Sitzplatz (Alpha/Beta).
- **Firmen-Fahrzeugfreischaltungen:** Meilensteine werden angezeigt, schalten aber derzeit keine zusätzlichen
  Fahrzeuge frei.
- **Maschinen- und Fahrzeugdetails:** Alle Fahrzeugtypen, Kräne, Förderbänder, Tore, Aufzug und Schiffsplattform
  wurden serverseitig bewegt/ausgelöst; nicht jede Kombination wurde visuell im Browser begutachtet.
  Sortier-/Verpackungsmaschinen verarbeiten keine echten Warenströme (Aufträge prüfen Ablage/Position).
- **Aufgaben-Zeiträume:** Tages- und Wochenaufgaben wechseln nach UTC bzw. ISO-Woche, nicht nach lokaler Uhrzeit.
- **Physik:** Klemmen gegen Explosionen/Zittern sind eingebaut; unter extremen Mehrspieler-Situationen können
  vereinzelt noch Clipping oder Nachzieher auftreten.
- **Netzwerkunterbrechungen/Serverneustart:** Reconnect ist implementiert; ein kontrollierter Serverneustart
  mitten in einer Runde mit Reconnect über einen echten Proxy wurde nicht getestet (Räume liegen im Speicher,
  Spielstände in PostgreSQL).
- **Nicht in V3.1 enthalten:** Mitarbeiter-NPCs, Produktionsketten mit echten Warenströmen und Sprachchat
  waren als Ideen im Gespräch, sind aber bewusst nicht umgesetzt worden.
- **WebGL 2 erforderlich:** Moderne Chrome-/Firefox-/Edge-/Safari-Versionen; sehr alte GPUs oder
  Software-Rendering laufen langsamer (Profil „Ultra Performance“ hilft).

---

## Fehlerbehebung

| Problem | Ursache / Lösung |
|---|---|
| Deploy bricht im Build ab: `sh: 1: vite: not found` | `NODE_ENV=production` ist beim Build gesetzt; npm lässt dann die `devDependencies` (Vite) weg. Build Command `npm ci --include=dev && npm run build` verwenden (`render.yaml` enthält das bereits; siehe „Warum `--include=dev`?“). |
| Deploy auf Vercel, Netlify oder Cloudflare Pages schlägt fehl | Das Spiel braucht einen dauerhaft laufenden Node.js-Server (Express + Socket.IO) und PostgreSQL. Diese Static-/Serverless-Hosts sind nicht geeignet. Nutze Render (Blueprint oder manuell) oder einen anderen Node-Host mit PostgreSQL. |
| Deploy bricht beim Start ab / Health Check schlägt fehl | `DATABASE_URL` fehlt oder ist falsch. In Render → Web-Service → Environment prüfen (Internal Database URL, `DATABASE_SSL=false`). Das Start-Log zeigt die genaue Meldung (der Server versucht 8× 2 s lang, die Datenbank zu erreichen). |
| Build-Log: `npm error ENOENT ... /DisasterCompany3D_V3.1/package.json`, davor `Using Node.js version ... via DisasterCompany3D_V3.1/package.json` | Der Ordner liegt doppelt (`DisasterCompany3D_V3.1/DisasterCompany3D_V3.1/...`) oder die Root Directory zeigt eine Ebene zu hoch. Root Directory auf den Ordner mit `package.json` setzen (z. B. `DisasterCompany3D_V3.1/DisasterCompany3D_V3.1`) oder das Repo aufräumen: Dateien in den Repository-Stamm verschieben, Root Directory leer lassen. |
| Build-Log: `Running build command 'npm install'` | Render nutzt den Standard-Befehl, nicht `render.yaml` (Service manuell angelegt). Build Command auf `npm ci --include=dev && npm run build` und Start Command auf `npm start` setzen – sonst fehlt der Client-Build (`dist`). |
| Build findet `package.json` nicht („Root directory does not exist“) | Root Directory muss der Ordner mit `package.json` sein: Repository-Wurzel leer lassen; nur bei Unterordner `DisasterCompany3D_V3.1` eintragen. |
| „DATABASE_URL ist nicht gesetzt“ | `.env` anlegen (siehe `.env.example`) oder Variable in Render setzen. |
| „Die Datenbank ist nicht erreichbar“ | Läuft PostgreSQL? Host/Port/Benutzer/Passwort prüfen; bei externer DB `DATABASE_SSL=true` setzen. |
| „Eine Datenbanktabelle fehlt“ | `npm run migrate` ausführen oder Server neu starten (Migrationen laufen automatisch). |
| „Dieser Benutzername ist bereits vergeben“ | Anderen Namen wählen oder mit PIN anmelden; Benutzernamen sind case-insensitiv eindeutig. |
| Kaltstart dauert lange auf Render | Free-Tarif schläft bei Inaktivität; nach ~30–60 s ist die Seite erreichbar. |
| Kein Ton im Browser | Browser starten Audio erst nach erster Interaktion (Klick/Taste); Regler unter Einstellungen → Audio prüfen. |
| Maussteuerung reagiert nicht | In die Spielfläche klicken (Pointer-Lock); `Esc` löst den Mausfang. |
| `P` öffnet den Foto-Modus nicht | Seit V3.1 behoben. Prüfen, ob der Server den aktuellen Build ausliefert (`npm run build`, Seite neu laden); Taste ggf. unter Einstellungen → Steuerung prüfen. |
| Ruckeln auf schwachen Geräten | Profil „Ultra Performance“ wählen, Auflösung senken, FPS-Limit setzen, „Automatische Optimierung“ aktiv lassen; PC-Test in den Einstellungen ausführen. |
| Raum nach Server-Neustart weg | Räume liegen im Speicher; nach Neustart neuen Raum erstellen. Spielstände bleiben in PostgreSQL erhalten. |

Viel Spaß bei der Schicht! 📦🚚🏗️
