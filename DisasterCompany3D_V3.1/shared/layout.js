// Disaster Company 3D – Kartenlayout "Logistikzentrum".
// Diese Datei ist die einzige Quelle für Kollisionsflächen, Bodenhöhen, Zonen und Förderbänder.
// Der Client baut daraus die 3D-Welt, der Server baut daraus die Rapier-Statik.

export const MAP = Object.freeze({
  warehouse: { x1: -35, x2: 35, z1: -23, z2: 23, height: 10 },
  parking: { x1: -32.2, x2: 32.2, z1: 23, z2: 48 },
  mezzanine: { x1: -34, x2: 4.2, z1: 5, z2: 21, y: 4, thickness: 0.35 },
  stairs: { x1: -10.3, x2: -5.7, z1: -1, z2: 5, yBottom: 0, yTop: 4 },
  shaft: { x1: -1.2, x2: 3.2, z1: 5.4, z2: 9.6 },
  elevatorDeck: { x1: -1.0, x2: 3.0, z1: 5.6, z2: 9.4 },
  elevator: { bottomY: 0, topY: 4, speed: 2.1, doorZ1: 6.5, doorZ2: 8.5 },
  spawn: { x: -25.5, y: 0, z: -13.5, yaw: Math.PI },
  dockDoors: [
    { id: 'dock1', x1: 10.8, x2: 15.2, cx: 13 },
    { id: 'dock2', x1: 17.8, x2: 22.2, cx: 20 },
    { id: 'dock3', x1: 24.8, x2: 29.2, cx: 27 },
  ],
});

export const INTERACT_RULES = Object.freeze({
  interactionRange: 2.9,
  vehicleEnterRange: 3.3,
  elevatorCallRange: 3.0,
  shoveRange: 2.35,
});

// ------------------------------------------------------------------ Zonen

export const ZONES = Object.freeze({
  receiving: { id: 'receiving', label: 'Warenannahme', short: 'Annahme', x: -25.5, z: -12.5, r: 2.6, color: '#f2c230' },
  cleanup: { id: 'cleanup', label: 'Auffangzone', short: 'Aufräumen', x: -29.5, z: -18.5, r: 2.2, color: '#f2c230' },
  packing: { id: 'packing', label: 'Verpackung', short: 'Verpackung', x: -10.5, z: 13.8, r: 4.5, color: '#7dd3fc' },
  bins: {
    red: { id: 'red', label: 'Sortierung Rot', short: 'Rot', x: 14, z: -3.6, r: 1.55, color: '#e94b4b' },
    blue: { id: 'blue', label: 'Sortierung Blau', short: 'Blau', x: 19, z: -3.6, r: 1.55, color: '#3b82f6' },
    green: { id: 'green', label: 'Sortierung Grün', short: 'Grün', x: 24, z: -3.6, r: 1.55, color: '#34b86b' },
    yellow: { id: 'yellow', label: 'Sortierung Gelb', short: 'Gelb', x: 29, z: -3.6, r: 1.55, color: '#f2c230' },
  },
  stations: {
    s1: { id: 's1', label: 'Versand 1', short: 'Versand 1', x: 13, z: 19.7, r: 1.8, color: '#38bdf8' },
    s2: { id: 's2', label: 'Versand 2', short: 'Versand 2', x: 20, z: 19.7, r: 1.8, color: '#fb923c' },
    s3: { id: 's3', label: 'Versand 3', short: 'Versand 3', x: 27, z: 19.7, r: 1.8, color: '#a78bfa' },
  },
  storage: {
    s1: { id: 's1', label: 'Lagerplatz 1', short: 'Lagerplatz 1', x: 13, z: -15.2, r: 1.85, color: '#facc15' },
    s2: { id: 's2', label: 'Lagerplatz 2', short: 'Lagerplatz 2', x: 20, z: -15.2, r: 1.85, color: '#facc15' },
    s3: { id: 's3', label: 'Lagerplatz 3', short: 'Lagerplatz 3', x: 27, z: -15.2, r: 1.85, color: '#facc15' },
  },
  elevatorCallGround: { id: 'elevatorGround', x: -2.2, z: 7.5, r: 1.7 },
  elevatorCallTop: { id: 'elevatorTop', x: -2.2, z: 7.5, r: 1.7 },
});

