// Disaster Company 3D – gemeinsame Bewegungs- und Kollisionslogik.
// Wird vom Server (autoritativ) und vom Client (Vorhersage) identisch verwendet.

import { STEP_HEIGHT, getFloorHeight } from './layout.js';

export const PLAYER_RADIUS = 0.38;
export const PLAYER_HEIGHT = 1.78;
export const WALK_SPEED = 4.3;
export const SPRINT_SPEED = 6.6;
export const JUMP_SPEED = 6.4;
export const PLAYER_GRAVITY = 20;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Kreis gegen achsenparalleles Rechteck (2D). Liefert Korrekturvektor oder null. */
export function circleVsAabb(px, pz, r, c) {
  const nx = clamp(px, c.x1, c.x2);
  const nz = clamp(pz, c.z1, c.z2);
  let dx = px - nx;
  let dz = pz - nz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    const push = r - d;
    return { x: (dx / d) * push, z: (dz / d) * push };
  }
  // Mittelpunkt liegt im Rechteck: zur nächsten Seite herausschieben.
  const dl = px - c.x1 + r;
  const dr = c.x2 - px + r;
  const dt = pz - c.z1 + r;
  const db = c.z2 - pz + r;
  const m = Math.min(dl, dr, dt, db);
  if (m === dl) return { x: -dl, z: 0 };
  if (m === dr) return { x: dr, z: 0 };
  if (m === dt) return { x: 0, z: -dt };
  return { x: 0, z: db };
}

export function overlapsVertically(c, feetY) {
  // Kollision nur, wenn die Wand den Körper zwischen Knie und Kopfhöhe schneidet.
  // Niedrige Hindernisse (bis STEP_HEIGHT) werden als Stufe behandelt.
  return c.y0 < feetY + PLAYER_HEIGHT - 0.08 && c.y1 > feetY + STEP_HEIGHT - 0.18;
}

/** Schiebt einen Kreis aus allen statischen/flüchtigen Rechtecken heraus. */
export function resolveCircle(px, pz, r, feetY, colliders) {
  let x = px, z = pz;
  let pushX = 0, pushZ = 0;
  for (let pass = 0; pass < 2; pass++) {
    let any = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!overlapsVertically(c, feetY)) continue;
      // Schneller AABB-Vorfilter
      if (x + r < c.x1 || x - r > c.x2 || z + r < c.z1 || z - r > c.z2) continue;
      const push = circleVsAabb(x, z, r, c);
      if (push) {
        x += push.x;
        z += push.z;
        pushX += push.x;
        pushZ += push.z;
        any = true;
      }
    }
    if (!any) break;
  }
  return { x, z, pushX, pushZ };
}

/** Kreis gegen gedrehtes Rechteck (OBB) – für Fahrzeuge als Hindernis. */
export function circleOverlapsObb(px, pz, r, cx, cz, hx, hz, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = px - cx, dz = pz - cz;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = clamp(lx, -hx, hx);
  const qz = clamp(lz, -hz, hz);
  const ex = lx - qx, ez = lz - qz;
  return ex * ex + ez * ez < r * r;
}

/**
 * SAT-Test: gedrehtes Rechteck (OBB) gegen AABB in der XZ-Ebene.
 * yaw folgt der Three.js-Konvention (Gieren um Y).
 */
export function obbOverlapsAabb(cx, cz, hx, hz, yaw, c) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  // Achsen: Welt-X, Welt-Z, lokale X-Achse (cos,-sin), lokale Z-Achse (sin,cos)
  const acx = (c.x1 + c.x2) / 2, acz = (c.z1 + c.z2) / 2;
  const ahx = (c.x2 - c.x1) / 2, ahz = (c.z2 - c.z1) / 2;
  const dx = cx - acx, dz = cz - acz;
  // Welt-X
  if (Math.abs(dx) > ahx + Math.abs(cos) * hx + Math.abs(sin) * hz) return false;
  // Welt-Z
  if (Math.abs(dz) > ahz + Math.abs(sin) * hx + Math.abs(cos) * hz) return false;
  // lokale X-Achse (cos, -sin)
  const ax = cos, az = -sin;
  if (Math.abs(dx * ax + dz * az) > hx + ahx * Math.abs(ax) + ahz * Math.abs(az)) return false;
  // lokale Z-Achse (sin, cos)
  const bx = sin, bz = cos;
  if (Math.abs(dx * bx + dz * bz) > hz + ahx * Math.abs(bx) + ahz * Math.abs(bz)) return false;
  return true;
}

/** Prüft OBB gegen alle Kollisionsflächen, deren Höhenbereich sich mit [y0,y1] überschneidet. */
export function obbCollidesWorld(cx, cz, hx, hz, yaw, y0, y1, colliders, margin = 0) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.y1 <= y0 + 0.04 || c.y0 >= y1 - 0.04) continue;
    if (obbOverlapsAabb(cx, cz, hx + margin, hz + margin, yaw, c)) return c;
  }
  return null;
}

/** Punkt-in-OBB-Test (mit optionalem Rand). */
export function pointInObb(px, pz, cx, cz, hx, hz, yaw, margin = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = px - cx, dz = pz - cz;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= hx + margin && Math.abs(lz) <= hz + margin;
}

/** Transformiert einen Weltpunkt in das lokale Koordinatensystem eines OBB. */
export function worldToLocal2D(px, pz, cx, cz, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = px - cx, dz = pz - cz;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** Transformiert lokale 2D-Koordinaten in die Welt. */
export function localToWorld2D(lx, lz, cx, cz, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c };
}

