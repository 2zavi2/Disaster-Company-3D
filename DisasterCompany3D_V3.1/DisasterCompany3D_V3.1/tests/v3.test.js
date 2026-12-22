// Disaster Company 3D – V3.0 Tests: Performance-Katalog, Geräteerkennung, Auto-Qualität, Chaos Shift, Auszeichnungen, Migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  GAME_VERSION, PROP_DEFS, GAME_MODES, GAME_MODE_IDS, GRAPHICS_PRESETS, GRAPHICS_PRESET_IDS,
  FPS_LIMITS, DEFAULT_GRAPHICS, DEFAULT_CONTROLS, applyGraphicsPreset, sanitizeGraphics, sanitizeControls,
  CHAOS_SHIFT_EVENTS, CHAOS_SHIFT_FREQUENCIES, CHAOS_SHIFT_INTENSITY, MAX_CONCURRENT_CHAOS_EVENTS,
  NEW_EVENT_TYPES, V3_EVENT_TYPES, ROUND_AWARDS, PERFORMANCE_BUDGETS, KEY_ACTIONS,
} from '../shared/catalog.js';
import { detectDevice, resolveGraphicsSettings, QualityController, FrameStats } from '../client/src/performance.js';

const V3_PROPS = ['inflatable_sofa', 'mega_ball', 'bounce_ball', 'shopping_cart', 'toy_car', 'rolling_bin', 'confetti_cannon', 'trampoline', 'magnet_platform', 'giant_plush'];

test('V3-Katalog: Version 3.1.0 (Basis V3.0) und 10 neue interaktive Gegenstände', () => {
  assert.equal(GAME_VERSION, '3.1.0');
  for (const id of V3_PROPS) {
    const d = PROP_DEFS[id];
    assert.ok(d, `Gegenstand ${id} fehlt`);
    assert.ok(d.name && d.mass > 0, `${id}: Name/Masse fehlt`);
    assert.ok(d.shape === 'box' || d.shape === 'cylinder', `${id}: Kollisionsform fehlt`);
  }
});

test('V3-Katalog: Chaos Shift mit 12 Ereignissen und Host-Reglern', () => {
  assert.ok(GAME_MODE_IDS.includes('chaos_shift'));
  const mode = GAME_MODES.find((m) => m.id === 'chaos_shift');
  assert.ok(mode && mode.name.includes('Chaos Shift') && mode.rules.length >= 3);
  assert.equal(CHAOS_SHIFT_EVENTS.length, 12);
  assert.equal(new Set(CHAOS_SHIFT_EVENTS).size, 12);
  // Werte sind Abstände in Millisekunden: kleiner = häufiger.
  assert.ok(CHAOS_SHIFT_FREQUENCIES.low > CHAOS_SHIFT_FREQUENCIES.normal);
  assert.ok(CHAOS_SHIFT_FREQUENCIES.normal > CHAOS_SHIFT_FREQUENCIES.high);
  assert.ok(CHAOS_SHIFT_FREQUENCIES.high > CHAOS_SHIFT_FREQUENCIES.chaos);
  assert.ok(CHAOS_SHIFT_INTENSITY.low.strengthMult < CHAOS_SHIFT_INTENSITY.high.strengthMult);
  assert.equal(MAX_CONCURRENT_CHAOS_EVENTS, 3);
  // Die 8 neuen V3-Ereignisse sind Teil der 12 Chaos-Shift-Ereignisse.
  assert.equal(V3_EVENT_TYPES.length, 8);
  for (const t of V3_EVENT_TYPES) assert.ok(CHAOS_SHIFT_EVENTS.includes(t), `${t} fehlt in Chaos Shift`);
  assert.ok(NEW_EVENT_TYPES.length >= 15);
});

