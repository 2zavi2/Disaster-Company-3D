// Disaster Company 3D – V2.0 Kartenlayout „Logistikzentrum“ (V1-Halle + Süd-Campus).
// Alle Bereiche sind begehbar: Garage/Werkstatt, Verwaltung (3 Etagen), Produktion,
// Kühlwarenlager, Recycling, Kantine, ASRS, LKW-Verladung, Containerterminal, Untergeschoss.

import * as legacy from './layout.js';
import { buildBuilding, addFence } from './mapBuilder.js';
import { ORDER_TYPES, EVENT_TYPES } from './catalog.js';

function addCollider(list, x1, x2, z1, z2, y0, y1, tag, extra = {}) {
  list.push({ x1, x2, z1, z2, y0, y1, tag, ...extra });
}

function buildCampusColliders() {
  const cols = legacy.STATIC_COLLIDERS.filter((c) => !(c.tag === 'fence' && c.z1 >= 47.8 && c.z2 <= 48.3 && c.x1 <= -32 && c.x2 >= 32));
  // Parkplatz-Südfried mit Toröffnungen zur Hauptstraße
  addCollider(cols, -32.5, -8.4, 47.9, 48.2, 0, 2.2, 'fence');
  addCollider(cols, 4.4, 32.5, 47.9, 48.2, 0, 2.2, 'fence');
  // Campusgrenzen
  addFence(cols, -72, -8.4, 49.8, 50.2, 2.2);
  addFence(cols, 4.4, 72, 49.8, 50.2, 2.2);
  addFence(cols, -72.2, -71.8, 50, 148, 2.2);
  addFence(cols, 71.8, 72.2, 50, 148, 2.2);
  addFence(cols, -72, 72, 147.8, 148.2, 2.2);
  return cols;
}