export const SPAWN_POINTS = Object.freeze({
  receiving: [
    [-22.8, -11.2], [-24.2, -15.8], [-28.2, -11.6], [-22.4, -18.2],
    [-27.4, -14.3], [-20.8, -14.0], [-25.2, -9.8],
  ],
  packing: [
    [-16.2, 13.5], [-12.4, 13.5], [-8.6, 13.5], [-4.8, 13.5],
    [-16.2, 17.25], [-12.4, 17.25], [-8.6, 17.25], [-4.8, 17.25],
  ],
  scattered: [
    [-4.4, 2.6], [5.2, 3.2], [10.5, 7.8], [14.8, 9.6], [-17.4, 6.8],
    [25.6, 11.2], [28.4, 6.4], [-22.0, 4.2], [7.0, 10.6], [11.5, -0.2],
    [28.8, 12.8], [-4.2, 8.8], [10.8, 2.2], [30.0, -6.2],
  ],
});

// --------------------------------------------------------------- Förderbänder

// top = Oberkante des Bandes. dx/dz = Laufrichtung (normiert).
export const BELTS = Object.freeze([
  { id: 0, name: 'Band A', cx: -8, cz: -5.8, len: 12, w: 1.3, top: 0.78, dx: 1, dz: 0, speed: 1.1 },
  { id: 1, name: 'Band B', cx: 4.5, cz: -5.8, len: 9, w: 1.3, top: 0.78, dx: 1, dz: 0, speed: 1.1 },
  { id: 2, name: 'Band C', cx: 20, cz: 1.9, len: 6.2, w: 1.3, top: 0.78, dx: 0, dz: -1, speed: 1.0 },
]);

// ------------------------------------------------------------------ Fahrzeuge

export const VEHICLE_SPAWNS = Object.freeze([
  { id: 'forklift-1', type: 'forklift', x: -2.6, z: 15.2, yaw: 0 },
  { id: 'palletjack-1', type: 'palletjack', x: 1.2, z: 19.0, yaw: 0 },
  { id: 'van-1', type: 'van', x: 7.9, z: 15.8, yaw: Math.PI / 2 },
]);

export const CARGO_BAY = Object.freeze({
  // lokal zum Fahrzeugursprung (Mitte, Bodenhöhe) – Lieferwagen & E-Transporter
  floorTop: 0.62,
  x1: -0.82, x2: 0.82, z1: 0.05, z2: 1.95, yTop: 2.45, rearDoorZ: 2.32,
});

