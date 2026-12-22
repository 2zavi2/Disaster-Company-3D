#!/usr/bin/env node
// Disaster Company 3D – reproduzierbarer Belastungs-Benchmark (Server/Netzwerk/Physik), ab V3.0.
// Misst simulierte Clients (2/8/16/32) gegen einen laufenden Server und vergleicht mit Referenzwerten.
// HINWEIS: Dieses Skript misst Server- und Netzwerklast. Client-FPS/Draw Calls werden im Browser
// über den F3-Live-Monitor bzw. das Benchmark-Overlay gemessen (siehe PERFORMANCE_REPORT.md).
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import { PERFORMANCE_BUDGETS } from '../shared/catalog.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const args = { url: process.env.BENCH_URL || 'http://127.0.0.1:3002', players: '2,8,16,32', seconds: 8, out: 'benchmarks/v3-reference.json', compare: '', gate: false, justify: '', map: 'logistics', mode: 'chaos_shift', hz: 20, label: 'v3', room: 'auto' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') args.url = argv[++i];
    else if (a === '--players') args.players = argv[++i];
    else if (a === '--seconds') args.seconds = Number(argv[++i]) || 8;
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--compare') args.compare = argv[++i];
    else if (a === '--label') args.label = argv[++i];
    else if (a === '--mode') args.mode = argv[++i];
    else if (a === '--map') args.map = argv[++i];
    else if (a === '--hz') args.hz = Number(argv[++i]) || 20;
    else if (a === '--gate') args.gate = true;
    else if (a === '--justify') args.justify = argv[++i];
  }
  return args;
}

const approxBytes = (v) => { try { return typeof v === 'string' ? v.length : JSON.stringify(v).length; } catch { return 0; } };
const percentile = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))]; };
const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

async function login(base, username) {
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
  if (!res.ok) throw new Error(`Login ${username} fehlgeschlagen: HTTP ${res.status}`);
  const setCookies = res.headers.getSetCookie?.() || [res.headers.get('set-cookie')].filter(Boolean);
  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
  const data = await res.json();
  return { cookie, profile: data.profile, name: username };
}

function connectSocket(base, who) {
  return new Promise((resolve, reject) => {
    const socket = io(base, { transports: ['websocket'], extraHeaders: { Cookie: who.cookie }, reconnection: false, timeout: 10000, forceNew: true });
    const timer = setTimeout(() => { try { socket.close(); } catch { /* egal */ } reject(new Error(`Socket-Timeout ${who.name}`)); }, 12000);
    socket.once('connect', () => { clearTimeout(timer); resolve(socket); });
    socket.once('connect_error', (e) => { clearTimeout(timer); reject(e); });
  });
}

const ack = (socket, ev, payload = {}, ms = 8000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`Ack-Timeout ${ev}`)), ms);
  socket.emit(ev, payload, (res) => { clearTimeout(t); resolve(res); });
});

