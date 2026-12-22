// Disaster Company 3D – Auftragssystem.
// Erzeugt zufällige Aufträge (10 Typen), verfolgt Fortschritt und schließt sie ab.

import { randomUUID } from 'node:crypto';
import {
  COLORS, COLOR_IDS, ORDER_COOLDOWN_SECONDS, ORDER_TYPES, ORDER_TYPE_INFO, PROP_DEFS, propHalfExtents,
  V1_ORDER_TYPES,
} from '../../shared/catalog.js';
import { SPAWN_POINTS, ZONES, VEHICLE_SPAWNS, vehicleLocalToWorld, isInZone } from '../../shared/layout.js';
import { findZone, zoneByKey } from '../../shared/maps.js';
import { generateV2Order } from './ordersV2.js';
import { chainForPool } from '../../shared/orderChain.js';

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function sample(arr, n) { return shuffle(arr).slice(0, Math.min(n, arr.length)); }

const STATION_COLORS = {
  s1: { hex: '#38bdf8', name: 'Blau' },
  s2: { hex: '#fb923c', name: 'Orange' },
  s3: { hex: '#a78bfa', name: 'Lila' },
};

function difficultyFor(round) {
  if (round <= 1) return 1;
  const r = Math.random();
  if (round < 4) return r < 0.65 ? 1 : 2;
  if (round < 8) return r < 0.25 ? 1 : r < 0.75 ? 2 : 3;
  return r < 0.15 ? 1 : r < 0.55 ? 2 : 3;
}

function markersForZones(zones, kind) {
  const seen = new Set();
  const out = [];
  for (const z of zones) {
    if (!z || seen.has(z.id)) continue;
    seen.add(z.id);
    out.push({ id: z.id, x: z.x, z: z.z, r: z.r, label: z.label, color: z.color, kind });
  }
  return out;
}

function addVehicleMarker(markers, vehicleSpawns = VEHICLE_SPAWNS, kind = 'van') {
  const spawn = (vehicleSpawns || VEHICLE_SPAWNS).find((v) => v.type === 'van') || VEHICLE_SPAWNS.find((v) => v.type === 'van');
  markers.push({ id: 'van', x: spawn.x, z: spawn.z, r: 2.9, label: 'Lieferwagen', color: '#f97316', kind: 'van' });
}

function addZoneMarker(markers, zone) {
  markers.push({ id: zone.id, x: zone.x, z: zone.z, r: zone.r, label: zone.label, color: zone.color, kind: 'zone' });
}

function uniqueSpawns(points, count) {
  const shuffled = shuffle(points);
  const out = [];
  for (let i = 0; i < count; i++) {
    const base = shuffled[i % shuffled.length];
    const ring = Math.floor(i / shuffled.length);
    out.push([base[0] + (ring ? (ring % 2 ? 1.3 : -1.3) : 0), base[1] + (ring ? 1.0 : 0)]);
  }
  return out;
}

function buildCommon(order, { diff, qty, mult = 1, timeLimit, round, type, titleSuffix = '' }) {
  const info = ORDER_TYPE_INFO[order.type];
  const money = Math.round((65 + diff * 45 + qty * 10 + Math.min(round, 12) * 5) * mult);
  const xp = Math.round((35 + diff * 30 + qty * 7 + Math.min(round, 12) * 3) * mult);
  order.title = `${info.title}${titleSuffix}`;
  order.icon = info.icon;
  order.difficulty = diff;
  order.goal = qty;
  order.timeLimit = Math.round(timeLimit);
  order.reward = { money, xp };
  order.baseDesc = info.desc;
  order.progress = 0;
  order.progressText = `0 / ${qty}`;
}

