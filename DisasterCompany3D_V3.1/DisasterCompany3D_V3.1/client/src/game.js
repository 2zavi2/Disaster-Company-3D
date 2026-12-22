// Disaster Company 3D – Spiel-Client: 3D-Darstellung, Interpolation, Vorhersage, HUD, Audio, Effekte.
import * as THREE from 'three';
import { PROP_DEFS, SHOP_BY_ID, SABOTAGE_METHODS, PROFESSION_BY_ID, PROFESSIONS } from '@shared/catalog.js';
import { getCollidersWithElevator, getFloorHeight, VEHICLE_DEFS, VEHICLE_SPAWNS, BELTS } from '@shared/layout.js';
import { getLayout, layoutVehicleDef } from '@shared/maps.js';
import { stepPlayerMovement, makePlayerMovementState, yawForward, yawRight, PLAYER_RADIUS } from '@shared/movement.js';
import { createCharacter } from './render/characters.js';
import { createVehicleVisual } from './render/vehicles.js';
import { createPropRenderer } from './render/props.js';
import { buildLayoutWorld } from './render/layoutWorld.js';
import { Effects, OrderMarkers } from './render/effects.js';
import { $, esc, fmtTime, fmtMoney, keyLabel, setBusy } from './ui-utils.js';
import { getDevice, QualityController, FrameStats, qualityLabel } from './performance.js';

const FIXED_DT = 1 / 60;
const INTERP_DELAY = 0.1;
const EMOTE_NAMES = { 0: null, 1: 'wave', 2: 'dance', 3: 'laugh', 4: 'facepalm', 5: 'emote', 6: 'dance_robot', 7: 'dance_floss', 8: 'dance_moonwalk', 9: 'dance_chicken', 10: 'dance_confetti', 11: 'emote_salute', 12: 'emote_clap', 13: 'emote_flex', 14: 'emote_spin', 15: 'emote_think', 16: 'emote_sleep' };
const CARRY_NAMES = { 0: null, 1: 'single', 2: 'pair', 3: 'drag' };
const MAX_PENDING = 90;
// Foto-Modus-Filter (CSS-Filter: live auf dem Canvas und beim Speichern als PNG).
const PHOTO_FILTERS = Object.freeze({
  none: '',
  noir: 'grayscale(1) contrast(1.12)',
  vintage: 'sepia(0.65) contrast(1.05) saturate(0.9)',
  warm: 'saturate(1.15) sepia(0.18) brightness(1.03)',
  cool: 'saturate(1.05) hue-rotate(8deg) brightness(1.02)',
  vivid: 'saturate(1.45) contrast(1.08)',
});

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function dist2D(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }

function materialForKind(kind) {
  if (!kind) return 'cardboard';
  if (['barrel', 'toolbox', 'cabinet', 'rack_unit', 'pallet'].includes(kind)) return 'metal';
  if (['table', 'desk_small', 'heavy_crate', 'crate', 'debris'].includes(kind)) return 'wood';
  return 'cardboard';
}

function parsePlayerArr(a) {
  return {
    id: a[0], x: a[1], y: a[2], z: a[3], yaw: a[4], flags: a[5] | 0, lastSeq: a[6] | 0, emote: a[7] | 0,
    rq: [a[8] || 0, a[9] || 0, a[10] || 0, Number.isFinite(a[11]) ? a[11] : 1],
    grounded: !!(a[5] & 1), ragdoll: !!(a[5] & 2), carry: (a[5] >> 2) & 3, pushing: !!(a[5] & 16),
    inVehicle: !!(a[5] & 32), ridingCart: !!(a[5] & 64),
  };
}

function parseVehicleArr(v) {
  return {
    id: v[0], x: v[1], z: v[2], yaw: v[3], speed: v[4], steer: v[5], fork: v[6], tilt: v[7],
    wheelSpin: v[8], doorsOpen: v[9], driverId: v[10] || null, heldStack: v[11] > 0 ? (v[11] === 2 ? 2 : 1) : 0,
    health: Number.isFinite(+v[12]) ? +v[12] : 1, craneYaw: Number.isFinite(+v[13]) ? +v[13] : 0,
    trolley: Number.isFinite(+v[14]) ? +v[14] : 0, locked: v[15] !== 0,
    towedId: v[16] || null, craneDisabled: v[17] === 1,
  };
}

function createNameplate(username, level, rank, isHost) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 112);
  const w = 480, x0 = 16, y0 = 8, h = 92;
  ctx.fillStyle = 'rgba(9,15,28,0.82)';
  ctx.strokeStyle = isHost ? '#ffd23f' : 'rgba(125,211,252,0.75)';
  ctx.lineWidth = 5;
  const r = 22;
  ctx.beginPath();
  ctx.moveTo(x0 + r, y0); ctx.lineTo(x0 + w - r, y0); ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  ctx.lineTo(x0 + w, y0 + h - r); ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  ctx.lineTo(x0 + r, y0 + h); ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  ctx.lineTo(x0, y0 + r); ctx.quadraticCurveTo(x0, y0, x0 + r, y0); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 40px Arial, sans-serif';
  let name = String(username || 'Spieler');
  if (ctx.measureText(name).width > 430) { while (name.length > 3 && ctx.measureText(`${name}…`).width > 430) name = name.slice(0, -1); name += '…'; }
  ctx.fillText(name, 256, 40);
  ctx.font = '700 26px Arial, sans-serif';
  ctx.fillStyle = isHost ? '#ffd23f' : '#9ed8ff';
  ctx.fillText(`${isHost ? '★ Host · ' : ''}Lv. ${level} · ${rank}`, 256, 79);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.7, 0.59, 1);
  sprite.renderOrder = 8;
  return { sprite, tex, mat, canvas, ctx };
}

export class GameClient {
  constructor(app) {
    this.app = app;
    this.net = app.net;
    this.audio = app.audio;
    this.input = app.input;
    this.canvas = app.gameCanvas;
    this.profile = app.profile;
    const gfx = app.gfx;
    this.gfx = gfx;
    this.quality = gfx.quality;
    this.controls = app.profile.controls;
    this.input.setControls(this.controls);
    this.isTouch = document.body.classList.contains('is-mobile');
    this.disposed = false;
    this.ready = false;
    this.paused = false;
    this.chatOpen = false;
    this.you = null;
    this.roomInfo = null;
    this.members = new Map();
    this.env = { powerOut: false, slippery: false, brokenBelts: [], elevatorDisabled: false, doors: [], machines: [], beltStates: [], tasks: [], traps: [], rc: [], rogue: null };
    this.elevY = 0;
    this.layout = getLayout('logistics');
    this.mapId = 'logistics';
    this.cameraMode = 0;
    this.rearCamForced = false;
    this.showDebug = !!this.profile?.graphics?.showDebug;
    this.device = app.device || getDevice();
    this.frameStats = new FrameStats(240);
    this.qualityCtl = null;
    this.lastRenderAt = 0;
    this.lastRenderInfo = { calls: 0, triangles: 0 };
    this.renderedObjects = 0;
    this.lastObjCountAt = 0;
    this.lastSnapPerf = null;
    this.lastSnapRoom = null;
    this.serverTickHz = 60;
    this._lastSnapPlayers = null;
    this.mapOverviewOpen = false;
    this.photo = null;
    this.waypoint = null;
    this._mapView = null;
    this._debugMem = null;
    this._debugAccum = 0;
    this.sabotageCooldowns = {};
    this.sabotagePanelOpen = false;
    this.snapTimes = [];
    this.snapRate = 0;
    this._mapShapes = [];
    this.skinColor = SHOP_BY_ID[this.profile?.customization?.vehicle_skin]?.value || null;
    this.snapBuf = [];
    this.latestMe = null;
    this.meState = { grounded: true, ragdoll: false, carry: 0, pushing: false, inVehicle: false, ridingCart: false, emote: 0 };
    this.wasOnFoot = true;
    this.inputSeq = 0;
    this.sendSeq = 0;
    this.pending = [];
    this.pred = null;
    this.corr = { x: 0, z: 0 };
    this.drivingVehicleId = null;
    this.playerRenders = new Map();
    this.vehicleRenders = new Map();
    this.propRecs = new Map();
    this.vehRender = new Map();
    this.timeOffset = 0;
    this.lastSentInput = null;
    this.acc = 0;
    this.time = 0;
    this.lastFrameAt = performance.now();
    this.trauma = 0;
    this.currentOrder = null;
    this.orderSig = '';
    this.nextOrderAt = 0;
    this.nextOrderInfo = null;
    this.hudAccum = 0;
    this.chatRecent = [];
    this.stepAccum = 0;
    this.stepSide = 1;
    this.lastPredMove = 0;
    this.pingDisplay = 0;
    this.fps = 60;
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.autoResAccum = 0;
    this.basePR = 1;
    this.resScale = 1;
    this.audioAccum = 0;
    this.envKey = '';
    this.mobileSprint = false;
    this.unsubs = [];
    this.handlersBound = false;
    this.hud = {};
    this._cacheHud();
    this._bindNet();
    this._bindDom();
  }

  _cacheHud() {
    const ids = ['hud-room', 'hud-players', 'hud-ping', 'hud-fps', 'hud-order-card', 'hud-order-body', 'hud-hint', 'hud-chat-log',
      'hud-scoreboard', 'hud-scoreboard-body', 'hud-vehicle-panel', 'hud-vehicle-name', 'hud-vehicle-speed', 'hud-fork-fill', 'hud-tilt-fill',
      'hud-money', 'hud-level', 'hud-mobile-bar', 'hud-carry', 'chat-form', 'chat-input', 'game-loading', 'game-loading-text', 'hud-paused', 'hud-emote',
      'hud-minimap', 'hud-debug', 'hud-profession', 'hud-tasks', 'hud-sabotage', 'hud-sabotage-btn', 'hud-rearcam-btn', 'hud-vehicle-extra',
      'hud-fork-label', 'rear-cam-frame', 'hud-crimes', 'hud-sabotage-list', 'hud-sabotage-immune', 'hud-profession-menu', 'hud-debug-btn', 'hud-round', 'hud-sabotage-btn', 'hud-rearcam-btn', 'hud-photo-btn'];
    for (const id of ids) this.hud[id] = document.getElementById(id);
  }

  _bindNet() {
    const on = (ev, fn) => this.unsubs.push(this.net.on(ev, fn));
    on('world:snapshot', (s) => this.onSnapshot(s));
    on('world:fx', (arr) => this.onFx(arr));
    on('order:new', (o) => { this.setOrder(o); if (o) { this.nextOrderAt = 0; this.nextOrderInfo = null; this.audio.ui('success'); this.app.showOrderBanner(o); } });
    on('order:update', (o) => this.setOrder(o));
    on('order:result', (r) => this.onOrderResult(r));
    on('room:env', (e) => this.setEnv(e));
    on('room:event', (e) => this.onRoomEvent(e));
    on('chat:message', (m) => this.onChatMessage(m));
    on('room:state', (s) => { if (s && !this.disposed) this.onRoomState(s); });
    on('game:notice', (n) => {
      if (!n?.text) return;
      this.app.toast(n.text, n.level === 'warn' ? 'warn' : n.level || 'info');
      if (n.level === 'success') this.audio.ui('success'); else if (n.level === 'warn' || n.level === 'error') this.audio.ui('error');
    });
  }

