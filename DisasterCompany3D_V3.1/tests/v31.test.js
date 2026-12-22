// Disaster Company 3D – V3.1 Tests: Aufgaben-Zentrale, Auftrags-Editor, Grafik-Check, Barrierefreiheit, Migration 004.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  GAME_VERSION, DEFAULT_GRAPHICS, DEFAULT_CONTROLS, DEFAULT_STATS, KEY_ACTIONS, ORDER_TYPES, GRAPHICS_PRESETS,
  applyGraphicsPreset, sanitizeGraphics, sanitizeControls, COLOR_BLIND_MODES,
} from '../shared/catalog.js';
import {
  DAILY_TASK_COUNT, WEEKLY_TASK_COUNT, DAILY_TASK_POOL, WEEKLY_TASK_POOL, CAREER_MILESTONES,
  dayKey, weekKey, msUntilNextDay, msUntilNextWeek, getDailyTasks, getWeeklyTasks, sanitizeTasksState,
  getTaskBoard, taskBoardForClient, findTaskInBoard, claimTaskInBoard,
} from '../shared/tasks.js';
import { MAX_ORDER_CHAIN, sanitizeOrderChain, encodeOrderChain, decodeOrderChain, chainForPool, describeOrderChain } from '../shared/orderChain.js';
import { ProfileService } from '../server/profiles.js';
import { resolveGraphicsSettings, recommendGraphicsFromMeasurement, QualityController } from '../client/src/performance.js';
import { listMaps, getLayout } from '../shared/maps.js';
import { initRapier, World } from '../server/game/world.js';
import { generateOrder } from '../server/game/orders.js';
import { Room } from '../server/game/Room.js';

test('V3.1-Katalog: Version 3.1.0, Foto-Taste und Barrierefreiheits-Optionen', () => {
  assert.equal(GAME_VERSION, '3.1.0');
  assert.ok(KEY_ACTIONS.some((a) => a.id === 'fotoMode'), 'Foto-Modus-Taste fehlt');
  assert.equal(DEFAULT_CONTROLS.fotoMode, 'KeyP');
  const c = sanitizeControls({ fotoMode: 'KeyH' });
  assert.equal(c.fotoMode, 'KeyH');
  assert.ok(!('fotoMode' in DEFAULT_GRAPHICS));
  assert.deepEqual([...COLOR_BLIND_MODES], ['off', 'deuteranopia', 'protanopia', 'tritanopia']);
  const g = sanitizeGraphics({ colorBlind: 'deuteranopia', reducedMotion: true, largeText: true });
  assert.equal(g.colorBlind, 'deuteranopia');
  assert.equal(g.reducedMotion, true);
  assert.equal(g.largeText, true);
  const bad = sanitizeGraphics({ colorBlind: 'regenbogen', reducedMotion: 'ja', largeText: 1 });
  assert.equal(bad.colorBlind, 'off');
  assert.equal(bad.reducedMotion, false);
  assert.equal(bad.largeText, false);
  // Presets bleiben kompatibel (gleiche Schlüsselanzahl wie zuvor).
  for (const id of ['ultra_performance', 'low', 'medium', 'high', 'ultra', 'auto']) assert.ok(GRAPHICS_PRESETS[id], `Preset ${id} fehlt`);
  const preset = applyGraphicsPreset({ reducedMotion: true, colorBlind: 'tritanopia' }, 'medium');
  assert.equal(preset.preset, 'medium');
  assert.equal(preset.reducedMotion, true);
  assert.equal(preset.colorBlind, 'tritanopia');
});