/** Erzeugt einen neuen Auftrag inklusive aller benötigten Gegenstände in der Welt. */
export function generateOrder(room, roundNumber) {
  const world = room.world;
  const layout = world.layout;
  // Kartenabhängige Zonen-/Spawn-Tabellen (V1-Aufträge laufen auf dem erweiterten Logistikzentrum unverändert weiter)
  const ZONES = layout.zones;
  const SPAWN_POINTS = layout.spawnPoints;
  const VEHICLE_SPAWNS = layout.vehicleSpawns;
  const now = Date.now();
  const round = Math.max(1, roundNumber);

  // Auftragstypen der Karte der Reihe nach in zufälliger Reihenfolge (V1 + V2, Hafen mit eigenem Pool).
  const pool = Array.isArray(layout.orderPool) && layout.orderPool.length ? layout.orderPool : ORDER_TYPES;
  // V3.1: Eigener Auftragsplan (Auftrags-Editor) hat Vorrang vor der Zufallsreihenfolge.
  const chain = chainForPool(room.settings?.orderChain, pool);
  let type;
  if (chain.length > 0) {
    type = chain[(round - 1) % chain.length];
  } else {
    if (!room.orderTypeCycle || room.orderTypeCycle.length === 0) {
      let next = shuffle(pool);
      if (room.lastOrderType && next[0] === room.lastOrderType) next.push(next.shift());
      room.orderTypeCycle = next;
    }
    type = room.orderTypeCycle.shift();
  }
  room.lastOrderType = type;

  const diff = difficultyFor(round);
  const order = {
    id: randomUUID(),
    type,
    round,
    status: 'active',
    createdAt: now,
    expiresAt: now + 60_000,
    items: [],
    markers: [],
    contributors: new Map(), // playerId -> username
    meta: {},
  };
  const primitive = V1_ORDER_TYPES.includes(type) || type === 'timed_rush';

  const spawnItem = (kind, x, z, opts = {}) => {
    const prop = world.spawnProp(kind, x, z, { ...opts, orderId: order.id });
    return prop;
  };
  const addItem = (prop, target, extra = {}) => {
    const item = {
      id: randomUUID(), propId: prop.id, done: false,
      targetKind: target.kind || 'zone', targetZoneId: target.id || null,
      target: { x: target.x, z: target.z, r: target.r, label: target.label, color: target.color },
      ...extra,
    };
    prop.orderItemId = item.id;
    order.items.push(item);
    return item;
  };

  // ---------------------------------------------------------------- V2-Aufträge (kartenunabhängig)
  if (!primitive) {
    const sp = layout.spawnPoints || {};
    const pools = layout.id === 'harbor'
      ? [...(sp.halls || []), ...(sp.yard || []), ...(sp.quay || [])]
      : [...(sp.scattered || []), ...(sp.receiving || []), ...(sp.packing || [])];
    const spotsAvoiding = (target, n) => {
      const filtered = pools.filter(([x, z]) => !target || Math.hypot(x - target.x, z - target.z) > (target.r || 0) + 2.0);
      const src = filtered.length >= n ? shuffle(filtered) : shuffle(pools);
      const out = [];
      for (let i = 0; i < n; i++) {
        const b = src[i % src.length] || [0, 0];
        const ring = Math.floor(i / src.length);
        const x = b[0] + (ring ? (ring % 2 ? 1.1 : -1.1) : 0);
        const z = b[1] + (ring ? 0.9 : 0);
        const safe = world.findSafeSpot(x, z, 0.5, 0.2, 1.15);
        out.push([safe.x, safe.z]);
      }
      return out;
    };
    const ctx = {
      world, layout, diff, round,
      spawnItem,
      helpers: {
        buildCommon: (a, b) => buildCommon(order, b || a),
        spawnItem, addItem, markersForZones, spawnLoadedPallet: (x, z, target) => spawnLoadedPallet(world, order, x, z, target, addItem, spawnItem),
        addZoneMarker: (markers, zone) => addZoneMarker(markers, zone),
        spotsAvoiding, rand, randInt, pick, sample,
        z: (...keys) => {
          for (const key of keys) {
            if (!key) continue;
            const zone = zoneByKey(layout, key) || findZone(layout, key);
            if (zone && typeof zone.x === 'number') return zone;
          }
          return null;
        },
      },
    };
    let built = generateV2Order(ctx, order);
    let tries = 0;
    while (!built && tries < 10) {
      tries += 1;
      const nextType = room.orderTypeCycle && room.orderTypeCycle.length ? room.orderTypeCycle.shift() : pick(pool);
      if (!nextType || nextType === type) continue;
      order.type = nextType; order.id = randomUUID(); order.items = []; order.markers = []; order.meta = {}; order.contributors = new Map();
      built = generateV2Order(ctx, order);
    }
    if (!built) {
      // Sicherer Fallback: einfacher Sammelauftrag in der Auffangzone der Karte
      const zone = zoneByKey(layout, 'cleanup') || findZone(layout, 'cleanup') || { x: layout.spawn.x, z: layout.spawn.z + 3, r: 3, label: 'Auffangzone', color: '#f2c230' };
      order.type = 'cleanup'; order.id = randomUUID(); order.items = []; order.markers = []; order.meta = {};
      buildCommon(order, { diff, qty: 2, timeLimit: 180, round, type: 'cleanup' });
      order.desc = 'Sammle 2 herumliegende Pakete ein und bringe sie in die Auffangzone.';
      order.progressText = '0 / 2 Gegenstände eingesammelt';
      addZoneMarker(order.markers, zone);
      spotsAvoiding(zone, 2).forEach(([x, z]) => {
        const prop = spawnItem('box_small', x, z, { yaw: rand(-0.5, 0.5) });
        if (prop) addItem(prop, { ...zone, kind: 'zone' });
      });
    }
    if (room.settings?.mode === 'sandbox' || order.timeLimit <= 0) {
      order.timeLimit = 0;
      order.expiresAt = now + 365 * 24 * 3600 * 1000;
    } else {
      order.expiresAt = now + order.timeLimit * 1000;
    }
    order.progress = 0;
    order.status = 'active';
    return order;
  }

  switch (type) {
    case 'sort_packages': {
      const qty = Math.min(7, 2 + diff + Math.floor(round / 3));
      const colors = sample(COLOR_IDS, diff === 1 ? 2 : diff === 2 ? 3 : 4);
      const targets = colors.map((c) => ZONES.bins[c]);
      const spots = uniqueSpawns(SPAWN_POINTS.packing, qty);
      buildCommon(order, { diff, qty, timeLimit: 210 + diff * 45 + qty * 10, round, type });
      order.desc = `Sortiere ${qty} Pakete in die passenden Farb-Buchten der Sortieranlage. Die leuchtenden Marker zeigen die Ziel-Buchten.`;
      order.progressText = `0 / ${qty} Pakete sortiert`;
      markersForZones(targets, 'bin').forEach((m) => order.markers.push(m));
      spots.forEach(([x, z], i) => {
        const color = colors[i % colors.length];
        const prop = spawnItem('parcel_sort', x, z, { color, orderItemId: null, yaw: rand(-0.4, 0.4) });
        addItem(prop, { ...ZONES.bins[color], kind: 'zone' }, { color });
      });
      break;
    }

    case 'color_sort': {
      const qty = Math.min(7, 3 + diff);
      const colors = [];
      for (let i = 0; i < qty; i++) colors.push(i < 4 ? COLOR_IDS[i] : pick(COLOR_IDS));
      const shuffled = shuffle(colors);
      const spots = uniqueSpawns(round % 2 === 0 ? SPAWN_POINTS.scattered : SPAWN_POINTS.packing, qty);
      buildCommon(order, { diff, qty, timeLimit: 220 + diff * 40 + qty * 8, round, type });
      order.desc = `Bringe jedes farbige Paket in die Buchte mit der gleichen Farbe (Rot, Blau, Grün, Gelb).`;
      order.progressText = `0 / ${qty} Farbpakete sortiert`;
      markersForZones(COLOR_IDS.map((c) => ZONES.bins[c]), 'bin').forEach((m) => order.markers.push(m));
      shuffled.forEach((color, i) => {
        const [x, z] = spots[i];
        const prop = spawnItem('parcel_sort', x, z, { color, yaw: rand(-0.5, 0.5) });
        addItem(prop, { ...ZONES.bins[color], kind: 'zone' }, { color });
      });
      break;
    }

    case 'load_van': {
      const qty = Math.min(6, 2 + diff + Math.floor(round / 4));
      const spots = uniqueSpawns(round % 2 === 0 ? SPAWN_POINTS.packing : SPAWN_POINTS.receiving, qty);
      buildCommon(order, { diff, qty, timeLimit: 240 + diff * 45 + qty * 12, round, type });
      order.desc = `Lade ${qty} Pakete in den Laderaum des Lieferwagens. Öffne die Heckklappen mit [E] an der Rückseite und trage die Pakete hinein.`;
      order.progressText = `0 / ${qty} im Lieferwagen`;
      addVehicleMarker(order.markers, VEHICLE_SPAWNS);
      spots.forEach(([x, z]) => {
        const kind = Math.random() < 0.5 ? 'box_medium' : 'box_small';
        const prop = spawnItem(kind, x, z, { yaw: rand(-0.5, 0.5) });
        addItem(prop, { kind: 'van', id: 'van', x: 0, z: 0, r: 0, label: 'Lieferwagen', color: '#f97316' });
      });
      break;
    }

    case 'unload_delivery': {
      const qty = Math.min(6, 2 + diff);
      buildCommon(order, { diff, qty, timeLimit: 220 + diff * 40 + qty * 12, round, type });
      order.desc = `Entlade ${qty} Pakete aus dem Lieferwagen und bringe sie in die markierte Warenannahme. Öffne zuerst die Heckklappen mit [E].`;
      order.progressText = `0 / ${qty} Pakete entladen`;
      addVehicleMarker(order.markers, VEHICLE_SPAWNS);
      addZoneMarker(order.markers, ZONES.receiving);
      const van = world.vehicles.get('van-1');
      const slots = [[-0.4, 0.45], [0.4, 0.45], [-0.4, 1.0], [0.4, 1.0], [-0.4, 1.55], [0.4, 1.55]].slice(0, qty);
      for (const [lx, lz] of slots) {
        const w = vehicleLocalToWorld(van.x, van.z, van.yaw, lx, lz);
        const prop = spawnItem('box_medium', w.x, w.z, {
          exact: true, yaw: van.yaw, y: 0.62 + 0.28 + 0.012, noNudge: true,
        });
        addItem(prop, { ...ZONES.receiving, kind: 'zone' });
      }
      break;
    }

    case 'fragile_delivery': {
      const qty = diff === 1 ? 2 : 3;
      const stationCount = diff === 3 ? 2 : 1;
      const stations = sample(Object.values(ZONES.stations), stationCount);
      const spots = uniqueSpawns(SPAWN_POINTS.packing, qty);
      buildCommon(order, { diff, qty, timeLimit: 240 + diff * 40 + qty * 20, round, type });
      const stationNames = stations.map((s) => s.label).join(' und ');
      order.desc = `Bringe ${qty} zerbrechliche Pakete unbeschädigt zu ${stationNames}. Achtung: Nicht werfen und nicht fallen lassen! Zerbrochene Pakete werden ersetzt.`;
      order.progressText = `0 / ${qty} unversehrt geliefert`;
      markersForZones(stations, 'station').forEach((m) => order.markers.push(m));
      spots.forEach(([x, z], i) => {
        const station = stations[i % stations.length];
        const prop = spawnItem('package_fragile', x, z, { yaw: rand(-0.3, 0.3) });
        addItem(prop, { ...station, kind: 'zone' }, { fragile: true, origin: [x, z] });
      });
      order.meta.fragileBreakPenalty = 0;
      break;
    }

    case 'cleanup': {
      const qty = 4 + diff;
      const kinds = ['traffic_cone', 'box_small', 'toolbox', 'trash_bin', 'office_chair'];
      const spots = uniqueSpawns(SPAWN_POINTS.scattered, qty);
      buildCommon(order, { diff, qty, timeLimit: 200 + diff * 35 + qty * 8, round, type });
      order.desc = `Räume die Lagerhalle auf: Sammle ${qty} herumliegende Gegenstände ein und bringe sie in die gelbe Auffangzone in der Warenannahme.`;
      order.progressText = `0 / ${qty} Gegenstände eingesammelt`;
      addZoneMarker(order.markers, ZONES.cleanup);
      spots.forEach(([x, z], i) => {
        const kind = kinds[i % kinds.length];
        const prop = spawnItem(kind, x, z, { yaw: rand(-Math.PI, Math.PI) });
        addItem(prop, { ...ZONES.cleanup, kind: 'zone' });
      });
      break;
    }

    case 'timed_rush': {
      const subType = pick(['sort_packages', 'pallet_storage', 'load_van']);
      order.meta.subType = subType;
      let timeLimit;
      if (subType === 'sort_packages') {
        const qty = 2 + diff;
        const colors = sample(COLOR_IDS, 2);
        buildCommon(order, { diff, qty, mult: 1.55, timeLimit: 78 + diff * 14 + qty * 5, round, type, titleSuffix: ': Sortieren' });
        order.desc = `BLITZAUFTRAG! Sortiere ${qty} Pakete in die markierten Farb-Buchten, bevor die Zeit abläuft.`;
        order.progressText = `0 / ${qty} Pakete sortiert`;
        markersForZones(colors.map((c) => ZONES.bins[c]), 'bin').forEach((m) => order.markers.push(m));
        uniqueSpawns(SPAWN_POINTS.packing, qty).forEach(([x, z], i) => {
          const color = colors[i % colors.length];
          const prop = spawnItem('parcel_sort', x, z, { color });
          addItem(prop, { ...ZONES.bins[color], kind: 'zone' }, { color });
        });
      } else if (subType === 'pallet_storage') {
        const qty = 2;
        const targets = sample(Object.values(ZONES.storage), qty);
        buildCommon(order, { diff, qty, mult: 1.6, timeLimit: 105 + diff * 16, round, type, titleSuffix: ': Paletten' });
        order.desc = `BLITZAUFTRAG! Transportiere ${qty} Paletten mit dem Gabelstapler zu den markierten Lagerplätzen, bevor die Zeit abläuft.`;
        order.progressText = `0 / ${qty} Paletten eingelagert`;
        markersForZones(targets, 'storage').forEach((m) => order.markers.push(m));
        uniqueSpawns(SPAWN_POINTS.receiving, qty).forEach(([x, z], i) => {
          spawnLoadedPallet(world, order, x, z, targets[i], addItem, spawnItem);
        });
      } else {
        const qty = Math.min(5, 2 + diff);
        buildCommon(order, { diff, qty, mult: 1.55, timeLimit: 100 + diff * 15 + qty * 6, round, type, titleSuffix: ': Verladen' });
        order.desc = `BLITZAUFTRAG! Lade ${qty} Pakete in den Lieferwagen, bevor die Zeit abläuft.`;
        order.progressText = `0 / ${qty} im Lieferwagen`;
        addVehicleMarker(order.markers, VEHICLE_SPAWNS);
        uniqueSpawns(SPAWN_POINTS.packing, qty).forEach(([x, z]) => {
          const prop = spawnItem(Math.random() < 0.5 ? 'box_medium' : 'box_small', x, z, { yaw: rand(-0.4, 0.4) });
          addItem(prop, { kind: 'van', id: 'van', x: 0, z: 0, r: 0, label: 'Lieferwagen', color: '#f97316' });
        });
      }
      break;
    }

    case 'pallet_storage': {
      const qty = diff === 1 ? 1 : diff === 2 ? 2 : randInt(2, 3);
      const targets = sample(Object.values(ZONES.storage), qty);
      buildCommon(order, { diff, qty, timeLimit: 235 + diff * 45 + qty * 35, round, type });
      order.desc = `Transportiere ${qty} ${qty === 1 ? 'Palette' : 'Paletten'} zu ${qty === 1 ? 'dem markierten Lagerplatz' : 'den markierten Lagerplätzen'} im Hochregallager. Nutze den Gabelstapler oder den Palettenheber.`;
      order.progressText = `0 / ${qty} Paletten eingelagert`;
      markersForZones(targets, 'storage').forEach((m) => order.markers.push(m));
      uniqueSpawns(SPAWN_POINTS.receiving, qty).forEach(([x, z], i) => {
        spawnLoadedPallet(world, order, x, z, targets[i], addItem, spawnItem);
      });
      break;
    }

    case 'team_lift': {
      const qty = diff >= 3 ? 2 : 1;
      const targets = sample(Object.values(ZONES.stations), qty);
      buildCommon(order, { diff, qty, mult: 1.3, timeLimit: 220 + diff * 35 + qty * 25, round, type });
      order.desc = `Tragt ${qty === 1 ? 'die schwere Last' : 'die beiden schweren Lasten'} gemeinsam zu zweit zu ${qty === 1 ? 'der markierten Versandstation' : 'den markierten Versandstationen'}. Einer allein kann sie nur schleppen – greift beide mit [Linksklick] zu!`;
      order.progressText = `0 / ${qty} schwere Lasten geliefert`;
      markersForZones(targets, 'station').forEach((m) => order.markers.push(m));
      uniqueSpawns(SPAWN_POINTS.packing, qty).forEach(([x, z], i) => {
        const prop = spawnItem('heavy_crate', x, z, { yaw: rand(-0.3, 0.3) });
        addItem(prop, { ...targets[i], kind: 'zone' }, { heavy: true });
      });
      break;
    }

    case 'shipping_station': {
      const qty = Math.min(6, 2 + diff);
      const stationCount = diff === 1 ? 2 : 3;
      const stations = sample(Object.values(ZONES.stations), stationCount);
      const spots = uniqueSpawns(round % 2 === 0 ? SPAWN_POINTS.packing : SPAWN_POINTS.receiving, qty);
      buildCommon(order, { diff, qty, timeLimit: 240 + diff * 40 + qty * 12, round, type });
      const legend = stations.map((s) => `${STATION_COLORS[s.id].name} → ${s.label}`).join(', ');
      order.desc = `Liefere jedes Paket an die richtige Versandstation: ${legend}. Die Paketfarben und Leuchtmarker zeigen das Ziel.`;
      order.progressText = `0 / ${qty} Pakete versendet`;
      markersForZones(stations, 'station').forEach((m) => order.markers.push(m));
      spots.forEach(([x, z], i) => {
        const station = stations[i % stations.length];
        const sc = STATION_COLORS[station.id];
        const prop = spawnItem('parcel_sort', x, z, { colorHex: sc.hex, yaw: rand(-0.4, 0.4) });
        addItem(prop, { ...station, kind: 'zone' }, { colorHex: sc.hex });
      });
      break;
    }

    default:
      throw new Error(`Unbekannter Auftragstyp: ${type}`);
  }

  order.expiresAt = now + order.timeLimit * 1000;
  order.progress = 0;
  order.status = 'active';
  return order;
}

