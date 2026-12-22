// Disaster Company 3D – ein Raum/eine Lobby mit autoritativer Simulation.

import {
  CHAOS_SHIFT_EVENTS, CHAOS_SHIFT_FREQUENCIES, CHAOS_SHIFT_INTENSITY, EVENT_FREQUENCY_MS, EVENT_TYPES, GAME_MODE_IDS, GAME_MODE_BY_ID,
  MAX_CONCURRENT_CHAOS_EVENTS, MAX_PLAYERS, ORDER_COOLDOWN_SECONDS, PROFESSION_BY_ID, ROUND_AWARDS, SABOTAGE_BY_ID,
  professionInfoFor, sanitizeSabotageMethods,
} from '../../shared/catalog.js';
import { MAP } from '../../shared/layout.js';
import { getLayout, isValidMapId, listMaps, MAP_IDS } from '../../shared/maps.js';
import { sanitizeOrderChain } from '../../shared/orderChain.js';
import { makePlayerMovementState, sanitizeInput } from '../../shared/movement.js';
import { World } from './world.js';
import {
  generateOrder, serializeOrder, updateOrderProgress, orderResultPayload, ORDER_COOLDOWN_SECONDS as _OCD,
} from './orders.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FIXED_MS = 1000 / 60;
const SNAPSHOT_INTERVAL_MS = 66;
const HEARTBEAT_EVERY = 22;

function safeText(v, max = 200) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

export class Room {
  constructor(io, opts) {
    this.io = io;
    this.manager = opts.manager;
    this.profiles = opts.profiles;
    this.code = opts.code;
    this.name = opts.name;
    this.isPrivate = !!opts.isPrivate;
    this.maxPlayers = opts.maxPlayers;
    this.hostId = opts.hostId;
    this.createdAt = Date.now();
    this.updatedAt = Date.now();
    this.state = 'waiting';
    this.companies = opts.companies || null;
    const mode = GAME_MODE_IDS.includes(opts.mode) ? opts.mode : 'teamwork';
    const roundSeconds = Math.min(3600, Math.max(120, Math.floor(Number(opts.roundSeconds) || 900)));
    this.settings = {
      allowLateJoin: opts.allowLateJoin !== false,
      sabotageEnabled: opts.sabotageEnabled !== false,
      sabotageMethods: sanitizeSabotageMethods(opts.sabotageMethods),
      eventFrequency: ['off', 'low', 'normal', 'high', 'chaos'].includes(opts.eventFrequency) ? opts.eventFrequency : (mode === 'disaster' ? 'chaos' : 'normal'),
      mode,
      roundSeconds,
      mapId: isValidMapId(opts.mapId) ? opts.mapId : 'logistics',
      mapRotation: !!opts.mapRotation,
      autoNextRound: opts.autoNextRound !== false,
      scoreLimit: Math.min(50, Math.max(3, Math.floor(Number(opts.scoreLimit) || 10))),
      // V3.0: Chaos Shift, Netzwerkrate und Performance-Budget
      chaosFrequency: ['off', 'low', 'normal', 'high', 'chaos'].includes(opts.chaosFrequency) ? opts.chaosFrequency : (mode === 'chaos_shift' ? 'normal' : 'normal'),
      chaosIntensity: ['low', 'normal', 'high'].includes(opts.chaosIntensity) ? opts.chaosIntensity : 'normal',
      chaosIntensityMult: CHAOS_SHIFT_INTENSITY[opts.chaosIntensity]?.strengthMult || 1,
      maxChaosEvents: Math.min(3, Math.max(1, Math.floor(Number(opts.maxChaosEvents) || MAX_CONCURRENT_CHAOS_EVENTS))),
      networkRate: [10, 15, 20].includes(Number(opts.networkRate)) ? Number(opts.networkRate) : 15,
      // V3.1: Eigener Auftragsplan (Auftrags-Editor), leer = zufällige Reihenfolge.
      orderChain: sanitizeOrderChain(opts.orderChain),
    };
    this.chaosEvents = [];
    this.roundMisc = new Map();
    this.roundBaseStats = new Map();
    this.perf = { tickMsEma: 0, tickMsPeak: 0, overloaded: false, snapshotsBuilt: 0, snapshotMsEma: 0, ticksSkipped: 0, lastTickAt: Date.now() };
    this.players = new Map(); // playerId -> member
    this.kicked = new Map(); // playerId -> expiresAt
    this.chatHistory = [];
    this.seatCounter = 0;
    this.mapVotes = new Map(); // playerId -> mapId
    this.teamScores = { alpha: 0, beta: 0 };
    this.activeMapId = this.settings.mapId;
    this.roundEndsAt = 0;
    this.roundResult = null;
    this.lastEventAt = 0;
    this.autoLobbyTimer = null;
    this.autoStartTimer = null;
    this.mapRotationIndex = -1;

    this.world = null;
    this.loopTimer = null;
    this.lastLoopAt = 0;
    this.accumulator = 0;
    this.snapshotTick = 0;
    this.lastSnapshotAt = 0;
    this.heartbeatCounter = 0;
    this.lastProgressAt = 0;
    this.lastOrderBroadcastAt = 0;
    this.lastPlaytimeAt = 0;
    this.nextOrderAt = 0;
    this.currentOrder = null;
    this.orderRound = 0;
    this.orderTypeCycle = [];
    this.lastOrderType = null;
    this.nextEventAt = 0;
    this.lastEventType = null;
    this.cleanupQueue = [];
    this.disposed = false;
  }

  // ------------------------------------------------------------ Broadcasting

  broadcast(event, data) {
    this.io.to(`room:${this.code}`).emit(event, data);
  }

  notify(playerId, text, level = 'info') {
    const member = this.players.get(playerId);
    if (!member || !member.connected || !member.socketId) return;
    const now = Date.now();
    if (member.lastNotice && member.lastNotice.text === text && now - member.lastNotice.at < 700) return;
    member.lastNotice = { text, at: now };
    this.io.to(member.socketId).emit('game:notice', { text, level, ts: now });
  }

  systemMessage(text) {
    const msg = { id: `s${Date.now()}${Math.random().toString(36).slice(2, 6)}`, system: true, text, ts: Date.now() };
    this._pushChat(msg);
    this.broadcast('chat:message', msg);
  }

  _pushChat(msg) {
    this.chatHistory.push(msg);
    if (this.chatHistory.length > 40) this.chatHistory.shift();
  }

  // ------------------------------------------------------------ Mitglieder

  _spawnPoint() {
    return this.world?.layout?.spawn || getLayout(this.settings.mapId).spawn || MAP.spawn;
  }

  _layoutForRoom() {
    return this.world?.layout || getLayout(this.state === 'playing' ? this.activeMapId : this.settings.mapId);
  }

  _newMemberState() {
    const sp = this._spawnPoint();
    const st = makePlayerMovementState(sp.x, sp.y, sp.z, sp.yaw);
    // Spielerbezogene Zustände
    Object.assign(st, {
      lastSeq: 0, ragdoll: false, ragdollUntil: 0, immuneUntil: 0,
      vehicleId: null, ridingCartId: null, emote: null, emoteUntil: 0,
      lastShoveAt: 0, lastThrowAt: 0, lastRotateAt: 0, lastEmoteAt: 0, lastGrabAt: 0,
      pushingUntil: 0, grabbingUntil: 0, throwingUntil: 0, shovingUntil: 0,
      rqx: 0, rqy: 0, rqz: 0, rqw: 1,
      ragdollStartedAt: 0, team: 'alpha',
    });
    return st;
  }

  _syncSpawn(member) {
    // Beim Rundenstart alle Spieler im Startbereich der aktiven Karte verteilen.
    const layout = this._layoutForRoom();
    const base = layout.spawn || MAP.spawn;
    const pts = layout.spawnPoints?.quay || layout.spawnPoints?.receiving || null;
    const sp = { ...base };
    if (pts && pts.length) {
      const sp2 = layout.spawnPoints?.scattered || [];
      const pick = pts.concat(sp2);
      const p = pick[(member.seat || 0) % pick.length];
      if (p) { sp.x = p[0]; sp.z = p[1]; sp.y = 0; }
    }
    const idx = member.seat % 8;
    const row = Math.floor(member.seat / 8);
    const ox = (idx - 3.5) * 0.95, oz = (row - 0.5) * 1.0;
    const st = member.state;
    st.x = sp.x + ox * 0.6; st.z = sp.z + oz; st.y = 0;
    st.yaw = sp.yaw; st.vx = 0; st.vy = 0; st.vz = 0; st.grounded = true; st.jumpLock = true;
    st.ragdoll = false; st.vehicleId = null; st.ridingCartId = null; st.emote = null; st.immuneUntil = 0;
    st.lastSeq = 0; member.holdingId = null;
    member.sabotageCooldowns = {};
    member.input = { seq: 0, moveX: 0, moveZ: 0, yaw: st.yaw, jump: false, sprint: false, throttle: 0, steer: 0, brake: false, forkUp: false, forkDown: false, tilt: false };
    member.knownProps = new Set();
  }