test('V3.1-Aufgaben: feste Auswahl pro Tag/Woche und gültige Definitionen', () => {
  const key = '2026-12-22';
  const daily = getDailyTasks(key);
  assert.equal(daily.length, DAILY_TASK_COUNT);
  assert.equal(new Set(daily.map((t) => t.id)).size, DAILY_TASK_COUNT);
  assert.deepEqual(getDailyTasks(key).map((t) => t.id), daily.map((t) => t.id), 'Tagesauswahl muss deterministisch sein');
  const weekly = getWeeklyTasks('2026-W52');
  assert.equal(weekly.length, WEEKLY_TASK_COUNT);
  assert.equal(new Set(weekly.map((t) => t.id)).size, WEEKLY_TASK_COUNT);
  assert.deepEqual(getWeeklyTasks('2026-W52').map((t) => t.id), weekly.map((t) => t.id), 'Wochenauswahl muss deterministisch sein');
  // Über ein ganzes Jahr müssen alle Aufgaben-Vorlagen vorkommen und alle Statistiken existieren.
  const seenDaily = new Set();
  for (let i = 0; i < 366; i++) for (const t of getDailyTasks(dayKey(Date.UTC(2026, 0, 1) + i * 86400000))) seenDaily.add(t.id);
  assert.equal(seenDaily.size, DAILY_TASK_POOL.length, 'Nicht alle Tagesaufgaben werden verwendet');
  const seenWeekly = new Set();
  for (let i = 0; i < 80; i++) for (const t of getWeeklyTasks(weekKey(Date.UTC(2026, 0, 1) + i * 7 * 86400000))) seenWeekly.add(t.id);
  assert.equal(seenWeekly.size, WEEKLY_TASK_POOL.length, 'Nicht alle Wochenaufgaben werden verwendet');
  for (const t of [...DAILY_TASK_POOL, ...WEEKLY_TASK_POOL, ...CAREER_MILESTONES]) {
    assert.ok(t.id && t.icon && t.title && t.desc, `${t.id}: unvollständig`);
    assert.ok(t.stat in DEFAULT_STATS, `${t.id}: unbekannte Statistik ${t.stat}`);
    assert.ok(t.goal >= 1, `${t.id}: Ziel ungültig`);
    assert.ok(t.reward.money > 0 && t.reward.xp > 0, `${t.id}: Belohnung ungültig`);
  }
  assert.equal(CAREER_MILESTONES.length, 10);
  assert.equal(new Set(CAREER_MILESTONES.map((m) => m.id)).size, 10);
  // Schlüssel und Zeiträume
  const t = Date.UTC(2026, 11, 22, 12, 0, 0); // Dienstag
  assert.equal(dayKey(t), '2026-12-22');
  assert.equal(weekKey(t), '2026-W52');
  assert.ok(msUntilNextDay(t) === 12 * 3600 * 1000);
  assert.equal(msUntilNextWeek(t), 5.5 * 86400000);
  assert.ok(msUntilNextDay(t) > 0 && msUntilNextWeek(t) > 0);
});