function spawnLoadedPallet(world, order, x, z, target, addItem, spawnItem) {
  const yaw = Math.random() < 0.5 ? 0 : Math.PI / 2;
  const pallet = spawnItem('pallet', x, z, { yaw });
  const p = world.getProp(pallet.id);
  if (!p) return;
  addItem(pallet, { ...target, kind: 'zone' }, { pallet: true });
  // Ladegut auf der Palette (zählt als Teil der Palette, nicht als eigener Auftragsgegenstand)
  const [phx, phy, phz] = propHalfExtents('pallet');
  for (const [lx, lz, kind] of [[-0.28, 0, 'box_small'], [0.28, 0.02, 'box_small']]) {
    const w = vehicleLocalToWorld(p.x, p.z, yaw, lx, lz);
    const topY = p.y + phy + propHalfExtents(kind)[1] + 0.012;
    const cargo = world.spawnProp(kind, w.x, w.z, {
      y: topY, yaw, exact: true, noNudge: true, orderId: order.id, orderItemId: null, variant: 1,
    });
    if (cargo) cargo.palletCargoOf = p.id;
  }
}

/** Prüft, ob ein Auftragsgegenstand seinen Zielort erreicht hat. */
function checkItemReached(room, order, item, now) {
  const world = room.world;
  if (item.targetKind === 'vehicle_repair') {
    const v = world.vehicles.get(item.vehicleId);
    return !!v && (v.health ?? 1) >= 0.99;
  }
  if (item.targetKind === 'machine_repair') {
    const m = world.machines?.get(item.machineId);
    return !!m && !m.broken && (m.health ?? 1) >= 0.99;
  }
  if (item.targetKind === 'charge') {
    const v = world.vehicles.get(item.vehicleId);
    const t = item.target;
    if (!v || !t) return false;
    const inZone = Math.hypot(v.x - t.x, v.z - t.z) <= (t.r || 3.5) + 1.4;
    if (!inZone || Math.abs(v.speed || 0) > 0.7 || v.driverId) {
      // Fahrer darf angeschnallt bleiben, aber das Fahrzeug muss stehen; bei Bewegung neu laden.
      if (!inZone || Math.abs(v.speed || 0) > 0.7) { item.chargeSince = 0; return false; }
    }
    if (!item.chargeSince) { item.chargeSince = now; return false; }
    return now - item.chargeSince >= 6000;
  }
  const prop = world.getProp(item.propId);
  if (!prop || prop.removed) return false;
  if (prop.holders && prop.holders.length > 0) return false;
  if (prop.liftedBy) return false;
  if (item.targetKind === 'machine') {
    const m = world.machines?.get(item.machineId);
    if (!m) return false;
    return Math.hypot(prop.x - m.x, prop.z - m.z) <= (item.target.r || 2.8);
  }
  if (item.targetKind === 'van') {
    const van = world.vehicles.get('van-1');
    // Pakete zählen nur bei geöffneten Heckklappen als im Laderaum (gleiche Schwelle wie beim Einladen).
    if (!van || van.doorsOpen <= 0.35) return false;
    return world.isPropInVanCargo(van, prop);
  }
  if (item.targetKind === 'zone') {
    const t = item.target;
    if (!isInZone(prop.x, prop.z, t, 0.05)) return false;
    // Muss sich auf Bodenhöhe der Zone befinden (nicht auf einem hohen Stapel)
    const maxY = item.pallet ? 1.6 : 2.2;
    if (prop.y > maxY) return false;
    if (typeof t.y === 'number' && t.y < -1 && prop.y > t.y + 2.0) return false;
    return true;
  }
  return false;
}