// Alle Fahrzeuge teilen dieses Datenformat. Werte sind für Serverphysik UND Clientdarstellung maßgeblich.
export const VEHICLE_DEFS = Object.freeze({
  forklift: { name: 'Gabelstapler', class: 'forklift', engine: 'electric', liftKind: 'pallet', halfX: 0.62, halfZ: 1.45, height: 2.35, maxFwd: 5.6, maxRev: 3.6, accel: 5.5, brake: 11, drag: 2.2, turnRate: 1.75, forkMax: 2.6, tiltMax: 0.28, forkCenterZ: -1.7, forkLength: 1.15, forkWidth: 0.16, mastZ: -0.92, seat: [0, 0.62, 0.15], exit: [-1.35, 0, 0.1] },
  palletjack: { name: 'Palettenheber', class: 'palletjack', engine: 'electric', liftKind: 'pallet', halfX: 0.42, halfZ: 1.15, height: 1.35, maxFwd: 3.4, maxRev: 2.0, accel: 4.2, brake: 9, drag: 2.8, turnRate: 2.25, forkMax: 0.24, tiltMax: 0, forkCenterZ: -1.0, forkLength: 1.15, forkWidth: 0.14, mastZ: 0.58, seat: [0, 0.42, 0.55], exit: [-0.95, 0, 0.1] },
  van: { name: 'Lieferwagen', class: 'van', engine: 'diesel', halfX: 1.02, halfZ: 2.45, height: 2.55, maxFwd: 10.5, maxRev: 5.0, accel: 5.2, brake: 12, drag: 1.7, turnRate: 1.65, forkMax: 0, tiltMax: 0, seat: [0.42, 0.72, -1.25], exit: [-1.75, 0, -0.7], cargo: { center: [0, 0.62, 0.95], half: [0.82, 0.9, 0.95], floorTop: 0.62, x1: -0.82, x2: 0.82, z1: 0.05, z2: 1.95, yTop: 2.45, rearDoorZ: 2.32 } },
  evan: { name: 'Elektr. Lieferwagen', class: 'van', engine: 'electric', halfX: 1.02, halfZ: 2.45, height: 2.55, maxFwd: 12.5, maxRev: 5.6, accel: 7.8, brake: 13, drag: 1.9, turnRate: 1.72, forkMax: 0, tiltMax: 0, seat: [0.42, 0.72, -1.25], exit: [-1.75, 0, -0.7], cargo: { center: [0, 0.62, 0.95], half: [0.82, 0.9, 0.95], floorTop: 0.62, x1: -0.82, x2: 0.82, z1: 0.05, z2: 1.95, yTop: 2.45, rearDoorZ: 2.32 }, color: '#67e8f9' },
  truck: { name: 'Sattelzug', class: 'truck', engine: 'diesel', halfX: 1.25, halfZ: 3.05, height: 3.7, maxFwd: 16.0, maxRev: 6.0, accel: 5.0, brake: 11, drag: 1.5, turnRate: 1.3, forkMax: 0, tiltMax: 0, seat: [0.5, 0.95, -1.25], exit: [-2.0, 0, -0.4], hitchZ: 3.05, canTowTrailer: true, color: '#ef4444' },
  trailer: { name: 'Sattelauflieger', class: 'trailer', engine: 'none', nonDrivable: true, halfX: 1.25, halfZ: 4.4, height: 3.75, maxFwd: 0, maxRev: 0, accel: 0, brake: 12, drag: 2.5, turnRate: 0, forkMax: 0, tiltMax: 0, seat: [0, 1, 0], exit: [2.6, 0, 0], cargo: { center: [0, 1.15, 0], half: [1.08, 1.15, 3.9], floorTop: 0.95, x1: -1.08, x2: 1.08, z1: -3.85, z2: 3.85, yTop: 3.45, rearDoorZ: 4.32 }, color: '#e2e8f0' },
  wheel_loader: { name: 'Radlader', class: 'loader', engine: 'diesel', liftKind: 'bucket', halfX: 1.25, halfZ: 2.35, height: 3.15, maxFwd: 9.5, maxRev: 6.5, accel: 5.8, brake: 12, drag: 2.0, turnRate: 2.0, forkMax: 2.4, tiltMax: 0.55, forkCenterZ: -2.55, forkLength: 0.95, forkWidth: 0.35, mastZ: -1.3, seat: [0, 1.45, 0.2], exit: [-1.9, 0, 0], massKg: 6200, color: '#f59e0b' },
  excavator: { name: 'Bagger', class: 'excavator', engine: 'diesel', liftKind: 'bucket', halfX: 1.4, halfZ: 2.15, height: 3.3, maxFwd: 4.2, maxRev: 3.6, accel: 4.5, brake: 10, drag: 2.4, turnRate: 2.2, forkMax: 2.8, tiltMax: 0.7, forkCenterZ: -3.0, forkLength: 1.0, forkWidth: 0.4, mastZ: -1.2, seat: [0, 1.5, 0.15], exit: [-2.1, 0, 0], massKg: 8000, color: '#facc15' },
  mobile_crane: { name: 'Mobilkran', class: 'crane', engine: 'diesel', liftKind: 'hook', halfX: 1.55, halfZ: 3.2, height: 4.6, maxFwd: 8.0, maxRev: 4.2, accel: 4.2, brake: 10, drag: 1.8, turnRate: 1.15, forkMax: 5.2, tiltMax: 0.9, forkCenterZ: 0, forkLength: 0.8, forkWidth: 0.25, mastZ: 0.4, seat: [0.55, 1.45, -1.3], exit: [-2.2, 0, -0.4], crane: { pivotZ: 0.5, boomLength: 8.5, minHoist: 0.9, maxTrolley: 5.5, baseHeight: 3.2 }, massKg: 12000, color: '#f97316' },
  container_truck: { name: 'Containertransporter', class: 'containertruck', engine: 'diesel', liftKind: 'container', halfX: 1.5, halfZ: 4.6, height: 2.45, maxFwd: 9.5, maxRev: 5.2, accel: 5.5, brake: 11, drag: 1.9, turnRate: 1.55, forkMax: 0, tiltMax: 0, seat: [0.55, 0.98, -2.7], exit: [-2.1, 0, -2.0], containerBay: { x1: -1.15, x2: 1.15, z1: -3.7, z2: 3.7, floorTop: 1.7, yTop: 4.2 }, massKg: 5500, color: '#38bdf8' },
  sweeper: { name: 'Reinigungstraktor', class: 'sweeper', engine: 'electric', halfX: 0.72, halfZ: 1.35, height: 1.95, maxFwd: 6.8, maxRev: 3.8, accel: 6.5, brake: 13, drag: 2.6, turnRate: 2.5, forkMax: 0, tiltMax: 0, seat: [0, 0.86, 0.05], exit: [-1.35, 0, 0], sweep: { radius: 1.55, z: -1.55 }, massKg: 950, color: '#14b8a6' },
  tow_truck: { name: 'Abschleppfahrzeug', class: 'tow', engine: 'diesel', halfX: 1.12, halfZ: 2.85, height: 2.8, maxFwd: 12.0, maxRev: 5.2, accel: 5.4, brake: 12, drag: 1.7, turnRate: 1.7, forkMax: 0, tiltMax: 0, seat: [0.42, 0.9, -1.0], exit: [-1.95, 0, -0.4], tow: { maxMass: 12000, hitchZ: 2.9 }, massKg: 4800, color: '#eab308' },
  reach_stacker: { name: 'Hochregalstapler', class: 'reachstacker', engine: 'diesel', liftKind: 'pallet', halfX: 0.95, halfZ: 2.55, height: 4.2, maxFwd: 6.2, maxRev: 4.2, accel: 5.0, brake: 11, drag: 2.2, turnRate: 1.6, forkMax: 5.6, tiltMax: 0.32, forkCenterZ: -2.15, forkLength: 1.2, forkWidth: 0.18, mastZ: -1.0, seat: [0, 0.85, 0.15], exit: [-1.75, 0, 0.1], massKg: 9500, color: '#f97316' },
  harborcrane: { name: 'Containerkran', class: 'harborcrane', engine: 'electric', liftKind: 'hook', nonDrivable: true, halfX: 3.2, halfZ: 2.4, height: 9.5, maxFwd: 0, maxRev: 0, accel: 0, brake: 8, drag: 3, turnRate: 0.55, forkMax: 16.0, tiltMax: 1.0, forkCenterZ: 0, forkLength: 1.2, forkWidth: 0.25, mastZ: 0, seat: [0, 2.5, 1.3], exit: [0, 0, 4.0], crane: { pivotZ: 0.2, boomLength: 17, minHoist: 1.2, maxTrolley: 13.5, baseHeight: 24 }, massKg: 30000, color: '#f59e0b' },
});