  addMember(player, socket, { silent = false } = {}) {
    const existing = this.players.get(player.id);
    if (existing) {
      // Reconnect / Socket-Wechsel
      return this.reconnectMember(player, socket);
    }
    const now = Date.now();
    const member = {
      id: player.id,
      profile: player,
      socketId: socket ? socket.id : null,
      connected: !!socket,
      joinedAt: now,
      seat: this.seatCounter++,
      isHost: this.hostId === player.id,
      input: { seq: 0, moveX: 0, moveZ: 0, yaw: MAP.spawn.yaw, jump: false, sprint: false, throttle: 0, steer: 0, brake: false, forkUp: false, forkDown: false, tilt: false },
      inputAt: now,
      holdingId: null,
      lastSeen: now,
      disconnectedAt: 0,
      removeTimer: null,
      hostTimer: null,
      knownProps: new Set(),
      lastActionAt: 0,
      lastChatAt: 0,
      lastSeq: 0,
      lastNotice: null,
      walkAccum: 0,
      netRate: this.settings.networkRate || 15,
    };
    member.state = this._newMemberState();
    member.state.lastSeq = 0;
    this.players.set(player.id, member);
    player.currentRoom = this.code;
    if (socket) socket.join(`room:${this.code}`);
    member.state.team = [...this.players.keys()].indexOf(player.id) % 2 === 0 ? 'alpha' : 'beta';
    if (this.state === 'playing') {
      // Spätbeitritt während laufender Runde
      const base = this._spawnPoint();
      const safe = this.world ? this.world.findSafeSpot(base.x + ((member.seat % 5) - 2) * 0.9, base.z + 3.2 + Math.floor(member.seat / 5) * 0.9, 0.4, 0.2, 1.4) : base;
      member.state.x = safe.x; member.state.z = safe.z; member.state.y = 0; member.state.yaw = base.yaw;
      member.state.jumpLock = true;
    }
    if (silent) { /* keine Systemnachricht */ }
    return member;
  }

  reconnectMember(player, socket) {
    const member = this.players.get(player.id);
    if (!member) return null;
    if (member.removeTimer) { clearTimeout(member.removeTimer); member.removeTimer = null; }
    if (member.hostTimer) { clearTimeout(member.hostTimer); member.hostTimer = null; }
    member.profile = player;
    member.connected = true;
    member.socketId = socket.id;
    member.disconnectedAt = 0;
    member.lastSeen = Date.now();
    socket.join(`room:${this.code}`);
    if (this.world) {
      // Sicher auf dem Boden aufsetzen, falls der Spieler beim Trennen in der Luft war
      const st = member.state;
      if (!st.ragdoll && !st.vehicleId && !st.ridingCartId) {
        const b = this.world.layout.bounds || { x1: -33, x2: 33, z1: -22, z2: 22 };
        st.x = Math.max(b.x1 + 1, Math.min(b.x2 - 1, st.x)); st.z = Math.max(b.z1 + 1, Math.min(b.z2 - 1, st.z));
      }
    }
    return member;
  }

  _pickNextHost() {
    let best = null;
    for (const m of this.players.values()) {
      if (!m.connected) continue;
      if (!best || m.joinedAt < best.joinedAt || (m.joinedAt === best.joinedAt && m.seat < best.seat)) best = m;
    }
    if (!best) {
      for (const m of this.players.values()) if (!best || m.seat < best.seat) best = m;
    }
    return best;
  }

  _migrateHost(reason = '') {
    const next = this._pickNextHost();
    if (!next) { this.hostId = null; return; }
    if (next.id === this.hostId) return;
    this.hostId = next.id;
    for (const m of this.players.values()) m.isHost = m.id === this.hostId;
    this.systemMessage(`${next.profile.username} ist jetzt Host${reason ? ` (${reason})` : ''}.`);
    this._broadcastRoomState();
  }

  markDisconnected(member, socket, { explicit = false } = {}) {
    if (!member || this.players.get(member.id) !== member) return;
    if (socket && member.socketId !== socket.id) return; // alter Socket, bereits ersetzt
    const now = Date.now();
    member.connected = false;
    member.socketId = null;
    member.disconnectedAt = now;
    member.input = { seq: member.input?.seq || 0, moveX: 0, moveZ: 0, yaw: member.state.yaw, jump: false, sprint: false, throttle: 0, steer: 0, brake: false, forkUp: false, forkDown: false, tilt: false };
    if (this.world) this.world.handlePlayerRemoved(member, now);
    if (explicit) {
      this._removeMember(member.id, 'left');
      return;
    }
    this._broadcastRoomState();
    this.manager?.broadcastLobby?.();
    // Sofort Spielstand sichern (reguläres Verlassen / Verbindungsabbruch)
    this.profiles.flush(member.id, { force: true }).catch(() => {});
    const grace = this.manager?.reconnectGraceMs || 90_000;
    member.removeTimer = setTimeout(() => {
      const cur = this.players.get(member.id);
      if (!cur || cur.connected) return;
      this._removeMember(member.id, 'timeout');
    }, grace);
    member.removeTimer.unref?.();
    if (member.id === this.hostId) {
      const hostGrace = this.manager?.hostGraceMs || 12_000;
      member.hostTimer = setTimeout(() => {
        const cur = this.players.get(member.id);
        if (!cur || cur.connected || this.hostId !== member.id) return;
        this._migrateHost('Host war offline');
      }, hostGrace);
      member.hostTimer.unref?.();
    }
  }

  removeMember(playerId, opts = {}) {
    return this._removeMember(playerId, opts.reason || 'left', opts);
  }

  _removeMember(playerId, reason = 'left', opts = {}) {
    const member = this.players.get(playerId);
    if (!member) return;
    if (member.removeTimer) clearTimeout(member.removeTimer);
    if (member.hostTimer) clearTimeout(member.hostTimer);
    const now = Date.now();
    if (this.world) this.world.handlePlayerRemoved(member, now);
    if (member.socketId) {
      const s = this.io.sockets.sockets.get(member.socketId);
      if (s) s.leave(`room:${this.code}`);
    }
    this.players.delete(playerId);
    if (member.profile) member.profile.currentRoom = null;
    this.profiles.flush(playerId, { force: true }).catch(() => {});
    if (this.players.size === 0) {
      this.manager?.deleteRoom?.(this.code);
      return;
    }
    this.systemMessage(`${member.profile.username} hat den Raum verlassen.`);
    if (this.hostId === playerId) this._migrateHost('Host hat den Raum verlassen');
    else this._broadcastRoomState();
    this.manager?.broadcastLobby?.();
    if (reason === 'timeout' && this.state === 'playing' && !anyConnected(this.players)) {
      this.manager?.deleteRoom?.(this.code);
    }
  }

  kick(hostMember, targetId) {
    if (!hostMember || hostMember.id !== this.hostId) return { ok: false, error: 'Nur der Host kann Spieler entfernen.' };
    if (targetId === hostMember.id) return { ok: false, error: 'Der Host kann sich nicht selbst entfernen.' };
    const target = this.players.get(targetId);
    if (!target) return { ok: false, error: 'Spieler ist nicht im Raum.' };
    const sock = target.socketId ? this.io.sockets.sockets.get(target.socketId) : null;
    if (sock) {
      sock.emit('room:kicked', { code: this.code, reason: 'Du wurdest vom Host aus dem Raum entfernt.' });
      sock.leave(`room:${this.code}`);
    }
    this.kicked.set(targetId, Date.now() + 5 * 60 * 1000);
    // _removeMember nutzt socketId zum Verlassen; vorher merken
    const targetName = target.profile.username;
    this._removeMember(targetId, 'kicked');
    this.systemMessage(`${targetName} wurde vom Host entfernt.`);
    return { ok: true };
  }

  // ------------------------------------------------------------ Zustände

