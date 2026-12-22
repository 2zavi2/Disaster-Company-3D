// Disaster Company 3D – V2.0 Karte „Hafen“.
// Wasser im Westen, zwei Containerschiffe, schwenkbare Hafenkräne, bewegliche Schiffsplattform,
// Transit-Lagerhallen, LKW-Terminal, Containerlager, Kontrollgebäude und Reparaturstationen.

import { buildBuilding, addFence } from './mapBuilder.js';
import { VEHICLE_DEFS } from './layout.js';
import { EVENT_TYPES } from './catalog.js';

export const HARBOR_ORDER_POOL = Object.freeze([
  'ship_unload', 'quay_transfer', 'container_loading', 'crane_lift', 'heavy_transport',
  'truck_loading', 'forklift_course', 'ev_charge', 'cleaning_shift', 'machine_repair',
  'cold_chain', 'express_courier', 'giga_chain', 'repair_vehicle',
]);

function addCol(list, x1, x2, z1, z2, y0, y1, tag, extra = {}) {
  list.push({ x1, x2, z1, z2, y0, y1, tag, ...extra });
}

const CONTAINER_COLORS = ['#dc2626', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#e2e8f0', '#be123c'];

export function createHarborLayout() {
  const colliders = [];
  const doors = [];

  // Landgrenzen
  addFence(colliders, 65.8, 66.2, -60, 60, 2.2);
  addFence(colliders, -28, 66, -60.2, -59.8, 2.2);
  addFence(colliders, -28, 66, 59.8, 60.2, 2.2);

  // Kaimauer mit Öffnungen (Schiffsplattform + Gangways)
  const wallX1 = -28.4, wallX2 = -28.0;
  const wallGaps = [[-44, -40], [6.5, 17.5], [32, 36], [48, 52]];
  let cur = -60;
  for (const [a, b] of wallGaps) {
    addCol(colliders, wallX1, wallX2, cur, a, -3, 1.0, 'quay-wall');
    cur = b;
  }
  addCol(colliders, wallX1, wallX2, cur, 60, -3, 1.0, 'quay-wall');

  const buildings = [
    { id: 'halle1', name: 'Transit-Lagerhalle 1', short: 'Lagerhalle 1', x1: -14, x2: 12, z1: -56, z2: -32, h: 7, color: '#60a5fa' },
    { id: 'halle2', name: 'Transit-Lagerhalle 2', short: 'Lagerhalle 2', x1: -14, x2: 12, z1: 16, z2: 46, h: 7, color: '#38bdf8' },
    { id: 'kontrolle', name: 'Kontrollgebäude', short: 'Kontrolle', x1: 30, x2: 50, z1: -54, z2: -36, h: 7.5, color: '#94a3b8', floors: 2 },
  ];
  buildBuilding(colliders, doors, buildings[0], [
    { id: 'door_halle1_w', side: 'w', at: -44, width: 3.6, height: 3.8, label: 'Halle-1-Tor West' },
    { id: 'door_halle1_e', side: 'e', at: -44, width: 3.6, height: 3.8, label: 'Halle-1-Tor Ost' },
    { id: 'door_halle1_n', side: 'n', at: -4, width: 3.6, height: 3.8, label: 'Halle-1-Tor Nord' },
  ]);
  buildBuilding(colliders, doors, buildings[1], [
    { id: 'door_halle2_w', side: 'w', at: 30, width: 4.2, height: 4.0, label: 'Halle-2-Tor West' },
    { id: 'door_halle2_e', side: 'e', at: 30, width: 3.6, height: 3.8, label: 'Halle-2-Tor Ost' },
    { id: 'door_halle2_s', side: 's', at: 0, width: 3.6, height: 3.8, label: 'Halle-2-Tor Süd' },
  ]);
  buildBuilding(colliders, doors, buildings[2], [
    { id: 'door_kontrolle', side: 's', at: 40, width: 2.8, height: 2.9, label: 'Kontrollgebäude Eingang' },
  ]);

  // Kontrollgebäude: Empore y=3.2 + Treppe
  const stairs = [{ id: 'stair_kontrolle', x1: 41.8, x2: 44.8, z1: -48, z2: -42, yBottom: 3.2, yTop: 0 }];
  const floorRegions = [
    // Schiffsdecks (über Gangways begehbar)
    { y: 0.2, x1: -45.8, x2: -27.8, z1: -49.8, z2: 3.8 },
    { y: 0.2, x1: -45.8, x2: -27.8, z1: 20.2, z2: 57.8 },
    // Kontroll-Empore
    { y: 3.2, x1: 30.35, x2: 49.65, z1: -53.65, z2: -36.35 },
  ];
  const floorHoles = [{ x1: 41.8, x2: 44.8, z1: -48, z2: -42, y: 3.2 }];

  // Bewegliche Schiffsplattform (Aufzug zwischen Kai 0 und Ladeebene -2.2)
  const elevatorDeck = { x1: -33.8, x2: -27.6, z1: 6.5, z2: 17.5 };
  const groundHoles = [{ x1: -34.9, x2: -27.6, z1: 5.8, z2: 18.2, floor: -4.2 }];

  // Container auf den Schiffen
  const shipContainers = [];
  let colorIdx = 0;
  const addShipStack = (ship, x1, x2, z1, z2, deckY, high = false) => {
    const baseH = Math.min(2.6, high ? 2.6 : 2.6);
    shipContainers.push({ ship, x1, x2, z1, z2, y: deckY, h: baseH, color: CONTAINER_COLORS[colorIdx++ % CONTAINER_COLORS.length] });
    addCol(colliders, x1, x2, z1, z2, deckY, deckY + baseH, 'ship-container');
    if (high) {
      shipContainers.push({ ship, x1, x2, z1, z2, y: deckY + baseH, h: baseH, color: CONTAINER_COLORS[colorIdx++ % CONTAINER_COLORS.length] });
      addCol(colliders, x1, x2, z1, z2, deckY + baseH, deckY + 2 * baseH, 'ship-container');
    }
  };
  const shipZ_A = [[-49, -43], [-42, -36], [-35, -29], [-28, -22], [-21, -15], [-14, -8], [-7, -1]];
  shipZ_A.forEach(([z1, z2], i) => {
    addShipStack('ship_a', -45.0, -42.5, z1, z2, 0.2, i % 3 === 0);
    addShipStack('ship_a', -41.2, -38.7, z1, z2, 0.2, i % 4 === 1);
  });
  const shipZ_B = [[21.5, 27.5], [28.5, 34.5], [35.5, 41.5], [42.5, 48.5], [49.5, 55.5]];
  shipZ_B.forEach(([z1, z2], i) => {
    addShipStack('ship_b', -45.0, -42.5, z1, z2, 0.2, i % 2 === 0);
    addShipStack('ship_b', -41.2, -38.7, z1, z2, 0.2, i % 3 === 1);
  });

  // Containerstapel im Land-Containerlager
  const containerStacks = [];
  colorIdx = 0;
  const addYardStack = (x1, x2, z1, z2, high = false) => {
    const c1 = CONTAINER_COLORS[colorIdx++ % CONTAINER_COLORS.length];
    containerStacks.push({ id: `ys${containerStacks.length}`, x1, x2, z1, z2, y: 0, h: 2.6, color: c1 });
    addCol(colliders, x1, x2, z1, z2, 0, 2.6, 'container-static');
    if (high) {
      const c2 = CONTAINER_COLORS[colorIdx++ % CONTAINER_COLORS.length];
      containerStacks.push({ id: `ys${containerStacks.length}`, x1, x2, z1, z2, y: 2.6, h: 2.6, color: c2 });
      addCol(colliders, x1, x2, z1, z2, 2.6, 5.2, 'container-static');
    }
  };
  addYardStack(20, 22.5, 24, 30, true);
  addYardStack(23.5, 26, 24, 30, false);
  addYardStack(44, 46.5, 24, 30, true);
  addYardStack(47.5, 50, 24, 30, false);
  addYardStack(20, 22.5, 40, 46, false);
  addYardStack(23.5, 26, 40, 46, true);
  addYardStack(46, 48.5, 40, 46, false);

  // Maschinen
  const machines = [
    { id: 'harbor-sorter-1', type: 'sorter', label: 'Sortiermaschine Halle 1', x: 2.5, z: -36.6, yaw: 0, hx: 0.95, hz: 0.7, h: 2.0 },
    { id: 'harbor-packer-1', type: 'packer', label: 'Verpackungsmaschine Halle 2', x: -8.6, z: 40.0, yaw: 0, hx: 0.85, hz: 1.05, h: 2.3 },
    { id: 'harbor-robotarm-1', type: 'robotarm', label: 'Roboterarm Halle 2', x: 5.4, z: 40.0, yaw: Math.PI, hx: 0.55, hz: 0.55, h: 1.6 },
    { id: 'harbor-lift-1', type: 'lift', label: 'Hebebühne Halle 2', x: 7.0, z: 20.5, yaw: 0, hx: 1.5, hz: 1.2, h: 0.25, noCollider: true },
    { id: 'harbor-charger-1', type: 'charger', label: 'Ladestation Hafen', x: 14.5, z: 34.0, yaw: -Math.PI / 2, hx: 0.35, hz: 0.45, h: 1.8 },
    { id: 'harbor-cold-1', type: 'coldunit', label: 'Kühlaggregat Halle 1', x: -11.5, z: -34.4, yaw: 0, hx: 0.8, hz: 0.5, h: 2.1 },
  ];
  for (const m of machines) {
    if (m.noCollider) continue;
    addCol(colliders, m.x - m.hx, m.x + m.hx, m.z - m.hz, m.z + m.hz, 0, m.h, 'machine', { machineId: m.id });
  }

  // Förderbänder
  const belts = [
    { id: 10, name: 'Hafenband 1', cx: 2.5, cz: -43, len: 10, w: 1.3, top: 0.78, dx: 0, dz: 1, speed: 1.1, building: 'halle1' },
    { id: 11, name: 'Hafenband 2', cx: -2, cz: 40, len: 10, w: 1.3, top: 0.78, dx: 1, dz: 0, speed: 1.0, building: 'halle2' },
  ];
  for (const b of belts) {
    const alongX = Math.abs(b.dx) > 0.5;
    const hx = alongX ? b.len / 2 : b.w / 2;
    const hz = alongX ? b.w / 2 : b.len / 2;
    addCol(colliders, b.cx - hx, b.cx + hx, b.cz - hz, b.cz + hz, 0, b.top, 'conveyor', { beltId: b.id });
  }

  const zones = {
    quay: { id: 'quay', label: 'Kai Nord', short: 'Kai Nord', x: -21.5, z: -40, r: 5.0, color: '#f2c230' },
    quay_south: { id: 'quay_south', label: 'Kai Süd', short: 'Kai Süd', x: -21.5, z: 30, r: 5.0, color: '#f2c230' },
    ship_a: { id: 'ship_a', label: 'Schiff MS Nordstern', short: 'Schiff Nord', x: -34, z: -24, r: 5.0, y: 0.2, color: '#ef4444' },
    ship_b: { id: 'ship_b', label: 'Schiff MS Seeadler', short: 'Schiff Süd', x: -34, z: 40, r: 5.0, y: 0.2, color: '#3b82f6' },
    hall1: { id: 'hall1', label: 'Transit-Lagerhalle 1', short: 'Halle 1', x: -1, z: -44, r: 4.8, color: '#60a5fa' },
    hall2: { id: 'hall2', label: 'Transit-Lagerhalle 2', short: 'Halle 2', x: -1, z: 30, r: 4.8, color: '#38bdf8' },
    control: { id: 'control', label: 'Kontrollgebäude', short: 'Kontrolle', x: 40, z: -45, r: 4.6, color: '#c4b5fd' },
    truck_terminal: { id: 'truck_terminal', label: 'LKW-Terminal', short: 'LKW-Terminal', x: 40, z: -15, r: 6.0, color: '#fb923c' },
    container_yard: { id: 'container_yard', label: 'Containerlager', short: 'Containerlager', x: 36, z: 36, r: 5.4, color: '#f97316' },
    platform: { id: 'platform', label: 'Schiffsplattform', short: 'Plattform', x: -31, z: 12, r: 3.4, color: '#22d3ee' },
    repair_harbor: { id: 'repair_harbor', label: 'Hafenwerkstatt', short: 'Werkstatt', x: -20.5, z: 1, r: 4.0, color: '#f97316' },
    charging: { id: 'charging', label: 'Ladestation', short: 'Laden', x: 14.5, z: 36.2, r: 2.6, color: '#22d3ee' },
    cleanup: { id: 'cleanup', label: 'Auffangzone Kai', short: 'Aufräumen', x: -18, z: -14, r: 2.8, color: '#f2c230' },
  };

  const spawnPoints = {
    quay: [[-19, -10], [-17, -18], [-16.5, -40], [-17.5, 2], [-16, 20], [-19, 26]],
    halls: [[-6, -48], [0, -48], [-8, 24], [-2, 24], [4, 24], [-6, 36], [2, 34]],
    yard: [[14, -12], [18, -18], [32, 44], [42, 20], [56, 20], [60, 30]],
    control: [[38, -34], [42, -34], [46, -34]],
    platform: [[-30.5, 12], [-31.5, 9.5], [-31.5, 14.5], [-29.5, 12]],
  };

  const vehicleSpawns = [
    { id: 'harborcrane-1', type: 'harborcrane', x: -23.8, z: -42, yaw: Math.PI / 2, craneOnly: true },
    { id: 'harborcrane-2', type: 'harborcrane', x: -23.8, z: 38.5, yaw: Math.PI / 2, craneOnly: true },
    { id: 'forklift-1', type: 'forklift', x: -8, z: -50, yaw: 0, building: 'halle1' },
    { id: 'forklift-2', type: 'forklift', x: -9, z: 21, yaw: 0, building: 'halle2' },
    { id: 'reach_stacker-1', type: 'reach_stacker', x: 36, z: 34, yaw: 0 },
    { id: 'mobile_crane-1', type: 'mobile_crane', x: 58, z: 36, yaw: Math.PI / 2 },
    { id: 'wheel_loader-1', type: 'wheel_loader', x: 58, z: 11.5, yaw: Math.PI / 2 },
    { id: 'container_truck-1', type: 'container_truck', x: 29, z: -15, yaw: Math.PI / 2 },
    { id: 'truck-1', type: 'truck', x: 41, z: -15, yaw: Math.PI / 2, coupled: 'trailer-1' },
    { id: 'trailer-1', type: 'trailer', x: 48.2, z: -15, yaw: Math.PI / 2, coupledTo: 'truck-1' },
    { id: 'trailer-2', type: 'trailer', x: 57.5, z: -19, yaw: 0 },
    { id: 'evan-1', type: 'evan', x: 14, z: 11.5, yaw: Math.PI },
    { id: 'sweeper-1', type: 'sweeper', x: 20, z: -29, yaw: Math.PI / 2 },
    { id: 'tow_truck-1', type: 'tow_truck', x: 8, z: -29, yaw: Math.PI / 2 },
    { id: 'excavator-1', type: 'excavator', x: 28, z: 44, yaw: Math.PI / 2 },
  ];

  const repairStations = [
    { id: 'repair-harbor-quay', label: 'Hafenwerkstatt Kai', x: -20.5, z: 1, yaw: 0, radius: 4.2 },
    { id: 'repair-harbor-yard', label: 'Feldwerkstatt Terminal', x: 61, z: -6, yaw: Math.PI, radius: 4.5 },
  ];

  const professionStations = [
    { id: 'hps_lager', profession: 'lagerarbeiter', x: -4, z: -48, label: 'Lagerarbeiter-Station' },
    { id: 'hps_forklift', profession: 'gabelstaplerfahrer', x: -10.5, z: -35, label: 'Staplerfahrer-Station' },
    { id: 'hps_truck', profession: 'lkw_fahrer', x: 17, z: -15, label: 'LKW-Fahrer-Station' },
    { id: 'hps_crane', profession: 'kranfuehrer', x: -19, z: -20, label: 'Kranführer-Station' },
    { id: 'hps_mech', profession: 'mechaniker', x: -19.5, z: 3.5, label: 'Mechaniker-Station' },
    { id: 'hps_elec', profession: 'elektriker', x: 42, z: -50.5, label: 'Elektriker-Station' },
    { id: 'hps_clean', profession: 'reinigungskraft', x: 15.5, z: 13.5, label: 'Reinigungskraft-Station' },
    { id: 'hps_manager', profession: 'logistikmanager', x: 34, z: -50, label: 'Logistikmanager-Station' },
  ];

  const roads = [
    { x1: -28, x2: -16, z1: -59.8, z2: 59.8, axis: 'z', quayRoad: true },
    { x1: -16, x2: 66, z1: -32, z2: -26, axis: 'x' },
    { x1: -16, x2: 66, z1: 8, z2: 16, axis: 'x' },
    { x1: 60, x2: 66, z1: -59.8, z2: 59.8, axis: 'z' },
    { x1: 16, x2: 66, z1: -24, z2: -4, axis: 'x', plaza: 'truck' },
    { x1: 16, x2: 58, z1: 22, z2: 50, axis: 'x', plaza: 'container' },
  ];

  const groundSlabs = [
    { x1: -28, x2: 66, z1: -60, z2: 5.8 },
    { x1: -28, x2: 66, z1: 18.2, z2: 60 },
    { x1: -27.6, x2: 66, z1: 5.8, z2: 18.2 },
  ];

  return {
    id: 'harbor',
    name: 'Hafen',
    description: 'Hafenanlage mit zwei Containerschiffen, steuerbaren Kränen, beweglicher Schiffsplattform, Lagerhallen und LKW-Terminal.',
    size: { x1: -60, x2: 66, z1: -60, z2: 60 },
    bounds: { x1: -28.2, x2: 66, z1: -59.8, z2: 59.8 },
    map: null,
    interact: { interactionRange: 2.9, vehicleEnterRange: 3.6, elevatorCallRange: 3.0, shoveRange: 2.35 },
    colliders,
    zones,
    spawnPoints,
    spawn: { x: -18, y: 0, z: -10, yaw: Math.PI },
    belts,
    vehicleSpawns,
    vehicleDefs: VEHICLE_DEFS,
    doors,
    buildings,
    roads,
    signs: [
      { x: -21, z: -34, text: 'Kai Nord / Halle 1' }, { x: -21, z: 30, text: 'Kai Süd / Halle 2' },
      { x: 16, z: -29, text: 'LKW-Terminal' }, { x: 36, z: 21, text: 'Containerlager' },
    ],
    stairs,
    floorRegions,
    floorHoles,
    groundHoles,
    holeFallback: -4.2,
    groundSlabs,
    elevatorDeck,
    elevator: { bottomY: -2.2, topY: 0, speed: 0.9, deck: elevatorDeck, platform: true, shaft: elevatorDeck },
    elevatorDoors: [],
    machines,
    repairStations,
    professionStations,
    containerStacks,
    shipContainers,
    ships: [
      { id: 'ship_a', name: 'MS Nordstern', x1: -46, x2: -29.2, z1: -50, z2: 4, deckY: 0.2, color: '#b91c1c' },
      { id: 'ship_b', name: 'MS Seeadler', x1: -46, x2: -29.2, z1: 20, z2: 58, deckY: 0.2, color: '#1d4ed8' },
    ],
    water: { x1: -72, x2: -28.2, z1: -60, z2: 60, y: -1.25 },
    platform: { x1: -33.8, x2: -27.6, z1: 6.5, z2: 17.5, topY: 0, bottomY: -2.2 },
    orderPool: HARBOR_ORDER_POOL.slice(),
    eventPool: EVENT_TYPES.slice(),
  };
}
