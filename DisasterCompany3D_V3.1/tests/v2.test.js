import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ORDER_TYPES, ORDER_TYPE_INFO, V1_ORDER_TYPES, V2_ORDER_TYPES, EVENT_TYPES, EVENT_INFO, V1_EVENT_TYPES, V2_EVENT_TYPES,
  SHOP_ITEMS, SHOP_BY_ID, SHOP_CATEGORIES, DEFAULT_CUSTOMIZATION, DEFAULT_UNLOCKED, CATEGORY_IDS,
  PROFESSIONS, PROFESSION_BY_ID, DEFAULT_PROFESSION, professionLevelFromXp, professionXpForNext, professionInfoFor, sanitizeProfessions,
  SABOTAGE_METHODS, SABOTAGE_BY_ID, sanitizeSabotageMethods,
  GAME_MODES, GAME_MODE_IDS, COMPANY_ROLES, COMPANY_COLORS, COMPANY_UNLOCKS, companyLevelFromXp, companyXpForNext, companyUnlockedVehicles,
  sanitizeCustomization, EVENT_FREQUENCY_MS, EVENT_MIN_DELAY_MS,
} from '../shared/catalog.js';
import { MAP_IDS, MAP_LAYOUTS, getLayout, flattenZones, layoutVehicleDef, isValidMapId, listMaps } from '../shared/maps.js';
import { VEHICLE_DEFS, getFloorHeight } from '../shared/layout.js';
import { ProfileService } from '../server/profiles.js';
import { createPool, runMigrations } from '../server/db.js';
import { initRapier, World } from '../server/game/world.js';
import { generateOrder } from '../server/game/orders.js';

test('V2-Katalog: mindestens 20 neue Auftragstypen, davon mehrstufige Ketten', () => {
  assert.ok(V2_ORDER_TYPES.length >= 20, `nur ${V2_ORDER_TYPES.length} neue Auftragstypen`);
  assert.ok(ORDER_TYPES.length >= 30);
  assert.equal(new Set(ORDER_TYPES).size, ORDER_TYPES.length);
  for (const id of V1_ORDER_TYPES) assert.ok(ORDER_TYPES.includes(id), `V1-Auftrag ${id} fehlt`);
  for (const id of ORDER_TYPES) {
    const info = ORDER_TYPE_INFO[id];
    assert.ok(info && info.title && info.icon && info.desc, `Auftrag ${id} unvollständig`);
  }
  assert.ok(ORDER_TYPES.includes('giga_chain'));
});

test('V2-Katalog: mindestens 15 neue Ereignisse und 5 Häufigkeitsstufen inkl. Chaos', () => {
  assert.ok(V2_EVENT_TYPES.length >= 15, `nur ${V2_EVENT_TYPES.length} neue Ereignisse`);
  assert.equal(new Set(EVENT_TYPES).size, EVENT_TYPES.length);
  for (const id of V1_EVENT_TYPES) assert.ok(EVENT_TYPES.includes(id));
  for (const id of EVENT_TYPES) {
    const ev = EVENT_INFO[id];
    assert.ok(ev && ev.name && ev.icon && ev.desc, `Ereignis ${id} unvollständig`);
  }
  assert.deepEqual(Object.keys(EVENT_FREQUENCY_MS), ['off', 'low', 'normal', 'high', 'chaos']);
  assert.deepEqual(Object.keys(EVENT_MIN_DELAY_MS), ['off', 'low', 'normal', 'high', 'chaos']);
  assert.ok(EVENT_FREQUENCY_MS.chaos < EVENT_FREQUENCY_MS.high);
});