test('V3.1-Aufgaben: Fortschritt, Einlösen, Tages-/Wochenwechsel ohne Kreislauf', () => {
  const t0 = Date.UTC(2026, 11, 22, 12, 0, 0);
  const stats = { ...DEFAULT_STATS, ordersCompleted: 12, packagesDelivered: 80, moneyEarned: 5000 };
  // Zustand bereinigen: Müll wird ignoriert.
  const clean = sanitizeTasksState({ daily: { key: 'x', baseline: { ordersCompleted: 'viel', quatsch: 5 }, claimed: ['ok_id', 42] }, weekly: null, career: { claimed: ['career_first_order'] } });
  assert.deepEqual(clean.daily.baseline, {});
  assert.deepEqual(clean.daily.claimed, ['ok_id']);
  assert.deepEqual(clean.career.claimed, ['career_first_order']);

  const board0 = getTaskBoard({ stats, tasksState: {}, now: t0 });
  assert.equal(board0.daily.tasks.length, DAILY_TASK_COUNT);
  assert.equal(board0.weekly.tasks.length, WEEKLY_TASK_COUNT);
  assert.equal(board0.career.milestones.length, 10);
  assert.ok(board0.daily.tasks.every((x) => x.progress === 0 && !x.done && !x.claimable), 'Neue Aufgaben starten bei 0');
  // Karriere-Meilensteine nutzen Lebenszeit-Werte (12 Aufträge → erste 2 Meilensteine erfüllt).
  const firstOrder = board0.career.milestones.find((m) => m.id === 'career_first_order');
  assert.ok(firstOrder && firstOrder.done && firstOrder.claimable);
  assert.equal(board0.career.claimedCount, 0);

  // Tagesaufgabe: Statistik um das Ziel erhöhen → erfüllt → einlösbar → einlösen.
  const task = board0.daily.tasks[0];
  const stats2 = { ...stats, [task.stat]: (stats[task.stat] || 0) + task.goal };
  const board1 = getTaskBoard({ stats: stats2, tasksState: board0.state, now: t0 + 60_000 });
  const done = board1.daily.tasks.find((x) => x.id === task.id);
  assert.ok(done.done && done.claimable && done.progress === task.goal);
  assert.ok(!taskBoardForClient(board1).state, 'Client-Ansicht darf keine internen Zustände enthalten');
  const claim = claimTaskInBoard(board1, 'daily', task.id);
  assert.equal(claim.ok, true);
  assert.deepEqual(claim.reward, task.reward);
  assert.equal(board1.state.daily.claimed.includes(task.id), true);
  assert.equal(findTaskInBoard(board1, 'daily', task.id).task.claimed, true);
  // Zweites Einlösen wird abgewiesen.
  const dup = claimTaskInBoard(board1, 'daily', task.id);
  assert.equal(dup.ok, false);
  assert.equal(dup.status, 409);
  // Nicht erfüllte Aufgabe wird abgewiesen.
  const other = board1.daily.tasks.find((x) => x.id !== task.id && !x.done);
  if (other) assert.equal(claimTaskInBoard(board1, 'daily', other.id).ok, false);
  assert.equal(claimTaskInBoard(board1, 'daily', 'gibt_es_nicht').ok, false);

  // Nächster Tag: neuer Schlüssel, Fortschritt startet bei 0, Einlösungen werden zurückgesetzt.
  const boardNext = getTaskBoard({ stats: stats2, tasksState: board1.state, now: t0 + 86400000 });
  assert.notEqual(boardNext.daily.key, board0.daily.key);
  assert.ok(boardNext.daily.tasks.every((x) => x.progress === 0 && !x.claimed));
  // Karriere-Einlösungen bleiben erhalten.
  assert.equal(boardNext.career.milestones.find((m) => m.id === 'career_first_order').done, true);
  // Woche: nach 7 Tagen neuer Schlüssel, Meilensteine bleiben.
  const boardWeek = getTaskBoard({ stats: stats2, tasksState: board1.state, now: t0 + 7 * 86400000 });
  assert.notEqual(boardWeek.weekly.key, board0.weekly.key);
  assert.ok(boardWeek.weekly.tasks.every((x) => x.progress === 0 && !x.claimed));
});