  lobbyInfo() {
    const all = [...this.players.values()];
    const connected = all.filter((m) => m.connected);
    const host = this.players.get(this.hostId);
    return {
      code: this.code, name: this.name, isPrivate: this.isPrivate, maxPlayers: this.maxPlayers,
      playerCount: all.length, connectedCount: connected.length, state: this.state,
      hostName: host ? host.profile.username : '—',
      allowLateJoin: this.settings.allowLateJoin,
      eventFrequency: this.settings.eventFrequency,
      mode: this.settings.mode,
      mapId: this.state === 'playing' ? this.activeMapId : this.settings.mapId,
      roundSeconds: this.settings.roundSeconds,
      createdAt: this.createdAt,
    };
  }

  publicPlayers() {
    return [...this.players.values()].map((m) => this._publicMember(m, this.code));
  }

  _publicMember(m, roomCode) {
    const prof = professionInfoFor(m.profile);
    return {
      id: m.id, username: m.profile.username, level: m.profile.level, rank: m.profile.rank,
      isHost: m.id === this.hostId, connected: m.connected, seat: m.seat,
      customization: { ...m.profile.customization },
      activeProfession: prof.id, professionName: prof.name, professionLevel: prof.level, professionIcon: prof.icon,
      team: m.state?.team || 'alpha',
      inRoom: roomCode || null,
    };
  }

  _mapVoteCounts() {
    const counts = Object.fromEntries(MAP_IDS.map((id) => [id, 0]));
    for (const mapId of this.mapVotes.values()) if (mapId in counts) counts[mapId] += 1;
    return { counts, total: this.mapVotes.size, myVote: null };
  }

  roomState(forPlayerId = null) {
    const me = forPlayerId ? this.players.get(forPlayerId) : null;
    return {
      code: this.code, name: this.name, isPrivate: this.isPrivate, maxPlayers: this.maxPlayers,
      hostId: this.hostId, state: this.state,       settings: { ...this.settings, sabotageMethods: { ...this.settings.sabotageMethods }, orderChain: [...(this.settings.orderChain || [])] },
      activeMapId: this.state === 'playing' ? this.activeMapId : this.settings.mapId,
      maps: listMaps(),
      mapVotes: { ...this._mapVoteCounts(), myVote: me ? (this.mapVotes.get(me.id) || null) : null },
      modeInfo: GAME_MODE_BY_ID[this.settings.mode] || null,
      teamScores: { ...this.teamScores },
      chaosEvents: (this.chaosEvents || []).map((e) => ({ ...e })),
      perf: { tickMs: Math.round((this.perf?.tickMsEma || 0) * 100) / 100, snapshotMs: Math.round((this.perf?.snapshotMsEma || 0) * 100) / 100, overloaded: !!this.perf?.overloaded },
      roundEndsAt: this.state === 'playing' ? this.roundEndsAt : 0,
      roundResult: this.roundResult,
      players: [...this.players.values()].map((m) => this._publicMember(m, this.code)),
      you: me ? { id: me.id, isHost: me.id === this.hostId, team: me.state?.team || 'alpha' } : null,
      chatHistory: this.chatHistory.slice(-30),
      order: this.state === 'playing' ? serializeOrder(this.currentOrder, Date.now(), this) : null,
      serverTime: Date.now(),
    };
  }

  _broadcastRoomState() {
    if (this.disposed) return;
    for (const m of this.players.values()) {
      if (m.connected && m.socketId) this.io.to(m.socketId).emit('room:state', this.roomState(m.id));
    }
  }

  // ------------------------------------------------------------ Einstellungen

  updateSettings(hostMember, patch) {
    if (!hostMember || hostMember.id !== this.hostId) return { ok: false, error: 'Nur der Host kann Einstellungen ändern.' };
    if (!patch || typeof patch !== 'object') return { ok: false, error: 'Ungültige Einstellungen.' };
    const next = { ...this.settings, sabotageMethods: { ...this.settings.sabotageMethods } };
    const playing = this.state === 'playing';
    let nextMax = this.maxPlayers;
    if (patch.maxPlayers !== undefined) {
      const n = Math.floor(Number(patch.maxPlayers));
      if (!Number.isFinite(n) || n < 1 || n > MAX_PLAYERS) return { ok: false, error: `Maximale Spielerzahl muss zwischen 1 und ${MAX_PLAYERS} liegen.` };
      if (n < this.players.size) return { ok: false, error: `Im Raum sind bereits ${this.players.size} Spieler.` };
      nextMax = n;
    }
    if (patch.allowLateJoin !== undefined) next.allowLateJoin = !!patch.allowLateJoin;
    if (patch.sabotageEnabled !== undefined) next.sabotageEnabled = !!patch.sabotageEnabled;
    if (patch.sabotageMethods !== undefined) {
      if (typeof patch.sabotageMethods !== 'object' || patch.sabotageMethods === null) return { ok: false, error: 'Ungültige Sabotage-Einstellungen.' };
      const clean = sanitizeSabotageMethods(patch.sabotageMethods);
      for (const m of Object.values(SABOTAGE_BY_ID)) {
        if (typeof patch.sabotageMethods[m.id] === 'boolean') clean[m.id] = patch.sabotageMethods[m.id];
      }
      next.sabotageMethods = clean;
    }
    let freqChanged = false;
    if (patch.eventFrequency !== undefined) {
      if (!['off', 'low', 'normal', 'high', 'chaos'].includes(patch.eventFrequency)) return { ok: false, error: 'Ungültige Ereignishäufigkeit.' };
      freqChanged = next.eventFrequency !== patch.eventFrequency;
      next.eventFrequency = patch.eventFrequency;
    }
    if (patch.mode !== undefined) {
      if (!GAME_MODE_IDS.includes(patch.mode)) return { ok: false, error: 'Unbekannter Spielmodus.' };
      if (playing && patch.mode !== this.settings.mode) return { ok: false, error: 'Der Spielmodus kann nur in der Lobby geändert werden.' };
      if (next.mode !== patch.mode) freqChanged = true;
      next.mode = patch.mode;
      if (patch.mode === 'disaster' && patch.eventFrequency === undefined) next.eventFrequency = 'chaos';
    }
    if (patch.roundSeconds !== undefined) {
      const r = Math.floor(Number(patch.roundSeconds));
      if (!Number.isFinite(r) || r < 120 || r > 3600) return { ok: false, error: 'Rundenzeit muss zwischen 120 und 3600 Sekunden liegen.' };
      next.roundSeconds = r;
      if (playing && this.settings.mode !== 'sandbox') this.roundEndsAt = Date.now() + (r * 1000);
    }
    if (patch.scoreLimit !== undefined) {
      const s = Math.floor(Number(patch.scoreLimit));
      if (!Number.isFinite(s) || s < 3 || s > 50) return { ok: false, error: 'Punktelimit muss zwischen 3 und 50 liegen.' };
      next.scoreLimit = s;
    }
    if (patch.mapId !== undefined) {
      if (!isValidMapId(patch.mapId)) return { ok: false, error: 'Unbekannte Karte.' };
      if (playing) return { ok: false, error: 'Die Karte kann nur in der Lobby gewählt werden.' };
      next.mapId = patch.mapId;
    }
    if (patch.mapRotation !== undefined) next.mapRotation = !!patch.mapRotation;
    if (patch.autoNextRound !== undefined) next.autoNextRound = !!patch.autoNextRound;
    // V3.0: Chaos-Shift-Regler und Netzwerkrate
    if (patch.chaosFrequency !== undefined) {
      if (!['off', 'low', 'normal', 'high', 'chaos'].includes(patch.chaosFrequency)) return { ok: false, error: 'Ungültige Chaos-Häufigkeit.' };
      if (next.chaosFrequency !== patch.chaosFrequency) freqChanged = true;
      next.chaosFrequency = patch.chaosFrequency;
    }
    if (patch.chaosIntensity !== undefined) {
      if (!CHAOS_SHIFT_INTENSITY[patch.chaosIntensity]) return { ok: false, error: 'Ungültige Chaos-Intensität.' };
      next.chaosIntensity = patch.chaosIntensity;
      next.chaosIntensityMult = CHAOS_SHIFT_INTENSITY[patch.chaosIntensity].strengthMult;
    }
    if (patch.maxChaosEvents !== undefined) {
      const n = Math.floor(Number(patch.maxChaosEvents));
      if (!Number.isFinite(n) || n < 1 || n > MAX_CONCURRENT_CHAOS_EVENTS) return { ok: false, error: `Gleichzeitige Chaos-Ereignisse: 1 bis ${MAX_CONCURRENT_CHAOS_EVENTS}.` };
      next.maxChaosEvents = n;
    }
    if (patch.networkRate !== undefined) {
      const r = Number(patch.networkRate);
      if (![10, 15, 20].includes(r)) return { ok: false, error: 'Netzwerkrate muss 10, 15 oder 20 Hz sein.' };
      next.networkRate = r;
      for (const m of this.players.values()) m.netRate = r;
    }
    // V3.1: Auftrags-Editor – eigener Auftragsplan (nur gültige Auftragstypen, max. 5, keine Doppelten).
    if (patch.orderChain !== undefined) {
      if (!Array.isArray(patch.orderChain)) return { ok: false, error: 'Ungültiger Auftragsplan.' };
      const chain = sanitizeOrderChain(patch.orderChain);
      if (patch.orderChain.length > 0 && chain.length === 0) return { ok: false, error: 'Der Auftragsplan enthält keine gültigen Aufträge.' };
      if (chain.length !== patch.orderChain.length && new Set(patch.orderChain).size !== chain.length) {
        return { ok: false, error: 'Der Auftragsplan enthält ungültige oder doppelte Aufträge.' };
      }
      next.orderChain = chain;
    }
    this.maxPlayers = nextMax;
    this.settings = next;
    this.updatedAt = Date.now();
    if (freqChanged) this._rescheduleEvents(Date.now());
    this._broadcastRoomState();
    this.manager?.broadcastLobby?.();
    return { ok: true };
  }