test('V2-Katalog: mindestens 30 neue Kosmetik-Items und alle Kategorien belegt', () => {
  const newCats = ['vest', 'hat', 'glasses', 'costume', 'backpack', 'dance', 'emote', 'vehicle_skin'];
  assert.equal(SHOP_CATEGORIES.length, CATEGORY_IDS.length);
  const newItems = SHOP_ITEMS.filter((i) => newCats.includes(i.category));
  assert.ok(newItems.length >= 30, `nur ${newItems.length} neue Items`);
  for (const cat of CATEGORY_IDS) {
    const items = SHOP_ITEMS.filter((i) => i.category === cat);
    assert.ok(items.length >= 2, `Kategorie ${cat} hat zu wenige Items`);
    assert.ok(DEFAULT_CUSTOMIZATION[cat], `Standard-Item für ${cat} fehlt`);
    assert.ok(DEFAULT_UNLOCKED.includes(DEFAULT_CUSTOMIZATION[cat]));
  }
  for (const item of SHOP_ITEMS) {
    assert.ok(SHOP_BY_ID[item.id]);
    assert.ok(Number.isInteger(item.price) && item.price >= 0);
    if (item.category === 'vehicle_skin' && item.id !== 'skin_default') assert.match(item.value, /^#[0-9a-f]{6}$/i);
  }
  // Alte Gegenstände bleiben erhalten
  for (const id of ['color_blue', 'outfit_jacket', 'helmet_yellow', 'acc_crown']) assert.ok(SHOP_BY_ID[id]);
});

test('V2-Katalog: 8 Berufe mit XP-Kurve und Spezialisierungen', () => {
  assert.equal(PROFESSIONS.length, 8);
  assert.equal(new Set(PROFESSIONS.map((p) => p.id)).size, 8);
  assert.ok(PROFESSION_BY_ID[DEFAULT_PROFESSION]);
  for (const p of PROFESSIONS) {
    assert.ok(p.name && p.icon && p.desc && p.perk && p.bonus && Array.isArray(p.tasks) && p.tasks.length > 0);
  }
  assert.equal(professionLevelFromXp(0).level, 1);
  let need = 0;
  for (let lv = 1; lv <= 12; lv++) {
    assert.equal(professionLevelFromXp(need).level, lv);
    need += professionXpForNext(lv);
  }
  const raw = sanitizeProfessions({ lagerarbeiter: { xp: 250 }, kranfuehrer: { xp: -50 }, bogus: { xp: 999 } });
  assert.equal(raw.lagerarbeiter.xp, 250);
  assert.equal(raw.kranfuehrer, undefined);
  assert.equal(raw.bogus, undefined);
  const info = professionInfoFor({ activeProfession: 'lagerarbeiter', professions: raw }, 'lagerarbeiter');
  assert.equal(info.id, 'lagerarbeiter');
  assert.ok(info.level >= 1 && info.xp === 250);
  const neg = professionInfoFor({ activeProfession: 'kranfuehrer', professions: raw }, 'kranfuehrer');
  assert.equal(neg.level, 1);
  assert.equal(neg.xp, 0);
});

test('V2-Katalog: 9 Sabotagemethoden mit mindestens 5 s Abklingzeit und Einzel-Schaltern', () => {
  assert.ok(SABOTAGE_METHODS.length >= 9);
  assert.equal(new Set(SABOTAGE_METHODS.map((m) => m.id)).size, SABOTAGE_METHODS.length);
  for (const m of SABOTAGE_METHODS) {
    assert.ok(m.name && m.icon && m.desc);
    assert.ok(m.cooldownMs >= 5000, `${m.id}: Cooldown ${m.cooldownMs} < 5000`);
  }
  for (const id of ['shove', 'throw_item', 'chair_pull', 'box_drop', 'belt_toggle', 'bubble_trap', 'confetti_trap', 'cart_push', 'rc_car']) {
    assert.ok(SABOTAGE_BY_ID[id], `Sabotage ${id} fehlt`);
  }
  const off = sanitizeSabotageMethods({ shove: false, rc_car: false, quatsch: false });
  assert.equal(off.shove, false);
  assert.equal(off.rc_car, false);
  assert.equal(off.quatsch, undefined);
  assert.equal(off.chair_pull, true);
});

test('V2-Katalog: Spielmodi (V3 ergänzt chaos_shift) und Firmensystem-Daten', () => {
  assert.deepEqual([...GAME_MODE_IDS].sort(), ['chaos_shift', 'disaster', 'sandbox', 'team_battle', 'teamwork']);
  for (const m of GAME_MODES) assert.ok(m.name && m.icon && m.desc && Array.isArray(m.rules) && m.rules.length);
  assert.deepEqual(COMPANY_ROLES.map((r) => r.id), ['chef', 'manager', 'mitglied']);
  for (const r of COMPANY_ROLES) assert.ok(r.permissions && typeof r.permissions === 'object');
  assert.ok(COMPANY_COLORS.length >= 6);
  assert.ok(COMPANY_UNLOCKS.length >= 5);
  // Firmen-XP-Kurve ist konsistent und monoton
  let xp = 0;
  for (let lvl = 1; lvl <= 12; lvl++) {
    assert.equal(companyLevelFromXp(xp).level, lvl);
    xp += companyXpForNext(lvl);
  }
  const unlocked = companyUnlockedVehicles(4);
  assert.ok(unlocked.includes('forklift') && unlocked.includes('truck'));
  assert.ok(!unlocked.includes('harborcrane'));
});

test('V2-Karten: Logistikzentrum, Hafen und Legacy sind gültig und enthalten alle Pflichtbereiche', () => {
  assert.deepEqual([...MAP_IDS], ['logistics', 'harbor']);
  assert.equal(isValidMapId('harbor'), true);
  assert.equal(isValidMapId('legacy'), false);
  assert.ok(MAP_LAYOUTS.legacy, 'Legacy-Layout fehlt');
  const names = listMaps().map((m) => m.id);
  assert.deepEqual(names, ['logistics', 'harbor']);

  const logistics = getLayout('logistics');
  const zText = flattenZones(logistics).map((z) => `${z.key} ${z.label || ''}`).join(' | ').toLowerCase();
  for (const needle of ['kühlwarenlager', 'hochregallager', 'reparaturwerkstatt', 'fahrzeuggarage', 'produktionshalle', 'containerterminal', 'verwaltung', 'unterirdisches lager', 'lkw-verladestation', 'kantine', 'recyclinganlage']) {
    assert.ok(zText.includes(needle), `Logistikzentrum: Bereich „${needle}“ fehlt`);
  }
  assert.ok(logistics.elevator && logistics.elevator.topY > logistics.elevator.bottomY, 'Aufzug im Logistikzentrum fehlt');
  assert.ok(logistics.professionStations.length >= 8, 'Berufsstationen fehlen');
  assert.ok(logistics.machines.length >= 5, 'Maschinen fehlen');
  assert.ok(logistics.belts.length >= 3, 'Förderbänder fehlen');
  assert.ok((logistics.doors?.length || 0) + (logistics.automaticDoors?.length || 0) > 0, 'Automatische Türen/Tore fehlen');

  const harbor = getLayout('harbor');
  const hText = flattenZones(harbor).map((z) => `${z.key} ${z.label || ''}`).join(' | ').toLowerCase();
  for (const needle of ['schiff', 'kai', 'lagerhalle', 'kontrollgebäude', 'lkw-terminal', 'containerlager', 'schiffsplattform', 'werkstatt']) {
    assert.ok(hText.includes(needle), `Hafen: Bereich „${needle}“ fehlt`);
  }
  assert.ok(harbor.ships.length >= 2 && harbor.water, 'Schiffe/Wasser fehlen');
  assert.ok(harbor.vehicleSpawns.some((s) => s.type === 'harborcrane'), 'Hafenkran fehlt');
  assert.ok(harbor.elevator.platform, 'Bewegliche Schiffsplattform fehlt');
  assert.ok(harbor.orderPool.length > 0 && harbor.orderPool.every((t) => ORDER_TYPES.includes(t)), 'Hafen-Auftragspool ungültig');
  assert.ok(harbor.eventPool.length >= 15);
});

test('V2-Fahrzeuge: alle 14 Fahrzeuge definiert, Spawns gültig und auf begehbarem Boden', () => {
  const required = ['forklift', 'palletjack', 'van', 'evan', 'truck', 'trailer', 'wheel_loader', 'excavator', 'mobile_crane', 'container_truck', 'sweeper', 'tow_truck', 'reach_stacker', 'harborcrane'];
  for (const type of required) {
    assert.ok(VEHICLE_DEFS[type], `Fahrzeug ${type} fehlt`);
    const d = VEHICLE_DEFS[type];
    assert.ok(d.name && Number.isFinite(d.halfX) && Number.isFinite(d.halfZ) && Number.isFinite(d.height));
    assert.ok(Number.isFinite(d.maxFwd) || d.nonDrivable);
  }
  for (const id of ['logistics', 'harbor']) {
    const l = getLayout(id);
    assert.ok(l.vehicleSpawns.length >= 10, `${id}: zu wenige Fahrzeuge`);
    for (const s of l.vehicleSpawns) {
      const def = layoutVehicleDef(l, s.type);
      assert.ok(def, `${id}: unbekannter Fahrzeugtyp ${s.type}`);
      assert.ok(s.x >= l.size.x1 && s.x <= l.size.x2 && s.z >= l.size.z1 && s.z <= l.size.z2, `${id}: ${s.type} außerhalb der Karte`);
      const y = getFloorHeight(s.x, s.z, 1.0, 0, l);
      assert.ok(Number.isFinite(y), `${id}: kein Boden unter ${s.type}`);
    }
    for (const c of l.colliders) {
      assert.ok(Number.isFinite(c.x1) && Number.isFinite(c.x2) && c.x2 >= c.x1, `${id}: ungültiger Collider`);
      assert.ok(Number.isFinite(c.z1) && Number.isFinite(c.z2) && c.z2 >= c.z1, `${id}: ungültiger Collider`);
    }
    const spawnY = getFloorHeight(l.spawn.x, l.spawn.z, 0.5, 0, l);
    assert.ok(Math.abs(spawnY - (l.spawn.y || 0)) < 0.6, `${id}: Spawnpunkt nicht auf dem Boden (${spawnY})`);
  }
});

test('V2-Profile: Berufswechsel, Berufs-XP und neue Kosmetik-Kategorien werden sicher gespeichert', async () => {
  const saves = [];
  const repo = { async savePlayer(p) { saves.push({ money: p.money, xp: p.xp }); return { version: (p.version || 0) + 1 }; }, async findById() { return null; } };
  const svc = new ProfileService(repo);
  const p = {
    id: 'p-v2', username: 'V2Tester', usernameKey: 'v2tester', pinHash: null, money: 100, xp: 0, level: 1, rank: 'Praktikant',
    unlockedItems: [...DEFAULT_UNLOCKED, 'costume_dino', 'dance_robot', 'skin_neon', 'vest_led'], customization: { ...DEFAULT_CUSTOMIZATION },
    completedOrders: 0, playtimeSeconds: 0, stats: {}, controls: {}, graphics: {}, audio: {}, version: 0, rev: 0, savedRev: 0,
    createdAt: new Date(), updatedAt: new Date(),
  };
  svc.cache.set(p.id, p);
  const sw = svc.setActiveProfession(p.id, 'kranfuehrer');
  assert.equal(sw.ok, true);
  assert.equal(p.activeProfession, 'kranfuehrer');
  assert.equal(svc.setActiveProfession(p.id, 'unbekannt').ok, false);

  // Alte Spielstände ohne Berufe/Kosmetik bleiben ladbar und werden ergänzt, ohne Werte zu verlieren.
  const legacyP = { ...p, professions: undefined, activeProfession: undefined, money: 4321, xp: 987, completedOrders: 12 };
  svc.cache.set(legacyP.id, legacyP);
  const res = svc.applyOrderReward(legacyP.id, { orderId: 'order-v2-1', roomCode: 'ABCDE', orderType: 'crane_lift', money: 200, xp: 100, professionXp: 60 });
  assert.equal(res.ok, true);
  await res.flushPromise;
  assert.equal(legacyP.money, 4521);
  assert.equal(legacyP.xp, 1087);
  assert.equal(legacyP.completedOrders, 13);
  assert.equal(legacyP.professions.lagerarbeiter.xp, 60);
  const pub = svc.publicProfile(legacyP);
  assert.equal(pub.professions.lagerarbeiter.level, 1);
  assert.equal(pub.money, 4521);

  const cust = sanitizeCustomization({ costume: 'costume_dino', dance: 'dance_robot', vehicle_skin: 'skin_neon', vest: 'vest_led', bogus: 'x' }, [...DEFAULT_UNLOCKED, 'costume_dino', 'dance_robot', 'skin_neon', 'vest_led']);
  assert.equal(sanitizeCustomization({ costume: 'costume_dino' }, DEFAULT_UNLOCKED).costume, 'costume_none');
  assert.equal(cust.costume, 'costume_dino');
  assert.equal(cust.dance, 'dance_robot');
  assert.equal(cust.vehicle_skin, 'skin_neon');
  assert.equal(cust.vest, 'vest_led');
  assert.equal(cust.bogus, undefined);
});

test('V2-Aufträge: alle Auftragstypen beider Karten liefern vollständige, belohnbare Aufträge', async () => {
  await initRapier();
  for (const mapId of MAP_IDS) {
    const layout = getLayout(mapId);
    const room = {
      code: 'ORDT', players: new Map(),
      settings: { mode: 'teamwork', sabotageEnabled: true, sabotageMethods: {}, eventFrequency: 'normal', roundSeconds: 600, scoreLimit: 10 },
      notify() {}, broadcast() {}, noteContribution() {}, companies: null,
      profiles: { addStat() {}, applyOrderReward() { return { ok: true }; } },
      orderTypeCycle: [], lastOrderType: null,
    };
    const world = new World(room, { mapId, profiles: room.profiles });
    room.world = world;
    try {
      for (const type of layout.orderPool) {
        room.orderTypeCycle = [type];
        room.lastOrderType = null;
        const order = generateOrder(room, 2);
        assert.ok(order, `${mapId}/${type}: kein Auftrag erzeugt`);
        assert.ok(order.title && !order.title.includes('undefined'), `${mapId}/${type}: Titel ungültig`);
        assert.ok(order.desc && !/undefined|NaN/.test(order.desc), `${mapId}/${type}: Beschreibung ungültig`);
        assert.ok(order.reward && order.reward.money > 0 && order.reward.xp > 0, `${mapId}/${type}: Belohnung ungültig`);
        assert.ok(order.difficulty >= 1 && order.difficulty <= 5, `${mapId}/${type}: Schwierigkeit ungültig`);
        assert.ok(order.goal >= 1, `${mapId}/${type}: Ziel ungültig`);
        assert.ok(order.timeLimit > 0, `${mapId}/${type}: Zeitlimit ungültig`);
        assert.ok(Array.isArray(order.markers) && order.markers.length >= 1, `${mapId}/${type}: Marker fehlen`);
        assert.ok(order.items.length >= 1, `${mapId}/${type}: keine Auftragsgegenstände`);
        if (order.meta?.chain) assert.ok(order.meta.stageCount >= 2, `${mapId}/${type}: Kette ohne Stufen`);
        for (const p of [...world.props.values()]) if (p.orderId === order.id) world.removeProp?.(p.id, { silent: true });
      }
    } finally {
      try { world.dispose?.(); } catch { /* egal */ }
    }
  }
});

test('V2-Datenbank: Migration 002 erhält bestehende V1-Spielstände vollständig', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const pool = createPool({ databaseUrl: process.env.TEST_DATABASE_URL, databaseSsl: false });
  try {
    const m001 = await readFile(path.resolve(import.meta.dirname, '..', 'migrations', '001_init.sql'), 'utf8');
    await pool.query(m001);
    await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
    await pool.query("INSERT INTO schema_migrations(version) VALUES ('001_init.sql') ON CONFLICT DO NOTHING");
    const id = '11111111-1111-4111-8111-111111111111';
    await pool.query(
      `INSERT INTO players (id, username, username_key, money, xp, level, rank, unlocked_items, customization, completed_orders, stats)
       VALUES ($1, 'AltSpieler', 'altspieler', 7777, 4321, 12, 'Lagermitarbeiter', '["color_blue","outfit_jacket"]', '{"color":"color_blue"}', 42, '{"packagesDelivered":321}')`,
      [id],
    );
    await runMigrations(pool);
    await runMigrations(pool); // idempotent
    const row = (await pool.query('SELECT * FROM players WHERE id = $1', [id])).rows[0];
    assert.equal(row.money, 7777);
    assert.equal(row.xp, 4321);
    assert.equal(row.level, 12);
    assert.equal(row.completed_orders, 42);
    assert.equal(row.stats.packagesDelivered, 321);
    assert.deepEqual(row.unlocked_items, ['color_blue', 'outfit_jacket']);
    const cols = (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'players'")).rows.map((r) => r.column_name);
    for (const c of ['active_profession', 'professions', 'round_history', 'best_round', 'tasks']) assert.ok(cols.includes(c), `Spalte players.${c} fehlt`);
    const tables = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).rows.map((r) => r.table_name);
    for (const t of ['companies', 'company_members', 'company_invites', 'company_rewards', 'profession_rewards']) assert.ok(tables.includes(t), `Tabelle ${t} fehlt`);
    const versions = (await pool.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((r) => r.version);
    assert.deepEqual(versions, ['001_init.sql', '002_v2_industrial_expansion.sql', '003_v3_performance_chaos.sql', '004_v31_tasks.sql']);
  } finally {
    await pool.end();
  }
});