/** Wird regelmäßig aufgerufen. Liefert true, wenn der Auftrag gerade abgeschlossen wurde. */
export function updateOrderProgress(room, order, now) {
  if (!order || order.status !== 'active') return false;
  // Mehrstufige Auftragskette: Etappen nacheinander, innerhalb einer Etappe parallel für alle Spieler.
  if (order.meta?.chain) {
    const stageCount = order.meta.stageCount || 1;
    while ((order.meta.stageIndex || 0) < stageCount) {
      const idx = order.meta.stageIndex || 0;
      const items = order.items.filter((i) => i.stage === idx);
      for (const item of items) {
        if (item.done) continue;
        if (checkItemReached(room, order, item, now)) {
          item.done = true; item.doneAt = now;
          const prop = room.world.getProp(item.propId);
          if (prop) prop.orderDone = true;
        }
      }
      if (items.length > 0 && items.every((i) => i.done)) {
        order.meta.stageIndex = idx + 1;
      } else break;
    }
    const stageIdx = order.meta.stageIndex || 0;
    order.progress = Math.min(stageIdx, stageCount);
    return stageIdx >= stageCount;
  }
  let changed = false;
  for (const item of order.items) {
    if (item.done) continue;
    if (checkItemReached(room, order, item, now)) {
      item.done = true;
      item.doneAt = now;
      changed = true;
      const prop = room.world.getProp(item.propId);
      if (prop) prop.orderDone = true;
      // Belohnungs-Hinweis: wer den Gegenstand zuletzt bewegt hat, ist bereits als Mitwirkender erfasst.
    }
  }
  const done = order.items.filter((i) => i.done).length;
  if (done !== order.progress) {
    order.progress = done;
    changed = true;
  }
  if (done >= order.goal && order.items.length >= order.goal) {
    return true;
  }
  return false;
}

