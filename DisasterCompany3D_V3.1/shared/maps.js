// Kartenregistry V2.0: „Logistikzentrum“ (erweitert), „Hafen“ und das reine V1-Layout (Kompatibilität/Tests).

import * as legacy from './layout.js';
import { createLogisticsLayout } from './campus.js';
import { createHarborLayout } from './harbor.js';
import { ORDER_TYPES } from './catalog.js';

export function createLegacyLayout() {
  const m = legacy.MAP;
  return {
    id: 'legacy',
    name: 'Logistikzentrum V1',
    description: 'Ursprüngliche V1-Logistikhalle (für Kompatibilität und Tests).',
    size: { x1: -46, x2: 46, z1: -36, z2: 50 },
    bounds: { x1: -35.4, x2: 35.4, z1: -23.4, z2: 48.2 },
    map: m,
    interact: legacy.INTERACT_RULES,
    colliders: legacy.STATIC_COLLIDERS,
    zones: legacy.ZONES,
    spawnPoints: legacy.SPAWN_POINTS,
    spawn: m.spawn,
    belts: legacy.BELTS,
    vehicleSpawns: legacy.VEHICLE_SPAWNS,
    vehicleDefs: legacy.VEHICLE_DEFS,
    doors: [],
    automaticDoors: [],
    buildings: [],
    roads: [],
    signs: [],
    stairs: [m.stairs],
    floorRegions: [{ ...m.mezzanine, shaft: m.shaft }],
    floorHoles: [],
    groundHoles: [],
    groundSlabs: [{ x1: -46, x2: 46, z1: -36, z2: 50 }],
    elevatorDeck: m.elevatorDeck,
    elevator: { ...m.elevator, deck: m.elevatorDeck, shaft: m.shaft },
    elevatorDoors: [
      { x1: -1.36, x2: -0.98, z1: m.elevator.doorZ1, z2: m.elevator.doorZ2, y0: 0, y1: 2.6, floorY: 0 },
      { x1: -1.36, x2: -0.98, z1: m.elevator.doorZ1, z2: m.elevator.doorZ2, y0: 2.6, y1: 7.6, floorY: 4 },
    ],
    machines: [],
    repairStations: [],
    professionStations: [],
    containerStacks: [],
    orderPool: ORDER_TYPES.slice(),
    eventPool: [],
  };
}

const legacyLayout = createLegacyLayout();
const logisticsLayout = createLogisticsLayout();
const harborLayout = createHarborLayout();

export const MAP_LAYOUTS = Object.freeze({
  logistics: logisticsLayout,
  harbor: harborLayout,
  legacy: legacyLayout,
});

export const MAP_IDS = Object.freeze(['logistics', 'harbor']);

export function isValidMapId(id) {
  return MAP_IDS.includes(id);
}

export function getLayout(id) {
  return MAP_LAYOUTS[id] || logisticsLayout;
}

export function listMaps() {
  return MAP_IDS.map((id) => {
    const l = MAP_LAYOUTS[id];
    return {
      id, name: l.name, description: l.description, size: l.size,
      // V3.1: Auftragstypen der Karte für den Auftrags-Editor in der Lobby.
      orderTypes: (Array.isArray(l.orderPool) && l.orderPool.length ? l.orderPool : ORDER_TYPES).slice(),
    };
  });
}

/** Flacht verschachtelte Zonen (bins/stations/storage) zu einer Liste mit Pfadschlüssel ab. */
export function flattenZones(layout) {
  const out = [];
  const walk = (obj, prefix) => {
    if (!obj || typeof obj !== 'object') return;
    if (typeof obj.x === 'number' && typeof obj.z === 'number') {
      out.push({ ...obj, key: prefix });
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object') walk(v, prefix ? `${prefix}.${k}` : k);
    }
  };
  walk(layout?.zones || {}, '');
  return out;
}

export function findZone(layout, ref) {
  if (!layout || !ref) return null;
  const flat = flattenZones(layout);
  return flat.find((z) => z.key === ref) || flat.find((z) => z.id === ref) || null;
}

export function zoneByKey(layout, key) {
  const parts = String(key).split('.');
  let cur = layout?.zones;
  for (const p of parts) {
    if (!cur) return null;
    cur = cur[p];
  }
  return cur && typeof cur.x === 'number' ? cur : null;
}

export function layoutVehicleDef(layout, type) {
  return (layout?.vehicleDefs || legacy.VEHICLE_DEFS)[type] || legacy.VEHICLE_DEFS[type] || null;
}

export function getSpawnPool(layout, name = 'scattered') {
  return layout?.spawnPoints?.[name] || layout?.spawnPoints?.scattered || [[0, 0]];
}