test('V3.1-Aufgaben: Profil speichert und vergibt Belohnungen genau einmal', async () => {
  const saves = [];
  const repo = {
    async savePlayer(p, { rewards }) { saves.push({ money: p.money, xp: p.xp, tasks: JSON.parse(JSON.stringify(p.tasks)), rewards: rewards.length }); return { version: (p.version || 0) + 1 }; },
    async findById() { return null; },
  };
  const svc = new ProfileService(repo);
  const now = Date.now();
  const daily = getDailyTasks(dayKey(now));
  const task = daily[0];
  const p = {
    id: 'p-tasks', username: 'AufgabenTester', usernameKey: 'aufgabentester', pinHash: null,
    money: 50, xp: 0, level: 1, rank: 'Praktikant',
    unlockedItems: [], customization: {}, completedOrders: 0, playtimeSeconds: 0,
    stats: { ...DEFAULT_STATS, [task.stat]: 500 }, controls: { ...DEFAULT_CONTROLS }, graphics: {}, audio: {}, tasks: {},
    version: 0, rev: 0, savedRev: 0, createdAt: new Date(), updatedAt: new Date(),
  };
  svc.cache.set(p.id, p);
  const before = svc.publicProfile(p);
  assert.equal(before.tasks.daily.tasks.find((x) => x.id === task.id).progress, 0);
  assert.ok(p.tasks.daily.key === dayKey(now), 'Basislinie wird beim ersten Abruf gesetzt');

  // Ziel noch nicht erreicht → Einlösen wird abgelehnt.
  const early = svc.claimTask(p.id, 'daily', task.id, now);
  assert.equal(early.ok, false);
  assert.equal(p.money, 50);

  // Fortschritt erhöhen (nur die Statistik der Aufgabe) → einlösbar.
  p.stats[task.stat] = 500 + task.goal;
  const res = svc.claimTask(p.id, 'daily', task.id, now);
  assert.equal(res.ok, true);
  assert.equal(p.money, 50 + task.reward.money, 'Belohnung wird gutgeschrieben');
  assert.equal(p.xp, task.reward.xp, 'XP-Belohnung wird gutgeschrieben');
  await res.flushPromise;
  assert.equal(saves.length, 1);
  assert.equal(p.stats.moneyEarned, 0, 'Aufgabenbelohnung zählt nicht als Auftragsumsatz');
  assert.equal(p.stats.xpEarned, 0, 'Aufgabenbelohnung zählt nicht als Auftrags-XP');
  assert.equal(p.completedOrders, 0);

  // Doppeltes Einlösen: abgewiesen, kein weiteres Geld/XP.
  const dup = svc.claimTask(p.id, 'daily', task.id, now);
  assert.equal(dup.ok, false);
  assert.equal(dup.status, 409);
  assert.equal(p.money, 50 + task.reward.money);

  // Karriere-Meilenstein (1 Auftrag) einlösen.
  p.stats.ordersCompleted = 1;
  const career = svc.publicProfile(p).tasks.career.milestones.find((m) => m.id === 'career_first_order');
  assert.ok(career && career.claimable);
  const cres = svc.claimTask(p.id, 'career', 'career_first_order', now);
  assert.equal(cres.ok, true);
  assert.equal(p.money, 50 + task.reward.money + CAREER_MILESTONES[0].reward.money);

  // Unbekannte Aufgabe/Kind werden sicher abgewiesen.
  assert.equal(svc.claimTask(p.id, 'daily', 'quatsch').ok, false);
  assert.equal(svc.claimTask(p.id, 'monatlich', task.id).ok, false);
  assert.equal(svc.claimTask('gibt-es-nicht', 'daily', task.id).ok, false);
  // Öffentliches Profil enthält das Aufgaben-Board für die Oberfläche.
  const pub = svc.publicProfile(p);
  assert.ok(pub.tasks.daily.tasks.length === DAILY_TASK_COUNT && pub.tasks.weekly.tasks.length === WEEKLY_TASK_COUNT);
  assert.equal(pub.tasks.career.claimedCount, 1);
});

test('V3.1-Auftrags-Editor: Kette bereinigen, Code teilen und einlesen', () => {
  assert.equal(MAX_ORDER_CHAIN, 5);
  assert.deepEqual(sanitizeOrderChain(['sort_packages', 'sort_packages', 'quatsch', 'load_van']), ['sort_packages', 'load_van']);
  assert.deepEqual(sanitizeOrderChain([1, null, undefined]), []);
  assert.equal(sanitizeOrderChain(['sort_packages', 'load_van', 'cleanup', 'timed_rush', 'crane_lift', 'team_lift']).length, 5);
  const code = encodeOrderChain(['sort_packages', 'load_van', 'crane_lift']);
  assert.equal(code, 'DCK1-sort_packages.load_van.crane_lift');
  const decoded = decodeOrderChain(code);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.chain, ['sort_packages', 'load_van', 'crane_lift']);
  assert.equal(encodeOrderChain([]), '');
  for (const bad of ['', '   ', 'sort_packages.load_van', 'DCK1-', 'DCK1-quatsch', 'DCK1-sort_packages.sort_packages', 'DCK1-sort_packages.load_van.cleanup.timed_rush.crane_lift.team_lift', 'x'.repeat(300)]) {
    assert.equal(decodeOrderChain(bad).ok, false, ` ungültiger Code wurde akzeptiert: ${bad.slice(0, 30)}`);
  }
  assert.deepEqual(chainForPool(['sort_packages', 'ship_unload'], ['sort_packages', 'load_van']), ['sort_packages']);
  assert.deepEqual(describeOrderChain(['sort_packages', 'load_van']).map((x) => x.id), ['sort_packages', 'load_van']);
  for (const m of listMaps()) {
    assert.ok(Array.isArray(m.orderTypes) && m.orderTypes.length > 0, `${m.id}: Auftragstypen fehlen`);
    assert.ok(m.orderTypes.every((t) => ORDER_TYPES.includes(t)));
  }
});