export function progressTextFor(order) {
  const qty = order.goal;
  const done = order.progress;
  if (order.meta?.chain) {
    const count = order.meta.stageCount || qty;
    const idx = Math.min(order.meta.stageIndex || 0, count - 1);
    const labels = order.meta.stageLabels || [];
    return `Etappe ${Math.min(order.progress + 1, count)} / ${count}: ${labels[idx] || ''}`;
  }
  switch (order.type) {
    case 'sort_packages': return `${done} / ${qty} Pakete sortiert`;
    case 'color_sort': return `${done} / ${qty} Farbpakete sortiert`;
    case 'load_van': return `${done} / ${qty} im Lieferwagen`;
    case 'unload_delivery': return `${done} / ${qty} Pakete entladen`;
    case 'fragile_delivery': return `${done} / ${qty} unversehrt geliefert`;
    case 'cleanup': return `${done} / ${qty} Gegenstände eingesammelt`;
    case 'timed_rush': {
      const sub = order.meta.subType;
      if (sub === 'pallet_storage') return `${done} / ${qty} Paletten eingelagert`;
      if (sub === 'load_van') return `${done} / ${qty} im Lieferwagen`;
      return `${done} / ${qty} Pakete sortiert`;
    }
    case 'pallet_storage': return `${done} / ${qty} Paletten eingelagert`;
    case 'team_lift': return `${done} / ${qty} schwere Lasten geliefert`;
    case 'shipping_station': return `${done} / ${qty} Pakete versendet`;
    case 'cold_chain': return `${done} / ${qty} Kühlware geliefert`;
    case 'garage_delivery': return `${done} / ${qty} Ersatzteile geliefert`;
    case 'production_supply': return `${done} / ${qty} Rohstoffe geliefert`;
    case 'packaging_run': return `${done} / ${qty} Pakete an der Maschine`;
    case 'container_loading': return `${done} / ${qty} Container verladen`;
    case 'admin_delivery': return `${done} / ${qty} Akten geliefert`;
    case 'underground_retrieval': return `${done} / ${qty} Behälter geborgen`;
    case 'truck_loading': return `${done} / ${qty} Frachtstücke bereit`;
    case 'canteen_supply': return `${done} / ${qty} Lieferboxen in der Kantine`;
    case 'recycling_sort': return `${done} / ${qty} Wertstoffe sortiert`;
    case 'forklift_course': return `${done} / ${qty} Paletten eingelagert`;
    case 'cleaning_shift': return `${done} / ${qty} Müll eingesammelt`;
    case 'quality_control': return `${done} / ${qty} geprüft`;
    case 'crane_lift': return `${done} / ${qty} Container umgesetzt`;
    case 'heavy_transport': return `${done} / ${qty} Schwerlasten geliefert`;
    case 'express_courier': return `${done} / ${qty} Expresspakete zugestellt`;
    case 'ship_unload': return `${done} / ${qty} Container gelöscht`;
    case 'quay_transfer': return `${done} / ${qty} Container umgeschlagen`;
    case 'asrs_storage': return `${done} / ${qty} Paletten im Hochregal`;
    default: {
      if (typeof order.progressText === 'string' && order.progressText.startsWith('0 / ')) {
        return order.progressText.replace(/^0 \/ /, `${done} / `);
      }
      return `${done} / ${qty}`;
    }
  }
}