test('V3-Katalog: 6 Grafikprofile, FPS-Limits und Sanitize-Schutz', () => {
  assert.deepEqual([...GRAPHICS_PRESET_IDS], ['ultra_performance', 'low', 'medium', 'high', 'ultra', 'auto']);
  assert.deepEqual([...FPS_LIMITS], [30, 60, 90, 120, 144, 0]);
  for (const id of GRAPHICS_PRESET_IDS) {
    const p = GRAPHICS_PRESETS[id];
    assert.ok(p && p.label, `Preset ${id} unvollständig`);
    assert.ok(Number.isFinite(p.renderScale) || p.renderScale === 'auto');
  }
  // Ultra Performance muss deutlich günstiger sein als Ultra.
  assert.ok(Number(GRAPHICS_PRESETS.ultra_performance.renderScale) < Number(GRAPHICS_PRESETS.ultra.renderScale));
  assert.ok(GRAPHICS_PRESETS.ultra_performance.particles === 'low');
  assert.ok(GRAPHICS_PRESETS.ultra.shadows === true);
  const preset = applyGraphicsPreset({}, 'low');
  assert.equal(preset.preset, 'low');
  assert.equal(preset.reflections, false);
  assert.equal(preset.antialiasing, false);
  assert.equal(preset.fpsLimit, 60);
  const g = sanitizeGraphics({ preset: 'high', fpsLimit: 9999, resolutionScale: 9, viewDistance: -5, particles: 'mega', networkRate: 777, shadowQuality: 'quatsch', modelDetail: 99 });
  assert.ok(FPS_LIMITS.includes(g.fpsLimit));
  assert.ok(g.resolutionScale === 'auto' || (g.resolutionScale >= 0.5 && g.resolutionScale <= 1));
  assert.ok(g.viewDistance >= 35 && g.viewDistance <= 240);
  assert.ok(['low', 'medium', 'high'].includes(g.particles));
  assert.ok([10, 15, 20].includes(g.networkRate));
  assert.ok(['auto', 'off', 'low', 'medium', 'high', 'ultra'].includes(g.shadowQuality));
  assert.ok(g.modelDetail === 'auto' || (g.modelDetail >= 0 && g.modelDetail <= 3));
  assert.equal(g.autoOptimize, true);
  assert.equal(DEFAULT_GRAPHICS.showDebug, false);
});

test('V3-Steuerung: neue Regler für Kamera, Gamepad und Touch werden sicher gespeichert', () => {
  const c = sanitizeControls({ invertX: true, invertY: true, cameraDistance: 99, gamepadDeadzone: 0, touchScale: 9, sensitivity: 0.001, sabotageMenu: 'KeyY' });
  assert.equal(c.invertX, true);
  assert.equal(c.invertY, true);
  assert.ok(c.cameraDistance >= 0.6 && c.cameraDistance <= 1.6);
  assert.ok(c.gamepadDeadzone >= 0.04 && c.gamepadDeadzone <= 0.35);
  assert.ok(c.touchScale >= 0.7 && c.touchScale <= 1.4);
  assert.ok(c.sensitivity >= 0.2 && c.sensitivity <= 3);
  assert.equal(c.sabotageMenu, 'KeyY', 'Sabotage-Menü muss umbelegbar sein');
  assert.ok(DEFAULT_CONTROLS.sabotageMenu);
  assert.ok(KEY_ACTIONS.some((a) => a.id === 'sabotageMenu'), 'Sabotage-Menü fehlt in KEY_ACTIONS');
});

test('V3-Rundenauswertung: 7 Auszeichnungen und messbare Performance-Budgets', () => {
  assert.equal(ROUND_AWARDS.length, 7);
  const ids = ROUND_AWARDS.map((a) => a.id).sort();
  assert.deepEqual(ids, ['box_master', 'chaos_king', 'employee_month', 'forklift_pro', 'office_acrobat', 'ragdoll_champion', 'team_player']);
  for (const a of ROUND_AWARDS) assert.ok(a.name && a.icon && a.desc);
  assert.ok(PERFORMANCE_BUDGETS.drawCalls.ultraPerformance < PERFORMANCE_BUDGETS.drawCalls.high);
  assert.ok(PERFORMANCE_BUDGETS.activePhysicsBodies.weakMobile < PERFORMANCE_BUDGETS.activePhysicsBodies.desktop);
  assert.ok(PERFORMANCE_BUDGETS.server.tickBudgetMs > 0);
});

test('V3-Geräteerkennung liefert sichere Werte auch ohne Browser', () => {
  const d = detectDevice();
  assert.ok(d && d.id && d.label && d.preset && d.targetFps > 0);
  const low = resolveGraphicsSettings({ preset: 'low', shadowQuality: 'low' }, d);
  assert.equal(low.quality, 'low');
  assert.ok(low.renderScale <= 0.8);
  assert.equal(low.shadows, true);
  assert.equal(low.shadowQuality, 'low');
  const lowAuto = resolveGraphicsSettings({ preset: 'low' }, d);
  assert.equal(lowAuto.shadows, false, 'Niedrig ohne explizite Schattenqualität spart Schatten');
  const perfPreset = resolveGraphicsSettings({ preset: 'ultra_performance' }, d);
  assert.equal(perfPreset.shadows, false);
  assert.ok(perfPreset.renderScale <= 0.5);
  const auto = resolveGraphicsSettings({ ...DEFAULT_GRAPHICS, preset: 'auto' }, d);
  assert.ok(auto.renderScale >= 0.5 && auto.renderScale <= 1);
  assert.ok(auto.fpsLimit === 60 || FPS_LIMITS.includes(auto.fpsLimit));
});