  voteMap(member, mapId) {
    if (!member) return { ok: false, error: 'Nicht im Raum.' };
    if (this.state !== 'waiting') return { ok: false, error: 'Kartenabstimmung ist nur in der Lobby möglich.' };
    if (!isValidMapId(mapId)) return { ok: false, error: 'Unbekannte Karte.' };
    if (this.mapVotes.get(member.id) === mapId) this.mapVotes.delete(member.id);
    else this.mapVotes.set(member.id, mapId);
    this._broadcastRoomState();
    return { ok: true, room: this.roomState(member.id) };
  }

  /** Ermittelt die Karte für die nächste Runde (Rotation > Mehrheitsvotum > Host-Wahl). */
  resolveNextMap() {
    if (this.settings.mapRotation) {
      this.mapRotationIndex = (this.mapRotationIndex + 1) % MAP_IDS.length;
      return MAP_IDS[this.mapRotationIndex];
    }
    const counts = this._mapVoteCounts().counts;
    let best = null, bestN = 0, tie = false;
    for (const id of MAP_IDS) {
      const n = counts[id] || 0;
      if (n > bestN) { best = id; bestN = n; tie = false; }
      else if (n === bestN && n > 0) tie = true;
    }
    if (best && bestN > 0) {
      if (tie) {
        const tied = MAP_IDS.filter((id) => (counts[id] || 0) === bestN);
        // Bei Gleichstand entscheidet die Host-Stimme, sonst die erste Karte.
        const hostVote = this.mapVotes.get(this.hostId);
        return hostVote && tied.includes(hostVote) ? hostVote : tied[0];
      }
      return best;
    }
    return isValidMapId(this.settings.mapId) ? this.settings.mapId : MAP_IDS[0];
  }

  /** Berufswechsel: in der Lobby frei, im Spiel nur an der passenden Berufs-Station (Sandbox: überall). */
  changeProfession(member, profId) {
    if (!member) return { ok: false, error: 'Nicht im Raum.' };
    const prof = PROFESSION_BY_ID[profId];
    if (!prof) return { ok: false, error: 'Unbekannter Beruf.' };
    if (this.state === 'playing' && this.world && this.settings.mode !== 'sandbox') {
      const stations = this.world.layout.professionStations || [];
      if (stations.length > 0) {
        const sn = stations.find((s) => s.profession === profId);
        const st = member.state;
        const d = sn ? Math.hypot(st.x - sn.x, st.z - sn.z) : Infinity;
        if (!sn || d > 3.4) {
          return { ok: false, error: `Berufswechsel nur an der Station „${prof.name}“ (${sn ? `${Math.round(d)} m entfernt` : 'nicht vorhanden'}).` };
        }
      }
    }
    const res = this.profiles.setActiveProfession(member.id, profId);
    if (!res.ok) return { ok: false, error: res.error };
    this.profiles.flush(member.id).catch(() => {});
    this.notify(member.id, `Beruf gewechselt: ${prof.icon} ${prof.name}`, 'success');
    if (member.socketId) this.io.to(member.socketId).emit('profile:update', { profile: this.profiles.publicProfile(member.profile) });
    if (this.world) this.world.syncProfession(member);
    this._broadcastRoomState();
    return { ok: true, profession: professionInfoFor(member.profile, profId) };
  }

  // ------------------------------------------------------------ Rundenstart

  _effectiveEventFrequency() {
    if (this.settings.mode === 'sandbox') return 'off';
    if (this.settings.mode === 'chaos_shift') return 'off'; // Chaos Shift nutzt seinen eigenen Ereignisplan
    if (this.settings.mode === 'disaster') return 'chaos';
    return this.settings.eventFrequency;
  }

  _chaosFrequencyKey() {
    if (this.settings.mode !== 'chaos_shift') return 'off';
    return this.settings.chaosFrequency === 'off' ? 'off' : this.settings.chaosFrequency;
  }

  _eventDelay(freq = this._effectiveEventFrequency(), now = Date.now()) {
    if (this.settings.mode === 'chaos_shift') {
      const base = CHAOS_SHIFT_FREQUENCIES[this._chaosFrequencyKey()] || 0;
      if (!base) return 0;
      const factor = this.lastEventAt ? 0.85 + Math.random() * 0.3 : 0.7;
      return Math.round(base * factor);
    }
    const base = EVENT_FREQUENCY_MS[freq] || 0;
    if (!base) return 0;
    // Erstes Ereignis etwas früher als der reguläre Abstand, danach zufällig gestreut.
    const factor = this.lastEventAt ? 0.82 + Math.random() * 0.36 : 0.62;
    return Math.max(28_000, Math.round(base * factor));
  }

  _rescheduleEvents(now) {
    if (this.state !== 'playing') { this.nextEventAt = 0; this.nextChaosAt = 0; return; }
    if (this.settings.mode === 'chaos_shift') {
      this.nextEventAt = 0;
      this.nextChaosAt = this._chaosFrequencyKey() === 'off' ? 0 : now + this._eventDelay('chaos_shift', now);
      return;
    }
    this.nextChaosAt = 0;
    const freq = this._effectiveEventFrequency();
    if (freq === 'off') { this.nextEventAt = 0; return; }
    this.nextEventAt = now + this._eventDelay(freq, now);
  }

  startGame(hostMember) {
    if (!hostMember || hostMember.id !== this.hostId) return { ok: false, error: 'Nur der Host kann die Runde starten.' };
    if (this.state === 'playing') return { ok: false, error: 'Die Runde läuft bereits.' };
    return this._startRound(this.resolveNextMap());
  }

  _clearRoundTimers() {
    if (this.autoLobbyTimer) { clearTimeout(this.autoLobbyTimer); this.autoLobbyTimer = null; }
    if (this.autoStartTimer) { clearTimeout(this.autoStartTimer); this.autoStartTimer = null; }
  }