export function noteContribution(order, player) {
  if (!order || order.status !== 'active' || !player) return;
  if (!order.contributors.has(player.id)) order.contributors.set(player.id, player.username);
}

export function markContributorForProp(room, prop, playerId) {
  if (!prop || !prop.orderId || !playerId) return;
  const order = room.currentOrder;
  if (!order || order.id !== prop.orderId || order.status !== 'active') return;
  const player = room.players.get(playerId);
  if (player) noteContribution(order, player.profile);
}

/**
 * Behandelt ein zerbrochenes Auftragspaket. Bei zerbrechlicher Lieferung wird Ersatz erzeugt.
 * Liefert eine optionale Systemnachricht zurück.
 */
export function handleOrderPropBroken(room, prop) {
  const order = room.currentOrder;
  if (!order || order.status !== 'active' || prop.orderId !== order.id) return null;
  if (order.type !== 'fragile_delivery') return null;
  const item = order.items.find((i) => i.propId === prop.id && !i.done);
  if (!item) return null;
  const world = room.world;
  const [x, z] = item.origin || pick(SPAWN_POINTS.packing);
  const replacement = world.spawnProp('package_fragile', x, z, { orderId: order.id, yaw: rand(-0.4, 0.4) });
  if (replacement) {
    replacement.orderItemId = item.id;
    item.propId = replacement.id;
  }
  order.meta.fragileBreakPenalty = (order.meta.fragileBreakPenalty || 0) + 1;
  return 'Ein zerbrechliches Paket ist zu Bruch gegangen! Ein Ersatzpaket steht an der Verpackungsstation bereit.';
}