async function getStatus(base, cookie) {
  try {
    const res = await fetch(`${base}/api/status`, { headers: { Cookie: cookie || '' } });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

async function measurePing(socket) {
  const t0 = performance.now();
  try {
    await new Promise((resolve, reject) => {
      socket.timeout(3000).emit('ping:check', { t: Date.now() }, (err) => (err ? reject(err) : resolve()));
    });
    return performance.now() - t0;
  } catch { return null; }
}

/** Bewertet Messwerte gegen die dokumentierten Budgets (nur anwendbare Server-/Netzwerte). */
export function evaluateBudgets(report, budgets = PERFORMANCE_BUDGETS, justification = '') {
  const violations = [];
  const b = budgets;
  const add = (metric, value, limit, note) => { if (Number.isFinite(value) && Number.isFinite(limit) && value > limit) violations.push({ metric, value: round(value, 2), limit, note }); };
  for (const s of report.scenarios || []) {
    // Netzwerk: Empfangsrate pro Client gegen Budget (JSON-Nutzlast, ohne Transport-Overhead).
    add(`players=${s.players}:rxKbpsPerClient`, s.rxKbpsPerClient, b.network.downKbpsPerClient * 1.25, 'Netzwerk-Downlink pro Client');
    add(`players=${s.players}:txKbpsPerClient`, s.txKbpsPerClient, b.network.upKbpsPerClient * 1.5, 'Netzwerk-Uplink pro Client');
    add(`players=${s.players}:activeProps`, s.server?.activeProps, b.activePhysicsBodies.desktop * 1.25, 'Aktive Physikobjekte');
    add(`players=${s.players}:serverTickMs`, s.server?.tickMsEma, b.server.tickBudgetMs * 1.25, 'Server-Tick-Budget');
    add(`players=${s.players}:physicsStepMs`, s.server?.physicsStepMs, b.server.physicsStepMs * 1.25, 'Physik-Schritt-Budget');
    add(`players=${s.players}:snapshotMs`, s.server?.snapshotMsEma, b.server.snapshotBuildMs * 1.25, 'Snapshot-Bau-Budget');
    if (s.avgSnapshotHzPerClient != null) {
      // Unterlast darf die Netzrate sinken, aber nicht unter die Mindestrate fallen (außer Server klar überlastet).
      if (s.avgSnapshotHzPerClient < b.network.snapshotHz.min * 0.75 && !s.server?.overloaded) {
        violations.push({ metric: `players=${s.players}:avgSnapshotHzPerClient`, value: round(s.avgSnapshotHzPerClient, 2), limit: b.network.snapshotHz.min * 0.75, note: 'Snapshotrate unter Minimum ohne Überlast' });
      }
    }
  }
  // Client-/Render-Budgets, falls ein Browser-Report beiliegt.
  if (report.render) {
    for (const r of report.render.scenarios || []) {
      add(`render:${r.name}:drawCalls`, r.drawCalls, b.drawCalls[r.preset] || b.drawCalls.high, 'Draw-Call-Budget');
      if (r.avgFps != null && r.targetFps != null) add(`render:${r.name}:avgFps`, r.targetFps * 0.78, r.avgFps, 'FPS unter 78 % des Ziels');
    }
  }
  const justified = !!(justification && justification.trim().length >= 12);
  return { violations, blocked: violations.length > 0 && !justified, justified, justification: justified ? justification.trim() : '' };
}

async function runScenario(base, args, n, stamp) {
  const statusBefore = await getStatus(base);
  const clients = [];
  for (let i = 0; i < n; i++) {
    const who = await login(base, `Bench${stamp}${i}`);
    const socket = await connectSocket(base, who);
    clients.push({ who, socket, snapshots: 0, snapBytes: 0, fx: 0, fxBytes: 0, orderEvents: 0, pings: [], rxTotal: 0, txTotal: 0, connected: true, firstSnapAt: 0, lastSnapAt: 0 });
  }
  const owner = clients[0];
  const created = await ack(owner.socket, 'room:create', { name: `Bench ${n} ${stamp}`, maxPlayers: 32, isPrivate: false, allowLateJoin: false, eventFrequency: 'normal', mode: args.mode, mapId: args.map, chaosFrequency: 'normal', chaosIntensity: 'normal', maxChaosEvents: 3, networkRate: 15 });
  if (!created?.ok) throw new Error(`Raum konnte nicht erstellt werden: ${JSON.stringify(created)}`);
  const code = created.room.code;
  const joinPromises = [];
  for (let i = 1; i < n; i++) joinPromises.push(ack(clients[i].socket, 'room:join', { code }));
  const joined = await Promise.all(joinPromises);
  if (joined.some((r) => !r?.ok)) throw new Error(`Beitritt fehlgeschlagen: ${JSON.stringify(joined.find((r) => !r?.ok))}`);
  // Listener NACH dem Beitritt: nur Spielverkehr zählen.
  for (const c of clients) {
    c.socket.onAny((ev, payload) => {
      const bytes = approxBytes(payload) + ev.length + 12;
      c.rxTotal += bytes;
      if (ev === 'world:snapshot') {
        c.snapshots += 1; c.snapBytes += bytes;
        const t = Date.now(); if (!c.firstSnapAt) c.firstSnapAt = t; c.lastSnapAt = t;
        c.lastPerf = payload?.perf || c.lastPerf || null;
        c.lastSnap = payload;
      } else if (ev === 'world:fx') { c.fx += 1; c.fxBytes += bytes; }
      else if (ev === 'order:new' || ev === 'order:update' || ev === 'order:result') c.orderEvents += 1;
    });
  }
  const started = await ack(owner.socket, 'room:start', {});
  if (!started?.ok) throw new Error(`Runde konnte nicht starten: ${JSON.stringify(started)}`);
  // Auf ersten Snapshot warten (Weltinitialisierung abschließen).
  const waitStart = Date.now();
  while (Date.now() - waitStart < 8000 && clients.some((c) => c.snapshots === 0)) await sleep(50);
  await sleep(600);
  const t0 = performance.now();
  const intervalMs = Math.max(20, Math.round(1000 / args.hz));
  let seq = 0;
  const inputTimer = setInterval(() => {
    seq++;
    const phase = seq * 0.11;
    const payload = { seq, moveX: Math.sin(phase) * 0.6, moveZ: 0.65, yaw: phase % 6.28, lookYaw: 0, pitch: 0, jump: false, sprint: false, throttle: 0, steer: 0, brake: false, forkUp: false, forkDown: false, tilt: false };
    for (const c of clients) {
      if (!c.socket.connected) continue;
      c.txTotal += approxBytes(payload) + 20;
      c.socket.volatile.emit('player:input', payload);
    }
  }, intervalMs);
  const pingTimer = setInterval(() => {
    for (const c of clients) c.socket.connected && measurePing(c.socket).then((p) => { if (p != null) c.pings.push(p); });
  }, 1000);
  for (const c of clients) measurePing(c.socket).then((p) => { if (p != null) c.pings.push(p); });
  await sleep(args.seconds * 1000);
  clearInterval(inputTimer); clearInterval(pingTimer);
  const elapsed = (performance.now() - t0) / 1000;
  const statusAfter = await getStatus(base, owner.who.cookie);
  // Raum verlassen + Sockets schließen (Bereinigung durch Server testen).
  try { await ack(owner.socket, 'room:leave', {}, 3000); } catch { /* egal */ }
  for (const c of clients) { try { c.socket.removeAllListeners(); c.socket.close(); } catch { /* egal */ } }
  await sleep(250);

  const totalSnaps = clients.reduce((a, c) => a + c.snapshots, 0);
  const totalBytes = clients.reduce((a, c) => a + c.snapBytes, 0);
  const fxTotal = clients.reduce((a, c) => a + c.fx, 0);
  const pings = clients.flatMap((c) => c.pings);
  const p95 = percentile(pings, 0.95), p50 = percentile(pings, 0.5);
  const jitter = pings.length > 1 ? pings.slice(1).reduce((a, p, i) => a + Math.abs(p - pings[i]), 0) / (pings.length - 1) : 0;
  const perf = statusAfter?.perf || null;
  const firstLastPerf = clients.map((c) => c.lastPerf).find(Boolean) || null;
  const lastSnap = owner.lastSnap || null;
  return {
    players: n, simulatedClients: clients.length, connectedAll: clients.every((c) => c.connected), roomCode: code, mapId: lastSnap?.mapId || args.map || null, mode: args.mode,
    durationSec: round(elapsed, 2), inputHz: args.hz,
    snapshotsPerClient: round(totalSnaps / Math.max(1, n), 1),
    avgSnapshotHzPerClient: round(totalSnaps / Math.max(1, n) / Math.max(0.1, elapsed), 2),
    rxKbpsPerClient: round((totalBytes * 8 / 1000) / Math.max(1, n) / Math.max(0.1, elapsed), 2),
    txKbpsPerClient: round((clients.reduce((a, c) => a + c.txTotal, 0) * 8 / 1000) / Math.max(1, n) / Math.max(0.1, elapsed), 2),
    fxEventsPerClient: round(fxTotal / Math.max(1, n), 1),
    pingP50Ms: round(p50, 1), pingP95Ms: round(p95, 1), pingJitterMs: round(jitter, 2),
    server: {
      version: statusAfter?.version || null,
      tickMsEma: perf?.tickMsEma ?? perf?.avgTickMs ?? null, tickMsPeak: perf?.tickMsPeak ?? perf?.peakTickMs ?? null,
      physicsStepMs: firstLastPerf?.serverTickMs ?? lastSnap?.perf?.serverTickMs ?? null,
      snapshotMsEma: perf?.snapshotMsEma ?? perf?.avgSnapshotMs ?? null, overloaded: lastSnap?.perf?.overloaded ?? perf?.overloaded ?? null,
      activeProps: lastSnap?.perf?.activeProps ?? perf?.activeProps ?? null, propCount: lastSnap?.perf?.propCount ?? null,
      heapMb: lastSnap?.perf?.heapMb ?? perf?.rssMb ?? null, eventLoopLagMs: statusAfter?.eventLoopLagMs ?? perf?.eventLoopLagMs ?? perf?.eventLoopMs ?? null,
      rooms: perf?.rooms ?? null, snapshotsBuilt: perf?.snapshotsBuilt ?? null,
    },
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const base = args.url.replace(/\/$/, '');
  const status = await getStatus(base);
  if (!status) { console.error(`[Benchmark] Server unter ${base} nicht erreichbar.`); process.exit(2); }
  const stamp = Date.now().toString(36).slice(-5);
  const counts = args.players.split(',').map((s) => Math.max(2, Math.min(32, parseInt(s, 10) || 2)));
  console.log(`[Benchmark] Server V${status.version} unter ${base} · Spielerzahlen: ${counts.join(', ')} · ${args.seconds}s je Szenario`);
  const scenarios = [];
  for (const n of counts) {
    process.stdout.write(`[Benchmark] ${n} simulierte Clients … `);
    try {
      const s = await runScenario(base, args, n, `${stamp}${n}`);
      scenarios.push(s);
      console.log(`OK · Snapshots ${s.avgSnapshotHzPerClient}/s/Client · RX ${s.rxKbpsPerClient} kbit/s · Ping p95 ${s.pingP95Ms ?? '–'} ms · Tick ${round(s.server.tickMsEma, 2) ?? '–'} ms · Props ${s.server.activeProps ?? '–'}`);
    } catch (err) {
      console.log(`FEHLER: ${err.message}`);
      scenarios.push({ players: n, error: err.message });
    }
  }
  const report = {
    generatedAt: new Date().toISOString(), label: args.label, serverUrl: base, version: status.version || null,
    note: 'Server-/Netzwerk-Benchmark mit simulierten Socket.IO-Clients. Client-FPS und Draw Calls werden nicht in Node gemessen; siehe PERFORMANCE_REPORT.md.',
    env: { node: process.version, platform: process.platform, arch: process.arch, cpus: (await import('node:os')).cpus().length, totalMemMb: Math.round((await import('node:os')).totalmem() / 1048576), serverPerf: status.perf || null },
    budgets: PERFORMANCE_BUDGETS, scenarios,
  };
  const budgetCheck = evaluateBudgets(report, PERFORMANCE_BUDGETS, args.justify);
  report.budgetCheck = budgetCheck;
  const outPath = path.isAbsolute(args.out) ? args.out : path.join(ROOT, args.out);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`[Benchmark] Bericht gespeichert: ${path.relative(ROOT, outPath)}`);
  if (budgetCheck.violations.length) {
    console.log(`[Benchmark] Budget-Hinweise (${budgetCheck.violations.length}):`);
    for (const v of budgetCheck.violations) console.log(`  - ${v.metric}: ${v.value} > ${v.limit} (${v.note})`);
    if (budgetCheck.justified) console.log(`[Benchmark] Dokumentierte Begründung: ${budgetCheck.justification}`);
  } else console.log('[Benchmark] Alle anwendbaren Budgets eingehalten.');
  if (args.compare) {
    const cmpPath = path.isAbsolute(args.compare) ? args.compare : path.join(ROOT, args.compare);
    if (existsSync(cmpPath)) {
      const old = JSON.parse(readFileSync(cmpPath, 'utf8'));
      const diff = scenarios.map((s) => {
        const o = (old.scenarios || []).find((x) => x.players === s.players);
        return { players: s.players, rxDeltaPct: o && o.rxKbpsPerClient ? round(((s.rxKbpsPerClient - o.rxKbpsPerClient) / o.rxKbpsPerClient) * 100, 1) : null, tickDeltaMs: o?.server?.tickMsEma != null && s.server?.tickMsEma != null ? round(s.server.tickMsEma - o.server.tickMsEma, 2) : null, oldTick: o?.server?.tickMsEma ?? null, newTick: s.server?.tickMsEma ?? null };
      });
      report.compare = { against: path.relative(ROOT, cmpPath), label: old.label || null, diff };
      writeFileSync(outPath, JSON.stringify(report, null, 2));
      console.log('[Benchmark] Vergleich:', JSON.stringify(diff));
    } else console.log(`[Benchmark] Vergleichsdatei ${args.compare} nicht gefunden.`);
  }
  if (args.gate && budgetCheck.blocked) {
    console.error('[Benchmark] Release-Block: Budgets deutlich überschritten. Mit --justify "Begründung" dokumentieren oder optimieren.');
    process.exit(1);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().catch((err) => { console.error('[Benchmark] Abbruch:', err); process.exit(1); });