test('V3.1-Auftrags-Editor: Room validiert den Plan, generateOrder folgt der Reihenfolge', async () => {
  const io = { to: () => ({ emit() {} }) };
  const manager = { broadcastLobby() {} };
  const room = new Room(io, {
    manager, profiles: {}, code: 'TST01', name: 'Test', hostId: 'h1', maxPlayers: 8,
    mode: 'teamwork', mapId: 'logistics', roundSeconds: 600,
  });
  assert.deepEqual(room.settings.orderChain, []);
  assert.equal(room.updateSettings({ id: 'other' }, { orderChain: ['sort_packages'] }).ok, false, 'Nur Host darf ändern');
  assert.equal(room.updateSettings({ id: 'h1' }, { orderChain: ['sort_packages', 'load_van'] }).ok, true);
  assert.deepEqual(room.settings.orderChain, ['sort_packages', 'load_van']);
  assert.equal(room.updateSettings({ id: 'h1' }, { orderChain: ['quatsch'] }).ok, false);
  assert.equal(room.updateSettings({ id: 'h1' }, { orderChain: 'sort_packages' }).ok, false);
  assert.equal(room.updateSettings({ id: 'h1' }, { orderChain: ['sort_packages', 'load_van', 'cleanup', 'timed_rush', 'crane_lift', 'team_lift'] }).ok, false);
  assert.equal(room.updateSettings({ id: 'h1' }, { orderChain: [] }).ok, true);
  assert.deepEqual(room.settings.orderChain, []);

  await initRapier();
  const profiles = { addStat() {}, applyOrderReward() { return { ok: true }; } };
  const stub = {
    code: 'CHAIN', players: new Map(),
    settings: { mode: 'teamwork', orderChain: ['sort_packages', 'load_van'], sabotageMethods: {}, eventFrequency: 'normal', roundSeconds: 600, scoreLimit: 10 },
    notify() {}, broadcast() {}, noteContribution() {}, companies: null, profiles,
    orderTypeCycle: [], lastOrderType: null,
  };
  const world = new World(stub, { mapId: 'logistics', profiles });
  stub.world = world;
  try {
    const types = [];
    for (let round = 1; round <= 4; round++) {
      const order = generateOrder(stub, round);
      types.push(order.type);
      assert.ok(order.title && order.reward.money > 0 && order.items.length >= 1, `Auftrag ${order.type} unvollständig`);
      for (const p of [...world.props.values()]) if (p.orderId === order.id) world.removeProp?.(p.id, { silent: true });
    }
    assert.deepEqual(types, ['sort_packages', 'load_van', 'sort_packages', 'load_van']);
    assert.equal(stub.orderTypeCycle.length, 0, 'Eigener Plan verbraucht keinen Zufallszyklus');
    // Nicht passende Typen (andere Karte) werden ignoriert → Zufall.
    stub.settings.orderChain = ['ship_unload'];
    stub.orderTypeCycle = [];
    const randomOrder = generateOrder(stub, 5);
    assert.ok(getLayout('logistics').orderPool.includes(randomOrder.type));
    assert.ok(randomOrder.type !== 'ship_unload', 'Nicht verfügbare Auftragstypen werden nicht verwendet');
  } finally {
    try { world.dispose?.(); } catch { /* egal */ }
  }
});

