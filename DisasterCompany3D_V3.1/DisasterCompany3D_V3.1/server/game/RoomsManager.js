// Disaster Company 3D – verwaltet alle Lobbys/Räume.

import { MAX_PLAYERS } from '../../shared/catalog.js';
import { Room } from './Room.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cleanRoomName(raw) {
  const name = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return name.slice(0, 30);
}

export class RoomsManager {
  constructor(io, { profiles, companies = null, maxRooms = 30, reconnectGraceMs = 90_000, hostGraceMs = 12_000 }) {
    this.io = io;
    this.profiles = profiles;
    this.companies = companies;
    this.rooms = new Map();
    this.maxRooms = maxRooms;
    this.reconnectGraceMs = reconnectGraceMs;
    this.hostGraceMs = hostGraceMs;
    this.lobbyTimer = null;
    this.onlineCount = 0;
    this.cleanupTimer = null;
    this.cleanupEveryMs = 60_000;
    this.startedAt = Date.now();
    this.startCleanup();
  }

  /** Entfernt verwaiste Lobbys (alle Spieler getrennt) und hält den Event-Loop sauber. */
  startCleanup() {
    if (this.cleanupTimer) return;
    this.cleanupTimer = setInterval(() => this.cleanupRooms(), this.cleanupEveryMs);
    this.cleanupTimer.unref?.();
  }

  cleanupRooms(now = Date.now()) {
    let removed = 0;
    for (const [code, room] of [...this.rooms.entries()]) {
      let connected = 0;
      let lastSeen = 0;
      for (const m of room.players.values()) {
        if (m.connected) connected++;
        if ((m.disconnectedAt || m.lastSeen || 0) > lastSeen) lastSeen = m.disconnectedAt || m.lastSeen || 0;
      }
      const grace = this.reconnectGraceMs + 30_000;
      const stale = connected === 0 && (room.players.size === 0 || now - lastSeen > grace) && now - (room.updatedAt || room.createdAt) > 60_000;
      if (stale) {
        this.deleteRoom(code);
        removed++;
      }
    }
    return removed;
  }

  /** Liefert echte Server-Messwerte für /api/status und den Live-Monitor. */
  perfSnapshot() {
    let tickMs = 0, peak = 0, overloaded = 0, props = 0, players = 0, snapMs = 0, playing = 0;
    for (const room of this.rooms.values()) {
      tickMs += room.perf?.tickMsEma || 0;
      peak = Math.max(peak, room.perf?.tickMsPeak || 0);
      snapMs += room.perf?.snapshotMsEma || 0;
      if (room.perf?.overloaded) overloaded++;
      props += room.world?.props?.size || 0;
      players += room.players.size;
      if (room.state === 'playing') playing++;
    }
    const mem = process.memoryUsage();
    return {
      rooms: this.rooms.size, playingRooms: playing, players, activeProps: props,
      avgTickMs: this.rooms.size ? Math.round((tickMs / this.rooms.size) * 100) / 100 : 0,
      peakTickMs: Math.round(peak * 100) / 100,
      avgSnapshotMs: this.rooms.size ? Math.round((snapMs / this.rooms.size) * 100) / 100 : 0,
      overloadedRooms: overloaded,
      heapUsedMb: Math.round(mem.heapUsed / 1048576), rssMb: Math.round(mem.rss / 1048576),
      eventLoopMs: Math.round((this.eventLoopLagMs || 0) * 100) / 100,
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      maxPlayersPerRoomTested: 32, // Architektur Grenze; reale Lasttestwerte siehe PERFORMANCE_REPORT.md
    };
  }

  generateCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).toUpperCase().slice(-4)}`;
  }

  normalizeCode(raw) {
    return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  getRoomForPlayer(playerId) {
    for (const room of this.rooms.values()) {
      if (room.players.has(playerId)) return room;
    }
    return null;
  }

  publicList() {
    return [...this.rooms.values()]
      .filter((r) => !r.isPrivate)
      .map((r) => r.lobbyInfo())
      .sort((a, b) => {
        // Laufende Runden mit Beitrittsmöglichkeit zuerst, dann Füllstand
        const aJoin = a.state === 'playing' ? 1 : 0, bJoin = b.state === 'playing' ? 1 : 0;
        if (aJoin !== bJoin) return bJoin - aJoin;
        return b.createdAt - a.createdAt;
      });
  }

  broadcastLobby() {
    if (this.lobbyTimer) return;
    this.lobbyTimer = setTimeout(() => {
      this.lobbyTimer = null;
      this.io.to('lobby').emit('lobby:list', { rooms: this.publicList(), online: this.onlineCount, ts: Date.now() });
    }, 120);
    this.lobbyTimer.unref?.();
  }

  setOnlineCount(n) {
    this.onlineCount = n;
    this.broadcastLobby();
  }

  sendLobbyTo(socket) {
    socket.emit('lobby:list', { rooms: this.publicList(), online: this.onlineCount, ts: Date.now() });
  }

  createRoom(player, opts, socket) {
    const raw = opts && typeof opts === 'object' ? opts : {};
    const name = cleanRoomName(raw.name) || `${player.username}s Halle`;
    if (name.length < 2) return { ok: false, error: 'Der Lobbyname muss mindestens 2 Zeichen lang sein.' };
    const maxPlayers = raw.maxPlayers === undefined ? 16 : Math.floor(Number(raw.maxPlayers));
    if (!Number.isFinite(maxPlayers) || maxPlayers < 1 || maxPlayers > MAX_PLAYERS) {
      return { ok: false, error: `Die maximale Spielerzahl muss zwischen 1 und ${MAX_PLAYERS} liegen.` };
    }
    if (this.rooms.size >= this.maxRooms) return { ok: false, error: 'Der Server ist gerade voll. Bitte versuche es in einem Moment erneut.' };
    // Spieler verlässt einen eventuell vorhandenen alten Raum
    if (player.currentRoom) this.leaveRoom(player, socket);
    const code = this.generateCode();
    const room = new Room(this.io, {
      manager: this, profiles: this.profiles, companies: this.companies, code, name, isPrivate: !!raw.isPrivate, maxPlayers,
      hostId: player.id, allowLateJoin: raw.allowLateJoin !== false,
      sabotageEnabled: raw.sabotageEnabled !== false, eventFrequency: raw.eventFrequency,
      sabotageMethods: raw.sabotageMethods, mode: raw.mode, mapId: raw.mapId, roundSeconds: raw.roundSeconds,
      mapRotation: raw.mapRotation, autoNextRound: raw.autoNextRound, scoreLimit: raw.scoreLimit,
      chaosFrequency: raw.chaosFrequency, chaosIntensity: raw.chaosIntensity, maxChaosEvents: raw.maxChaosEvents,
      networkRate: raw.networkRate,
    });
    this.rooms.set(code, room);
    room.addMember(player, socket, { silent: true });
    room.systemMessage(`${player.username} hat den Raum erstellt.`);
    const state = room.roomState(player.id);
    if (socket) socket.emit('room:state', state);
    this.broadcastLobby();
    return { ok: true, room: state };
  }

  joinRoom(player, rawCode, socket) {
    const code = this.normalizeCode(rawCode);
    if (code.length < 4) return { ok: false, error: 'Bitte gib einen gültigen Servercode ein.' };
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Es gibt keinen Raum mit diesem Code. Prüfe den Code und versuche es erneut.' };
    const kickedUntil = room.kicked.get(player.id) || 0;
    if (kickedUntil > Date.now()) {
      return { ok: false, error: 'Du wurdest aus diesem Raum entfernt und kannst ihm erst später wieder beitreten.' };
    }
    const existing = room.players.get(player.id);
    if (existing && existing.connected && existing.socketId !== socket?.id) {
      return { ok: false, error: 'Du bist bereits mit einer anderen Verbindung in diesem Raum.' };
    }
    if (!existing) {
      if (room.state === 'playing' && !room.settings.allowLateJoin) {
        return { ok: false, error: 'In dieser Runde sind keine Spätbeitritte erlaubt. Bitte warte, bis die Runde endet.' };
      }
      if (room.players.size >= room.maxPlayers) {
        return { ok: false, error: `Der Raum ist voll (maximal ${room.maxPlayers} Spieler).` };
      }
    }
    // Alten Raum verlassen
    if (player.currentRoom && player.currentRoom !== code) this.leaveRoom(player, socket);
    const wasReconnect = !!existing;
    const member = room.addMember(player, socket, { silent: wasReconnect });
    if (!member) return { ok: false, error: 'Beitritt fehlgeschlagen.' };
    if (!wasReconnect) {
      room.systemMessage(`${player.username} ist dem Raum beigetreten.`);
    }
    room._broadcastRoomState();
    if (room.state === 'playing') room.emitGameInit(member);
    this.broadcastLobby();
    return { ok: true, room: room.roomState(player.id) };
  }

  leaveRoom(player, socket) {
    const room = this.getRoomForPlayer(player.id);
    if (!room) {
      if (player.currentRoom) player.currentRoom = null;
      return { ok: true };
    }
    if (socket) socket.leave(`room:${room.code}`);
    const member = room.players.get(player.id);
    if (member) room.removeMember(player.id, { reason: 'left' });
    this.profiles.flush(player.id, { force: true }).catch(() => {});
    this.broadcastLobby();
    return { ok: true };
  }

  handleSocketConnect(socket, player) {
    const room = this.getRoomForPlayer(player.id);
    if (!room) {
      if (player.currentRoom) player.currentRoom = null;
      return null;
    }
    const member = room.reconnectMember(player, socket);
    if (!member) return null;
    socket.emit('room:state', room.roomState(player.id));
    if (room.state === 'playing') room.emitGameInit(member);
    else room._broadcastRoomState();
    this.broadcastLobby();
    return room;
  }

  handleSocketDisconnect(socket, player) {
    const room = this.getRoomForPlayer(player.id);
    if (!room) return;
    const member = room.players.get(player.id);
    if (member && member.socketId === socket.id) {
      room.markDisconnected(member, socket, { explicit: false });
    }
  }

  deleteRoom(code) {
    const room = this.rooms.get(code);
    if (!room) return;
    const channel = `room:${code}`;
    this.io.to(channel).emit('room:closed', { code, reason: 'Der Raum wurde geschlossen.' });
    this.io.in(channel).socketsLeave(channel);
    this.rooms.delete(code);
    room.dispose();
    this.broadcastLobby();
  }

  shutdown() {
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.cleanupTimer = null;
    for (const room of [...this.rooms.values()]) {
      try { this.io.to(`room:${room.code}`).emit('server:shutdown', { reason: 'Der Server wird neu gestartet. Bitte melde dich gleich wieder an.' }); } catch { /* egal */ }
      room.dispose();
    }
    this.rooms.clear();
  }
}