  _startRound(mapId) {
    if (this.state === 'playing') return { ok: false, error: 'Die Runde läuft bereits.' };
    this._clearRoundTimers();
    const now = Date.now();
    this.activeMapId = isValidMapId(mapId) ? mapId : (isValidMapId(this.settings.mapId) ? this.settings.mapId : 'logistics');
    try {
      if (this.world) this.world.dispose();
      this.world = new World(this, { profiles: this.profiles, mapId: this.activeMapId, companies: this.companies });
    } catch (err) {
      console.error('[Welt] Start fehlgeschlagen:', err);
      this.world = null;
      return { ok: false, error: 'Die Spielwelt konnte nicht gestartet werden. Bitte versuche es erneut.' };
    }
    this.state = 'playing';
    this.currentOrder = null;
    this.orderRound = 0;
    this.orderTypeCycle = [];
    this.orderHistory = [];
    this.cleanupQueue = [];
    this.chatHistory = [];
    this.lastOrderType = null;
    this.lastProgressAt = 0;
    this.lastOrderBroadcastAt = 0;
    this.lastPlaytimeAt = now;
    this.teamScores = { alpha: 0, beta: 0 };
    this.roundResult = null;
    this.roundStartedAt = now;
    this.mapVotes.clear();
    // Teams für Team Battle stabil nach Sitzreihenfolge aufteilen (Alpha/Beta abwechselnd).
    const ordered = [...this.players.values()].sort((a, b) => a.seat - b.seat);
    ordered.forEach((m, i) => { m.state.team = i % 2 === 0 ? 'alpha' : 'beta'; m.sabotageCooldowns = {}; });
    const sandbox = this.settings.mode === 'sandbox';
    this.roundEndsAt = sandbox ? 0 : now + this.settings.roundSeconds * 1000;
    this.nextOrderAt = sandbox ? 0 : now + 2200;
    this.lastEventAt = 0;
    this.lastEventType = null;
    this.nextEventAt = 0;
    this.chaosEvents = [];
    this.roundMisc = new Map();
    this.roundBaseStats = new Map();
    for (const m of this.players.values()) {
      this.roundBaseStats.set(m.id, { stats: { ...(m.profile.stats || {}) }, completedOrders: m.profile.completedOrders || 0, playtimeSeconds: m.profile.playtimeSeconds || 0 });
    }
    this._rescheduleEvents(now);
    for (const m of this.players.values()) {
      this._syncSpawn(m);
      if (!m.connected) continue;
    }
    this.accumulator = 0;
    this.lastLoopAt = now;
    this.lastSnapshotAt = 0;
    this._broadcastRoomState();
    for (const m of this.players.values()) {
      if (m.connected && m.socketId) this.emitGameInit(m);
    }
    this.broadcast('game:started', { code: this.code, startedAt: now, mapId: this.activeMapId, mode: this.settings.mode });
    this._startLoop();
    this.manager?.broadcastLobby?.();
    return { ok: true, room: this.state === 'playing' ? this.roomState(this.hostId) : null };
  }

  /** Zählt rundenbezogene Aktionen (Stürze, Chaos, Transport) für die Auswertung. */
  noteRoundStat(playerId, key, n = 1) {
    if (!playerId || !Number.isFinite(n) || n === 0) return;
    const cur = this.roundMisc.get(playerId) || { falls: 0, fallsSabotage: 0, chaos: 0, transported: 0, teamContrib: 0 };
    if (key in cur) cur[key] += n;
    else cur[key] = n;
    this.roundMisc.set(playerId, cur);
  }

  /** Erstellt die ausführliche, lustige Rundenauswertung inkl. Auszeichnungen und speichert sie dauerhaft. */
  _evaluateRound({ reason = 'time', winner = null, now = Date.now() } = {}) {
    const id = (m) => m.id;
    const rows = [];
    for (const m of this.players.values()) {
      const p = m.profile;
      const base = this.roundBaseStats.get(id(m)) || { stats: {}, completedOrders: 0 };
      const stats = p.stats || {};
      const diff = (k) => Math.max(0, Math.floor((stats[k] || 0) - (base.stats?.[k] || 0)));
      const misc = this.roundMisc.get(id(m)) || {};
      const orders = Math.max(0, (p.completedOrders || 0) - (base.completedOrders || 0));
      const money = diff('moneyEarned');
      const xp = diff('xpEarned');
      const transported = Math.max(misc.transported || 0, diff('packagesDelivered'));
      const chaos = Math.max(misc.chaos || 0, 0) + diff('sabotageUsed') + diff('playersShoved');
      const falls = Math.max(misc.falls || 0, diff('timesRagdolled'));
      const fallsSabotage = Math.max(misc.fallsSabotage || 0, diff('zeroGRagdolls'));
      const teamContrib = (misc.teamContrib || 0) + diff('coopsCompleted');
      const driven = diff('distanceDriven');
      const score = Math.round(orders * 100 + money / 10 + transported * 6 + xp / 4 + teamContrib * 15 + chaos * 3);
      rows.push({
        id: id(m), username: p.username, team: m.state?.team || 'alpha', connected: !!m.connected,
        orders, money, xp, transported, chaos, falls, fallsSabotage, teamContrib, driven, score,
        awards: [],
      });
    }
    // Auszeichnungen: jeweils der Beste mit einem Wert > 0; Gleichstand teilt sich die Auszeichnung.
    const awardRules = [
      { id: 'employee_month', metric: 'orders' },
      { id: 'chaos_king', metric: 'chaos' },
      { id: 'box_master', metric: 'transported' },
      { id: 'forklift_pro', metric: 'driven' },
      { id: 'ragdoll_champion', metric: 'falls' },
      { id: 'office_acrobat', metric: 'fallsSabotage' },
      { id: 'team_player', metric: 'teamContrib' },
    ];
    const awardList = [];
    for (const rule of awardRules) {
      const def = ROUND_AWARDS.find((a) => a.id === rule.id);
      if (!def) continue;
      let max = 0;
      for (const r of rows) if ((r[rule.metric] || 0) > max) max = r[rule.metric];
      if (max <= 0) continue;
      for (const r of rows) {
        if ((r[rule.metric] || 0) !== max) continue;
        r.awards.push({ id: def.id, name: def.name, icon: def.icon, desc: def.desc, value: max });
        awardList.push({ id: def.id, name: def.name, icon: def.icon, desc: def.desc, userId: r.id, username: r.username, value: max });
      }
    }
    const teamPerf = { alpha: { orders: 0, money: 0, xp: 0, transported: 0, members: 0, score: 0 }, beta: { orders: 0, money: 0, xp: 0, transported: 0, members: 0, score: 0 } };
    for (const r of rows) {
      const t = teamPerf[r.team] || teamPerf.alpha;
      t.orders += r.orders; t.money += r.money; t.xp += r.xp; t.transported += r.transported; t.members += 1; t.score += r.score;
    }
    const totals = { orders: 0, money: 0, xp: 0, transported: 0, chaos: 0, falls: 0 };
    for (const r of rows) { totals.orders += r.orders; totals.money += r.money; totals.xp += r.xp; totals.transported += r.transported; totals.chaos += r.chaos; totals.falls += r.falls; }
    // Lustigstes Missgeschick
    const sortedFalls = [...rows].sort((a, b) => (b.falls + b.chaos * 0.3) - (a.falls + a.chaos * 0.3));
    const klutz = sortedFalls[0];
    const funniestMishap = klutz && klutz.falls > 0
      ? { userId: klutz.id, username: klutz.username, text: `${klutz.username} hat es ${klutz.falls}× gelegt – die Palette hatte Vorfahrt.`, falls: klutz.falls }
      : (klutz && klutz.chaos > 0
        ? { userId: klutz.id, username: klutz.username, text: `${klutz.username} hat ${klutz.chaos}× für Chaos gesorgt – der Hausmeister weint leise.`, falls: 0 }
        : { userId: null, username: null, text: 'Heute ist niemand hingefallen. Verdächtig vorbildlich!', falls: 0 });
    // Dauerhaft speichern (Rundhistorie, Auszeichnungen, Bestwerte) + Sofortspeichern.
    for (const r of rows) {
      const mem = this.players.get(r.id);
      if (!mem) continue;
      this.profiles.recordRoundResult(r.id, {
        roomCode: this.code, mapId: this.activeMapId, mode: this.settings.mode, orders: r.orders, money: r.money, xp: r.xp,
        transported: r.transported, chaos: r.chaos, falls: r.falls, awards: r.awards.map((a) => a.id), score: r.score,
      });
      this.profiles.flush(r.id, { force: true }).catch(() => {});
    }
    return {
      durationSec: Math.max(0, Math.round((now - (this.roundStartedAt || now)) / 1000)),
      reason, totals, players: rows, awards: awardList, funniestMishap, teamPerformance: teamPerf,
      chaosSummary: { mode: this.settings.mode, events: this.chaosEvents?.length || 0, chaosFrequency: this.settings.chaosFrequency, chaosIntensity: this.settings.chaosIntensity },
    };
  }

