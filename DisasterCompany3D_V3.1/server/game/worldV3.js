// Disaster Company 3D – V3.0 „Performance & Chaos Update“: Chaos-Shift-Ereignisse,
// lustige Physik-Gegenstände, Physik-Budget, Sleep-Förderung und Netzwerk-Priorisierung.
// Wird als Mixin NACH worldV2 auf die World-Klasse angewendet.

import RAPIER from '@dimforge/rapier3d-compat';
import { EVENT_INFO, PROP_DEFS } from '../../shared/catalog.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r3 = (n) => Math.round(n * 1000) / 1000;
const r4 = (n) => Math.round(n * 10000) / 10000;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const V3_EVENT_CUSTOM = new Set([
  'reverse_belts', 'super_slippery', 'giant_delivery', 'zero_gravity',
  'bouncy_packages', 'confetti_storm', 'turbo_carts', 'moving_furniture',
]);

export function applyWorldV3(World) {
  const origFixedStep = World.prototype.fixedStep;
  const origApplyEvent = World.prototype.applyEvent;
  const origUpdateEnvironment = World.prototype._updateEnvironment;
  const origGetEnvState = World.prototype.getEnvState;
  const origGetFullState = World.prototype.getFullState;
  const origBuildSnapshot = World.prototype.buildSnapshot;
  const origDispose = World.prototype.dispose;
  const origTriggerRagdoll = World.prototype.triggerRagdoll;
  const origUseSabotage = World.prototype.useSabotage;
  const origInteract = World.prototype.interact;
  const origAfterPhysics = World.prototype._afterPhysics;

  function ensureV3(w) {
    if (w._v3) return w._v3;
    const v3 = {
      baseGravity: { x: 0, y: -9.81, z: 0 },
      zeroGUntil: 0, zeroGActive: false,
      superSlipperyUntil: 0, superSlipperyApplied: false,
      bouncyUntil: 0, nextBounceImpulseAt: 0,
      turboUntil: 0, nextTurboImpulseAt: 0,
      movingUntil: 0, nextMovingImpulseAt: 0,
      confettiUntil: 0, nextConfettiAt: 0,
      activeTimed: new Map(),
      stepMsEma: 0, snapshotMsEma: 0, peakStepMs: 0,
      physicsBudget: 220,
      sleepPassAt: 0,
      funFxBudget: 0,
    };
    w._v3 = v3;
    return v3;
  }

  // ------------------------------------------------------------ Fortschritt für die Rundenauswertung

  World.prototype._v3Note = function v3Note(playerId, key, n = 1) {
    if (!playerId || !n) return;
    this.room?.noteRoundStat?.(playerId, key, n);
  };

  World.prototype.triggerRagdoll = function triggerRagdollV3(target, impulse, now, opts = {}) {
    const ok = origTriggerRagdoll.call(this, target, impulse, now, opts);
    if (ok && target) {
      const v3 = ensureV3(this);
      void v3;
      this._v3Note(target.id, 'falls', 1);
      if (opts.cause === 'sabotage_shove' || opts.cause === 'sabotage_chair' || opts.cause === 'sabotage_rc') this._v3Note(target.id, 'fallsSabotage', 1);
      if (opts.by) this._v3Note(opts.by, 'chaos', 1);
    }
    return ok;
  };

  World.prototype.useSabotage = function useSabotageV3(player, methodId, targetId = null, msg = {}) {
    const res = origUseSabotage.call(this, player, methodId, targetId, msg);
    if (res?.ok) {
      const method = msg?.id && !methodId ? msg.id : methodId;
      const target = targetId ? this.room?.players?.get(targetId) : null;
      if (method !== 'shove' && target && target.id !== player.id) this._v3Note(target.id, 'falls', 1);
      this._v3Note(player.id, 'chaos', 1);
    }
    return res;
  };

  // ------------------------------------------------------------ Lustige Gegenstände & Plattformen

  /** Platziert die 10 neuen V3-Gegenstände einmalig an sicheren Stellen der Karte. */
  World.prototype._v3SpawnFunProps = function v3SpawnFunProps() {
    const kinds = ['inflatable_sofa', 'mega_ball', 'bounce_ball', 'shopping_cart', 'toy_car', 'rolling_bin', 'confetti_cannon', 'trampoline', 'magnet_platform', 'giant_plush'];
    const layout = this.layout || {};
    const sp = layout.spawnPoints || {};
    const anchors = [];
    for (const key of ['receiving', 'scattered', 'sorting', 'storage', 'quay']) {
      for (const pt of (sp[key] || [])) if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) anchors.push(pt);
    }
    for (const z of Object.values(layout.zones || {})) {
      if (z && Number.isFinite(z.x) && Number.isFinite(z.z) && (z.r || 0) >= 2.5) anchors.push([z.x, z.z]);
    }
    if (!anchors.length) anchors.push([0, 0]);
    let spawned = 0;
    for (let i = 0; i < kinds.length; i++) {
      const kind = kinds[i];
      const a = anchors[i % anchors.length];
      const ang = (i / kinds.length) * Math.PI * 2 + 0.7;
      const rad = 2.4 + (i % 3) * 1.1;
      const tx = a[0] + Math.cos(ang) * rad, tz = a[1] + Math.sin(ang) * rad;
      try {
        const probe = this.findSafeSpot(tx, tz, 0.9, 0.25, 2.2);
        const p = this.spawnProp(kind, probe.x, probe.z, { yaw: rand(-Math.PI, Math.PI), funProp: true });
        if (p) spawned++;
      } catch (err) { console.warn('[V3] Gegenstand konnte nicht platziert werden:', kind, err?.message || err); }
    }
    return spawned;
  };

  World.prototype._v3InteractFun = function v3InteractFun(player, now) {
    const st = player.state;
    if (!st || st.ragdoll) return false;
    let best = null, bestD = 2.9;
    for (const p of this.props.values()) {
      if (p.removed || p.holders.length) continue;
      const d = Math.hypot(p.x - st.x, p.z - st.z);
      if (d > bestD) continue;
      if (!['confetti_cannon', 'toy_car', 'magnet_platform', 'bouncy_ball', 'mega_ball', 'inflatable_sofa', 'giant_plush', 'rolling_bin', 'shopping_cart', 'trampoline'].includes(p.kind)) continue;
      best = p; bestD = d;
    }
    if (!best) return false;
    const p = best;
    const dx = st.x - p.x, dz = st.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len, nz = dz / len;
    switch (p.kind) {
      case 'confetti_cannon': {
        p.body.applyImpulse({ x: -nx * p.mass * 0.8, y: p.mass * 1.8, z: -nz * p.mass * 0.8 }, true);
        p.body.wakeUp();
        this.pushFx({ t: 'confetti', x: p.x, y: p.y + 0.5, z: p.z, count: 26 });
        this.room?.broadcast?.('world:fx', [{ t: 'confetti', x: p.x, y: p.y + 0.5, z: p.z, count: 26 }]);
        this.notify(player.id, 'Konfettikanone abgefeuert! 🎉', 'success');
        return true;
      }
      case 'toy_car': {
        p.body.applyImpulse({ x: nx * p.mass * 6.5, y: p.mass * 0.8, z: nz * p.mass * 6.5 }, true);
        p.body.wakeUp();
        this.pushFx({ t: 'impact', x: p.x, y: p.y, z: p.z, strength: 0.4, material: 'plastic' });
        this.notify(player.id, 'Spielzeugauto losgeschickt! 🏎️', 'info');
        return true;
      }
      case 'magnet_platform': {
        let pulled = 0;
        for (const q of this.props.values()) {
          if (q.removed || q.id === p.id || q.mass > 45 || q.holders.length || q.liftedBy || q.riderId) continue;
          const ax = p.x - q.x, az = p.z - q.z;
          const d = Math.hypot(ax, az);
          if (d < 0.5 || d > 5.5) continue;
          const f = (1 - d / 6) * q.mass * 4.2;
          q.body.applyImpulse({ x: (ax / d) * f, y: 0.5 * q.mass, z: (az / d) * f }, true);
          q.body.wakeUp();
          pulled++;
        }
        p.body.wakeUp();
        this.pushFx({ t: 'impact', x: p.x, y: p.y + 0.2, z: p.z, strength: 0.7, material: 'metal' });
        this.notify(player.id, pulled ? `Magnetplattform zieht ${pulled} Gegenstand/Gegenstände an. 🧲` : 'Magnetplattform aktiv – keine Gegenstände in Reichweite.', 'info');
        return true;
      }
      case 'trampoline':
      case 'bouncy_ball':
      case 'mega_ball':
      case 'inflatable_sofa':
      case 'giant_plush': {
        const k = p.kind === 'trampoline' ? 8.5 : p.kind === 'mega_ball' ? 6.5 : 5.2;
        p.body.applyImpulse({ x: -nx * p.mass * 1.2, y: p.mass * k * 0.45, z: -nz * p.mass * 1.2 }, true);
        p.body.wakeUp();
        this.pushFx({ t: 'impact', x: p.x, y: p.y + p.half[1], z: p.z, strength: 0.5, material: 'plastic' });
        return true;
      }
      case 'rolling_bin':
      case 'shopping_cart': {
        p.body.applyImpulse({ x: nx * p.mass * 3.8, y: 0, z: nz * p.mass * 3.8 }, true);
        p.body.wakeUp();
        this._v3Note(player.id, 'chaos', 1);
        return true;
      }
      default:
        return false;
    }
  };

  World.prototype.interact = function interactV3(player, now) {
    origInteract.call(this, player, now);
    // Kontextaktionen an lustigen Gegenständen haben Vorrang, wenn kein Fahrzeug/Ereignis direkt daneben ist.
    const st = player.state;
    if (!st || st.ragdoll || st.vehicleId || st.ridingCartId) return;
    const nearestVehicle = this._findNearestVehicle?.(player);
    if (nearestVehicle && nearestVehicle.dist <= 1.9) return;
    const p = this._v3NearestFunProp?.(st, 2.6);
    if (p) this._v3InteractFun(player, now);
  };

  World.prototype._v3NearestFunProp = function nearestFunProp(st, range = 2.6) {
    let best = null, bd = range;
    for (const p of this.props.values()) {
      if (p.removed || p.holders.length) continue;
      if (!['confetti_cannon', 'toy_car', 'magnet_platform', 'bouncy_ball', 'mega_ball', 'inflatable_sofa', 'giant_plush', 'rolling_bin', 'shopping_cart'].includes(p.kind)) continue;
      const d = Math.hypot(p.x - st.x, p.z - st.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };

  /** Server-autoritative Spezialeffekte der V3-Gegenstände (Trampolin, Magnete, Hüpfbälle, Roboterauto). */
  World.prototype._v3UpdateFunProps = function updateFunProps(now, dt) {
    const v3 = ensureV3(this);
    let budget = 28;
    for (const p of this.props.values()) {
      if (p.removed || p.holders.length || p.liftedBy) continue;
      if (budget <= 0) break;
      if (p.kind === 'trampoline') {
        budget--;
        // Spieler, die auf dem Trampolin landen, werden sanft nach oben geschleudert.
        for (const pl of this.room.players.values()) {
          if (!pl.connected || pl.state.ragdoll || pl.state.vehicleId) continue;
          const st = pl.state;
          const d = Math.hypot(st.x - p.x, st.z - p.z);
          if (d > p.half[0] + 0.3) continue;
          const top = p.y + p.half[1];
          if (st.y <= top + 0.12 && st.y >= top - 0.55 && (st.vy || 0) <= 0.2 && now >= (pl._trampAt || 0)) {
            pl._trampAt = now + 380;
            st.vy = 8.4;
            st.grounded = false;
            st.jumpLock = false;
            this.pushFx({ t: 'land', pid: pl.id, x: st.x, y: top, z: st.z, strength: 0.6 });
            this.pushFx({ t: 'trampoline', x: p.x, y: top, z: p.z });
            p.body.applyImpulse({ x: 0, y: -p.mass * 0.5, z: 0 }, true);
          }
        }
      } else if (p.kind === 'magnet_platform') {
        budget--;
        if (now < (v3.nextMagnetAt || 0)) continue;
        v3.nextMagnetAt = now + 260;
        for (const q of this.props.values()) {
          if (q.removed || q.id === p.id || q.holders.length || q.liftedBy || q.riderId || q.mass > 45) continue;
          const dx = p.x - q.x, dz = p.z - q.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 0.65 || d2 > 16) continue;
          const d = Math.sqrt(d2);
          const f = (1 - d / 4.2) * q.mass * 2.6 * dt * 8;
          q.body.applyImpulse({ x: (dx / d) * f, y: 0, z: (dz / d) * f }, true);
          q.body.wakeUp();
          break; // pro Intervall nur ein Körper → stabiles Budget
        }
      } else if (p.kind === 'toy_car' || p.kind === 'rolling_bin' || p.kind === 'bouncy_ball' || p.kind === 'mega_ball') {
        budget--;
        try {
          if (p.body.isSleeping() && now >= (v3.nextFunWakeAt || 0)) {
            // Gelegentliches Aufwachen lässt Bälle und Spielzeugauto verspielt weiterrollen.
            if (Math.random() < dt * 0.35) {
              v3.nextFunWakeAt = now + 900;
              const a = Math.random() * Math.PI * 2;
              p.body.wakeUp();
              const k = p.kind === 'toy_car' ? 3.2 : p.kind === 'bouncy_ball' ? 2.2 : 1.4;
              p.body.applyImpulse({ x: Math.cos(a) * p.mass * k * 0.25, y: p.kind === 'bouncy_ball' ? p.mass * 1.5 : 0, z: Math.sin(a) * p.mass * k * 0.25 }, true);
            }
          }
        } catch { /* egal */ }
      }
      // Aufblasbare Sofas & Kuscheltiere sind federnd: starke Stöße federn sanft zurück.
      if (p.def?.bouncy && now >= (p._bounceGuard || 0)) {
        try {
          const v = p.body.linvel();
          const sp = Math.hypot(v.x, v.y, v.z);
          if (sp > 9) {
            p._bounceGuard = now + 250;
            const k = 9 / sp;
            p.body.setLinvel({ x: v.x * k, y: Math.max(v.y * k, 1.4), z: v.z * k }, true);
          }
        } catch { /* egal */ }
      }
    }
  };

  // ------------------------------------------------------------ Physik-Budget & Sleep-System

  World.prototype._v3PhysicsBudget = function physicsBudgetV3(now, dt) {
    const v3 = ensureV3(this);
    v3.zeroGActive = now < v3.zeroGUntil;
    try {
      const g = v3.zeroGActive ? { x: 0, y: -0.35, z: 0 } : v3.baseGravity;
      const cur = this.world.gravity;
      if (!cur || Math.abs(cur.y - g.y) > 0.01) this.world.gravity = g;
    } catch { /* egal */ }

    // Extreme Rutschigkeit (Super-Slippery) separat anwenden.
    const superSlip = now < v3.superSlipperyUntil;
    if (superSlip !== v3.superSlipperyApplied) {
      v3.superSlipperyApplied = superSlip;
      try {
        if (this.groundCollider) this.groundCollider.setFriction(superSlip ? 0.07 : (now < this.env.slipperyUntil ? 0.24 : 0.88));
      } catch { /* egal */ }
    }
    if (superSlip && now >= (v3.nextSuperSlipAt || 0)) {
      v3.nextSuperSlipAt = now + 500;
      try { if (this.groundCollider) this.groundCollider.setFriction(0.07); } catch { /* egal */ }
    }

    // Sleep-Pass: weit entfernte, ruhende Gegenstände schlafen legen (spart CPU, bleibt kollidierbar).
    if (now - v3.sleepPassAt >= 500) {
      v3.sleepPassAt = now;
      const players = [...this.room.players.values()].filter((p) => p.connected);
      for (const p of this.props.values()) {
        if (p.removed || p.holders.length || p.liftedBy || p.riderId) continue;
        try {
          if (typeof p.body.isSleeping === 'function' && p.body.isSleeping()) continue;
          if (v3.zeroGActive) continue;
          let near = false;
          for (const pl of players) {
            const dx = p.x - pl.state.x, dz = p.z - pl.state.z;
            if (dx * dx + dz * dz < 18 * 18) { near = true; break; }
          }
          if (!near && p.kind !== 'toy_car' && p.kind !== 'mega_ball' && p.kind !== 'bouncy_ball') {
            const v = p.body.linvel();
            if (Math.hypot(v.x, v.y, v.z) < 0.08) p.body.sleep();
          } else if (near && players.length <= 6 && p.body.isSleeping() && (p.thrownBy || p.lastHolderId)) {
            // Direkt von Spielern berührte Gegenstände werden zuverlässig wach gehalten.
            const v = p.body.linvel();
            if (Math.hypot(v.x, v.y, v.z) > 0.05) p.body.wakeUp();
          }
        } catch { /* egal */ }
      }
    }

    // Aktive Physikobjekte messen (nicht schlafende dynamische Körper).
    let active = 0;
    for (const p of this.props.values()) {
      if (p.removed) continue;
      try { if (p.body.isSleeping && p.body.isSleeping()) continue; } catch { /* egal */ }
      active++;
    }
    this.activePropBodies = active;
    this.physicsBodyCount = this.props.size + (this.ragdolls?.size || 0);
    if (active > v3.physicsBudget && now >= (v3.nextOverloadLogAt || 0)) {
      v3.nextOverloadLogAt = now + 2000;
      this.overloaded = true;
    } else if (active <= v3.physicsBudget) {
      this.overloaded = false;
    }
  };

  // ------------------------------------------------------------ Zeitgesteuerte Chaos-Effekte

  World.prototype._v3TimedEffects = function timedEffectsV3(now, dt) {
    const v3 = ensureV3(this);

    // Schwerelosigkeit: leichte Aufwärtsimpulse + Drehung für Spaß, bleibt kontrolliert.
    if (now < v3.zeroGUntil && now >= (v3.nextZeroGAt || 0)) {
      v3.nextZeroGAt = now + 120;
      let n = 0;
      for (const p of this.props.values()) {
        if (n >= 14) break;
        if (p.removed || p.holders.length || p.liftedBy) continue;
        const s = Math.random();
        if (s > 0.35) continue;
        p.body.applyImpulse({ x: rand(-0.25, 0.25) * p.mass, y: 0.9 * p.mass, z: rand(-0.25, 0.25) * p.mass }, true);
        p.body.wakeUp();
        n++;
      }
      for (const pl of this.room.players.values()) {
        if (!pl.connected || pl.state.vehicleId || pl.state.ragdoll) continue;
        if (pl.state.grounded && now >= (pl._zeroGAt || 0)) {
          pl._zeroGAt = now + 1100;
          pl.state.vy = Math.max(pl.state.vy || 0, 3.4);
          pl.state.grounded = false;
        }
      }
    }

    // Hüpfende Pakete
    if (now < v3.bouncyUntil && now >= v3.nextBounceImpulseAt) {
      v3.nextBounceImpulseAt = now + 260;
      let n = 0;
      for (const p of this.props.values()) {
        if (n >= 16) break;
        if (p.removed || p.holders.length || p.liftedBy || p.riderId || p.mass > 12) continue;
        const dy = Math.random();
        if (dy > 0.55) continue;
        p.body.wakeUp();
        p.body.applyImpulse({ x: rand(-0.8, 0.8) * p.mass, y: rand(3.6, 5.4) * p.mass, z: rand(-0.8, 0.8) * p.mass }, true);
        n++;
      }
    }

    // Schnelle Transportwagen
    if (now < v3.turboUntil && now >= v3.nextTurboImpulseAt) {
      v3.nextTurboImpulseAt = now + 220;
      let n = 0;
      for (const p of this.props.values()) {
        if (n >= 8) break;
        if (p.removed || p.holders.length || p.liftedBy || p.riderId) continue;
        if (!(p.def?.wheeled || p.def?.rideable || ['shopping_cart', 'cart_shopping', 'cart_transport', 'rolling_bin'].includes(p.kind))) continue;
        const v = p.body.linvel();
        const sp = Math.hypot(v.x, v.z);
        p.body.wakeUp();
        if (sp < 3.6) {
          const a = rand(0, Math.PI * 2);
          const force = p.mass * rand(2.4, 3.8);
          p.body.applyImpulse({ x: Math.cos(a) * force, y: 0, z: Math.sin(a) * force }, true);
          n++;
        }
      }
    }

    // Bewegliche Möbel
    if (now < v3.movingUntil && now >= v3.nextMovingImpulseAt) {
      v3.nextMovingImpulseAt = now + 300;
      let n = 0;
      for (const p of this.props.values()) {
        if (n >= 8) break;
        if (p.removed || p.holders.length || p.liftedBy) continue;
        if (!['table', 'desk_small', 'office_chair', 'sofa', 'cabinet', 'inflatable_sofa'].includes(p.kind)) continue;
        if (Math.random() > 0.45) continue;
        const dir = Math.random() < 0.5 ? -1 : 1;
        p.body.wakeUp();
        p.body.applyImpulse({ x: rand(-0.4, 0.4) * p.mass, y: 0.3 * p.mass, z: dir * rand(0.9, 1.8) * p.mass }, true);
        n++;
      }
    }

    // Konfetti-Explosionen
    if (now < v3.confettiUntil && now >= v3.nextConfettiAt) {
      v3.nextConfettiAt = now + 650;
      const ps = [...this.room.players.values()].filter((p) => p.connected);
      const base = ps.length ? pick(ps).state : (this.layout.spawn || { x: 0, z: 0 });
      const x = base.x + rand(-7, 7), z = base.z + rand(-7, 7);
      this.pushFx({ t: 'confetti', x, y: (base.y || 0) + 1.5, z, count: 22 });
    }

    // Rogue Cleaner / Event Actors bleiben in V2.
    if (this.rogueCleaner && now < this.rogueCleaner.until) {
      // keine zusätzliche Arbeit – nur Budget
    }
    void dt;
  };

  // ------------------------------------------------------------ Ereignisse (V3 + Delegation an V2)

  World.prototype.applyEvent = function applyEventV3(type, now) {
    if (!V3_EVENT_CUSTOM.has(type)) return origApplyEvent.call(this, type, now);
    const info = EVENT_INFO[type];
    if (!info) return null;
    const v3 = ensureV3(this);
    const layout = this.layout;
    const sp = layout.spawn || { x: -25, z: -13 };
    const scatter = layout.spawnPoints?.scattered || layout.spawnPoints?.quay || [[sp.x + 2, sp.z + 2]];
    const cleanup = layout.zones?.cleanup || layout.zones?.receiving || null;
    const startZone = layout.zones?.receiving || layout.zones?.quay || { x: sp.x, z: sp.z, r: 3, label: 'Startbereich', color: '#f2c230' };
    const payload = { type, name: info.name, icon: info.icon, desc: info.desc, durationMs: 0, tasks: [] };
    let fxPos = { x: sp.x, y: 2.4, z: sp.z + 2 };
    const tasks = [];
    const addTask = (t) => { const task = this._addEventTask(now, { ...t, eventType: type }); tasks.push(task); return task; };
    const spawnAt = (kind, x, z, opts = {}) => {
      const probe = this.findSafeSpot(x, z, 0.8, 0.2, 1.6);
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
    const intensity = clamp(Number(this.room?.settings?.chaosIntensityMult) || 1, 0.6, 1.4);
    const dur = (ms) => Math.round(ms * intensity);

    switch (type) {
      case 'reverse_belts': {
        payload.durationMs = dur(24_000);
        const belts = layout.belts || [];
        if (!belts.length) return null;
        for (const b of belts) {
          const bs = this.beltStates.get(b.id) || { id: b.id, speed: 1, dir: 1, running: true, reverseUntil: 0 };
          bs.dir = -1; bs.reverseUntil = now + payload.durationMs; bs.running = true;
          this.beltStates.set(b.id, bs);
        }
        const belt = belts[0];
        fxPos = { x: belt.cx, y: belt.top + 0.3, z: belt.cz };
        addTask({ kind: 'hold', label: 'Förderband-Antrieb prüfen und wieder vorwärts stellen', x: belt.cx, z: belt.cz, r: 2.6, holdSeconds: 2.2, bonusKey: 'electric', beltId: belt.id, bonusMoney: 40, bonusXp: 45 });
        break;
      }
      case 'super_slippery': {
        payload.durationMs = dur(26_000);
        this.env.slipperyUntil = Math.max(this.env.slipperyUntil || 0, now + payload.durationMs);
        v3.superSlipperyUntil = now + payload.durationMs;
        v3.superSlipperyApplied = false;
        fxPos = { x: sp.x, y: 0.3, z: sp.z };
        const pts = [];
        for (let i = 0; i < 2; i++) { const s = scatter[(i * 3) % scatter.length]; pts.push({ x: s[0], z: s[1], r: 1.9, done: false, progress: 0, hold: 1.2 }); }
        addTask({ kind: 'hold', label: 'Rutschgefahr beseitigen (Warnschild aufstellen)', x: pts[0].x, z: pts[0].z, r: 2.2, points: pts, holdSeconds: 1.2, bonusKey: 'clean', bonusMoney: 35, bonusXp: 40 });
        break;
      }
      case 'giant_delivery': {
        payload.durationMs = dur(45_000);
        const count = Math.round(8 * intensity);
        const props = spawnAround('box_large', sp.x + 2, sp.z + 5, 5.5, count, { eventProp: true, eventExpiresAt: now + 110000 });
        const target = cleanup || startZone;
        addTask({ kind: 'collect', label: `Riesige Kartonlieferung einlagern (${Math.min(5, props.length)} Kartons)`, x: target.x, z: target.z, r: target.r || 3.2, zone: target, propIds: props.slice(0, 5).map((p) => p.id), bonusMoney: 60, bonusXp: 65 });
        fxPos = { x: sp.x + 2, y: 1.6, z: sp.z + 5 };
        break;
      }
      case 'zero_gravity': {
        payload.durationMs = dur(14_000);
        v3.zeroGUntil = now + payload.durationMs;
        v3.zeroGActive = true;
        for (const p of this.props.values()) { if (!p.removed && p.mass <= 40) { try { p.body.wakeUp(); } catch { /* egal */ } } }
        fxPos = { x: sp.x, y: 3, z: sp.z };
        addTask({ kind: 'hold', label: 'Schwerkraft-Stabilisator zurücksetzen', x: layout.zones?.admin?.x ?? sp.x + 2, z: layout.zones?.admin?.z ?? sp.z + 2, r: 2.4, holdSeconds: 2.2, bonusKey: 'electric', bonusMoney: 45, bonusXp: 50 });
        break;
      }
      case 'bouncy_packages': {
        payload.durationMs = dur(20_000);
        v3.bouncyUntil = now + payload.durationMs;
        const balls = spawnAround('bounce_ball', sp.x + 1, sp.z + 4, 3.5, 3, { eventProp: true, eventExpiresAt: now + 100000 });
        payload.count = balls.length;
        fxPos = { x: sp.x + 1, y: 1.2, z: sp.z + 4 };
        break;
      }
      case 'confetti_storm': {
        payload.durationMs = dur(12_000);
        v3.confettiUntil = now + payload.durationMs;
        v3.nextConfettiAt = now;
        const scraps = spawnAround('paper_ball', sp.x + 1, sp.z + 4, 4.2, 6, { eventProp: true, eventExpiresAt: now + 90000 });
        const target = cleanup || startZone;
        addTask({ kind: 'collect', label: 'Konfetti einsammeln', x: target.x, z: target.z, r: target.r || 3, zone: target, propIds: scraps.map((p) => p.id), bonusMoney: 35, bonusXp: 40 });
        fxPos = { x: sp.x + 1, y: 2.4, z: sp.z + 4 };
        break;
      }
      case 'turbo_carts': {
        payload.durationMs = dur(24_000);
        v3.turboUntil = now + payload.durationMs;
        let boosted = 0;
        for (const p of this.props.values()) {
          if (p.removed || p.holders.length || p.riderId) continue;
          if (p.def?.wheeled || p.def?.rideable || ['shopping_cart', 'cart_shopping', 'cart_transport', 'rolling_bin'].includes(p.kind)) {
            try { p.body.wakeUp(); } catch { /* egal */ }
            boosted++;
          }
        }
        payload.count = boosted;
        fxPos = { x: sp.x + 1, y: 1, z: sp.z + 2 };
        break;
      }
      case 'moving_furniture': {
        payload.durationMs = dur(24_000);
        v3.movingUntil = now + payload.durationMs;
        let count = 0;
        for (const p of this.props.values()) {
          if (p.removed || p.holders.length) continue;
          if (['table', 'desk_small', 'office_chair', 'sofa'].includes(p.kind)) { try { p.body.wakeUp(); } catch { /* egal */ } count++; }
        }
        payload.count = count;
        fxPos = { x: sp.x + 2, y: 1.2, z: sp.z + 3 };
        break;
      }
      default:
        return null;
    }
    payload.tasks = tasks.map((t) => this._eventTaskView(t));
    this.pushFx({ t: 'event', event: type, x: fxPos.x, y: fxPos.y, z: fxPos.z });
    return payload;
  };

  // ------------------------------------------------------------ Umgebungszustand erweitern

  World.prototype.getEnvState = function getEnvStateV3(now = this.now) {
    const base = origGetEnvState.call(this, now);
    const v3 = ensureV3(this);
    return {
      ...base,
      zeroG: now < v3.zeroGUntil,
      zeroGRemainingMs: Math.max(0, v3.zeroGUntil - now),
      superSlippery: now < v3.superSlipperyUntil,
      bouncy: now < v3.bouncyUntil,
      turboCarts: now < v3.turboUntil,
      movingFurniture: now < v3.movingUntil,
      confetti: now < v3.confettiUntil,
    };
  };

  World.prototype._updateEnvironment = function updateEnvironmentV3(now, dt) {
    origUpdateEnvironment.call(this, now, dt);
    this._v3PhysicsBudget(now, dt);
    this._v3TimedEffects(now, dt);
  };

  World.prototype.fixedStep = function fixedStepV3(now) {
    const v3 = ensureV3(this);
    if (!v3.funSpawned) {
      v3.funSpawned = true;
      try { this._v3SpawnFunProps(); } catch (err) { console.warn('[V3] Startgegenstände:', err?.message || err); }
    }
    const t0 = performance.now();
    origFixedStep.call(this, now);
    // Leichtes Sicherheitsnetz gegen doppelte Ausführung von AfterPhysics-Hooks.
    if (!this._v3AfterPhysicsHooked) this._v3AfterPhysicsHooked = true;
    try { this._v3UpdateFunProps(now, 1 / 60); } catch { /* einzelne Props dürfen die Simulation nie stoppen */ }
    const ms = performance.now() - t0;
    const ema = this._v3.stepMsEma;
    this._v3.stepMsEma = ema ? ema * 0.9 + ms * 0.1 : ms;
    if (ms > this._v3.peakStepMs) this._v3.peakStepMs = ms;
    this.lastStepAt = Date.now();
  };

  // ------------------------------------------------------------ Netzwerk: Interessenverwaltung, Priorität, Deltas

  World.prototype.getFullState = function getFullStateV3(now = this.now) {
    const base = origGetFullState.call(this, now);
    base.serverPerf = { tickHz: 60, physicsStepMs: r3(this._v3?.stepMsEma || 0), activeProps: this.activePropBodies || 0 };
    return base;
  };

  World.prototype.buildSnapshot = function buildSnapshotV3(player, now, tick, changedSet, heartbeat = false) {
    const snap = origBuildSnapshot.call(this, player, now, tick, changedSet, heartbeat);
    const v3 = ensureV3(this);
    // Interessenverwaltung für Fahrzeuge: weit entfernte Fahrzeuge werden nur im Heartbeat gesendet.
    const st = player.state;
    const radiusSq = 115 * 115;
    const all = snap.vehicles || [];
    const nearVehicles = [];
    for (const arr of all) {
      const vid = arr[0];
      const veh = this.vehicles.get(vid);
      if (!veh) { nearVehicles.push(arr); continue; }
      const dx = veh.x - st.x, dz = veh.z - st.z;
      if (heartbeat || dx * dx + dz * dz <= radiusSq || veh.driverId) nearVehicles.push(arr);
    }
    // Delta für Fahrzeuge: unveränderte (geparkte) Fahrzeuge werden nur beim Heartbeat gesendet.
    if (!heartbeat && player._lastSnapVehicles) {
      const prevV = player._lastSnapVehicles;
      const changed = [], nextMap = new Map();
      for (const arr of nearVehicles) {
        const old = prevV.get(arr[0]);
        nextMap.set(arr[0], arr);
        let diff = !old || old.length !== arr.length;
        if (!diff) for (let i = 0; i < arr.length; i++) if (arr[i] !== old[i]) { diff = true; break; }
        if (diff) changed.push(arr);
      }
      snap.vehicles = changed;
      snap.vehiclesFull = false;
      player._lastSnapVehicles = nextMap;
    } else {
      snap.vehiclesFull = true;
      player._lastSnapVehicles = new Map(nearVehicles.map((a) => [a[0], a]));
    }
    // Kompakte Metadaten für den Live-Performance-Monitor (nur echtes Messbare).
    snap.perf = {
      serverTickMs: r4(v3.stepMsEma),
      serverLoad: clamp(Math.round((v3.stepMsEma / 8) * 100), 0, 999),
      activeProps: this.activePropBodies || 0,
      propCount: this.props.size,
      overloaded: !!this.overloaded,
      exp: this.env.brokenBelts?.size || 0,
      heapMb: typeof process !== 'undefined' && process.memoryUsage ? Math.round(process.memoryUsage().rss / 1048576) : null,
    };
    // Delta-Komprimierung: identische Spielerzeilen mit vorherigem Tick vergleichen.
    // Regelmaessig (Heartbeat) sowie beim ersten Snapshot wird die volle Liste gesendet,
    // damit Neuverbindungen und Paketverluste sicher synchronisieren.
    const fullPlayers = snap.players || [];
    if (!heartbeat && player._lastSnapPlayers && fullPlayers.length) {
      const prev = player._lastSnapPlayers;
      const delta = [];
      for (const arr of fullPlayers) {
        const old = prev.get(arr[0]);
        if (!old) { delta.push(arr); continue; }
        const diffs = [];
        for (let i = 1; i < arr.length; i++) if (arr[i] !== old[i]) diffs.push(i, arr[i]);
        delta.push([arr[0], diffs]);
      }
      snap.playerDelta = delta;
      snap.players = undefined; // Nur noch Deltas übertragen
      snap.playersFull = false;
      player._lastSnapPlayers = new Map(fullPlayers.map((a) => [a[0], a]));
    } else {
      snap.playersFull = true;
      player._lastSnapPlayers = new Map(fullPlayers.map((a) => [a[0], a]));
    }
    return snap;
  };

  World.prototype.dispose = function disposeV3() {
    try { if (this.world) this.world.gravity = { x: 0, y: -9.81, z: 0 }; } catch { /* egal */ }
    this._v3 = null;
    origDispose.call(this);
  };
}
