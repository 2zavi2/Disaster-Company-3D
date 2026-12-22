import { randomUUID } from 'node:crypto';
import {
  DEFAULT_UNLOCKED, DEFAULT_PROFESSION, PROFESSION_BY_ID, SHOP_BY_ID, defaultProfileFields, sanitizeAudio,
  sanitizeControls, sanitizeCustomization, sanitizeGraphics, sanitizeProfessions, sanitizeStats,
  levelFromXp, rankForLevel,
} from '../shared/catalog.js';

export function sanitizeActiveProfession(raw) {
  return typeof raw === 'string' && PROFESSION_BY_ID[raw] ? raw : DEFAULT_PROFESSION;
}
import { sanitizeTasksState } from '../shared/tasks.js';
import { withTransaction } from './db.js';

export function sanitizeUnlocked(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const set = new Set(DEFAULT_UNLOCKED);
  // Kostenlose Standard-Items (z. B. "Ohne Helm") sind immer freigeschaltet.
  for (const item of Object.values(SHOP_BY_ID)) if (item.price === 0) set.add(item.id);
  for (const id of list) if (SHOP_BY_ID[id]) set.add(id);
  return [...set];
}

export function sanitizeRoundHistory(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.slice(-20).map((r) => (r && typeof r === 'object' ? {
    at: Number(r.at) || 0, roomCode: String(r.roomCode || '').slice(0, 12), mapId: String(r.mapId || '').slice(0, 24),
    mode: String(r.mode || '').slice(0, 24), orders: Math.max(0, Math.floor(Number(r.orders) || 0)),
    money: Math.max(0, Math.floor(Number(r.money) || 0)), xp: Math.max(0, Math.floor(Number(r.xp) || 0)),
    transported: Math.max(0, Math.floor(Number(r.transported) || 0)), chaos: Math.max(0, Math.floor(Number(r.chaos) || 0)),
    falls: Math.max(0, Math.floor(Number(r.falls) || 0)), awards: Array.isArray(r.awards) ? r.awards.map(String).slice(0, 4) : [],
    score: Math.max(0, Math.floor(Number(r.score) || 0)),
  } : null)).filter(Boolean);
}

export function sanitizeBestRound(raw) {
  if (!raw || typeof raw !== 'object') return {};
  return {
    score: Math.max(0, Math.floor(Number(raw.score) || 0)), orders: Math.max(0, Math.floor(Number(raw.orders) || 0)),
    money: Math.max(0, Math.floor(Number(raw.money) || 0)), at: Number(raw.at) || 0,
  };
}