export function createLogisticsLayout() {
  const colliders = buildCampusColliders();
  const doors = [];
  const buildings = [
    { id: 'garage', name: 'Werkstatt & Garage', short: 'Werkstatt', x1: -68, x2: -40, z1: 52, z2: 72, h: 6.5, color: '#64748b' },
    { id: 'verwaltung', name: 'Verwaltungsgebäude', short: 'Verwaltung', x1: -68, x2: -42, z1: 84, z2: 116, h: 12, color: '#94a3b8', floors: 3 },
    { id: 'produktion', name: 'Produktionshalle', short: 'Produktion', x1: -30, x2: -10, z1: 52, z2: 72, h: 6.5, color: '#60a5fa' },
    { id: 'kuehlhaus', name: 'Kühlwarenlager', short: 'Kühlhaus', x1: -30, x2: -10, z1: 84, z2: 102, h: 5.5, color: '#38bdf8' },
    { id: 'recycling', name: 'Recyclinganlage', short: 'Recycling', x1: -30, x2: -10, z1: 114, z2: 142, h: 6.5, color: '#4ade80' },
    { id: 'kantine', name: 'Mitarbeiterkantine', short: 'Kantine', x1: 10, x2: 28, z1: 52, z2: 72, h: 4.5, color: '#fbbf24' },
    { id: 'asrs', name: 'Automatisiertes Hochregallager', short: 'Hochregal', x1: 10, x2: 34, z1: 84, z2: 102, h: 10, color: '#a78bfa' },
    { id: 'lkw', name: 'LKW-Verladestation', short: 'LKW-Verladung', x1: 10, x2: 36, z1: 114, z2: 142, h: 8, color: '#fb923c' },
    { id: 'terminal', name: 'Containerterminal', short: 'Terminal', x1: 42, x2: 70, z1: 52, z2: 72, h: 8.5, color: '#f97316' },
  ];

  buildBuilding(colliders, doors, buildings[0], [
    { id: 'door_garage', side: 'e', at: 62, width: 5.0, height: 4.4, label: 'Garagentor' },
    { id: 'door_werkstatt', side: 'e', at: 55.5, width: 2.2, height: 2.5, label: 'Werkstatttür' },
  ]);
  buildBuilding(colliders, doors, buildings[1], [
    { id: 'door_verwaltung', side: 'e', at: 109, width: 2.6, height: 2.8, label: 'Haupteingang Verwaltung' },
  ]);
  buildBuilding(colliders, doors, buildings[2], [
    { id: 'door_produktion', side: 'e', at: 62, width: 3.2, height: 3.6, label: 'Tor Produktion' },
    { id: 'door_produktion_w', side: 'w', at: 67, width: 3.0, height: 3.2, label: 'Warendurchlauf' },
  ]);
  buildBuilding(colliders, doors, buildings[3], [
    { id: 'door_kuehlhaus', side: 'e', at: 93, width: 3.0, height: 3.4, label: 'Kühlhaustor' },
  ]);
  buildBuilding(colliders, doors, buildings[4], [
    { id: 'door_recycling', side: 'e', at: 128, width: 3.4, height: 3.8, label: 'Recyclingtor' },
  ]);
  buildBuilding(colliders, doors, buildings[5], [
    { id: 'door_kantine', side: 'w', at: 62, width: 2.6, height: 2.8, label: 'Kantineneingang' },
  ]);
  buildBuilding(colliders, doors, buildings[6], [
    { id: 'door_asrs', side: 'w', at: 93, width: 3.2, height: 4.2, label: 'Hochregaltor' },
  ]);
  buildBuilding(colliders, doors, buildings[7], [
    { id: 'door_lkw', side: 'w', at: 128, width: 6.0, height: 4.8, label: 'LKW-Halle Tor' },
  ]);
  buildBuilding(colliders, doors, buildings[8], [
    { id: 'door_terminal', side: 'w', at: 62, width: 5.6, height: 4.8, label: 'Terminaltor' },
  ]);

  // Stockwerke der Verwaltung (y=4 und y=8) + Treppen
  const stairs = [
    { id: 'stair_a', x1: -50.2, x2: -46.8, z1: 104, z2: 112, yBottom: 4, yTop: 0, from: 0, to: 4 },
    { id: 'stair_b', x1: -50.2, x2: -46.8, z1: 92, z2: 100, yBottom: 8, yTop: 4, from: 4, to: 8 },
  ];
  const floorRegions = [
    { y: 4, x1: -34, x2: 4.2, z1: 5, z2: 21, shaft: legacy.MAP.shaft },
    { y: 4, x1: -67.65, x2: -42.35, z1: 84.35, z2: 115.65 },
    { y: 8, x1: -67.65, x2: -42.35, z1: 84.35, z2: 115.65 },
    { y: -4, x1: 44.3, x2: 69.7, z1: 126.3, z2: 141.7 },
  ];
  const floorHoles = [
    { x1: -50.2, x2: -46.8, z1: 92, z2: 100, y: 8 },
    { x1: -50.2, x2: -46.8, z1: 92, z2: 100, y: 4 },
    { x1: -50.2, x2: -46.8, z1: 104, z2: 112, y: 4 },
  ];

  // Untergeschoss: Rampe (z 110→126) + Lagerraum y=-4
  const ramp = { id: 'ramp_underground', x1: 47.8, x2: 52.2, z1: 110, z2: 126, yBottom: 0, yTop: -4 };
  stairs.push(ramp);
  const groundHoles = [
    { x1: 47.8, x2: 52.2, z1: 110, z2: 126 },
    { x1: 44, x2: 70, z1: 126, z2: 142 },
  ];
  // Rampenwände + Grubenwände
  addCollider(colliders, 47.35, 47.8, 110, 126, -4, 0.8, 'ramp-wall');
  addCollider(colliders, 52.2, 52.65, 110, 126, -4, 0.8, 'ramp-wall');
  addCollider(colliders, 43.6, 44, 126, 142.4, -4, 0.05, 'pit-wall');
  addCollider(colliders, 70, 70.4, 126, 142.4, -4, 0.05, 'pit-wall');
  addCollider(colliders, 43.6, 70.4, 142, 142.4, -4, 0.05, 'pit-wall');
  addCollider(colliders, 43.6, 47.8, 125.6, 126, -4, 0.05, 'pit-wall');
  addCollider(colliders, 52.2, 70.4, 125.6, 126, -4, 0.05, 'pit-wall');
  // Umrandung der Grube auf Bodenhöhe (Sichtschutz + Absturzsicherung außer Rampe)
  addCollider(colliders, 43.6, 44, 126, 142.4, 0, 0.9, 'pit-rail');
  addCollider(colliders, 70, 70.4, 126, 142.4, 0, 0.9, 'pit-rail');
  addCollider(colliders, 43.6, 70.4, 142, 142.4, 0, 0.9, 'pit-rail');
  addCollider(colliders, 52.2, 70.4, 125.6, 126, 0, 0.9, 'pit-rail');

  // Hochregale im ASRS
  const highRacks = [
    { id: 'h1', x1: 11.2, x2: 32.8, z1: 85.1, z2: 86.3, h: 8.6 },
    { id: 'h2', x1: 11.2, x2: 32.8, z1: 99.7, z2: 100.9, h: 8.6 },
  ];
  for (const r of highRacks) addCollider(colliders, r.x1, r.x2, r.z1, r.z2, 0, r.h, 'rack');

  // Kühlhaus-Regale
  const coldRacks = [
    { x1: -28.8, x2: -11.2, z1: 85.0, z2: 86.1, h: 3.2 },
    { x1: -28.8, x2: -11.2, z1: 99.9, z2: 101.0, h: 3.2 },
  ];
  for (const r of coldRacks) addCollider(colliders, r.x1, r.x2, r.z1, r.z2, 0, r.h, 'cold-rack');

  // Containerstapel im Terminal
  const containerStacks = [
    { id: 'cs1', x1: 44.8, x2: 50.8, z1: 66.2, z2: 68.8, y: 0, h: 5.2, color: '#dc2626' },
    { id: 'cs2', x1: 62.0, x2: 68.0, z1: 53.2, z2: 55.8, y: 0, h: 2.6, color: '#2563eb' },
    { id: 'cs3', x1: 63.0, x2: 66.6, z1: 67.0, z2: 69.4, y: 0, h: 2.6, color: '#16a34a' },
  ];
  for (const s of containerStacks) addCollider(colliders, s.x1, s.x2, s.z1, s.z2, s.y, s.y + s.h, 'container-static');

  // Maschinen (alle mit Serverzustand + beweglichen Teilen)
  const machines = [
    { id: 'packer-1', type: 'packer', label: 'Verpackungsmaschine 1', x: -27.4, z: 66.0, yaw: 0, hx: 0.85, hz: 1.05, h: 2.3 },
    { id: 'robotarm-1', type: 'robotarm', label: 'Roboterarm Produktion', x: -15.4, z: 66.0, yaw: 0, hx: 0.55, hz: 0.55, h: 1.6 },
    { id: 'lift-1', type: 'lift', label: 'Hebebühne', x: -17.0, z: 57.0, yaw: 0, hx: 1.5, hz: 1.2, h: 0.25, noCollider: true },
    { id: 'charger-1', type: 'charger', label: 'Ladestation', x: -44.0, z: 56.0, yaw: 0, hx: 0.45, hz: 0.35, h: 1.8 },
    { id: 'coldunit-1', type: 'coldunit', label: 'Kühlaggregat', x: -28.6, z: 88.0, yaw: 0, hx: 0.55, hz: 0.85, h: 2.2 },
    { id: 'shredder-1', type: 'shredder', label: 'Recyclingpresse', x: -28.2, z: 118.0, yaw: 0.3, hx: 1.0, hz: 1.1, h: 2.8 },
    { id: 'sorter-1', type: 'sorter', label: 'Sortiermaschine', x: 13.2, z: 89.0, yaw: 0, hx: 0.95, hz: 0.7, h: 2.0 },
    { id: 'robotarm-2', type: 'robotarm', label: 'Roboterarm Hochregal', x: 28.6, z: 88.4, yaw: Math.PI / 2, hx: 0.55, hz: 0.55, h: 1.6 },
  ];
  for (const m of machines) {
    if (m.noCollider) continue;
    addCollider(colliders, m.x - m.hx, m.x + m.hx, m.z - m.hz, m.z + m.hz, 0, m.h, 'machine', { machineId: m.id });
  }

  // Förderbänder (V1 + neue)
  const belts = [
    ...legacy.BELTS.map((b) => ({ ...b })),
    { id: 3, name: 'Band D', cx: -21, cz: 66, len: 10, w: 1.3, top: 0.78, dx: 1, dz: 0, speed: 1.1, building: 'produktion' },
    { id: 4, name: 'Band E', cx: 13.2, cz: 93, len: 7, w: 1.3, top: 0.78, dx: 0, dz: -1, speed: 1.0, building: 'asrs' },
  ];
  for (const b of belts.slice(legacy.BELTS.length)) {
    const alongX = Math.abs(b.dx) > 0.5;
    const hx = alongX ? b.len / 2 : b.w / 2;
    const hz = alongX ? b.w / 2 : b.len / 2;
    addCollider(colliders, b.cx - hx, b.cx + hx, b.cz - hz, b.cz + hz, 0, b.top, 'conveyor', { beltId: b.id });
  }

  const zones = {
    ...legacy.ZONES,
    cold: { id: 'cold', label: 'Kühlwarenlager', short: 'Kühlware', x: -20, z: 93, r: 4.2, color: '#38bdf8' },
    asrs: { id: 'asrs', label: 'Hochregallager', short: 'Hochregal', x: 22, z: 93, r: 4.6, color: '#a78bfa' },
    garage: { id: 'garage', label: 'Fahrzeuggarage', short: 'Garage', x: -52, z: 64, r: 4.0, color: '#94a3b8' },
    repair: { id: 'repair', label: 'Reparaturwerkstatt', short: 'Werkstatt', x: -56, z: 64, r: 4.0, cover: 5.5, color: '#f97316' },
    production: { id: 'production', label: 'Produktionshalle', short: 'Produktion', x: -18, z: 62, r: 4.5, color: '#60a5fa' },
    recycling: { id: 'recycling', label: 'Recyclinganlage', short: 'Recycling', x: -20, z: 128, r: 4.6, color: '#4ade80' },
    admin: { id: 'admin', label: 'Verwaltung', short: 'Verwaltung', x: -58, z: 98, r: 4.5, color: '#c4b5fd' },
    canteen: { id: 'canteen', label: 'Kantine', short: 'Kantine', x: 19, z: 62, r: 4.2, color: '#fbbf24' },
    underground: { id: 'underground', label: 'Unterirdisches Lager', short: 'Untergeschoss', x: 57, z: 134, r: 5.0, y: -4, color: '#64748b' },
    truck_dock: { id: 'truck_dock', label: 'LKW-Verladestation', short: 'LKW-Dock', x: 23, z: 129, r: 5.2, color: '#fb923c' },
    container_yard: { id: 'container_yard', label: 'Containerterminal', short: 'Terminal', x: 56, z: 63, r: 5.2, color: '#f97316' },
    sorting: { id: 'sorting', label: 'Sortieranlage', short: 'Sortierung', x: -19, z: 69.2, r: 3.0, color: '#38bdf8' },
    charging: { id: 'charging', label: 'Ladestation', short: 'Laden', x: -44, z: 58.2, r: 2.6, color: '#22d3ee' },
    yard: { id: 'yard', label: 'Containerhof', short: 'Containerhof', x: 52, z: 93, r: 4.2, color: '#f97316' },
  };

  const spawnPoints = {
    receiving: legacy.SPAWN_POINTS.receiving.map((p) => [...p]),
    packing: legacy.SPAWN_POINTS.packing.map((p) => [...p]),
    scattered: [
      ...legacy.SPAWN_POINTS.scattered.map((p) => [...p]),
      [-2, 70], [6, 90], [20, 112], [-2, 114], [40, 94], [-35, 62], [-36, 108], [8, 104],
    ],
  };

  const vehicleSpawns = [
    ...legacy.VEHICLE_SPAWNS.map((v) => ({ ...v })),
    { id: 'forklift-2', type: 'forklift', x: 18, z: 93, yaw: Math.PI / 2, building: 'asrs' },
    { id: 'forklift-3', type: 'forklift', x: -15, z: 69, yaw: 0, building: 'produktion' },
    { id: 'wheel_loader-1', type: 'wheel_loader', x: 47, z: 93, yaw: Math.PI / 2 },
    { id: 'excavator-1', type: 'excavator', x: -35, z: 133, yaw: Math.PI / 2 },
    { id: 'mobile_crane-1', type: 'mobile_crane', x: 63, z: 88, yaw: Math.PI / 2 },
    { id: 'container_truck-1', type: 'container_truck', x: 39, z: 60, yaw: 0 },
    { id: 'evan-1', type: 'evan', x: -34, z: 57, yaw: 0 },
    { id: 'sweeper-1', type: 'sweeper', x: -2, z: 77, yaw: Math.PI / 2 },
    { id: 'tow_truck-1', type: 'tow_truck', x: -34, z: 70, yaw: 0 },
    { id: 'reach_stacker-1', type: 'reach_stacker', x: 28, z: 93, yaw: Math.PI / 2, building: 'asrs' },
    { id: 'truck-1', type: 'truck', x: 20, z: 134, yaw: Math.PI / 2, building: 'lkw', coupled: 'trailer-1' },
    { id: 'trailer-1', type: 'trailer', x: 27.2, z: 134, yaw: Math.PI / 2, building: 'lkw', coupledTo: 'truck-1' },
    { id: 'trailer-2', type: 'trailer', x: 30, z: 120, yaw: Math.PI / 2, building: 'lkw' },
  ];

  const repairStations = [
    { id: 'repair-campus', label: 'Reparaturwerkstatt', x: -56, z: 64, yaw: Math.PI, radius: 5.5 },
    { id: 'repair-yard', label: 'Feldwerkstatt', x: 34, z: 108, yaw: 0, radius: 4.5 },
  ];

  const professionStations = [
    { id: 'ps_lager', profession: 'lagerarbeiter', x: -23, z: -9.5, label: 'Lagerarbeiter-Station' },
    { id: 'ps_forklift', profession: 'gabelstaplerfahrer', x: -45, z: 58, label: 'Staplerfahrer-Station' },
    { id: 'ps_truck', profession: 'lkw_fahrer', x: 34, z: 132, label: 'LKW-Fahrer-Station' },
    { id: 'ps_crane', profession: 'kranfuehrer', x: 44.5, z: 96, label: 'Kranführer-Station' },
    { id: 'ps_mech', profession: 'mechaniker', x: -58, z: 68, label: 'Mechaniker-Station' },
    { id: 'ps_elec', profession: 'elektriker', x: -11.5, z: 56, label: 'Elektriker-Station' },
    { id: 'ps_clean', profession: 'reinigungskraft', x: 25, z: 66, label: 'Reinigungskraft-Station' },
    { id: 'ps_manager', profession: 'logistikmanager', x: -45, z: 112, label: 'Logistikmanager-Station' },
  ];

  const groundSlabs = [
    { x1: -46, x2: 46, z1: -36, z2: 50 },
    { x1: -72, x2: 72, z1: 49.5, z2: 110 },
    { x1: -72, x2: 47.3, z1: 110, z2: 125.6 },
    { x1: 52.7, x2: 72, z1: 110, z2: 125.6 },
    { x1: -72, x2: 43.6, z1: 125.6, z2: 148 },
    { x1: 70.4, x2: 72, z1: 125.6, z2: 148 },
    { x1: 43.6, x2: 70.4, z1: 125.6, z2: 142.4, top: -4 },
  ];

  const roads = [
    { x1: -8, x2: 4, z1: 48.2, z2: 147.8, axis: 'z' },
    { x1: -36, x2: 72, z1: 74, z2: 80, axis: 'x' },
    { x1: -36, x2: 72, z1: 104, z2: 110, axis: 'x' },
    { x1: -40, x2: -30, z1: 50, z2: 74, axis: 'z' },
    { x1: 36, x2: 42, z1: 50, z2: 104, axis: 'z' },
    { x1: 42, x2: 72, z1: 80, z2: 104, axis: 'x', plaza: 'container' },
  ];

  const signs = [
    { x: 16, z: 111, text: 'LKW-Verladung' }, { x: -20, z: 109, text: 'Produktion / Kühlhaus' },
    { x: 52, z: 76, text: 'Containerterminal' }, { x: -54, z: 81, text: 'Verwaltung / Werkstatt' },
  ];

  return {
    id: 'logistics',
    name: 'Logistikzentrum',
    description: 'Großes Logistikzentrum mit 11 Fachbereichen, drei Etagen Verwaltung, Untergeschoss und Containerterminal.',
    size: { x1: -74, x2: 74, z1: -36, z2: 149 },
    bounds: { x1: -72.2, x2: 72.2, z1: -35.4, z2: 148.2 },
    map: legacy.MAP,
    interact: legacy.INTERACT_RULES,
    colliders,
    zones,
    spawnPoints,
    spawn: legacy.MAP.spawn,
    belts,
    vehicleSpawns,
    vehicleDefs: legacy.VEHICLE_DEFS,
    doors,
    buildings,
    roads,
    signs,
    stairs,
    floorRegions,
    floorHoles,
    groundHoles,
    groundSlabs,
    elevatorDeck: legacy.MAP.elevatorDeck,
    elevator: { ...legacy.MAP.elevator, deck: legacy.MAP.elevatorDeck, shaft: legacy.MAP.shaft },
    elevatorDoors: [
      { x1: -1.36, x2: -0.98, z1: 6.5, z2: 8.5, y0: 0, y1: 2.6, floorY: 0 },
      { x1: -1.36, x2: -0.98, z1: 6.5, z2: 8.5, y0: 2.6, y1: 7.6, floorY: 4 },
    ],
    machines,
    repairStations,
    professionStations,
    containerStacks,
    highRacks,
    coldRacks,
    canteenTables: [{ x: 14, z: 56 }, { x: 18, z: 56 }, { x: 22, z: 56 }, { x: 16, z: 68 }, { x: 21, z: 68 }],
    orderPool: ORDER_TYPES.filter((t) => !['ship_unload', 'quay_transfer', 'underground_retrieval'].includes(t)),
    eventPool: EVENT_TYPES.slice(),
    legacy: true,
  };
}
