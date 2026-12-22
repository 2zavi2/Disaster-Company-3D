// Disaster Company 3D – autoritative Spielwelt pro Raum.
// Rapier simuliert dynamische Gegenstände, Spieler-Ragdolls, Fahrzeuge und den Aufzug
// mit festem 60-Hz-Zeitschritt. Clients erhalten dieselben Zustände und interpolieren sie.

import RAPIER from '@dimforge/rapier3d-compat';
import {
  COLORS, EVENT_INFO, EVENT_TYPES, GRAB_MAX_MASS, GRAB_RANGE, INTEREST_RADIUS, PROP_DEFS, RAGDOLL_IMMUNITY_MS, SHOVE_COOLDOWN_MS,
  SINGLE_CARRY_MAX_MASS, THROW_COOLDOWN_MS, propHalfExtents, requiredHoldersFor,
} from '../../shared/catalog.js';
import {
  BELTS, CARGO_BAY, INTERACT_RULES, MAP, PACKING_TABLES, SPAWN_POINTS, STATIC_COLLIDERS,
  VEHICLE_DEFS, VEHICLE_SPAWNS, ZONES, getCollidersWithElevator, getElevatorDoorBlockers,
  getFloorHeight, getGroundBelow, isInZone, isInsideShaftDeck, vehicleLocalToWorld, worldToVehicleLocal,
} from '../../shared/layout.js';
import {
  PLAYER_RADIUS, circleOverlapsObb, circleVsAabb, localToWorld2D, makePlayerMovementState,
  obbCollidesWorld, obbOverlapsAabb, resolveCircle, stepPlayerMovement, worldToLocal2D, yawForward,
} from '../../shared/movement.js';
import { handleOrderPropBroken, markContributorForProp } from './orders.js';
import { getLayout, layoutVehicleDef } from '../../shared/maps.js';
import { applyWorldV2 } from './worldV2.js';
import { applyWorldV3 } from './worldV3.js';

