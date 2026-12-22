import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYER_RADIUS, SPRINT_SPEED, WALK_SPEED, makePlayerMovementState, stepPlayerMovement, sanitizeInput,
} from '../shared/movement.js';

const DT = 1 / 60;
const CTX = { colliders: [], elevatorY: 0, slippery: false };

function run(state, input, steps, ctx = CTX) {
  for (let i = 0; i < steps; i++) stepPlayerMovement(state, { moveX: 0, moveZ: 0, jump: false, sprint: false, ...input }, DT, ctx);
  return state;
}

test('Vorwärtslaufen erreicht ungefähr die Gehgeschwindigkeit', () => {
  const s = makePlayerMovementState(-28.8, 0, -12, 0);
  run(s, { moveZ: 1, yaw: 0 }, 60);
  const dist = Math.hypot(s.x + 28.8, s.z + 12);
  assert.ok(s.z < -12, 'Spieler muss in Blickrichtung (-Z) laufen');
  assert.ok(dist > WALK_SPEED * 0.85 && dist < WALK_SPEED * 1.05, `Laufstrecke ${dist.toFixed(2)} m unerwartet`);
  assert.ok(Math.abs(s.x + 28.8) < 0.01);
  assert.equal(s.grounded, true);
});

test('Rennen ist deutlich schneller als Gehen', () => {
  const walk = run(makePlayerMovementState(-28.8, 0, -12, 0), { moveZ: 1, yaw: 0 }, 90);
  const sprint = run(makePlayerMovementState(-28.8, 0, -12, 0), { moveZ: 1, yaw: 0, sprint: true }, 90);
  const dWalk = Math.abs(walk.z + 12), dSprint = Math.abs(sprint.z + 12);
  assert.ok(dSprint > dWalk + 1.5, `Rennen ${dSprint.toFixed(2)} m vs. Gehen ${dWalk.toFixed(2)} m`);
  assert.ok(dSprint < SPRINT_SPEED * 1.5 + 0.5);
});

test('Springen hebt ab und landet wieder auf dem Boden', () => {
  const s = makePlayerMovementState(-28.8, 0, -12, 0);
  const first = stepPlayerMovement(s, { moveX: 0, moveZ: 0, yaw: 0, jump: true }, DT, CTX);
  assert.equal(first.events.jumped, true);
  assert.equal(s.grounded, false);
  assert.ok(s.vy > 0);
  let landed = false, maxY = 0;
  for (let i = 0; i < 120; i++) {
    const r = stepPlayerMovement(s, { moveX: 0, moveZ: 0, yaw: 0, jump: false }, DT, CTX);
    if (r.events.landed) landed = true;
    maxY = Math.max(maxY, s.y);
  }
  assert.ok(maxY > 0.6, `Sprung Höhe ${maxY}`);
  assert.equal(landed, true);
  assert.equal(s.grounded, true);
  assert.ok(Math.abs(s.y) < 0.01);
});

test('Spieler bleibt an Wänden hängen und läuft nicht hindurch', () => {
  const wall = { x1: 0.5, x2: 1.5, z1: -5, z2: 5, y0: 0, y1: 3 };
  const s = makePlayerMovementState(0, 0, 0, 0);
  let collided = false;
  for (let i = 0; i < 120; i++) {
    const r = stepPlayerMovement(s, { moveX: 1, moveZ: 0, yaw: 0 }, DT, { colliders: [wall], elevatorY: 0, slippery: false });
    if (r.events.collided) collided = true;
  }
  assert.equal(collided, true);
  assert.ok(s.x <= wall.x1 - PLAYER_RADIUS + 0.01, `Spieler steckt in der Wand: x=${s.x}`);
  assert.ok(s.x > wall.x1 - PLAYER_RADIUS - 0.05, 'Spieler soll an der Wand stehen bleiben');
});

test('sanitizeInput begrenzt Werte und normalisiert den Winkel', () => {
  const out = sanitizeInput({ seq: 3.7, moveX: 9, moveZ: -9, yaw: Math.PI * 4 + 0.5, jump: 1, throttle: 5, steer: -5 });
  assert.equal(out.seq, 3);
  assert.equal(out.moveX, 1);
  assert.equal(out.moveZ, -1);
  assert.ok(Math.abs(out.yaw - 0.5) < 1e-9);
  assert.equal(out.jump, true);
  assert.equal(out.throttle, 1);
  assert.equal(out.steer, -1);
  const fallback = sanitizeInput(null, 1.25);
  assert.equal(fallback.moveX, 0);
  assert.equal(fallback.yaw, 1.25);
});
