// Disaster Company 3D – HTTP-API und Socket.IO-Client.
import { io } from 'socket.io-client';

export class ApiError extends Error {
  constructor(message, { code = 'ERROR', status = 0, needsPin = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.needsPin = needsPin;
  }
}

export async function api(path, { method = 'GET', body = undefined, timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    let data = null;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) {
      throw new ApiError(data?.error || `Anfrage fehlgeschlagen (${res.status}).`, {
        code: data?.code || 'HTTP_ERROR', status: res.status, needsPin: !!data?.needsPin,
      });
    }
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.name === 'AbortError') throw new ApiError('Der Server antwortet nicht. Bitte prüfe deine Verbindung.', { code: 'TIMEOUT' });
    throw new ApiError('Keine Verbindung zum Server. Bitte prüfe deine Internetverbindung.', { code: 'NETWORK' });
  } finally {
    clearTimeout(timer);
  }
}

export class NetClient {
  constructor() {
    this.socket = null;
    this.pingMs = 0;
    this.connected = false;
    this.handlers = new Map();
    this.pingTimer = null;
    this.statusListeners = new Set();
    this.jitterMs = 0;
    this.reconnects = 0;
    this.lastDisconnect = '';
    this.hadConnected = false;
    this.txSamples = [];
    this.rxSamples = [];
    this._approxBytes = (v) => {
      if (v === undefined || v === null) return 0;
      try { return typeof v === 'string' ? v.length : JSON.stringify(v).length; } catch { return 0; }
    };
    this._pushSample = (list, bytes) => {
      const now = performance.now();
      list.push({ t: now, b: bytes });
      while (list.length && now - list[0].t > 2000) list.shift();
    };
  }

  /** Gemessene Netzwerkkennzahlen (Bytes/s = geschätzte Nutzlast inkl. JSON-Größe, nicht Wire-Overhead). */
  netStats() {
    const sum = (list) => {
      const now = performance.now();
      let total = 0;
      for (const s of list) if (now - s.t <= 1000) total += s.b;
      return Math.round(total);
    };
    return {
      connected: this.connected, pingMs: Math.round(this.pingMs || 0), jitterMs: Math.round(this.jitterMs * 10) / 10,
      txBps: sum(this.txSamples), rxBps: sum(this.rxSamples), reconnects: this.reconnects, lastDisconnect: this.lastDisconnect,
    };
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
    return () => this.handlers.get(event)?.delete(fn);
  }

  _dispatch(event, ...args) {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(...args); } catch (err) { console.error(`[Net] Handler für ${event}:`, err); }
    }
  }

  connect() {
    if (this.socket) return this.socket;
    const socket = io({
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 700,
      reconnectionDelayMax: 4000,
      timeout: 12000,
    });
    this.socket = socket;
    const forward = ['lobby:list', 'room:state', 'room:kicked', 'room:closed', 'room:event', 'room:env', 'chat:message',
      'game:init', 'game:started', 'game:returnedToLobby', 'game:notice', 'world:snapshot', 'world:fx',
      'order:new', 'order:update', 'order:result', 'server:shutdown', 'profile:update', 'round:ended'];
    for (const ev of forward) if (ev !== 'world:snapshot') socket.on(ev, (data) => this._dispatch(ev, data));
    socket.onAny((event, ...args) => {
      if (event === 'world:snapshot') return; // wird unten separat gezählt
      this._pushSample(this.rxSamples, this._approxBytes(args));
    });
    socket.on('world:snapshot', (snap) => {
      this._pushSample(this.rxSamples, this._approxBytes(snap));
      this._dispatch('world:snapshot', snap);
    });
    socket.on('connect', () => {
      if (this.hadConnected) this.reconnects += 1;
      this.hadConnected = true;
      this.connected = true;
      this._notifyStatus();
      this._startPing();
    });
    socket.on('disconnect', (reason) => {
      this.connected = false;
      this.lastDisconnect = String(reason || '');
      this._notifyStatus(reason);
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    });
    socket.on('connect_error', (err) => {
      this.connected = false;
      this._notifyStatus(err?.message || 'Verbindung fehlgeschlagen');
      this._dispatch('connect_error', err);
    });
    return socket;
  }

  _notifyStatus(detail = '') {
    for (const fn of [...this.statusListeners]) {
      try { fn({ connected: this.connected, ping: this.pingMs, detail }); } catch { /* egal */ }
    }
  }

  _startPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    const check = async () => {
      try { await this.measurePing(); } catch { /* egal */ }
    };
    check();
    this.pingTimer = setInterval(check, 2000);
  }

  measurePing() {
    if (!this.socket?.connected) return Promise.reject(new Error('Nicht verbunden'));
    return new Promise((resolve, reject) => {
      const sent = performance.now();
      this.socket.timeout(2500).emit('ping:check', { t: sent }, (err, reply) => {
        if (err) return reject(err);
        const rtt = Math.max(1, Math.round(performance.now() - sent));
        if (this.pingMs > 0) {
          const diff = Math.abs(rtt - this.pingMs);
          this.jitterMs = this.jitterMs ? this.jitterMs * 0.75 + diff * 0.25 : diff;
        }
        this.pingMs = rtt;
        resolve(rtt);
        void reply;
      });
    });
  }

  /** Socket-Ereignis mit Bestätigung (Promise). */
  emitAck(event, payload = {}, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      if (!this.socket?.connected) return reject(new ApiError('Nicht mit dem Server verbunden.', { code: 'OFFLINE' }));
      this._pushSample(this.txSamples, this._approxBytes(payload) + event.length + 12);
      this.socket.timeout(timeoutMs).emit(event, payload, (err, reply) => {
        if (err) return reject(new ApiError('Der Server hat nicht rechtzeitig geantwortet.', { code: 'TIMEOUT' }));
        resolve(reply);
      });
    });
  }

  emit(event, payload) {
    if (this.socket?.connected) {
      this._pushSample(this.txSamples, this._approxBytes(payload) + event.length + 12);
      this.socket.emit(event, payload);
    }
  }

  close() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    if (this.socket) { this.socket.removeAllListeners(); this.socket.disconnect(); this.socket = null; }
    this.connected = false;
  }
}
