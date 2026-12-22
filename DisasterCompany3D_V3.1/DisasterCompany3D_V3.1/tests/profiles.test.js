import test from 'node:test';
import assert from 'node:assert/strict';
import { ProfileService } from '../server/profiles.js';
import { DEFAULT_CONTROLS, DEFAULT_CUSTOMIZATION, DEFAULT_STATS, DEFAULT_UNLOCKED, totalXpForLevel } from '../shared/catalog.js';

function makePlayer(id, overrides = {}) {
  return {
    id, username: 'Tester', usernameKey: 'tester', pinHash: null,
    money: 10, xp: 0, level: 1, rank: 'Praktikant',
    unlockedItems: [...DEFAULT_UNLOCKED], customization: { ...DEFAULT_CUSTOMIZATION },
    completedOrders: 0, playtimeSeconds: 0, stats: { ...DEFAULT_STATS },
    controls: { ...DEFAULT_CONTROLS }, graphics: {}, audio: {},
    version: 0, rev: 0, savedRev: 0, createdAt: new Date(), updatedAt: new Date(),
    ...overrides,
  };
}

function makeService() {
  const calls = [];
  const repo = {
    async savePlayer(p, { rewards }) {
      calls.push({ id: p.id, rewards: [...rewards], money: p.money, xp: p.xp, completedOrders: p.completedOrders });
      return { version: (p.version || 0) + 1 };
    },
    async findById() { return null; },
  };
  return { svc: new ProfileService(repo), calls };
}

test('Auftragsbelohnung wird genau einmal verbucht und sofort gespeichert', async () => {
  const { svc, calls } = makeService();
  const p = makePlayer('p1');
  svc.cache.set('p1', p);

  const res = svc.applyOrderReward('p1', {
    orderId: 'order-1', roomCode: 'ABCDE', orderType: 'load_van', money: 145, xp: 89, contributors: 1,
    stats: { packagesDelivered: 3, ordersCompleted: 1 },
  });
  assert.equal(res.ok, true);
  assert.equal(res.levelUp, false);
  await res.flushPromise;

  assert.equal(p.money, 155);
  assert.equal(p.xp, 89);
  assert.equal(p.completedOrders, 1);
  assert.equal(p.stats.moneyEarned, 145);
  assert.equal(p.stats.xpEarned, 89);
  assert.equal(p.stats.ordersCompleted, 1);
  assert.equal(p.stats.packagesDelivered, 3);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].rewards.length, 1);
  assert.equal(calls[0].rewards[0].orderId, 'order-1');
  assert.equal(calls[0].money, 155);
  assert.equal(calls[0].xp, 89);

  // Doppelte Belohnung mit derselben Auftrags-ID wird abgewiesen.
  const dup = svc.applyOrderReward('p1', { orderId: 'order-1', roomCode: 'ABCDE', orderType: 'load_van', money: 9999, xp: 9999 });
  assert.equal(dup.ok, false);
  assert.equal(p.money, 155);
  assert.equal(p.xp, 89);
  assert.equal(calls.length, 1);

  // Ein anderer Auftrag wird normal verbucht.
  const next = svc.applyOrderReward('p1', { orderId: 'order-2', roomCode: 'ABCDE', orderType: 'cleanup', money: 60, xp: 40 });
  assert.equal(next.ok, true);
  await next.flushPromise;
  assert.equal(p.money, 215);
  assert.equal(p.xp, 129);
  assert.equal(p.completedOrders, 2);
  assert.equal(calls.length, 2);
});

test('Levelaufstieg und Rangwechsel werden korrekt erkannt', async () => {
  const { svc, calls } = makeService();
  const xpBefore = totalXpForLevel(5) - 10;
  const p = makePlayer('p2', { xp: xpBefore, level: 4, rank: 'Praktikant' });
  svc.cache.set('p2', p);

  const res = svc.applyOrderReward('p2', { orderId: 'o-level', roomCode: 'ABCDE', orderType: 'team_lift', money: 200, xp: 50, contributors: 2 });
  assert.equal(res.ok, true);
  assert.equal(res.levelUp, true);
  assert.equal(res.level, 5);
  await res.flushPromise;

  assert.equal(p.level, 5);
  assert.equal(p.rank, 'Lagerhelfer');
  assert.equal(p.stats.coopsCompleted, 1);
  assert.equal(p.money, 210);
  assert.equal(calls.length, 1);
});

test('Session-/HTTP-Abfragen überschreiben keine ungespeicherten Änderungen im Speicher', () => {
  const { svc } = makeService();
  const p = makePlayer('p4', { money: 500, xp: 300, version: 3 });
  svc.cache.set('p4', p);
  p.money = 777; p.xp = 420; p.rev += 1; // noch nicht gespeichert (dirty)
  // Simuliert attachSession / authenticateSocket: DB-Zeile mit gleicher (oder kleinerer) Version.
  const again = svc._adoptRow({ id: 'p4', username: 'Tester', usernameKey: 'tester', money: 0, xp: 0, version: 3 });
  assert.equal(again, p);
  assert.equal(again.money, 777);
  assert.equal(again.xp, 420);
  // Auch eine (theoretisch) höhere DB-Version darf lokale, noch nicht gespeicherte Änderungen nicht verwerfen.
  const again2 = svc._adoptRow({ id: 'p4', username: 'Tester', usernameKey: 'tester', money: 1, xp: 1, version: 4 });
  assert.equal(again2, p);
  assert.equal(p.money, 777);
});

test('Auftragsfehlschlag erhöht nur den Fehlschlag-Zähler', () => {
  const { svc } = makeService();
  const p = makePlayer('p3');
  svc.cache.set('p3', p);
  svc.applyOrderFailure('p3');
  svc.applyOrderFailure('p3');
  assert.equal(p.stats.ordersFailed, 2);
  assert.equal(p.money, 10);
  assert.equal(p.xp, 0);
  // Unbekannter Spieler darf keinen Fehler werfen.
  assert.doesNotThrow(() => svc.applyOrderReward('unbekannt', { orderId: 'x', money: 10, xp: 10 }));
});