  /** Beendet eine Runde (Zeit abgelaufen, Punktelimit oder Host-Abbruch) und wertet sie aus. */
  _endRound(reason = 'host') {
    if (this.state !== 'playing') return { ok: false, error: 'Es läuft keine Runde.' };
    const now = Date.now();
    this._stopLoop();
    this.state = 'ended';
    this.roundEndsAt = 0;
    let winner = null;
    if (this.settings.mode === 'team_battle') {
      if (this.teamScores.alpha > this.teamScores.beta) winner = 'alpha';
      else if (this.teamScores.beta > this.teamScores.alpha) winner = 'beta';
      else winner = 'draw';
    }
    const evaluation = this._evaluateRound({ reason, winner, now });
    this.roundResult = {
      reason, mode: this.settings.mode, modeName: GAME_MODE_BY_ID[this.settings.mode]?.name || this.settings.mode,
      mapId: this.activeMapId, teamScores: { ...this.teamScores }, winner, endedAt: now,
      ordersCompleted: (this.orderHistory || []).filter((o) => o.status === 'completed').length,
      ...evaluation,
    };
    if (this.settings.mode !== 'sandbox') {
      for (const m of this.players.values()) {
        if (!m.connected) continue;
        if (this.settings.mode !== 'team_battle' || winner === 'draw' || m.state.team === winner) {
          this.profiles.addStat(m.id, 'roundsWon', 1);
        }
      }
    }
    this.broadcast('round:ended', this.roundResult);
    const winnerText = winner === 'draw' ? 'Unentschieden!' : winner ? `Team ${winner === 'alpha' ? 'Alpha' : 'Beta'} gewinnt!` : 'Runde beendet.';
    this.systemMessage(`Runde beendet (${reason === 'time' ? 'Zeit abgelaufen' : reason === 'score' ? 'Punktelimit erreicht' : 'Host'}). ${this.settings.mode === 'team_battle' ? `${winnerText} (${this.teamScores.alpha}:${this.teamScores.beta})` : ''}`);
    this._broadcastRoomState();
    if (reason !== 'host' || this.settings.autoNextRound) {
      this.autoLobbyTimer = setTimeout(() => {
        this.autoLobbyTimer = null;
        if (this.disposed || this.state !== 'ended') return;
        const autoRestart = this.settings.autoNextRound;
        this._returnToLobby('auto');
        if (autoRestart && this.players.size > 0) {
          this.autoStartTimer = setTimeout(() => {
            this.autoStartTimer = null;
            if (this.disposed || this.state !== 'waiting') return;
            if (!anyConnected(this.players)) return;
            if (this.hostId === null || !this.players.get(this.hostId)?.connected) this._migrateHost('Host war offline');
            const connected = [...this.players.values()].filter((m) => m.connected).length;
            if (connected === 0) return;
            const res = this._startRound(this.resolveNextMap());
            if (res.ok) this.systemMessage('Neue Runde startet automatisch.');
          }, 4500);
          this.autoStartTimer.unref?.();
        }
      }, 7000);
      this.autoLobbyTimer.unref?.();
    }
    return { ok: true, result: this.roundResult };
  }

  _returnToLobby(reason = 'host') {
    this._clearRoundTimers();
    this._stopLoop();
    if (this.world) { this.world.dispose(); this.world = null; }
    this.currentOrder = null;
    this.nextOrderAt = 0;
    this.nextEventAt = 0;
    this.roundEndsAt = 0;
    this.state = 'waiting';
    for (const m of this.players.values()) this._syncSpawn(m);
    this._broadcastRoomState();
    this.broadcast('game:returnedToLobby', { code: this.code, reason });
    this.manager?.broadcastLobby?.();
    return { ok: true };
  }

  returnToLobby(hostMember) {
    if (!hostMember || hostMember.id !== this.hostId) return { ok: false, error: 'Nur der Host kann zur Lobby zurückkehren.' };
    if (this.state !== 'playing') return { ok: true };
    this._returnToLobby('host');
    return { ok: true };
  }

  emitGameInit(member) {
    if (!member.connected || !member.socketId || !this.world) return;
    const now = Date.now();
    member.knownProps = new Set();
    this.io.to(member.socketId).emit('game:init', {
      world: this.world.getFullState(now),
      room: this.roomState(member.id),
      order: serializeOrder(this.currentOrder, now, this),
      env: this.world.getEnvState(now),
      you: member.id,
      serverTime: now,
    });
  }

  _startLoop() {
    if (this.loopTimer) return;
    this.lastLoopAt = Date.now();
    this.loopTimer = setInterval(() => this._onTick(), 33);
  }

  _stopLoop() {
    if (this.loopTimer) clearInterval(this.loopTimer);
    this.loopTimer = null;
  }

  // ------------------------------------------------------------ Simulationstakt

  _onTick() {
    if (this.disposed || this.state !== 'playing' || !this.world) return;
    const now = Date.now();
    const tickStart = performance.now();
    const elapsed = Math.max(0, Math.min(120, now - this.lastLoopAt));
    this.lastLoopAt = now;

    // Eingaben, die länger als 1 Sekunde ausbleiben, werden neutralisiert.
    for (const m of this.players.values()) {
      if (!m.connected) continue;
      if (now - (m.inputAt || 0) > 1000 && m.input) {
        m.input.moveX = 0; m.input.moveZ = 0; m.input.throttle = 0; m.input.steer = 0;
        m.input.jump = false; m.input.sprint = false; m.input.brake = true;
        m.input.forkUp = false; m.input.forkDown = false; m.input.tilt = false;
      }
    }

    // Feste Physikschritte (60 Hz), entkoppelt von Render-FPS und Netzwerkrate.
    // Bei Überlast werden höchstens 2 Schritte pro Tick ausgeführt, damit kein Raum den Event-Loop blockiert.
    this.accumulator += elapsed;
    let steps = 0;
    const maxSteps = this.perf.overloaded ? 2 : 4;
    while (this.accumulator >= FIXED_MS && steps < maxSteps) {
      this.world.fixedStep(now);
      this.accumulator -= FIXED_MS;
      steps++;
    }
    if (this.accumulator > FIXED_MS * 5) this.accumulator = FIXED_MS * 2;
    if (steps === 0) return;

    if (this.roundEndsAt && now >= this.roundEndsAt && this.state === 'playing') {
      this._endRound('time');
      return;
    }

    this._updateOrders(now);
    this._updateEvents(now);
    this._updatePlaytime(now);

    // Netzwerk: bevorzugte Rate des Raums, pro Spieler anpassbar, bei Überlast gedrosselt.
    const baseRate = clamp(this.settings.networkRate || 15, 10, 20);
    const loadFactor = this.perf.overloaded ? 0.65 : (this.players.size > 24 ? 0.85 : 1);
    const baseInterval = 1000 / (baseRate * loadFactor);
    this.snapshotTick += 1;
    const fx = [];
    let changed = null, heartbeat = false;
    let builtAny = false;
    const buildStart = performance.now();
    for (const m of this.players.values()) {
      if (!m.connected || !m.socketId) continue;
      const memberInterval = Math.max(baseInterval, 1000 / clamp(m.netRate || baseRate, 8, 20));
      if (now - (m.lastSnapshotAt || 0) < memberInterval) continue;
      m.lastSnapshotAt = now;
      if (!changed) {
        changed = this.world.computeChangedProps();
        heartbeat = this.heartbeatCounter % HEARTBEAT_EVERY === 0;
        this.heartbeatCounter += 1;
        builtAny = true;
      }
      const snap = this.world.buildSnapshot(m, now, this.snapshotTick, changed, heartbeat);
      snap.serverTickHz = 60;
      snap.room = { players: this.players.size, load: this.perf.overloaded ? 'high' : 'normal', activeChaos: this.chaosEvents?.length || 0, cap: this.settings.maxChaosEvents };
      this.io.to(m.socketId).emit('world:snapshot', snap);
    }
    if (builtAny) {
      const snapMs = performance.now() - buildStart;
      this.perf.snapshotMsEma = this.perf.snapshotMsEma ? this.perf.snapshotMsEma * 0.9 + snapMs * 0.1 : snapMs;
      this.perf.snapshotsBuilt += 1;
      this.lastSnapshotAt = now;
    }
    const fxOut = this.world.drainFx();
    if (fxOut && fxOut.length) fx.push(...fxOut);
    if (fx.length) this.broadcast('world:fx', fx);

    // Tick-Kosten messen und Überlast erkennen (EMA).
    const tickMs = performance.now() - tickStart;
    this.perf.tickMsEma = this.perf.tickMsEma ? this.perf.tickMsEma * 0.92 + tickMs * 0.08 : tickMs;
    if (tickMs > this.perf.tickMsPeak) this.perf.tickMsPeak = tickMs;
    const stepMs = this.world._v3?.stepMsEma || 0;
    this.perf.overloaded = this.perf.tickMsEma > 16 || stepMs > 9 || (this.world.activePropBodies || 0) > 180;
    this.perf.lastTickAt = now;
  }

  _updatePlaytime(now) {
    const dt = Math.min(5, Math.max(0, (now - this.lastPlaytimeAt) / 1000));
    this.lastPlaytimeAt = now;
    if (dt < 0.5) return;
    for (const m of this.players.values()) {
      if (m.connected) this.profiles.addPlaytime(m.id, dt);
    }
  }

  // ------------------------------------------------------------ Aufträge