/** Einheitlicher Vorwärtsvektor für Gierwinkel yaw (Three.js: -Z ist vorn). */
export function yawForward(yaw) {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

export function yawRight(yaw) {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

export function makePlayerMovementState(x, y, z, yaw = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, yaw, grounded: true, jumpLock: false };
}

/**
 * Führt einen festen Bewegungszeitschritt aus (identisch auf Server & Client).
 * input: { moveX, moveZ, yaw, jump, sprint }
 * ctx:   { colliders, elevatorY, slippery, layout }
 */
export function stepPlayerMovement(state, input, dt, ctx) {
  const out = { jumped: false, landed: false, collided: false };
  const mx = clamp(Number(input.moveX) || 0, -1, 1);
  const mz = clamp(Number(input.moveZ) || 0, -1, 1);
  const yaw = Number.isFinite(input.yaw) ? input.yaw : state.yaw;
  const f = yawForward(yaw);
  const r = yawRight(yaw);
  let dx = r.x * mx + f.x * mz;
  let dz = r.z * mx + f.z * mz;
  const len = Math.hypot(dx, dz);
  if (len > 1) { dx /= len; dz /= len; }
  const moving = len > 0.05;
  const sprint = !!input.sprint && mz > -0.2;
  const maxSpeed = sprint ? SPRINT_SPEED : WALK_SPEED;
  const slippery = !!ctx.slippery;
  const accel = state.grounded ? (slippery ? 11 : 42) : 14;
  const decel = state.grounded ? (slippery ? 2.2 : 34) : 2.5;
  const targetVx = dx * maxSpeed;
  const targetVz = dz * maxSpeed;
  const rate = (moving ? accel : decel) * dt;
  const dvx = targetVx - state.vx;
  const dvz = targetVz - state.vz;
  const dvLen = Math.hypot(dvx, dvz);
  if (dvLen <= rate) { state.vx = targetVx; state.vz = targetVz; }
  else { state.vx += (dvx / dvLen) * rate; state.vz += (dvz / dvLen) * rate; }

  // Sprung
  if (!input.jump) state.jumpLock = false;
  if (input.jump && !state.jumpLock && state.grounded) {
    state.vy = JUMP_SPEED;
    state.grounded = false;
    state.jumpLock = true;
    out.jumped = true;
  }

  const colliders = ctx.colliders || [];
  const oldX = state.x, oldZ = state.z;

  // Horizontale Achsen getrennt bewegen und herauslösen (gleiten an Wänden entlang)
  if (state.vx !== 0) {
    let nx = state.x + state.vx * dt;
    const res = resolveCircle(nx, state.z, PLAYER_RADIUS, state.y, colliders);
    if (Math.abs(res.pushX) > 1e-5) {
      if (state.vx * res.pushX < 0) state.vx = 0;
      out.collided = true;
    }
    state.x = res.x;
  }
  if (state.vz !== 0) {
    let nz = state.z + state.vz * dt;
    const res = resolveCircle(state.x, nz, PLAYER_RADIUS, state.y, colliders);
    if (Math.abs(res.pushZ) > 1e-5) {
      if (state.vz * res.pushZ < 0) state.vz = 0;
      out.collided = true;
    }
    state.z = res.z;
  }
  // Sicherheitskorrektur, falls bewegliche Hindernisse (Fahrzeuge) den Spieler überlappen
  const fix = resolveCircle(state.x, state.z, PLAYER_RADIUS, state.y, colliders);
  state.x = fix.x; state.z = fix.z;

  const elevatorY = Number.isFinite(ctx.elevatorY) ? ctx.elevatorY : 0;
  const layout = ctx.layout || null;
  const floor = getFloorHeight(state.x, state.z, state.y, elevatorY, layout);

  if (state.grounded) {
    const drop = state.y - floor;
    const rise = floor - state.y;
    if (rise >= 0 && rise <= STEP_HEIGHT) {
      state.y = floor; // Treppe / Stufe hinauf
    } else if (drop > 0.01 && drop <= 0.62) {
      state.y = floor; // Treppe / kleine Stufe hinunter
    } else if (drop > 0.62) {
      state.grounded = false; // Kante: fallen
      state.vy = 0;
      out.jumped = false;
    } else {
      state.y = floor;
    }
    if (state.grounded) state.vy = 0;
  }
  if (!state.grounded) {
    state.vy -= PLAYER_GRAVITY * dt;
    if (state.vy < -30) state.vy = -30;
    const newY = state.y + state.vy * dt;
    const ground = getFloorHeight(state.x, state.z, state.y, elevatorY, layout);
    if (state.vy <= 0 && newY <= ground + 0.0001) {
      state.y = ground;
      state.vy = 0;
      state.grounded = true;
      out.landed = true;
    } else {
      state.y = newY;
    }
  }

  state.yaw = yaw;
  const moved = Math.hypot(state.x - oldX, state.z - oldZ);
  return { state, moved, events: out };
}

/** Kürzt Eingaben vom Client und entfernt ungültige Werte. */
export function sanitizeInput(raw, fallbackYaw = 0) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    seq: Number.isFinite(r.seq) ? Math.floor(r.seq) : 0,
    moveX: clamp(Number(r.moveX) || 0, -1, 1),
    moveZ: clamp(Number(r.moveZ) || 0, -1, 1),
    yaw: Number.isFinite(r.yaw) ? Math.atan2(Math.sin(r.yaw), Math.cos(r.yaw)) : fallbackYaw,
    jump: !!r.jump,
    sprint: !!r.sprint,
    throttle: clamp(Number(r.throttle) || 0, -1, 1),
    steer: clamp(Number(r.steer) || 0, -1, 1),
    brake: !!r.brake,
    forkUp: !!r.forkUp,
    forkDown: !!r.forkDown,
    tilt: !!r.tilt,
  };
}
