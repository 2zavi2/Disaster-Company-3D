// Disaster Company 3D – Express- und Socket.IO-Server.

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import { Server as SocketIOServer } from 'socket.io';
import { config as baseConfig } from './config.js';
import { createPool, explainDbError, runMigrations, waitForDatabase } from './db.js';
import { PlayerRepository } from './repository.js';
import { ProfileService } from './profiles.js';
import { createAuth } from './auth.js';
import { RoomsManager } from './game/RoomsManager.js';
import { initRapier } from './game/world.js';
import { CompaniesService } from './companies.js';
import { GAME_MODES, GAME_VERSION, PROFESSIONS, levelFromXp, rankForLevel } from '../shared/catalog.js';
import { listMaps } from '../shared/maps.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
const indexHtml = path.join(distDir, 'index.html');

export async function startServer(options = {}) {
  const config = { ...baseConfig, ...(options.config || {}) };
  const ownedPool = !options.pool;
  const pool = options.pool || createPool({ databaseUrl: config.databaseUrl, databaseSsl: config.databaseSsl });
  const { serveStatic = true, port = config.port, host = '0.0.0.0', retryDb = true, migrate = true } = options;

  if (retryDb) await waitForDatabase(pool, { attempts: options.dbAttempts ?? 8, delayMs: options.dbDelayMs ?? 2000 });
  if (migrate) await runMigrations(pool);
  // Physik-Engine (Rapier/WASM) einmalig laden, bevor die erste Runde gestartet wird.
  await initRapier();

  const repo = new PlayerRepository(pool);
  const profiles = new ProfileService(repo, { autosaveMs: options.autosaveMs ?? config.autosaveMs });
  profiles.startAutosave();
  const companies = new CompaniesService(pool, profiles);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(compression());
  app.use(express.json({ limit: config.maxHttpBody }));
  app.use((err, req, res, next) => {
    if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
      return res.status(400).json({ error: 'Ungültige Anfrage (JSON zu groß oder fehlerhaft).', code: 'BAD_REQUEST' });
    }
    return next(err);
  });

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 120_000,
    serveClient: false,
  });

  const manager = new RoomsManager(io, {
    profiles,
    companies,
    maxRooms: config.maxRooms,
    reconnectGraceMs: config.reconnectGraceMs,
    hostGraceMs: config.hostGraceMs,
  });

  const onlineSockets = new Map(); // playerId -> Set<socketId>
  function updateOnlineCount() {
    manager.setOnlineCount(onlineSockets.size);
  }

  // --------------------------------------------------------------- HTTP-Routen

  app.get('/healthz', async (req, res) => {
    try {
      await Promise.race([
        pool.query('SELECT 1'),
        new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), 4000)),
      ]);
      res.status(200).json({ ok: true, version: GAME_VERSION, db: 'ok', rooms: manager.rooms.size, online: onlineSockets.size, uptime: Math.round(process.uptime()) });
    } catch (err) {
      res.status(503).json({ ok: false, version: GAME_VERSION, db: 'error', error: explainDbError(err) });
    }
  });

  app.get('/api/status', async (req, res) => {
    let db = 'ok';
    let dbError = null;
    try {
      await Promise.race([
        pool.query('SELECT 1'),
        new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), 4000)),
      ]);
    } catch (err) {
      db = 'error';
      dbError = explainDbError(err);
    }
    res.status(db === 'ok' ? 200 : 503).json({
      ok: db === 'ok', version: GAME_VERSION, db, dbError,
      rooms: manager.publicList(), online: onlineSockets.size, maxPlayers: 32,
      perf: manager.perfSnapshot(),
      supportedPlayersNote: '32 ist das Architekturlimit; geprüfte Lastwerte stehen in PERFORMANCE_REPORT.md.',
    });
  });

  const auth = createAuth({ pool, profiles, repo, config });

  // --------------------------------------------------------------- V2-API (Firmen, Berufe, Bestenlisten, Karten)

  function apiAuth(req, res, next) {
    auth.attachSession(req, res, () => auth.requireAuth(req, res, next));
  }

  async function sendApi(res, fn) {
    try {
      const result = await fn();
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error || 'Anfrage fehlgeschlagen.' });
      const { ok, status, ...rest } = result;
      return res.status(status || 200).json({ ok: true, ...rest });
    } catch (err) {
      console.error('[API V2] Fehler:', err?.message || err);
      return res.status(500).json({ error: 'Interner Serverfehler. Bitte versuche es erneut.', code: 'INTERNAL_ERROR' });
    }
  }

  app.get('/api/maps', (req, res) => {
    res.json({ ok: true, maps: listMaps(), modes: GAME_MODES, professions: PROFESSIONS });
  });

  app.post('/api/profession', apiAuth, (req, res) => {
    const result = profiles.setActiveProfession(req.player.id, String(req.body?.profession || ''));
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    profiles.flush(req.player.id).catch((err) => console.error('[Spielstand] Beruf speichern:', explainDbError(err)));
    return res.json({ ok: true, profession: result.profession, profile: profiles.publicProfile(req.player) });
  });

  const company = (fn) => (req, res) => sendApi(res, () => fn(req));
  app.get('/api/companies', apiAuth, company(async (req) => ({ ok: true, ...(await companies.getForPlayer(req.player.id)) })));
  app.post('/api/companies/create', apiAuth, company((req) => companies.create(req.player.id, req.body || {})));
  app.post('/api/companies/update', apiAuth, company((req) => companies.updateSettings(req.player.id, req.body || {})));
  app.post('/api/companies/invite', apiAuth, company((req) => companies.invite(req.player.id, String(req.body?.username || ''))));
  app.post('/api/companies/invite/respond', apiAuth, company((req) => companies.respondInvite(req.player.id, req.body?.inviteId, !!req.body?.accept)));
  app.post('/api/companies/invite/cancel', apiAuth, company((req) => companies.cancelInvite(req.player.id, req.body?.inviteId)));
  app.post('/api/companies/role', apiAuth, company((req) => companies.setRole(req.player.id, String(req.body?.playerId || ''), String(req.body?.role || ''))));
  app.post('/api/companies/kick', apiAuth, company((req) => companies.kick(req.player.id, String(req.body?.playerId || ''))));
  app.post('/api/companies/leave', apiAuth, company((req) => companies.leave(req.player.id)));
  app.post('/api/companies/dissolve', apiAuth, company((req) => companies.dissolve(req.player.id)));

  app.get('/api/leaderboards', auth.attachSession, async (req, res) => {
    try {
      const [byOrders, byXp, byMoney, comps] = await Promise.all([
        pool.query('SELECT username, xp, money, completed_orders, stats FROM players ORDER BY completed_orders DESC, xp DESC LIMIT 15'),
        pool.query('SELECT username, xp, money, completed_orders, stats FROM players ORDER BY xp DESC LIMIT 10'),
        pool.query('SELECT username, xp, money, completed_orders, stats FROM players ORDER BY money DESC LIMIT 10'),
        companies.leaderboard(10),
      ]);
      const mapPlayer = (r, i) => {
        const lvl = levelFromXp(Number(r.xp) || 0);
        return {
          rank: i + 1, username: r.username, level: lvl.level, rankName: rankForLevel(lvl.level).name,
          xp: Number(r.xp) || 0, money: Number(r.money) || 0, completedOrders: Number(r.completed_orders) || 0,
          packagesDelivered: Number(r.stats?.packagesDelivered) || 0,
        };
      };
      res.json({
        ok: true,
        players: {
          orders: byOrders.rows.map(mapPlayer),
          xp: byXp.rows.map(mapPlayer),
          money: byMoney.rows.map(mapPlayer),
        },
        companies: comps,
        updatedAt: Date.now(),
      });
    } catch (err) {
      console.error('[Bestenliste] Fehler:', explainDbError(err));
      res.status(503).json({ error: 'Bestenlisten sind gerade nicht erreichbar.' });
    }
  });

  app.use('/api', auth.attachSession, auth.router);

  // Statische Client-Dateien
  if (serveStatic) {
    app.use(express.static(distDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', 'public, max-age=300');
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io') || req.path === '/healthz') return next();
      if (!req.accepts('html')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml, (err) => {
        if (err) {
          res.status(503).type('text/plain; charset=utf-8').send(
            'Disaster Company 3D: Der Client wurde noch nicht gebaut.\nBitte im Projektordner "npm run build" ausführen und den Server neu starten.',
          );
        }
      });
    });
  }

  // 404 für unbekannte API-Pfade und sonstige Anfragen
  app.use((req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Nicht gefunden.', code: 'NOT_FOUND' });
    res.status(404).type('text/plain; charset=utf-8').send('Nicht gefunden.');
  });
  // Zentraler Fehlerhandler
  app.use((err, req, res, next) => {
    console.error('[HTTP] Unerwarteter Fehler:', err?.message || err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: 'Interner Serverfehler. Bitte versuche es erneut.', code: 'INTERNAL_ERROR' });
  });

  // --------------------------------------------------------------- Socket.IO

  io.use(async (socket, next) => {
    try {
      const player = await auth.authenticateSocket(socket);
      if (!player) return next(new Error('Nicht angemeldet. Bitte melde dich zuerst an.'));
      socket.data.player = player;
      return next();
    } catch (err) {
      console.error('[Socket] Authentifizierung fehlgeschlagen:', explainDbError(err));
      return next(new Error('Anmeldung konnte nicht geprüft werden. Bitte versuche es erneut.'));
    }
  });

  function getSocketPlayer(socket) {
    return socket.data.player;
  }

  function currentRoomAndMember(socket) {
    const player = getSocketPlayer(socket);
    const room = manager.getRoomForPlayer(player.id);
    if (!room) return { room: null, member: null, player };
    const member = room.memberForSocket(player.id, socket.id);
    return { room, member, player };
  }

  // Nachrichtenraten pro Socket begrenzen (Schutz vor Überlast und versehentlichen Floods).
  function allowRate(socket, bucket, max, windowMs = 1000) {
    if (!socket.data.rates) socket.data.rates = new Map();
    const now = Date.now();
    let rec = socket.data.rates.get(bucket);
    if (!rec || now - rec.start >= windowMs) { rec = { start: now, count: 0 }; socket.data.rates.set(bucket, rec); }
    rec.count += 1;
    return rec.count <= max;
  }

  function safeOn(socket, event, handler) {
    socket.on(event, async (payload, maybeCb) => {
      const cb = typeof maybeCb === 'function' ? maybeCb : (typeof payload === 'function' ? payload : null);
      const data = typeof payload === 'function' ? undefined : payload;
      if (!allowRate(socket, 'events', 40)) {
        if (cb) { try { cb({ ok: false, error: 'Zu viele Anfragen. Bitte kurz warten.' }); } catch { /* egal */ } }
        return;
      }
      try {
        const result = await handler(data, cb);
        if (cb && result !== undefined) cb(result);
      } catch (err) {
        console.error(`[Socket] Fehler bei "${event}":`, err?.message || err);
        if (cb) { try { cb({ ok: false, error: 'Serverfehler bei dieser Aktion. Bitte versuche es erneut.' }); } catch { /* egal */ } }
        else socket.emit('game:notice', { text: 'Serverfehler bei dieser Aktion.', level: 'error', ts: Date.now() });
      }
    });
  }

  io.on('connection', (socket) => {
    const player = getSocketPlayer(socket);
    if (!player) { socket.disconnect(true); return; }
    player.connected = true;

    // Online-Liste
    let set = onlineSockets.get(player.id);
    if (!set) { set = new Set(); onlineSockets.set(player.id, set); }
    set.add(socket.id);
    updateOnlineCount();

    socket.join('lobby');
    manager.sendLobbyTo(socket);

    // Automatische Wiederverbindung in den letzten Raum
    try {
      const rejoined = manager.handleSocketConnect(socket, player);
      if (rejoined) socket.emit('game:notice', { text: 'Verbindung wiederhergestellt. Willkommen zurück!', level: 'success', ts: Date.now() });
    } catch (err) {
      console.error('[Socket] Wiederverbindung fehlgeschlagen:', err?.message || err);
    }

    safeOn(socket, 'lobby:list', () => { manager.sendLobbyTo(socket); return undefined; });

    safeOn(socket, 'room:create', (payload) => {
      const p = getSocketPlayer(socket);
      return manager.createRoom(p, payload, socket);
    });

    safeOn(socket, 'room:join', (payload) => {
      const p = getSocketPlayer(socket);
      return manager.joinRoom(p, payload?.code, socket);
    });

    safeOn(socket, 'room:leave', () => {
      const p = getSocketPlayer(socket);
      return manager.leaveRoom(p, socket);
    });

    safeOn(socket, 'room:state:request', () => {
      const { room, member } = currentRoomAndMember(socket);
      if (room && member) socket.emit('room:state', room.roomState(member.id));
      return undefined;
    });

    safeOn(socket, 'room:updateSettings', (payload) => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.updateSettings(member, payload);
    });

    safeOn(socket, 'room:start', () => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.startGame(member);
    });

    safeOn(socket, 'room:returnToLobby', () => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.returnToLobby(member);
    });

    safeOn(socket, 'room:kick', (payload) => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.kick(member, String(payload?.playerId || ''));
    });

    safeOn(socket, 'room:triggerEvent', (payload) => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.triggerEventByHost(member, payload?.type || null);
    });

    safeOn(socket, 'room:voteMap', (payload) => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.voteMap(member, payload?.mapId);
    });

    safeOn(socket, 'profession:set', async (payload) => {
      const { room, member, player } = currentRoomAndMember(socket);
      if (room && member) return room.changeProfession(member, String(payload?.profession || ''));
      const res = profiles.setActiveProfession(player.id, String(payload?.profession || ''));
      if (!res.ok) return { ok: false, error: res.error };
      profiles.flush(player.id).catch(() => {});
      socket.emit('profile:update', { profile: profiles.publicProfile(player) });
      return { ok: true, profession: res.profession };
    });

    socket.on('player:input', (payload) => {
      try {
        if (!allowRate(socket, 'input', 70)) return; // maximal ~60–70 Eingaben/s pro Client
        const { room, member } = currentRoomAndMember(socket);
        if (room && member) room.handleInput(member, payload);
      } catch { /* fehlerhafte Eingaben ignorieren */ }
    });

    // V3.0: Individuelle Netzwerk-Update-Rate (10/15/20 Hz) pro Spieler.
    safeOn(socket, 'player:netRate', (payload) => {
      const { member } = currentRoomAndMember(socket);
      const rate = Number(payload?.hz ?? payload?.rate);
      if (![10, 15, 20].includes(rate)) return { ok: false, error: 'Netzwerkrate muss 10, 15 oder 20 Hz sein.' };
      if (member) member.netRate = rate;
      return { ok: true, rate };
    });

    safeOn(socket, 'player:action', (payload) => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.handleAction(member, payload);
    });

    safeOn(socket, 'chat:send', (payload) => {
      const { room, member } = currentRoomAndMember(socket);
      if (!room || !member) return { ok: false, error: 'Du bist in keinem Raum.' };
      return room.handleChat(member, payload);
    });

    socket.on('ping:check', (payload, cb) => {
      const reply = { t: typeof payload?.t === 'number' ? payload.t : Date.now(), serverTime: Date.now() };
      if (typeof cb === 'function') cb(reply);
    });

    safeOn(socket, 'profile:sync', async () => {
      const p = getSocketPlayer(socket);
      await profiles.flush(p.id, { force: true });
      const latest = profiles.cache.get(p.id);
      return { ok: true, profile: latest ? profiles.publicProfile(latest) : null };
    });

    socket.on('disconnect', () => {
      try {
        manager.handleSocketDisconnect(socket, player);
      } catch (err) {
        console.error('[Socket] Fehler beim Trennen:', err?.message || err);
      }
      const s = onlineSockets.get(player.id);
      if (s) {
        s.delete(socket.id);
        if (s.size === 0) onlineSockets.delete(player.id);
      }
      updateOnlineCount();
    });
  });

  // Event-Loop-Verzögerung messen (echter Indikator für Serverüberlastung).
  let lastLagCheck = performance.now();
  const lagTimer = setInterval(() => {
    const now = performance.now();
    const drift = Math.max(0, now - lastLagCheck - 1000);
    manager.eventLoopLagMs = manager.eventLoopLagMs ? manager.eventLoopLagMs * 0.8 + drift * 0.2 : drift;
    lastLagCheck = now;
  }, 1000);
  lagTimer.unref?.();

  let stopped = false;
  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(lagTimer);
    if (manager.cleanupTimer) { clearInterval(manager.cleanupTimer); manager.cleanupTimer = null; }
    profiles.stopAutosave();
    auth.cleanup();
    manager.shutdown();
    try { await profiles.flushAll(); } catch { /* bereits geloggt */ }
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) await new Promise((resolve) => httpServer.close(() => resolve()));
    if (ownedPool) await pool.end().catch(() => {});
  }

  if (port !== null && port !== undefined) {
    await new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => resolve());
    });
  }

  return {
    app, httpServer, io, pool, repo, profiles, companies, auth, manager,
    get port() { return httpServer.address()?.port ?? port; },
    onlineSockets, stop,
  };
}

// Direkter Start (npm start / npm run dev)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  startServer().then((instance) => {
    console.log(`\nDisaster Company 3D – V${GAME_VERSION}`);
    console.log(`Server läuft auf Port ${instance.port} (${baseConfig.nodeEnv}).`);
    console.log(`Lokal öffnen: http://localhost:${instance.port}\n`);
    let closing = false;
    const shutdown = async (signal) => {
      if (closing) return;
      closing = true;
      console.log(`\n[Server] ${signal} empfangen – Spielstände werden gespeichert …`);
      try { await instance.stop(); } catch (err) { console.error('[Server] Fehler beim Beenden:', err?.message || err); }
      process.exit(0);
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  }).catch((err) => {
    console.error('\n[Server] Start fehlgeschlagen:', explainDbError(err), err?.code || '', err?.message || '');
    console.error('Bitte DATABASE_URL und die PostgreSQL-Instanz prüfen. Der Server wird beendet.');
    process.exit(1);
  });
  process.on('unhandledRejection', (err) => {
    console.error('[Server] Unbehandelte Promise-Ablehnung:', err?.message || err);
  });
  process.on('uncaughtException', (err) => {
    console.error('[Server] Unerwarteter Fehler:', err?.stack || err);
  });
}