// ---------------------------------------------------------------- Statische Welt

const colliders = [];
function add(x1, x2, z1, z2, y0, y1, tag, extra = {}) {
  colliders.push({ x1, x2, z1, z2, y0, y1, tag, ...extra });
}

// Außenwände der Lagerhalle
add(-35.4, -35.0, -23.4, 23.4, 0, 10, 'wall');
add(-35.4, 35.4, -23.4, -23.0, 0, 10, 'wall');
add(35.0, 35.4, -23.4, 23.4, 0, 10, 'wall');
// Südwand mit drei Toröffnungen (z = 23)
add(-35.4, 10.8, 23.0, 23.4, 0, 10, 'wall');
add(15.2, 17.8, 23.0, 23.4, 0, 10, 'wall');
add(22.2, 24.8, 23.0, 23.4, 0, 10, 'wall');
add(29.2, 35.4, 23.0, 23.4, 0, 10, 'wall');
for (const d of MAP.dockDoors) {
  add(d.x1, d.x2, 23.0, 23.4, 4.9, 10, 'wall-lintel');
  add(d.x1 - 0.28, d.x1 + 0.05, 22.25, 22.95, 0, 1.15, 'dock-post');
  add(d.x2 - 0.05, d.x2 + 0.28, 22.25, 22.95, 0, 1.15, 'dock-post');
}
// Parkplatzgrenzen (Zaun)
add(-32.5, -32.2, 23.4, 48.2, 0, 2.2, 'fence');
add(32.2, 32.5, 23.4, 48.2, 0, 2.2, 'fence');
add(-32.5, 32.5, 47.9, 48.2, 0, 2.2, 'fence');
// Sattelauflieger an Tor 3 (Deko, blockiert die Durchfahrt)
add(25.55, 28.45, 23.75, 33.6, 0, 3.7, 'trailer');