  _bindDom() {
    this.abort = new AbortController();
    const { signal } = this.abort;
    window.addEventListener('resize', () => this.applySize(), { signal });
    if (this.hud['chat-form']) {
      this.hud['chat-form'].addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = this.hud['chat-input'];
        const text = (inp.value || '').trim();
        inp.value = '';
        if (text) {
          this.net.emitAck('chat:send', { text }).then((res) => {
            if (res && res.ok === false && res.error) this.app.toast(res.error, 'warn');
          }).catch(() => {});
        }
        this.closeChat();
      }, { signal });
      this.hud['chat-input'].addEventListener('keydown', (e) => {
        if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeChat(); }
      }, { signal });
    }
    const sbBtn = document.getElementById('mobile-scoreboard-btn');
    if (sbBtn) sbBtn.addEventListener('click', (e) => { e.preventDefault(); this.scoreboardPinned = !this.scoreboardPinned; sbBtn.blur(); }, { signal });
    // Emote-Schnellknöpfe im HUD
    document.querySelectorAll('[data-emote]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (this.paused) return;
        this.net.emitAck('player:action', { type: 'emote', emote: btn.dataset.emote }).catch(() => {});
        btn.blur();
      }, { signal });
    });
    // V2: Sabotage-Schnellmenü, Rückfahrkamera, Debug (F3)
    const sab = this.hud['hud-sabotage'];
    const sabList = this.hud['hud-sabotage-list'] || sab;
    if (sabList) {
      sabList.innerHTML = SABOTAGE_METHODS.map((m) => `<button class="sab-btn" data-sab="${esc(m.id)}" title="${esc(m.desc || '')}"><span>${esc(m.icon || '😈')}</span><b>${esc(m.name)}</b><i data-cd="${esc(m.id)}"></i></button>`).join('');
      sabList.querySelectorAll('[data-sab]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          if (this.paused) return;
          const method = btn.dataset.sab;
          const now = Date.now();
          if ((this.sabotageCooldowns[method] || 0) > now) { btn.blur(); return; }
          const targetId = this._nearestOtherPlayerId();
          this.net.emitAck('player:action', { type: 'sabotage', method, targetId }, 4000).then((res) => {
            if (res?.ok) { this.sabotageCooldowns[method] = now + Math.max(5000, res.cooldownMs || 5000) - 250; this.audio.ui('click'); }
            else if (res?.error) this.app.toast(res.error, 'warn', 2400);
          }).catch(() => {});
          btn.blur();
        }, { signal });
      });
    }
    this.hud['hud-sabotage-btn']?.addEventListener('click', (e) => {
      this.sabotagePanelOpen = !this.sabotagePanelOpen;
      this.hud['hud-sabotage']?.classList.toggle('hidden', !this.sabotagePanelOpen);
      e.currentTarget.blur();
    }, { signal });
    this.hud['hud-debug-btn']?.addEventListener('click', (e) => {
      this.showDebug = !this.showDebug;
      this.hud['hud-debug']?.classList.toggle('hidden', !this.showDebug);
      e.currentTarget.blur();
    }, { signal });
    // Berufsauswahl (am Berufsstand wechseln; im Sandbox-Modus überall)
    const profMenu = this.hud['hud-profession-menu'];
    const profPill = this.hud['hud-profession'];
    if (profMenu && profPill) {
      profMenu.innerHTML = PROFESSIONS.map((p) => `<button data-prof="${esc(p.id)}" title="${esc(p.desc || '')}"><span>${esc(p.icon)} ${esc(p.name)}</span><small data-plv="${esc(p.id)}"></small></button>`).join('');
      profPill.addEventListener('click', (e) => {
        e.preventDefault();
        profMenu.classList.toggle('hidden');
        profPill.blur();
      }, { signal });
      profMenu.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-prof]');
        if (!btn) return;
        const id = btn.dataset.prof;
        try {
          const res = await this.net.emitAck('profession:set', { profession: id });
          if (res?.ok) { this.app.toast(res.message || `Beruf: ${PROFESSION_BY_ID[id]?.name || id}`, 'success', 2200); this.audio.ui('success'); profMenu.classList.add('hidden'); }
          else if (res?.error) { this.app.toast(res.error, 'warn', 2800); }
        } catch { /* egal */ }
      }, { signal });
    }
    this.hud['hud-rearcam-btn']?.addEventListener('click', (e) => {
      this.rearCamForced = !this.rearCamForced;
      e.currentTarget.classList.toggle('active', this.rearCamForced);
      if (!(this.meState.inVehicle && this.drivingVehicleId)) this.app.toast(this.rearCamForced ? 'Rückfahrkamera: aktiv, sobald du in einem Fahrzeug sitzt.' : 'Rückfahrkamera: aus.', 'info', 2000);
      e.currentTarget.blur();
    }, { signal });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') { e.preventDefault(); this.showDebug = !this.showDebug; this.hud['hud-debug']?.classList.toggle('hidden', !this.showDebug); }
      if (e.code === 'KeyM' && !this.input.isTyping()) { e.preventDefault(); this.toggleMapOverview(); }
    }, { signal });
    document.getElementById('hud-map-btn')?.addEventListener('click', (e) => { e.preventDefault(); this.toggleMapOverview(); e.currentTarget.blur(); }, { signal });
    document.getElementById('map-overview-close')?.addEventListener('click', (e) => { e.preventDefault(); this.toggleMapOverview(false); }, { signal });
    document.getElementById('map-overview-canvas')?.addEventListener('click', (e) => {
      const mv = this._mapView; if (!mv) return;
      const cv = e.currentTarget; const rect = cv.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (cv.width / Math.max(1, rect.width));
      const cy = (e.clientY - rect.top) * (cv.height / Math.max(1, rect.height));
      const wx = mv.b.x1 + (cx - mv.ox) / mv.scale, wz = mv.b.z1 + (cy - mv.oy) / mv.scale;
      if (this.waypoint && Math.hypot(this.waypoint.x - wx, this.waypoint.z - wz) < 3) { this.waypoint = null; this.app.toast('Wegpunkt entfernt.', 'info', 1500); }
      else { this.waypoint = { x: wx, z: wz }; this.app.toast('Wegpunkt gesetzt.', 'info', 1600); }
      this._drawMapOverview();
    }, { signal });
    // V3.1: Foto-Modus – HUD-Taste, Overlay-Steuerung, Ziehen zum Drehen, Mausrad-Zoom
    this.hud['hud-photo-btn']?.addEventListener('click', (e) => { e.preventDefault(); e.currentTarget.blur(); this.togglePhotoMode(); }, { signal });
    const photoOverlay = document.getElementById('photo-overlay');
    if (photoOverlay) {
      let drag = null;
      photoOverlay.addEventListener('pointerdown', (e) => {
        if (!this.photo || e.target !== photoOverlay) return;
        drag = { x: e.clientX, y: e.clientY };
        try { photoOverlay.setPointerCapture(e.pointerId); } catch { /* egal */ }
      });
      photoOverlay.addEventListener('pointermove', (e) => {
        if (!drag || !this.photo) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.x = e.clientX; drag.y = e.clientY;
        this.photo.yaw -= dx * 0.0052;
        this.photo.pitch = clamp(this.photo.pitch + dy * 0.0042, -0.55, 1.15);
      });
      const endDrag = () => { drag = null; };
      photoOverlay.addEventListener('pointerup', endDrag);
      photoOverlay.addEventListener('pointercancel', endDrag);
      photoOverlay.addEventListener('wheel', (e) => {
        if (!this.photo) return;
        e.preventDefault();
        this.photo.dist = clamp(this.photo.dist * (e.deltaY > 0 ? 1.08 : 0.92), 1.8, 16);
        this._syncPhotoControls();
      }, { passive: false, signal });
    }
    document.getElementById('photo-exit')?.addEventListener('click', () => this.exitPhotoMode(), { signal });
    document.getElementById('photo-shot')?.addEventListener('click', () => this.takePhoto(), { signal });
    document.getElementById('photo-filter')?.addEventListener('change', (e) => {
      if (!this.photo) return;
      this.photo.filter = e.currentTarget.value;
      this._applyPhotoFilter();
    }, { signal });
    document.getElementById('photo-fov')?.addEventListener('input', (e) => {
      if (!this.photo) return;
      this.photo.fov = clamp(Number(e.currentTarget.value) || 72, 30, 100);
      const out = document.getElementById('photo-fov-val'); if (out) out.textContent = `${Math.round(this.photo.fov)}°`;
    }, { signal });
    document.getElementById('photo-zoom')?.addEventListener('input', (e) => {
      if (!this.photo) return;
      this.photo.dist = clamp((Number(e.currentTarget.value) || 50) / 10, 1.8, 16);
      const out = document.getElementById('photo-zoom-val'); if (out) out.textContent = `${this.photo.dist.toFixed(1)} m`;
    }, { signal });
  }

  toggleMapOverview(force = null) {
    this.mapOverviewOpen = force === null ? !this.mapOverviewOpen : !!force;
    const el = document.getElementById('map-overview');
    if (el) el.classList.toggle('hidden', !this.mapOverviewOpen);
    if (this.mapOverviewOpen) {
      const n = document.getElementById('map-overview-name'); if (n) n.textContent = this.layout?.name || this.mapId;
      this._drawMapOverview();
    }
  }

  _drawMapOverview() {
    const cv = document.getElementById('map-overview-canvas');
    if (!cv || !this.mapOverviewOpen) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
    const b = this.layout?.bounds || { x1: -35, x2: 35, z1: -24, z2: 48 };
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(6,12,24,0.94)'; ctx.fillRect(0, 0, W, H);
    const pad = 26;
    const scale = Math.min((W - pad * 2) / (b.x2 - b.x1), (H - pad * 2) / (b.z2 - b.z1));
    const ox = (W - (b.x2 - b.x1) * scale) / 2, oy = (H - (b.z2 - b.z1) * scale) / 2;
    this._mapView = { b, scale, ox, oy };
    const X = (x) => ox + (x - b.x1) * scale, Z = (z) => oy + (z - b.z1) * scale;
    ctx.strokeStyle = 'rgba(148,163,184,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, (b.x2 - b.x1) * scale, (b.z2 - b.z1) * scale);
    for (const c of this._mapShapes || []) {
      ctx.fillStyle = c.color; ctx.globalAlpha = 0.7;
      ctx.fillRect(X(c.x1), Z(c.z1), Math.max(1, (c.x2 - c.x1) * scale), Math.max(1, (c.z2 - c.z1) * scale));
    }
    ctx.globalAlpha = 1;
    for (const z of Object.values(this.layout?.zones || {})) {
      if (!z || !Number.isFinite(z.x) || !Number.isFinite(z.z) || !Number.isFinite(z.r)) continue;
      ctx.strokeStyle = z.color || '#f2c230'; ctx.globalAlpha = 0.65; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(z.x), Z(z.z), Math.max(5, z.r * scale), 0, Math.PI * 2); ctx.stroke();
      if (z.name || z.label) { ctx.fillStyle = '#cbd5e1'; ctx.font = '600 11px Arial'; ctx.textAlign = 'center'; ctx.fillText(z.name || z.label, X(z.x), Z(z.z) - Math.max(7, z.r * scale) - 4); }
    }
    ctx.globalAlpha = 1;
    for (const m of this.currentOrder?.markers || []) {
      if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) continue;
      const px = X(m.x), pz = Z(m.z);
      ctx.fillStyle = m.color || '#ffd23f'; ctx.beginPath(); ctx.arc(px, pz, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0b1424'; ctx.lineWidth = 2; ctx.stroke();
      if (m.label) { ctx.fillStyle = '#fff'; ctx.font = '600 11px Arial'; ctx.textAlign = 'center'; ctx.fillText(m.label, px, pz - 11); }
    }
    for (const vr of this.vehicleRenders.values()) {
      const c = vr.cur, px = X(c.x), pz = Z(c.z);
      ctx.save(); ctx.translate(px, pz); ctx.rotate(-(c.yaw || 0));
      ctx.fillStyle = c.driverId ? '#fbbf24' : '#94a3b8';
      ctx.fillRect(-3, -6, 6, 12); ctx.restore();
    }
    for (const [id, r] of this.playerRenders) {
      if (!r.lastPos || id === this.you) continue;
      const px = X(r.lastPos.x), pz = Z(r.lastPos.z);
      ctx.fillStyle = r.member?.team === 'beta' ? '#f472b6' : '#38bdf8';
      ctx.beginPath(); ctx.arc(px, pz, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e2e8f0'; ctx.font = '600 10px Arial'; ctx.textAlign = 'center'; ctx.fillText(String(r.member?.username || '').slice(0, 12), px, pz - 8);
    }
    if (this.waypoint) {
      const px = X(this.waypoint.x), pz = Z(this.waypoint.z);
      ctx.strokeStyle = '#a78bfa'; ctx.fillStyle = 'rgba(167,139,250,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, pz, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c4b5fd'; ctx.font = '700 11px Arial'; ctx.textAlign = 'center'; ctx.fillText('Wegpunkt', px, pz - 14);
    }
    const lp = this._localRenderPos();
    const px = X(lp.x), pz = Z(lp.z), yaw = this.input?.yaw || 0;
    ctx.save(); ctx.translate(px, pz); ctx.rotate(-yaw);
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#0b1424'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }

  toggleDebug() {
    this.showDebug = !this.showDebug;
    this.hud['hud-debug']?.classList.toggle('hidden', !this.showDebug);
    return this.showDebug;
  }

  _nearestOtherPlayerId() {
    let best = null, bd = 9;
    const lp = this._localRenderPos();
    for (const [id, r] of this.playerRenders) {
      if (id === this.you || !r.lastPos) continue;
      const d = Math.hypot(r.lastPos.x - lp.x, r.lastPos.z - lp.z);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }

  // ============================================================ Initialisierung

  init(payload) {
    this.you = payload.you;
    this.roomInfo = payload.room;
    this.members = new Map((payload.room?.players || []).map((p) => [p.id, { ...p }]));
    this.timeOffset = payload.serverTime - Date.now();
    const w = payload.world;
    this.env = { ...this._normEnv(w.env || payload.env) };
    this.elevY = Number(w.elevatorY) || 0;
    this.mapId = w.mapId || payload.env?.mapId || this.roomInfo?.activeMapId || this.layout?.id || 'logistics';
    this.layout = getLayout(this.mapId);
    this._mapShapes = (this.layout.colliders || []).filter((c) => c.y1 > 0.3 && !['conveyor', 'wall-lintel', 'elevator-door', 'shaft'].includes(c.tag)).map((c) => ({ x1: c.x1, x2: c.x2, z1: c.z1, z2: c.z2, color: /rack|cold-rack|shelf/.test(c.tag) ? 'rgba(96,165,250,0.55)' : /container/.test(c.tag) ? 'rgba(251,146,60,0.6)' : /fence|rail/.test(c.tag) ? 'rgba(148,163,184,0.4)' : 'rgba(203,213,225,0.5)' }));
    this._setupRenderer();
    this.world3d = buildLayoutWorld(this.scene, this.layout, {
      quality: this.quality, shadows: this.gfx.shadows, shadowQuality: this.gfx.shadowQuality,
      lighting: this.gfx.lighting, reflections: this.gfx.reflections, modelDetail: this.gfx.modelDetail,
      viewDistance: this.gfx.viewDistance, textureQuality: this.gfx.textureQuality,
    });
    this.scene.background = new THREE.Color(this.mapId === 'harbor' ? '#8fc0e6' : '#9fbdd9');
    this._applyFog();
    this.world3d.setPower(!this.env.powerOut);
    this.world3d.setElevatorY(this.elevY);
    this.propsR = createPropRenderer(this.scene, { quality: this.quality, shadows: this.gfx.shadows });
    this.effects = new Effects(this.scene, { quality: this.quality, particles: this.gfx.particles, particleCount: this.gfx.particleCount });
    this.markers = new OrderMarkers(this.scene);
    this.rearCamera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 120);
    for (const p of w.props || []) this._addFullProp(p);
    for (const v of w.vehicles || []) this._addVehicle(parseVehicleArr(v));
    this.setOrder(payload.order);
    if (this.hud['hud-room']) this.hud['hud-room'].textContent = `${this.roomInfo?.name || 'Raum'} · Code ${this.roomInfo?.code || '—'}`;
    if (this.hud['hud-money']) this.hud['hud-money'].textContent = fmtMoney(this.profile.money);
    if (this.hud['hud-level']) this.hud['hud-level'].textContent = `Lv. ${this.profile.level} · ${this.profile.rank}`;
    this._setLoading('');
    this.qualityCtl = new QualityController(this.gfx, {
      onChange: (cfg, info) => {
        this.applyResolvedGraphics(cfg, { fromAuto: true });
        this.app?.onAutoQualityChanged?.(cfg, info);
      },
    });
    if (this.showDebug) this.hud['hud-debug']?.classList.remove('hidden');
    this.renderer.setAnimationLoop(null);
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
    this._updateRosterHud();
    this.applySize();
  }

  _normEnv(e) {
    const env = e || {};
    let broken = env.brokenBelts || [];
    if (!Array.isArray(broken)) broken = Object.keys(broken).filter((k) => broken[k]);
    return {
      powerOut: !!env.powerOut, slippery: !!env.slippery, brokenBelts: broken,
      elevatorDisabled: !!env.elevatorDisabled, powerOutRemainingMs: env.powerOutRemainingMs || 0,
      slipperyRemainingMs: env.slipperyRemainingMs || 0, elevatorDisabledRemainingMs: env.elevatorDisabledRemainingMs || 0,
      doors: env.doors || [], machines: env.machines || [], beltStates: env.beltStates || [],
      tasks: env.tasks || [], traps: env.traps || [], rc: env.rc || [], rogue: env.rogue || null,
      zeroG: !!env.zeroG, zeroGRemainingMs: env.zeroGRemainingMs || 0,
      superSlippery: !!env.superSlippery, superSlipperyRemainingMs: env.superSlipperyRemainingMs || 0,
      bouncy: !!env.bouncy, bouncyRemainingMs: env.bouncyRemainingMs || 0,
      turboCarts: !!env.turboCarts, turboCartsRemainingMs: env.turboCartsRemainingMs || 0,
      movingFurniture: !!env.movingFurniture, movingFurnitureRemainingMs: env.movingFurnitureRemainingMs || 0,
      confetti: !!env.confetti, reverseBelts: !!env.reverseBelts, giantDelivery: !!env.giantDelivery,
      giantMode: !!env.giantMode, hugeProps: env.hugeProps || [], slow: Number(env.slow) || 1,
    };
  }

  _setupRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8fa9c4');
    this.scene.fog = new THREE.Fog('#a8bdd2', 62, 150);
    this.camera = new THREE.PerspectiveCamera(this.gfx.fov || 72, 16 / 9, 0.08, 320);
    this.camera.position.set(0, 6, 20);
    const aa = !!this.gfx.antialiasing && this.quality !== 'low' && this.gfx.preset !== 'ultra_performance';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: aa, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = !!this.gfx.shadows;
    this.renderer.shadowMap.type = this.gfx.shadowQuality === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.basePR = this.gfx.basePR || Math.min(window.devicePixelRatio || 1, this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.5 : 2);
    this.resScale = this.gfx.renderScale || 1;
    this.applySize();
  }

  _applyFog() {
    if (!this.scene) return;
    const vd = Math.max(35, this.gfx.viewDistance || 110);
    const near = Math.max(20, vd * 0.42);
    const far = Math.max(near + 30, vd * 1.55);
    const col = this.mapId === 'harbor' ? '#a9d1ee' : '#b3cbe2';
    if (this.scene.fog) { this.scene.fog.color.set(col); this.scene.fog.near = near; this.scene.fog.far = far; }
    else this.scene.fog = new THREE.Fog(col, near, far);
    if (this.camera) { const farC = Math.max(far + 40, 180); if (Math.abs(this.camera.far - farC) > 1) { this.camera.far = farC; this.camera.updateProjectionMatrix(); } }
  }

  applySize() {
    if (!this.renderer || this.disposed) return;
    const w = this.canvas.clientWidth || window.innerWidth || 1280;
    const h = this.canvas.clientHeight || window.innerHeight || 720;
    const pr = (this.gfx.basePR || this.basePR || 1) * Math.max(0.5, Math.min(1, this.resScale || 1));
    this.renderer.setPixelRatio(Math.max(0.5, pr));
    this.renderer.setSize(w, h, false);
    if (this.camera) { this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix(); }
  }

  /** Übernimmt neue Grafikeinstellungen im laufenden Spiel (Menü, Preset, Auto-Optimierung). */
  applyGraphics(resolved) {
    if (!resolved || this.disposed) return;
    this.applyResolvedGraphics(resolved, { fromUser: true });
    if (this.qualityCtl) this.qualityCtl.setConfig(this.gfx, !this.gfx.autoOptimize);
  }

  applyResolvedGraphics(cfg, { fromAuto = false, fromUser = false } = {}) {
    if (!cfg || this.disposed) return;
    const prevQuality = this.quality;
    this.gfx = { ...this.gfx, ...cfg };
    if (!fromAuto) this.quality = this.gfx.quality;
    this.app.gfx = this.gfx;
    const oldShadows = this.renderer?.shadowMap?.enabled;
    if (this.renderer) {
      this.renderer.shadowMap.enabled = !!this.gfx.shadows;
      this.renderer.shadowMap.type = this.gfx.shadowQuality === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    }
    if (oldShadows !== !!this.gfx.shadows) this.scene?.traverse?.((o) => { if (o.isLight && o.shadow) o.castShadow = !!this.gfx.shadows; });
    if (prevQuality !== this.quality || fromUser || fromAuto) {
      try {
        if (this.propsR?.setQuality) this.propsR.setQuality({ quality: this.gfx.quality, modelDetail: this.gfx.modelDetail, viewDistance: this.gfx.viewDistance, shadows: this.gfx.shadows });
        if (this.world3d?.setQuality) this.world3d.setQuality({ shadows: this.gfx.shadows, shadowQuality: this.gfx.shadowQuality, lighting: this.gfx.lighting, reflections: this.gfx.reflections, viewDistance: this.gfx.viewDistance, quality: this.gfx.quality });
        if (this.effects?.setParticleBudget) this.effects.setParticleBudget(this.gfx.particleCount, this.gfx.particles);
      } catch (err) { console.warn('[Grafik] Live-Anpassung teilweise fehlgeschlagen:', err); }
    }
    const rawScale = this.gfx.resolutionScale;
    if (rawScale !== 'auto') this.resScale = this.gfx.renderScale;
    else if (fromAuto || fromUser) this.resScale = this.gfx.renderScale;
    else if (!this.resScale) this.resScale = this.gfx.renderScale;
    this.basePR = this.gfx.basePR || this.basePR;
    this._applyFog();
    if (this.camera && this.gfx.fov) this.camera.fov = this.gfx.fov;
    this.applySize();
  }

  _setLoading(text) {
    const el = this.hud['game-loading'];
    const t = this.hud['game-loading-text'];
    if (t && text) t.textContent = text;
    if (el) el.classList.toggle('hidden', !text);
  }

  // ============================================================ Props & Fahrzeuge

  _addFullProp(p) {
    if (!p || !PROP_DEFS[p.kind]) return;
    const desc = { id: p.id, kind: p.kind, color: p.color, colorHex: p.colorHex, variant: p.variant, fragile: !!p.fragile, orderId: p.orderId || null };
    const t = { x: p.x, y: p.y, z: p.z, qx: p.qx, qy: p.qy, qz: p.qz, qw: p.qw ?? 1, health: p.health ?? 100, broken: p.health <= 0, flags: p.flags | 0, holdersCount: p.holdersCount | 0 };
    const q = new THREE.Quaternion(t.qx, t.qy, t.qz, t.qw).normalize();
    const rec = { desc, t, cur: { x: t.x, y: t.y, z: t.z }, cq: q.clone(), tq: q, health: t.health, broken: t.broken, flags: t.flags };
    this.propRecs.set(p.id, rec);
    this.propsR.addProp(desc, { x: t.x, y: t.y, z: t.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, health: t.health, broken: t.broken });
  }

  _applyPropDelta(a) {
    const rec = this.propRecs.get(a[0]);
    if (!rec) return;
    const t = rec.t;
    const nx = a[1], ny = a[2], nz = a[3];
    if (Math.abs(nx - t.x) > 4 || Math.abs(ny - t.y) > 4 || Math.abs(nz - t.z) > 4) {
      rec.cur.x = nx; rec.cur.y = ny; rec.cur.z = nz;
    }
    t.x = nx; t.y = ny; t.z = nz;
    const qx = a[4], qy = a[5], qz = a[6], qw = Number.isFinite(a[7]) ? a[7] : 1;
    rec.tq.set(qx, qy, qz, qw);
    if (rec.tq.lengthSq() < 1e-6) rec.tq.set(0, 0, 0, 1); else rec.tq.normalize();
    const health = a[8] ?? 100;
    rec.health = health; rec.broken = health <= 0;
    rec.flags = a[9] | 0; rec.holdersCount = a[10] | 0;
  }

  _removeProp(id) {
    this.propRecs.delete(id);
    if (this.propsR) this.propsR.removeProp(id);
  }

  _addVehicle(v) {
    const spawns = this.layout?.vehicleSpawns || VEHICLE_SPAWNS;
    const spawn = spawns.find((s) => s.id === v.id);
    const type = spawn?.type || v.type || v.id.replace(/-\d+$/, '');
    const def = layoutVehicleDef(this.layout, type) || VEHICLE_DEFS[type];
    if (!def) return;
    const visual = createVehicleVisual(type, { quality: this.quality, shadows: this.gfx.shadows, skinColor: this.skinColor });
    visual.group.position.set(v.x, 0, v.z);
    visual.group.rotation.y = v.yaw;
    this.scene.add(visual.group);
    this.vehicleRenders.set(v.id, {
      id: v.id, type, def, visual, latest: v,
      cur: {
        x: v.x, z: v.z, yaw: v.yaw, speed: v.speed, steer: v.steer, fork: v.fork, tilt: v.tilt, wheelSpin: v.wheelSpin,
        doorsOpen: v.doorsOpen, driverId: v.driverId, heldStack: v.heldStack, health: v.health ?? 1, craneYaw: v.craneYaw || 0,
        trolley: v.trolley || 0, locked: v.locked !== false, towedId: v.towedId || null, craneDisabled: !!v.craneDisabled,
      },
    });
  }

  // ============================================================ Snapshots

  /** Rekonstruiert vollständige Spielerzeilen aus Delta (playerDelta) oder Vollsnapshot. */
  _reconstructPlayerRows(snap, { initial = false } = {}) {
    const full = Array.isArray(snap.players) ? snap.players : [];
    let rows = full;
    if (!initial && Array.isArray(snap.playerDelta)) {
      const prev = this._lastSnapPlayers;
      const out = [];
      for (const d of snap.playerDelta) {
        if (!Array.isArray(d)) continue;
        const id = d[0];
        if (Array.isArray(d[1])) {
          const base = prev?.get(id);
          if (!base) continue;
          const row = base.slice();
          const diffs = d[1];
          for (let i = 0; i + 1 < diffs.length; i += 2) row[diffs[i]] = diffs[i + 1];
          out.push(row);
        } else out.push(d);
      }
      rows = out;
    }
    this._lastSnapPlayers = new Map(rows.map((a) => [a[0], a]));
    return rows;
  }

  onSnapshot(snap) {
    if (this.disposed || !snap) return;
    const now = Date.now();
    this.lastSnapPerf = snap.perf || this.lastSnapPerf;
    this.lastSnapRoom = snap.room || this.lastSnapRoom;
    if (Number.isFinite(snap.serverTickHz)) this.serverTickHz = snap.serverTickHz;
    if (!this.ready) {
      const rows0 = this._reconstructPlayerRows(snap, { initial: true });
      // Delta-Snapshots ohne volle Spielerliste vor dem ersten Heartbeat abwarten.
      if (!rows0.length && Array.isArray(snap.playerDelta)) return;
      const me = rows0.find((a) => a[0] === this.you);
      this.ready = true;
      this.snapBuf.push({ t: snap.t, players: new Map((rows0 || []).map((a) => [a[0], parsePlayerArr(a)])), vehicles: new Map((snap.vehicles || []).map((a) => [a[0], parseVehicleArr(a)])), elevY: snap.elevatorY });
      this._ensurePlayersFromSnap(this.snapBuf[0]);
      if (me) {
        const p = parsePlayerArr(me);
        this.input.yaw = p.yaw; this.input.pitch = 0.14;
        this.pred = makePlayerMovementState(p.x, p.y, p.z, p.yaw);
        this.pred.grounded = p.grounded;
        this.meState = { ...this.meState, grounded: p.grounded, ragdoll: p.ragdoll, carry: p.carry, pushing: p.pushing, inVehicle: p.inVehicle, ridingCart: p.ridingCart, emote: p.emote };
        this.wasOnFoot = !p.inVehicle && !p.ridingCart && !p.ragdoll;
        if (p.inVehicle) {
          for (const [vid, v] of this.snapBuf[0].vehicles) if (v.driverId === this.you) { this.drivingVehicleId = vid; break; }
          const vr = this.drivingVehicleId ? this.vehicleRenders.get(this.drivingVehicleId) : null;
          if (vr) this.input.yaw = vr.cur.yaw;
        }
      }
      this.elevY = Number(snap.elevatorY) || 0;
      this._setLoading('');
      this.input.setEnabled(true);
      if (!this.isTouch && !this.paused) this.input.requestPointerLock();
      this._updateRosterHud();
      return;
    }
    this.timeOffset += ((snap.t - now) - this.timeOffset) * 0.05;
    this.snapTimes.push(snap.t);
    while (this.snapTimes.length > 1 && snap.t - this.snapTimes[0] > 1500) this.snapTimes.shift();
    if (this.snapTimes.length >= 2) this.snapRate = Math.round(((this.snapTimes.length - 1) * 1000) / Math.max(1, snap.t - this.snapTimes[0]));
    const rows = this._reconstructPlayerRows(snap);
    const ss = {
      t: snap.t,
      players: new Map((rows || []).map((a) => [a[0], parsePlayerArr(a)])),
      vehicles: new Map((snap.vehicles || []).map((a) => [a[0], parseVehicleArr(a)])),
      elevY: snap.elevatorY,
    };
    this.snapBuf.push(ss);
    if (this.snapBuf.length > 14) this.snapBuf.splice(0, this.snapBuf.length - 14);
    const cutoff = snap.t - 2500;
    while (this.snapBuf.length > 3 && this.snapBuf[0].t < cutoff) this.snapBuf.shift();
    this.elevY = Number(snap.elevatorY) || 0;

    // Neue Props aus Delta
    for (const p of snap.newProps || []) if (p && !this.propRecs.has(p.id)) this._addFullProp(p);
    for (const a of snap.props || []) this._applyPropDelta(a);
    // Fahrzeug-Zustände aktualisieren
    for (const [id, v] of ss.vehicles) {
      const vr = this.vehicleRenders.get(id);
      if (vr) {
        vr.latest = v;
        vr.cur.speed = v.speed; vr.cur.steer = v.steer; vr.cur.driverId = v.driverId; vr.cur.heldStack = v.heldStack; vr.cur.doorsOpen = v.doorsOpen;
        vr.cur.health = v.health ?? 1; vr.cur.locked = v.locked !== false; vr.cur.towedId = v.towedId || null; vr.cur.craneDisabled = !!v.craneDisabled;
      }
    }
    const me = ss.players.get(this.you);
    if (me) this._reconcile(me, ss);
    const known = new Set(ss.players.keys());
    for (const id of [...this.playerRenders.keys()]) {
      if (!known.has(id) && this.members.has(id)) { /* Spieler kurz nicht im Snapshot: ausblenden */ }
    }
  }

  _ensurePlayersFromSnap(snap) {
    for (const id of snap.players.keys()) this._ensurePlayerRender(id);
  }

  _ensurePlayerRender(id) {
    if (this.playerRenders.has(id)) return this.playerRenders.get(id);
    const member = this.members.get(id);
    if (!member) return null;
    const char = createCharacter(member.customization, { quality: this.quality, shadows: this.gfx.shadows, isLocal: id === this.you });
    this.scene.add(char.group);
    const plate = createNameplate(member.username, member.level, member.rank, member.isHost);
    this.scene.add(plate.sprite);
    plate.sprite.visible = false;
    const rec = {
      id, char, plate, member: { ...member }, lastPos: null, speed: 0, lastYaw: 0, actionCooldown: 0, wasRagdoll: false, lastCarry: 0, wasInVehicle: false, lastY: 0, hiddenFor: 0,
    };
    this.playerRenders.set(id, rec);
    return rec;
  }

  _refreshNameplate(rec) {
    const m = rec.member;
    rec.plate.tex.dispose(); rec.plate.mat.dispose();
    const fresh = createNameplate(m.username, m.level, m.rank, m.isHost);
    rec.plate.sprite.material = fresh.mat; rec.plate.tex = fresh.tex; rec.plate.mat = fresh.mat;
  }

  _reconcile(me, ss) {
    const wasRagdoll = this.meState.ragdoll, wasVeh = this.meState.inVehicle, wasCart = this.meState.ridingCart;
    this.meState = { grounded: me.grounded, ragdoll: me.ragdoll, carry: me.carry, pushing: me.pushing, inVehicle: me.inVehicle, ridingCart: me.ridingCart, emote: me.emote };
    this.latestMe = me;
    const onFoot = !me.inVehicle && !me.ridingCart && !me.ragdoll;
    // Fahrzeug wechseln?
    if (me.inVehicle && !wasVeh) {
      let vid = null;
      for (const [id, v] of ss.vehicles) if (v.driverId === this.you) { vid = id; break; }
      this.drivingVehicleId = vid || this.drivingVehicleId;
      const vr = vid ? this.vehicleRenders.get(vid) : null;
      if (vr) { this.input.yaw = vr.cur.yaw; }
      this.pending = [];
      if (this.hud['hud-mobile-bar']) this.hud['hud-mobile-bar'].classList.add('vehicle-mode');
      this.audio.ui('vehicle');
    } else if (!me.inVehicle && wasVeh) {
      // Ausgestiegen: Vorhersage am Server-Austrittspunkt neu starten
      this.drivingVehicleId = null;
      this.pending = [];
      this.pred = makePlayerMovementState(me.x, me.y, me.z, me.yaw);
      this.input.yaw = me.yaw;
      this.corr.x = 0; this.corr.z = 0;
      this.hud['hud-mobile-bar']?.classList.remove('vehicle-mode');
      this.audio.ui('vehicle');
      this.wasOnFoot = true;
    }
    if (onFoot && !this.wasOnFoot) { this.pending = []; this.pred = makePlayerMovementState(me.x, me.y, me.z, me.yaw); this.input.yaw = me.yaw; }
    if (me.ragdoll && !wasRagdoll) { this.pending = []; this.pred = null; }
    if (!onFoot) {
      this.pred = null; this.pending = []; this.corr.x = 0; this.corr.z = 0; this.wasOnFoot = false;
      return;
    }
    if (!this.pred) this.pred = makePlayerMovementState(me.x, me.y, me.z, me.yaw);
    // Bestätigte Eingaben entfernen
    while (this.pending.length && this.pending[0].seq <= me.lastSeq) this.pending.shift();
    if (this.pending.length > MAX_PENDING) this.pending.splice(0, this.pending.length - MAX_PENDING);
    const prevX = this.pred.x, prevZ = this.pred.z;
    const jump = Math.hypot(prevX - me.x, prevZ - me.z);
    if (jump > 5 || Math.abs(this.pred.y - me.y) > 2.2) {
      this.pred = makePlayerMovementState(me.x, me.y, me.z, this.input.yaw);
      this.pred.grounded = me.grounded;
      this.corr.x = 0; this.corr.z = 0; this.pending = [];
    } else {
      // Rewind + Replay der noch nicht bestätigten Eingaben
      const st = makePlayerMovementState(me.x, me.y, me.z, this.input.yaw);
      st.grounded = me.grounded;
      if (!me.grounded) st.vy = clamp((this.pred.vy || 0), -30, 7);
      for (const p of this.pending) {
        stepPlayerMovement(st, p.input, p.dt, this._moveCtx(p.elevY));
      }
      st.yaw = this.input.yaw;
      this.corr.x += prevX - st.x; this.corr.z += prevZ - st.z;
      const cl = Math.hypot(this.corr.x, this.corr.z);
      if (cl > 1.2) { const k = 1.2 / cl; this.corr.x *= k; this.corr.z *= k; }
      this.pred = st;
    }
    this.wasOnFoot = true;
  }

  _doorsMap() {
    const out = {};
    for (const e of this.env.doors || []) if (Array.isArray(e)) out[e[0]] = e[1] >= 0.78 ? 1 : 0;
    return out;
  }

  _moveCtx(elevY) {
    const y = Number.isFinite(elevY) ? elevY : this.elevY;
    const colliders = getCollidersWithElevator(y, this.layout, this._doorsMap()).slice();
    for (const vr of this.vehicleRenders.values()) {
      if (vr.id === this.drivingVehicleId) continue;
      const c = vr.cur;
      const cx = Math.abs(Math.cos(c.yaw)), sx = Math.abs(Math.sin(c.yaw));
      const hx = cx * vr.def.halfX + sx * vr.def.halfZ, hz = sx * vr.def.halfX + cx * vr.def.halfZ;
      if (Math.hypot(c.x - (this.pred?.x || 0), c.z - (this.pred?.z || 0)) > 16) continue;
      colliders.push({ x1: c.x - hx, x2: c.x + hx, z1: c.z - hz, z2: c.z + hz, y0: 0, y1: vr.def.height, tag: 'vehicle' });
    }
    return { colliders, elevatorY: y, slippery: this.env.slippery };
  }

  // ============================================================ Auftrag / Umgebung

  setOrder(order) {
    if (this.disposed) return;
    this.currentOrder = order || null;
    const card = this.hud['hud-order-card'];
    if (card) card.classList.toggle('has-order', !!order);
    if (!order) {
      this.orderSig = '';
      if (this.markers) this.markers.clear();
      this._renderOrderBody();
      return;
    }
    const sig = `${order.id}|${JSON.stringify(order.markers || [])}`;
    if (sig !== this.orderSig) {
      this.orderSig = sig;
      if (this.markers) this.markers.setMarkers(order.markers || []);
    }
    this._renderOrderBody();
  }

  _renderOrderBody() {
    const body = this.hud['hud-order-body'];
    if (!body) return;
    const o = this.currentOrder;
    if (!o) {
      if (this.nextOrderAt) {
        const left = Math.max(0, Math.ceil((this.nextOrderAt - Date.now()) / 1000));
        body.innerHTML = `<div class="order-wait"><span class="order-wait-icon">⏳</span><div><strong>Nächster Auftrag in ${left} s</strong><small>Bereite dich vor und bleib in der Nähe der Auftragszone.</small></div></div>`;
      } else {
        body.innerHTML = `<div class="order-wait"><span class="order-wait-icon">📋</span><div><strong>Kein aktiver Auftrag</strong><small>Der nächste Auftrag kommt automatisch.</small></div></div>`;
      }
      return;
    }
    this._renderedOrderId = o.id || null;
    const goal = Math.max(1, o.goal || 1);
    const pct = clamp((o.progress || 0) / goal, 0, 1) * 100;
    const leftNow = Math.max(0, (o.expiresAt ? o.expiresAt - (Date.now() + this.timeOffset) : (o.remainingMs || 0)) / 1000);
    const diffStars = '★'.repeat(clamp(o.difficulty || 1, 1, 5)) + '☆'.repeat(Math.max(0, 5 - clamp(o.difficulty || 1, 1, 5)));
    const markers = (o.markers || []).slice(0, 5).map((m) => `<span class="order-marker-chip" style="--chip:${esc(m.color || '#ffd23f')}">${esc(m.label || m.kind)}</span>`).join('');
    body.innerHTML = `
      <div class="order-head">
        <div class="order-icon">${esc(o.icon || '📦')}</div>
        <div class="order-titles">
          <div class="order-title">${esc(o.title || 'Auftrag')}</div>
          <div class="order-sub"><span class="order-diff" title="Schwierigkeit">${diffStars}</span><span>Runde ${esc(o.round ?? '—')}</span><span class="order-reward">+${fmtMoney(o.reward?.money)} · +${esc(o.reward?.xp ?? 0)} XP</span></div>
        </div>
        <div class="order-timer${leftNow < 15 ? ' urgent' : ''}" id="order-time">${fmtTime(leftNow)}</div>
      </div>
      <p class="order-desc">${esc(o.desc || '')}</p>
      ${o.chain ? `<div class="order-chain"><div class="order-chain-head">🔗 Großauftrag · Schritt ${(o.chain.index || 0) + 1} / ${o.chain.count || 1}</div><div class="order-chain-steps">${(o.chain.labels || []).map((l, i) => `<span class="chain-step${i < (o.chain.index || 0) ? ' done' : i === (o.chain.index || 0) ? ' active' : ''}">${esc(l)}</span>`).join('')}</div></div>` : ''}
      <div class="order-progress-row"><div class="order-progress"><div class="order-progress-fill" id="order-fill" style="width:${pct}%"></div></div><span class="order-progress-text" id="order-progress-text">${esc(o.progress ?? 0)} / ${esc(o.goal ?? 0)}</span></div>
      <div class="order-foot"><span class="order-progress-label">${esc(o.progressText || '')}</span><div class="order-markers">${markers}</div></div>`;
  }

  onOrderResult(r) {
    if (this.disposed || !r) return;
    this._renderedOrderId = null;
    this.currentOrder = null;
    this.orderSig = '';
    if (this.markers) this.markers.clear();
    this.nextOrderAt = Date.now() + (r.nextOrderInMs || 6000);
    this.nextOrderInfo = r;
    this._renderOrderBody();
    if (r.status === 'completed') {
      this.audio.orderComplete();
      const p = this._localRenderPos();
      if (p) this.effects.confetti(p, ['#ffd23f', '#ff8a1f', '#38bdf8', '#34d399', '#f472b6']);
    } else {
      this.audio.orderFailed();
    }
    this.app.showOrderResult(r);
    this.app.syncProfileSoon();
  }

  setEnv(e) {
    const env = this._normEnv(e);
    this.env = env;
    if (this.world3d) this.world3d.setPower(!env.powerOut);
  }

  onRoomEvent(ev) {
    if (!ev) return;
    this.app.showEventBanner(ev);
    this.audio.eventAlert(ev.type);
    if (ev.type === 'power_outage') this.trauma = Math.max(this.trauma, 0.45);
  }

  onRoomState(s) {
    // Raumzustand während des Spiels aktualisieren (Host-Wechsel, Namen, Customization)
    if (s.state && s.state !== 'playing') return;
    this.roomInfo = s;
    let changed = false;
    for (const p of s.players || []) {
      const old = this.members.get(p.id);
      if (!old) { this.members.set(p.id, { ...p }); changed = true; continue; }
      if (old.username !== p.username || old.level !== p.level || old.rank !== p.rank || old.isHost !== p.isHost || JSON.stringify(old.customization) !== JSON.stringify(p.customization)) {
        this.members.set(p.id, { ...p });
        const rec = this.playerRenders.get(p.id);
        if (rec) {
          rec.member = { ...p };
          rec.char.setCustomization(p.customization);
          this._refreshNameplate(rec);
        }
        changed = true;
      }
    }
    for (const id of [...this.members.keys()]) {
      if (!(s.players || []).some((p) => p.id === id)) {
        this.members.delete(id);
        const rec = this.playerRenders.get(id);
        if (rec) { this.scene.remove(rec.char.group); rec.char.dispose(); this.scene.remove(rec.plate.sprite); rec.plate.tex.dispose(); rec.plate.mat.dispose(); this.playerRenders.delete(id); }
        changed = true;
      }
    }
    if (changed) this._updateRosterHud();
  }

  // ============================================================ Chat

  onChatMessage(m) {
    if (!m) return;
    this.chatRecent.push(m);
    if (this.chatRecent.length > 30) this.chatRecent.shift();
    this._appendChatLine(m);
    if (!m.system) this.audio.chatPop();
  }

  _appendChatLine(m) {
    const log = this.hud['hud-chat-log'];
    if (!log) return;
    const line = document.createElement('div');
    line.className = `chat-line${m.system ? ' chat-system' : ''}`;
    if (m.system) line.textContent = m.text;
    else {
      const who = document.createElement('span');
      who.className = 'chat-author';
      who.textContent = `${m.username}: `;
      line.appendChild(who);
      line.appendChild(document.createTextNode(m.text));
    }
    log.appendChild(line);
    while (log.children.length > 6) log.removeChild(log.firstChild);
  }

  openChat() {
    if (this.chatOpen || !this.ready) return;
    this.chatOpen = true;
    this.input.setEnabled(false);
    this.input.releasePointerLock();
    this.hud['chat-form']?.classList.add('open');
    setTimeout(() => this.hud['chat-input']?.focus(), 10);
  }

  closeChat() {
    if (!this.chatOpen) return;
    this.chatOpen = false;
    this.hud['chat-form']?.classList.remove('open');
    this.hud['chat-input']?.blur();
    if (!this.paused) {
      this.input.setEnabled(true);
      this.input.clearPressed();
      if (!this.isTouch) this.input.requestPointerLock();
    }
  }

  // ============================================================ Pause / Zerstören

  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (this.hud['hud-paused']) this.hud['hud-paused'].classList.toggle('hidden', !paused);
    if (paused) {
      if (this.chatOpen) this.closeChat();
      this.input.setEnabled(false);
      this.lastSentInput = null;
    } else {
      this.input.setEnabled(true);
      this.input.clearPressed();
      this.lastFrameAt = performance.now();
      if (!this.isTouch) this.input.requestPointerLock();
    }
  }

  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    this._cleanupPhotoUi();
    cancelAnimationFrame(this._raf);
    try { this.abort.abort(); } catch { /* egal */ }
    for (const u of this.unsubs) { try { u(); } catch { /* egal */ } }
    this.unsubs = [];
    this.input.setEnabled(false);
    this.audio.stopAllEngines();
    this.audio.setAmbient({ inGame: false });
    try { this.markers?.dispose(); } catch { /* egal */ }
    try { this.effects?.dispose(); } catch { /* egal */ }
    try { this.propsR?.dispose(); } catch { /* egal */ }
    for (const rec of this.playerRenders.values()) {
      try { rec.char.dispose(); } catch { /* egal */ }
      try { rec.plate.tex.dispose(); rec.plate.mat.dispose(); } catch { /* egal */ }
    }
    this.playerRenders.clear();
    this.qualityCtl = null;
    this._lastSnapPlayers = null;
    for (const vr of this.vehicleRenders.values()) { try { vr.visual.dispose(); } catch { /* egal */ } }
    this.vehicleRenders.clear();
    try { this.world3d?.dispose(); } catch { /* egal */ }
    try { this.renderer?.dispose(); } catch { /* egal */ }
    this.scene = null;
    this.world3d = null;
    this.propsR = null;
    this.markers = null;
    this.effects = null;
    this.renderer = null;
  }

  // ============================================================ Frame-Schleife

  _loop(nowMs) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._loop);
    const now = nowMs || performance.now();
    // FPS-Limit: Frames werden ausgelassen, ohne die Physik-/Netzlogik zu verändern.
    const fpsLimit = Number(this.gfx.fpsLimit) || 0;
    if (fpsLimit > 0 && this.lastRenderAt) {
      const interval = 1000 / fpsLimit;
      if (now - this.lastRenderAt < interval - 1.0) return;
    }
    const rawMs = this.lastRenderAt ? now - this.lastRenderAt : 16.7;
    this.lastRenderAt = now;
    const frameMs = clamp(rawMs, 0.1, 2000);
    this.frameStats.push(frameMs, now);
    this.fps = this.frameStats.fps;
    let dt = frameMs / 1000;
    const rawDt = rawMs / 1000;
    this.lastFrameAt = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.06) dt = 0.06;
    this.time += dt;
    // Auto-Qualität mit Hysterese (nur echte Render-Frames, nicht Limit-Wartezeit).
    if (this.ready && this.qualityCtl) {
      try {
        const sampleMs = rawDt * 1000;
        this.qualityCtl.sample(sampleMs, now, fpsLimit);
      } catch (err) { console.warn('[Auto-Qualität]', err); }
    }

    const frame = this.input.update(dt);
    if (this.photo) this._handlePhotoInput();
    else if (this.ready && !this.paused && !this.chatOpen) this._handleInput(dt, frame, now);
    if (!this.ready) {
      // Vorschau-Kamera, während der erste Snapshot kommt
      this.camera.position.set(0, 8, 26);
      this.camera.lookAt(0, 2, 0);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const epochNow = Date.now();
    const rt = (epochNow + this.timeOffset) / 1000 - INTERP_DELAY; // Serverzeit in Sekunden
    const serverNowMs = epochNow + this.timeOffset;
    this._updateVehicles(dt, rt);
    this._updatePlayers(dt, rt, serverNowMs);
    this._updatePropsVisual(dt);
    if (this.photo) this._updatePhotoCamera(); else this._updateCamera(dt, frame);
    this._updateWorld(dt, frame, rt);
    this._updateHud(dt, frame, serverNowMs);
    this._updateAudio(dt, serverNowMs);
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.lastRenderInfo = { calls: this.renderer.info.render.calls || 0, triangles: this.renderer.info.render.triangles || 0, points: this.renderer.info.render.points || 0, lines: this.renderer.info.render.lines || 0 };
    this._renderRearCam();
    this._debugAccum += dt;
    if (this._debugAccum >= 0.25) {
      this._debugAccum = 0;
      this._updateDebugUi();
      if (this.mapOverviewOpen) this._drawMapOverview();
    }
  }

  _cycleCamera() {
    this.cameraMode = (this.cameraMode + 1) % 4;
    const names = ['Standard', 'Weitwinkel', 'Nah / Schulter', 'Drohne'];
    this.app.toast(`Kameraansicht: ${names[this.cameraMode]}`, 'info', 1600);
  }

  _handleInput(dt, frame, now) {
    const inp = this.input;
    if (inp.wasPressed('pause') && !this.paused) { this.app.openPause(); return; }
    if (inp.wasPressed('fotoMode')) { this.enterPhotoMode(); return; }
    if (inp.wasPressed('scoreboard')) this.scoreboardPinned = !this.scoreboardPinned;
    if (inp.wasPressed('chat')) { this.openChat(); return; }
    if (inp.wasPressed('cameraView')) this._cycleCamera();
    if (inp.wasPressed('sabotageMenu')) {
      this.sabotagePanelOpen = !this.sabotagePanelOpen;
      this.hud['hud-sabotage']?.classList.toggle('hidden', !this.sabotagePanelOpen);
    }
    if (inp.wasPressed('mapOverview')) this.toggleMapOverview();

    // Aktionen (Flanken)
    const inVehicle = this.meState.inVehicle;
    if (inp.wasPressed('interact') && !inVehicle) this._sendAction('interact');
    if (inp.wasPressed('grab') && !inVehicle) this._sendAction('grab');
    if (inp.wasPressed('throw') && !inVehicle) this._sendAction('throw');
    if (inp.wasPressed('drop') && !inVehicle) this._sendAction('drop');
    if (inp.wasPressed('rotate') && !inVehicle) this._sendAction('rotate');
    if (inp.wasPressed('shove') && !inVehicle) this._sendAction('shove');
    if (inp.wasPressed('vehicle')) this._sendAction('vehicle', undefined, true);

    if (inp.gamepadActive && inp.gamepadName) {
      if (this.gamepadName !== inp.gamepadName) { this.gamepadName = inp.gamepadName; this.app.toast(`Gamepad erkannt: ${inp.gamepadName}`, 'info', 2200); }
    }

    const me = this.meState;
    // Fahrzeug-Kamera sanft hinter dem Fahrzeug ausrichten
    if (inVehicle && this.drivingVehicleId) {
      const vr = this.vehicleRenders.get(this.drivingVehicleId);
      if (vr && Math.abs(frame.throttle) > 0.08 && (inp.lastLookAt ? now - inp.lastLookAt > 900 : true)) {
        inp.yaw = lerpAngle(inp.yaw, vr.cur.yaw, 1 - Math.exp(-2.4 * dt));
      }
    }

    const rawInput = {
      moveX: frame.moveX, moveZ: frame.moveZ, yaw: inp.yaw, jump: frame.jump, sprint: frame.sprint,
      throttle: frame.throttle, steer: frame.steer, brake: frame.brake,
      forkUp: frame.forkUp, forkDown: frame.forkDown, tilt: frame.tilt,
    };
    this._lastThrottle = frame.throttle;

    // Vorhersage in festen 60-Hz-Schritten (nur zu Fuß, nicht ragdoll)
    if (!inVehicle && !me.ridingCart && !me.ragdoll) {
      this.acc = Math.min(this.acc + dt, 0.12);
      while (this.acc >= FIXED_DT) {
        this.acc -= FIXED_DT;
        const seq = ++this.inputSeq;
        const slow = me.carry === 0 ? 1 : me.carry === 1 ? 0.86 : 0.7;
        const stepInput = {
          seq, moveX: rawInput.moveX * slow, moveZ: rawInput.moveZ * slow, yaw: inp.yaw,
          jump: rawInput.jump, sprint: rawInput.sprint && me.carry === 0,
        };
        if (!this.pred) this.pred = makePlayerMovementState(this.latestMe?.x || 0, this.latestMe?.y || 0, this.latestMe?.z || 0, inp.yaw);
        const prevVy = this.pred.vy;
        const res = stepPlayerMovement(this.pred, stepInput, FIXED_DT, this._moveCtx(this.elevY));
        this.pred.yaw = inp.yaw;
        this.pending.push({ seq, input: stepInput, dt: FIXED_DT, elevY: this.elevY });
        if (this.pending.length > MAX_PENDING) this.pending.shift();
        if (res.events.jumped) { this.audio.jump(); }
        if (res.events.landed) {
          if (prevVy < -3.2) { this.audio.land(clamp(-prevVy / 9, 0.25, 1)); this.effects.dust({ x: this.pred.x, y: this.pred.y, z: this.pred.z }, clamp(-prevVy / 10, 0.3, 1)); }
          this.playerRenders.get(this.you)?.char.trigger('land');
        }
        const sp = Math.hypot(this.pred.vx, this.pred.vz);
        if (this.pred.grounded && sp > 0.7) {
          this.stepAccum += sp * FIXED_DT;
          if (this.stepAccum > (frame.sprint ? 2.35 : 1.85)) {
            this.stepAccum = 0; this.stepSide *= -1;
            const surf = this._surfaceAt(this.pred.x, this.pred.z, this.pred.y);
            this.audio.footstep(surf, me.carry ? 0.55 : (frame.sprint ? 0.9 : 0.65));
          }
        }
        this.lastPredMove = sp;
      }
      // Korrektur-Glättung abbauen
      const k = Math.exp(-12 * dt);
      this.corr.x *= k; this.corr.z *= k;
    } else {
      this.acc = 0;
    }

    // Eingaben ~30 Hz senden (oder sofort bei Änderung der Aktionsbits)
    const sendKey = `${rawInput.moveX.toFixed(2)}|${rawInput.moveZ.toFixed(2)}|${rawInput.jump}|${rawInput.sprint}|${rawInput.throttle.toFixed(2)}|${rawInput.steer.toFixed(2)}|${rawInput.brake}|${rawInput.forkUp}|${rawInput.forkDown}|${rawInput.tilt}`;
    if (sendKey !== this.lastSentInput || now - this.lastSendAt > 45) {
      this.lastSentInput = sendKey; this.lastSendAt = now;
      const seq = ++this.inputSeq;
      this.net.emit('player:input', { seq, ...rawInput });
      if (!inVehicle && !me.ridingCart && !me.ragdoll && this.pending.length) {
        // letzten predict-Schritt auf gesendete Sequenz setzen, damit Bestätigungen passen
        const last = this.pending[this.pending.length - 1];
        if (last) last.seq = seq;
      }
    }
    void now;
  }

  _surfaceAt(x, z, y) {
    if (y > 3.6) return 'wood';
    if (this.layout?.id === 'harbor') return x < -27.9 ? 'metal' : (x > -28.5 && x < -16 ? 'asphalt' : 'concrete');
    if (this.layout?.legacy) { if (z > 23.5) return 'asphalt'; return 'concrete'; }
    return this.layout?.roads?.some((r) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2) ? 'asphalt' : 'concrete';
  }

  _renderRearCam() {
    const vr = this.meState.inVehicle && this.drivingVehicleId ? this.vehicleRenders.get(this.drivingVehicleId) : null;
    const v = vr ? (this.vehRender.get(vr.id) || vr.cur) : null;
    const reversing = !!(vr && (v?.speed || 0) < -0.2);
    const show = !!(vr && (reversing || this.rearCamForced));
    const frame = this.hud['rear-cam-frame'];
    if (frame) frame.classList.toggle('hidden', !show);
    if (!show || !this.rearCamera || !this.renderer) return;
    const rc = this.rearCamera;
    const w = this.canvas.clientWidth || 1280, h = this.canvas.clientHeight || 720;
    const rw = Math.min(260, Math.max(150, w * 0.22)), rh = rw * 0.62;
    const rx = w - rw - 16, ryTop = 86;
    const ry = h - ryTop - rh;
    const s = Math.sin(vr.cur.yaw || 0), c = Math.cos(vr.cur.yaw || 0);
    const back = vr.def.halfZ + 0.5;
    const bx = vr.cur.x + s * back, bz = vr.cur.z + c * back;
    const camH = vr.type === 'harborcrane' ? 11.5 : Math.min(3.4, vr.def.height * 0.85 + 0.6);
    rc.position.set(bx, camH, bz);
    rc.lookAt(bx + s * 6.5, camH * 0.35, bz + c * 6.5);
    rc.aspect = rw / rh; rc.updateProjectionMatrix();
    const r = this.renderer;
    r.setScissorTest(true);
    r.setViewport(rx, ry, rw, rh); r.setScissor(rx, ry, rw, rh);
    r.setClearColor(0x0b1424, 1); r.clear(true, true, false);
    r.render(this.scene, rc);
    r.setScissorTest(false); r.setViewport(0, 0, w, h);
  }

  _sendAction(type, extra = undefined, silentFail = false) {
    const payload = extra ? { type, ...extra } : { type };
    this.net.emitAck('player:action', payload, 5000).then((res) => {
      if (res && res.ok === false && res.error && res.error !== 'Zu schnell.' && !silentFail) {
        // Fehlermeldungen wie "zu weit weg" kommen meist als Hinweis; nicht spammen
        if (/cooldown|Abkling/i.test(res.error)) this.app.toast(res.error, 'warn', 1800);
      }
    }).catch(() => {});
    const rec = this.playerRenders.get(this.you);
    if (rec) {
      if (type === 'grab') rec.char.trigger('grab');
      else if (type === 'throw') rec.char.trigger('throw');
      else if (type === 'shove') rec.char.trigger('shove');
    }
  }

  // ============================================================ Interpolation

  _sample(rtSec) {
    const buf = this.snapBuf;
    if (!buf.length) return null;
    if (buf.length === 1 || rtSec <= buf[0].t / 1000) return { a: buf[0], b: buf[0], alpha: 0 };
    const last = buf[buf.length - 1];
    if (rtSec >= last.t / 1000) return { a: last, b: last, alpha: 0 };
    for (let i = buf.length - 1; i > 0; i--) {
      const a = buf[i - 1], b = buf[i];
      if (rtSec >= a.t / 1000 && rtSec <= b.t / 1000) {
        const span = (b.t - a.t) / 1000;
        return { a, b, alpha: span > 0.0001 ? clamp((rtSec - a.t / 1000) / span, 0, 1) : 0 };
      }
    }
    return { a: last, b: last, alpha: 0 };
  }

  _interpPlayer(id, rtSec) {
    const s = this._sample(rtSec);
    if (!s) return null;
    const pa = s.a.players.get(id), pb = s.b.players.get(id);
    if (!pa || !pb) return pb || pa || null;
    if (pa === pb || s.alpha <= 0) return pb;
    const qa = pa.rq, qb = pb.rq;
    let rq = qb;
    if (pa.ragdoll || pb.ragdoll) {
      const A = new THREE.Quaternion(qa[0], qa[1], qa[2], qa[3]);
      const B = new THREE.Quaternion(qb[0], qb[1], qb[2], qb[3]);
      A.slerp(B, s.alpha);
      rq = [A.x, A.y, A.z, A.w];
    }
    return {
      id, x: lerp(pa.x, pb.x, s.alpha), y: lerp(pa.y, pb.y, s.alpha), z: lerp(pa.z, pb.z, s.alpha),
      yaw: lerpAngle(pa.yaw, pb.yaw, s.alpha), flags: pb.flags, grounded: pb.grounded, ragdoll: pb.ragdoll, carry: pb.carry,
      pushing: pb.pushing, inVehicle: pb.inVehicle, ridingCart: pb.ridingCart, emote: pb.emote, lastSeq: pb.lastSeq, rq,
    };
  }

  _interpVehicle(id, rtSec) {
    const s = this._sample(rtSec);
    const vr = this.vehicleRenders.get(id);
    if (!vr) return null;
    if (!s) return { ...vr.latest };
    const va = s.a.vehicles.get(id), vb = s.b.vehicles.get(id);
    if (!va || !vb) return { ...(vb || va || vr.latest) };
    return {
      id, x: lerp(va.x, vb.x, s.alpha), z: lerp(va.z, vb.z, s.alpha), yaw: lerpAngle(va.yaw, vb.yaw, s.alpha),
      speed: lerp(va.speed, vb.speed, s.alpha), steer: lerp(va.steer, vb.steer, s.alpha), fork: lerp(va.fork, vb.fork, s.alpha),
      tilt: lerp(va.tilt, vb.tilt, s.alpha), wheelSpin: lerp(va.wheelSpin, vb.wheelSpin, s.alpha),
      doorsOpen: lerp(va.doorsOpen, vb.doorsOpen, s.alpha), driverId: vb.driverId, heldStack: vb.heldStack,
      health: lerp(va.health ?? 1, vb.health ?? 1, s.alpha), craneYaw: lerpAngle(va.craneYaw || 0, vb.craneYaw || 0, s.alpha),
      trolley: lerp(va.trolley || 0, vb.trolley || 0, s.alpha), locked: vb.locked !== false, towedId: vb.towedId || null,
      craneDisabled: !!vb.craneDisabled,
    };
  }

  _updateVehicles(dt, rtSec) {
    for (const [id, vr] of this.vehicleRenders) {
      const iv = this._interpVehicle(id, rtSec);
      if (!iv) continue;
      vr.cur.x = iv.x; vr.cur.z = iv.z; vr.cur.yaw = iv.yaw; vr.cur.speed = iv.speed; vr.cur.steer = iv.steer;
      vr.cur.fork = iv.fork; vr.cur.tilt = iv.tilt; vr.cur.wheelSpin = iv.wheelSpin; vr.cur.doorsOpen = iv.doorsOpen;
      vr.cur.driverId = iv.driverId; vr.cur.heldStack = !!iv.heldStack; vr.cur.health = iv.health; vr.cur.craneYaw = iv.craneYaw;
      vr.cur.trolley = iv.trolley; vr.cur.locked = iv.locked; vr.cur.towedId = iv.towedId; vr.cur.craneDisabled = iv.craneDisabled;
      vr.visual.update(dt, this.time, {
        x: iv.x, z: iv.z, yaw: iv.yaw, speed: iv.speed, steer: iv.steer, fork: iv.fork, tilt: iv.tilt,
        wheelSpin: iv.wheelSpin, doorsOpen: iv.doorsOpen, driverPresent: !!iv.driverId, lightsOn: !!iv.driverId,
        craneYaw: iv.craneYaw, trolley: iv.trolley, health: iv.health, locked: iv.locked, braking: Math.abs(iv.speed) < 0.05,
      });
      this.vehRender.set(id, iv);
      vr.visual.group.position.set(iv.x, 0, iv.z);
      vr.visual.group.rotation.y = iv.yaw;
    }
  }

  _updatePlayers(dt, rtSec, serverNowMs) {
    // Eigene Position bestimmen
    const me = this.meState;
    const onFootLocal = this.wasOnFoot && this.pred && !me.inVehicle && !me.ridingCart && !me.ragdoll;
    let localPos = null;
    if (onFootLocal) {
      localPos = { x: this.pred.x + this.corr.x, y: this.pred.y, z: this.pred.z + this.corr.z, yaw: this.input.yaw, speed: Math.hypot(this.pred.vx, this.pred.vz), grounded: this.pred.grounded, ragdoll: false, rq: [0, 0, 0, 1] };
    } else {
      const ip = this._interpPlayer(this.you, rtSec);
      if (ip) localPos = { x: ip.x, y: ip.y, z: ip.z, yaw: ip.yaw, speed: 0, grounded: ip.grounded, ragdoll: ip.ragdoll, rq: ip.rq };
    }
    this._localPosCache = localPos;

    const ids = new Set();
    for (const id of this._sample(rtSec)?.b?.players.keys() || []) ids.add(id);
    if (this.latestMe) ids.add(this.you);
    for (const id of this.playerRenders.keys()) ids.add(id);

    for (const id of ids) {
      const member = this.members.get(id);
      if (!member) continue;
      const rec = this._ensurePlayerRender(id);
      if (!rec) continue;
      const isLocal = id === this.you;
      let p = isLocal ? localPos : this._interpPlayer(id, rtSec);
      if (!p) { rec.char.group.visible = false; rec.plate.sprite.visible = false; continue; }
      rec.char.group.visible = true;

      // Fahrzeug / Wagen bestimmen
      let vehType = null, vehBase = 0, vdef = null;
      let px = p.x, py = p.y, pz = p.z, pyaw = p.yaw;
      if (p.inVehicle) {
        let vid = null;
        if (isLocal) vid = this.drivingVehicleId;
        if (!vid) {
          for (const [vId, v] of this.vehRender) if (v.driverId === id) { vid = vId; break; }
        }
        const vr = vid ? this.vehicleRenders.get(vid) : null;
        const iv = vid ? this.vehRender.get(vid) : null;
        if (vr && iv) {
          const seat = vr.def.seat;
          const c = Math.cos(iv.yaw), s = Math.sin(iv.yaw);
          px = iv.x + seat[0] * c + seat[2] * s;
          pz = iv.z - seat[0] * s + seat[2] * c;
          py = vr.type === 'harborcrane' ? 9.35 : (['forklift', 'palletjack', 'van', 'evan', 'sweeper'].includes(vr.type) ? 0 : Math.max(0, (seat[1] || 1.1) - 0.6));
          pyaw = iv.yaw; vehType = vr.type; vdef = vr.def; vehBase = py;
        }
      }

      const distC = Math.hypot(px - this.camera.position.x, pz - this.camera.position.z);
      const animSpeed = isLocal ? (onFootLocal ? localPos.speed : 0) : clamp(distC >= 0 ? (() => {
        if (!rec.lastPos) return 0;
        const sp = Math.hypot(px - rec.lastPos.x, pz - rec.lastPos.z) / Math.max(0.001, dt);
        return rec.speed + (clamp(sp, 0, 12) - rec.speed) * Math.min(1, dt * 10);
      })() : 0, 0, 12);
      if (!isLocal) rec.speed = animSpeed;
      if (rec.lastPos) rec.lastPos.x = px, rec.lastPos.y = py, rec.lastPos.z = pz; else rec.lastPos = { x: px, y: py, z: pz };

      // Einmal-Animationen für eigene Aktionen
      if (isLocal) {
        if (p.ragdoll && !rec.wasRagdoll) rec.char.trigger('hit');
        if (!p.ragdoll && rec.wasRagdoll) rec.char.trigger('land');
      }
      rec.wasRagdoll = p.ragdoll;

      const anim = {
        x: px, y: py, z: pz, yaw: pyaw, speed: animSpeed, grounded: p.grounded, ragdoll: p.ragdoll,
        ragQ: new THREE.Quaternion(p.rq[0], p.rq[1], p.rq[2], p.rq[3]),
        vehicle: vehType, carrying: CARRY_NAMES[p.carry] || null, pushing: !!p.pushing,
        emote: EMOTE_NAMES[p.emote] || null, ridingCart: !!p.ridingCart,
      };
      rec.char.update(dt, this.time, anim);

      // Namensschild
      const plate = rec.plate.sprite;
      if (isLocal || distC > 34) { plate.visible = false; }
      else {
        plate.visible = true;
        let pyTop = py + 2.12;
        if (vehType && vdef) pyTop = vehBase + vdef.height + 0.42;
        else if (p.ragdoll) pyTop = py + 0.7;
        else if (p.ridingCart) pyTop = py + 1.9;
        plate.position.set(px, pyTop, pz);
      }
      // Namen aktuell halten
      if (rec.member.username !== member.username || rec.member.level !== member.level || rec.member.isHost !== member.isHost) {
        rec.member = { ...member };
        this._refreshNameplate(rec);
      }
    }
  }

  _updatePropsVisual(dt) {
    const k = 1 - Math.exp(-22 * dt);
    for (const rec of this.propRecs.values()) {
      const t = rec.t, c = rec.cur;
      c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k; c.z += (t.z - c.z) * k;
      rec.cq.slerp(rec.tq, k);
      this.propsR.updateProp(rec.desc, {
        x: c.x, y: c.y, z: c.z, qx: rec.cq.x, qy: rec.cq.y, qz: rec.cq.z, qw: rec.cq.w, health: rec.health, broken: rec.broken,
      });
    }
    if (this.propsR) this.propsR.update(dt, this.time, this.camera, this.env);
  }

  _localRenderPos() {
    if (this._localPosCache) return { x: this._localPosCache.x, y: this._localPosCache.y, z: this._localPosCache.z };
    if (this.latestMe) return { x: this.latestMe.x, y: this.latestMe.y, z: this.latestMe.z };
    return { x: 0, y: 0, z: 0 };
  }

  // ============================================================ Kamera

  _updateCamera(dt, frame) {
    const inp = this.input;
    const me = this.meState;
    const cam = this.camera;
    let tx, ty, tz, dist, height, targetYOff = 0.25, baseY = 1.35;

    if (this.wasOnFoot && this.pred && !me.ragdoll && !me.inVehicle && !me.ridingCart) {
      const p = this.pred;
      tx = p.x + this.corr.x; ty = p.y; tz = p.z + this.corr.z;
      dist = 4.7; height = 1.25;
      if (frame.sprint && Math.hypot(p.vx, p.vz) > 5.2) dist += 0.5;
    } else if (me.inVehicle && this.drivingVehicleId) {
      const vr = this.vehicleRenders.get(this.drivingVehicleId);
      const iv = this.vehRender.get(this.drivingVehicleId);
      if (vr && iv) {
        tx = iv.x; ty = 0; tz = iv.z;
        dist = vr.type === 'van' ? 6.8 : vr.type === 'forklift' ? 5.8 : 4.8;
        height = vr.type === 'van' ? 2.5 : vr.type === 'forklift' ? 2.4 : 1.9;
        baseY = vr.type === 'van' ? 1.85 : vr.type === 'forklift' ? 1.55 : 1.15;
      } else { const lp = this._localRenderPos(); tx = lp.x; ty = lp.y; tz = lp.z; dist = 5; height = 2.2; }
    } else {
      const lp = this._localRenderPos();
      tx = lp.x; ty = lp.y; tz = lp.z;
      dist = 5.2; height = 2.1;
      if (me.ragdoll) baseY = 0.4;
    }

    const yaw = inp.yaw, pitch = inp.pitch;
    const fwd = yawForward(yaw); const right = yawRight(yaw);
    const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
    const targetX = tx + right.x * 0.42, targetZ = tz + right.z * 0.42;
    const targetY = ty + (me.inVehicle ? baseY : (me.ragdoll ? Math.max(ty, ty) + 0.1 : ty + baseY));
    let cx = targetX - fwd.x * dist * cosP;
    let cz = targetZ - fwd.z * dist * cosP;
    let cy = targetY + height * 0.45 + dist * sinP + (me.inVehicle ? 0.8 : 0.25);

    // Kameramodi: Standard, Weitwinkel, Nah/Schulter, Drohne
    { const cm = this.cameraMode; if (cm === 1) { dist *= 1.45; height *= 1.3; } else if (cm === 2) { dist *= 0.72; height *= 0.82; } else if (cm === 3) { dist *= 1.25; height = Math.max(height, 4.2) + dist * 1.15; } }
    dist *= clamp(Number(this.input?.controls?.cameraDistance) || 1, 0.6, 1.6);
    // Kamera nicht hinter Wänden verschwinden lassen (2D-Sichtlinientest gegen hohe Kollider).
    // Im Fahrzeug nie zu weit hineinziehen, sonst steckt die Kamera im Führerhaus/Dach.
    const colliders = getCollidersWithElevator(this.elevY, this.layout, this._doorsMap());
    const minT = me.inVehicle ? 0.6 : 0.3;
    let tScale = 1;
    for (let i = 3; i <= 10; i++) {
      const t = i / 10;
      if (t < minT) continue;
      const sx = lerp(targetX, cx, t), sz = lerp(targetZ, cz, t), sy = lerp(targetY, cy, t);
      let blocked = false;
      for (const c of colliders) {
        if (c.x1 - 0.16 <= sx && sx <= c.x2 + 0.16 && c.z1 - 0.16 <= sz && sz <= c.z2 + 0.16 && sy >= c.y0 - 0.1 && sy <= c.y1 + 0.2) { blocked = true; break; }
      }
      if (blocked) { tScale = Math.max(minT, (i - 1) / 10 - 0.02); break; }
    }
    cx = lerp(targetX, cx, tScale); cz = lerp(targetZ, cz, tScale); cy = lerp(targetY + 0.35, cy, tScale);
    // Bodenkontakt verhindern
    const floor = getFloorHeight(cx, cz, Math.max(cy, ty), this.elevY, this.layout);
    if (cy < floor + 0.32) cy = floor + 0.32;

    // Kamerawackeln (bei „Weniger Bewegung“ aus)
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const reducedMotion = !!(this.gfx.reducedMotion || this.app?.profile?.graphics?.reducedMotion);
    const shake = reducedMotion ? 0 : this.trauma * this.trauma * 0.32;
    const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
    cam.position.set(cx + sx, cy + sy, cz);
    cam.lookAt(targetX + sx * 0.3, targetY + 0.18, targetZ);
    const targetFov = (this.gfx.fov || 72) + (frame.sprint && this.wasOnFoot && Math.hypot(this.pred?.vx || 0, this.pred?.vz || 0) > 5 ? 4 : 0) + (me.inVehicle && Math.abs(this.vehRender.get(this.drivingVehicleId)?.speed || 0) > 6 ? 4 : 0);
    cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 5);
    cam.updateProjectionMatrix();
  }

  // ============================================================ Foto-Modus (V3.1)

  togglePhotoMode(force = null) {
    const next = force === null ? !this.photo : !!force;
    if (next) this.enterPhotoMode(); else this.exitPhotoMode();
  }

  enterPhotoMode() {
    if (this.photo || !this.ready || this.disposed) return;
    const cam = this.camera;
    // Fokus: Fahrzeug beim Fahren, sonst die eigene Spielfigur.
    let fx, fy, fz;
    if (this.meState.inVehicle && this.drivingVehicleId && this.vehRender.get(this.drivingVehicleId)) {
      const iv = this.vehRender.get(this.drivingVehicleId);
      fx = iv.x; fy = 1.2; fz = iv.z;
    } else {
      const lp = this._localRenderPos();
      fx = lp.x; fy = (lp.y || 0) + 1.05; fz = lp.z;
    }
    const dx = cam.position.x - fx, dy = cam.position.y - fy, dz = cam.position.z - fz;
    const len = Math.hypot(dx, dy, dz) || 4;
    this.photo = {
      focus: { x: fx, y: fy, z: fz },
      yaw: Math.atan2(dx, dz),
      pitch: clamp(Math.asin(clamp(dy / Math.max(0.001, len), -1, 1)), -0.5, 1.1),
      dist: clamp(len, 2.2, 12),
      fov: clamp(Number(this.gfx.fov) || 72, 30, 100),
      filter: 'none',
    };
    this.input.releasePointerLock?.();
    document.body.classList.add('photo-mode');
    this.hud['hud-pause-btn']?.blur?.();
    document.getElementById('photo-overlay')?.classList.remove('hidden');
    document.getElementById('hud')?.classList.add('photo-on');
    const status = document.getElementById('photo-status'); if (status) status.textContent = '';
    this._applyPhotoFilter();
    this._syncPhotoControls();
    this.app?.toast?.('Foto-Modus: Ziehen dreht die Kamera, Mausrad zoomt, P oder Esc beendet.', 'info', 2600);
  }

  exitPhotoMode({ silent = false } = {}) {
    if (!this.photo) return;
    this.photo = null;
    this._cleanupPhotoUi();
    if (this.camera) { this.camera.fov = clamp(Number(this.gfx.fov) || 72, 30, 100); this.camera.updateProjectionMatrix(); }
    if (!silent && !this.paused && this.input.enabled && !this.isTouch) this.input.requestPointerLock?.();
  }

  _cleanupPhotoUi() {
    document.body.classList.remove('photo-mode');
    document.getElementById('photo-overlay')?.classList.add('hidden');
    document.getElementById('hud')?.classList.remove('photo-on');
    if (this.canvas?.style) this.canvas.style.filter = '';
  }

  _applyPhotoFilter() {
    const css = PHOTO_FILTERS[this.photo?.filter || 'none'] || '';
    if (this.canvas?.style) this.canvas.style.filter = css;
  }

  _syncPhotoControls() {
    if (!this.photo) return;
    const fovEl = document.getElementById('photo-fov'); const fovOut = document.getElementById('photo-fov-val');
    if (fovEl) fovEl.value = String(Math.round(this.photo.fov));
    if (fovOut) fovOut.textContent = `${Math.round(this.photo.fov)}°`;
    const zoomEl = document.getElementById('photo-zoom'); const zoomOut = document.getElementById('photo-zoom-val');
    if (zoomEl) zoomEl.value = String(Math.round(this.photo.dist * 10));
    if (zoomOut) zoomOut.textContent = `${this.photo.dist.toFixed(1)} m`;
    const filterEl = document.getElementById('photo-filter'); if (filterEl) filterEl.value = this.photo.filter;
  }

  _handlePhotoInput() {
    const inp = this.input;
    if (inp.wasPressed('fotoMode') || inp.wasPressed('pause')) { this.exitPhotoMode(); return; }
    inp.clearPressed();
  }

  _updatePhotoCamera() {
    const ph = this.photo; if (!ph) return;
    const cam = this.camera;
    const cosP = Math.cos(ph.pitch);
    cam.position.set(
      ph.focus.x + Math.sin(ph.yaw) * ph.dist * cosP,
      Math.max(0.3, ph.focus.y + Math.sin(ph.pitch) * ph.dist),
      ph.focus.z + Math.cos(ph.yaw) * ph.dist * cosP,
    );
    cam.lookAt(ph.focus.x, ph.focus.y, ph.focus.z);
    if (Math.abs(cam.fov - ph.fov) > 0.05) { cam.fov = ph.fov; cam.updateProjectionMatrix(); }
  }

  /** Rendert den aktuellen Frame und speichert ihn als PNG (optional mit Filter). */
  takePhoto() {
    if (!this.photo || !this.renderer) return;
    const status = document.getElementById('photo-status');
    try {
      this.renderer.render(this.scene, this.camera);
      const src = this.canvas;
      const w = src.width, h = src.height;
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      const css = PHOTO_FILTERS[this.photo.filter] || '';
      if (css && 'filter' in ctx) { try { ctx.filter = css; } catch { /* egal */ } }
      ctx.drawImage(src, 0, 0, w, h);
      const name = `disaster-company-foto-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
      const finish = (blob) => {
        if (!blob) { if (status) status.textContent = 'Foto konnte nicht erstellt werden.'; return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        if (status) status.textContent = `📷 Foto gespeichert: ${name}`;
        this.audio.ui?.('click');
      };
      if (out.toBlob) out.toBlob(finish, 'image/png'); else finish(null);
    } catch (err) {
      if (status) status.textContent = 'Foto fehlgeschlagen: ' + (err?.message || 'unbekannter Fehler');
    }
  }

  // ============================================================ Welt / FX

  _updateWorld(dt, frame, rtSec) {
    const w = this.world3d;
    if (w) {
      w.update(dt, this.time, { elevatorY: this.elevY, env: this.env });
      if (w.elevatorDeck && w.elevatorDeck.position) {
        // Aufzugsfahrstuhl-Höhe wird in buildStaticWorld animiert; Kollisionen nutzen this.elevY
      }
    }
    if (this.markers) this.markers.update(dt, this.time, this.vehRender);
    if (this.effects) this.effects.update(dt);

    // FX-Uhr: world:fx kommt gesammelt; Aufzugssound usw. werden dort abgespielt.
    void frame; void rtSec;
  }

  onFx(events) {
    if (!Array.isArray(events)) return;
    const lp = this._localRenderPos();
    const camPos = this.camera.position;
    const volAt = (x, y, z, range = 28) => {
      const d = Math.hypot((x || 0) - camPos.x, (y || 0) - camPos.y, (z || 0) - camPos.z);
      return clamp(1 - d / range, 0, 1);
    };
    for (const ev of events) {
      if (!ev || !ev.t) continue;
      switch (ev.t) {
        case 'remove':
          if (ev.id) this._removeProp(ev.id);
          break;
        case 'damage': {
          const rec = this.propRecs.get(ev.id);
          if (rec) { rec.health = ev.health ?? rec.health; rec.broken = rec.health <= 0; }
          const v = volAt(ev.x, ev.y, ev.z, 22);
          if (v > 0.03) {
            const mat = materialForKind(rec?.desc.kind);
            this.effects.impact({ x: ev.x, y: (ev.y || 0) - 0.2, z: ev.z }, clamp(ev.strength || 0.5, 0.2, 1.4), mat);
            this.audio.impact(clamp(v * (ev.strength || 0.5) * 0.9, 0.05, 1), mat, { x: ev.x, y: ev.y, z: ev.z });
            if (v > 0.55) this.trauma = Math.max(this.trauma, clamp((ev.strength || 0.5) * 0.35 * v, 0, 0.6));
          }
          break;
        }
        case 'break': {
          const rec = this.propRecs.get(ev.id);
          if (rec) { rec.health = 0; rec.broken = true; } else this._removeProp(ev.id);
          const v = volAt(ev.x, ev.y, ev.z, 32);
          if (v > 0.02) {
            this.effects.cardboard({ x: ev.x, y: Math.max(0.1, (ev.y || 0.4) - 0.3), z: ev.z }, 22);
            this.audio.impact(clamp(v * 0.8, 0.1, 1), 'cardboard', { x: ev.x, y: ev.y, z: ev.z });
          }
          if (v > 0.02) this.audio.breakPackage({ x: ev.x, y: ev.y, z: ev.z });
          if (v > 0.4) this.trauma = Math.max(this.trauma, 0.3 * v);
          break;
        }
        case 'impact': {
          const rec = this.propRecs.get(ev.id);
          const mat = ev.material || materialForKind(rec?.desc.kind);
          const v = volAt(ev.x, ev.y, ev.z, 24);
          if (v > 0.03) {
            this.audio.impact(clamp((ev.strength || 0.5) * v, 0.05, 1), mat, { x: ev.x, y: ev.y, z: ev.z });
            if ((ev.strength || 0) > 0.45) this.effects.impact({ x: ev.x, y: ev.y, z: ev.z }, clamp(ev.strength, 0.3, 1), mat);
            if (v > 0.6 && (ev.strength || 0) > 0.7) this.trauma = Math.max(this.trauma, 0.15 * v);
          }
          break;
        }
        case 'vehicleImpact': {
          const v = volAt(ev.x, ev.y, ev.z, 30);
          if (v > 0.03) {
            this.audio.impact(clamp((ev.strength || 0.6) * v, 0.1, 1), 'metal', { x: ev.x, y: ev.y, z: ev.z });
            if (v > 0.6) this.trauma = Math.max(this.trauma, clamp((ev.strength || 0.5) * 0.5 * v, 0, 0.7));
          }
          break;
        }
        case 'shove': {
          const v = volAt(ev.x, ev.y, ev.z, 20);
          if (ev.pid === this.you) this.audio.shove(0.85);
          else if (v > 0.05) this.audio.shove(v * 0.6);
          if (ev.target === this.you) { this.trauma = Math.max(this.trauma, 0.55); }
          this.effects.dust({ x: ev.x, y: ev.y, z: ev.z }, 0.4);
          break;
        }
        case 'ragdoll': {
          const v = volAt(ev.x, ev.y, ev.z, 26);
          if (ev.pid === this.you) { this.audio.ragdoll(0.9); this.trauma = Math.max(this.trauma, 0.7); }
          else if (v > 0.05) this.audio.ragdoll(v * 0.7);
          this.effects.dust({ x: ev.x, y: Math.max(0.1, ev.y - 0.7), z: ev.z }, 0.8);
          break;
        }
        case 'getup':
          if (ev.pid === this.you) this.audio.ui('click');
          break;
        case 'trampoline': {
          const v = volAt(ev.x, ev.y, ev.z, 22);
          if (v > 0.03) { this.effects?.dust?.({ x: ev.x, y: (ev.y || 0.4) + 0.1, z: ev.z }, 0.5); this.audio.land?.(clamp(v * 0.6, 0.2, 0.9)); if (ev.pid === this.you) this.trauma = Math.max(this.trauma, 0.22); }
          break;
        }
        case 'land': {
          const v = volAt(ev.x, ev.y, ev.z, 20);
          if (ev.pid === this.you) { this.trauma = Math.max(this.trauma, clamp((ev.strength || 0.4) * 0.45, 0.12, 0.5)); this.audio.land(clamp(ev.strength || 0.5, 0.25, 1)); }
          else if (v > 0.06) this.audio.land(v * 0.45);
          if ((ev.strength || 0) > 0.35) this.effects.dust({ x: ev.x, y: ev.y, z: ev.z }, ev.strength || 0.5);
          break;
        }
        case 'grab': {
          const v = volAt(ev.x, ev.y, ev.z, 18);
          if (ev.pid === this.you || v > 0.1) this.audio.grab(ev.pid === this.you ? 0.8 : v * 0.45);
          break;
        }
        case 'drop': {
          const v = volAt(ev.x, ev.y, ev.z, 20);
          if (ev.pid === this.you || v > 0.08) this.audio.drop(ev.pid === this.you ? 0.8 : v * 0.5);
          if ((ev.y || 0) > 0.6) this.effects.dust({ x: ev.x, y: 0.1, z: ev.z }, 0.3);
          break;
        }
        case 'throw': {
          if (ev.pid === this.you) this.audio.throwWhoosh(0.8);
          break;
        }
        case 'emote': {
          if (ev.pid === this.you) {
            const rec = this.playerRenders.get(this.you);
            if (rec) rec.char.trigger(ev.emote === 'wave' ? 'grab' : 'land');
          }
          break;
        }
        case 'vehicle': {
          if (ev.pid === this.you) {
            // Kamera-/Moduswechsel wird in _reconcile behandelt
            if (ev.action === 'enter') this.app.toast('Fahrzeug betreten – mit F aussteigen.', 'info', 2200);
          } else {
            const v = volAt(ev.x, 0.6, ev.z, 18);
            if (v > 0.1) this.audio.ui('click');
          }
          break;
        }
        case 'doors': {
          const v = volAt(ev.x, ev.y, ev.z, 22);
          if (v > 0.05) this.audio.impact(clamp(v * 0.4, 0.05, 0.5), 'metal', { x: ev.x, y: ev.y, z: ev.z });
          break;
        }
        case 'elevator':
          if (volAt(ev.x || 1, ev.y || 2, ev.z || 7.5, 30) > 0.04 || ev.action === 'call') this.audio.elevatorDing();
          break;
        case 'cart': {
          const v = volAt(ev.x, ev.y, ev.z, 18);
          if (v > 0.08) { if (ev.action === 'mount') this.audio.grab(v * 0.5); else this.audio.drop(v * 0.5); }
          break;
        }
        case 'attach':
          if (volAt(ev.x, ev.y, ev.z, 16) > 0.1) this.audio.impact(0.3, 'metal', { x: ev.x, y: ev.y, z: ev.z });
          break;
        case 'detach':
          if (volAt(ev.x, ev.y, ev.z, 16) > 0.1) this.audio.drop(0.5);
          break;
        case 'teleport':
          if (ev.id === this.you) {
            this.pending = []; this.corr.x = 0; this.corr.z = 0;
            this.pred = makePlayerMovementState(ev.x, ev.y, ev.z, this.input.yaw);
            if (this.app?.refreshGameColliders) this.app.refreshGameColliders();
          }
          break;
        case 'event': {
          const v = volAt(ev.x, ev.y, ev.z, 36);
          if (v > 0.02) {
            if (ev.event === 'conveyor_fault') this.effects.sparks({ x: ev.x, y: (ev.y || 1) + 0.2, z: ev.z }, 24);
            else if (ev.event === 'fallen_racks' || ev.event === 'big_delivery') this.effects.dust({ x: ev.x, y: Math.max(0.1, (ev.y || 1) - 0.8), z: ev.z }, 1.1);
            else if (ev.event === 'power_outage') this.effects.sparks({ x: ev.x, y: (ev.y || 6) - 1.5, z: ev.z }, 20);
            this.trauma = Math.max(this.trauma, 0.25 * v);
          }
          break;
        }
        case 'sabotage': {
          const v = volAt(ev.x, ev.y, ev.z, 22);
          if (v > 0.04 || ev.by === this.you) {
            if (ev.method === 'confetti_trap' || ev.method === 'bubble_trap') this.effects?.confetti?.({ x: ev.x, y: ev.y || 1, z: ev.z }, ['#f472b6', '#38bdf8', '#fde047', '#a78bfa'], 16);
            this.effects?.dust?.({ x: ev.x, y: Math.max(0.1, (ev.y || 1) - 0.4), z: ev.z }, 0.45);
            this.audio.ui('click');
          }
          if (ev.targetId === this.you) this.trauma = Math.max(this.trauma, 0.4);
          break;
        }
        case 'bubbles': this.effects?.confetti?.({ x: ev.x, y: ev.y || 0.8, z: ev.z }, ['#e0f2fe', '#bae6fd', '#ffffff', '#7dd3fc'], 18); break;
        case 'confetti': this.effects?.confetti?.({ x: ev.x, y: ev.y || 2, z: ev.z }, ['#ffd23f', '#f472b6', '#38bdf8', '#34d399', '#fb923c'], 26); break;
        case 'rogueCleaner': if (volAt(ev.x, 0.4, ev.z, 20) > 0.1) this.effects?.dust?.({ x: ev.x, y: 0.15, z: ev.z }, 0.25); break;
        case 'sweep': if (volAt(ev.x, ev.y, ev.z, 14) > 0.08) this.effects?.dust?.({ x: ev.x, y: ev.y || 0.2, z: ev.z }, 0.3); break;
        case 'chickenCaught': this.effects?.dust?.({ x: ev.x, y: Math.max(0.1, (ev.y || 0.4) - 0.2), z: ev.z }, 0.35); this.audio.ui('success'); break;
        case 'sounds': if (ev.sound === 'chicken' && volAt(ev.x, ev.y, ev.z, 20) > 0.08) this.audio.ui('click'); break;
        case 'repairSpark': if (volAt(ev.x, ev.y, ev.z, 16) > 0.08) this.effects?.sparks?.({ x: ev.x, y: ev.y || 0.8, z: ev.z }, 6); break;
        case 'repair': {
          const v = volAt(ev.x, ev.y, ev.z, 24);
          if (v > 0.03) {
            this.effects?.sparks?.({ x: ev.x, y: ev.y || 1.2, z: ev.z }, 14);
            this.effects?.dust?.({ x: ev.x, y: Math.max(0.1, (ev.y || 1) - 0.5), z: ev.z }, 0.35);
          }
          if (ev.by === this.you) this.audio.ui('success');
          break;
        }
        case 'machineBreak': {
          const v = volAt(ev.x, ev.y, ev.z, 30);
          if (v > 0.03) {
            this.effects?.sparks?.({ x: ev.x, y: ev.y || 1.3, z: ev.z }, 22);
            this.audio.impact(clamp(v * 0.9, 0.1, 1), 'metal', { x: ev.x, y: ev.y, z: ev.z });
            if (v > 0.5) this.trauma = Math.max(this.trauma, 0.28 * v);
          }
          break;
        }
        case 'machine': if (volAt(ev.x, ev.y, ev.z, 20) > 0.08) this.audio.ui('click'); break;
        case 'vehicleDamage': {
          const v = volAt(ev.x, ev.y, ev.z, 26);
          if (v > 0.04) { this.audio.impact(clamp(v * 0.8, 0.1, 1), 'metal', { x: ev.x, y: ev.y, z: ev.z }); this.effects?.sparks?.({ x: ev.x, y: ev.y || 1, z: ev.z }, 10); }
          if (ev.vid === this.drivingVehicleId) this.trauma = Math.max(this.trauma, 0.4);
          break;
        }
        case 'hook': case 'couple': case 'uncouple': case 'lock': case 'attach': {
          const v = volAt(ev.x, ev.y, ev.z, 20);
          if (v > 0.06) this.audio.impact(clamp(v * 0.5, 0.08, 0.8), 'metal', { x: ev.x, y: ev.y, z: ev.z });
          break;
        }
        case 'eventTaskDone': {
          const v = volAt(ev.x, ev.y, ev.z, 36);
          if (v > 0.04) { this.effects?.confetti?.({ x: ev.x, y: ev.y || 1.5, z: ev.z }, ['#ffd23f', '#34d399', '#38bdf8', '#f472b6'], 16); this.audio.ui('success'); }
          break;
        }
        case 'rcEnd': break;
        default: break;
      }
    }
    void lp;
  }

  // ============================================================ Audio

  _updateAudio(dt, serverNowMs) {
    this.audio.setVolumes(this.app.profile.audio);
    this.audio.setListenerFromCamera(this.camera);
    this.audioAccum += dt;
    if (this.audioAccum < 0.2) return;
    this.audioAccum = 0;
    const lp = this._localRenderPos();
    const outside = lp.z > 23.2 || lp.x < -35.5 || lp.x > 35.5 || lp.z < -23.5;
    let nearBelt = false;
    for (const b of (this.layout?.belts || BELTS) || []) { if (dist2D(lp.x, lp.z, b.cx ?? b.x ?? 0, b.cz ?? b.z ?? 0) < 7) { nearBelt = true; break; } }
    const nearMachine = (this.layout?.machines || []).some((m) => dist2D(lp.x, lp.z, m.x, m.z) < 9) || (this.mapId === 'legacy' && (dist2D(lp.x, lp.z, 1, 7) < 8 || lp.x < -24));
    this.audio.setAmbient({ inGame: true, powerOut: this.env.powerOut, nearBelt, nearMachine, outside });
    for (const [id, vr] of this.vehicleRenders) {
      const v = this.vehRender.get(id) || vr.cur;
      const active = true;
      const speedNorm = clamp(Math.abs(v.speed || 0) / Math.max(1, vr.def.maxFwd), 0, 1.2);
      const driving = this.meState.inVehicle && vr.cur.driverId === this.you;
      this.audio.setEngine(id, {
        type: vr.type, active, speedNorm, throttle: driving ? clamp(Math.abs(this._lastThrottle || 0), 0, 1) : 0,
        position: { x: v.x ?? vr.cur.x, y: vr.type === 'van' ? 0.6 : 0.4, z: v.z ?? vr.cur.z }, yaw: v.yaw ?? vr.cur.yaw,
      });
    }
    void serverNowMs;
  }

  // ============================================================ HUD

  _updateRosterHud() {
    if (this.hud['hud-players']) {
      const total = this.roomInfo?.players?.length || this.members.size;
      const online = [...this.members.values()].filter((p) => p.connected !== false).length;
      this.hud['hud-players'].textContent = `${online}/${this.roomInfo?.maxPlayers || total || 1} Spieler`;
    }
    if (this.hud['hud-scoreboard-body'] && !this.hud['hud-scoreboard'].classList.contains('hidden')) this._renderScoreboard();
  }

  _renderScoreboard() {
    const body = this.hud['hud-scoreboard-body'];
    if (!body) return;
    const rows = [...this.members.values()].sort((a, b) => (b.isHost ? 1 : 0) - (a.isHost ? 1 : 0) || String(a.username).localeCompare(String(b.username)));
    body.innerHTML = rows.map((p) => `
      <tr class="${p.id === this.you ? 'me' : ''}">
        <td><span class="sb-dot ${p.connected === false ? 'off' : 'on'}"></span>${esc(p.username)}${p.isHost ? ' <span class="badge-host">Host</span>' : ''}${p.id === this.you ? ' <span class="badge-you">Du</span>' : ''}</td>
        <td>Lv. ${esc(p.level)}</td><td>${esc(p.rank)}</td><td>${p.connected === false ? 'Getrennt' : 'Aktiv'}</td>
      </tr>`).join('');
  }

  _updateHud(dt, frame, serverNowMs) {
    const fpsEl = this.hud['hud-fps'];
    if (fpsEl) fpsEl.textContent = this.gfx.showFps ? `${this.fps} FPS` : '';
    this.hudAccum += dt;
    const scoreHold = !this.isTouch && (this.input.keysDown.has(this.controls.scoreboard) || this.input.touchHeld.has('scoreboard'));
    const scoreShow = (scoreHold || this.scoreboardPinned) && !this.paused;
    if (this.hud['hud-scoreboard']) this.hud['hud-scoreboard'].classList.toggle('hidden', !scoreShow);
    if (scoreShow && this.hudAccum >= 0.35) this._renderScoreboard();
    if (this.hud['hud-ping']) this.hud['hud-ping'].textContent = this.net.connected ? `${this.net.pingMs || '–'} ms` : 'Offline';
    if (this.hudAccum < 0.2) return;
    this.hudAccum = 0;

    // Auftragstimer & Fortschritt
    const o = this.currentOrder;
    if (o) {
      const timeEl = document.getElementById('order-time');
      const leftSec = o.expiresAt ? (o.expiresAt - serverNowMs) / 1000 : (o.remainingMs || 0) / 1000;
      const left = Math.max(0, leftSec);
      if (timeEl) { timeEl.textContent = fmtTime(left); timeEl.classList.toggle('urgent', left < 15); }
      const fill = document.getElementById('order-fill');
      if (fill) fill.style.width = `${clamp((o.progress || 0) / Math.max(1, o.goal || 1), 0, 1) * 100}%`;
      const pt = document.getElementById('order-progress-text');
      if (pt) pt.textContent = `${o.progress ?? 0} / ${o.goal ?? 0}`;
    } else if (this.nextOrderAt) {
      const left = Math.max(0, this.nextOrderAt - Date.now());
      if (left <= 0) { this.nextOrderAt = 0; }
      this._renderOrderBody();
    }

    // Kontext-Hinweis
    const hint = this._buildHint();
    if (this.hud['hud-hint'] && hint !== this._lastHint) { this._lastHint = hint; this.hud['hud-hint'].innerHTML = hint; }
    if (this.hud['hud-carry']) {
      const carry = this.meState.carry;
      this.hud['hud-carry'].textContent = carry === 1 ? '📦 Trägt: Gegenstand' : carry === 2 ? '📦 Trägt gemeinsam' : carry === 3 ? '🏋️ Zieht schweren Gegenstand' : '';
      this.hud['hud-carry'].classList.toggle('hidden', !carry);
    }

    // Fahrzeugpanel (alle Fahrzeuge inkl. Kran, LKW, Bagger …)
    const panel = this.hud['hud-vehicle-panel'];
    const vr = this.meState.inVehicle && this.drivingVehicleId ? this.vehicleRenders.get(this.drivingVehicleId) : null;
    if (panel) {
      panel.classList.toggle('hidden', !vr);
      if (vr) {
        const v = this.vehRender.get(vr.id) || vr.cur;
        const kmh = Math.round(Math.abs(v.speed || 0) * 3.6 * 1.35);
        if (this.hud['hud-vehicle-name']) this.hud['hud-vehicle-name'].textContent = vr.def.name;
        if (this.hud['hud-vehicle-speed']) this.hud['hud-vehicle-speed'].textContent = `${kmh} km/h`;
        const forkLabel = vr.def.crane ? 'Haken' : vr.def.liftKind === 'bucket' ? 'Ausleger' : 'Gabel';
        if (this.hud['hud-fork-label']) this.hud['hud-fork-label'].textContent = forkLabel;
        if (this.hud['hud-fork-fill']) this.hud['hud-fork-fill'].style.width = `${clamp((v.fork || 0) / Math.max(0.01, vr.def.forkMax), 0, 1) * 100}%`;
        if (this.hud['hud-tilt-fill']) this.hud['hud-tilt-fill'].style.width = `${clamp(Math.abs(v.tilt || 0) / Math.max(0.01, vr.def.tiltMax || 0.3), 0, 1) * 100}%`;
        const extra = this.hud['hud-vehicle-extra'];
        if (extra) {
          const parts = [`Technik ${Math.round((v.health ?? 1) * 100)} %`];
          if (v.towedId) parts.push('Angekuppelt');
          if (vr.type === 'container_truck') parts.push(`Verriegelung ${v.locked ? 'zu' : 'offen'}`);
          if (v.craneDisabled) parts.push('Kran gestört – Werkstatt!');
          if (vr.def.crane) parts.push(vr.def.nonDrivable ? 'A/D Schwenken · W/S Laufkatze · R/C Haken · V Haken' : 'Leertaste+A/D Schwenken · Leertaste+W/S Laufkatze · V Haken');
          else if (vr.def.liftKind === 'bucket') parts.push('R/C Heben/Senken · V Neigen');
          extra.textContent = parts.join(' · ');
          extra.classList.toggle('warn', (v.health ?? 1) < 0.45 || !!v.craneDisabled);
        }
        const keys = panel.querySelector('.hud-veh-keys');
        if (keys) keys.textContent = vr.def.crane
          ? (vr.def.nonDrivable ? 'A/D Schwenken · W/S Laufkatze · R/C Haken heben/senken · V Haken verriegeln · F Aussteigen' : 'W/S Fahren · A/D Lenken · Leertaste+A/D Kran schwenken · Leertaste+W/S Laufkatze · R/C Haken · V Haken · F Aussteigen')
          : (vr.type === 'container_truck' ? 'W/S Fahren · A/D Lenken · Leertaste Bremsen · V/E Verriegelung · F Aussteigen'
            : (vr.type === 'truck' || vr.type === 'tow_truck' ? 'W/S Fahren · A/D Lenken · Leertaste Bremsen · V/E An- & Abkuppeln · F Aussteigen'
              : 'W/S Fahren · A/D Lenken · Leertaste Bremsen · R/C Heben/Senken · V Neigen/Lock/Trennen · F Aussteigen'));
      }
    }
    if (this.hud['hud-mobile-bar']) this.hud['hud-mobile-bar'].classList.toggle('vehicle-mode', !!vr);
    const mcEl = document.getElementById('mobile-controls');
    if (mcEl) mcEl.classList.toggle('in-vehicle', !!vr);
    // Hinweis auf Maus-Fang (Desktop, wenn nicht gesperrt)
    if (this.hud['hud-paused']) this.hud['hud-paused'].classList.toggle('hidden', !this.paused);

    // V2-HUD: Beruf, Ereignisaufgaben, Minimap, Sabotage, Debug
    if (this.hud['hud-profession']) {
      const pf = this.app?.profile || this.profile;
      const pid = pf?.activeProfession || 'lagerarbeiter';
      const prof = PROFESSION_BY_ID[pid] || { name: 'Lagerarbeiter', icon: '📦' };
      const pl = pf?.professions?.[pid]?.level || 1;
      const label = `${prof.icon} ${prof.name} · Stufe ${pl}`;
      if (this.hud['hud-profession'].textContent !== label) this.hud['hud-profession'].textContent = label;
    }
    const roundEl = this.hud['hud-round'];
    const ri = this.app?.lastRoomState || this.roomInfo;
    if (roundEl && ri) {
      const st = ri.settings || {};
      let txt = '';
      if (st.mode === 'sandbox') txt = '🧪 Sandbox';
      else if (ri.state === 'playing' && ri.roundEndsAt) {
        const left = Math.max(0, Math.ceil((ri.roundEndsAt - (Date.now() + this.timeOffset)) / 1000));
        txt = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      } else txt = `Runde ${ri.round || 1}`;
      if (st.mode === 'team_battle' && ri.teamScores) txt += ` · 🔵 ${ri.teamScores.alpha || 0} : ${ri.teamScores.beta || 0} 🔴`;
      if (txt !== this._roundTxt) { this._roundTxt = txt; roundEl.textContent = txt; roundEl.classList.toggle('hidden', !txt); }
      if (this.currentOrder && this.currentOrder.id === this._renderedOrderId) {
        // Timer-Anzeige im Auftrag mitziehen (limitierte Aktualisierung)
        const tEl = document.getElementById('order-time');
        if (tEl && this.currentOrder.expiresAt) {
          const l = Math.max(0, (this.currentOrder.expiresAt - (Date.now() + this.timeOffset)) / 1000);
          const nt = fmtTime(l);
          if (tEl.textContent !== nt) { tEl.textContent = nt; tEl.classList.toggle('urgent', l < 15); }
        }
      }
    }
    const profMenu = this.hud['hud-profession-menu'];
    if (profMenu) {
      const pf = this.app?.profile || this.profile;
      for (const b of profMenu.querySelectorAll('[data-plv]')) {
        const pid = b.dataset.plv;
        const lv = pf?.professions?.[pid]?.level || 1;
        const t = `Stufe ${lv}`;
        if (b.textContent !== t) b.textContent = t;
        b.parentElement?.classList.toggle('active', pid === (pf?.activeProfession || 'lagerarbeiter'));
      }
    }
    this._updateTasksHud();
    this._drawMinimap(serverNowMs);
    this._updateSabotageUi();
    this._updateChaosUi();
    this._updateDebugUi();
    void frame;
  }

  _updateChaosUi() {
    const pill = document.getElementById('hud-chaos-pill');
    if (!pill) return;
    const room = this.lastSnapRoom || {};
    const active = Number(room.activeChaos) || 0;
    const isShift = this.roomInfo?.settings?.mode === 'chaos_shift' || this.lastSnapPerf?.chaosMode;
    const flags = [];
    if (this.env.zeroG) flags.push('Schwerelos');
    if (this.env.superSlippery) flags.push('Rutschig');
    if (this.env.bouncy) flags.push('Hüpfend');
    if (this.env.turboCarts) flags.push('Turbo-Wagen');
    if (this.env.movingFurniture) flags.push('Bewegliche Möbel');
    if (this.env.reverseBelts) flags.push('Bänder rückwärts');
    const show = isShift || active > 0 || flags.length > 0;
    pill.classList.toggle('hidden', !show);
    const txt = `🌀 Chaos${active ? ` ${active}/${room.cap ?? '–'}` : ''}${flags.length ? ` · ${flags.slice(0, 2).join(', ')}` : ''}`;
    if (pill.textContent !== txt) pill.textContent = txt;
  }

  _updateTasksHud() {
    const el = this.hud['hud-tasks'];
    if (!el) return;
    const tasks = (this.env.tasks || []).filter((t) => !t.done);
    if (!tasks.length) { if (this._tasksHtml !== '') { el.innerHTML = ''; el.classList.add('hidden'); this._tasksHtml = ''; } return; }
    const html = tasks.slice(0, 4).map((t) => {
      const pct = Math.round(clamp(t.progress || 0, 0, 1) * 100);
      return `<div class="hud-task"><span class="hud-task-ico">⚡</span><div class="hud-task-body"><strong>${esc(t.label || 'Ereignisaufgabe')}</strong><div class="hud-task-bar"><div style="width:${pct}%"></div></div></div></div>`;
    }).join('');
    if (html !== this._tasksHtml) { el.innerHTML = html; this._tasksHtml = html; el.classList.remove('hidden'); }
  }

  _updateSabotageUi() {
    const list = this.hud['hud-sabotage-list'];
    if (!list) return;
    const st = this.roomInfo?.settings || {};
    const enabledAll = st.sabotageEnabled !== false && (this.roomInfo?.state === 'playing' || !this.roomInfo?.state);
    const now = Date.now();
    const me = this.meState;
    for (const btn of list.querySelectorAll('[data-sab]')) {
      const id = btn.dataset.sab;
      const allowed = enabledAll && st.sabotageMethods?.[id] !== false;
      const cd = Math.max(0, (this.sabotageCooldowns[id] || 0) - now);
      const disabled = !allowed || cd > 0 || me.ragdoll || me.inVehicle || me.ridingCart;
      btn.disabled = disabled;
      btn.classList.toggle('off', !allowed);
      const cdEl = btn.querySelector('[data-cd]');
      if (cdEl) cdEl.textContent = !allowed ? 'aus' : cd > 0 ? `${Math.ceil(cd / 1000)} s` : '';
    }
  }

  _updateDebugUi() {
    const el = this.hud['hud-debug'];
    if (!el || !this.showDebug) return;
    const lp = this._localRenderPos();
    const info = this.lastRenderInfo || {};
    const fs = this.frameStats || {};
    const net = this.net.netStats ? this.net.netStats() : {};
    const perf = this.lastSnapPerf || {};
    const room = this.lastSnapRoom || {};
    // Sichtbare Objekte der Szene zählen (alle 0,5 s, nicht jeden Frame).
    const now = performance.now();
    if (now - this.lastObjCountAt > 500 && this.scene) {
      this.lastObjCountAt = now;
      let cnt = 0;
      this.scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isSprite || o.isLine) cnt++; });
      this.renderedObjects = cnt;
    }
    const w = this.canvas.clientWidth || 0, h = this.canvas.clientHeight || 0;
    let bufW = 0, bufH = 0;
    try { const v = new THREE.Vector2(); this.renderer.getDrawingBufferSize(v); bufW = v.x; bufH = v.y; } catch { /* egal */ }
    const mem = (typeof performance !== 'undefined' && performance.memory) ? performance.memory : null;
    const jsMem = mem && Number.isFinite(mem.usedJSHeapSize) ? `${(mem.usedJSHeapSize / 1048576).toFixed(1)} MB / ${(mem.jsHeapSizeLimit / 1048576).toFixed(0)} MB` : 'n. v. (Browser verweigert Auskunft)';
    const srvRss = Number.isFinite(perf.heapMb) ? `${perf.heapMb} MB (Server-RSS)` : 'n. v.';
    const bps = (v) => (v >= 1024 ? `${(v / 1024).toFixed(1)} KB/s` : `${Math.round(v || 0)} B/s`);
    const activeProps = Number.isFinite(perf.activeProps) ? perf.activeProps : '–';
    const propCount = Number.isFinite(perf.propCount) ? perf.propCount : this.propRecs.size;
    const g = this.gfx || {};
    const lines = [
      `── LIVE-PERFORMANCE (F3) ─────────────────────────`,
      `FPS: ${fs.fps ?? this.fps ?? '–'}  ·  Ø: ${fs.avgFps ?? '–'}  ·  1%-Low: ${fs.onePercentLow ?? '–'}  ·  Frame: ${Number(fs.frameMs || 0).toFixed(1)} ms (Peak ${Number(fs.frameMsPeak || 0).toFixed(1)} ms)`,
      `Ping: ${net.pingMs ?? '–'} ms  ·  Jitter: ${net.jitterMs ?? '–'} ms  ·  Reconnects: ${net.reconnects ?? 0}  ·  Snapshots: ${this.snapRate || '–'}/s (Client)`,
      `Netz: ▲ ${bps(net.txBps)}  ▼ ${bps(net.rxBps)} (JSON-Nutzlast geschätzt)`,
      `Server: Tickrate ${this.serverTickHz ?? '–'} Hz  ·  Physik-Schritt ${perf.serverTickMs != null ? Number(perf.serverTickMs).toFixed(2) + ' ms' : '–'}  ·  Last: ${room.load || (perf.overloaded ? 'hoch' : 'normal')}  ·  Chaos aktiv: ${room.activeChaos ?? 0}/${room.cap ?? '–'}`,
      `Spieler: ${room.players ?? this.playerRenders.size} verbunden / ${this.playerRenders.size} gerendert  ·  Fahrzeuge: ${this.vehicleRenders.size}`,
      `Physikobjekte aktiv: ${activeProps} / ${propCount} gesamt  ·  Gerenderte Objekte (sichtbar): ${this.renderedObjects}`,
      `Draw Calls: ${info.calls ?? '–'}  ·  Dreiecke: ${Number(info.triangles || 0).toLocaleString('de-DE')}  ·  Linien: ${info.lines ?? 0}`,
      `Renderauflösung: ${bufW}×${bufH} (${Math.round((this.resScale || 1) * 100)} % von ${w}×${h} CSS)  ·  Modus: ${g.resolutionScale === 'auto' ? 'dynamisch' : 'fest'}`,
      `Grafikprofil: ${g.preset || 'auto'} → ${qualityLabel(this.quality)}  ·  Schatten: ${g.shadows ? (g.shadowQuality || 'an') : 'aus'}  ·  Partikel: ${g.particles || '–'}  ·  Auto-Optimierung: ${g.autoOptimize !== false ? 'an' : 'aus'}`,
      `Sichtweite: ${g.viewDistance ?? '–'} m  ·  FPS-Limit: ${g.fpsLimit ? g.fpsLimit : 'unbegrenzt'}  ·  Gerät: ${this.device?.label || 'unbekannt'}  ·  GPU: ${this.device?.gpu || 'unbekannt'}`,
      `Speicher JS: ${jsMem}  ·  Speicher Server: ${srvRss}`,
      `Position: ${lp.x.toFixed(1)} / ${lp.y.toFixed(1)} / ${lp.z.toFixed(1)}  ·  Kamera: ${['Standard', 'Weitwinkel', 'Nah', 'Drohne'][this.cameraMode]}  ·  Karte: ${this.layout?.name || this.mapId}`,
    ];
    el.textContent = lines.join('\n');
  }

  _drawMinimap() {
    const cv = this.hud['hud-minimap'];
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 3, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(7,13,25,0.8)'; ctx.fillRect(0, 0, W, H);
    const lp = this._localRenderPos();
    const scale = (W / 2) / 38;
    const yaw = this.input?.yaw || 0;
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.rotate(yaw);
    const tx = (x) => (x - lp.x) * scale, tz = (z) => (z - lp.z) * scale;
    for (const c of this._mapShapes || []) {
      const mx = (c.x1 + c.x2) / 2 - lp.x, mz = (c.z1 + c.z2) / 2 - lp.z;
      if (Math.abs(mx) > 52 || Math.abs(mz) > 52) continue;
      ctx.fillStyle = c.color;
      ctx.fillRect(tx(c.x1), tz(c.z1), (c.x2 - c.x1) * scale, (c.z2 - c.z1) * scale);
    }
    ctx.lineWidth = 2;
    for (const z of Object.values(this.layout?.zones || {})) {
      if (!z || !Number.isFinite(z.x) || !Number.isFinite(z.z) || !Number.isFinite(z.r)) continue;
      if (Math.hypot(z.x - lp.x, z.z - lp.z) > 58) continue;
      ctx.strokeStyle = z.color || '#f2c230'; ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.arc(tx(z.x), tz(z.z), Math.max(3, z.r * scale), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const m of this.currentOrder?.markers || []) {
      if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) continue;
      let px = tx(m.x), pz = tz(m.z);
      const d = Math.hypot(px, pz), lim = W / 2 - 16;
      if (d > lim) { px *= lim / d; pz *= lim / d; }
      ctx.fillStyle = m.color || '#ffd23f';
      ctx.beginPath(); ctx.arc(px, pz, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0b1424'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const vr of this.vehicleRenders.values()) {
      const c = vr.cur; const dx = tx(c.x), dz = tz(c.z);
      if (Math.hypot(dx, dz) > W / 2 + 8) continue;
      ctx.save(); ctx.translate(dx, dz); ctx.rotate(-(c.yaw || 0));
      ctx.fillStyle = c.driverId ? '#fbbf24' : '#94a3b8';
      const l = Math.max(6, Math.min(15, vr.def.halfZ * scale * 0.95)), w2 = Math.max(4, Math.min(10, vr.def.halfX * scale * 0.95));
      ctx.fillRect(-w2 / 2, -l / 2, w2, l);
      ctx.restore();
    }
    if (this.waypoint) {
      let wx = tx(this.waypoint.x), wz = tz(this.waypoint.z);
      const wd = Math.hypot(wx, wz), wlim = W / 2 - 14;
      if (wd > wlim) { wx *= wlim / wd; wz *= wlim / wd; }
      ctx.save(); ctx.translate(wx, wz); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#a78bfa'; ctx.fillRect(-6, -6, 12, 12);
      ctx.strokeStyle = '#0b1424'; ctx.lineWidth = 2; ctx.strokeRect(-6, -6, 12, 12); ctx.restore();
    }
    for (const [id, r] of this.playerRenders) {
      if (id === this.you || !r.lastPos) continue;
      let dx = tx(r.lastPos.x), dz = tz(r.lastPos.z);
      const pd = Math.hypot(dx, dz), plim = W / 2 - 12;
      const clamped = pd > plim;
      if (pd > 0.001) { dx *= Math.min(1, plim / pd); dz *= Math.min(1, plim / pd); }
      ctx.fillStyle = r.member?.team === 'beta' ? '#f472b6' : '#38bdf8';
      ctx.beginPath(); ctx.arc(dx, dz, clamped ? 3.5 : 5, 0, Math.PI * 2); ctx.fill();
      if (!clamped) {
        ctx.strokeStyle = '#0b1424'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.save(); ctx.translate(dx, dz); ctx.rotate(-yaw);
        ctx.fillStyle = '#e2e8f0'; ctx.font = '700 10px Arial'; ctx.textAlign = 'center';
        ctx.fillText(String(r.member?.username || '?').slice(0, 8), 0, -8); ctx.restore();
      }
    }
    ctx.restore();
    // Blickrichtung / Sichtkegel in der Mitte
    ctx.save(); ctx.translate(W / 2, H / 2);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.34);
    grad.addColorStop(0, 'rgba(255,210,63,0.26)'); grad.addColorStop(1, 'rgba(255,210,63,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, W * 0.34, -Math.PI * 0.72, -Math.PI * 0.28); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#0b1424'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    // Nordmarke
    const R = W / 2 - 16; const nx = Math.sin(yaw) * R, ny = -Math.cos(yaw) * R;
    ctx.fillStyle = '#0b1424'; ctx.beginPath(); ctx.arc(W / 2 + nx, H / 2 + ny, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.font = '700 13px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', W / 2 + nx, H / 2 + ny + 1);
    ctx.restore();
    ctx.strokeStyle = 'rgba(148,163,184,0.65)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 3, 0, Math.PI * 2); ctx.stroke();
  }

  _key(action) { return keyLabel(this.controls[action]); }

  _buildHint() {
    const me = this.meState;
    const onFoot = this.wasOnFoot && this.pred && !me.ragdoll && !me.inVehicle && !me.ridingCart;
    if (me.ragdoll) return this.isTouch ? '<span class="hint-key">Aufstehen …</span>' : '<span class="hint-key">Aufstehen …</span>';
    if (me.ridingCart) return `<span class="hint-key">${this._key('vehicle')}</span> Wagen verlassen <span class="hint-sep">·</span> <span class="hint-key">${this._key('forward')}${this._key('back')}</span> Fahren`;
    if (me.inVehicle && this.drivingVehicleId) {
      const vr = this.vehicleRenders.get(this.drivingVehicleId);
      const k = (a) => `<span class="hint-key">${this._key(a)}</span>`;
      if (vr && (vr.type === 'van' || vr.type === 'evan')) return `${k('forward')}${k('back')} Fahren ${k('left')}${k('right')} Lenken ${k('jump')} Bremsen ${k('vehicle')} Aussteigen ${k('interact')} Laderaum`;
      if (vr && vr.def.crane) return vr.def.nonDrivable
        ? `${k('left')}${k('right')} Schwenken ${k('forward')}${k('back')} Laufkatze ${k('vehicleUp')}${k('vehicleDown')} Haken ${k('vehicleTilt')} Haken verriegeln ${k('vehicle')} Aussteigen`
        : `${k('forward')}${k('back')} Fahren ${k('left')}${k('right')} Lenken ${k('jump')}+${k('left')}${k('right')} Schwenken ${k('jump')}+${k('forward')}${k('back')} Laufkatze ${k('vehicleUp')}${k('vehicleDown')} Haken ${k('vehicleTilt')} Haken ${k('vehicle')} Aussteigen`;
      if (vr && (vr.type === 'truck' || vr.type === 'tow_truck' || vr.type === 'container_truck')) return `${k('forward')}${k('back')} Fahren ${k('left')}${k('right')} Lenken ${k('jump')} Bremsen ${k('vehicleTilt')} Kuppeln/Lock ${k('vehicle')} Aussteigen`;
      return `${k('forward')}${k('back')} Fahren ${k('left')}${k('right')} Lenken ${k('jump')} Bremsen ${k('vehicleUp')}${k('vehicleDown')} Heben ${k('vehicleTilt')} Neigen ${k('vehicle')} Aussteigen`;
    }
    if (me.carry) {
      return this.isTouch
        ? '<span class="hint-key">Ablegen</span> ablegen <span class="hint-sep">·</span> <span class="hint-key">Werfen</span> werfen <span class="hint-sep">·</span> <span class="hint-key">Drehen</span> drehen'
        : `<span class="hint-key">${this._key('rotate')}</span> Drehen <span class="hint-sep">·</span> <span class="hint-key">${this._key('drop')}</span> Ablegen <span class="hint-sep">·</span> <span class="hint-key">${this._key('throw')}</span> Werfen`;
    }
    // Fahrzeug in der Nähe?
    if (onFoot && this.pred) {
      for (const vr of this.vehicleRenders.values()) {
        if (vr.cur.driverId) continue;
        if (dist2D(this.pred.x, this.pred.z, vr.cur.x, vr.cur.z) < 2.6 && Math.abs(this.pred.y) < 1.2) {
          return `<span class="hint-key">${this._key('vehicle')}</span> ${esc(vr.def.name)} betreten`;
        }
      }
    }
    if (this.isTouch) return '';
    return `<span class="hint-key">${this._key('grab')}</span> Greifen ${this.isTouch ? '' : `<span class="hint-sep">·</span> <span class="hint-key">${this._key('interact')}</span> Interagieren`} <span class="hint-sep">·</span> <span class="hint-key">${this._key('vehicle')}</span> Fahrzeug <span class="hint-sep">·</span> <span class="hint-key">${this._key('shove')}</span> Schubsen`;
  }
}