/** Kompakte Darstellung für HUD und Netzwerk. */
export function serializeOrder(order, now = Date.now(), room = null) {
  if (!order) return null;
  const contributors = room
    ? [...order.contributors.keys()].map((id) => room.players.get(id)?.profile?.username).filter(Boolean)
    : [...order.contributors.values()];
  const sandbox = room?.settings?.mode === 'sandbox' || order.timeLimit === 0;
  let progressText = progressTextFor(order);
  if (order.type === 'ev_charge' && order.items[0]?.chargeSince && !sandbox) {
    const secs = Math.min(6, Math.max(0, Math.floor((now - order.items[0].chargeSince) / 1000)));
    progressText = `Ladung ${secs} / 6 s`;
  }
  return {
    id: order.id,
    type: order.type,
    subType: order.meta?.subType || null,
    chain: order.meta?.chain ? {
      index: Math.min(order.meta.stageIndex || 0, order.meta.stageCount || 1),
      count: order.meta.stageCount || 1,
      labels: order.meta.stageLabels || [],
    } : null,
    title: order.title,
    desc: order.desc,
    icon: order.icon,
    difficulty: order.difficulty,
    round: order.round,
    status: order.status,
    goal: order.goal,
    progress: order.progress,
    progressText,
    timeLimit: sandbox ? 0 : order.timeLimit,
    remainingMs: sandbox ? null : Math.max(0, order.expiresAt - now),
    expiresAt: sandbox ? null : order.expiresAt,
    reward: order.reward,
    markers: order.markers,
    contributors,
  };
}

export function orderResultPayload(order, status, now, extra = {}) {
  return {
    id: order.id,
    type: order.type,
    title: order.title,
    icon: order.icon,
    status,
    progress: order.progress,
    goal: order.goal,
    reward: order.reward,
    round: order.round,
    nextOrderInMs: ORDER_COOLDOWN_SECONDS * 1000,
    ...extra,
  };
}

export { ORDER_COOLDOWN_SECONDS, PROP_DEFS, COLORS };