// Galerie / Empore
add(-34, -10.3, 4.82, 5.0, 4, 5.15, 'rail');
add(-5.7, 4.2, 4.82, 5.0, 4, 5.15, 'rail');
add(4.2, 4.38, 5.0, 21.0, 4, 5.15, 'rail');
add(-34, 4.2, 20.86, 21.04, 4, 5.15, 'rail');
// Seitliche Begrenzungen der Treppe (blockieren auch ebenerdiges Queren)
add(-10.62, -10.3, -1.0, 5.0, 0, 5.2, 'stair-rail');
add(-5.7, -5.38, -1.0, 5.0, 0, 5.2, 'stair-rail');

// Stützen unter der Empore
export const COLUMNS = Object.freeze([
  [-33.0, 14.8], [-22.0, 14.8], [-11.0, 14.8], [1.0, 14.8],
  [-33.0, 5.5], [-22.0, 5.5], [-11.25, 5.5],
]);
for (const [cx, cz] of COLUMNS) add(cx - 0.24, cx + 0.24, cz - 0.24, cz + 0.24, 0, 4, 'column');

// Aufzugsschacht (Türöffnung auf der Westseite, z 6.5..8.5)
add(-1.2, 3.2, 5.4, 5.6, 0, 7.6, 'shaft');
add(-1.2, 3.2, 9.4, 9.6, 0, 7.6, 'shaft');
add(3.0, 3.2, 5.4, 9.6, 0, 7.6, 'shaft');
add(-1.2, -1.0, 5.4, 6.5, 0, 7.6, 'shaft');
add(-1.2, -1.0, 8.5, 9.6, 0, 7.6, 'shaft');

// Raumwände auf der Empore (y 4..7.4)
const MW0 = 4.0, MW1 = 7.4;
// Pausenraum x[-32,-20], z[9.4,20.2], Tür x[-27.5,-25.9]
add(-32.18, -27.5, 9.4, 9.58, MW0, MW1, 'room-wall');
add(-25.9, -20.0, 9.4, 9.58, MW0, MW1, 'room-wall');
add(-20.18, -20.0, 9.4, 20.38, MW0, MW1, 'room-wall');
add(-32.18, -32.0, 9.4, 20.38, MW0, MW1, 'room-wall');
add(-32.18, -20.0, 20.2, 20.38, MW0, MW1, 'room-wall');
// Großraumbüro x[-18,-3.2], z[9.4,20.2], Türen x[-16.2,-14.6] und x[-7.4,-5.8]
add(-18.18, -16.2, 9.4, 9.58, MW0, MW1, 'room-wall');
add(-14.6, -7.4, 9.4, 9.58, MW0, MW1, 'room-wall');
add(-5.8, -3.02, 9.4, 9.58, MW0, MW1, 'room-wall');
add(-18.18, -18.0, 9.4, 20.38, MW0, MW1, 'room-wall');
add(-3.2, -3.02, 9.4, 20.38, MW0, MW1, 'room-wall');
add(-18.18, -3.02, 20.2, 20.38, MW0, MW1, 'room-wall');