test('V3.1-Grafik: PC-Test empfiehlt ein passendes Profil und „Weniger Bewegung“ spart Partikel', () => {
  const d = { id: 'gaming_pc', preset: 'high', targetFps: 60, touch: false };
  assert.equal(recommendGraphicsFromMeasurement({ fpsAvg: 200, onePercentLow: 150 }, d).preset, 'ultra');
  assert.equal(recommendGraphicsFromMeasurement({ fpsAvg: 100, onePercentLow: 70 }, d).preset, 'high');
  assert.equal(recommendGraphicsFromMeasurement({ fpsAvg: 65, onePercentLow: 45 }, d).preset, 'medium');
  assert.equal(recommendGraphicsFromMeasurement({ fpsAvg: 40, onePercentLow: 25 }, d).preset, 'low');
  assert.equal(recommendGraphicsFromMeasurement({ fpsAvg: 12, onePercentLow: 6 }, d).preset, 'ultra_performance');
  const rec = recommendGraphicsFromMeasurement({ fpsAvg: 65, onePercentLow: 45 }, d);
  assert.equal(rec.label, GRAPHICS_PRESETS.medium.label);
  assert.ok(rec.reason && rec.fpsAvg === 65 && rec.onePercentLow === 45);
  // Sicherheitsfaktor: knapp unter der Schwelle fällt die Empfehlung konservativer aus.
  assert.notEqual(recommendGraphicsFromMeasurement({ fpsAvg: 84, onePercentLow: 60 }, d).preset, 'high');

  const normal = resolveGraphicsSettings({ ...DEFAULT_GRAPHICS, preset: 'high', resolutionScale: 'auto' }, d);
  const calm = resolveGraphicsSettings({ ...DEFAULT_GRAPHICS, preset: 'high', resolutionScale: 'auto', reducedMotion: true }, d);
  assert.ok(calm.particleCount < normal.particleCount, 'Weniger Bewegung muss das Partikelbudget senken');
  assert.equal(calm.reducedMotion, true);
  assert.ok(calm.particleCount >= 60);
  const g = resolveGraphicsSettings({ ...DEFAULT_GRAPHICS, preset: 'medium', colorBlind: 'protanopia', largeText: true }, d);
  assert.equal(g.colorBlind, 'protanopia');
  assert.equal(g.largeText, true);
});

test('V3.1-Grafik: Auto-Optimierung hat eine Notfall-Stufe bis Pixelverhältnis 75 %', () => {
  const device = { ...resolveGraphicsSettings({ preset: 'low' }, { touch: false, preset: 'low', targetFps: 60 }).device, preset: 'low', targetFps: 60, touch: false };
  const resolved = resolveGraphicsSettings({ ...DEFAULT_GRAPHICS, preset: 'low', autoOptimize: true, fpsLimit: 60 }, device);
  const qc = new QualityController(resolved, {});
  let t = 0;
  for (let i = 0; i < 2600; i++) { t += 45; qc.sample(45, t, 60); } // ~117 s bei 22 FPS
  assert.ok(qc.cfg.renderScale <= 0.5, `Auflösung wurde nicht gesenkt: ${qc.cfg.renderScale}`);
  assert.equal(qc.cfg.modelDetail, 0, 'Detailstufe muss im Notfall auf minimal sinken');
  assert.ok((qc.cfg.basePR || 1) <= 0.76, `Pixelverhältnis wurde nicht gesenkt: ${qc.cfg.basePR}`);
  assert.ok(qc.changes.length <= 12 && qc.changes.length >= 4);
});