  _updateOrders(now) {
    if (this.state !== 'playing' || !this.world) return;
    // Aufräumen alter Auftragsgegenstände
    if (this.cleanupQueue.length) {
      for (const job of [...this.cleanupQueue]) {
        if (now < job.at) continue;
        if (this.currentOrder && this.currentOrder.id === job.orderId) continue;
        for (const prop of [...this.world.props.values()]) {
          if (prop.orderId === job.orderId && !prop.holders.length && !prop.liftedBy && !prop.riderId) {
            this.world.removeProp(prop.id, { silent: true });
          }
        }
        this.cleanupQueue = this.cleanupQueue.filter((j) => j !== job);
      }
    }

    // Sandbox: freies Spielen ohne Zeitlimit und ohne laufende Aufträge.
    if (this.settings.mode === 'sandbox') return;

    if (!this.currentOrder) {
      if (this.nextOrderAt && now >= this.nextOrderAt) {
        this.nextOrderAt = 0;
        try {
          this.orderRound += 1;
          const order = generateOrder(this, this.orderRound);
          this.currentOrder = order;
          this.lastProgressAt = 0;
          this.lastOrderBroadcastAt = 0;
          const data = serializeOrder(order, now, this);
          this.broadcast('order:new', data);
          this.systemMessage(`Neuer Auftrag: ${order.icon} ${order.title} (Stufe ${order.difficulty}, ${Math.round(order.timeLimit)} s, Belohnung ${order.reward.money} € / ${order.reward.xp} XP)`);
          this.lastOrderBroadcastAt = now;
        } catch (err) {
          console.error('[Auftrag] Erzeugung fehlgeschlagen:', err);
          this.nextOrderAt = now + 4000;
        }
      }
      return;
    }

    const order = this.currentOrder;
    if (order.status !== 'active') return;
    let changed = false;
    if (now - this.lastProgressAt >= 120) {
      this.lastProgressAt = now;
      const before = order.progress;
      let completed = false;
      try { completed = updateOrderProgress(this, order, now); } catch (err) { console.error('[Auftrag] Fortschritt:', err); }
      changed = order.progress !== before;
      if (completed) {
        this._finishOrder(order, 'completed', now);
        return;
      }
      if (now >= order.expiresAt) {
        this._finishOrder(order, 'failed', now);
        return;
      }
    }
    if (changed || now - this.lastOrderBroadcastAt >= 250) {
      this.lastOrderBroadcastAt = now;
      this.broadcast('order:update', serializeOrder(order, now, this));
    }
  }

  _finishOrder(order, status, now) {
    if (!order || order.status !== 'active') return;
    order.status = status;
    order.completedAt = now;
    this.currentOrder = null;
    this.cleanupQueue.push({ orderId: order.id, at: now + 12_000 });
    const cooldown = status === 'completed' ? ORDER_COOLDOWN_SECONDS : 5;
    this.nextOrderAt = now + cooldown * 1000;
    this.lastOrderBroadcastAt = 0;
    this.lastProgressAt = 0;

    const connectedIds = [...this.players.values()].filter((m) => m.connected).map((m) => m.id);
    let contributors = [...order.contributors.keys()].filter((id) => {
      const m = this.players.get(id);
      return m && m.connected;
    });
    // Falls niemand explizit erfasst wurde (z. B. reine Maschinenlieferung), alle Anwesenden bedenken.
    if (contributors.length === 0 && status === 'completed') contributors = connectedIds;

    const rewardEntries = [];
    if (status === 'completed') {
      const packageTypes = new Set(['sort_packages', 'color_sort', 'load_van', 'unload_delivery', 'fragile_delivery', 'shipping_station', 'timed_rush', 'cold_chain', 'packaging_run', 'express_courier', 'quality_control', 'canteen_supply', 'garage_delivery', 'admin_delivery']);
      const extraStats = packageTypes.has(order.type) ? { packagesDelivered: Math.max(0, Math.floor(Number(order.progress) || 1)) } : {};
      // Disaster Mode: +25 % Belohnung. Logistikmanager im Team: +10 % Geld für alle Mitwirkenden.
      const modeMult = this.settings.mode === 'disaster' ? 1.25 : 1;
      const hasManager = contributors.some((id) => this.players.get(id)?.profile?.activeProfession === 'logistikmanager');
      const teamMoney = Math.round(Math.round(order.reward.money * modeMult) * (hasManager ? 1.1 : 1));
      const teamXp = Math.round(order.reward.xp * modeMult);
      if (this.settings.mode === 'team_battle') {
        // Punkt nur für das Team mit mehr Beitragenden; bei Gleichstand bleibt der Auftrag punktlos.
        const contribTeams = contributors.map((id) => this.players.get(id)?.state?.team || 'alpha');
        const alphaCount = contribTeams.filter((t) => t === 'alpha').length;
        const betaCount = contribTeams.filter((t) => t === 'beta').length;
        if (alphaCount > betaCount) this.teamScores.alpha += 1;
        else if (betaCount > alphaCount) this.teamScores.beta += 1;
      }
      const transported = packageTypes.has(order.type) ? Math.max(1, Math.floor(Number(order.progress) || 1)) : Math.max(1, Math.floor((Number(order.progress) || 1) / 2));
      for (const id of contributors) {
        this.noteRoundStat(id, 'teamContrib', 1);
        if (this.settings.mode === 'chaos_shift') this.noteRoundStat(id, 'chaos', 0);
      }
      for (const id of contributors) {
        const member = this.players.get(id);
        if (!member) continue;
        this.noteRoundStat(id, 'transported', transported);
        const profId = member.profile.activeProfession;
        const prof = PROFESSION_BY_ID[profId] || PROFESSION_BY_ID.lagerarbeiter;
        const xpMult = prof.bonus?.xp || 1;
        const money = teamMoney;
        const xp = Math.max(1, Math.round(teamXp * xpMult));
        const professionXp = Math.max(1, Math.round(teamXp * 0.6 * xpMult));
        const res = this.profiles.applyOrderReward(id, {
          orderId: order.id,
          roomCode: this.code,
          orderType: order.type,
          money,
          xp,
          profession: prof.id,
          professionXp,
          contributors: contributors.length,
          stats: extraStats,
        });
        if (res.ok) {
          rewardEntries.push({
            id, username: member.profile.username, money, xp, levelUp: res.levelUp, level: res.level,
            profession: prof.id, professionName: prof.name, professionXp, professionLevelUp: res.professionLevelUp,
          });
          this.notify(id, `Auftrag abgeschlossen! +${money} €, +${xp} XP und +${professionXp} Berufs-XP (${prof.name})${res.levelUp ? ` – Levelaufstieg auf Level ${res.level}!` : ''}${res.professionLevelUp ? ` – ${prof.name} jetzt Stufe ${res.professionLevelUp.level}!` : ''}`, 'success');
          // Firmenbeitrag (getrennt vom persönlichen Fortschritt, idempotent pro Auftrag & Firma)
          if (this.companies) {
            this.companies.applyOrderReward(id, {
              orderId: order.id, roomCode: this.code, orderType: order.type,
              money: Math.round(teamMoney * 0.1), xp: Math.round(teamXp * 0.25),
            }).catch(() => {});
          }
        }
      }
    } else {
      for (const id of connectedIds) this.profiles.applyOrderFailure(id);
    }

    const payload = orderResultPayload(order, status, now, {
      nextOrderInMs: cooldown * 1000,
      rewards: rewardEntries,
      contributors: [...order.contributors.keys()].map((id) => this.players.get(id)?.profile?.username).filter(Boolean),
      failedBy: status === 'failed' ? 'timeout' : null,
      teamScores: { ...this.teamScores },
    });
    this.broadcast('order:result', payload);
    this.broadcast('order:update', null);
    if (status === 'completed') {
      this.systemMessage(`Auftrag erfüllt: ${order.icon} ${order.title}! ${rewardEntries.length ? `${rewardEntries.length} Spieler belohnt.` : ''}`);
    } else {
      this.systemMessage(`Auftrag fehlgeschlagen (Zeit abgelaufen): ${order.icon} ${order.title}. Gleich kommt ein neuer Auftrag.`);
    }
    this.orderHistory = this.orderHistory || [];
    this.orderHistory.push({ id: order.id, type: order.type, title: order.title, status, reward: order.reward, at: now });
    if (this.orderHistory.length > 20) this.orderHistory.shift();
    if (status === 'completed' && this.settings.mode === 'team_battle' && this.state === 'playing') {
      if (this.teamScores.alpha >= this.settings.scoreLimit || this.teamScores.beta >= this.settings.scoreLimit) {
        this._endRound('score');
      } else {
        this._broadcastRoomState();
      }
    }
  }