// Hochregallager: zwei lange Regalreihen
export const HIGH_RACKS = Object.freeze([
  { x1: 9.5, x2: 33.3, z1: -21.7, z2: -20.3, zc: -21.0, bays: 8, height: 6.8 },
  { x1: 9.5, x2: 33.3, z1: -10.3, z2: -8.9, zc: -9.6, bays: 8, height: 6.8 },
]);
for (const r of HIGH_RACKS) add(r.x1, r.x2, r.z1, r.z2, 0, r.height, 'rack');

// Paketlager: zwei niedrige Regalreihen
export const PARCEL_SHELVES = Object.freeze([
  { x1: -32.5, x2: -19.5, z1: -3.0, z2: -2.2, height: 2.5 },
  { x1: -32.5, x2: -19.5, z1: 1.4, z2: 2.2, height: 2.5 },
]);
for (const s of PARCEL_SHELVES) add(s.x1, s.x2, s.z1, s.z2, 0, s.height, 'shelf');

// Warenannahme: Regal an der Nordwand
add(-33.0, -21.0, -22.8, -21.9, 0, 3.2, 'shelf');

// Förderbänder (Tragfläche + Block für Spieler)
for (const b of BELTS) {
  const alongX = Math.abs(b.dx) > 0.5;
  const hx = alongX ? b.len / 2 : b.w / 2;
  const hz = alongX ? b.w / 2 : b.len / 2;
  add(b.cx - hx, b.cx + hx, b.cz - hz, b.cz + hz, 0, b.top, 'conveyor', { beltId: b.id });
}
// Sortieranlage: Pfosten und Querträger (visuell auf Höhe 3.1)
export const SORTER_POSTS = Object.freeze([
  [11.3, -5.5], [16.5, -5.5], [21.5, -5.5], [26.5, -5.5], [31.4, -5.5],
]);
for (const [px, pz] of SORTER_POSTS) add(px - 0.14, px + 0.14, pz - 0.14, pz + 0.14, 0, 3.15, 'sorter-post');

// Verpackungstische
export const PACKING_TABLES = Object.freeze([
  { x: -16.2, z: 15.5 }, { x: -12.4, z: 15.5 }, { x: -8.6, z: 15.5 }, { x: -4.8, z: 15.5 },
]);
for (const t of PACKING_TABLES) add(t.x - 1.35, t.x + 1.35, t.z - 0.58, t.z + 0.58, 0, 0.9, 'packing-table');

// Büro: feste Schreibtischblöcke (y = 4..4.78)
export const DESKS = Object.freeze([
  { x: -15.6, z: 12.6 }, { x: -10.4, z: 12.6 }, { x: -15.6, z: 17.6 }, { x: -10.4, z: 17.6 },
]);
for (const d of DESKS) add(d.x - 1.25, d.x + 1.25, d.z - 0.62, d.z + 0.62, 4, 4.78, 'desk');

// Pausenraum: Küchenzeile und Verkaufsautomat
add(-32.0, -28.0, 19.25, 20.2, 4, 4.98, 'counter');
add(-21.25, -20.18, 18.1, 19.25, 4, 6.1, 'vending');

// Außenbereich: zwei geparkte Autos (Deko mit Kollision)
export const PARKED_CARS = Object.freeze([
  { x: -25.5, z: 43.4, yaw: 0, color: '#c84b4b' },
  { x: -19.6, z: 43.4, yaw: 0, color: '#3f7fbf' },
  { x: 16.5, z: 43.4, yaw: 0, color: '#d9a23a' },
  { x: 22.4, z: 43.4, yaw: 0, color: '#e2e8f0' },
]);
for (const c of PARKED_CARS) add(c.x - 1.0, c.x + 1.0, c.z - 2.15, c.z + 2.15, 0, 1.5, 'car');

