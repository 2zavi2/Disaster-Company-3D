import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONTROLS, DEFAULT_UNLOCKED, ORDER_TYPES, ORDER_TYPE_INFO, RANKS, SHOP_BY_ID, SHOP_ITEMS,
  levelFromXp, rankForLevel, sanitizeControls, sanitizeCustomization, totalXpForLevel, xpForNextLevel,
} from '../shared/catalog.js';

test('Ränge entsprechen der Vorgabe (Level 1/5/10/20/35/50)', () => {
  assert.deepEqual(
    RANKS.map((r) => [r.level, r.name]),
    [[1, 'Praktikant'], [5, 'Lagerhelfer'], [10, 'Lagermitarbeiter'], [20, 'Teamleiter'], [35, 'Lagerleiter'], [50, 'Geschäftsführer']],
  );
  assert.equal(rankForLevel(1).name, 'Praktikant');
  assert.equal(rankForLevel(4).name, 'Praktikant');
  assert.equal(rankForLevel(5).name, 'Lagerhelfer');
  assert.equal(rankForLevel(10).name, 'Lagermitarbeiter');
  assert.equal(rankForLevel(20).name, 'Teamleiter');
  assert.equal(rankForLevel(35).name, 'Lagerleiter');
  assert.equal(rankForLevel(50).name, 'Geschäftsführer');
  assert.equal(rankForLevel(99).name, 'Geschäftsführer');
});

test('Es gibt mindestens 10 Auftragstypen mit eindeutiger ID und Beschreibung', () => {
  assert.ok(ORDER_TYPES.length >= 10, `nur ${ORDER_TYPES.length} Auftragstypen`);
  assert.equal(new Set(ORDER_TYPES).size, ORDER_TYPES.length);
  for (const id of ORDER_TYPES) {
    const info = ORDER_TYPE_INFO[id];
    assert.ok(info, `Auftragstyp ${id} fehlt in ORDER_TYPE_INFO`);
    assert.ok(info.title && info.icon && info.desc, `Auftragstyp ${id} ist unvollständig`);
  }
});

test('Level- und XP-Berechnung ist konsistent', () => {
  assert.equal(levelFromXp(0).level, 1);
  for (let lvl = 1; lvl <= 60; lvl++) {
    const need = totalXpForLevel(lvl);
    assert.equal(levelFromXp(need).level, lvl, `Level ${lvl} bei ${need} XP`);
    assert.ok(xpForNextLevel(lvl) > 0);
  }
  assert.equal(levelFromXp(totalXpForLevel(5) - 1).level, 4);
});

test('Shop-Items sind eindeutig und Standard-Items sind freigeschaltet', () => {
  const ids = SHOP_ITEMS.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of DEFAULT_UNLOCKED) {
    assert.ok(SHOP_BY_ID[id], `Standard-Item ${id} existiert nicht`);
    assert.equal(SHOP_BY_ID[id].price, 0, `Standard-Item ${id} muss kostenlos sein`);
  }
  for (const item of SHOP_ITEMS) {
    assert.ok(item.category && item.name, `Item ${item.id} unvollständig`);
    assert.ok(Number.isInteger(item.price) && item.price >= 0);
  }
});

test('sanitizeControls verwirft ungültige Tastenbelegungen', () => {
  const clean = sanitizeControls({ forward: 'KeyI', jump: 'KeyJ', grab: 'Mouse0', pause: 'KeyP', sensitivity: 99, invertY: true, evil: 'alert(1)' });
  assert.equal(clean.forward, 'KeyI');
  assert.equal(clean.jump, 'KeyJ');
  assert.equal(clean.grab, 'Mouse0');
  assert.equal(clean.pause, 'KeyP');
  assert.equal(clean.sensitivity, 3);
  assert.equal(clean.invertY, true);
  assert.equal(clean.drop, DEFAULT_CONTROLS.drop);
  assert.ok(!('evil' in clean));
  const bad = sanitizeControls({ forward: 'rm -rf /', jump: '__proto__', sensitivity: 'viel' });
  assert.equal(bad.forward, DEFAULT_CONTROLS.forward);
  assert.equal(bad.jump, DEFAULT_CONTROLS.jump);
  assert.equal(bad.sensitivity, DEFAULT_CONTROLS.sensitivity);
});

test('sanitizeCustomization erlaubt nur freigeschaltete Items', () => {
  const locked = sanitizeCustomization({ color: 'color_red', outfit: 'outfit_vest', helmet: 'helmet_red', accessory: 'acc_crown' }, DEFAULT_UNLOCKED);
  assert.equal(locked.color, 'color_blue');
  assert.equal(locked.outfit, 'outfit_jacket');
  assert.equal(locked.helmet, 'helmet_yellow');
  assert.equal(locked.accessory, 'acc_none');
  const unlocked = sanitizeCustomization({ color: 'color_red', outfit: 'outfit_vest', helmet: 'helmet_red', accessory: 'acc_crown' }, [...DEFAULT_UNLOCKED, 'color_red', 'outfit_vest', 'helmet_red', 'acc_crown']);
  assert.equal(unlocked.color, 'color_red');
  assert.equal(unlocked.outfit, 'outfit_vest');
  assert.equal(unlocked.helmet, 'helmet_red');
  assert.equal(unlocked.accessory, 'acc_crown');
  const wrongCategory = sanitizeCustomization({ color: 'helmet_red' }, [...DEFAULT_UNLOCKED, 'helmet_red']);
  assert.equal(wrongCategory.color, 'color_blue');
});