export function rowToPlayer(row) {
  const defaults = defaultProfileFields();
  const unlocked = sanitizeUnlocked(row.unlocked_items);
  const lvl = levelFromXp(Number(row.xp) || 0);
  return {
    id: row.id,
    username: row.username,
    usernameKey: row.username_key,
    pinHash: row.pin_hash || null,
    money: Math.max(0, Math.floor(Number(row.money) || 0)),
    xp: Math.max(0, Math.floor(Number(row.xp) || 0)),
    level: lvl.level,
    rank: rankForLevel(lvl.level).name,
    unlockedItems: unlocked,
    customization: sanitizeCustomization(row.customization || defaults.customization, unlocked),
    completedOrders: Math.max(0, Math.floor(Number(row.completed_orders) || 0)),
    playtimeSeconds: Math.max(0, Math.floor(Number(row.playtime_seconds) || 0)),
    stats: sanitizeStats(row.stats),
    controls: sanitizeControls(row.controls || defaults.controls),
    graphics: sanitizeGraphics(row.graphics || defaults.graphics),
    audio: sanitizeAudio(row.audio || defaults.audio),
    professions: sanitizeProfessions(row.professions || defaults.professions),
    activeProfession: sanitizeActiveProfession(row.active_profession),
    roundHistory: sanitizeRoundHistory(row.round_history),
    bestRound: sanitizeBestRound(row.best_round),
    tasks: sanitizeTasksState(row.tasks),
    version: Math.max(1, Math.floor(Number(row.version) || 1)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class PlayerRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async findByUsernameKey(key) {
    const res = await this.pool.query('SELECT * FROM players WHERE username_key = $1', [key]);
    return res.rows[0] || null;
  }

  async findById(id) {
    const res = await this.pool.query('SELECT * FROM players WHERE id = $1', [id]);
    return res.rows[0] || null;
  }

  async createPlayer({ username, usernameKey, pinHash = null, profile = null }) {
    const f = profile || defaultProfileFields();
    const id = randomUUID();
    const lvl = levelFromXp(f.xp || 0);
    const res = await this.pool.query(
      `INSERT INTO players
        (id, username, username_key, pin_hash, money, xp, level, rank, unlocked_items, customization,
         completed_orders, playtime_seconds, stats, controls, graphics, audio, professions, active_profession,
         round_history, best_round, tasks, last_seen_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb,$17::jsonb,$18,$19::jsonb,$20::jsonb,$21::jsonb, now())
       RETURNING *`,
      [
        id, username, usernameKey, pinHash, Math.max(0, Math.floor(f.money || 0)), Math.max(0, Math.floor(f.xp || 0)),
        lvl.level, rankForLevel(lvl.level).name, JSON.stringify(sanitizeUnlocked(f.unlockedItems)),
        JSON.stringify(sanitizeCustomization(f.customization, sanitizeUnlocked(f.unlockedItems))),
        Math.max(0, Math.floor(f.completedOrders || 0)), Math.max(0, Math.floor(f.playtimeSeconds || 0)),
        JSON.stringify(sanitizeStats(f.stats)), JSON.stringify(sanitizeControls(f.controls)),
        JSON.stringify(sanitizeGraphics(f.graphics)), JSON.stringify(sanitizeAudio(f.audio)),
        JSON.stringify(sanitizeProfessions(f.professions)), sanitizeActiveProfession(f.activeProfession),
        JSON.stringify(sanitizeRoundHistory(f.roundHistory)), JSON.stringify(sanitizeBestRound(f.bestRound)),
        JSON.stringify(sanitizeTasksState(f.tasks)),
      ],
    );
    return res.rows[0];
  }

  async updatePinHash(playerId, pinHash) {
    const res = await this.pool.query(
      'UPDATE players SET pin_hash = $2, updated_at = now() WHERE id = $1 RETURNING pin_hash',
      [playerId, pinHash],
    );
    return res.rows[0] || null;
  }

  /**
   * Speichert den Spielstand mit optimistischer Sperre (version = expectedVersion).
   * Auftragsbelohnungen werden in derselben Transaktion idempotent protokolliert.
   */
  async savePlayer(player, { rewards = [] } = {}) {
    return withTransaction(this.pool, async (client) => {
      let duplicateReward = false;
      for (const r of rewards) {
        const ins = await client.query(
          `INSERT INTO order_rewards (order_id, player_id, room_code, order_type, money, xp)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (order_id, player_id) DO NOTHING
           RETURNING order_id`,
          [r.orderId, player.id, r.roomCode || null, r.orderType || null, Math.max(0, Math.floor(r.money || 0)), Math.max(0, Math.floor(r.xp || 0))],
        );
        if (ins.rowCount === 0) duplicateReward = true;
        if (r.profession && Number.isFinite(r.professionXp) && r.professionXp > 0) {
          await client.query(
            `INSERT INTO profession_rewards (order_id, player_id, profession, xp)
             VALUES ($1,$2,$3,$4)
             ON CONFLICT (order_id, player_id) DO NOTHING`,
            [r.orderId, player.id, r.profession, Math.floor(r.professionXp)],
          );
        }
      }
      const newVersion = player.version + 1;
      const res = await client.query(
        `UPDATE players SET
           money = $2, xp = $3, level = $4, rank = $5, unlocked_items = $6::jsonb, customization = $7::jsonb,
           completed_orders = $8, playtime_seconds = $9, stats = $10::jsonb, controls = $11::jsonb,
           graphics = $12::jsonb, audio = $13::jsonb, version = $14, updated_at = now(), last_seen_at = now(),
           professions = $16::jsonb, active_profession = $17, round_history = $18::jsonb, best_round = $19::jsonb,
           tasks = $20::jsonb
         WHERE id = $1 AND version = $15
         RETURNING version`,
        [
          player.id, player.money, player.xp, player.level, player.rank,
          JSON.stringify(sanitizeUnlocked(player.unlockedItems)),
          JSON.stringify(sanitizeCustomization(player.customization, sanitizeUnlocked(player.unlockedItems))),
          player.completedOrders, player.playtimeSeconds, JSON.stringify(sanitizeStats(player.stats)),
          JSON.stringify(sanitizeControls(player.controls)), JSON.stringify(sanitizeGraphics(player.graphics)),
          JSON.stringify(sanitizeAudio(player.audio)), newVersion, player.version,
          JSON.stringify(sanitizeProfessions(player.professions)), sanitizeActiveProfession(player.activeProfession),
          JSON.stringify(sanitizeRoundHistory(player.roundHistory)), JSON.stringify(sanitizeBestRound(player.bestRound)),
          JSON.stringify(sanitizeTasksState(player.tasks)),
        ],
      );
      if (res.rowCount === 0) {
        const err = new Error('SAVE_CONFLICT');
        err.code = 'SAVE_CONFLICT';
        throw err;
      }
      return { version: res.rows[0].version, duplicateReward };
    });
  }
}