export const STATIC_COLLIDERS = Object.freeze(colliders.map((c) => Object.freeze(c)));

/** Zusätzliche Türblocker, wenn der Aufzug nicht auf der jeweiligen Etage steht. */
export function getElevatorDoorBlockers(elevatorY, layout = null) {
  const out = [];
  if (layout) {
    for (const d of layout.elevatorDoors || []) {
      if (Math.abs(elevatorY - (d.floorY || 0)) > 0.35) out.push({ ...d, tag: 'elevator-door' });
    }
    return out;
  }
  const d = MAP.elevator;
  if (elevatorY > 0.35) out.push({ x1: -1.36, x2: -0.98, z1: d.doorZ1, z2: d.doorZ2, y0: 0, y1: 2.6, tag: 'elevator-door' });
  if (elevatorY < 3.65) out.push({ x1: -1.36, x2: -0.98, z1: d.doorZ1, z2: d.doorZ2, y0: 2.6, y1: 7.6, tag: 'elevator-door' });
  return out;
}

export function getCollidersWithElevator(elevatorY, layout = null, doorsOpen = null) {
  if (!layout) {
    const legacy = getElevatorDoorBlockers(elevatorY);
    return legacy.length ? STATIC_COLLIDERS.concat(legacy) : STATIC_COLLIDERS;
  }
  const extra = getElevatorDoorBlockers(elevatorY, layout);
  for (const d of layout.automaticDoors || layout.doors || []) {
    const isOpen = doorsOpen ? (typeof doorsOpen === 'function' ? doorsOpen(d.id) : !!doorsOpen[d.id] || doorsOpen[d.id] >= 0.8) : false;
    if (!isOpen) extra.push({ x1: d.x1, x2: d.x2, z1: d.z1, z2: d.z2, y0: d.y0 ?? 0, y1: d.y1 ?? 3.2, tag: 'auto-door', doorId: d.id });
  }
  return extra.length ? layout.colliders.concat(extra) : layout.colliders;
}

// --------------------------------------------------------------- Bodenhöhen

export const STEP_HEIGHT = 0.55;

function inRect(x, z, r) {
  return x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2;
}

/** Höhe der Treppenrampe an Position (x,z), oder null außerhalb der Treppe. */
export function stairHeightAt(x, z, layout = null) {
  const ramps = layout ? (layout.stairs || []) : [MAP.stairs];
  for (const s of ramps) {
    if (x < s.x1 || x > s.x2 || z < s.z1 || z > s.z2) continue;
    const axis = s.axis || 'z';
    if (axis === 'x') {
      const t = Math.min(1, Math.max(0, (x - s.x1) / (s.x2 - s.x1)));
      return s.yBottom + t * (s.yTop - s.yBottom);
    }
    const t = Math.min(1, Math.max(0, (z - s.z1) / (s.z2 - s.z1)));
    return s.yBottom + t * (s.yTop - s.yBottom);
  }
  return null;
}

export function isInsideShaftDeck(x, z, layout = null) {
  const d = layout ? layout.elevatorDeck : MAP.elevatorDeck;
  if (!d) return false;
  return x >= d.x1 && x <= d.x2 && z >= d.z1 && z <= d.z2;
}

export function isOnElevator(x, z, feetY, elevatorY, layout = null) {
  return isInsideShaftDeck(x, z, layout) && Math.abs(feetY - elevatorY) < 0.2;
}

function floorCandidate(x, z, currentY, limit, elevatorY, layout) {
  let best = layout.groundY ?? 0; // Gelände / Halle / Parkplatz
  for (const h of layout.groundHoles || []) {
    if (inRect(x, z, h)) { best = -Infinity; break; }
  }
  const stair = stairHeightAt(x, z, layout);
  if (stair !== null && stair <= limit && stair > best) best = stair;
  for (const r of layout.floorRegions || []) {
    if (!inRect(x, z, r)) continue;
    if (r.shaft && x >= r.shaft.x1 && x <= r.shaft.x2 && z >= r.shaft.z1 && z <= r.shaft.z2) continue;
    const y = r.y ?? 0;
    if (y > limit) continue;
    let isHole = false;
    for (const h of layout.floorHoles || []) {
      if ((h.y === undefined || h.y === y) && inRect(x, z, h)) { isHole = true; break; }
    }
    if (isHole) continue;
    if (y > best) best = y;
  }
  if (isInsideShaftDeck(x, z, layout) && elevatorY <= limit && elevatorY > best) best = elevatorY;
  if (best === -Infinity) best = layout.groundY ?? 0;
  return best;
}

