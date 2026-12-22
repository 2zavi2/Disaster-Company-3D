// Disaster Company 3D – V2.0 Erweiterungen der Spielwelt (Karten, Fahrzeuge, Maschinen, Sabotage, Ereignisse).
// Wird als Mixin auf die World-Klasse angewendet, damit V1-Logik unverändert weiterläuft.

import RAPIER from '@dimforge/rapier3d-compat';
import {
  EVENT_INFO, EVENT_TYPES, PROFESSION_BY_ID, PROP_DEFS, SABOTAGE_BY_ID, SABOTAGE_PROTECT_LIMIT,
  SABOTAGE_PROTECT_MS, SABOTAGE_PROTECT_WINDOW_MS, SABOTAGE_TARGET_IMMUNITY_MS, propHalfExtents,
} from '../../shared/catalog.js';
import {
  CARGO_BAY, INTERACT_RULES, STATIC_COLLIDERS, VEHICLE_DEFS, getCollidersWithElevator, getFloorHeight,
  isInsideShaftDeck, vehicleLocalToWorld, worldToVehicleLocal,
} from '../../shared/layout.js';
import { layoutVehicleDef } from '../../shared/maps.js';
import { markContributorForProp } from './orders.js';
import { PLAYER_RADIUS, obbCollidesWorld, resolveCircle, worldToLocal2D, yawForward } from '../../shared/movement.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r3 = (n) => Math.round(n * 1000) / 1000;
const r4 = (n) => Math.round(n * 10000) / 10000;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const qYaw = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
function normAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function qX(angle) { return { x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) }; }
function qMul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
function qRot(q, v) {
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
const neg = (v) => ({ x: -v.x, y: -v.y, z: -v.z });
function localToWorld2D(lx, lz, x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}
function pointToRectDist(x, z, r) {
  const dx = x < r.x1 ? r.x1 - x : x > r.x2 ? x - r.x2 : 0;
  const dz = z < r.z1 ? r.z1 - z : z > r.z2 ? z - r.z2 : 0;
  return Math.hypot(dx, dz);
}

function genericVehicleColliders(def) {
  const hx = def.halfX, hz = def.halfZ, h = def.height;
  const lowerHy = Math.min(0.55, h * 0.24);
  const upperHy = Math.min(1.25, h * 0.24);
  const out = [
    { hx: hx * 0.9, hy: lowerHy, hz: hz * 0.9, x: 0, y: lowerHy + 0.2, z: 0, friction: 0.6 },
    { hx: hx * 0.82, hy: upperHy, hz: hz * 0.34, x: 0, y: lowerHy + 0.2 + upperHy, z: -hz * 0.46, friction: 0.5 },
  ];
  if (def.class === 'forklift') {
    out.push({ hx: 0.6, hy: 0.55, hz: 1.0, x: 0, y: 0.72, z: 0.12, friction: 0.5 });
  }
  return out;
}

const VEHICLE_COLLIDERS_V2 = {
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

export function applyWorldV2(World) {
  const origInitProps = World.prototype._initProps;
  const origUpdateVehicles = World.prototype._updateVehicles;
  const origDispose = World.prototype.dispose;

  // ------------------------------------------------------------ Kollisionen & Boden

  World.prototype._doorsOpenMap = function doorsOpenMap() {
    const out = {};
    if (!this.doors) return out;
    for (const d of this.doors.values()) out[d.id] = d.t >= 0.78 ? 1 : 0;
    return out;
  };

  World.prototype._activeColliders = function activeColliders() {
    return getCollidersWithElevator(this.elevator.y, this.layout, this._doorsOpenMap());
  };

  World.prototype._elevatorPanel = function elevatorPanel() {
    const dk = this.layout.elevatorDeck || { x1: -1, x2: 3, z1: 5.6, z2: 9.4 };
    // Nächstgelegener Punkt der Plattform (für Ruf außerhalb) + Mittelpunkt
    return { cx: (dk.x1 + dk.x2) / 2, cz: (dk.z1 + dk.z2) / 2, x: dk.x1 - 0.9, z: (dk.z1 + dk.z2) / 2, deck: dk };
  };

  World.prototype._initPhysics = function initPhysicsV2() {
    const layout = this.layout;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.eventQueue = new RAPIER.EventQueue(true);
    this.fixedColliders = [];
    this.groundCollider = null;

    // V2-Zustände
    this.doors = new Map();
    for (const d of layout.doors || []) {
      this.doors.set(d.id, { id: d.id, def: d, t: 0, target: 0, broken: false, repairBy: null, repairProgress: 0 });
    }
    this.machines = new Map();
    for (const m of layout.machines || []) {
      this.machines.set(m.id, {
        ...m, running: true, broken: false, health: 1, angle: 0, progress: 0, platformY: 0, platformTarget: 0,
        repairBy: null, repairProgress: 0, lastUsedAt: 0,
      });
    }
    this.beltStates = new Map();
    for (const b of layout.belts || []) this.beltStates.set(b.id, { id: b.id, speed: 1, dir: 1, running: true, reverseUntil: 0 });
    this.eventTasks = new Map();
    this.eventTaskSeq = 0;
    this.traps = [];
    this.rcCars = [];
    this.repairingVehicles = new Map();
    this.rogueCleaner = null;
    this.tickTimes = [];

    const addCollider = (hx, hy, hz, x, y, z, friction = 0.82, quat = null) => {
      if (hx <= 0 || hy <= 0 || hz <= 0) return null;
      const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(friction).setRestitution(0.03);
      if (quat) desc.setRotation(quat);
      const col = this.world.createCollider(desc);
      this.fixedColliders.push(col);
      return col;
    };

    // Bodenplatten (kartenabhängig, mit Aussparungen für Untergeschoss / Schiffsplattform)
    const slabs = layout.groundSlabs || [{ x1: -46, x2: 46, z1: -36, z2: 50, top: 0 }];
    for (const s of slabs) {
      const top = s.top ?? 0;
      const col = addCollider((s.x2 - s.x1) / 2, 0.5, (s.z2 - s.z1) / 2, (s.x1 + s.x2) / 2, top - 0.5, (s.z1 + s.z2) / 2, 0.88);
      if (!this.groundCollider && top >= -0.01) this.groundCollider = col;
    }

    // Statik (Wände, Regale, Maschinen usw.)
    for (const c of layout.colliders || STATIC_COLLIDERS) {
      const hx = (c.x2 - c.x1) / 2, hy = (c.y1 - c.y0) / 2, hz = (c.z2 - c.z1) / 2;
      addCollider(hx, hy, hz, (c.x1 + c.x2) / 2, (c.y0 + c.y1) / 2, (c.z1 + c.z2) / 2, c.tag === 'conveyor' ? 0.72 : 0.82);
    }

    // Begehbare Etagen (Mezzanin, Verwaltung, Kontrollgebäude, Schiffsdecks)
    for (const r of layout.floorRegions || []) {
      const y = r.y ?? 0;
      if (y <= 0.05) continue;
      const thick = y > 1 ? 0.18 : 0.12;
      const addSlab = (x1, x2, z1, z2) => addCollider((x2 - x1) / 2, thick, (z2 - z1) / 2, (x1 + x2) / 2, y - thick, (z1 + z2) / 2, 0.86);
      if (r.shaft) {
        const s = r.shaft;
        addSlab(r.x1, s.x1, r.z1, r.z2); addSlab(s.x2, r.x2, r.z1, r.z2);
        addSlab(s.x1, s.x2, r.z1, s.z1); addSlab(s.x1, s.x2, s.z2, r.z2);
      } else {
        addSlab(r.x1, r.x2, r.z1, r.z2);
      }
    }

    // Treppenrampen
    for (const st of layout.stairs || []) {
      const alongZ = (st.axis || 'z') === 'z';
      const run = alongZ ? st.z2 - st.z1 : st.x2 - st.x1;
      const rise = st.yTop - st.yBottom;
      const len = Math.hypot(run, rise);
      const angle = Math.atan2(rise, run);
      const hx = alongZ ? (st.x2 - st.x1) / 2 : len / 2;
      const hz = alongZ ? len / 2 : (st.z2 - st.z1) / 2;
      const cy = (st.yTop + st.yBottom) / 2 - 0.1 * Math.cos(angle);
      addCollider(hx, 0.1, hz, (st.x1 + st.x2) / 2, cy, (st.z1 + st.z2) / 2, 0.9, qX(-angle));
    }
    this._slipperyApplied = false;
  };

  World.prototype._initElevator = function initElevatorV2() {
    const dk = this.layout.elevatorDeck || { x1: -1, x2: 3, z1: 5.6, z2: 9.4 };
    const x = (dk.x1 + dk.x2) / 2, z = (dk.z1 + dk.z2) / 2;
    const hx = (dk.x2 - dk.x1) / 2, hz = (dk.z2 - dk.z1) / 2;
    this.elevatorCenter = { x, z, hx, hz };
    this.elevator.y = 0; this.elevator.target = 0;
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, this.elevator.y - 0.1, z);
    this.elevator.body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, 0.1, hz).setFriction(0.9).setRestitution(0.02);
    this.elevatorCollider = this.world.createCollider(colDesc, this.elevator.body);
    this.colliderMap.set(this.elevatorCollider.handle, { type: 'elevator' });
  };

  World.prototype._hitchLocal = function hitchLocal(truck) {
    return truck.def.hitchZ ?? (truck.def.halfZ + 0.25);
  };

  World.prototype._couple = function couple(veh, target, silent = false) {
    if (!veh || !target || veh.id === target.id) return;
    veh.towedId = target.id;
    target.towedBy = veh.id;
    if (veh.def.canTowTrailer && target.type === 'trailer') target.coupledTo = veh.id;
    if (!silent) {
      this.pushFx({ t: 'couple', vid: veh.id, targetId: target.id, x: veh.x, y: 0.8, z: veh.z });
      this.room?.notify?.(veh.driverId, `${target.def.name} angekoppelt.`, 'success');
    }
    this._placeTowed(veh, target);
  };

  World.prototype._uncouple = function uncouple(veh, silent = false) {
    if (!veh || !veh.towedId) return;
    const target = this.vehicles.get(veh.towedId);
    veh.towedId = null;
    if (target) {
      target.towedBy = null;
      if (target.coupledTo === veh.id) target.coupledTo = null;
    }
    if (!silent) {
      this.pushFx({ t: 'uncouple', vid: veh.id, targetId: target?.id, x: veh.x, y: 0.8, z: veh.z });
      this.room?.notify?.(veh.driverId, `${target?.def?.name || 'Anhänger'} abgekoppelt.`, 'info');
    }
  };

  World.prototype._placeTowed = function placeTowed(veh, target) {
    const isTrailer = target.type === 'trailer';
    const behind = isTrailer ? (this._hitchLocal(veh) + target.def.halfZ - 0.2) : (veh.def.halfZ + target.def.halfZ + 0.55);
    const w = vehicleLocalToWorld(veh.x, veh.z, veh.yaw, 0, behind);
    target.x = w.x; target.z = w.z;
    target.yaw = veh.yaw;
    target.speed = 0;
    target.body.setNextKinematicTranslation({ x: target.x, y: 0, z: target.z });
    target.body.setNextKinematicRotation(qYaw(target.yaw));
  };

  World.prototype._initVehicles = function initVehiclesV2() {
    const spawns = this.layout.vehicleSpawns || [];
    for (const spawn of spawns) {
      const def = layoutVehicleDef(this.layout, spawn.type);
      if (!def) continue;
      const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, 0, spawn.z).setRotation(qYaw(spawn.yaw));
      const body = this.world.createRigidBody(bodyDesc);
      const colliders = [];
      const specs = VEHICLE_COLLIDERS_V2[spawn.type] || genericVehicleColliders(def);
      for (const c of specs) {
        const desc = RAPIER.ColliderDesc.cuboid(c.hx, c.hy, c.hz).setTranslation(c.x, c.y, c.z).setFriction(c.friction ?? 0.6).setRestitution(0.05);
        const col = this.world.createCollider(desc, body);
        colliders.push(col);
        this.colliderMap.set(col.handle, { type: 'vehicle', id: spawn.id });
      }
      let rearDoorCollider = null;
      if (spawn.type === 'van' || spawn.type === 'evan') {
        const desc = RAPIER.ColliderDesc.cuboid(0.94, 0.86, 0.05).setTranslation(0, 1.47, 1.94).setFriction(0.4).setRestitution(0.05);
        rearDoorCollider = this.world.createCollider(desc, body);
        this.colliderMap.set(rearDoorCollider.handle, { type: 'vehicle', id: spawn.id });
      }
      let forkCollider = null;
      if (def.liftKind === 'pallet') {
        const desc = RAPIER.ColliderDesc.cuboid(Math.max(0.38, def.forkWidth ?? 0.5), 0.035, def.forkLength / 2 + 0.1)
          .setTranslation(0, 0.06, def.forkCenterZ).setFriction(0.55).setRestitution(0.02).setEnabled(false);
        forkCollider = this.world.createCollider(desc, body);
        this.colliderMap.set(forkCollider.handle, { type: 'vehicle', id: spawn.id });
      }
      const veh = {
        id: spawn.id, type: spawn.type, def,
        x: spawn.x, z: spawn.z, yaw: spawn.yaw, speed: 0, steer: 0,
        fork: def.crane ? def.crane.minHoist : 0, tilt: 0, wheelSpin: 0,
        doorsOpen: 0, doorsTarget: 0,
        driverId: null, body, colliders, rearDoorCollider, forkCollider,
        heldStack: null,
        health: 1, lastDamageAt: 0, repairUntil: 0,
        craneYaw: 0, trolley: def.crane ? Math.min(def.crane.maxTrolley, def.crane.pivotZ + def.halfZ + 1.2) : 0,
        craneDisabledUntil: 0, locked: true, lightsOn: false,
        towedId: null, towedBy: null, coupledTo: null,
        battery: 1, sweepAcc: 0, _prevTilt: false,
        lastNetworkX: spawn.x, lastNetworkZ: spawn.z, lastNetworkYaw: spawn.yaw, lastNetworkSpeed: 0,
        lastImpactAt: 0, distanceAcc: 0, craneOnly: !!spawn.craneOnly,
      };
      this.vehicles.set(spawn.id, veh);
    }
    // Gespawnte Anhänger direkt ankuppeln
    for (const spawn of spawns) {
      if (!spawn.coupled) continue;
      const veh = this.vehicles.get(spawn.id);
      const trailer = this.vehicles.get(spawn.coupled);
      if (veh && trailer) this._couple(veh, trailer, true);
    }
  };

  World.prototype._initProps = function initPropsV2() {
    if (this.layout.legacy) {
      origInitProps.call(this);
      this._initCampusExtraProps();
    } else {
      this._initHarborProps();
    }
  };

  World.prototype._initCampusExtraProps = function campusExtraProps() {
    const P = (kind, x, z, opts = {}) => this.spawnProp(kind, x, z, opts);
    // Ein paar Requisiten in den neuen Bereichen (mit findSafeSpot gegen Kollisionen)
    P('box_medium', -20, 56); P('cold_box', -20, 88); P('spare_part', -52, 58); P('toolbox', -52, 69);
    P('trash_bag', 19, 68); P('document_box', -55, 94); P('scrap_pile', -20, 122); P('parcel_packed', 12, 120);
    P('cart_transport', -20, 56); P('cart_transport', 30, 120); P('office_chair', -46, 110);
  };

  World.prototype._initHarborProps = function harborProps() {
    const P = (kind, x, z, opts = {}) => this.spawnProp(kind, x, z, opts);
    P('box_medium', -8, -48); P('box_small', -6, -50); P('cold_box', -9, -37); P('pallet', -5, -46, { yaw: 0 });
    P('box_small', -8, 24); P('parcel_packed', 0, 25); P('cold_box', -10, 35); P('spare_part', -6, 42);
    P('document_box', 34, -40); P('document_box', 36, -42); P('toolbox', 46, -40);
    P('trash_bag', 15.5, 12); P('traffic_cone', 24, -29); P('barrel', 60, 30); P('trash_bag', -18, -12);
    P('cart_transport', -18, -12); P('cart_transport', 24, 10); P('office_chair', 38, -38);
  };

  // ------------------------------------------------------------ Umgebung / Tore / Maschinen

  World.prototype._initDoorState = function initDoorState() { /* in _initPhysics initialisiert */ };

  World.prototype._updateDoors = function updateDoors(now, dt) {
    for (const door of this.doors.values()) {
      const d = door.def;
      let target = 0;
      if (!door.broken) {
        const cx = (d.x1 + d.x2) / 2, cz = (d.z1 + d.z2) / 2;
        let near = false;
        for (const p of this.room.players.values()) {
          if (!p.connected) continue;
          const st = p.state;
          if (!st.vehicleId && !st.ridingCartId) {
            if (Math.abs(st.y - (d.y0 || 0)) < 2.6 && pointToRectDist(st.x, st.z, d) < 3.4) { near = true; break; }
          }
        }
        if (!near) {
          for (const v of this.vehicles.values()) {
            if (Math.abs(v.x - cx) > 6 || Math.abs(v.z - cz) > 6) continue;
            const loc = worldToVehicleLocal(cx, cz, 0, v.x, v.z);
            if (pointToRectDist(v.x, v.z, { x1: d.x1 - 1.4, x2: d.x2 + 1.4, z1: d.z1 - 1.4, z2: d.z2 + 1.4 }) < 0.6 + Math.hypot(v.def.halfX, v.def.halfZ) * 0.7) { near = true; break; }
            void loc;
          }
        }
        target = near ? 1 : 0;
      }
      door.target = target;
      const speed = 2.8 * dt;
      if (door.t < target) door.t = Math.min(target, door.t + speed);
      else if (door.t > target) door.t = Math.max(target, door.t - speed);

      if (door.broken) {
        const by = door.repairBy ? this.room.players.get(door.repairBy) : null;
        if (!door.repairBy) { door.repairProgress = Math.max(0, door.repairProgress - dt * 0.3); }
        else if (!by || !by.connected || by.state.ragdoll || Math.hypot(by.state.x - (d.x1 + d.x2) / 2, by.state.z - (d.z1 + d.z2) / 2) > 5.0) {
          door.repairBy = null;
        } else {
          const bonus = PROFESSION_BY_ID[by.profile.activeProfession]?.bonus?.electric || 1;
          door.repairProgress += dt * 0.42 * bonus;
          if (door.repairProgress >= 1) {
            door.broken = false; door.repairBy = null; door.repairProgress = 0;
            this.addStat(by, 'machinesRepaired', 1);
            this.room?.notify?.(by.id, `Tor „${d.label}“ wurde repariert.`, 'success');
            this.pushFx({ t: 'repair', kind: 'door', x: (d.x1 + d.x2) / 2, y: 1.5, z: (d.z1 + d.z2) / 2, by: by.id });
          }
        }
      }
    }
  };

  World.prototype.breakMachine = function breakMachine(id, health = 0.4, cause = null) {
    const m = this.machines?.get(id);
    if (!m) return false;
    m.broken = true;
    m.health = clamp(health, 0.05, 0.95);
    m.running = false;
    m.repairBy = null; m.repairProgress = 0;
    this.pushFx({ t: 'machineBreak', id: m.id, x: m.x, y: 1.2, z: m.z, cause });
    return true;
  };

  World.prototype._updateMachines = function updateMachines(now, dt) {
    const powered = now >= this.env.powerOutUntil;
    for (const m of this.machines.values()) {
      m.powered = powered;
      if (m.broken) {
        const by = m.repairBy ? this.room.players.get(m.repairBy) : null;
        if (!m.repairBy) m.repairProgress = Math.max(0, m.repairProgress - dt * 0.25);
        else if (!by || !by.connected || by.state.ragdoll || Math.hypot(by.state.x - m.x, by.state.z - m.z) > 4.8) {
          m.repairBy = null;
        } else {
          const prof = PROFESSION_BY_ID[by.profile.activeProfession];
          const bonus = prof?.bonus?.electric || prof?.bonus?.repair || 1;
          m.repairProgress += dt * 0.3 * bonus;
          if (m.repairProgress >= 1) {
            m.broken = false; m.health = 1; m.repairProgress = 0; m.repairBy = null; m.running = true;
            this.addStat(by, 'machinesRepaired', 1);
            this.room?.noteContribution?.(by, null);
            this.room?.notify?.(by.id, `„${m.label}“ wurde repariert.`, 'success');
            this.pushFx({ t: 'repair', kind: 'machine', id: m.id, x: m.x, y: 1.4, z: m.z, by: by.id });
          }
        }
        continue;
      }
      const running = m.running && powered;
      if (m.type === 'robotarm' || m.type === 'sorter' || m.type === 'shredder') {
        if (running) m.angle += dt * (m.type === 'robotarm' ? 1.3 : m.type === 'sorter' ? 2.2 : 1.7);
      } else if (m.type === 'packer') {
        if (running) { m.progress += dt * 0.5; m.angle += dt * 1.8; if (m.progress > 1) m.progress -= 1; }
      } else if (m.type === 'lift') {
        const speed = 0.9 * (m.running && powered ? 1 : 0);
        m.platformY += clamp(m.platformTarget - m.platformY, -speed * dt, speed * dt);
      } else if (m.type === 'coldunit' || m.type === 'charger') {
        m.angle = Math.sin(now / 500) * 0.4;
      }
    }
  };

  // ------------------------------------------------------------ Ereignis-Aufgaben

  World.prototype._eventTaskView = function eventTaskView(t) {
    return {
      id: t.id, label: t.label, kind: t.kind, done: !!t.done, progress: Math.round((t.progress || 0) * 100) / 100,
      x: t.x, z: t.z, r: t.r || 2.4,
      points: (t.points || []).map((p) => ({ x: p.x, z: p.z, r: p.r || 1.8, done: !!p.done, progress: Math.round((p.progress || 0) * 10) / 10, hold: p.hold || 1.5 })),
      bonusMoney: t.bonusMoney || 35, bonusXp: t.bonusXp || 45,
    };
  };

  World.prototype._addEventTask = function addEventTask(now, task) {
    const id = task.id || `et${++this.eventTaskSeq}-${now.toString(36)}`;
    const t = {
      id, eventType: task.eventType || 'event', kind: task.kind || 'hold', label: task.label || 'Aufgabe',
      x: task.x || 0, z: task.z || 0, r: task.r || 2.4, points: task.points || null,
      propIds: task.propIds || [], zone: task.zone || null, doneMap: new Map(),
      doorId: task.doorId || null, machineId: task.machineId || null, vehicleId: task.vehicleId || null,
      holdSeconds: task.holdSeconds || 1.6, bonusKey: task.bonusKey || null,
      bonusMoney: task.bonusMoney ?? 35, bonusXp: task.bonusXp ?? 45,
      contributors: new Set(), createdAt: now, completedAt: 0, done: false, progress: 0,
    };
    this.eventTasks.set(id, t);
    return t;
  };

  World.prototype._completeEventTask = function completeEventTask(task, now, player = null) {
    if (!task || task.done) return;
    task.done = true; task.completedAt = now; task.progress = 1;
    if (player) task.contributors.add(player.id);
    let ids = [...task.contributors].filter((id) => this.room.players.get(id)?.connected);
    if (!ids.length) {
      // Nächstgelegene anwesende Spieler oder alle Anwesenden
      let best = null, bestD = 15;
      for (const p of this.room.players.values()) {
        if (!p.connected) continue;
        const d = Math.hypot(p.state.x - task.x, p.state.z - task.z);
        if (d < bestD) { bestD = d; best = p.id; }
      }
      ids = best ? [best] : [...this.room.players.values()].filter((p) => p.connected).map((p) => p.id);
    }
    this.pushFx({ t: 'eventTaskDone', id: task.id, label: task.label, x: task.x, y: 1.6, z: task.z });
    this.room?.broadcast?.('event:task', { ...this._eventTaskView(task), eventType: task.eventType });
    for (const id of ids) {
      const p = this.room.players.get(id);
      if (!p) continue;
      this.room?.notify?.(id, `Ereignisaufgabe erledigt: ${task.label} (+${task.bonusMoney} €, +${task.bonusXp} XP)`, 'success');
      this.profiles?.addStat?.(id, 'eventTasksCompleted', 1);
      const res = this.profiles?.applyOrderReward?.(id, {
        orderId: `event-${task.id}`, roomCode: this.room.code, orderType: `event_${task.eventType}`,
        money: task.bonusMoney, xp: task.bonusXp, professionXp: Math.round(task.bonusXp * 0.6),
        contributors: ids.length, stats: {},
      });
      void res;
      if (this.companies) {
        this.companies.applyOrderReward?.(id, {
          orderId: `event-${task.id}`, roomCode: this.room.code, orderType: `event_${task.eventType}`,
          money: Math.round(task.bonusMoney * 0.1), xp: Math.round(task.bonusXp * 0.25),
        }).catch?.(() => {});
      }
    }
  };

  World.prototype._updateEventTasks = function updateEventTasks(now, dt) {
    for (const task of this.eventTasks.values()) {
      if (task.done) {
        if (now - task.completedAt > 15000) this.eventTasks.delete(task.id);
        continue;
      }
      if (task.doorId) {
        const door = this.doors.get(task.doorId);
        if (door && !door.broken) { this._completeEventTask(task, now); continue; }
      }
      if (task.machineId) {
        const m = this.machines.get(task.machineId);
        if (m && !m.broken) { this._completeEventTask(task, now); continue; }
      }
      if (task.vehicleId) {
        const v = this.vehicles.get(task.vehicleId);
        if (v && (v.health ?? 1) >= 0.99) { this._completeEventTask(task, now); continue; }
      }
      if (task.kind === 'capture') {
        const left = task.propIds.filter((id) => this.props.get(id) && !this.props.get(id).removed);
        task.progress = task.propIds.length ? 1 - left.length / task.propIds.length : 1;
        if (left.length === 0) {
          this._completeEventTask(task, now);
        } else {
          // Hühner flattern gelegentlich
          for (const id of left) {
            const p = this.props.get(id);
            if (!p || p.holders.length) continue;
            if (p.kind === 'chicken' && Math.random() < dt * 0.6) {
              p.body.setLinvel({ x: rand(-1.6, 1.6), y: rand(1.6, 2.8), z: rand(-1.6, 1.6) }, true);
              p.body.setAngvel({ x: rand(-3, 3), y: rand(-3, 3), z: rand(-3, 3) }, true);
            }
          }
        }
        continue;
      }
      if (task.kind === 'collect') {
        let doneCount = 0;
        const zone = task.zone || task;
        for (const id of task.propIds) {
          if (task.doneMap.get(id)) { doneCount++; continue; }
          const p = this.props.get(id);
          if (!p || p.removed) { task.doneMap.set(id, 1); doneCount++; continue; }
          if (p.holders.length || p.liftedBy) continue;
          const inZ = Math.hypot(p.x - zone.x, p.z - zone.z) <= (zone.r || task.r || 2.6) + 0.1;
          if (inZ && p.y <= (zone.y ?? 0) + 2.6) {
            task.doneMap.set(id, 1); doneCount++;
            if (p.lastHolderId && this.room.players.get(p.lastHolderId)) task.contributors.add(p.lastHolderId);
            p.orderDone = true;
            this.pushFx({ t: 'eventCollect', id: p.id, x: p.x, y: p.y, z: p.z });
          }
        }
        task.progress = task.propIds.length ? doneCount / task.propIds.length : 1;
        if (doneCount >= task.propIds.length) this._completeEventTask(task, now);
        continue;
      }
      // kind 'hold': Spieler müssen kurz in der Nähe bleiben (Bonus durch Beruf)
      const points = task.points || [{ x: task.x, z: task.z, r: task.r || 2.2, done: false, progress: 0, hold: task.holdSeconds }];
      let allDone = true;
      for (const pt of points) {
        if (pt.done) continue;
        allDone = false;
        let holder = null;
        for (const p of this.room.players.values()) {
          if (!p.connected) continue;
          const st = p.state;
          if (st.ragdoll || st.vehicleId) continue;
          if (Math.hypot(st.x - pt.x, st.z - pt.z) <= (pt.r || 2.0) && Math.abs(st.y - (pt.y ?? st.y)) < 2.6) { holder = p; break; }
        }
        if (holder) {
          const prof = PROFESSION_BY_ID[holder.profile.activeProfession];
          const bonus = task.bonusKey ? (prof?.bonus?.[task.bonusKey] || 1) : 1;
          pt.progress = (pt.progress || 0) + dt * bonus;
          task.contributors.add(holder.id);
          if (pt.progress >= (pt.hold || task.holdSeconds || 1.6)) {
            pt.done = true; pt.progress = pt.hold || task.holdSeconds || 1.6;
            if (task.bonusKey === 'electric' || task.machineId) {
              // Bei Technik-Aufgaben gilt die Aufgabe danach als behoben
            }
          }
        } else if (!holder) {
          // Fortschritt bleibt kurz erhalten, sinkt aber langsam
          pt.progress = Math.max(0, (pt.progress || 0) - dt * 0.15);
        }
      }
      const donePts = points.filter((p) => p.done).length;
      task.progress = points.length ? donePts / points.length : 1;
      if (points.every((p) => p.done)) {
        if (task.machineId) {
          const m = this.machines.get(task.machineId);
          if (m) { m.broken = false; m.health = 1; m.running = true; m.repairProgress = 0; m.repairBy = null; }
        }
        if (task.doorId) {
          const door = this.doors.get(task.doorId);
          if (door) { door.broken = false; door.repairProgress = 0; door.repairBy = null; }
        }
        if (task.vehicleId && task.kind !== 'hold_repair_done') {
          const v = this.vehicles.get(task.vehicleId);
          if (v && (v.health ?? 1) < 0.99) { v.health = 1; this.repairingVehicles.delete(v.id); }
        }
        if (task.craneId) {
          const v = this.vehicles.get(task.craneId);
          if (v) { v.craneDisabledUntil = 0; if (v.health < 0.5) v.health = 0.6; }
        }
        if (task.elevatorFix) { this.elevator.disabledUntil = 0; this.env.elevatorDisabledUntil = 0; }
        if (task.beltId) { this.env.brokenBelts.delete(task.beltId); }
        this._completeEventTask(task, now, [...task.contributors][0] ? this.room.players.get([...task.contributors][0]) : null);
      }
      void allDone;
    }
  };

  // ------------------------------------------------------------ Sabotage

  World.prototype._checkSabotageProtection = function checkSabotageProtection(target, now) {
    const st = target.state;
    if ((st.sabotageImmuneUntil || 0) > now) return { protected: true, reason: 'immun', remaining: Math.ceil((st.sabotageImmuneUntil - now) / 1000) };
    const hits = (st.sabotageHits || []).filter((t) => now - t < SABOTAGE_PROTECT_WINDOW_MS);
    st.sabotageHits = hits;
    if (hits.length >= SABOTAGE_PROTECT_LIMIT) {
      st.sabotageImmuneUntil = now + SABOTAGE_PROTECT_MS;
      st.sabotageHits = [];
      return { protected: true, reason: 'schutz', remaining: Math.ceil(SABOTAGE_PROTECT_MS / 1000) };
    }
    return { protected: false };
  };

  World.prototype._registerSabotageHit = function registerSabotageHit(target, attacker, now) {
    const st = target.state;
    st.sabotageHits = (st.sabotageHits || []).filter((t) => now - t < SABOTAGE_PROTECT_WINDOW_MS);
    st.sabotageHits.push(now);
    st.sabotageImmuneUntil = Math.max(st.sabotageImmuneUntil || 0, now + SABOTAGE_TARGET_IMMUNITY_MS);
    st.lastSabotagedBy = attacker?.id || null;
    if (st.sabotageHits.length >= SABOTAGE_PROTECT_LIMIT) {
      st.sabotageImmuneUntil = now + SABOTAGE_PROTECT_MS;
      st.sabotageHits = [];
      this.room?.notify?.(target.id, 'Schutz aktiviert: 20 Sekunden Pause vor weiteren Sabotagen.', 'info');
    }
  };

  World.prototype.getSabotageState = function getSabotageState(player, now = this.now) {
    const member = this.room?.players?.get(player.id);
    const cd = member?.sabotageCooldowns || {};
    const immuneUntil = player.state.sabotageImmuneUntil || 0;
    return {
      cooldowns: Object.fromEntries(Object.entries(cd).map(([k, v]) => [k, Math.max(0, v - now)])),
      immuneRemainingMs: Math.max(0, immuneUntil - now),
    };
  };

  World.prototype.useSabotage = function useSabotage(player, methodId, targetId = null, msg = {}) {
    const now = Date.now();
    const room = this.room;
    const member = room?.players?.get(player.id);
    if (!member) return { ok: false, error: 'Nicht im Spiel.' };
    const settings = room.settings || {};
    if (!settings.sabotageEnabled) return { ok: false, error: 'Sabotage ist in diesem Raum deaktiviert.' };
    const method = SABOTAGE_BY_ID[methodId || msg.id];
    if (!method) return { ok: false, error: 'Unbekannte Sabotagemethode.' };
    if (settings.sabotageMethods && settings.sabotageMethods[method.id] === false) return { ok: false, error: `„${method.name}“ ist vom Host deaktiviert.` };
    if (player.state.ragdoll) return { ok: false, error: 'Du liegst gerade am Boden.' };
    if (player.state.vehicleId) return { ok: false, error: 'Das geht nur zu Fuß.' };
    const cds = (member.sabotageCooldowns ||= {});
    if ((cds[method.id] || 0) > now) return { ok: false, error: `Noch ${Math.ceil(((cds[method.id] || 0) - now) / 1000)} s Abklingzeit.` };
    const st = player.state;
    const f = yawForward(st.yaw);

    const findTarget = (maxDist = 10, needFront = true) => {
      let target = targetId ? room.players.get(targetId) : null;
      if (target && (target.id === player.id || !target.connected || target.state.ragdoll || target.state.vehicleId)) target = null;
      // Auch ein explizit mitgeschicktes Ziel muss in Reichweite (und ggf. im Blickfeld) sein.
      if (target) {
        const tx = target.state.x - st.x, tz = target.state.z - st.z;
        const td = Math.hypot(tx, tz);
        if (td > maxDist || td < 0.2) target = null;
        else if (needFront && (tx * f.x + tz * f.z) / td < -0.25) target = null;
      }
      if (!target) {
        let best = null, bestScore = Infinity;
        for (const p of room.players.values()) {
          if (p.id === player.id || !p.connected || p.state.ragdoll || p.state.vehicleId) continue;
          const dx = p.state.x - st.x, dz = p.state.z - st.z;
          const d = Math.hypot(dx, dz);
          if (d > maxDist || d < 0.2) continue;
          const dot = (dx * f.x + dz * f.z) / d;
          if (needFront && dot < -0.25) continue;
          const score = d - dot * 2.5;
          if (score < bestScore) { bestScore = score; best = p; }
        }
        target = best;
      }
      return target;
    };
    const finish = (fx = null) => {
      cds[method.id] = now + Math.max(5000, method.cooldownMs || 5000);
      this.profiles?.addStat?.(player.id, 'sabotageUsed', 1);
      this.pushFx({ t: 'sabotage', method: method.id, by: player.id, x: fx?.x ?? st.x, y: fx?.y ?? 1.2, z: fx?.z ?? st.z, targetId: fx?.targetId || null });
      return { ok: true, method: method.id, cooldownMs: Math.max(5000, method.cooldownMs || 5000) };
    };

    switch (method.id) {
      case 'shove': {
        const target = findTarget(2.8);
        if (!target) return { ok: false, error: 'Kein Kollege in Reichweite.' };
        const prot = this._checkSabotageProtection(target, now);
        if (prot.protected) return { ok: false, error: prot.reason === 'immun' ? `Dieser Spieler ist noch ${prot.remaining} s geschützt.` : 'Schutz aktiv – Ziel kurz tabu.' };
        st.lastShoveAt = now; st.shovingUntil = now + 350;
        this.triggerRagdoll(target, { x: f.x * 5.2, y: 2.6, z: f.z * 5.2 }, now, { cause: 'sabotage_shove', by: player.id, ignoreImmunity: true });
        this.addStat(player, 'playersShoved', 1);
        this.pushFx({ t: 'shove', pid: player.id, target: target.id, x: st.x, y: st.y, z: st.z });
        this._registerSabotageHit(target, player, now);
        return finish({ x: target.state.x, y: 1.1, z: target.state.z, targetId: target.id });
      }
      case 'throw_item': {
        const target = findTarget(14);
        if (!target) return { ok: false, error: 'Kein Ziel in Sichtweite.' };
        const prot = this._checkSabotageProtection(target, now);
        if (prot.protected) return { ok: false, error: `Ziel ist noch ${prot.remaining} s vor Sabotage geschützt.` };
        const dx = target.state.x - st.x, dz = target.state.z - st.z;
        const d = Math.hypot(dx, dz) || 1;
        const sx = st.x + f.x * 0.8, sz = st.z + f.z * 0.8;
        const ball = this.spawnProp('foam_ball', sx, sz, { y: st.y + 1.25, exact: true, noNudge: true });
        ball.thrownBy = player.id; ball.thrownAt = now; ball.ownerId = player.id; ball.eventExpiresAt = now + 9000;
        ball.body.setLinvel({ x: (dx / d) * 9 + (Math.random() - 0.5), y: 2.4 + Math.min(3, d * 0.14), z: (dz / d) * 9 + (Math.random() - 0.5) }, true);
        this._registerSabotageHit(target, player, now);
        return finish({ x: sx, y: st.y + 1.3, z: sz, targetId: target.id });
      }
      case 'chair_pull': {
        const target = findTarget(3.2, false);
        if (!target) return { ok: false, error: 'Kein Kollege in der Nähe.' };
        const prot = this._checkSabotageProtection(target, now);
        if (prot.protected) return { ok: false, error: `Ziel ist noch ${prot.remaining} s geschützt.` };
        // Nächsten Bürostuhl wegziehen (falls vorhanden), Ziel purzelt harmlos
        let chair = null, bestD = 3.5;
        for (const p of this.props.values()) {
          if (p.removed || p.holders.length || p.liftedBy || p.kind !== 'office_chair') continue;
          const d2 = Math.hypot(p.x - target.state.x, p.z - target.state.z);
          if (d2 < bestD) { bestD = d2; chair = p; }
        }
        if (chair) {
          const dx = chair.x - st.x, dz = chair.z - st.z; const d = Math.hypot(dx, dz) || 1;
          chair.body.applyImpulse({ x: (dx / d) * 5 * chair.mass, y: 1.5 * chair.mass, z: (dz / d) * 5 * chair.mass }, true);
          chair.body.wakeUp();
        }
        const away = { x: -f.x * 1.8, y: 1.6, z: -f.z * 1.8 };
        this.triggerRagdoll(target, away, now, { cause: 'sabotage_chair', by: player.id, ignoreImmunity: true });
        this._registerSabotageHit(target, player, now);
        return finish({ x: target.state.x, y: 1.0, z: target.state.z, targetId: target.id });
      }
      case 'box_drop': {
        const target = findTarget(8, false);
        if (!target) return { ok: false, error: 'Kein Ziel in der Nähe.' };
        const prot = this._checkSabotageProtection(target, now);
        if (prot.protected) return { ok: false, error: `Ziel ist noch ${prot.remaining} s geschützt.` };
        const p = this.spawnProp('box_small', target.state.x, target.state.z, { y: target.state.y + 2.7, exact: true, noNudge: true, eventExpiresAt: now + 8000, variant: 2 });
        p.thrownBy = player.id; p.thrownAt = now + 250; p.sabotageDrop = true;
        p.body.setLinvel({ x: rand(-0.3, 0.3), y: -2.0, z: rand(-0.3, 0.3) }, true);
        p.body.setAngvel({ x: rand(-2, 2), y: 0, z: rand(-2, 2) }, true);
        this._registerSabotageHit(target, player, now);
        return finish({ x: target.state.x, y: target.state.y + 2.6, z: target.state.z, targetId: target.id });
      }
      case 'belt_toggle': {
        const belts = this.layout.belts || [];
        let belt = null, bestD = 46;
        for (const b of belts) {
          const d = Math.hypot(b.cx - st.x, b.cz - st.z);
          if (d < bestD) { bestD = d; belt = b; }
        }
        if (!belt) return { ok: false, error: 'Kein Förderband in der Nähe.' };
        const bs = this.beltStates.get(belt.id) || { id: belt.id, speed: 1, dir: 1, running: true, reverseUntil: 0 };
        bs.dir = -1; bs.reverseUntil = now + 8000; bs.running = true;
        this.beltStates.set(belt.id, bs);
        return finish({ x: belt.cx, y: belt.top + 0.2, z: belt.cz });
      }
      case 'bubble_trap': {
        const x = st.x + f.x * 1.6, z = st.z + f.z * 1.6;
        this.traps.push({ id: `tr${now}${Math.floor(Math.random() * 99)}`, kind: 'bubble', ownerId: player.id, x, z, y: st.y, r: 1.5, until: now + 14000, createdAt: now });
        return finish({ x, y: 0.4, z });
      }
      case 'confetti_trap': {
        const target = findTarget(12, false);
        if (target) {
          const prot = this._checkSabotageProtection(target, now);
          if (prot.protected) return { ok: false, error: prot.reason === 'immun' ? `Ziel ist noch ${prot.remaining} s vor Sabotage geschützt.` : 'Schutz aktiv – Ziel kurz tabu.' };
        }
        const x = target ? target.state.x : st.x + f.x * 2.2;
        const z = target ? target.state.z : st.z + f.z * 2.2;
        this.traps.push({ id: `tr${now}${Math.floor(Math.random() * 99)}`, kind: 'confetti', ownerId: player.id, x, z, y: st.y, r: 2.6, until: now + 6500, createdAt: now });
        for (const p of room.players.values()) {
          if (!p.connected || p.state.vehicleId) continue;
          if (Math.hypot(p.state.x - x, p.state.z - z) <= 3.0) {
            this.pushFx({ t: 'impact', x: p.state.x, y: p.state.y + 1.2, z: p.state.z, strength: 0.5, material: 'paper' });
          }
        }
        return finish({ x, y: 1.4, z });
      }
      case 'cart_push': {
        let cart = null, bestD = 45;
        for (const p of this.props.values()) {
          if (p.removed || p.holders.length || p.liftedBy) continue;
          if (!p.def.rideable && !p.kind.startsWith('cart')) continue;
          const d = Math.hypot(p.x - st.x, p.z - st.z);
          if (d < bestD) { bestD = d; cart = p; }
        }
        if (!cart) return { ok: false, error: 'Kein Transportwagen in der Nähe.' };
        const dx = cart.x - st.x, dz = cart.z - st.z; const d = Math.hypot(dx, dz) || 1;
        const vx = (dx / d) * 5.2, vz = (dz / d) * 5.2;
        if (cart.riderId) {
          const rider = room.players.get(cart.riderId);
          if (rider) this.dismountCart(rider, now, true);
        }
        cart.body.applyImpulse({ x: vx * cart.mass * 0.9, y: 0, z: vz * cart.mass * 0.9 }, true);
        cart.body.wakeUp();
        this.pushFx({ t: 'impact', x: cart.x, y: cart.y, z: cart.z, strength: 0.7, material: 'metal' });
        return finish({ x: cart.x, y: cart.y, z: cart.z });
      }
      case 'rc_car': {
        const x = st.x + f.x * 1.2, z = st.z + f.z * 1.2;
        const car = this.spawnProp('rc_car', x, z, { y: Math.max(0.2, st.y + 0.2), exact: true, noNudge: true, yaw: st.yaw, eventExpiresAt: now + 14000 });
        car.rcOwner = player.id; car.rcDir = Math.random() < 0.5 ? 1 : -1;
        this.rcCars.push({ id: car.id, ownerId: player.id, until: now + 13000, turnRate: 1.6 + Math.random(), nextHitAt: 0, speed: 4.2 });
        car.body.setLinvel({ x: f.x * 2.5, y: 0.4, z: f.z * 2.5 }, true);
        return finish({ x, y: 0.4, z });
      }
      default:
        return { ok: false, error: 'Diese Sabotage ist nicht verfügbar.' };
    }
  };

  // ------------------------------------------------------------ Ereignisse

  World.prototype.applyEvent = function applyEventV2(type, now) {
    if (!EVENT_TYPES.includes(type)) return null;
    const info = EVENT_INFO[type];
    const payload = { type, name: info.name, icon: info.icon, desc: info.desc, durationMs: 0, tasks: [] };
    const layout = this.layout;
    const sp = layout.spawn || { x: -25, z: -13 };
    const scatter = layout.spawnPoints?.scattered || layout.spawnPoints?.quay || [[0, 0]];
    const cleanup = layout.zones?.cleanup || layout.zones?.receiving || null;
    const startZone = layout.zones?.receiving || layout.zones?.quay || { x: sp.x, z: sp.z, r: 3, label: 'Startbereich', color: '#f2c230' };
    const truckZone = layout.zones?.truck_dock || layout.zones?.truck_terminal || layout.zones?.quay || startZone;
    let fxPos = { x: sp.x, y: 2.6, z: sp.z + 2 };
    const tasks = [];
    const addTask = (t) => { const task = this._addEventTask(now, { ...t, eventType: type }); tasks.push(task); return task; };
    const spawnAt = (kind, x, z, opts = {}) => {
      const probe = this.findSafeSpot(x, z, 0.7, 0.2, 1.4);
      return this.spawnProp(kind, probe.x, probe.z, { yaw: rand(-Math.PI, Math.PI), ...opts });
    };
    const spawnAround = (kind, cx, cz, radius, count, opts = {}) => {
      const out = [];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const r = radius * (0.35 + Math.random() * 0.65);
        const p = spawnAt(kind, cx + Math.cos(a) * r, cz + Math.sin(a) * r, { eventProp: true, eventExpiresAt: now + 90000, ...opts });
        if (p) out.push(p);
      }
      return out;
    };

    switch (type) {
      case 'power_outage': {
        payload.durationMs = 18_000;
        this.env.powerOutUntil = now + payload.durationMs;
        fxPos = { x: sp.x, y: 4, z: sp.z };
        addTask({
          kind: 'hold', label: 'Sicherung im Technikbereich zurücksetzen', x: layout.zones?.admin?.x ?? sp.x + 2, z: layout.zones?.admin?.z ?? sp.z + 2, r: 2.4,
          holdSeconds: 2.4, bonusKey: 'electric', bonusMoney: 40, bonusXp: 40,
        });
        break;
      }
      case 'conveyor_fault': {
        const belts = layout.belts || [];
        const belt = pick(belts);
        if (!belt) return null;
        payload.durationMs = 30_000; payload.beltId = belt.id;
        this.env.brokenBelts.set(belt.id, now + payload.durationMs);
        fxPos = { x: belt.cx, y: belt.top + 0.2, z: belt.cz };
        addTask({ kind: 'hold', label: `Förderband ${belt.name || belt.id} reparieren`, x: belt.cx, z: belt.cz, r: 2.4, holdSeconds: 2.2, bonusKey: 'electric', beltId: belt.id, bonusMoney: 35, bonusXp: 35 });
        break;
      }
      case 'slippery_floor': {
        payload.durationMs = 22_000;
        this.env.slipperyUntil = now + payload.durationMs;
        fxPos = { x: sp.x, y: 0.2, z: sp.z };
        break;
      }
      case 'fallen_racks': {
        payload.durationMs = 70_000;
        const base = pick(scatter);
        let created = 0;
        for (let i = 0; i < 2; i++) {
          const safe = this.findSafeSpot(base[0] + (i ? 3.2 : -2.6), base[1] + (i ? 1.8 : -1.4), 1.45, 0.2, 1.8);
          const rack = this.spawnProp('rack_unit', safe.x, safe.z, { y: 0.93, exact: true, noNudge: true, quat: { x: 0, y: 0, z: Math.sin(Math.PI / 4), w: Math.cos(Math.PI / 4) }, yaw: 0, eventProp: true, eventExpiresAt: now + payload.durationMs });
          rack.body.setAngvel({ x: rand(-3, 3), y: 0, z: rand(-3, 3) }, false);
          created++; fxPos = { x: safe.x, y: 1.2, z: safe.z };
        }
        const boxes = spawnAround('box_small', base[0], base[1], 3.2, 4, { eventProp: true, eventExpiresAt: now + 90000 });
        if (cleanup) addTask({ kind: 'collect', label: 'Heruntergefallene Kartons einsammeln', ...cleanup, r: cleanup.r, zone: cleanup, propIds: boxes.map((b) => b.id), bonusMoney: 40, bonusXp: 40 });
        payload.count = created;
        break;
      }
      case 'big_delivery': {
        payload.durationMs = 0;
        const kinds = ['box_small', 'box_medium', 'box_small', 'box_medium', 'box_large', 'box_small', 'box_medium', 'barrel', 'box_small', 'box_medium'];
        const props = spawnAround(kinds[0], sp.x + 2, sp.z + 5, 5, 8, { eventProp: true, eventExpiresAt: now + 120000 });
        let idx = 1;
        for (const kind of kinds.slice(1)) { spawnAt(kind, sp.x + rand(-5, 5), sp.z + rand(2, 8), { eventProp: true, eventExpiresAt: now + 120000 }); idx++; }
        payload.count = props.length + idx - 1;
        fxPos = { x: sp.x + 2, y: 1.4, z: sp.z + 5 };
        if (startZone) addTask({ kind: 'collect', label: 'Großlieferung in die Warenannahme räumen', x: startZone.x, z: startZone.z, r: startZone.r, zone: startZone, propIds: props.slice(0, 5).map((p) => p.id), bonusMoney: 45, bonusXp: 50 });
        break;
      }
      case 'elevator_outage': {
        payload.durationMs = 22_000;
        this.elevator.disabledUntil = now + payload.durationMs;
        this.env.elevatorDisabledUntil = now + payload.durationMs;
        const dk = layout.elevatorDeck; const cx = (dk.x1 + dk.x2) / 2, cz = (dk.z1 + dk.z2) / 2;
        fxPos = { x: cx, y: this.elevator.y + 1.5, z: cz };
        addTask({ kind: 'hold', label: 'Aufzug zurücksetzen', x: cx, z: cz, r: 3.2, holdSeconds: 2.4, bonusKey: 'electric', elevatorFix: true, bonusMoney: 40, bonusXp: 40 });
        break;
      }
      case 'misrouted_packages': {
        payload.durationMs = 0;
        const candidates = [...this.props.values()].filter((p) => !p.removed && !p.holders.length && !p.liftedBy && !p.riderId && p.mass <= 10 && ['box_small', 'box_medium', 'parcel_sort', 'package_fragile', 'traffic_cone', 'toolbox'].includes(p.kind));
        candidates.sort(() => Math.random() - 0.5);
        const chosen = candidates.slice(0, 4);
        const positions = [];
        for (const p of chosen) {
          const spot = pick(scatter);
          const safe = this.findSafeSpot(spot[0], spot[1], this.propRadius(p), 0.15, 1.2, p.id);
          const fl = getFloorHeight(safe.x, safe.z, 0.5, this.elevator.y, layout);
          const py = fl + p.half[1] + 0.05;
          p.body.setTranslation({ x: safe.x, y: py, z: safe.z }, true);
          p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
          p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          p.x = safe.x; p.y = py; p.z = safe.z; p.qx = 0; p.qy = 0; p.qz = 0; p.qw = 1; p.yaw = 0;
          p.netPose = null; p.thrownBy = null;
          positions.push({ id: p.id, x: safe.x, y: py, z: safe.z });
        }
        payload.count = positions.length; payload.positions = positions;
        fxPos = { x: sp.x, y: 1.5, z: sp.z };
        if (cleanup && chosen.length) addTask({ kind: 'collect', label: 'Fehlgeleitete Pakete einsammeln', x: cleanup.x, z: cleanup.z, r: cleanup.r, zone: cleanup, propIds: chosen.map((p) => p.id), bonusMoney: 35, bonusXp: 35 });
        break;
      }
      // ------------------------------------------------------------ V2-Ereignisse
      case 'huge_order': {
        payload.durationMs = 60_000;
        const props = spawnAround('parcel_packed', sp.x + 1, sp.z + 4, 4.2, 5, { eventProp: true, eventExpiresAt: now + 100000 });
        const target = truckZone;
        addTask({ kind: 'collect', label: `Großbestellung verladen (${props.length} Pakete)`, x: target.x, z: target.z, r: target.r || 3, zone: target, propIds: props.map((p) => p.id), bonusMoney: 70, bonusXp: 80 });
        fxPos = { x: target.x, y: 1.5, z: target.z };
        break;
      }
      case 'broken_forklift': {
        payload.durationMs = 45_000;
        let veh = null;
        for (const v of this.vehicles.values()) if (['forklift', 'palletjack', 'reach_stacker'].includes(v.type) && v.health > 0.6) { veh = v; break; }
        if (!veh) return null;
        this.damageVehicle(veh.id, 0.28, 'event');
        const station = (layout.repairStations || [])[0] || truckZone;
        payload.vehicleId = veh.id;
        addTask({ kind: 'hold', label: `${veh.def.name} in der Werkstatt reparieren`, x: station.x, z: station.z, r: station.radius || 3.5, holdSeconds: 2.6, bonusKey: 'repair', vehicleId: veh.id, bonusMoney: 45, bonusXp: 45 });
        fxPos = { x: veh.x, y: 1.2, z: veh.z };
        break;
      }
      case 'stuck_conveyor': {
        const belt = pick(layout.belts || []);
        if (!belt) return null;
        payload.durationMs = 35_000; payload.beltId = belt.id;
        this.env.brokenBelts.set(belt.id, now + payload.durationMs);
        addTask({ kind: 'hold', label: `Blockiertes Förderband ${belt.name || belt.id} lösen`, x: belt.cx, z: belt.cz, r: 2.4, holdSeconds: 2.2, bonusKey: 'electric', beltId: belt.id, bonusMoney: 35, bonusXp: 40 });
        fxPos = { x: belt.cx, y: belt.top + 0.3, z: belt.cz };
        break;
      }
      case 'misrouted_containers': {
        payload.durationMs = 80_000;
        const yard = layout.id === 'harbor' ? { x: 36, z: 34 } : { x: 55, z: 93 };
        const spots = [[yard.x - 6, yard.z - 3], [yard.x + 5, yard.z + 2], [yard.x - 2, yard.z + 6]];
        const props = [];
        const points = [];
        for (let i = 0; i < 3; i++) {
          const safe = this.findSafeSpot(spots[i][0], spots[i][1], 1.8, 0.3, 2.4);
          const c = this.spawnProp('shipping_container_small', safe.x, safe.z, { y: 1.25, exact: true, noNudge: true, yaw: rand(-0.6, 0.6), eventProp: true, eventExpiresAt: now + 100000 });
          c.eventTag = 'misrouted_container';
          props.push(c); points.push({ x: safe.x, z: safe.z, r: 2.4, done: false, progress: 0, hold: 1.3 });
        }
        addTask({ kind: 'hold', label: 'Fehlgeleitete Container prüfen und neu zuordnen', x: yard.x, z: yard.z, r: 4, points, holdSeconds: 1.3, bonusKey: 'crane', bonusMoney: 55, bonusXp: 60 });
        fxPos = { x: spots[0][0], y: 2.4, z: spots[0][1] };
        break;
      }
      case 'water_damage': {
        payload.durationMs = 25_000;
        this.env.slipperyUntil = now + payload.durationMs;
        const pts = [];
        for (let i = 0; i < 3; i++) {
          const s = scatter[(i * 3 + 1) % scatter.length];
          pts.push({ x: s[0], z: s[1], r: 1.9, done: false, progress: 0, hold: 1.3 });
        }
        addTask({ kind: 'hold', label: 'Wasserschaden aufwischen', x: pts[0].x, z: pts[0].z, r: 2.2, points: pts, holdSeconds: 1.3, bonusKey: 'clean', bonusMoney: 40, bonusXp: 45 });
        fxPos = { x: pts[0].x, y: 0.3, z: pts[0].z };
        break;
      }
      case 'broken_door': {
        const doors = [...this.doors.values()].filter((d) => !d.broken);
        if (!doors.length) return null;
        const door = pick(doors);
        door.broken = true; door.target = 0; door.repairBy = null; door.repairProgress = 0;
        const cx = (door.def.x1 + door.def.x2) / 2, cz = (door.def.z1 + door.def.z2) / 2;
        payload.durationMs = 45_000; payload.doorId = door.id;
        addTask({ kind: 'hold', label: `Defektes Tor „${door.def.label}“ reparieren`, x: cx, z: cz, r: 2.6, holdSeconds: 2.2, bonusKey: 'electric', doorId: door.id, bonusMoney: 40, bonusXp: 40 });
        fxPos = { x: cx, y: 1.6, z: cz };
        break;
      }
      case 'packer_breakdown': {
        let m = null;
        for (const mm of this.machines.values()) if (mm.type === 'packer') { m = mm; break; }
        if (!m) m = pick([...this.machines.values()]);
        if (!m) return null;
        this.breakMachine(m.id, 0.34, 'event');
        payload.durationMs = 50_000; payload.machineId = m.id;
        addTask({ kind: 'hold', label: `„${m.label}“ reparieren`, x: m.x, z: m.z, r: 2.8, holdSeconds: 2.6, bonusKey: 'repair', machineId: m.id, bonusMoney: 45, bonusXp: 45 });
        fxPos = { x: m.x, y: 1.5, z: m.z };
        break;
      }
      case 'warehouse_overflow': {
        payload.durationMs = 70_000;
        const props = spawnAround('box_medium', sp.x + 2, sp.z + 4, 5, 6, { eventProp: true, eventExpiresAt: now + 100000 });
        const target = cleanup || startZone;
        addTask({ kind: 'collect', label: 'Überfülltes Lager aufräumen (5 Kartons)', x: target.x, z: target.z, r: target.r || 3, zone: target, propIds: props.slice(0, 5).map((p) => p.id), bonusMoney: 55, bonusXp: 55 });
        fxPos = { x: sp.x + 2, y: 1.3, z: sp.z + 4 };
        break;
      }
      case 'rogue_cleaner': {
        payload.durationMs = 30_000;
        const path = layout.id === 'harbor' ? { x: -18, z: 0 } : { x: 0, z: 78 };
        this.rogueCleaner = { x: path.x, z: path.z, until: now + 30_000, angle: 0, nextFxAt: now };
        fxPos = { x: path.x, y: 0.6, z: path.z };
        const target = cleanup || startZone;
        const bags = spawnAround('trash_bag', sp.x + 1, sp.z + 5, 4, 3, { eventProp: true, eventExpiresAt: now + 100000 });
        addTask({ kind: 'collect', label: 'Chaos des Reinigungsroboters beseitigen', x: target.x, z: target.z, r: target.r || 3, zone: target, propIds: bags.map((b) => b.id), bonusMoney: 40, bonusXp: 45 });
        break;
      }
      case 'escaped_chickens': {
        payload.durationMs = 60_000;
        const base = pick(scatter);
        const chickens = spawnAround('chicken', base[0], base[1], 4.5, 5, { eventProp: false, eventExpiresAt: now + 120000, variant: 0 });
        for (const c of chickens) c.eventChicken = true;
        addTask({ kind: 'capture', label: 'Entlaufene Hühner einfangen [E]', x: base[0], z: base[1], r: 5, propIds: chickens.map((c) => c.id), bonusMoney: 50, bonusXp: 55 });
        fxPos = { x: base[0], y: 0.8, z: base[1] };
        break;
      }
      case 'surprise_inspection': {
        payload.durationMs = 60_000;
        const pts = [];
        for (let i = 0; i < 3; i++) {
          const s = scatter[(i * 5 + 2) % scatter.length];
          const safe = this.findSafeSpot(s[0], s[1], 0.9, 0.2, 1.4);
          pts.push({ x: safe.x, z: safe.z, r: 1.9, done: false, progress: 0, hold: 1.2 });
        }
        addTask({ kind: 'hold', label: 'Inspektionspunkte prüfen und Mängel beheben', x: pts[0].x, z: pts[0].z, r: 2.2, points: pts, holdSeconds: 1.2, bonusKey: 'manage', bonusMoney: 55, bonusXp: 65 });
        fxPos = { x: pts[0].x, y: 1.4, z: pts[0].z };
        break;
      }
      case 'giant_packages': {
        payload.durationMs = 90_000;
        const props = spawnAround('huge_parcel', sp.x + 2, sp.z + 5, 4.5, 3, { eventProp: true, eventExpiresAt: now + 120000 });
        const target = truckZone;
        addTask({ kind: 'collect', label: 'Riesenpakete zu zweit verladen', x: target.x, z: target.z, r: target.r || 3.2, zone: target, propIds: props.map((p) => p.id), bonusMoney: 65, bonusXp: 70 });
        fxPos = { x: sp.x + 2, y: 1.4, z: sp.z + 5 };
        break;
      }
      case 'stuck_elevator': {
        payload.durationMs = 30_000;
        this.elevator.disabledUntil = now + payload.durationMs;
        this.env.elevatorDisabledUntil = now + payload.durationMs;
        const dk = layout.elevatorDeck; const cx = (dk.x1 + dk.x2) / 2, cz = (dk.z1 + dk.z2) / 2;
        addTask({ kind: 'hold', label: 'Feststeckenden Aufzug befreien', x: cx, z: cz, r: 3.4, holdSeconds: 2.4, bonusKey: 'electric', elevatorFix: true, bonusMoney: 45, bonusXp: 45 });
        fxPos = { x: cx, y: this.elevator.y + 1.4, z: cz };
        break;
      }
      case 'collapsed_box_tower': {
        payload.durationMs = 75_000;
        const props = spawnAround('box_small', sp.x - 2, sp.z + 4, 3.4, 5, { eventProp: true, eventExpiresAt: now + 100000 });
        const big = spawnAt('box_large', sp.x - 2, sp.z + 4, { eventProp: true, eventExpiresAt: now + 100000 });
        if (big) props.push(big);
        const target = cleanup || startZone;
        addTask({ kind: 'collect', label: 'Umgefallenen Kartonturm aufräumen (4 Kartons)', x: target.x, z: target.z, r: target.r || 3, zone: target, propIds: props.slice(0, 4).map((p) => p.id), bonusMoney: 40, bonusXp: 45 });
        fxPos = { x: sp.x - 2, y: 1.2, z: sp.z + 4 };
        break;
      }
      case 'crane_fault': {
        let crane = null;
        for (const v of this.vehicles.values()) if (v.def.crane) { crane = v; break; }
        if (!crane) return null;
        crane.craneDisabledUntil = now + 35_000;
        this.damageVehicle(crane.id, Math.min(crane.health, 0.5), 'event');
        payload.durationMs = 35_000; payload.vehicleId = crane.id;
        addTask({ kind: 'hold', label: `${crane.def.name} neu starten`, x: crane.x, z: crane.z, r: 4.0, holdSeconds: 2.6, bonusKey: 'repair', craneId: crane.id, bonusMoney: 50, bonusXp: 55 });
        fxPos = { x: crane.x, y: 4, z: crane.z };
        break;
      }
      default:
        return null;
    }
    payload.tasks = tasks.map((t) => this._eventTaskView(t));
    this.pushFx({ t: 'event', event: type, x: fxPos.x, y: fxPos.y, z: fxPos.z, beltId: payload.beltId });
    return payload;
  };

  // ------------------------------------------------------------ Schäden, Reparaturen, Traps, RC

  World.prototype.damageVehicle = function damageVehicle(id, health, cause = null) {
    const v = this.vehicles.get(id);
    if (!v) return false;
    v.health = clamp(Math.min(v.health, health), 0, 1);
    v.lastDamageAt = Date.now();
    if (v.driverId) {
      this.room?.notify?.(v.driverId, `${v.def.name} beschädigt (${Math.round(v.health * 100)} %). Zur Werkstatt fahren und [E] drücken!`, 'warn');
    }
    this.pushFx({ t: 'vehicleDamage', vid: v.id, x: v.x, y: 1.0, z: v.z, health: v.health });
    return true;
  };

  World.prototype.setVehicleDamage = function setVehicleDamage(id, health) { return this.damageVehicle(id, health, 'set'); };

  World.prototype._updateRepairs = function updateRepairs(now, dt) {
    for (const veh of this.vehicles.values()) {
      if (veh.health >= 0.99 || !veh.repairBy) {
        if (veh.repairBy && veh.health >= 0.99) { veh.repairBy = null; }
        continue;
      }
      const by = this.room.players.get(veh.repairBy);
      const def = veh.def;
      const stations = this.layout.repairStations || [];
      const nearStation = stations.some((s) => Math.hypot(veh.x - s.x, veh.z - s.z) <= (s.radius || 4.0));
      const byProf = by ? PROFESSION_BY_ID[by.profile.activeProfession] : null;
      const canRepair = by && by.connected && !by.state.ragdoll && (nearStation || by.profile.activeProfession === 'mechaniker');
      if (!canRepair || Math.hypot(by.state.x - veh.x, by.state.z - veh.z) > 6.2) {
        veh.repairBy = null;
        continue;
      }
      const bonus = byProf?.bonus?.repair || 1;
      veh.health = Math.min(1, veh.health + dt * 0.22 * bonus);
      if (Math.random() < dt * 8) this.pushFx({ t: 'repairSpark', x: veh.x + rand(-0.6, 0.6), y: 0.8, z: veh.z + rand(-0.6, 0.6), by: by.id });
      if (veh.health >= 1) {
        veh.health = 1; veh.repairBy = null;
        this.addStat(by, 'vehiclesRepaired', 1);
        this.room?.noteContribution?.(by, null);
        this.room?.notify?.(by.id, `${def.name} vollständig repariert.`, 'success');
        this.pushFx({ t: 'repair', kind: 'vehicle', vid: veh.id, x: veh.x, y: 1.0, z: veh.z, by: by.id });
      }
    }
  };

  World.prototype._updateTraps = function updateTraps(now, dt) {
    this.traps = (this.traps || []).filter((t) => t.until > now);
    for (const trap of [...this.traps]) {
      if (trap.kind === 'bubble') {
        for (const p of this.room.players.values()) {
          if (!p.connected || p.id === trap.ownerId && now - trap.createdAt < 1800) continue;
          const st = p.state;
          if (st.vehicleId || st.ridingCarId || st.ragdoll) continue;
          if (Math.hypot(st.x - trap.x, st.z - trap.z) > trap.r) continue;
          const prot = this._checkSabotageProtection(p, now);
          if (prot.protected) continue;
          trap.hit = true;
          this._registerSabotageHit(p, this.room.players.get(trap.ownerId), now);
          this.triggerRagdoll(p, { x: rand(-1, 1), y: 1.2, z: rand(-1, 1) }, now, { cause: 'sabotage_bubble', by: trap.ownerId, ignoreImmunity: true });
          this.pushFx({ t: 'bubbles', x: trap.x, y: 0.7, z: trap.z, r: trap.r });
          break;
        }
        if (trap.hit) this.traps = this.traps.filter((t) => t !== trap);
      } else if (trap.kind === 'confetti' && !trap.popped) {
        trap.popped = true;
        this.pushFx({ t: 'confetti', x: trap.x, y: 2.2, z: trap.z, r: trap.r });
      }
    }
  };

  World.prototype._updateEventActors = function updateEventActors(now, dt) {
    // RC-Spielzeugautos fahren ihre Runden und bringen Spieler harmlos zu Fall
    for (const rc of [...(this.rcCars || [])]) {
      const car = this.props.get(rc.id);
      if (!car || car.removed || now > rc.until) { this.rcCars = this.rcCars.filter((c) => c !== rc); if (car && !car.removed) this.pushFx({ t: 'rcEnd', id: car.id }); continue; }
      if (!car.holderless) { car.holderless = true; }
      const yaw = car.yaw || 0;
      const dir = yawForward(yaw);
      car.body.setLinvel({ x: dir.x * rc.speed * car.rcDir, y: Math.min(0, car.body.linvel().y), z: dir.z * rc.speed * car.rcDir }, true);
      car.body.setAngvel({ x: 0, y: rc.turnRate * car.rcDir, z: 0 }, true);
      if (now >= (rc.nextHitAt || 0)) {
        for (const p of this.room.players.values()) {
          if (!p.connected || p.state.vehicleId || p.state.ragdoll) continue;
          if (Math.hypot(p.state.x - car.x, p.state.z - car.z) < 1.0 && Math.abs(p.state.y - (car.y - car.half[1])) < 0.8) {
            const prot = this._checkSabotageProtection(p, now);
            if (prot.protected) continue;
            rc.nextHitAt = now + 2000;
            this._registerSabotageHit(p, this.room.players.get(rc.ownerId), now);
            this.triggerRagdoll(p, { x: dir.x * 2.5, y: 1.6, z: dir.z * 2.5 }, now, { cause: 'sabotage_rc', by: rc.ownerId, ignoreImmunity: true });
            this.pushFx({ t: 'impact', x: car.x, y: car.y, z: car.z, strength: 0.4, material: 'plastic' });
            break;
          }
        }
      }
    }
    // Reinigungsroboter (Ereignis): fährt Chaoskringel und hinterlässt FX
    if (this.rogueCleaner) {
      if (now > this.rogueCleaner.until) { this.rogueCleaner = null; }
      else {
        const rc = this.rogueCleaner;
        rc.angle += dt * 1.8;
        const nx = rc.x + Math.cos(rc.angle * 1.3) * 2.2 * dt, nz = rc.z + Math.sin(rc.angle) * 2.2 * dt;
        if (!this._stepColliders || !obbCollidesWorld(nx, nz, 0.45, 0.45, 0, 0.2, 1.0, this._stepColliders, 0.05)) { rc.x = nx; rc.z = nz; }
        if (now >= (rc.nextFxAt || 0)) { rc.nextFxAt = now + 450; this.pushFx({ t: 'rogueCleaner', x: rc.x, y: 0.35, z: rc.z }); }
      }
    }
  };

  World.prototype._updateEnvironment = function updateEnvironmentV2(now, dt) {
    // Abgelaufene Banddefekte & Sabotage-Umkehrungen
    for (const [id, until] of this.env.brokenBelts) if (now >= until) this.env.brokenBelts.delete(id);
    for (const bs of this.beltStates.values()) {
      if (bs.reverseUntil && now >= bs.reverseUntil) { bs.reverseUntil = 0; bs.dir = 1; }
    }
    for (const [id, cd] of this.room?.players || []) { void id; void cd; }
    // Glatter Boden
    const slippery = now < this.env.slipperyUntil;
    if (slippery !== this._slipperyApplied) {
      this._slipperyApplied = slippery;
      try { if (this.groundCollider) this.groundCollider.setFriction(slippery ? 0.24 : 0.88); } catch { /* egal */ }
      for (const c of this.fixedColliders) {
        if (c === this.groundCollider) continue;
        try { c.setFriction(slippery ? 0.42 : 0.82); } catch { /* egal */ }
      }
    }
    // Aufzug / Schiffsplattform
    const elev = this.elevator;
    if (elev.disabledUntil && now >= elev.disabledUntil) { elev.disabledUntil = 0; this.env.elevatorDisabledUntil = 0; }
    const cfg = this.layout.elevator || { bottomY: 0, topY: 4, speed: 2.1 };
    const powered = now >= this.env.powerOutUntil;
    if (powered && now >= (elev.disabledUntil || 0) && Math.abs(elev.y - elev.target) > 0.001) {
      const step = clamp(elev.target - elev.y, -cfg.speed * dt, cfg.speed * dt);
      elev.y = clamp(elev.y + step, Math.min(cfg.bottomY, cfg.topY), Math.max(cfg.bottomY, cfg.topY));
      if (Math.abs(elev.y - elev.target) < 0.004) {
        elev.y = elev.target;
        if (elev.lastDingTarget !== elev.target) {
          elev.lastDingTarget = elev.target;
          const p = this._elevatorPanel();
          this.pushFx({ t: 'elevator', action: 'arrive', target: elev.target, x: p.cx, y: elev.y, z: p.cz });
        }
      }
    }
    // Abgelaufene Ereignis-Gegenstände
    for (const id of [...this.eventPropIds]) {
      const p = this.props.get(id);
      if (!p || !p.eventExpiresAt || now > p.eventExpiresAt) this.removeProp(id, { silent: true });
    }
    if (this.eventPropIds.size > 80) { /* begrenzen */ }
    this._updateDoors(now, dt);
    this._updateMachines(now, dt);
    this._updateRepairs(now, dt);
    this._updateTraps(now, dt);
    this._updateEventTasks(now, dt);
    this._updateEventActors(now, dt);
  };

  World.prototype._applyConveyors = function applyConveyorsV2(now, dt) {
    if (now < this.env.powerOutUntil) return;
    for (const b of this.layout.belts || []) {
      const st = this.beltStates.get(b.id) || { speed: 1, dir: 1, running: true };
      if (!st.running) continue;
      if (now < (this.env.brokenBelts.get(b.id) || 0)) continue;
      const dir = st.dir < 0 ? -1 : 1;
      const speed = b.speed * (st.speed ?? 1) * dir;
      const dx = b.dx * dir, dz = b.dz * dir;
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
        const along = v.x * dx + v.z * dz;
        const diff = speed - along;
        if (diff > 0.02) {
          const imp = Math.min(diff, 3.5) * prop.mass * 5.2 * dt;
          body.applyImpulse({ x: dx * imp, y: 0, z: dz * imp }, true);
        }
      }
    }
  };

  // ------------------------------------------------------------ Fahrzeug-Updates V2

  World.prototype._hookPose = function hookPose(veh) {
    const c = veh.def.crane;
    if (!c) return { x: veh.x, y: 1.2, z: veh.z, yaw: veh.yaw };
    const totalYaw = veh.yaw + (veh.craneYaw || 0);
    const base = vehicleLocalToWorld(veh.x, veh.z, veh.yaw, 0, c.pivotZ);
    const f = yawForward(totalYaw);
    return { x: base.x + f.x * (veh.trolley || 0), y: veh.fork, z: base.z + f.z * (veh.trolley || 0), yaw: totalYaw };
  };

  World.prototype._toggleHook = function toggleHook(veh, now) {
    if (veh.craneDisabledUntil > now) { this.room?.notify?.(veh.driverId, 'Der Kran ist gestört. Erst reparieren!', 'warn'); return; }
    if (veh.heldStack?.hook) {
      const p = this.props.get(veh.heldStack.palletId);
      veh.heldStack = null;
      if (p) {
        p.liftedBy = null; p.liftOffset = null; p.liftQuatLocal = null;
        p.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
        p.body.setRotation({ x: p.qx, y: p.qy, z: p.qz, w: p.qw }, true);
        this._setPropDynamic(p, 0, 0, 0);
        p.body.wakeUp();
        if (this.room?.noteContribution && veh.driverId) this.room.noteContribution(this.room.players.get(veh.driverId), p);
      }
      this.pushFx({ t: 'hook', vid: veh.id, locked: false, x: veh.x, y: 1.5, z: veh.z });
      return;
    }
    const hook = this._hookPose(veh);
    const reach = 2.6 + ((PROFESSION_BY_ID[this.room.players.get(veh.driverId)?.profile?.activeProfession]?.bonus?.craneLock) || 1) * 0.9;
    let best = null, bestD = reach;
    const allowed = ['shipping_container_small', 'shipping_container', 'pallet', 'box_large', 'heavy_crate', 'barrel', 'cold_box'];
    for (const p of this.props.values()) {
      if (p.removed || p.holders.length || p.liftedBy) continue;
      if (!allowed.includes(p.kind)) continue;
      const d = Math.hypot(p.x - hook.x, p.z - hook.z);
      const dy = Math.abs((p.y + p.half[1]) - hook.y);
      if (d <= bestD && dy <= 3.2 && p.mass <= 700) { bestD = d; best = p; }
    }
    if (!best) { this.room?.notify?.(veh.driverId, 'Kein Container / keine Palette unter dem Haken.', 'info'); return; }
    this._setPropKinematic(best);
    best.liftedBy = veh.id;
    veh.heldStack = { hook: true, palletId: best.id, ids: [best.id] };
    this.pushFx({ t: 'hook', vid: veh.id, locked: true, id: best.id, x: hook.x, y: hook.y, z: hook.z });
    this.room?.notify?.(veh.driverId, `${best.def.name} am Haken verriegelt. [V] zum Absetzen.`, 'success');
    if (veh.driverId) markContributorForProp(this.room, best, veh.driverId);
    void now;
  };

  World.prototype._updateHook = function updateHook(veh, now, dt) {
    if (!veh.heldStack?.hook) return;
    const p = this.props.get(veh.heldStack.palletId);
    if (!p) { veh.heldStack = null; return; }
    const hook = this._hookPose(veh);
    p.x = hook.x; p.z = hook.z;
    p.y = Math.max(hook.y - p.half[1] - 0.35, 0.95);
    const q = qYaw(hook.yaw);
    p.qx = q.x; p.qy = q.y; p.qz = q.z; p.qw = q.w; p.yaw = hook.yaw;
    p.liftOffset = { x: 0, y: -0.2, z: 0 };
    try {
      p.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
      p.body.setNextKinematicRotation(q);
    } catch { /* egal */ }
    void now; void dt;
  };

  World.prototype._toggleVehicleCoupling = function toggleVehicleCoupling(veh, now) {
    const def = veh.def;
    if (veh.towedId) { this._uncouple(veh); return; }
    if (veh.craneDisabledUntil > now) return;
    let best = null, bestD = 8.5;
    for (const other of this.vehicles.values()) {
      if (other.id === veh.id || other.towedBy || other.craneOnly || other.def.nonDrivable && other.type !== 'trailer') continue;
      let ok = false;
      if (def.canTowTrailer && other.type === 'trailer') ok = true;
      if (def.tow && ['forklift', 'palletjack', 'van', 'evan', 'wheel_loader', 'sweeper'].includes(other.type)) ok = true;
      if (!ok) continue;
      const loc = worldToVehicleLocal(veh.x, veh.z, veh.yaw, other.x, other.z);
      if (loc.z < -0.5) continue; // nur hinter dem Fahrzeug
      const d = Math.hypot(loc.x, loc.z);
      if (d < bestD) { bestD = d; best = other; }
    }
    if (!best) { this.room?.notify?.(veh.driverId, def.canTowTrailer ? 'Kein Anhänger in der Nähe (hinter dem Fahrzeug parken).' : 'Kein abschleppbares Fahrzeug hinter dir.', 'info'); return; }
    this._couple(veh, best);
    void now;
  };

  World.prototype._updateLiftV2 = function updateLiftV2(veh, def, input, now, dt, profBonus) {
    const driver = veh.driverId ? this.room.players.get(veh.driverId) : null;
    const up = input && input.forkUp && !input.forkDown;
    const down = input && input.forkDown && !input.forkUp;
    if (up) veh.fork = Math.min(def.forkMax * (def.class === 'reachstacker' ? 1.22 : 1), veh.fork + 0.82 * profBonus * dt);
    if (down) veh.fork = Math.max(0, veh.fork - 0.95 * profBonus * dt);
    if (def.tiltMax > 0) {
      if (input && input.tilt) veh.tilt = Math.min(def.tiltMax, veh.tilt + 0.38 * dt);
      else veh.tilt = Math.max(0, veh.tilt - 0.5 * dt);
    }
    if (def.liftKind === 'pallet') {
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
        if (veh.fork <= 0.06 && Math.abs(veh.tilt) < 0.07) this._detachStack(veh);
        else this._updateStack(veh);
      }
    }
    // Hochregalstapler: Fahrer bleibt sitzen
    if (driver) { /* Sitz wird im Ursprungs-Update synchronisiert */ }
  };

  World.prototype._updateVehiclesV2 = function updateVehiclesV2(now, dt) {
    for (const veh of this.vehicles.values()) {
      const def = veh.def;
      const driver = veh.driverId ? this.room.players.get(veh.driverId) : null;
      const input = driver && driver.connected ? (driver.input || {}) : null;
      const profId = driver?.profile?.activeProfession;
      const prof = PROFESSION_BY_ID[profId] || null;
      const bonus = prof?.bonus || {};

      // Motor an/aus (für Licht, Sound, Verbrauch)
      veh.lightsOn = !!driver && driver.connected && now >= this.env.powerOutUntil || (!!driver && ['forklift', 'palletjack', 'evan', 'sweeper', 'harborcrane'].includes(veh.type));
      veh.lightsOn = !!driver;

      // Heckklappen (Van & E-Transporter)
      if (veh.type === 'evan' || veh.type === 'van') {
        if (veh.doorsOpen < veh.doorsTarget) veh.doorsOpen = Math.min(veh.doorsTarget, veh.doorsOpen + 1.9 * dt);
        else if (veh.doorsOpen > veh.doorsTarget) veh.doorsOpen = Math.max(veh.doorsTarget, veh.doorsOpen - 1.9 * dt);
      }
      // Schäden begrenzen Tempo und Lenkung
      const dmgFactor = veh.health <= 0.12 ? 0 : veh.health < 0.45 ? 0.42 : veh.health < 0.78 ? 0.74 : 1;
      let maxF = def.maxFwd * dmgFactor;
      if (profId === 'lkw_fahrer') maxF *= bonus.drive || 1.12;
      if (def.class === 'forklift' && profId === 'gabelstaplerfahrer') maxF *= bonus.forkliftSpeed || 1.1;
      if (def.nonDrivable) maxF = 0;
      if (veh.health <= 0.12 && driver) {
        veh.speed = 0;
        if (!veh._deadNoticeAt || now - veh._deadNoticeAt > 5000) { veh._deadNoticeAt = now; this.notify(driver.id, `${def.name} ist fahruntüchtig! In der Werkstatt reparieren ([E] an der Station).`, 'warn'); }
      }
      if (Math.abs(veh.speed) > maxF) veh.speed = Math.sign(veh.speed) * maxF;
      if (Math.abs(veh.speed) < 0.001) veh.speed = 0;

      // Tilt-Taste als Schalter (Kupplung / Kranhaken / Container-Verriegelung)
      const tiltNow = !!(input && input.tilt);
      const tiltEdge = tiltNow && !veh._prevTilt;
      veh._prevTilt = tiltNow;
      if (tiltEdge && input) {
        if (def.crane) this._toggleHook(veh, now);
        else if (def.canTowTrailer || def.tow) this._toggleVehicleCoupling(veh, now);
        else if (veh.type === 'container_truck') {
          veh.locked = !veh.locked;
          this.notify(driver?.id, `Container-Verriegelung ${veh.locked ? 'geschlossen' : 'geöffnet'}.`, 'info');
          this.pushFx({ t: 'lock', vid: veh.id, locked: veh.locked, x: veh.x, y: 1.5, z: veh.z });
        }
      }

      if (def.crane) {
        const craneBonus = bonus.crane || 1;
        if (input && veh.craneDisabledUntil <= now) {
          const liftSpeed = 2.6 * craneBonus * dt;
          if (input.forkUp && !input.forkDown) veh.fork = Math.min(def.forkMax, veh.fork + liftSpeed);
          if (input.forkDown && !input.forkUp) veh.fork = Math.max(def.crane.minHoist, veh.fork - liftSpeed);
          if (def.nonDrivable) {
            veh.craneYaw = normAngle((veh.craneYaw || 0) + (input.steer || 0) * 1.15 * craneBonus * dt);
            veh.trolley = clamp((veh.trolley || 0) + (input.throttle || 0) * 5.0 * craneBonus * dt, 0, def.crane.maxTrolley);
          } else if (input.brake && Math.abs(veh.speed) < 0.7) {
            veh.craneYaw = normAngle((veh.craneYaw || 0) + (input.steer || 0) * 1.15 * craneBonus * dt);
            veh.trolley = clamp((veh.trolley || 0) + (input.throttle || 0) * 3.4 * craneBonus * dt, 0, def.crane.maxTrolley);
          }
        }
        this._updateHook(veh, now, dt);
      } else if (def.liftKind === 'bucket') {
        const boost = bonus.lift || 1;
        if (input) {
          if (input.forkUp && !input.forkDown) veh.fork = Math.min(def.forkMax, veh.fork + 0.62 * boost * dt);
          if (input.forkDown && !input.forkUp) veh.fork = Math.max(0, veh.fork - 0.7 * boost * dt);
          if (def.tiltMax > 0) {
            if (input.tilt) veh.tilt = Math.min(def.tiltMax, veh.tilt + 0.5 * dt);
            else veh.tilt = Math.max(0, veh.tilt - 0.45 * dt);
          }
        } else if (def.tiltMax > 0) veh.tilt = Math.max(0, veh.tilt - 0.45 * dt);
      } else if (def.liftKind === 'pallet' && !['forklift', 'palletjack'].includes(veh.type)) {
        this._updateLiftV2(veh, def, input, now, dt, bonus.lift || 1);
      }

      // Reinigungstraktor: Müll im Kehrbereich aufnehmen
      if (veh.type === 'sweeper' && driver && Math.abs(veh.speed) > 0.4) {
        const sc = def.sweep || { radius: 1.5, z: -1.4 };
        const w = vehicleLocalToWorld(veh.x, veh.z, veh.yaw, 0, sc.z);
        const rad = sc.radius * (profId === 'reinigungskraft' ? 1.2 : 1) * (1 + bonus.clean ? 0.2 : 0);
        for (const p of [...this.props.values()]) {
          if (p.removed || p.holders.length || p.liftedBy || p.riderId) continue;
          if (!['paper_ball', 'trash_bag', 'trash_bottle', 'scrap_pile', 'debris', 'foam_ball'].includes(p.kind)) continue;
          if (Math.hypot(p.x - w.x, p.z - w.z) > rad || p.y > 1.4) continue;
          this.pushFx({ t: 'sweep', x: p.x, y: p.y, z: p.z, id: p.id });
          this.removeProp(p.id, { silent: true });
          veh.sweepAcc = (veh.sweepAcc || 0) + 5;
          if (veh.sweepAcc >= 25) { this.addStat(driver, 'litterCleaned', veh.sweepAcc); veh.sweepAcc = 0; }
        }
      }
    }

    // Angehängte / abgeschleppte Fahrzeuge folgen
    for (const veh of this.vehicles.values()) {
      if (!veh.towedId) continue;
      const target = this.vehicles.get(veh.towedId);
      if (!target) { veh.towedId = null; continue; }
      if (target.driverId) { this._uncouple(veh, true); continue; }
      // Bei starkem Zug (zu weit weg) abreißen
      const dist = Math.hypot(target.x - veh.x, target.z - veh.z);
      const isTrailer = target.type === 'trailer';
      const ideal = (isTrailer ? (this._hitchLocal(veh) + target.def.halfZ - 0.2) : (veh.def.halfZ + target.def.halfZ + 0.55));
      if (dist > ideal + 6) { this._uncouple(veh, true); continue; }
      this._placeTowed(veh, target);
      target.wheelSpin = (target.wheelSpin || 0) + (veh.speed * dt) / 0.34;
    }
  };

  // Override: Ursprungs-Update + V2
  World.prototype._updateVehicles = function updateVehiclesCombined(now, dt) {
    // Tilt wird in V2 als Schalter genutzt – Ursprung behandelt Tilt nur für Gabeln (isLift forklift/palletjack),
    // daher ist die Reihenfolge sicher.
    origUpdateVehicles.call(this, now, dt);
    this._updateVehiclesV2(now, dt);
  };

  // ------------------------------------------------------------ Interaktion V2

  World.prototype.interact = function interactV2(player, now) {
    const st = player.state;
    if (st.ragdoll) return;

    if (st.vehicleId) {
      const veh = this.vehicles.get(st.vehicleId);
      if (!veh) return;
      if ((veh.type === 'van' || veh.type === 'evan') && Math.abs(veh.speed) < 0.5) {
        veh.doorsTarget = veh.doorsTarget > 0.5 ? 0 : 1;
        this.pushFx({ t: 'doors', vid: veh.id, open: veh.doorsTarget > 0.5, x: veh.x, y: 0.6, z: veh.z });
        this.notify(player.id, `Heckklappen werden ${veh.doorsTarget > 0.5 ? 'geöffnet' : 'geschlossen'} …`, 'info');
      } else if (veh.def.canTowTrailer || veh.def.tow) {
        this._toggleVehicleCoupling(veh, now);
      } else if (veh.type === 'container_truck') {
        veh.locked = !veh.locked;
        this.notify(player.id, `Container-Verriegelung ${veh.locked ? 'geschlossen' : 'geöffnet'}.`, 'info');
      } else if (veh.def.crane) {
        this._toggleHook(veh, now);
      } else if (veh.type === 'forklift' || veh.type === 'reach_stacker') {
        this.notify(player.id, 'Gabel: [R] heben, [C] senken, [V] neigen. Mit [F] aussteigen.', 'info');
      }
      return;
    }
    if (st.ridingCartId) { this.dismountCart(player, now); return; }

    const candidates = [];
    // 1) Aufzug / Schiffsplattform
    const panel = this._elevatorPanel();
    const insideDeck = isInsideShaftDeck(st.x, st.z, this.layout);
    const dElev = pointToRectDist(st.x, st.z, panel.deck);
    const callRange = this.layout.interact?.elevatorCallRange || INTERACT_RULES.elevatorCallRange;
    if (insideDeck || (dElev <= callRange && !player.holdingId)) {
      candidates.push({ kind: 'elevator', dist: insideDeck ? 0 : dElev });
    }
    // 2) Kaputte automatische Tore
    for (const door of this.doors.values()) {
      if (!door.broken) continue;
      const dd = pointToRectDist(st.x, st.z, door.def);
      if (dd <= 2.6) candidates.push({ kind: 'doorRepair', door, dist: dd + 0.02 });
    }
    // 3) Maschinen
    for (const m of this.machines.values()) {
      const d = Math.hypot(st.x - m.x, st.z - m.z);
      if (d <= Math.max(m.hx, m.hz) + 2.0) candidates.push({ kind: 'machine', machine: m, dist: d + 0.1 });
    }
    // 3b) Förderbänder: Richtung und Geschwindigkeit per [E] umstellen
    for (const b of this.layout.belts || []) {
      const d = Math.hypot(st.x - b.cx, st.z - b.cz);
      if (d <= Math.max((b.len || 4) / 2, b.w || 1.3) + 2.0) candidates.push({ kind: 'belt', belt: b, dist: d + 0.15 });
    }
    // 4) Fahrzeugreparatur (an Reparaturstation oder als Mechaniker)
    const prof = player.profile.activeProfession;
    for (const v of this.vehicles.values()) {
      if ((v.health ?? 1) >= 0.99) continue;
      const d = Math.hypot(st.x - v.x, st.z - v.z);
      const nearStation = (this.layout.repairStations || []).some((s) => Math.hypot(v.x - s.x, v.z - s.z) <= (s.radius || 4.0));
      if (d <= 4.6 && (nearStation || prof === 'mechaniker')) candidates.push({ kind: 'vehicleRepair', vehicle: v, dist: d + 0.05 });
    }
    // 5) Berufs-Stationen
    for (const s of this.layout.professionStations || []) {
      const d = Math.hypot(st.x - s.x, st.z - s.z);
      if (d <= 2.3) candidates.push({ kind: 'profession', station: s, dist: d + 0.2 });
    }
    // 6) Hühner einfangen (Ereignis)
    for (const p of this.props.values()) {
      if (p.removed || p.kind !== 'chicken' || p.holders.length) continue;
      const d = Math.hypot(p.x - st.x, p.z - st.z);
      if (d <= 2.5 && Math.abs(p.y - st.y) < 1.6) candidates.push({ kind: 'chicken', prop: p, dist: d + 0.1 });
    }
    // 7) Heckklappen (Van / E-Transporter)
    for (const v of this.vehicles.values()) {
      if (!(v.type === 'van' || v.type === 'evan')) continue;
      const loc = worldToVehicleLocal(v.x, v.z, v.yaw, st.x, st.z);
      if (loc.z > 1.2 && Math.abs(loc.x) < 2.0) {
        const dist = Math.hypot(loc.x, loc.z - 2.4);
        if (dist <= 2.3) { candidates.push({ kind: 'vanDoors', vehicle: v, dist: dist + 0.1 }); break; }
      }
    }
    // 8) Wagen
    if (!player.holdingId) {
      for (const prop of this.props.values()) {
        if (prop.removed || !prop.def.rideable || prop.holders.length > 0 || prop.liftedBy) continue;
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
    const profOf = (pl) => PROFESSION_BY_ID[pl.profile.activeProfession] || null;

    if (c.kind === 'elevator') {
      if (now < this.elevator.disabledUntil) {
        this.notify(player.id, `Der Aufzug ist außer Betrieb (noch ${Math.ceil((this.elevator.disabledUntil - now) / 1000)} s). Ein Elektriker kann ihn zurücksetzen.`, 'warn');
        return;
      }
      const cfg = this.layout.elevator || { bottomY: 0, topY: 4 };
      const lo = Math.min(cfg.bottomY, cfg.topY), hi = Math.max(cfg.bottomY, cfg.topY);
      let target;
      if (insideDeck) {
        const cur = this.elevator.y;
        target = Math.abs(cur - hi) < 0.3 ? lo : hi;
      } else {
        // Nächste Haltestelle zur Spielerhöhe anfahren
        target = Math.abs(st.y - hi) <= Math.abs(st.y - lo) + 0.2 ? hi : lo;
        if (Math.abs(this.elevator.y - target) < 0.04) {
          // Steht bereits hier: zur anderen Ebene rufen
          target = Math.abs(target - hi) < 0.1 ? lo : hi;
        }
      }
      this.elevator.target = target;
      this.pushFx({ t: 'elevator', action: 'call', target, x: panel.cx, y: this.elevator.y, z: panel.cz });
      this.notify(player.id, `${cfg.platform ? 'Schiffsplattform' : 'Aufzug'} fährt ${target > this.elevator.y ? 'nach oben' : 'nach unten'}.`, 'info');
      return;
    }
    if (c.kind === 'doorRepair') {
      const door = c.door;
      if (door.repairBy === player.id) { this.notify(player.id, 'Tor wird bereits repariert …', 'info'); return; }
      door.repairBy = player.id;
      const bonus = profOf(player)?.bonus?.electric || 1;
      if (bonus >= 1.5) door.repairProgress = Math.max(door.repairProgress, 0.55);
      this.notify(player.id, `Tor „${door.def.label}“ wird repariert …`, 'info');
      return;
    }
    if (c.kind === 'machine') {
      const m = c.machine;
      if (m.broken) {
        m.repairBy = player.id;
        const bonus = profOf(player)?.bonus?.electric || profOf(player)?.bonus?.repair || 1;
        if (bonus >= 1.5) m.repairProgress = Math.max(m.repairProgress, 0.45);
        this.notify(player.id, `„${m.label}“ wird repariert … (bleib in der Nähe)`, 'info');
        return;
      }
      if (m.type === 'lift') {
        m.platformTarget = m.platformTarget > 0.5 ? 0 : 1.2;
        this.pushFx({ t: 'machine', id: m.id, action: 'lift', up: m.platformTarget > 0.5, x: m.x, y: 0.5, z: m.z });
        this.notify(player.id, `Hebebühne ${m.platformTarget > 0.5 ? 'fährt aus' : 'fährt ein'}.`, 'info');
      } else if (m.type === 'packer') {
        this.room?.noteContribution?.(player, null);
        m.lastUsedAt = now;
        this.pushFx({ t: 'machine', id: m.id, action: 'pack', x: m.x, y: 1.2, z: m.z });
        this.notify(player.id, `„${m.label}“ verpackt Pakete.`, 'info');
      } else {
        m.running = !m.running;
        this.notify(player.id, `„${m.label}“ ${m.running ? 'eingeschaltet' : 'ausgeschaltet'}.`, 'info');
      }
      this.pushFx({ t: 'machine', id: m.id, action: m.running ? 'on' : 'off', x: m.x, y: 1.2, z: m.z });
      return;
    }
    if (c.kind === 'belt') {
      const b = c.belt;
      const bs = this.beltStates.get(b.id) || { id: b.id, speed: 1, dir: 1, running: true, reverseUntil: 0 };
      if (!bs.running) { bs.running = true; bs.dir = 1; bs.speed = 1; }
      else if (bs.dir === 1 && bs.speed === 1) bs.dir = -1;
      else if (bs.dir === -1) { bs.dir = 1; bs.speed = 1.5; }
      else if (bs.speed === 1.5) bs.speed = 0.5;
      else { bs.dir = 1; bs.speed = 1; }
      bs.reverseUntil = 0;
      this.beltStates.set(b.id, bs);
      this.pushFx({ t: 'machine', id: b.id, action: 'belt', x: b.cx, y: b.top, z: b.cz });
      this.notify(player.id, `Förderband ${b.name || b.id}: ${bs.dir < 0 ? 'rückwärts' : 'vorwärts'}, Tempo ${Math.round(bs.speed * 100)} %.`, 'info');
      return;
    }
    if (c.kind === 'vehicleRepair') {
      const v = c.vehicle;
      if (v.driverId) { this.notify(player.id, 'Fahrer muss aussteigen, bevor repariert wird.', 'warn'); return; }
      v.repairBy = player.id;
      const bonus = profOf(player)?.bonus?.repair || 1;
      if (bonus >= 1.5) v.health = Math.min(1, v.health + 0.08);
      this.notify(player.id, `${v.def.name} wird repariert … (${Math.round(v.health * 100)} %)`, 'info');
      return;
    }
    if (c.kind === 'profession') {
      const res = this.room?.changeProfession?.(this.room.players.get(player.id), c.station.profession);
      if (res && !res.ok) this.notify(player.id, res.error, 'warn');
      return;
    }
    if (c.kind === 'chicken') {
      const p = c.prop;
      this.pushFx({ t: 'chickenCaught', x: p.x, y: p.y, z: p.z, by: player.id });
      const task = [...this.eventTasks.values()].find((t) => !t.done && t.kind === 'capture' && t.propIds.includes(p.id));
      if (task) { task.contributors.add(player.id); task.doneMap.set(p.id, 1); }
      this.removeProp(p.id, { silent: true });
      this.notify(player.id, 'Huhn eingefangen! 🐔', 'success');
      this.pushFx({ t: 'sounds', sound: 'chicken', x: p.x, y: p.y, z: p.z });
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
    if (c.kind === 'cart') { this.mountCart(player, c.prop, now); }
  };

  // ------------------------------------------------------------ Umgebungszustand & Netzwerk

  World.prototype.getEnvState = function getEnvStateV2(now = this.now) {
    const broken = [];
    for (const [id, until] of this.env.brokenBelts) if (now < until) broken.push(id);
    const doors = [...this.doors.values()].map((d) => [d.id, Math.round(d.t * 20) / 20, d.broken ? 1 : 0, Math.round((d.repairProgress || 0) * 10) / 10]);
    const machines = [...this.machines.values()].map((m) => [
      m.id, m.running ? 1 : 0, m.broken ? 1 : 0, Math.round(m.angle * 20) / 20,
      Math.round((m.platformY || 0) * 20) / 20, Math.round((m.repairProgress || 0) * 10) / 10, m.powered ? 1 : 0, Math.round((m.progress || 0) * 10) / 10,
    ]);
    const beltStates = [...this.beltStates.values()].map((b) => [b.id, b.dir, b.speed, b.running ? 1 : 0]);
    const tasks = [...this.eventTasks.values()].map((t) => this._eventTaskView(t));
    const traps = this.traps.filter((t) => t.until > now).map((t) => [t.id, t.kind, r3(t.x), r3(t.z), t.r]);
    const rc = (this.rcCars || []).filter((r) => r.until > now).map((r) => r.id);
    return {
      powerOut: now < this.env.powerOutUntil,
      slippery: now < this.env.slipperyUntil,
      brokenBelts: broken,
      elevatorDisabled: now < this.elevator.disabledUntil,
      powerOutRemainingMs: Math.max(0, this.env.powerOutUntil - now),
      slipperyRemainingMs: Math.max(0, this.env.slipperyUntil - now),
      elevatorDisabledRemainingMs: Math.max(0, this.elevator.disabledUntil - now),
      doors, machines, beltStates, tasks, traps, rc,
      rogue: this.rogueCleaner && this.rogueCleaner.until > now ? [r3(this.rogueCleaner.x), r3(this.rogueCleaner.z)] : null,
      mapId: this.layout.id,
    };
  };

  World.prototype._envKey = function envKeyV2(now) {
    const e = this.getEnvState(now);
    return `${e.powerOut ? 1 : 0}|${e.slippery ? 1 : 0}|${e.brokenBelts.join(',')}|${e.elevatorDisabled ? 1 : 0}|${JSON.stringify(e.doors)}|${JSON.stringify(e.machines)}|${JSON.stringify(e.beltStates)}|${JSON.stringify(e.tasks)}|${JSON.stringify(e.traps)}|${e.rogue ? e.rogue.join(',') : ''}`;
  };

  World.prototype.serializeVehicle = function serializeVehicleV2(v) {
    return [
      v.id, r3(v.x), r3(v.z), r4(v.yaw), Math.round(v.speed * 100) / 100, Math.round(v.steer * 100) / 100,
      Math.round(v.fork * 1000) / 1000, Math.round(v.tilt * 1000) / 1000, Math.round(v.wheelSpin * 100) / 100,
      Math.round(v.doorsOpen * 100) / 100, v.driverId || null, v.heldStack ? (v.heldStack.hook ? 2 : 1) : 0,
      r3(v.health ?? 1), r4(v.craneYaw || 0), r3(v.trolley || 0), v.locked ? 1 : 0,
      v.towedId || null, v.craneDisabledUntil > this.now ? 1 : 0,
    ];
  };

  World.prototype.getFullState = function getFullStateV2(now = this.now) {
    return {
      t: now,
      mapId: this.layout.id,
      elevatorY: this.elevator.y,
      env: this.getEnvState(now),
      props: [...this.props.values()].map((p) => this.fullProp(p)),
      vehicles: [...this.vehicles.values()].map((v) => this.serializeVehicle(v)),
    };
  };

  World.prototype.buildSnapshot = function buildSnapshotV2(player, now, tick, changedSet, heartbeat = false) {
    const st = player.state;
    if (!player.knownProps) player.knownProps = new Set();
    const known = player.knownProps;
    const radius = (this.layout.id === 'harbor' ? 58 : 50);
    const r2 = radius * radius;
    const props = [];
    const newProps = [];
    for (const p of this.props.values()) {
      const dx = p.x - st.x, dz = p.z - st.z;
      if (dx * dx + dz * dz > r2) { if (known.has(p.id)) known.delete(p.id); continue; }
      if (!known.has(p.id)) { known.add(p.id); newProps.push(this.fullProp(p)); }
      else if (heartbeat || changedSet.has(p.id)) props.push(this._propDelta(p));
    }
    const players = [];
    for (const pl of this.room.players.values()) if (pl.connected) players.push(this.serializePlayer(pl, now));
    return {
      t: now, tick, players,
      vehicles: [...this.vehicles.values()].map((v) => this.serializeVehicle(v)),
      props, newProps,
      elevatorY: Math.round(this.elevator.y * 1000) / 1000,
    };
  };

  World.prototype.isPropInVanCargo = function isPropInVanCargoV2(van, prop) {
    if (!van) return false;
    const bay = van.def.cargo || (van.type === 'van' || van.type === 'evan' ? CARGO_BAY : null);
    if (!bay) return false;
    const loc = worldToVehicleLocal(van.x, van.z, van.yaw, prop.x, prop.z);
    if (Math.abs(loc.x) > bay.x2 + 0.08) return false;
    if (loc.z < bay.z1 + 0.05 || loc.z > bay.z2 + 0.25) return false;
    const bottom = prop.y - prop.half[1];
    if (bottom < bay.floorTop - 0.25 || bottom > bay.floorTop + 1.0) return false;
    if (prop.y + prop.half[1] > bay.yTop + 0.1) return false;
    return true;
  };

  World.prototype.isPropInVehicleCargo = function isPropInVehicleCargo(veh, prop) {
    if (!veh) return false;
    if (veh.type === 'van' || veh.type === 'evan' || veh.type === 'trailer') {
      if (veh.doorsOpen !== undefined && (veh.type === 'van' || veh.type === 'evan') && veh.doorsOpen <= 0.35) return false;
      return this.isPropInVanCargo(veh, prop);
    }
    return false;
  };

  World.prototype.syncProfession = function syncProfession(member) {
    if (!member) return;
    this.pushFx({ t: 'profession', pid: member.id, profession: member.profile.activeProfession });
  };

  World.prototype.dispose = function disposeV2() {
    for (const t of [this.autoLobbyTimer, this.autoStartTimer]) { /* nicht hier */ }
    for (const id of [...(this.eventPropIds || [])]) { /* wird mit Welt freigegeben */ void id; }
    this.eventTasks?.clear?.();
    this.traps = [];
    this.rcCars = [];
    origDispose.call(this);
  };
}