test('V3.1-Eingabe: InputManager liefert P als Flanke – auch bei kurzem Tipp, Regler-Fokus und für Touch-Fahrzeugtasten', async () => {
  const listeners = {};
  const makeEl = (extra = {}) => {
    const handlers = {};
    return {
      handlers,
      style: {},
      dataset: {},
      addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      setPointerCapture() {},
      contains() { return false; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
      ...extra,
    };
  };
  const canvas = makeEl();
  const touchButtons = ['forkUp', 'forkDown', 'tilt'].map((action) => makeEl({ dataset: { touchAction: action } }));
  const doc = {
    activeElement: null,
    body: { classList: { contains: () => false } },
    pointerLockElement: null,
    getElementById: () => null,
    querySelectorAll: (sel) => (sel === '[data-touch-action]' ? touchButtons : []),
  };
  const win = { addEventListener(type, fn) { (listeners[type] ||= []).push(fn); } };
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  globalThis.window = win;
  globalThis.document = doc;
  try {
    const { InputManager } = await import('../client/src/input.js');
    const inp = new InputManager(canvas, { ...DEFAULT_CONTROLS, fotoMode: 'KeyP' });
    inp.setEnabled(true);
    const fire = (type, ev = {}) => {
      const e = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...ev };
      for (const fn of listeners[type] || []) fn(e);
      return e;
    };
    const tap = (code) => { const e = fire('keydown', { code, repeat: false }); fire('keyup', { code }); return e; };

    // 1) Kurzer Tipp zwischen zwei Frames geht nicht verloren und löst nur einmal aus.
    tap('KeyP');
    inp.update(0.016);
    assert.equal(inp.wasPressed('fotoMode'), true, 'P muss auch bei sehr kurzem Tipp ankommen');
    inp.update(0.016);
    assert.equal(inp.wasPressed('fotoMode'), false, 'P darf nur einmal pro Druck auslösen');

    // 2) Fokus auf einem Foto-Regler (range) blockiert P und Escape nicht.
    doc.activeElement = { tagName: 'INPUT', type: 'range', isContentEditable: false };
    tap('KeyP');
    inp.update(0.016);
    assert.equal(inp.wasPressed('fotoMode'), true, 'P muss nach Regler-Bedienung funktionieren');
    tap('Escape');
    inp.update(0.016);
    assert.equal(inp.wasPressed('pause'), true, 'Escape muss nach Regler-Bedienung funktionieren');
    // Pfeiltasten müssen auf einem Regler das Bedienelement steuern und nicht die Kamera drehen oder blockiert werden.
    const yawBefore = inp.yaw;
    const arrowEv = fire('keydown', { code: 'ArrowRight', repeat: false });
    inp.update(0.016);
    fire('keyup', { code: 'ArrowRight' });
    assert.equal(arrowEv.defaultPrevented, false, 'Pfeiltasten auf einem Regler dürfen nicht blockiert werden');
    assert.equal(inp.yaw, yawBefore, 'Pfeiltasten auf einem Regler dürfen die Kamera nicht drehen');

    // 3) Echte Textfelder (Chat, Suche) bleiben geschützt.
    doc.activeElement = { tagName: 'INPUT', type: 'text', isContentEditable: false };
    tap('KeyP');
    inp.update(0.016);
    assert.equal(inp.wasPressed('fotoMode'), false, 'Tippen in Textfeldern darf keine Aktionen auslösen');
    doc.activeElement = null;

    // 4) Touch-Tasten „Gabel ▲/▼“ und „Neigen“ (HTML-Namen forkUp/forkDown/tilt) steuern das Fahrzeug.
    const fireBtn = (btn, type) => { for (const fn of btn.handlers[type] || []) fn({ pointerId: 1, preventDefault() {}, stopPropagation() {} }); };
    for (const b of touchButtons) fireBtn(b, 'pointerdown');
    const frame = inp.update(0.016);
    assert.equal(frame.forkUp, true, 'Touch „Gabel ▲“ muss forkUp auslösen');
    assert.equal(frame.forkDown, true, 'Touch „Gabel ▼“ muss forkDown auslösen');
    assert.equal(frame.tilt, true, 'Touch „Neigen“ muss tilt auslösen');
    for (const b of touchButtons) fireBtn(b, 'pointerup');
    const frameUp = inp.update(0.016);
    assert.equal(frameUp.forkUp || frameUp.forkDown || frameUp.tilt, false, 'Loslassen muss die Fahrzeugtasten beenden');

    // 5) Jede im Spiel per wasPressed abgefragte Aktion erzeugt eine Flanke (Quellprüfung der Aktionslisten).
    const src = await readFile(path.resolve(import.meta.dirname, '..', 'client', 'src', 'input.js'), 'utf8');
    const gameSrc = await readFile(path.resolve(import.meta.dirname, '..', 'client', 'src', 'game.js'), 'utf8');
    const start = src.indexOf('const pressActions = [');
    const pressBlock = src.slice(start, src.indexOf('];', start) + 2);
    const pressed = [...gameSrc.matchAll(/wasPressed\('([a-zA-Z]+)'\)/g)].map((m) => m[1]);
    for (const id of new Set(pressed)) {
      if (id === 'mapOverview') continue; // eigene Direktabfrage der M-Taste
      assert.ok(pressBlock.includes(`'${id}'`), `wasPressed('${id}') ohne Flankenregistrierung`);
    }
  } finally {
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document; else globalThis.document = prevDocument;
  }
});

test('V3.1-Migration 004 ist rein additiv und erhält bestehende Spalten', async () => {
  const sql = await readFile(path.resolve(import.meta.dirname, '..', 'migrations', '004_v31_tasks.sql'), 'utf8');
  assert.match(sql, /ALTER TABLE players ADD COLUMN IF NOT EXISTS tasks JSONB[^;]*DEFAULT '\{\}'/);
  assert.doesNotMatch(sql, /DROP\s+(TABLE|COLUMN)|TRUNCATE|DELETE\s+FROM/i);
});