/**
 * Liefert die höchste begehbare Bodenfläche unter den Füßen.
 * Kandidaten oberhalb von currentY + STEP_HEIGHT werden ignoriert.
 * layout: beliebiges Kartenlayout (baseRegions/floorRegions, stairs, elevatorDeck, floorHoles).
 * Ohne layout gilt das V1-Logistikzentrum (volle Abwärtskompatibilität).
 */
export function getFloorHeight(x, z, currentY, elevatorY = 0, layout = null) {
  const limit = currentY + STEP_HEIGHT;
  if (layout) return floorCandidate(x, z, currentY, limit, elevatorY, layout);
  let best = 0;
  const stair = stairHeightAt(x, z);
  if (stair !== null && stair <= limit && stair > best) best = stair;
  const m = MAP.mezzanine;
  const inMezz = x >= m.x1 && x <= m.x2 && z >= m.z1 && z <= m.z2;
  const inShaft = x >= MAP.shaft.x1 && x <= MAP.shaft.x2 && z >= MAP.shaft.z1 && z <= MAP.shaft.z2;
  if (inMezz && !inShaft && m.y <= limit && m.y > best) best = m.y;
  if (isInsideShaftDeck(x, z) && elevatorY <= limit && elevatorY > best) best = elevatorY;
  return best;
}

/** Boden unter einem fallenden Körper (auch ohne Schritt-Toleranz). */
export function getGroundBelow(x, z, y, elevatorY = 0, layout = null) {
  if (layout) return floorCandidate(x, z, y, y + 0.05, elevatorY, layout);
  let best = 0;
  const stair = stairHeightAt(x, z);
  if (stair !== null && stair <= y + 0.05 && stair > best) best = stair;
  const m = MAP.mezzanine;
  const inMezz = x >= m.x1 && x <= m.x2 && z >= m.z1 && z <= m.z2;
  const inShaft = x >= MAP.shaft.x1 && x <= MAP.shaft.x2 && z >= MAP.shaft.z1 && z <= MAP.shaft.z2;
  if (inMezz && !inShaft && m.y <= y + 0.05 && m.y > best) best = m.y;
  if (isInsideShaftDeck(x, z) && elevatorY <= y + 0.05 && elevatorY > best) best = elevatorY;
  return best;
}

// ------------------------------------------------ Zonen-Helfer für Aufträge

export function zoneInFrontOf(zoneId, target, radius) {
  // Für Versand-/Lagerzonen: Markierung bleibt an der festen Zone.
  return { id: zoneId, x: target.x, z: target.z, r: radius ?? target.r, label: target.label, color: target.color };
}

export function allDropZones() {
  return [
    ZONES.receiving, ZONES.cleanup,
    ...Object.values(ZONES.bins),
    ...Object.values(ZONES.stations),
    ...Object.values(ZONES.storage),
  ];
}

/** Prüft, ob eine Position in einer Zone liegt (2D-Radius). */
export function isInZone(x, z, zone, extraRadius = 0) {
  const dx = x - zone.x;
  const dz = z - zone.z;
  const r = zone.r + extraRadius;
  return dx * dx + dz * dz <= r * r;
}

/** Lokale Koordinaten relativ zu einem Fahrzeug mit Gierwinkel yaw. */
export function worldToVehicleLocal(vx, vz, yaw, wx, wz) {
  const dx = wx - vx;
  const dz = wz - vz;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

export function vehicleLocalToWorld(vx, vz, yaw, lx, lz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: vx + lx * c + lz * s, z: vz - lx * s + lz * c };
}