let rapierReady = null;
export function initRapier() {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

const FIXED_DT = 1 / 60;
const EMOTE_IDS = ['wave', 'dance', 'laugh', 'facepalm', 'emote', 'dance_robot', 'dance_floss', 'dance_moonwalk', 'dance_chicken', 'dance_confetti', 'emote_salute', 'emote_clap', 'emote_flex', 'emote_spin', 'emote_think', 'emote_sleep'];
const emoteCode = (emote) => Math.max(0, EMOTE_IDS.indexOf(emote) + 1);
const emoteFromCode = (c) => (c > 0 ? EMOTE_IDS[c - 1] || null : null);

const r3 = (n) => Math.round(n * 1000) / 1000;
const r4 = (n) => Math.round(n * 10000) / 10000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function quatFromYaw(yaw) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}
function quatMul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
function quatConj(q) { return { x: -q.x, y: -q.y, z: -q.z, w: q.w }; }
function quatRotate(q, v) {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}
function quatX(angle) { return { x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) }; }
function quatZ(angle) { return { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) }; }
function yawFromQuat(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}
function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** SAT-Test zwischen zwei gedrehten Rechtecken in der XZ-Ebene. */
function obbVsObb(ax, az, ahx, ahz, ayaw, bx, bz, bhx, bhz, byaw) {
  const dx = bx - ax, dz = bz - az;
  const axes = [
    [Math.cos(ayaw), -Math.sin(ayaw)], [Math.sin(ayaw), Math.cos(ayaw)],
    [Math.cos(byaw), -Math.sin(byaw)], [Math.sin(byaw), Math.cos(byaw)],
  ];
  for (const [ux, uz] of axes) {
    const ra = ahx * Math.abs(ux * Math.cos(ayaw) + uz * -Math.sin(ayaw)) + ahz * Math.abs(ux * Math.sin(ayaw) + uz * Math.cos(ayaw));
    const rb = bhx * Math.abs(ux * Math.cos(byaw) + uz * -Math.sin(byaw)) + bhz * Math.abs(ux * Math.sin(byaw) + uz * Math.cos(byaw));
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}

function averageYawOfHolders(prop, players) {
  let fx = 0, fz = 0, n = 0;
  for (const pid of prop.holders) {
    const p = players.get(pid);
    if (!p) continue;
    const f = yawForward(p.state.yaw);
    fx += f.x; fz += f.z; n++;
  }
  if (n === 0) return prop.yaw || 0;
  if (Math.hypot(fx, fz) < 0.05) return players.get(prop.holders[0])?.state?.yaw ?? prop.yaw ?? 0;
  return Math.atan2(-fx, -fz);
}

const PROP_RADIUS = {};
for (const kind of Object.keys(PROP_DEFS)) {
  const [hx, hy, hz] = propHalfExtents(kind);
  PROP_RADIUS[kind] = PROP_DEFS[kind].shape === 'cylinder' ? Math.max(hx, hz) : Math.hypot(hx, hz);
}

// Fahrzeug-Kollisionskörper (lokal zum Fahrzeugursprung auf Bodenhöhe)
const VAN_CARGO = CARGO_BAY;
const VEHICLE_COLLIDERS = {
  forklift: [
    { hx: 0.6, hy: 0.55, hz: 1.0, x: 0, y: 0.72, z: 0.12, friction: 0.5 },
  ],
  palletjack: [
    { hx: 0.36, hy: 0.42, hz: 0.4, x: 0, y: 0.44, z: 0.34, friction: 0.5 },
  ],
  van: [
    { hx: 0.95, hy: 0.23, hz: 2.3, x: 0, y: 0.3, z: 0, friction: 0.6 },
    { hx: 0.95, hy: 0.85, hz: 0.86, x: 0, y: 1.2, z: -1.45, friction: 0.5 },
    { hx: 0.95, hy: 0.05, hz: 1.27, x: 0, y: 0.57, z: 0.65, friction: 0.85 },
    { hx: 0.98, hy: 0.06, hz: 1.3, x: 0, y: 2.38, z: 0.65, friction: 0.5 },
    { hx: 0.06, hy: 0.88, hz: 1.28, x: -0.94, y: 1.48, z: 0.65, friction: 0.4 },
    { hx: 0.06, hy: 0.88, hz: 1.28, x: 0.94, y: 1.48, z: 0.65, friction: 0.4 },
    { hx: 0.94, hy: 0.88, hz: 0.06, x: 0, y: 1.48, z: -0.58, friction: 0.4 },
  ],
};

export class World {
  constructor(room, opts = {}) {
    this.room = room;
    this.profiles = opts.profiles || room.profiles || null;
    this.layout = getLayout(opts.mapId || room?.activeMapId || room?.settings?.mapId || 'logistics');
    this.mapId = this.layout.id;
    this.companies = opts.companies || room?.companies || null;
    this.tickCount = 0;
    this.now = Date.now();
    this.fx = [];
    this.props = new Map();
    this.vehicles = new Map();
    this.ragdolls = new Map();
    this.colliderMap = new Map();
    this.nextPropId = 1;
    this.eventPropIds = new Set();
    this._lastSlippery = false;
    this._lastBrokenBeltsKey = '';

    this.elevator = { y: 0, target: 0, disabledUntil: 0, lastDingAt: 0 };
    this.env = {
      powerOutUntil: 0,
      slipperyUntil: 0,
      elevatorDisabledUntil: 0,
      brokenBelts: new Map(),
    };
    this.disposed = false;

    this._initPhysics();
    this._initElevator();
    this._initVehicles();
    this._initProps();
  }

  notify(playerId, text, level = 'info') {
    this.room?.notify?.(playerId, text, level);
  }

  addStat(player, key, delta) {
    if (!player || !delta) return;
    this.profiles?.addStat?.(player.id, key, delta);
  }

  pushFx(event) {
    if (this.fx.length < 80) this.fx.push(event);
  }

  drainFx() {
    const out = this.fx;
    this.fx = [];
    return out;
  }

  // ============================================================ Statik & Aufbau

  _initPhysics() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;
    this.eventQueue = new RAPIER.EventQueue(true);
    this.fixedColliders = [];

    // Grundplatte (dick, damit nichts durchfallen kann)
    const groundDesc = RAPIER.ColliderDesc.cuboid(46, 1, 48)
      .setTranslation(0, -1, 12)
      .setFriction(0.88)
      .setRestitution(0.02);
    this.groundCollider = this.world.createCollider(groundDesc);
    this.fixedColliders.push(this.groundCollider);

    // Alle Wände, Regale, Tische usw. aus der gemeinsamen Karte
    for (const c of STATIC_COLLIDERS) {
      const hx = (c.x2 - c.x1) / 2, hy = (c.y1 - c.y0) / 2, hz = (c.z2 - c.z1) / 2;
      if (hx <= 0 || hy <= 0 || hz <= 0) continue;
      const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation((c.x1 + c.x2) / 2, (c.y0 + c.y1) / 2, (c.z1 + c.z2) / 2)
        .setFriction(c.tag === 'conveyor' ? 0.72 : 0.82)
        .setRestitution(0.03);
      const col = this.world.createCollider(desc);
      this.fixedColliders.push(col);
    }

    // Empore (y=4) mit Aussparung für den Aufzugsschacht
    const slabY = MAP.mezzanine.y - MAP.mezzanine.thickness / 2;
    const slabHy = MAP.mezzanine.thickness / 2;
    const m = MAP.mezzanine;
    const s = MAP.shaft;
    const slabs = [
      [m.x1, s.x1, m.z1, m.z2],
      [s.x2, m.x2, m.z1, m.z2],
      [s.x1, s.x2, m.z1, s.z1],
      [s.x1, s.x2, s.z2, m.z2],
    ];
    for (const [x1, x2, z1, z2] of slabs) {
      if (x2 - x1 < 0.05 || z2 - z1 < 0.05) continue;
      const desc = RAPIER.ColliderDesc.cuboid((x2 - x1) / 2, slabHy, (z2 - z1) / 2)
        .setTranslation((x1 + x2) / 2, slabY, (z1 + z2) / 2)
        .setFriction(0.86)
        .setRestitution(0.02);
      this.fixedColliders.push(this.world.createCollider(desc));
    }

    // Treppenrampe als geneigte Box (visuell Stufen, physikalisch glatte Rampe)
    {
      const st = MAP.stairs;
      const length = Math.hypot(st.z2 - st.z1, st.yTop - st.yBottom);
      const angle = Math.atan2(st.yTop - st.yBottom, st.z2 - st.z1); // negativ um X drehen
      const hx = (st.x2 - st.x1) / 2;
      const hz = length / 2 + 0.05;
      const cy = (st.yTop + st.yBottom) / 2 - 0.11 * Math.cos(angle);
      const desc = RAPIER.ColliderDesc.cuboid(hx, 0.1, hz)
        .setTranslation((st.x1 + st.x2) / 2, cy, (st.z1 + st.z2) / 2)
        .setRotation(quatX(-Math.atan2(st.yTop - st.yBottom, st.z2 - st.z1)))
        .setFriction(0.9)
        .setRestitution(0.02);
      this.fixedColliders.push(this.world.createCollider(desc));
    }

    // Zaunbegrenzung physisch identisch zur Karte ist bereits in STATIC_COLLIDERS enthalten.
    this._slipperyApplied = false;
  }

  _initElevator() {
    const x = (MAP.elevatorDeck.x1 + MAP.elevatorDeck.x2) / 2;
    const z = (MAP.elevatorDeck.z1 + MAP.elevatorDeck.z2) / 2;
    const hx = (MAP.elevatorDeck.x2 - MAP.elevatorDeck.x1) / 2;
    const hz = (MAP.elevatorDeck.z2 - MAP.elevatorDeck.z1) / 2;
    this.elevatorCenter = { x, z, hx, hz };
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, -0.1, z);
    this.elevator.body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, 0.1, hz).setFriction(0.9).setRestitution(0.02);
    this.elevatorCollider = this.world.createCollider(colDesc, this.elevator.body);
    this.colliderMap.set(this.elevatorCollider.handle, { type: 'elevator' });
  }

  _initVehicles() {
    for (const spawn of VEHICLE_SPAWNS) {
      const def = VEHICLE_DEFS[spawn.type];
      const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(spawn.x, 0, spawn.z)
        .setRotation(quatFromYaw(spawn.yaw));
      const body = this.world.createRigidBody(bodyDesc);
      const colliders = [];
      for (const c of VEHICLE_COLLIDERS[spawn.type]) {
        const desc = RAPIER.ColliderDesc.cuboid(c.hx, c.hy, c.hz)
          .setTranslation(c.x, c.y, c.z)
          .setFriction(c.friction ?? 0.6)
          .setRestitution(0.05);
        const col = this.world.createCollider(desc, body);
        colliders.push(col);
        this.colliderMap.set(col.handle, { type: 'vehicle', id: spawn.id });
      }
      let rearDoorCollider = null;
      if (spawn.type === 'van') {
        const desc = RAPIER.ColliderDesc.cuboid(0.94, 0.86, 0.05)
          .setTranslation(0, 1.47, 1.94)
          .setFriction(0.4)
          .setRestitution(0.05);
        rearDoorCollider = this.world.createCollider(desc, body);
        this.colliderMap.set(rearDoorCollider.handle, { type: 'vehicle', id: spawn.id });
      }
      let forkCollider = null;
      if (spawn.type === 'forklift' || spawn.type === 'palletjack') {
        const desc = RAPIER.ColliderDesc.cuboid(spawn.type === 'forklift' ? 0.5 : 0.42, 0.035, def.forkLength / 2 + 0.1)
          .setTranslation(0, 0.06, def.forkCenterZ)
          .setFriction(0.55)
          .setRestitution(0.02)
          .setEnabled(false);
        forkCollider = this.world.createCollider(desc, body);
        this.colliderMap.set(forkCollider.handle, { type: 'vehicle', id: spawn.id });
      }
      const veh = {
        id: spawn.id, type: spawn.type, def,
        x: spawn.x, z: spawn.z, yaw: spawn.yaw, speed: 0, steer: 0,
        fork: 0, tilt: 0, wheelSpin: 0,
        doorsOpen: 0, doorsTarget: 0,
        driverId: null, body, colliders, rearDoorCollider, forkCollider,
        heldStack: null,
        lastNetworkX: spawn.x, lastNetworkZ: spawn.z, lastNetworkYaw: spawn.yaw, lastNetworkSpeed: 0,
        lastImpactAt: 0, distanceAcc: 0,
      };
      this.vehicles.set(spawn.id, veh);
    }
  }

  // ============================================================ Gegenstände

  _addColliderRef(collider, ref) {
    this.colliderMap.set(collider.handle, ref);
  }

  _removeColliderRefs(prop) {
    if (prop.collider) this.colliderMap.delete(prop.collider.handle);
  }

  getProp(id) {
    return this.props.get(id) || null;
  }

  propRadius(prop) {
    const [hx, , hz] = prop.half;
    return prop.def.shape === 'cylinder' ? Math.max(hx, hz) : Math.hypot(hx, hz);
  }

  _spotBlocked(x, z, radius, y0, y1, ignoreId = null) {
    // Statik (kartenabhängig inkl. automatischer Tore)
    const statics = this._activeColliders ? this._activeColliders() : STATIC_COLLIDERS;
    if (obbCollidesWorld(x, z, radius, radius, 0, y0, y1, statics, 0)) return true;
    // Dynamische Gegenstände
    for (const p of this.props.values()) {
      if (p.removed || p.id === ignoreId) continue;
      if (p.y + p.half[1] < y0 || p.y - p.half[1] > y1) continue;
      const dx = p.x - x, dz = p.z - z;
      const minD = radius + this.propRadius(p) + 0.06;
      if (dx * dx + dz * dz < minD * minD) return true;
    }
    // Fahrzeuge
    for (const v of this.vehicles.values()) {
      const d = v.def;
      const dx = x - v.x, dz = z - v.z;
      if (dx * dx + dz * dz < (radius + Math.hypot(d.halfX, d.halfZ) + 0.1) ** 2) {
        if (circleOverlapsObb(x, z, radius + 0.06, v.x, v.z, d.halfX, d.halfZ, v.yaw)) return true;
      }
    }
    return false;
  }

  findSafeSpot(x, z, radius, y0 = 0.05, y1 = 1.2, ignoreId = null) {
    if (!this._spotBlocked(x, z, radius, y0, y1, ignoreId)) return { x, z };
    for (const ring of [0.65, 1.1, 1.6, 2.2, 2.9, 3.6]) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + ring * 0.7;
        const nx = x + Math.cos(a) * ring;
        const nz = z + Math.sin(a) * ring;
        if (!this._spotBlocked(nx, nz, radius, y0, y1, ignoreId)) return { x: nx, z: nz };
      }
    }
    return { x, z };
  }

  spawnProp(kind, x, z, opts = {}) {
    const def = PROP_DEFS[kind];
    if (!def) throw new Error(`Unbekannter Gegenstand: ${kind}`);
    const half = propHalfExtents(kind);
    const [hx, hy, hz] = half;
    const mass = Math.max(0.2, Number(opts.mass) || def.mass);
    const id = `p${this.nextPropId++}`;
    const radius = def.shape === 'cylinder' ? Math.max(hx, hz) : Math.min(Math.hypot(hx, hz) * 0.82, Math.max(hx, hz) * 1.25);
    let px = x, pz = z;
    if (!opts.noNudge && !opts.exact) {
      const safe = this.findSafeSpot(x, z, radius, 0.1, Math.max(0.9, hy * 2 + 0.1));
      px = safe.x; pz = safe.z;
    }
    let py;
    if (Number.isFinite(opts.y)) py = opts.y;
    else py = getFloorHeight(px, pz, opts.floorRef ?? 0, this.elevator.y, this.layout) + hy + 0.035;
    const yaw = Number.isFinite(opts.yaw) ? opts.yaw : 0;
    const q = opts.quat || quatFromYaw(yaw);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(px, py, pz)
      .setRotation(q)
      .setLinearDamping(0.16)
      .setAngularDamping(0.55)
      .setCanSleep(true)
      .setCcdEnabled(!!(opts.ccd || (def.mass <= 7 && def.fragile)));
    const body = this.world.createRigidBody(bodyDesc);
    let cdesc;
    if (def.shape === 'cylinder') {
      cdesc = RAPIER.ColliderDesc.cylinder(def.halfHeight, def.radius);
    } else {
      cdesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    }
    cdesc.setMass(mass)
      .setFriction(def.friction ?? 0.75)
      .setRestitution(def.restitution ?? 0.08);
    const fragile = opts.fragile === true || def.fragile === true;
    if (fragile) {
      cdesc.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
      cdesc.setContactForceEventThreshold(this._fragileThreshold(mass));
    }
    const collider = this.world.createCollider(cdesc, body);

    const prop = {
      id, kind, def, half, mass,
      body, collider,
      x: px, y: py, z: pz, qx: q.x, qy: q.y, qz: q.z, qw: q.w,
      yaw,
      health: fragile ? (def.health ?? 100) : 100,
      maxHealth: fragile ? (def.health ?? 100) : 100,
      fragile, broken: false, removed: false,
      holders: [], heldMode: null, holdYawOffset: 0,
      liftedBy: null, liftOffset: null, liftQuatLocal: null,
      riderId: null, riderSpeed: 0,
      orderId: opts.orderId || null, orderItemId: opts.orderItemId || null, orderDone: false,
      palletCargoOf: opts.palletCargoOf || null,
      thrownBy: null, thrownAt: 0,
      eventExpiresAt: opts.eventExpiresAt || 0,
      color: opts.color || null, colorHex: opts.colorHex || null,
      variant: opts.variant ?? null,
      requiredHolders: def.grabbable === false ? 0 : requiredHoldersFor(kind),
      netPose: null,
      lastStepHitAt: 0,
    };
    this.props.set(id, prop);
    this._addColliderRef(collider, { type: 'prop', id });
    if (opts.eventProp) this.eventPropIds.add(id);
    return prop;
  }

  _fragileThreshold(mass) {
    return 850 + mass * 110;
  }

  removeProp(id, { silent = false, keepFx = false } = {}) {
    const prop = this.props.get(id);
    if (!prop) return;
    prop.removed = true;
    if (prop.holders.length) {
      for (const pid of prop.holders) {
        const pl = this.room.players.get(pid);
        if (pl && pl.holdingId === prop.id) pl.holdingId = null;
      }
      prop.holders.length = 0;
    }
    if (prop.liftedBy) this._detachFromStack(this.vehicles.get(prop.liftedBy), prop.id, true);
    if (prop.riderId) {
      const rider = this.room.players.get(prop.riderId);
      if (rider) rider.ridingCartId = null;
      prop.riderId = null;
    }
    this._removeColliderRefs(prop);
    try { this.world.removeRigidBody(prop.body); } catch { /* bereits entfernt */ }
    this.props.delete(id);
    this.eventPropIds.delete(id);
    if (!silent) this.pushFx({ t: 'remove', id });
  }

  _syncPropFromBody(prop) {
    const t = prop.body.translation();
    const q = prop.body.rotation();
    prop.x = t.x; prop.y = t.y; prop.z = t.z;
    prop.qx = q.x; prop.qy = q.y; prop.qz = q.z; prop.qw = q.w;
    prop.yaw = yawFromQuat(q);
  }

  _setPropKinematic(prop) {
    try { prop.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); } catch { /* egal */ }
  }

  _setPropDynamic(prop, vx = 0, vy = 0, vz = 0, angular = null) {
    try {
      prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      prop.body.setLinvel({ x: vx, y: vy, z: vz }, true);
      prop.body.setAngvel(angular || { x: 0, y: 0, z: 0 }, true);
    } catch { /* egal */ }
  }

  _initProps() {
    const P = (kind, x, z, opts = {}) => this.spawnProp(kind, x, z, opts);
    const floorOf = (kind) => propHalfExtents(kind)[1] * 2;
    const mezz = (kind, x, z, opts = {}) => P(kind, x, z, { y: 4 + propHalfExtents(kind)[1] + 0.025, exact: true, ...opts });

    // ---- Warenannahme
    {
      const pal = P('pallet', -31.3, -10.9, { yaw: 0 });
      P('box_medium', pal.x - 0.28, pal.z, { y: pal.y + 0.07 + 0.28 + 0.012, exact: true, yaw: 0 });
      P('box_small', pal.x + 0.3, pal.z + 0.02, { y: pal.y + 0.07 + 0.21 + 0.012, exact: true, yaw: 0.1 });
      P('box_small', pal.x - 0.28, pal.z, { y: pal.y + 0.07 + 0.56 + 0.21 + 0.03, exact: true, yaw: 0.15 });
      P('box_large', -32.4, -14.9, { yaw: 0.2 });
      P('box_medium', -32.2, -13.2, { yaw: -0.3 });
      const b1 = P('box_medium', -23.2, -20.4, { yaw: 0.15 });
      P('box_small', b1.x + 0.02, b1.z, { y: b1.y + 0.28 + 0.21 + 0.025, exact: true, yaw: 0.3 });
      P('barrel', -20.5, -20.3);
      P('barrel', -20.4, -19.45);
      P('traffic_cone', -19.2, -21.7, { yaw: 0.2 });
    }

    // ---- Paketlager
    {
      const b1 = P('box_medium', -30.2, -0.6, { yaw: 0.1 });
      P('box_small', b1.x - 0.04, b1.z + 0.02, { y: b1.y + 0.28 + 0.21 + 0.025, exact: true, yaw: 0.25 });
      P('box_medium', -27.2, -0.5, { yaw: -0.2 });
      P('box_large', -23.6, -0.6, { yaw: 0.05 });
      P('box_small', -23.3, -0.55, { y: 0.04 + 0.8 + 0.21 + 0.02, exact: true, yaw: 0.2 });
      P('barrel', -21.2, -0.9);
      P('toolbox', -25.2, 0.7, { yaw: 0.6 });
      P('office_chair', -31.7, 0.55, { yaw: 0.8 });
    }

    // ---- Hochregallager (Aisle)
    {
      P('pallet', 31.8, -17.4, { yaw: Math.PI / 2 });
      P('box_large', 31.7, -12.5, { yaw: 0.2 });
      P('traffic_cone', 10.2, -19.3);
      P('traffic_cone', 10.1, -11.0);
    }

    // ---- Verpackungstische: Werkzeug & Kartons auf den Tischen
    for (let i = 0; i < PACKING_TABLES.length; i++) {
      const t = PACKING_TABLES[i];
      const top = 0.9;
      P('toolbox', t.x + 0.82, t.z + 0.02, { y: top + 0.15 + 0.02, exact: true, yaw: 0.08 * (i - 1.5) });
      P('box_small', t.x - 0.72, t.z + 0.08, { y: top + 0.21 + 0.02, exact: true, yaw: 0.15 * i });
    }
    // Bewegliche Stühle in den Lücken zwischen den Tischen
    P('office_chair', -14.3, 15.5, { yaw: 0.5 });
    P('office_chair', -6.7, 15.5, { yaw: -0.6 });

    // ---- Zentrale / Übergabe
    P('table', -15.2, 7.5, { yaw: 0.25 });
    P('box_medium', -15.2, 7.55, { y: 0.025 + 0.76 + 0.28 + 0.02, exact: true, yaw: 0.3 });

    // ---- Gabelstaplerparkplatz & Umfeld
    P('barrel', 4.25, 14.1);
    P('toolbox', 4.2, 20.5, { yaw: -0.4 });
    P('traffic_cone', -4.2, 20.6);
    P('traffic_cone', -3.5, 21.3);
    P('trash_bin', 4.45, 12.9, { yaw: 0.3 });
    // Transport- und Einkaufswagen
    P('cart_transport', 11.6, 5.6, { yaw: 0.55 });
    P('cart_shopping', -15.7, 6.8, { y: 4 + propHalfExtents('cart_shopping')[1] + 0.025, exact: true, yaw: 0.3 });

    // ---- Pausenraum (Empore y=4)
    {
      const tbl = mezz('table', -26.2, 14.8, { yaw: 0 });
      mezz('office_chair', -27.75, 14.8, { yaw: Math.PI / 2 });
      mezz('office_chair', -24.65, 14.8, { yaw: -Math.PI / 2 });
      mezz('office_chair', -26.2, 13.45, { yaw: 0 });
      mezz('office_chair', -26.2, 16.15, { yaw: Math.PI });
      P('box_small', tbl.x - 0.3, tbl.z, { y: 4 + 0.76 + 0.21 + 0.025, exact: true, yaw: 0.2 });
      mezz('sofa', -29.7, 11.5, { yaw: 0 });
      mezz('trash_bin', -21.1, 11.6, { yaw: 0.2 });
      mezz('box_medium', -30.9, 18.5, { yaw: 0.25 });
    }

    // ---- Großraumbüro (Empore y=4)
    {
      const desks = [[-15.6, 12.6], [-10.4, 12.6], [-15.6, 17.6], [-10.4, 17.6]];
      for (let i = 0; i < desks.length; i++) {
        const [dx, dz] = desks[i];
        mezz('office_chair', dx + 0.15 * (i % 2 ? -1 : 1), dz + 1.3, { yaw: Math.PI + (i % 2 ? -0.2 : 0.2) });
      }
      // Zweite Stuhlreihe für die hinteren Tische (Rücken zum Gang)
      mezz('office_chair', -14.4, 18.75, { yaw: 0.15 });
      mezz('office_chair', -9.6, 18.75, { yaw: -0.2 });
      mezz('desk_small', -5.1, 15.2, { yaw: 0.1 });
      mezz('cabinet', -4.15, 19.55, { yaw: 0 });
      mezz('trash_bin', -17.3, 19.4, { yaw: 0.1 });
      mezz('box_small', -17.25, 10.3, { yaw: 0.3 });
      mezz('box_medium', -17.0, 10.45, { yaw: -0.2 });
      mezz('cart_shopping', -13.4, 6.35, { yaw: 0.1 });
      mezz('box_small', -30.5, 6.5, { yaw: 0.2 });
    }

    // ---- Außenbereich / Parkplatz
    {
      P('traffic_cone', 11.6, 25.2);
      P('traffic_cone', 15.0, 28.0);
      P('traffic_cone', 17.2, 31.4);
      P('traffic_cone', 22.9, 25.3);
      P('traffic_cone', 20.8, 33.5);
      P('traffic_cone', 30.9, 35.2);
      P('barrel', 30.8, 24.6);
      P('barrel', 30.9, 25.5);
      P('pallet', 30.3, 36.2, { yaw: 0.1 });
      P('box_medium', 30.2, 36.2, { y: 0.025 + 0.14 + 0.28, exact: true, yaw: 0.2 });
      P('box_small', 23.2, 39.3, { yaw: 0.3 });
      P('toolbox', 11.5, 34.7, { yaw: 1.1 });
      P('cart_shopping', 19.4, 35.8, { yaw: -0.5 });
      P('box_medium', 15.8, 38.4, { yaw: 0.5 });
    }
  }

  // ======================================================== Greifen & Tragen

  findGrabTarget(player) {
    const st = player.state;
    const f = yawForward(st.yaw);
    let best = null;
    for (const prop of this.props.values()) {
      if (prop.removed || prop.riderId) continue;
      if (prop.def.grabbable === false && !['rack_unit'].includes(prop.kind)) {
        if (prop.def.rideable) {
          // Wagen sind über [E] besteigbar; für „zu schwer“-Hinweise nicht als Greifziel führen.
        }
        continue;
      }
      const dx = prop.x - st.x, dz = prop.z - st.z;
      const hd = Math.hypot(dx, dz);
      const vert = Math.abs(prop.y - (st.y + 1.0));
      if (vert > 1.75 + prop.half[1]) continue;
      const isHeld = prop.holders.length > 0;
      const reach = GRAB_RANGE + (isHeld ? 0.4 : prop.half[0] * 0.45);
      const gap = hd - prop.half[0] * 0.55;
      if (gap > reach) continue;
      if (hd > 0.6) {
        const dot = (dx * f.x + dz * f.z) / hd;
        if (dot < -0.25) continue;
      }
      const score = gap - (hd > 0.01 ? ((dx * f.x + dz * f.z) / hd) * 0.8 : 0);
      if (!best || score < best.score) best = { prop, score, dist: hd };
    }
    return best;
  }

  grab(player, now) {
    const st = player.state;
    if (st.ragdoll || st.vehicleId || st.ridingCartId) return;
    if (player.holdingId) {
      const cur = this.props.get(player.holdingId);
      if (cur && !cur.removed) {
        this.notify(player.id, 'Du hältst bereits etwas. Mit [G] ablegen oder [Rechtsklick] werfen.', 'info');
        return;
      }
      player.holdingId = null;
    }
    const found = this.findGrabTarget(player);
    if (!found) {
      this.notify(player.id, 'Kein Gegenstand in Reichweite.', 'info');
      return;
    }
    const prop = found.prop;
    if (prop.def.grabbable === false || prop.requiredHolders === 0) {
      if (prop.def.rideable) this.notify(player.id, 'Nutze [E], um auf den Wagen zu steigen.', 'info');
      else this.notify(player.id, `Zu schwer! „${prop.def.name}“ benötigt eine Maschine oder mehrere Spieler.`, 'warn');
      return;
    }
    const need = prop.requiredHolders;
    if (prop.holders.length > 0) {
      if (prop.holders.includes(player.id)) return;
      if (prop.holders.length >= need) {
        const other = this.room.players.get(prop.holders[0]);
        this.notify(player.id, `„${prop.def.name}“ wird bereits von ${other ? other.profile.username : 'einem anderen Spieler'} gehalten.`, 'warn');
        return;
      }
      // Als zweiter Träger einsteigen
      const oldAvg = averageYawOfHolders(prop, this.room.players);
      prop.holders.push(player.id);
      player.holdingId = prop.id;
      const newAvg = averageYawOfHolders(prop, this.room.players);
      prop.holdYawOffset = normalizeAngle(prop.holdYawOffset + oldAvg - newAvg);
      prop.heldMode = prop.holders.length >= need ? 'carry' : 'drag';
      markContributorForProp(this.room, prop, player.id);
      if (prop.heldMode === 'carry') this.notify(player.id, `Gemeinsam tragen: „${prop.def.name}“!`, 'success');
      else this.notify(player.id, 'Jetzt gemeinsam ziehen – ein weiterer Träger hilft.', 'info');
      this.pushFx({ t: 'grab', id: prop.id, pid: player.id, x: prop.x, y: prop.y, z: prop.z });
      st.grabbingUntil = now + 260;
      return;
    }
    // Erster Träger
    this._syncPropFromBody(prop);
    prop.holders = [player.id];
    player.holdingId = prop.id;
    prop.holdYawOffset = normalizeAngle(prop.yaw - st.yaw);
    prop.heldMode = need === 1 ? 'carry' : 'drag';
    prop.holdVx = 0; prop.holdVz = 0;
    this._setPropKinematic(prop);
    markContributorForProp(this.room, prop, player.id);
    if (need > 1) {
      this.notify(player.id, `„${prop.def.name}“ ist schwer (${Math.round(prop.mass)} kg). Ziehen ist langsam – ein zweiter Spieler kann mit [Linksklick] mit anfassen!`, 'info');
    }
    this.pushFx({ t: 'grab', id: prop.id, pid: player.id, x: prop.x, y: prop.y, z: prop.z });
    st.grabbingUntil = now + 260;
  }

  rotateHeld(player, now) {
    const prop = this.props.get(player.holdingId);
    if (!prop || prop.removed) return;
    if (now - (player.lastRotateAt || 0) < 110) return;
    player.lastRotateAt = now;
    prop.holdYawOffset = normalizeAngle((prop.holdYawOffset || 0) + Math.PI / 4);
    this.pushFx({ t: 'rotate', id: prop.id, x: prop.x, y: prop.y, z: prop.z });
  }

  _removeHolder(prop, playerId) {
    const idx = prop.holders.indexOf(playerId);
    if (idx < 0) return;
    const oldAvg = averageYawOfHolders(prop, this.room.players);
    prop.holders.splice(idx, 1);
    const pl = this.room.players.get(playerId);
    if (pl && pl.holdingId === prop.id) pl.holdingId = null;
    if (prop.holders.length > 0) {
      const newAvg = averageYawOfHolders(prop, this.room.players);
      prop.holdYawOffset = normalizeAngle((prop.holdYawOffset || 0) + oldAvg - newAvg);
      prop.heldMode = prop.holders.length >= prop.requiredHolders ? 'carry' : 'drag';
    }
  }

  _finishHolding(prop, vel = { x: 0, y: 0, z: 0 }, opts = {}) {
    prop.holders = [];
    prop.heldMode = null;
    prop.holdYawOffset = 0;
    prop.holdVx = 0; prop.holdVz = 0;
    prop.body.setTranslation({ x: prop.x, y: prop.y, z: prop.z }, true);
    prop.body.setRotation({ x: prop.qx, y: prop.qy, z: prop.qz, w: prop.qw }, true);
    this._setPropDynamic(prop, vel.x, vel.y, vel.z, opts.angular || null);
    if (opts.ccd && prop.collider) { try { prop.body.enableCcd(true); } catch { /* egal */ } }
    prop.body.wakeUp();
  }

  /** Entfernt einen Spieler aus dem Halten (z. B. Ablegen, Werfen, Ragdoll, Fahrzeug). */
  releaseFromProp(playerId, prop, { mode = 'drop', now = Date.now() } = {}) {
    if (!prop) return;
    const player = this.room.players.get(playerId);
    const wasHolder = prop.holders.includes(playerId);
    // Bei gemeinsamem Werfen werden alle Träger gelöst; werfen kann nur ein einzelner leichter Träger.
    const throwAll = mode === 'throw' && prop.holders.length > 1;
    if (throwAll) {
      for (const pid of [...prop.holders]) {
        const p = this.room.players.get(pid);
        this._removeHolder(prop, pid);
        if (p) p.state.throwingUntil = now + 380;
      }
      this.pushFx({ t: 'drop', id: prop.id, x: prop.x, y: prop.y, z: prop.z });
      this._finishHolding(prop, { x: 0, y: 0.1, z: 0 });
      return;
    }
    this._removeHolder(prop, playerId);
    if (prop.holders.length > 0) {
      this.pushFx({ t: 'drop', id: prop.id, x: prop.x, y: prop.y, z: prop.z, soft: true });
      return;
    }
    // Letzter Träger -> Körper wieder dynamisch machen
    if (mode === 'throw' && wasHolder && player) {
      const st = player.state;
      const f = yawForward(st.yaw);
      const speed = clamp(11.6 - prop.mass * 0.38, 6.2, 11.6);
      const vel = { x: f.x * speed + st.vx * 0.4, y: 2.35 + speed * 0.13, z: f.z * speed + st.vz * 0.4 };
      prop.thrownBy = playerId;
      prop.thrownAt = now;
      this._finishHolding(prop, vel, { ccd: true, angular: { x: rand(-2.5, 2.5), y: rand(-1.5, 1.5), z: rand(-2.5, 2.5) } });
      st.throwingUntil = now + 420;
      this.addStat(player, 'itemsThrown', 1);
      this.pushFx({ t: 'throw', id: prop.id, pid: playerId, x: prop.x, y: prop.y, z: prop.z });
    } else if (player) {
      const st = player.state;
      const f = yawForward(st.yaw);
      this._finishHolding(prop, { x: f.x * 0.5 + st.vx * 0.5, y: 0.15, z: f.z * 0.5 + st.vz * 0.5 });
      this.pushFx({ t: 'drop', id: prop.id, x: prop.x, y: prop.y, z: prop.z });
    } else {
      this._finishHolding(prop, { x: 0, y: 0, z: 0 });
    }
  }

  dropHeld(player, now) {
    const prop = this.props.get(player.holdingId);
    if (!prop) { player.holdingId = null; return; }
    this.releaseFromProp(player.id, prop, { mode: 'drop', now });
  }

  throwHeld(player, now) {
    const prop = this.props.get(player.holdingId);
    if (!prop) { player.holdingId = null; return; }
    if (now - (player.lastThrowAt || 0) < THROW_COOLDOWN_MS) return;
    player.lastThrowAt = now;
    if (prop.holders.length > 1 || prop.requiredHolders > 1 || prop.mass > SINGLE_CARRY_MAX_MASS) {
      this.releaseFromProp(player.id, prop, { mode: 'drop', now });
      this.notify(player.id, `„${prop.def.name}“ ist zu schwer zum Werfen – abgelegt.`, 'info');
      player.state.throwingUntil = 0;
      return;
    }
    this.releaseFromProp(player.id, prop, { mode: 'throw', now });
  }

  /** Löst alle Halteverbindungen eines Spielers (Verlassen, Ragdoll, Fahrzeug). */
  releaseAllHeldByPlayer(player, now) {
    if (!player) return;
    const prop = this.props.get(player.holdingId);
    if (prop) this.releaseFromProp(player.id, prop, { mode: 'drop', now });
    player.holdingId = null;
  }

  /** Wird pro festem Schritt aufgerufen: bewegt gehaltene Gegenstände konsistent zur Physik. */
  _updateHeldProps(now, dt) {
    for (const prop of this.props.values()) {
      if (prop.removed || prop.holders.length === 0) continue;
      // Träger bereinigen
      for (const pid of [...prop.holders]) {
        const p = this.room.players.get(pid);
        if (!p || !p.connected || p.holdingId !== prop.id || p.state.ragdoll) {
          this._removeHolder(prop, pid);
          if (p && p.holdingId === prop.id) p.holdingId = null;
        }
      }
      if (prop.holders.length === 0) {
        const v = prop.body ? prop.body.linvel() : { x: 0, y: 0, z: 0 };
        this._finishHolding(prop, { x: v.x || 0, y: v.y || 0, z: v.z || 0 });
        continue;
      }
      const need = prop.requiredHolders || 1;
      const mode = prop.holders.length >= need ? 'carry' : 'drag';
      prop.heldMode = mode;
      const avgYaw = averageYawOfHolders(prop, this.room.players);
      let desX = 0, desZ = 0, sumY = 0, n = 0, maxHolderY = 0;
      const reach = mode === 'carry' ? 1.12 : 1.25;
      for (const pid of prop.holders) {
        const p = this.room.players.get(pid);
        if (!p) continue;
        const f = yawForward(p.state.yaw);
        desX += p.state.x + f.x * reach; desZ += p.state.z + f.z * reach;
        sumY += p.state.y; maxHolderY = Math.max(maxHolderY, p.state.y); n++;
      }
      if (n === 0) continue;
      desX /= n; desZ /= n;
      const avgFeetY = sumY / n;
      const propYaw = normalizeAngle(avgYaw + (prop.holdYawOffset || 0));
      const hx = Math.max(0.16, prop.half[0] * 0.94), hz = Math.max(0.16, prop.half[2] * 0.94), hy = prop.half[1];
      const floorAtTarget = getFloorHeight(desX, desZ, avgFeetY + 0.5, this.elevator.y, this.layout);
      let desY = mode === 'carry'
        ? Math.max(avgFeetY + 1.0, floorAtTarget + hy + 0.05)
        : floorAtTarget + hy + 0.035;
      if (mode === 'carry') desY = Math.min(desY, avgFeetY + 1.48);
      const maxSpeed = mode === 'carry' ? 2.95 : 1.45;
      const ddx = desX - prop.x, ddz = desZ - prop.z;
      const dist = Math.hypot(ddx, ddz);
      const step = Math.min(dist, maxSpeed * dt);
      let tx = prop.x, tz = prop.z, ty = prop.y;
      if (dist > 0.015) {
        const ux = ddx / dist, uz = ddz / dist;
        tx = prop.x + ux * step; tz = prop.z + uz * step;
        // Vertikal sanft folgen
        ty = prop.y + clamp(desY - prop.y, -6 * dt, 6 * dt);
        const ok = this._tryMoveHeld(prop, tx, tz, ty, propYaw, hy, mode, now);
        if (!ok) {
          const okX = this._tryMoveHeld(prop, tx, prop.z, ty, propYaw, hy, mode, now, true);
          if (okX) { tx = tx; tz = prop.z; }
          else {
            const okZ = this._tryMoveHeld(prop, prop.x, tz, ty, propYaw, hy, mode, now, true);
            if (okZ) { tx = prop.x; tz = tz; } else { tx = prop.x; tz = prop.z; }
          }
        }
      } else {
        ty = prop.y + clamp(desY - prop.y, -6 * dt, 6 * dt);
        if (Math.abs(ty - prop.y) > 0.0005 && !this._tryMoveHeld(prop, prop.x, prop.z, ty, propYaw, hy, mode, now, true)) {
          ty = prop.y;
        }
      }
      prop.x = tx; prop.z = tz; prop.y = ty;
      const q = quatFromYaw(propYaw);
      prop.qx = q.x; prop.qy = q.y; prop.qz = q.z; prop.qw = q.w; prop.yaw = propYaw;
      prop.body.setNextKinematicTranslation({ x: prop.x, y: prop.y, z: prop.z });
      prop.body.setNextKinematicRotation(q);
    }
  }

  /** Prüft, ob ein gehaltener Gegenstand an die Zielposition bewegt werden darf. */
  _tryMoveHeld(prop, tx, tz, ty, propYaw, hy, mode, now, axisOnly = false) {
    const hx = Math.max(0.16, prop.half[0] * 0.94), hz = Math.max(0.16, prop.half[2] * 0.94);
    const y0 = ty - hy + 0.03, y1 = ty + hy - 0.03;
    const colliders = this._stepColliders || this._activeColliders();
    if (obbCollidesWorld(tx, tz, hx, hz, propYaw, y0, y1, colliders, 0.01)) return false;
    // Fahrzeuge
    for (const v of this.vehicles.values()) {
      const d = v.def;
      if (y0 > d.height || y1 < -0.1) continue;
      // Van: offener Laderaum darf von außen befüllt/entladen werden
      let allowVanCargo = false;
      if (v.type === 'van') {
        const loc = worldToVehicleLocal(v.x, v.z, v.yaw, tx, tz);
        if (Math.abs(loc.x) <= VAN_CARGO.x2 - 0.1 && loc.z >= VAN_CARGO.z1 - 0.1 && loc.z <= VAN_CARGO.z2 + 0.25 && ty + hy <= VAN_CARGO.yTop - 0.05) {
          if (v.doorsOpen > 0.35) allowVanCargo = true;
        }
      }
      if (allowVanCargo) {
        // Nur die Kabine/Wände blockieren, nicht die offene Ladeöffnung
        const loc = worldToVehicleLocal(v.x, v.z, v.yaw, tx, tz);
        if (loc.z < VAN_CARGO.z1 - 0.15 && obbVsObb(tx, tz, hx, hz, propYaw, v.x, v.z, d.halfX, d.halfZ, v.yaw)) return false;
        continue;
      }
      if (obbVsObb(tx, tz, hx, hz, propYaw, v.x, v.z, d.halfX, d.halfZ, v.yaw)) return false;
    }
    // Andere Spieler (nicht die Träger)
    for (const other of this.room.players.values()) {
      if (!other.connected || other.state.ragdoll || other.state.vehicleId || other.state.ridingCartId) continue;
      if (prop.holders.includes(other.id)) continue;
      if (Math.abs(other.state.y - (ty - hy - 0.9)) > 2.0) continue;
      if (circleOverlapsObb(other.state.x, other.state.z, PLAYER_RADIUS + 0.02, tx, tz, hx, hz, propYaw)) return false;
    }
    return true;
  }

  // ============================================================ Schubsen / Emotes

  shove(player, now) {
    const st = player.state;
    if (st.ragdoll || st.vehicleId || st.ridingCartId) return;
    if (this.room.settings && this.room.settings.sabotageEnabled === false) {
      this.notify(player.id, 'Das Sabotage-System ist in dieser Lobby deaktiviert.', 'warn');
      return;
    }
    const cd = SHOVE_COOLDOWN_MS - (now - (st.lastShoveAt || 0));
    if (cd > 0) {
      this.notify(player.id, `Schubsen ist noch ${Math.ceil(cd / 1000)} s auf Abklingzeit.`, 'info');
      return;
    }
    const f = yawForward(st.yaw);
    let target = null, bestScore = Infinity;
    for (const other of this.room.players.values()) {
      if (other.id === player.id || !other.connected) continue;
      const os = other.state;
      if (os.ragdoll || os.vehicleId || os.ridingCartId) continue;
      if (Math.abs(os.y - st.y) > 1.6) continue;
      const dx = os.x - st.x, dz = os.z - st.z;
      const d = Math.hypot(dx, dz);
      if (d > (this.layout.interact?.shoveRange || INTERACT_RULES.shoveRange)) continue;
      const dot = d > 0.01 ? (dx * f.x + dz * f.z) / d : 1;
      if (dot < 0.15) continue;
      const score = d - dot;
      if (score < bestScore) { bestScore = score; target = other; }
    }
    if (!target) {
      this.notify(player.id, 'Niemand in Reichweite zum Schubsen.', 'info');
      return;
    }
    if ((target.state.immuneUntil || 0) > now) {
      this.notify(player.id, `${target.profile.username} ist noch benommen – warte einen Moment.`, 'info');
      return;
    }
    st.lastShoveAt = now;
    st.shovingUntil = now + 350;
    const dir = yawForward(st.yaw);
    this.triggerRagdoll(target, { x: dir.x * 5.2, y: 2.6, z: dir.z * 5.2 }, now, { cause: 'shove', by: player.id });
    this.addStat(player, 'playersShoved', 1);
    this.pushFx({ t: 'shove', pid: player.id, target: target.id, x: st.x, y: st.y, z: st.z });
  }

  emote(player, emote, now) {
    if (!EMOTE_IDS.includes(emote)) return;
    const st = player.state;
    if (st.ragdoll || st.vehicleId || st.ridingCartId) return;
    if (now - (st.lastEmoteAt || 0) < 350) return;
    st.lastEmoteAt = now;
    st.emote = emote;
    st.emoteUntil = now + 2600;
    this.pushFx({ t: 'emote', pid: player.id, emote });
  }

  // ============================================================ Ragdoll-System

  triggerRagdoll(player, vel, now, opts = {}) {
    const st = player.state;
    if (!player.connected) return false;
    const existing = this.ragdolls.get(player.id);
    if (existing && st.ragdoll) {
      const b = existing.body;
      b.applyImpulse({ x: vel.x * 45, y: vel.y * 30, z: vel.z * 45 }, true);
      return true;
    }
    if ((st.immuneUntil || 0) > now && !opts.ignoreImmunity) return false;
    if (st.vehicleId) this.exitVehicle(player, now, { silent: true });
    if (st.ridingCartId) this.dismountCart(player, now, true);
    this.releaseAllHeldByPlayer(player, now);

    const cx = st.x, cy = st.y + 0.9, cz = st.z;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(cx, cy, cz)
      .setLinearDamping(0.32)
      .setAngularDamping(0.75)
      .setCanSleep(true)
      .setCcdEnabled(true);
    const body = this.world.createRigidBody(bodyDesc);
    const cdesc = RAPIER.ColliderDesc.capsule(0.42, 0.3)
      .setMass(76)
      .setFriction(0.68)
      .setRestitution(0.08);
    const collider = this.world.createCollider(cdesc, body);
    this.colliderMap.set(collider.handle, { type: 'ragdoll', id: player.id });
    body.setLinvel({ x: vel.x, y: vel.y, z: vel.z }, true);
    body.setAngvel({ x: rand(-3.2, 3.2), y: rand(-2, 2), z: rand(-3.2, 3.2) }, true);
    this.ragdolls.set(player.id, { body, collider, startedAt: now });
    st.ragdoll = true;
    st.ragdollStartedAt = now;
    st.ragdollUntil = now + 1850;
    st.ragdollCause = opts.cause || 'impact';
    st.x = cx; st.y = cy; st.z = cz;
    st.vx = 0; st.vy = 0; st.vz = 0; st.grounded = false;
    st.pushingUntil = 0;
    this.addStat(player, 'timesRagdolled', 1);
    this.pushFx({ t: 'ragdoll', pid: player.id, x: cx, y: cy, z: cz, cause: opts.cause || 'impact' });
    return true;
  }

  _recoverFromRagdoll(player, entry, now, forceSafe = false) {
    const st = player.state;
    const t = entry.body.translation();
    let x = t.x, z = t.z;
    const bodyY = t.y;
    // Sicherer Aufstehplatz
    let ground = getGroundBelow(x, z, bodyY + 0.4, this.elevator.y, this.layout);
    if (ground < -0.5 && (this.layout.holeFallback === undefined)) ground = 0;
    const colliders = this._activeColliders();
    let res = resolveCircle(x, z, PLAYER_RADIUS + 0.04, ground + 0.05, colliders);
    let ok = !obbCollidesWorld(res.x, res.z, 0.02, 0.02, 0, ground + 0.1, ground + 1.5, colliders, 0.1);
    // Nicht in Fahrzeugen aufstehen
    for (const v of this.vehicles.values()) {
      if (circleOverlapsObb(res.x, res.z, PLAYER_RADIUS + 0.15, v.x, v.z, v.def.halfX, v.def.halfZ, v.yaw) && Math.abs(ground) < 2) { ok = false; break; }
    }
    const spawn = this.layout.spawn || MAP.spawn;
    let spawnY = 0;
    if (!ok || forceSafe) {
      res = resolveCircle(spawn.x, spawn.z, PLAYER_RADIUS + 0.04, spawnY + 0.05, colliders);
      ground = spawnY;
    }
    const b = this.layout.bounds || { x1: -36, x2: 36, z1: -24, z2: 49 };
    const outOfBounds = res.x < b.x1 - 0.5 || res.x > b.x2 + 0.5 || res.z < b.z1 - 0.5 || res.z > b.z2 + 0.5 || ground < -5.5;
    if (outOfBounds) {
      res = { x: spawn.x, z: spawn.z }; ground = spawnY;
    }
    st.x = res.x; st.z = res.z; st.y = ground;
    st.vx = st.vy = st.vz = 0;
    st.grounded = true;
    st.jumpLock = true;
    st.ragdoll = false;
    st.ragdollUntil = 0;
    st.immuneUntil = now + RAGDOLL_IMMUNITY_MS;
    try { this.world.removeRigidBody(entry.body); } catch { /* egal */ }
    this.colliderMap.delete(entry.collider.handle);
    this.ragdolls.delete(player.id);
    this.pushFx({ t: 'getup', pid: player.id, x: st.x, y: st.y, z: st.z });
  }

  _updateRagdolls(now) {
    for (const [pid, entry] of [...this.ragdolls.entries()]) {
      const player = this.room.players.get(pid);
      if (!player || !player.connected) {
        try { this.world.removeRigidBody(entry.body); } catch { /* egal */ }
        this.colliderMap.delete(entry.collider.handle);
        this.ragdolls.delete(pid);
        continue;
      }
      const st = player.state;
      const t = entry.body.translation();
      const q = entry.body.rotation();
      const v = entry.body.linvel();
      st.x = t.x; st.y = t.y; st.z = t.z;
      st.rqx = q.x; st.rqy = q.y; st.rqz = q.z; st.rqw = q.w;
      st.vx = v.x; st.vy = v.y; st.vz = v.z;
      const elapsed = now - entry.startedAt;
      const speed = Math.hypot(v.x, v.y, v.z);
      const out = t.y < -1.5 || t.x < -40 || t.x > 40 || t.z < -28 || t.z > 55;
      if (out || (elapsed > 950 && (now >= (st.ragdollUntil || 0) || (elapsed > 1250 && speed < 0.55)))) {
        this._recoverFromRagdoll(player, entry, now, out);
      }
    }
  }

  // ============================================================ Fahrzeuge & Kontext

  _findNearestVehicle(player) {
    const st = player.state;
    let best = null;
    for (const v of this.vehicles.values()) {
      const d = v.def;
      const loc = worldToVehicleLocal(v.x, v.z, v.yaw, st.x, st.z);
      const cx = clamp(loc.x, -d.halfX, d.halfX), cz = clamp(loc.z, -d.halfZ, d.halfZ);
      const dist = Math.hypot(loc.x - cx, loc.z - cz);
      if (dist <= 2.0) {
        if (!best || dist < best.dist) best = { vehicle: v, dist };
      }
    }
    return best;
  }

  enterVehicle(player, now) {
    const st = player.state;
    if (st.ragdoll) return;
    if (st.vehicleId) { this.exitVehicle(player, now); return; }
    if (st.ridingCartId) this.dismountCart(player, now, true);
    if (player.holdingId) {
      this.notify(player.id, 'Hände voll! Lege den Gegenstand mit [G] ab, bevor du einsteigst.', 'warn');
      return;
    }
    const found = this._findNearestVehicle(player);
    if (!found) {
      this.notify(player.id, 'Kein Fahrzeug in der Nähe.', 'info');
      return;
    }
    const veh = found.vehicle;
    if (veh.driverId) {
      const other = this.room.players.get(veh.driverId);
      this.notify(player.id, `${veh.def.name} wird bereits von ${other ? other.profile.username : 'jemandem'} gefahren.`, 'warn');
      return;
    }
    veh.driverId = player.id;
    veh.speed = 0; veh.steer = 0;
    st.vehicleId = veh.id;
    st.ragdoll = false;
    st.emote = null; st.emoteUntil = 0;
    this._syncDriverSeat(player, veh);
    this.addStat(player, 'vehiclesEntered', 1);
    this.pushFx({ t: 'vehicle', action: 'enter', vid: veh.id, pid: player.id, x: veh.x, y: 0, z: veh.z });
    this.notify(player.id, `${veh.def.name} gestartet: [W/S] fahren, [A/D] lenken, [Leertaste] bremsen, [F] aussteigen.`, 'info');
  }

  _syncDriverSeat(player, veh) {
    const st = player.state;
    const seat = veh.def.seat;
    const w = vehicleLocalToWorld(veh.x, veh.z, veh.yaw, seat[0], seat[2]);
    st.x = w.x; st.z = w.z; st.y = 0;
    st.yaw = veh.yaw;
    st.vx = 0; st.vy = 0; st.vz = 0; st.grounded = true;
  }

  exitVehicle(player, now, opts = {}) {
    const st = player.state;
    if (!st.vehicleId) return;
    const veh = this.vehicles.get(st.vehicleId);
    st.vehicleId = null;
    if (!veh) return;
    if (veh.driverId === player.id) veh.driverId = null;
    veh.speed = 0; veh.steer = 0;
    const def = veh.def;
    const offsets = [def.exit, [-def.halfX - 0.75, 0, 0.1], [def.halfX + 0.75, 0, 0.1], [0, 0, def.halfZ + 1.0], [0, 0, -def.halfZ - 0.9]];
    const colliders = this._activeColliders();
    let placed = null;
    for (const off of offsets) {
      const w = vehicleLocalToWorld(veh.x, veh.z, veh.yaw, off[0], off[2]);
      const ground = getFloorHeight(w.x, w.z, 0.5, this.elevator.y, this.layout);
      if (ground > 0.5) continue;
      const res = resolveCircle(w.x, w.z, PLAYER_RADIUS + 0.03, ground + 0.05, colliders);
      if (obbCollidesWorld(res.x, res.z, 0.02, 0.02, 0, ground + 0.1, ground + 1.6, colliders, 0.08)) continue;
      let hitVeh = false;
      for (const v of this.vehicles.values()) {
        if (circleOverlapsObb(res.x, res.z, PLAYER_RADIUS + 0.05, v.x, v.z, v.def.halfX, v.def.halfZ, v.yaw)) { hitVeh = true; break; }
      }
      if (hitVeh) continue;
      placed = { x: res.x, z: res.z, y: ground };
      break;
    }
    if (!placed) placed = { x: veh.x, z: veh.z, y: 0 };
    st.x = placed.x; st.z = placed.z; st.y = placed.y;
    st.vx = st.vy = st.vz = 0;
    st.grounded = true;
    if (!opts.silent) this.pushFx({ t: 'vehicle', action: 'exit', vid: veh.id, pid: player.id, x: veh.x, y: 0, z: veh.z });
  }

  interact(player, now) {
    const st = player.state;
    if (st.ragdoll) return;
    // Als Fahrer: Van-Heckklappen fernbedienen (nur im Stand)
    if (st.vehicleId) {
      const veh = this.vehicles.get(st.vehicleId);
      if (veh && veh.type === 'van' && Math.abs(veh.speed) < 0.5) {
        veh.doorsTarget = veh.doorsTarget > 0.5 ? 0 : 1;
        this.pushFx({ t: 'doors', vid: veh.id, open: veh.doorsTarget > 0.5, x: veh.x, y: 0.6, z: veh.z });
        this.notify(player.id, `Heckklappen werden ${veh.doorsTarget > 0.5 ? 'geöffnet' : 'geschlossen'} …`, 'info');
      }
      return;
    }
    if (st.ridingCartId) { this.dismountCart(player, now); return; }

    const candidates = [];
    // 1) Aufzug
    const elevPanel = { x: -2.0, z: 7.5 };
    const dElev = Math.hypot(st.x - elevPanel.x, st.z - elevPanel.z);
    const insideDeck = isInsideShaftDeck(st.x, st.z);
    if (insideDeck || (dElev <= INTERACT_RULES.elevatorCallRange && !player.holdingId)) {
      candidates.push({ kind: 'elevator', dist: insideDeck ? 0 : dElev });
    }
    // 2) Van-Heckklappen
    for (const v of this.vehicles.values()) {
      if (v.type !== 'van') continue;
      const loc = worldToVehicleLocal(v.x, v.z, v.yaw, st.x, st.z);
      if (loc.z > 1.2 && Math.abs(loc.x) < 2.0) {
        const dist = Math.hypot(loc.x, loc.z - 2.4);
        if (dist <= 2.3) { candidates.push({ kind: 'vanDoors', vehicle: v, dist: dist + 0.1 }); break; }
      }
    }
    // 3) Wagen (Einkaufs-/Transportwagen)
    if (!player.holdingId) {
      for (const prop of this.props.values()) {
        if (prop.removed || !prop.def.rideable) continue;
        if (prop.holders.length > 0 || prop.liftedBy) continue;
        const d = Math.hypot(prop.x - st.x, prop.z - st.z);
        if (d <= 2.3 && Math.abs(prop.y - prop.half[1] - st.y) < 1.4) candidates.push({ kind: 'cart', prop, dist: d + 0.25 });
      }
    }
    if (candidates.length === 0) {
      if (player.holdingId) this.notify(player.id, 'Hände voll – nutze [G] zum Ablegen.', 'info');
      return;
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const c = candidates[0];
    if (c.kind === 'elevator') {
      if (now < this.elevator.disabledUntil) {
        this.notify(player.id, `Der Aufzug ist außer Betrieb (noch ${Math.ceil((this.elevator.disabledUntil - now) / 1000)} s).`, 'warn');
        return;
      }
      let target;
      if (insideDeck) {
        const cur = this.elevator.y;
        target = Math.abs(cur - MAP.elevator.topY) < 0.3 ? MAP.elevator.bottomY : MAP.elevator.topY;
      } else {
        target = st.y >= 2 ? MAP.elevator.topY : MAP.elevator.bottomY;
      }
      if (Math.abs(this.elevator.y - target) < 0.03 && Math.abs(this.elevator.target - target) < 0.03) {
        target = target > 2 ? MAP.elevator.bottomY : MAP.elevator.topY;
      }
      this.elevator.target = target;
      this.elevator.moveStartAt = now;
      this.pushFx({ t: 'elevator', action: 'call', target, x: 1.0, y: this.elevator.y, z: 7.5 });
      this.notify(player.id, `Aufzug fährt ${target >= 2 ? 'nach oben' : 'nach unten'}.`, 'info');
      return;
    }
    if (c.kind === 'vanDoors') {
      const v = c.vehicle;
      if (Math.abs(v.speed) > 0.4) { this.notify(player.id, 'Der Lieferwagen muss stehen, um die Türen zu öffnen.', 'warn'); return; }
      v.doorsTarget = v.doorsTarget > 0.5 ? 0 : 1;
      this.pushFx({ t: 'doors', vid: v.id, open: v.doorsTarget > 0.5, x: v.x, y: 0.6, z: v.z });
      this.notify(player.id, `Heckklappen werden ${v.doorsTarget > 0.5 ? 'geöffnet' : 'geschlossen'} …`, 'info');
      return;
    }
    if (c.kind === 'cart') {
      this.mountCart(player, c.prop, now);
    }
  }

  // ============================================================ Fahrzeugphysik

  _stackKinematicsAt(veh, x, z, yaw) {
    const def = veh.def;
    const tiltQ = quatX(veh.tilt || 0);
    const pivot = { x: 0, y: 0.15, z: def.mastZ };
    const rel = { x: 0, y: (veh.fork || 0) + 0.135 - pivot.y, z: def.forkCenterZ - pivot.z };
    const rot = quatRotate(tiltQ, rel);
    const lx = pivot.x + rot.x, ly = pivot.y + rot.y, lz = pivot.z + rot.z;
    const w = localToWorld2D(lx, lz, x, z, yaw);
    return {
      x: w.x, y: Math.max(0.07, ly), z: w.z,
      q: quatMul(quatFromYaw(yaw), tiltQ), yaw,
    };
  }

  _vehicleBlocked(veh, nx, nz, nyaw) {
    const def = veh.def;
    const colliders = this._stepColliders || getCollidersWithElevator(this.elevator.y);
    // Förderbänder, Tische usw. blockieren; Aufzugstürblocker liegen auf y 0..2.6 und blockieren nur im Schachtbereich.
    for (const c of colliders) {
      if (c.tag === 'elevator-door' && (veh.x > 0 || veh.x < -6)) continue;
      if (c.y1 <= 0.1 || c.y0 >= def.height) continue;
      if (obbOverlapsAabb(nx, nz, def.halfX + 0.01, def.halfZ + 0.01, nyaw, c)) return true;
    }
    if (veh.heldStack) {
      const sp = this._stackKinematicsAt(veh, nx, nz, nyaw);
      if (obbCollidesWorld(sp.x, sp.z, 0.62, 0.52, nyaw, sp.y - 0.16, sp.y + 1.0, colliders, 0)) return true;
    }
    return false;
  }

  _attachStack(veh, pallet, now) {
    if (veh.heldStack) return;
    this._syncPropFromBody(pallet);
    const pQ = { x: pallet.qx, y: pallet.qy, z: pallet.qz, w: pallet.qw };
    const pYaw = yawFromQuat(pQ);
    const items = [{ prop: pallet, off: { x: 0, y: 0, z: 0 }, qLocal: { x: 0, y: 0, z: 0, w: 1 } }];
    const invQ = quatConj(pQ);
    for (const p of this.props.values()) {
      if (p.removed || p.id === pallet.id || p.holders.length || p.liftedBy || p.def.rideable) continue;
      if (p.kind === 'pallet') continue;
      if (p.y <= pallet.y + 0.02 || p.y - pallet.y > 2.0) continue;
      const rel = worldToLocal2D(p.x, p.z, pallet.x, pallet.z, pYaw);
      if (Math.abs(rel.x) > pallet.half[0] + 0.12 || Math.abs(rel.z) > pallet.half[2] + 0.22) continue;
      const q = { x: p.qx, y: p.qy, z: p.qz, w: p.qw };
      items.push({ prop: p, off: { x: rel.x, y: p.y - pallet.y, z: rel.z }, qLocal: quatMul(invQ, q) });
      if (items.length >= 12) break;
    }
    this._setPropKinematic(pallet);
    const ids = [];
    for (const it of items) {
      it.prop.liftedBy = veh.id;
      it.prop.liftOffset = it.off;
      it.prop.liftQuatLocal = it.qLocal;
      if (it.prop.id !== pallet.id) this._setPropKinematic(it.prop);
      ids.push(it.prop.id);
      if (veh.driverId) markContributorForProp(this.room, it.prop, veh.driverId);
    }
    veh.heldStack = { palletId: pallet.id, ids };
    this.pushFx({ t: 'attach', vid: veh.id, id: pallet.id, x: pallet.x, y: pallet.y, z: pallet.z });
  }

  _detachStack(veh, { silent = false } = {}) {
    const stack = veh.heldStack;
    if (!stack) return;
    veh.heldStack = null;
    const f = yawForward(veh.yaw);
    const vx = f.x * veh.speed * 0.3, vz = f.z * veh.speed * 0.3;
    for (const id of stack.ids) {
      const p = this.props.get(id);
      if (!p) continue;
      p.liftedBy = null; p.liftOffset = null; p.liftQuatLocal = null;
      p.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
      p.body.setRotation({ x: p.qx, y: p.qy, z: p.qz, w: p.qw }, true);
      this._setPropDynamic(p, vx, 0, vz);
      p.body.wakeUp();
    }
    if (!silent) this.pushFx({ t: 'detach', vid: veh.id, x: veh.x, y: veh.fork, z: veh.z });
  }

  _detachFromStack(veh, propId, silent = true) {
    if (!veh || !veh.heldStack) return;
    veh.heldStack.ids = veh.heldStack.ids.filter((id) => id !== propId);
    if (veh.heldStack.palletId === propId || veh.heldStack.ids.length === 0) veh.heldStack = null;
  }

  _updateStack(veh) {
    const stack = veh.heldStack;
    if (!stack) return;
    const pallet = this.props.get(stack.palletId);
    if (!pallet) { veh.heldStack = null; return; }
    const pose = this._stackKinematicsAt(veh, veh.x, veh.z, veh.yaw);
    const Q = pose.q;
    for (const id of stack.ids) {
      const p = this.props.get(id);
      if (!p) continue;
      if (id === stack.palletId) {
        p.x = pose.x; p.y = pose.y; p.z = pose.z;
        p.qx = Q.x; p.qy = Q.y; p.qz = Q.z; p.qw = Q.w; p.yaw = pose.yaw;
      } else {
        const off = p.liftOffset || { x: 0, y: 0, z: 0 };
        const rot = quatRotate(Q, off);
        p.x = pose.x + rot.x; p.y = pose.y + rot.y; p.z = pose.z + rot.z;
        const q = quatMul(Q, p.liftQuatLocal || { x: 0, y: 0, z: 0, w: 1 });
        p.qx = q.x; p.qy = q.y; p.qz = q.z; p.qw = q.w; p.yaw = yawFromQuat(q);
      }
      p.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
      p.body.setNextKinematicRotation({ x: p.qx, y: p.qy, z: p.qz, w: p.qw });
    }
    veh.forkCollider?.setEnabled(false);
  }

  _updateVehicles(now, dt) {
    for (const veh of this.vehicles.values()) {
      const def = veh.def;
      const driver = veh.driverId ? this.room.players.get(veh.driverId) : null;
      const input = driver && driver.connected ? (driver.input || {}) : null;
      const isLift = veh.type === 'forklift' || veh.type === 'palletjack';

      // Türen
      if (veh.type === 'van') {
        if (veh.doorsOpen < veh.doorsTarget) veh.doorsOpen = Math.min(veh.doorsTarget, veh.doorsOpen + 1.9 * dt);
        else if (veh.doorsOpen > veh.doorsTarget) veh.doorsOpen = Math.max(veh.doorsTarget, veh.doorsOpen - 1.9 * dt);
      }
      // Gabel & Neigung
      if (isLift) {
        if (input) {
          const up = input.forkUp && !input.forkDown;
          const down = input.forkDown && !input.forkUp;
          if (up) veh.fork = Math.min(def.forkMax, veh.fork + (veh.type === 'forklift' ? 0.95 : 0.36) * dt);
          if (down) veh.fork = Math.max(0, veh.fork - (veh.type === 'forklift' ? 1.05 : 0.42) * dt);
          if (def.tiltMax > 0) {
            if (input.tilt) veh.tilt = Math.min(def.tiltMax, veh.tilt + 0.38 * dt);
            else veh.tilt = Math.max(0, veh.tilt - 0.5 * dt);
          }
        } else if (def.tiltMax > 0) {
          veh.tilt = Math.max(0, veh.tilt - 0.5 * dt);
        }
      }

      // Antrieb
      const throttle = input ? clamp(input.throttle || 0, -1, 1) : 0;
      const brake = input ? !!input.brake : false;
      const steerIn = input ? clamp(input.steer || 0, -1, 1) : 0;
      veh.steer += (steerIn - veh.steer) * Math.min(1, dt * 8);
      if (!driver) {
        const dec = def.brake * 0.8 * dt;
        veh.speed = Math.abs(veh.speed) <= dec ? 0 : veh.speed - Math.sign(veh.speed) * dec;
      } else if (brake) {
        const dec = def.brake * dt;
        veh.speed = Math.abs(veh.speed) <= dec ? 0 : veh.speed - Math.sign(veh.speed) * dec;
      } else if (throttle > 0.02) {
        if (veh.speed < 0) veh.speed = Math.min(0, veh.speed + def.brake * dt);
        else veh.speed = Math.min(def.maxFwd * throttle, veh.speed + def.accel * throttle * dt);
      } else if (throttle < -0.02) {
        if (veh.speed > 0.25) veh.speed = Math.max(0, veh.speed - def.brake * dt);
        else veh.speed = Math.max(-def.maxRev * Math.abs(throttle), veh.speed - def.accel * 0.8 * Math.abs(throttle) * dt);
      } else {
        const dec = def.drag * dt;
        veh.speed = Math.abs(veh.speed) <= dec ? 0 : veh.speed - Math.sign(veh.speed) * dec;
      }
      if (veh.type === 'forklift' && veh.fork > 0.6 && Math.abs(veh.speed) > 4.2) {
        veh.speed = Math.sign(veh.speed) * 4.2; // Sicherheitsbegrenzung mit hoher Gabel
      }

      // Lenkung (geschwindigkeitsabhängig; bei Rückwärtsfahrt wie beim Auto)
      const absS = Math.abs(veh.speed);
      let nyaw = veh.yaw;
      if (absS > 0.05) {
        const turnFactor = clamp(absS / 1.6, 0, 1) * (1 - 0.24 * clamp(absS / def.maxFwd, 0, 1));
        nyaw = normalizeAngle(veh.yaw + veh.steer * def.turnRate * turnFactor * Math.sign(veh.speed) * dt);
      }
      const fNew = yawForward(nyaw);
      const nx = veh.x + fNew.x * veh.speed * dt;
      const nz = veh.z + fNew.z * veh.speed * dt;
      let hitWall = false;
      if (Math.abs(veh.speed) > 0.001 || Math.abs(nyaw - veh.yaw) > 0.0001) {
        if (!this._vehicleBlocked(veh, nx, nz, nyaw)) {
          veh.x = nx; veh.z = nz; veh.yaw = nyaw;
        } else {
          hitWall = true;
          if (!this._vehicleBlocked(veh, nx, veh.z, nyaw)) { veh.x = nx; veh.yaw = nyaw; veh.speed *= 0.72; }
          else if (!this._vehicleBlocked(veh, veh.x, nz, nyaw)) { veh.z = nz; veh.yaw = nyaw; veh.speed *= 0.72; }
          else {
            if (Math.abs(veh.speed) > 2.2) veh.speed = -veh.speed * 0.16; else veh.speed = 0;
            if (now - veh.lastImpactAt > 320) {
              veh.lastImpactAt = now;
              this.pushFx({ t: 'vehicleImpact', vid: veh.id, x: veh.x, y: 0.7, z: veh.z, strength: Math.min(1, absS / def.maxFwd + 0.2) });
            }
          }
        }
      }
      veh.wheelSpin += (veh.speed * dt) / 0.34;

      // Kinematischer Körper & Gabel-Kollider
      const bodyQ = quatFromYaw(veh.yaw);
      veh.body.setNextKinematicTranslation({ x: veh.x, y: 0, z: veh.z });
      veh.body.setNextKinematicRotation(bodyQ);
      if (veh.forkCollider) {
        const tiltQ = quatX(veh.tilt);
        const pivot = { x: 0, y: 0.15, z: def.mastZ };
        const rel = { x: 0, y: veh.fork + 0.06 - pivot.y, z: def.forkCenterZ - pivot.z };
        const rot = quatRotate(tiltQ, rel);
        veh.forkCollider.setTranslationWrtParent({ x: 0, y: pivot.y + rot.y, z: pivot.z + rot.z });
        veh.forkCollider.setRotationWrtParent(tiltQ);
        const enableFork = !veh.heldStack && veh.fork >= 0.1;
        veh.forkCollider.setEnabled(enableFork);
      }
      if (veh.rearDoorCollider) {
        veh.rearDoorCollider.setEnabled(veh.doorsOpen < 0.1);
      }

      // Gabelstapler-/Palettenheber-Last erfassen oder ablegen
      if (isLift) {
        if (!veh.heldStack && veh.fork >= 0.14 && Math.abs(veh.speed) < 2.2) {
          for (const p of this.props.values()) {
            if (p.removed || p.kind !== 'pallet' || p.liftedBy || p.holders.length) continue;
            const loc = worldToVehicleLocal(veh.x, veh.z, veh.yaw, p.x, p.z);
            if (Math.abs(loc.x) > 0.55) continue;
            if (Math.abs(loc.z - def.forkCenterZ) > 0.62) continue;
            this._syncPropFromBody(p);
            const bottom = p.y - p.half[1];
            if (bottom < veh.fork - 0.3 || bottom > veh.fork + 0.3) continue;
            this._attachStack(veh, p, now);
            break;
          }
        }
        if (veh.heldStack) {
          const detachFork = veh.type === 'forklift' ? 0.09 : 0.05;
          if (veh.fork <= detachFork && Math.abs(veh.tilt) < 0.07) {
            this._detachStack(veh);
          } else {
            this._updateStack(veh);
          }
        }
      }

      // Fahrer mitführen
      if (driver && driver.connected && driver.state.vehicleId === veh.id) {
        this._syncDriverSeat(driver, veh);
        driver.state.pushingUntil = 0;
        veh.distanceAcc += Math.abs(veh.speed * dt);
        if (veh.distanceAcc >= 5) {
          this.addStat(driver, 'distanceDriven', veh.distanceAcc);
          veh.distanceAcc = 0;
        }
      }

      // Kollision mit Spielern zu Fuß
      const fCur = yawForward(veh.yaw);
      for (const other of this.room.players.values()) {
        if (!other.connected || other.id === veh.driverId || other.state.ragdoll || other.state.vehicleId || other.state.ridingCartId) continue;
        const os = other.state;
        if (Math.abs(os.y - 0) > 3.2) continue;
        if (!circleOverlapsObb(os.x, os.z, PLAYER_RADIUS + 0.06, veh.x, veh.z, def.halfX + 0.02, def.halfZ + 0.02, veh.yaw)) continue;
        if (Math.abs(veh.speed) > 2.0) {
          this.triggerRagdoll(other, { x: fCur.x * veh.speed * 0.85, y: 2.5 + Math.abs(veh.speed) * 0.12, z: fCur.z * veh.speed * 0.85 }, now, { cause: 'vehicle', by: veh.driverId });
        } else if (!other.state.ragdoll) {
          const loc = worldToVehicleLocal(veh.x, veh.z, veh.yaw, os.x, os.z);
          let lx = loc.x, lz = loc.z;
          const needX = def.halfX + PLAYER_RADIUS + 0.08, needZ = def.halfZ + PLAYER_RADIUS + 0.08;
          if (needX - Math.abs(lx) < needZ - Math.abs(lz)) lx = Math.sign(lx || 1) * needX;
          else lz = Math.sign(lz || 1) * needZ;
          const w = vehicleLocalToWorld(veh.x, veh.z, veh.yaw, lx, lz);
          const res = resolveCircle(w.x, w.z, PLAYER_RADIUS, os.y + 0.05, this._stepColliders || STATIC_COLLIDERS);
          os.x = res.x; os.z = res.z;
        }
      }
    }
  }

  // ============================================================ Wagen zum Mitfahren

  mountCart(player, prop, now) {
    if (prop.riderId) {
      this.notify(player.id, 'Dieser Wagen ist bereits besetzt.', 'warn');
      return;
    }
    this._syncPropFromBody(prop);
    prop.yaw = yawFromQuat({ x: prop.qx, y: prop.qy, z: prop.qz, w: prop.qw });
    prop.riderId = player.id;
    prop.cartVx = 0; prop.cartVz = 0; prop.riderSpeed = 0;
    this._setPropKinematic(prop);
    const st = player.state;
    st.ridingCartId = prop.id;
    st.ragdoll = false;
    st.jumpLock = true;
    st.x = prop.x; st.z = prop.z; st.y = prop.y + prop.half[1] - 0.03;
    st.yaw = prop.yaw;
    st.vx = 0; st.vy = 0; st.vz = 0;
    player.cartJumpLock = true;
    this.pushFx({ t: 'cart', action: 'mount', pid: player.id, id: prop.id, x: prop.x, y: prop.y, z: prop.z });
    this.notify(player.id, 'Aufgestiegen! Mit [WASD] fahren, mit [E] oder [Leertaste] absteigen.', 'info');
  }

  dismountCart(player, now, silent = false) {
    const st = player.state;
    const prop = this.props.get(st.ridingCartId);
    st.ridingCartId = null;
    if (!prop) return;
    prop.riderId = null;
    const colliders = this._activeColliders();
    const baseYaw = prop.yaw || 0;
    const f = yawForward(baseYaw), r = { x: -f.z, z: f.x };
    let placed = null;
    for (const [ox, oz] of [[r.x * 1.0, r.z * 1.0], [-r.x * 1.0, -r.z * 1.0], [-f.x * 1.2, -f.z * 1.2], [0, 0]]) {
      const w = { x: prop.x + ox, z: prop.z + oz };
      const ground = getGroundBelow(w.x, w.z, prop.y - prop.half[1] + 0.4, this.elevator.y, this.layout);
      const res = resolveCircle(w.x, w.z, PLAYER_RADIUS + 0.03, ground + 0.08, colliders);
      if (!obbCollidesWorld(res.x, res.z, 0.02, 0.02, 0, ground + 0.12, ground + 1.6, colliders, 0.06)) {
        let hitVeh = false;
        for (const v of this.vehicles.values()) if (circleOverlapsObb(res.x, res.z, PLAYER_RADIUS, v.x, v.z, v.def.halfX, v.def.halfZ, v.yaw) && ground < 1) { hitVeh = true; break; }
        if (!hitVeh) { placed = { x: res.x, z: res.z, y: ground }; break; }
      }
    }
    if (!placed) placed = { x: prop.x, z: prop.z, y: 0 };
    st.x = placed.x; st.z = placed.z; st.y = placed.y;
    st.vx = st.vy = st.vz = 0;
    st.grounded = true;
    st.jumpLock = true;
    const vx = (prop.cartVx || 0) * 0.35, vz = (prop.cartVz || 0) * 0.35;
    prop.cartVx = 0; prop.cartVz = 0; prop.riderSpeed = 0;
    prop.body.setTranslation({ x: prop.x, y: prop.y, z: prop.z }, true);
    prop.body.setRotation({ x: prop.qx, y: prop.qy, z: prop.qz, w: prop.qw }, true);
    this._setPropDynamic(prop, vx, 0, vz);
    if (!silent) this.pushFx({ t: 'cart', action: 'dismount', pid: player.id, id: prop.id, x: prop.x, y: prop.y, z: prop.z });
  }

  _updateCarts(now, dt) {
    for (const prop of this.props.values()) {
      if (!prop.riderId || prop.removed) continue;
      const rider = this.room.players.get(prop.riderId);
      if (!rider || !rider.connected || rider.state.ridingCartId !== prop.id || rider.state.ragdoll) {
        prop.riderId = null;
        const vx = prop.cartVx || 0, vz = prop.cartVz || 0;
        prop.body.setTranslation({ x: prop.x, y: prop.y, z: prop.z }, true);
        this._setPropDynamic(prop, vx, 0, vz);
        continue;
      }
      const st = rider.state;
      const input = rider.input || {};
      if (input.jump && !rider.cartJumpLock) {
        this.dismountCart(rider, now);
        continue;
      }
      if (!input.jump) rider.cartJumpLock = false;
      const f = yawForward(st.yaw), r = { x: Math.cos(st.yaw), z: -Math.sin(st.yaw) };
      let dx = r.x * (input.moveX || 0) + f.x * (input.moveZ || 0);
      let dz = r.z * (input.moveX || 0) + f.z * (input.moveZ || 0);
      const len = Math.hypot(dx, dz);
      const maxSpeed = prop.kind === 'cart_shopping' ? 5.4 : 4.5;
      let desiredVx = 0, desiredVz = 0;
      if (len > 0.08) {
        const nl = Math.min(1, len);
        desiredVx = (dx / len) * maxSpeed * nl;
        desiredVz = (dz / len) * maxSpeed * nl;
      }
      const rate = (len > 0.08 ? 15 : 5.5) * dt;
      let cvx = prop.cartVx || 0, cvz = prop.cartVz || 0;
      const dvx = desiredVx - cvx, dvz = desiredVz - cvz;
      const dl = Math.hypot(dvx, dvz);
      if (dl <= rate) { cvx = desiredVx; cvz = desiredVz; } else { cvx += (dvx / dl) * rate; cvz += (dvz / dl) * rate; }
      const speed = Math.hypot(cvx, cvz);
      let nyaw = prop.yaw;
      if (speed > 0.4) {
        const targetYaw = Math.atan2(-cvx, -cvz);
        let dyaw = normalizeAngle(targetYaw - prop.yaw);
        nyaw = normalizeAngle(prop.yaw + clamp(dyaw, -7 * dt, 7 * dt));
      }
      const nx = prop.x + cvx * dt, nz = prop.z + cvz * dt;
      const colliders = this._stepColliders || this._activeColliders();
      const hy = prop.half[1], hx = prop.half[0] * 0.92, hz = prop.half[2] * 0.92;
      const tryPos = (x, z) => {
        const floor = getFloorHeight(x, z, prop.y - hy + 0.35, this.elevator.y, this.layout);
        const newY = floor + hy + 0.03;
        if (Math.abs(newY - prop.y) > 0.6) return false;
        if (obbCollidesWorld(x, z, hx, hz, nyaw, newY - hy + 0.04, newY + hy - 0.04, colliders, 0.01)) return false;
        for (const v of this.vehicles.values()) if (obbVsObb(x, z, hx, hz, nyaw, v.x, v.z, v.def.halfX, v.def.halfZ, v.yaw)) return false;
        return { x, z, y: newY };
      };
      let move = tryPos(nx, nz);
      if (!move) {
        move = tryPos(nx, prop.z) || tryPos(prop.x, nz);
        if (move) { cvx *= 0.8; cvz *= 0.8; } else { cvx = 0; cvz = 0; }
      }
      if (move) {
        prop.x = move.x; prop.z = move.z; prop.y = move.y;
        // Räder / Nickneigung werden clientseitig aus Geschwindigkeit abgeleitet.
      }
      prop.cartVx = cvx; prop.cartVz = cvz; prop.riderSpeed = Math.hypot(cvx, cvz);
      prop.yaw = nyaw;
      const q = quatFromYaw(nyaw);
      prop.qx = q.x; prop.qy = q.y; prop.qz = q.z; prop.qw = q.w;
      prop.body.setNextKinematicTranslation({ x: prop.x, y: prop.y, z: prop.z });
      prop.body.setNextKinematicRotation(q);
      st.x = prop.x; st.z = prop.z; st.y = prop.y + hy - 0.03; st.yaw = nyaw;
      st.vx = cvx; st.vz = cvz; st.grounded = true;
    }
  }

  // ============================================================ Simulation

  fixedStep(now) {
    if (this.disposed) return;
    const dt = FIXED_DT;
    this.now = now;
    this.tickCount += 1;
    this._updateEnvironment(now, dt);
    this._stepColliders = this._activeColliders();

    this._stepFootPlayers(now, dt);
    this._separatePlayers(dt);
    this._updateHeldProps(now, dt);
    this._updateVehicles(now, dt);
    this._updateCarts(now, dt);

    // Aufzugsplattform ist kinematisch und trägt Spieler/Gegenstände mit.
    this.elevator.body.setNextKinematicTranslation({
      x: this.elevatorCenter.x, y: this.elevator.y - 0.1, z: this.elevatorCenter.z,
    });

    this.world.timestep = dt;
    this.world.step(this.eventQueue);
    this._processContacts(now);
    this._afterPhysics(now, dt);
    this._updateRagdolls(now);
    this._broadcastEnvIfChanged(now);
  }

  _stepFootPlayers(now, dt) {
    const colliders = this._stepColliders;
    for (const player of this.room.players.values()) {
      if (!player.connected) continue;
      const st = player.state;
      if (st.vehicleId || st.ridingCartId) continue;
      if (st.ragdoll) { st.pushingUntil = 0; continue; }
      const raw = player.input || {};
      let holdMode = 0;
      if (player.holdingId) {
        const hp = this.props.get(player.holdingId);
        if (!hp || hp.removed) {
          player.holdingId = null;
        } else {
          const need = hp.requiredHolders || 1;
          holdMode = hp.holders.length >= need ? (need >= 2 ? 2 : 1) : 3;
        }
      }
      const slow = holdMode === 0 ? 1 : holdMode === 1 ? 0.86 : 0.7;
      const inp = {
        moveX: (raw.moveX || 0) * slow,
        moveZ: (raw.moveZ || 0) * slow,
        yaw: Number.isFinite(raw.yaw) ? raw.yaw : st.yaw,
        jump: !!raw.jump,
        sprint: !!raw.sprint && holdMode === 0,
      };
      const prevVy = st.vy;
      const res = stepPlayerMovement(st, inp, dt, { colliders, elevatorY: this.elevator.y, slippery: now < this.env.slipperyUntil });
      if (res.events.landed) {
        if (prevVy < -8.4) {
          this.triggerRagdoll(player, { x: st.vx * 0.65, y: 0.6, z: st.vz * 0.65 }, now, { cause: 'fall' });
        } else if (prevVy < -3.2) {
          this.pushFx({ t: 'land', pid: player.id, x: st.x, y: st.y, z: st.z, strength: clamp(-prevVy / 9, 0.2, 1) });
        }
      }
      player.walkAccum = (player.walkAccum || 0) + res.moved;
      if (player.walkAccum >= 25) {
        this.addStat(player, 'distanceWalked', player.walkAccum);
        player.walkAccum = 0;
      }
      if (st.emote && now > st.emoteUntil) { st.emote = null; st.emoteUntil = 0; }
      this._resolvePlayerVsProps(player, now, dt);
      // Stationäre Fahrzeuge schieben Fußgänger aus ihrem Kollisionsbereich
      for (const v of this.vehicles.values()) {
        if (Math.abs(v.speed) > 2.0) continue;
        if (Math.abs(st.y) > 2.4) continue;
        const d = v.def;
        if (!circleOverlapsObb(st.x, st.z, PLAYER_RADIUS + 0.04, v.x, v.z, d.halfX + 0.01, d.halfZ + 0.01, v.yaw)) continue;
        const loc = worldToVehicleLocal(v.x, v.z, v.yaw, st.x, st.z);
        let lx = loc.x, lz = loc.z;
        const needX = d.halfX + PLAYER_RADIUS + 0.08, needZ = d.halfZ + PLAYER_RADIUS + 0.08;
        if (needX - Math.abs(lx) < needZ - Math.abs(lz)) lx = Math.sign(lx || 1) * needX; else lz = Math.sign(lz || 1) * needZ;
        const w = vehicleLocalToWorld(v.x, v.z, v.yaw, lx, lz);
        const fix = resolveCircle(w.x, w.z, PLAYER_RADIUS, st.y + 0.05, colliders);
        st.x = fix.x; st.z = fix.z;
      }
    }
  }

  _circleObbPush(px, pz, r, cx, cz, hx, hz, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = px - cx, dz = pz - cz;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const push = circleVsAabb(lx, lz, r, { x1: -hx, x2: hx, z1: -hz, z2: hz });
    if (!push) return null;
    return { x: push.x * c + push.z * s, z: -push.x * s + push.z * c };
  }

  _resolvePlayerVsProps(player, now, dt) {
    const st = player.state;
    const colliders = this._stepColliders;
    for (const prop of this.props.values()) {
      if (prop.removed || prop.liftedBy) continue;
      if (prop.holders.includes(player.id)) continue;
      if (prop.riderId === player.id) continue;
      const pTop = prop.y + prop.half[1], pBot = prop.y - prop.half[1];
      if (pBot > st.y + 1.72 || pTop < st.y + 0.3) continue;
      const hx = prop.half[0], hz = prop.half[2];
      const yaw = prop.yaw || 0;
      const rMax = PLAYER_RADIUS + Math.hypot(hx, hz);
      if (Math.abs(prop.x - st.x) > rMax || Math.abs(prop.z - st.z) > rMax) continue;
      if (!circleOverlapsObb(st.x, st.z, PLAYER_RADIUS, prop.x, prop.z, hx * 0.95, hz * 0.95, yaw)) continue;

      const isFreeCart = prop.def.rideable === true && !prop.riderId && prop.holders.length === 0;
      const lightPush = (prop.def.pushable === true && prop.mass <= 12) || isFreeCart;
      const push = this._circleObbPush(st.x, st.z, PLAYER_RADIUS, prop.x, prop.z, hx * 0.95, hz * 0.95, yaw);
      if (!push) continue;
      if (lightPush && !prop.heldMode) {
        const sp = Math.hypot(st.vx, st.vz);
        if (sp > 0.15) {
          const ux = st.vx / sp, uz = st.vz / sp;
          const k = isFreeCart ? 0.03 : 0.034;
          prop.body.applyImpulse({ x: ux * sp * prop.mass * k, y: 0, z: uz * sp * prop.mass * k }, true);
          prop.body.wakeUp();
          st.pushingUntil = now + 180;
          markContributorForProp(this.room, prop, player.id);
        }
        // Spieler nur leicht zurückhalten, damit er den Gegenstand schiebt statt zu durchdringen
        st.x += push.x * 0.35; st.z += push.z * 0.35;
      } else {
        // Schwer / belegt: Spieler vollständig herausdrücken
        st.x += push.x; st.z += push.z;
        const nx = push.x, nz = push.z;
        const nl = Math.hypot(nx, nz) || 1;
        const dot = (st.vx * nx + st.vz * nz) / nl;
        if (dot < 0) { st.vx -= (dot * nx) / nl; st.vz -= (dot * nz) / nl; }
        const fix = resolveCircle(st.x, st.z, PLAYER_RADIUS, st.y + 0.05, colliders);
        st.x = fix.x; st.z = fix.z;
      }
    }
  }

  _separatePlayers(dt) {
    const list = [];
    for (const p of this.room.players.values()) {
      if (!p.connected) continue;
      const st = p.state;
      if (st.ragdoll || st.vehicleId || st.ridingCartId) continue;
      list.push(p);
    }
    const minD = PLAYER_RADIUS * 2 + 0.04;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i].state, b = list[j].state;
        if (Math.abs(a.y - b.y) > 1.5) continue;
        let dx = b.x - a.x, dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        if (d >= minD) continue;
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        const overlap = (minD - d) * 0.5;
        const ux = dx / d, uz = dz / d;
        a.x -= ux * overlap; a.z -= uz * overlap;
        b.x += ux * overlap; b.z += uz * overlap;
      }
    }
    const colliders = this._stepColliders;
    for (const p of list) {
      const st = p.state;
      const fix = resolveCircle(st.x, st.z, PLAYER_RADIUS, st.y + 0.05, colliders);
      st.x = fix.x; st.z = fix.z;
    }
  }

  // ============================================================ Kontakte & Schäden

  _processContacts(now) {
    this.eventQueue.drainContactForceEvents((ev) => {
      const a = this.colliderMap.get(ev.collider1());
      const b = this.colliderMap.get(ev.collider2());
      if (!a && !b) return;
      const force = ev.totalForceMagnitude();
      for (const [me, other] of [[a, b], [b, a]]) {
        if (!me || me.type !== 'prop') continue;
        const prop = this.props.get(me.id);
        if (!prop || prop.removed || prop.broken || !prop.fragile) continue;
        if (prop.holders.length > 0 || prop.liftedBy) continue;
        this._applyFragileDamage(prop, force, now, other);
      }
    });
  }

  _applyFragileDamage(prop, force, now, other) {
    if (now - (prop.lastDamageAt || 0) < 90) return;
    const thr = this._fragileThreshold(prop.mass);
    if (force < thr) return;
    const ratio = force / thr;
    const dmg = Math.min(100, 25 * ratio + 20 * (ratio - 1));
    if (dmg < 8) return;
    prop.lastDamageAt = now;
    prop.health = Math.max(0, prop.health - dmg);
    this.pushFx({ t: 'damage', id: prop.id, x: prop.x, y: prop.y, z: prop.z, health: prop.health, strength: clamp(ratio - 0.6, 0.2, 1.4) });
    if (prop.health <= 0) this.breakProp(prop, now, other);
  }

  breakProp(prop, now, cause = null) {
    if (!prop || prop.removed || prop.broken) return;
    prop.broken = true;
    prop.health = 0;
    const { x, y, z, kind } = prop;
    let hudMessage = null;
    try { hudMessage = handleOrderPropBroken(this.room, prop); } catch (err) { console.error('[Auftrag] Zerbrochenes Paket:', err); }
    const culprit = (prop.thrownBy && now - (prop.thrownAt || 0) < 4000) ? prop.thrownBy : prop.lastHolderId;
    if (culprit) {
      const pl = this.room.players.get(culprit);
      if (pl) this.addStat(pl, 'packagesBroken', 1);
    }
    if (prop.holders.length) {
      for (const pid of [...prop.holders]) this._removeHolder(prop, pid);
    }
    this.removeProp(prop.id, { silent: true });
    // Bruchstücke erzeugen
    let debrisCount = 0;
    for (const p of this.props.values()) if (p.kind === 'debris') debrisCount++;
    for (let i = 0; i < 3; i++) {
      const d = this.spawnProp('debris', x, z, {
        y: Math.max(0.2, y + rand(0.05, 0.25)), exact: true, noNudge: true, yaw: rand(-1.5, 1.5), variant: i,
      });
      d.body.setLinvel({ x: rand(-2.2, 2.2), y: rand(1.6, 3.4), z: rand(-2.2, 2.2) }, true);
      d.body.setAngvel({ x: rand(-4, 4), y: rand(-4, 4), z: rand(-4, 4) }, true);
    }
    // Zu viele Bruchstücke aufräumen
    if (debrisCount > 30) {
      let removeN = debrisCount - 28;
      for (const p of this.props.values()) {
        if (removeN <= 0) break;
        if (p.kind === 'debris' && !p.holders.length && !p.liftedBy) { this.removeProp(p.id, { silent: true }); removeN--; }
      }
    }
    this.pushFx({ t: 'break', id: prop.id, x, y, z, kind, orderId: prop.orderId, strength: 1 });
    if (hudMessage) this.room?.systemMessage?.(hudMessage);
    this.room?.onPropBroken?.(prop, { culprit, now });
  }

  // ============================================================ Nach dem Physikschritt

  _afterPhysics(now, dt) {
    this._applyConveyors(now, dt);
    for (const prop of [...this.props.values()]) {
      if (prop.removed) continue;
      if (prop.eventExpiresAt && now > prop.eventExpiresAt) {
        this.removeProp(prop.id);
        continue;
      }
      if (prop.holders.length || prop.liftedBy || prop.riderId) continue;
      const body = prop.body;
      this._syncPropFromBody(prop);
      // Geschwindigkeitsbegrenzung gegen Physik-Explosionen
      const lv = body.linvel();
      const ls = Math.hypot(lv.x, lv.y, lv.z);
      if (ls > 24) {
        const k = 24 / ls;
        body.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
      }
      const av = body.angvel();
      const as = Math.hypot(av.x, av.y, av.z);
      if (as > 16) {
        const k = 16 / as;
        body.setAngvel({ x: av.x * k, y: av.y * k, z: av.z * k }, true);
      }
      // Absturzsicherung: nichts verlässt die Welt dauerhaft (kartenabhängige Grenzen)
      const sz = this.layout.size || { x1: -44, x2: 44, z1: -32, z2: 58 };
      const minY = this.layout.id === 'logistics' ? -5.2 : -3.8;
      if (prop.y < minY || prop.x < sz.x1 - 5 || prop.x > sz.x2 + 5 || prop.z < sz.z1 - 5 || prop.z > sz.z2 + 5) {
        if (prop.kind === 'debris' || prop.kind === 'paper_ball' || this.eventPropIds.has(prop.id)) { this.removeProp(prop.id, { silent: true }); continue; }
        const sp = this.layout.spawn || { x: 0.5, z: 2.4 };
        const safe = this.findSafeSpot(sp.x + 0.5, sp.z + 2.0, this.propRadius(prop), 0.2, 1.4, prop.id);
        body.setTranslation({ x: safe.x, y: getFloorHeight(safe.x, safe.z, 0, 0, this.layout) + prop.half[1] + 0.1, z: safe.z }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        this.pushFx({ t: 'teleport', id: prop.id, x: safe.x, y: prop.half[1], z: safe.z });
        continue;
      }
      // Geworfene Gegenstände treffen Spieler -> Ragdoll
      if (prop.thrownBy) {
        if (now - (prop.thrownAt || 0) > 3000) {
          prop.thrownBy = null;
        } else if (ls > 3.2) {
          const rx = Math.max(prop.half[0], prop.half[2]) * 0.85;
          for (const p of this.room.players.values()) {
            if (!p.connected || p.id === prop.thrownBy && now - prop.thrownAt < 450) continue;
            const st = p.state;
            if (st.ragdoll || st.vehicleId || st.ridingCartId) continue;
            const dx = prop.x - st.x, dz = prop.z - st.z;
            if (dx * dx + dz * dz > (PLAYER_RADIUS + rx + 0.2) ** 2) continue;
            if (Math.abs(prop.y - (st.y + 0.95)) > 0.65 + prop.half[1]) continue;
            const hit = this.triggerRagdoll(p, { x: lv.x * 0.55, y: Math.max(1.4, lv.y * 0.25 + 1.6), z: lv.z * 0.55 }, now, { cause: 'throw', by: prop.thrownBy });
            if (hit) {
              this.pushFx({ t: 'impact', id: prop.id, x: prop.x, y: prop.y, z: prop.z, strength: 0.9, material: 'cardboard' });
              prop.thrownBy = null;
              break;
            }
          }
        }
      }
    }
  }

  _applyConveyors(now, dt) {
    if (now < this.env.powerOutUntil) return;
    for (const b of BELTS) {
      const until = this.env.brokenBelts.get(b.id) || 0;
      if (now < until) continue;
      const alongX = Math.abs(b.dx) > 0.5;
      const x1 = b.cx - (alongX ? b.len / 2 : b.w / 2), x2 = b.cx + (alongX ? b.len / 2 : b.w / 2);
      const z1 = b.cz - (alongX ? b.w / 2 : b.len / 2), z2 = b.cz + (alongX ? b.w / 2 : b.len / 2);
      for (const prop of this.props.values()) {
        if (prop.removed || prop.holders.length || prop.liftedBy || prop.riderId) continue;
        if (prop.x < x1 - 0.05 || prop.x > x2 + 0.05 || prop.z < z1 - 0.05 || prop.z > z2 + 0.05) continue;
        const bottom = prop.y - prop.half[1];
        if (bottom > b.top + 0.16 || bottom < b.top - 0.16) continue;
        const body = prop.body;
        try { if (body.bodyType() !== RAPIER.RigidBodyType.Dynamic) continue; } catch { continue; }
        const v = body.linvel();
        const along = v.x * b.dx + v.z * b.dz;
        const diff = b.speed - along;
        if (diff > 0.02) {
          const imp = Math.min(diff, 3.5) * prop.mass * 5.2 * dt;
          body.applyImpulse({ x: b.dx * imp, y: 0, z: b.dz * imp }, true);
        }
      }
    }
  }

  // ============================================================ Umgebung & Ereignisse

  getEnvState(now = this.now) {
    const broken = [];
    for (const [id, until] of this.env.brokenBelts) if (now < until) broken.push(id);
    return {
      powerOut: now < this.env.powerOutUntil,
      slippery: now < this.env.slipperyUntil,
      brokenBelts: broken,
      elevatorDisabled: now < this.elevator.disabledUntil,
      powerOutRemainingMs: Math.max(0, this.env.powerOutUntil - now),
      slipperyRemainingMs: Math.max(0, this.env.slipperyUntil - now),
      elevatorDisabledRemainingMs: Math.max(0, this.elevator.disabledUntil - now),
    };
  }

  _envKey(now) {
    const e = this.getEnvState(now);
    return `${e.powerOut ? 1 : 0}|${e.slippery ? 1 : 0}|${e.brokenBelts.join(',')}|${e.elevatorDisabled ? 1 : 0}`;
  }

  _broadcastEnvIfChanged(now) {
    const key = this._envKey(now);
    if (key !== this._lastEnvKey) {
      this._lastEnvKey = key;
      this.room?.broadcast?.('room:env', this.getEnvState(now));
    }
  }

  _updateEnvironment(now, dt) {
    // Abgelaufene Banddefekte entfernen
    for (const [id, until] of this.env.brokenBelts) if (now >= until) this.env.brokenBelts.delete(id);
    // Glatter Boden
    const slippery = now < this.env.slipperyUntil;
    if (slippery !== this._slipperyApplied) {
      this._slipperyApplied = slippery;
      try { this.groundCollider.setFriction(slippery ? 0.24 : 0.88); } catch { /* egal */ }
      for (const c of this.fixedColliders) {
        if (c === this.groundCollider) continue;
        try { c.setFriction(slippery ? 0.42 : 0.82); } catch { /* egal */ }
      }
    }
    // Aufzug
    const elev = this.elevator;
    if (elev.disabledUntil && now >= elev.disabledUntil) {
      elev.disabledUntil = 0;
      this.env.elevatorDisabledUntil = 0;
    }
    if (now >= elev.disabledUntil && Math.abs(elev.y - elev.target) > 0.001) {
      const speed = MAP.elevator.speed;
      const step = clamp(elev.target - elev.y, -speed * dt, speed * dt);
      elev.y = clamp(elev.y + step, MAP.elevator.bottomY, MAP.elevator.topY);
      if (Math.abs(elev.y - elev.target) < 0.003) {
        elev.y = elev.target;
        if (elev.lastDingTarget !== elev.target) {
          elev.lastDingTarget = elev.target;
          this.pushFx({ t: 'elevator', action: 'arrive', target: elev.target, x: 1.0, y: elev.y, z: 7.5 });
        }
      }
    }
    // Abgelaufene Ereignis-Gegenstände (umgestürzte Regale) entfernen
    for (const id of [...this.eventPropIds]) {
      const p = this.props.get(id);
      if (!p || !p.eventExpiresAt || now > p.eventExpiresAt) this.removeProp(id, { silent: true });
    }
  }

  applyEvent(type, now) {
    if (!EVENT_TYPES.includes(type)) return null;
    const info = EVENT_INFO[type];
    const payload = { type, name: info.name, icon: info.icon, desc: info.desc, durationMs: 0 };
    let fxPos = { x: 0, y: 3, z: -5 };

    switch (type) {
      case 'power_outage': {
        payload.durationMs = 18_000;
        this.env.powerOutUntil = now + payload.durationMs;
        fxPos = { x: 0, y: 8, z: 0 };
        break;
      }
      case 'conveyor_fault': {
        const available = BELTS.filter((b) => !(this.env.brokenBelts.get(b.id) > now || (this.env.brokenBelts.get(b.id) || 0) > now));
        const belt = available.length ? pick(available) : null;
        if (!belt) {
          payload.durationMs = 10_000;
          this.env.powerOutUntil = now + payload.durationMs;
          payload.desc = 'Die Förderanlage steht vorübergehend still.';
        } else {
          payload.durationMs = 25_000;
          payload.beltId = belt.id;
          this.env.brokenBelts.set(belt.id, now + payload.durationMs);
          fxPos = { x: belt.cx, y: belt.top, z: belt.cz };
        }
        break;
      }
      case 'slippery_floor': {
        payload.durationMs = 22_000;
        this.env.slipperyUntil = now + payload.durationMs;
        fxPos = { x: 0, y: 0.2, z: 2 };
        break;
      }
      case 'fallen_racks': {
        payload.durationMs = 60_000;
        const spots = [[7.6, 11.5], [-18.8, 0.2], [22.8, 5.4]];
        let created = 0;
        for (const [sx, sz] of spots) {
          if (created >= 2) break;
          const safe = this.findSafeSpot(sx, sz, 1.45, 0.2, 1.8);
          if (this._spotBlocked(safe.x, safe.z, 1.35, 0.2, 1.8)) continue;
          const rack = this.spawnProp('rack_unit', safe.x, safe.z, {
            y: 0.93, exact: true, noNudge: true, quat: quatZ(Math.PI / 2), yaw: 0,
            eventProp: true, eventExpiresAt: now + payload.durationMs,
          });
          const rx = rand(-3, 3), rz = rand(-3, 3);
          rack.body.setRotation(quatZ(Math.PI / 2), true);
          rack.body.setAngvel({ x: rx, y: 0, z: rz }, false);
          const fwd = yawForward(Math.random() * Math.PI * 2);
          for (let i = 0; i < 3; i++) {
            const b = this.spawnProp(['box_small', 'box_small', 'traffic_cone'][i], safe.x, safe.z, {
              y: 0.5 + i * 0.3, exact: true, noNudge: true, yaw: rand(0, 3), eventProp: true, eventExpiresAt: now + payload.durationMs,
            });
            b.body.setLinvel({ x: fwd.x * rand(1.5, 3.5) + rand(-1.5, 1.5), y: rand(1, 2.6), z: fwd.z * rand(1.5, 3.5) + rand(-1.5, 1.5) }, true);
          }
          created++;
          fxPos = { x: safe.x, y: 1.2, z: safe.z };
        }
        payload.count = created;
        if (created === 0) return null;
        break;
      }
      case 'big_delivery': {
        payload.durationMs = 0;
        const kinds = ['box_small', 'box_medium', 'box_small', 'box_medium', 'box_large', 'box_small', 'box_medium', 'barrel', 'box_small', 'box_medium'];
        let count = 0;
        for (const kind of kinds) {
          const x = rand(-31.5, -20.5), z = rand(-20.5, -9.5);
          const p = this.spawnProp(kind, x, z, { yaw: rand(-Math.PI, Math.PI) });
          if (p) count++;
        }
        payload.count = count;
        fxPos = { x: -26, y: 1.2, z: -14 };
        break;
      }
      case 'elevator_outage': {
        payload.durationMs = 22_000;
        this.elevator.disabledUntil = now + payload.durationMs;
        this.env.elevatorDisabledUntil = now + payload.durationMs;
        fxPos = { x: 1.0, y: this.elevator.y + 1.5, z: 7.5 };
        break;
      }
      case 'misrouted_packages': {
        payload.durationMs = 0;
        const candidates = [...this.props.values()].filter((p) => !p.removed && !p.holders.length && !p.liftedBy && !p.riderId && p.mass <= 10 && ['box_small', 'box_medium', 'parcel_sort', 'package_fragile', 'traffic_cone', 'toolbox'].includes(p.kind));
        for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j], candidates[i]]; }
        const chosen = candidates.slice(0, 4);
        const positions = [];
        for (const p of chosen) {
          const spot = pick(SPAWN_POINTS.scattered);
          const safe = this.findSafeSpot(spot[0], spot[1], this.propRadius(p), 0.15, 1.2, p.id);
          const fl = getFloorHeight(safe.x, safe.z, 0.5, this.elevator.y);
          const py = fl + p.half[1] + 0.05;
          p.body.setTranslation({ x: safe.x, y: py, z: safe.z }, true);
          p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
          p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          p.x = safe.x; p.y = py; p.z = safe.z; p.qx = 0; p.qy = 0; p.qz = 0; p.qw = 1; p.yaw = 0;
          p.netPose = null;
          p.thrownBy = null;
          positions.push({ id: p.id, x: safe.x, y: py, z: safe.z });
        }
        payload.count = positions.length;
        payload.positions = positions;
        fxPos = { x: 0, y: 1.5, z: 0 };
        break;
      }
      default: return null;
    }
    this.pushFx({ t: 'event', event: type, x: fxPos.x, y: fxPos.y, z: fxPos.z, beltId: payload.beltId });
    return payload;
  }

  // ============================================================ Netzwerk-Snapshots

  _propFlags(p) {
    return (p.holders.length ? 1 : 0) | (p.liftedBy ? 2 : 0) | (p.riderId ? 4 : 0);
  }

  fullProp(p) {
    return {
      id: p.id, kind: p.kind,
      x: r3(p.x), y: r3(p.y), z: r3(p.z),
      qx: r4(p.qx), qy: r4(p.qy), qz: r4(p.qz), qw: r4(p.qw),
      health: Math.round(p.health), flags: this._propFlags(p),
      holdersCount: p.holders.length,
      color: p.color, colorHex: p.colorHex, variant: p.variant,
      fragile: p.fragile === true, orderId: p.orderId || null,
    };
  }

  _propDelta(p) {
    return [
      p.id, r3(p.x), r3(p.y), r3(p.z), r4(p.qx), r4(p.qy), r4(p.qz), r4(p.qw),
      Math.round(p.health), this._propFlags(p), p.holders.length,
    ];
  }

  serializeVehicle(v) {
    return [
      v.id, r3(v.x), r3(v.z), r4(v.yaw), Math.round(v.speed * 100) / 100, Math.round(v.steer * 100) / 100,
      Math.round(v.fork * 1000) / 1000, Math.round(v.tilt * 1000) / 1000, Math.round(v.wheelSpin * 100) / 100,
      Math.round(v.doorsOpen * 100) / 100, v.driverId || null, v.heldStack ? 1 : 0,
    ];
  }

  serializePlayer(pl, now) {
    const st = pl.state;
    let carry = 0;
    if (pl.holdingId) {
      const hp = this.props.get(pl.holdingId);
      if (hp) {
        const need = hp.requiredHolders || 1;
        carry = hp.holders.length >= need ? (need >= 2 ? 2 : 1) : 3;
      }
    }
    let flags = 0;
    if (st.grounded) flags |= 1;
    if (st.ragdoll) flags |= 2;
    flags |= (carry & 3) << 2;
    if ((st.pushingUntil || 0) > now) flags |= 16;
    if (st.vehicleId) flags |= 32;
    if (st.ridingCartId) flags |= 64;
    if ((st.immuneUntil || 0) > now) flags |= 128;
    const emote = emoteCode(st.emote && now < (st.emoteUntil || 0) ? st.emote : null);
    return [
      pl.id, r3(st.x), r3(st.y), r3(st.z), r4(st.yaw), flags, st.lastSeq || 0, emote,
      r4(st.rqx || 0), r4(st.rqy || 0), r4(st.rqz || 0), r4(st.rqw ?? 1),
    ];
  }

  computeChangedProps() {
    const changed = new Set();
    for (const p of this.props.values()) {
      const key = `${r3(p.x)}|${r3(p.y)}|${r3(p.z)}|${r4(p.qx)}|${r4(p.qy)}|${r4(p.qz)}|${r4(p.qw)}|${Math.round(p.health)}|${this._propFlags(p)}|${p.holders.length}`;
      if (key !== p.netPose) { p.netPose = key; changed.add(p.id); }
    }
    return changed;
  }

  getFullState(now = this.now) {
    return {
      t: now,
      elevatorY: this.elevator.y,
      env: this.getEnvState(now),
      props: [...this.props.values()].map((p) => this.fullProp(p)),
      vehicles: [...this.vehicles.values()].map((v) => this.serializeVehicle(v)),
    };
  }

  /**
   * Erstellt einen Snapshot mit Interessenverwaltung für einen bestimmten Spieler.
   * newProps = vollständige Deskriptoren für Gegenstände, die dieser Client noch nicht kennt.
   */
  buildSnapshot(player, now, tick, changedSet, heartbeat = false) {
    const st = player.state;
    if (!player.knownProps) player.knownProps = new Set();
    const known = player.knownProps;
    const r2 = INTEREST_RADIUS * INTEREST_RADIUS;
    const props = [];
    const newProps = [];
    for (const p of this.props.values()) {
      const dx = p.x - st.x, dz = p.z - st.z;
      if (dx * dx + dz * dz > r2) {
        if (known.has(p.id)) known.delete(p.id);
        continue;
      }
      if (!known.has(p.id)) {
        known.add(p.id);
        newProps.push(this.fullProp(p));
      } else if (heartbeat || changedSet.has(p.id)) {
        props.push(this._propDelta(p));
      }
    }
    const players = [];
    for (const pl of this.room.players.values()) if (pl.connected) players.push(this.serializePlayer(pl, now));
    return {
      t: now, tick,
      players,
      vehicles: [...this.vehicles.values()].map((v) => this.serializeVehicle(v)),
      props, newProps,
      elevatorY: Math.round(this.elevator.y * 1000) / 1000,
    };
  }

  isPropInVanCargo(van, prop) {
    if (!van || van.type !== 'van') return false;
    const loc = worldToVehicleLocal(van.x, van.z, van.yaw, prop.x, prop.z);
    if (Math.abs(loc.x) > VAN_CARGO.x2 + 0.05) return false;
    if (loc.z < VAN_CARGO.z1 + 0.08 || loc.z > VAN_CARGO.z2 - 0.02) return false;
    const bottom = prop.y - prop.half[1];
    if (bottom < VAN_CARGO.floorTop - 0.22 || bottom > VAN_CARGO.floorTop + 0.95) return false;
    if (prop.y + prop.half[1] > VAN_CARGO.yTop + 0.05) return false;
    return true;
  }

  /** Entfernt einen Spieler sauber aus der Simulation (Verlassen oder Verbindungsabbruch). */
  handlePlayerRemoved(player, now = Date.now()) {
    if (!player) return;
    this.releaseAllHeldByPlayer(player, now);
    if (player.state.vehicleId) this.exitVehicle(player, now, { silent: true });
    if (player.state.ridingCartId) this.dismountCart(player, now, true);
    const rd = this.ragdolls.get(player.id);
    if (rd) {
      try { this.world.removeRigidBody(rd.body); } catch { /* egal */ }
      this.colliderMap.delete(rd.collider.handle);
      this.ragdolls.delete(player.id);
    }
    player.state.ragdoll = false;
    player.state.ragdollUntil = 0;
    player.state.emote = null;
    player.state.emoteUntil = 0;
    player.knownProps = new Set();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.ragdolls.values()) {
      try { this.world.removeRigidBody(entry.body); } catch { /* egal */ }
    }
    this.ragdolls.clear();
    try { this.eventQueue.free(); } catch { /* egal */ }
    try { this.world.free(); } catch { /* egal */ }
    this.props.clear();
    this.vehicles.clear();
    this.colliderMap.clear();
  }
}

// V2.0: Karten, neue Fahrzeuge, Maschinen, Sabotage und Ereignisse als Mixin anwenden
applyWorldV2(World);
// V3.0: Chaos-Shift-Ereignisse, lustige Gegenstände, Physik-Budget & Netzwerk-Priorisierung
applyWorldV3(World);
