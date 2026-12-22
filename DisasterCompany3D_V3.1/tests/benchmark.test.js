// Disaster Company 3D – V3.0 Performance-Regressionsprüfung gegen die gespeicherten Referenzwerte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { evaluateBudgets } from '../scripts/benchmark.mjs';
import { PERFORMANCE_BUDGETS, GRAPHICS_PRESETS, FPS_LIMITS } from '../shared/catalog.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const REF = path.join(ROOT, 'benchmarks', 'v3-reference.json');

test('Benchmark-Budgetlogik: Einhaltung, Überschreitung und dokumentierte Ausnahme', () => {
  const clean = { scenarios: [{ players: 8, rxKbpsPerClient: 10, txKbpsPerClient: 1, avgSnapshotHzPerClient: 15, server: { activeProps: 40, tickMsEma: 3, physicsStepMs: 2, snapshotMsEma: 1, overloaded: false } }] };
  const ok = evaluateBudgets(clean);
  assert.equal(ok.violations.length, 0);
  assert.equal(ok.blocked, false);
  const bad = { scenarios: [{ players: 32, rxKbpsPerClient: 400, txKbpsPerClient: 40, avgSnapshotHzPerClient: 4, server: { activeProps: 400, tickMsEma: 30, physicsStepMs: 20, snapshotMsEma: 15, overloaded: false } }] };
  const fail = evaluateBudgets(bad);
  assert.ok(fail.violations.length >= 4, 'Mehrere Budgets müssen anschlagen');
  assert.equal(fail.blocked, true, 'Ohne Begründung muss der Release-Block greifen');
  const justified = evaluateBudgets(bad, PERFORMANCE_BUDGETS, 'Lasttest auf geteilter 2-Kern-VM, Referenz auf Zielhardware gültig.');
  assert.equal(justified.justified, true);
  assert.equal(justified.blocked, false, 'Begründete Ausnahme darf den Block aufheben');
});

test('Benchmark-Referenz V3.0 ist gespeichert und deckt 2/8/16/32 Spieler ab', { skip: !existsSync(REF) }, () => {
  const ref = JSON.parse(readFileSync(REF, 'utf8'));
  assert.equal(ref.label, 'v3');
  assert.ok(ref.version, 'Serverversion muss gespeichert sein');
  const players = ref.scenarios.map((s) => s.players).sort((a, b) => a - b);
  for (const n of [2, 8, 16, 32]) assert.ok(players.includes(n), `Szenario mit ${n} Spielern fehlt in benchmarks/v3-reference.json`);
  for (const s of ref.scenarios) {
    assert.ok(!s.error, `Szenario ${s.players} fehlgeschlagen: ${s.error}`);
    assert.ok(Number.isFinite(s.avgSnapshotHzPerClient) && s.avgSnapshotHzPerClient > 0);
    assert.ok(s.server && Number.isFinite(s.server.tickMsEma), 'Server-Tickzeit muss gemessen sein');
  }
});

test('Performance-Budgets sind vollständig definiert (Draw Calls, Physik, Framezeit, Netzwerk, Server)', () => {
  for (const scope of ['ultraPerformance', 'low', 'medium', 'high', 'ultra']) assert.ok(PERFORMANCE_BUDGETS.drawCalls[scope] > 0, `Draw-Call-Budget ${scope} fehlt`);
  assert.ok(PERFORMANCE_BUDGETS.drawCalls.ultraPerformance < PERFORMANCE_BUDGETS.drawCalls.low);
  for (const k of ['weakMobile', 'normal', 'desktop']) assert.ok(PERFORMANCE_BUDGETS.activePhysicsBodies[k] > 0);
  for (const k of ['weakMobile', 'laptop', 'gamingPc']) assert.ok(PERFORMANCE_BUDGETS.frameTimeMs[k] > 0);
  assert.ok(PERFORMANCE_BUDGETS.network.downKbpsPerClient > 0 && PERFORMANCE_BUDGETS.network.upKbpsPerClient > 0);
  for (const k of ['tickBudgetMs', 'physicsStepMs', 'snapshotBuildMs', 'maxRooms']) assert.ok(PERFORMANCE_BUDGETS.server[k] > 0);
  // Jedes Grafikprofil muss ein Draw-Call-Budget besitzen und FPS-Limits müssen gültig sein.
  const map = { ultra_performance: 'ultraPerformance', low: 'low', medium: 'medium', high: 'high', ultra: 'ultra' };
  for (const [preset, key] of Object.entries(map)) {
    assert.ok(GRAPHICS_PRESETS[preset], `Preset ${preset} fehlt`);
    assert.ok(PERFORMANCE_BUDGETS.drawCalls[key] > 0, `Budget für ${preset} fehlt`);
  }
  assert.deepEqual([...FPS_LIMITS], [30, 60, 90, 120, 144, 0]);
});