test('V3-Auto-Qualität: Hysterese senkt nach Unterlast, bremst aber Flackern', () => {
  const device = { ...detectDevice(), preset: 'gaming_pc', targetFps: 60, touch: false };
  const resolved = resolveGraphicsSettings({ ...DEFAULT_GRAPHICS, preset: 'high', resolutionScale: 'auto', autoOptimize: true, fpsLimit: 60 }, device);
  const events = [];
  const qc = new QualityController(resolved, { onChange: (cfg, info) => events.push({ info, cfg }) });
  let t = 0;
  // 6 Sekunden bei 20 FPS (50 ms Frames) → automatische Senkung.
  for (let i = 0; i < 120; i++) { t += 50; qc.sample(50, t, 60); }
  assert.ok(events.length >= 1, 'Unterlast muss eine Qualitätssenkung auslösen');
  assert.equal(events[0].info.direction, 'down');
  const levelAfterDown = qc.cfg.renderScale;
  // Danach 4 Sekunden stabile 60 FPS: innerhalb der 6,5-s-Sperre darf nichts passieren.
  const nAfterDown = events.length;
  for (let i = 0; i < 240; i++) { t += 16.7; qc.sample(16.7, t, 60); }
  assert.equal(events.length, nAfterDown, 'Kein sofortiges Hochschalten (Anti-Flackern)');
  // Nach weiteren 10 Sekunden stabiler Leistung darf schrittweise angehoben werden.
  for (let i = 0; i < 600; i++) { t += 16.7; qc.sample(16.7, t, 60); }
  assert.ok(events.length > nAfterDown, 'Stabile Leistung soll Qualität wieder anheben');
  assert.ok(qc.cfg.renderScale >= levelAfterDown);
  // Deaktivierte Auto-Optimierung ändert nichts.
  const locked = new QualityController({ ...resolved, autoOptimize: false }, {});
  let lockedChanges = 0; locked.onChange = () => { lockedChanges++; };
  for (let i = 0, tt = 0; i < 120; i++) { tt += 60; locked.sample(60, tt, 60); }
  assert.equal(lockedChanges, 0);
});

test('V3-FrameStats misst FPS, Durchschnitt, 1%-Low und Framezeit aus echten Werten', () => {
  const fs = new FrameStats(200);
  let t = 0;
  for (let i = 0; i < 200; i++) { t += 10; fs.push(10, t); }
  fs.recompute();
  assert.equal(Math.round(fs.avgFps), 100);
  assert.equal(Math.round(fs.onePercentLow), 100);
  assert.ok(Math.abs(fs.frameMs - 10) < 0.01);
  // Ein einzelner sehr langsamer Frame senkt die 1%-Low deutlich, nicht aber den Durchschnitt auf 10 FPS.
  const fs2 = new FrameStats(100);
  t = 0;
  for (let i = 0; i < 99; i++) { t += 10; fs2.push(10, t); }
  t += 200; fs2.push(200, t);
  fs2.recompute();
  assert.ok(fs2.onePercentLow <= 6, `1%-Low zu hoch: ${fs2.onePercentLow}`);
  assert.ok(fs2.avgFps > 50);
  assert.ok(fs2.frameMsPeak === 200);
});

test('V3-Migration 003 ist rein additiv und erhält bestehende Spalten', async () => {
  const sql = await readFile(path.resolve(import.meta.dirname, '..', 'migrations', '003_v3_performance_chaos.sql'), 'utf8');
  assert.match(sql, /ALTER TABLE players ADD COLUMN IF NOT EXISTS round_history JSONB[^;]*DEFAULT '\[\]'/);
  assert.match(sql, /ALTER TABLE players ADD COLUMN IF NOT EXISTS best_round JSONB[^;]*DEFAULT '\{\}'/);
  assert.doesNotMatch(sql, /DROP\s+(TABLE|COLUMN)|TRUNCATE|DELETE\s+FROM/i);
});