  // ------------------------------------------------------------ Zufällige Ereignisse

  _eventPool() {
    const pool = this.world?.layout?.eventPool;
    return Array.isArray(pool) && pool.length ? pool : EVENT_TYPES;
  }

  /** Chaos Shift: regelmäßige lustige Ereignisse, begrenzt durch Performance-Budget und Host-Regler. */
  _updateChaosShift(now) {
    this.chaosEvents = (this.chaosEvents || []).filter((e) => e.until > now);
    const cfgMult = CHAOS_SHIFT_INTENSITY[this.settings.chaosIntensity] || CHAOS_SHIFT_INTENSITY.normal;
    this.settings.chaosIntensityMult = cfgMult.strengthMult;
    const freq = this._chaosFrequencyKey();
    if (freq === 'off') { this.nextChaosAt = 0; return; }
    if (!this.nextChaosAt) { this.nextChaosAt = now + this._eventDelay('chaos_shift'); return; }
    if (now < this.nextChaosAt) return;
    // Performance-Budget: weniger gleichzeitige Ereignisse bei Überlast oder vielen Spielern.
    const baseMax = this.settings.maxChaosEvents || MAX_CONCURRENT_CHAOS_EVENTS;
    let cap = baseMax;
    if (this.perf.overloaded) cap = 1;
    else if (this.players.size > 16) cap = Math.min(cap, 2);
    if (this.world.activePropBodies > 160) cap = Math.min(cap, 1);
    this.nextChaosAt = now + this._eventDelay('chaos_shift');
    if ((this.chaosEvents?.length || 0) >= cap) return;
    let pool = CHAOS_SHIFT_EVENTS.slice();
    if (this.chaosEvents?.length) {
      const running = new Set(this.chaosEvents.map((e) => e.type));
      pool = pool.filter((t) => !running.has(t));
    }
    if (this.lastEventType) pool = pool.filter((t) => t !== this.lastEventType);
    if (!pool.length) return;
    let type = pool[Math.floor(Math.random() * pool.length)];
    let payload = null;
    for (let attempt = 0; attempt < 5 && !payload; attempt++) {
      payload = this.world.applyEvent(type, now);
      if (!payload) type = pool[(pool.indexOf(type) + 1) % pool.length];
      if (!payload) pool = pool.filter((t) => t !== type);
    }
    this.lastEventAt = now;
    this.lastEventType = payload ? type : null;
    if (payload) {
      this.chaosEvents.push({ type, until: now + Math.max(4000, payload.durationMs || 15000), startedAt: now, name: payload.name, icon: payload.icon });
      this.broadcast('room:event', { ...payload, chaosShift: true, activeEvents: this.chaosEvents.length, cap });
      this.systemMessage(`Chaos Shift: ${payload.icon} ${payload.name} – ${payload.desc}`);
      for (const m of this.players.values()) if (m.connected) this.profiles.addStat(m.id, 'eventsSurvived', 1);
    }
  }

  _updateEvents(now) {
    if (!this.world || this.state !== 'playing') return;
    if (this.settings.mode === 'chaos_shift') { this._updateChaosShift(now); return; }
    const freq = this._effectiveEventFrequency();
    if (freq === 'off') { this.nextEventAt = 0; return; }
    if (!this.nextEventAt) { this.nextEventAt = now + this._eventDelay(freq, now); return; }
    if (now < this.nextEventAt) return;
    const pool = this._eventPool();
    let type = pool[Math.floor(Math.random() * pool.length)];
    if (type === this.lastEventType) type = pool[(pool.indexOf(type) + 1) % pool.length];
    let payload = null;
    for (let attempt = 0; attempt < 4 && !payload; attempt++) {
      payload = this.world.applyEvent(type, now);
      if (!payload) type = pool[(pool.indexOf(type) + 1) % pool.length];
    }
    this.lastEventAt = now;
    this.lastEventType = payload ? type : null;
    this.nextEventAt = now + this._eventDelay(freq, now);
    if (payload) {
      this.broadcast('room:event', payload);
      this.systemMessage(`Ereignis: ${payload.icon} ${payload.name} – ${payload.desc}`);
      for (const m of this.players.values()) {
        if (m.connected) this.profiles.addStat(m.id, 'eventsSurvived', 1);
      }
    }
  }

  triggerEventByHost(hostMember, type = null) {
    if (!hostMember || hostMember.id !== this.hostId) return { ok: false, error: 'Nur der Host kann Ereignisse auslösen.' };
    if (this.state !== 'playing' || !this.world) return { ok: false, error: 'Die Runde läuft nicht.' };
    const now = Date.now();
    const pool = this._eventPool();
    let chosen = type && pool.includes(type) ? type : pool[Math.floor(Math.random() * pool.length)];
    let payload = this.world.applyEvent(chosen, now);
    if (!payload) {
      for (const t of pool) { if (t === chosen) continue; payload = this.world.applyEvent(t, now); if (payload) { chosen = t; break; } }
    }
    if (!payload) return { ok: false, error: 'Ereignis konnte nicht ausgelöst werden.' };
    this.broadcast('room:event', payload);
    this.systemMessage(`Ereignis: ${payload.icon} ${payload.name} – ${payload.desc}`);
    for (const m of this.players.values()) if (m.connected) this.profiles.addStat(m.id, 'eventsSurvived', 1);
    return { ok: true, payload };
  }

  // ------------------------------------------------------------ Eingaben & Aktionen

  memberForSocket(playerId, socketId) {
    const m = this.players.get(playerId);
    if (!m || m.socketId !== socketId) return null;
    return m;
  }

  handleInput(member, raw) {
    if (!member || this.state !== 'playing') return;
    const input = sanitizeInput(raw, member.state.yaw);
    member.input = input;
    member.inputAt = Date.now();
    member.state.lastSeq = Math.max(member.state.lastSeq || 0, input.seq);
    member.lastSeq = input.seq;
  }

  handleAction(member, msg) {
    if (!member || this.state !== 'playing' || !this.world) return { ok: false, error: 'Die Runde läuft nicht.' };
    if (!msg || typeof msg.type !== 'string') return { ok: false, error: 'Ungültige Aktion.' };
    const now = Date.now();
    if (now - (member.lastActionAt || 0) < 35) return { ok: false, error: 'Zu schnell.' };
    member.lastActionAt = now;
    const player = member;
    switch (msg.type) {
      case 'grab': {
        member.state.lastGrabAt = now;
        this.world.grab(player, now);
        break;
      }
      case 'drop': this.world.dropHeld(player, now); break;
      case 'throw': this.world.throwHeld(player, now); break;
      case 'rotate': this.world.rotateHeld(player, now); break;
      case 'shove': this.world.shove(player, now); break;
      case 'interact': this.world.interact(player, now); break;
      case 'vehicle': this.world.enterVehicle(player, now); break;
      case 'emote': this.world.emote(player, String(msg.emote || ''), now); break;
      case 'sabotage': {
        const res = this.world.useSabotage(player, String(msg.method || msg.id || ''), msg.targetId || null, msg);
        return res || { ok: true };
      }
      default: return { ok: false, error: 'Unbekannte Aktion.' };
    }
    return { ok: true };
  }

  handleChat(member, raw) {
    if (!member) return { ok: false, error: 'Nicht im Raum.' };
    const text = safeText(raw?.text, 220);
    if (!text) return { ok: false, error: 'Leere Nachricht.' };
    const now = Date.now();
    if (now - (member.lastChatAt || 0) < 500) return { ok: false, error: 'Bitte etwas langsamer schreiben.' };
    member.lastChatAt = now;
    const msg = {
      id: `c${now}${Math.random().toString(36).slice(2, 6)}`,
      system: false, playerId: member.id, username: member.profile.username, text, ts: now,
    };
    this._pushChat(msg);
    this.broadcast('chat:message', msg);
    return { ok: true };
  }

  // ------------------------------------------------------------ Aufräumen

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._clearRoundTimers();
    this._stopLoop();
    for (const m of this.players.values()) {
      if (m.removeTimer) clearTimeout(m.removeTimer);
      if (m.hostTimer) clearTimeout(m.hostTimer);
      if (m.profile) m.profile.currentRoom = null;
    }
    if (this.world) { this.world.dispose(); this.world = null; }
    this.players.clear();
  }
}

function anyConnected(players) {
  for (const m of players.values()) if (m.connected) return true;
  return false;
}
