import {
  AUTOSAVE_INTERVAL_MS, CATEGORY_IDS, DEFAULT_AUDIO, DEFAULT_CONTROLS, DEFAULT_GRAPHICS, DEFAULT_STATS,
  PROFESSION_BY_ID, SHOP_BY_ID, SHOP_ITEMS, levelFromXp, nextRankForLevel, professionInfoFor,
  professionLevelFromXp, rankForLevel, sanitizeAudio, sanitizeControls, sanitizeCustomization,
  sanitizeGraphics, sanitizeProfessions, totalXpForLevel,
} from '../shared/catalog.js';
import { rowToPlayer, sanitizeUnlocked } from './repository.js';
import { explainDbError } from './db.js';
import { claimTaskInBoard, getTaskBoard, taskBoardForClient } from '../shared/tasks.js';

/**
 * Hält geladene Spielstände im Speicher (autoritative Quelle während der Laufzeit)
 * und schreibt Änderungen serialisiert, versioniert und idempotent nach PostgreSQL.
 */
export class ProfileService {
  constructor(repository, { autosaveMs = AUTOSAVE_INTERVAL_MS } = {}) {
    this.repo = repository;
    this.cache = new Map();
    this.dirty = new Set();
    this.pendingRewards = new Map();
    this.rewardedOrderIds = new Map();
    this.chains = new Map();
    this.autosaveMs = autosaveMs;
    this.timer = null;
    this.lastDbError = null;
    this.metrics = { saves: 0, failures: 0, conflicts: 0, rewards: 0 };
  }

  startAutosave() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.flushDirty().catch((err) => console.error('[Spielstand] Autosave-Fehler:', explainDbError(err)));
    }, this.autosaveMs);
    this.timer.unref?.();
  }

  stopAutosave() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Lädt einen Spieler aus der DB in den Cache (oder gibt den Cache-Eintrag zurück). */
  async loadById(playerId) {
    const cached = this.cache.get(playerId);
    if (cached) return cached;
    const row = await this.repo.findById(playerId);
    if (!row) return null;
    return this._adoptRow(row);
  }

  async loadByUsernameKey(key) {
    const row = await this.repo.findByUsernameKey(key);
    if (!row) return null;
    return this._adoptRow(row);
  }

  _adoptRow(row) {
    const existing = this.cache.get(row.id);
    // Der In-Memory-Stand ist während der Laufzeit autoritativ und kann ungespeicherte
    // Änderungen (bis zum nächsten Autosave) enthalten. Ein erneutes Laden derselben
    // Session darf ihn deshalb niemals mit einer älteren DB-Zeile überschreiben.
    if (existing) return existing;
    const fresh = rowToPlayer(row);
    fresh.rev = 0;
    fresh.savedRev = 0;
    this.cache.set(fresh.id, fresh);
    return fresh;
  }

  async createPlayer({ username, usernameKey, pinHash, profile }) {
    const row = await this.repo.createPlayer({ username, usernameKey, pinHash, profile });
    return this._adoptRow(row);
  }

  publicProfile(p) {
    const lvl = levelFromXp(p.xp);
    const rank = rankForLevel(lvl.level);
    const nextRank = nextRankForLevel(lvl.level);
    // Aufgaben-Board: wird nur beim Profilabruf berechnet (kein Aufwand pro Tick).
    const board = getTaskBoard({ stats: p.stats, tasksState: p.tasks, now: Date.now() });
    const hadState = !!(p.tasks && typeof p.tasks === 'object' && (p.tasks.daily?.key || p.tasks.weekly?.key));
    const rolled = !p.tasks || p.tasks?.daily?.key !== board.state.daily.key || p.tasks?.weekly?.key !== board.state.weekly.key;
    p.tasks = board.state;
    if (rolled && hadState && this.cache.get(p.id) === p) this.markDirty(p);
    return {
      id: p.id,
      username: p.username,
      money: p.money,
      xp: p.xp,
      level: lvl.level,
      xpIntoLevel: lvl.xpIntoLevel,
      xpForNext: lvl.xpForNext,
      totalXpForLevel: totalXpForLevel(lvl.level),
      rank: rank.name,
      rankLevel: rank.level,
      nextRank: nextRank ? { name: nextRank.name, level: nextRank.level, xpNeeded: totalXpForLevel(nextRank.level) } : null,
      unlockedItems: [...p.unlockedItems],
      customization: { ...p.customization },
      completedOrders: p.completedOrders,
      playtimeSeconds: p.playtimeSeconds,
      stats: { ...p.stats },
      controls: { ...p.controls },
      graphics: { ...p.graphics },
      audio: { ...p.audio },
      professions: Object.fromEntries(Object.keys(p.professions || {}).map((id) => [id, professionInfoFor(p, id)])),
      activeProfession: p.activeProfession,
      profession: professionInfoFor(p),
      roundHistory: Array.isArray(p.roundHistory) ? p.roundHistory.slice(-10) : [],
      bestRound: p.bestRound || {},
      tasks: taskBoardForClient(board),
      hasPin: !!p.pinHash,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }

  markDirty(p, { reward = null } = {}) {
    p.rev = (p.rev || 0) + 1;
    this.dirty.add(p.id);
    if (reward) {
      const list = this.pendingRewards.get(p.id) || [];
      list.push(reward);
      this.pendingRewards.set(p.id, list);
    }
  }

  _applyXp(p, amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    p.xp += Math.floor(amount);
    const lvl = levelFromXp(p.xp);
    if (lvl.level > p.level) {
      this.levelUps = this.levelUps || new Map();
      this.levelUps.set(p.id, lvl.level);
    }
    p.level = lvl.level;
    p.rank = rankForLevel(lvl.level).name;
  }

  /** Vergibt Auftragsbelohnung genau einmal pro (orderId, playerId). */
  applyOrderReward(playerId, reward) {
    const p = this.cache.get(playerId);
    if (!p) return { ok: false, reason: 'Spieler nicht geladen' };
    let seen = this.rewardedOrderIds.get(playerId);
    if (!seen) { seen = new Set(); this.rewardedOrderIds.set(playerId, seen); }
    if (seen.has(reward.orderId)) return { ok: false, reason: 'Belohnung bereits vergeben' };
    seen.add(reward.orderId);
    if (seen.size > 400) {
      const first = seen.values().next().value;
      seen.delete(first);
    }
    const money = Math.max(0, Math.floor(reward.money || 0));
    const xp = Math.max(0, Math.floor(reward.xp || 0));
    const beforeLevel = p.level;
    p.money += money;
    p.stats.moneyEarned += money;
    this._applyXp(p, xp);
    p.stats.xpEarned += xp;
    p.completedOrders += 1;
    p.stats.ordersCompleted += 1;
    if ((reward.contributors || 1) > 1) p.stats.coopsCompleted += 1;
    // Diese Zähler werden oben bereits genau einmal erhöht und dürfen nicht aus reward.stats nachgezogen werden.
    const handledKeys = new Set(['ordersCompleted', 'moneyEarned', 'xpEarned', 'coopsCompleted']);
    for (const [k, v] of Object.entries(reward.stats || {})) {
      if (Number.isFinite(v) && k in DEFAULT_STATS && !handledKeys.has(k)) p.stats[k] += v;
    }
    // Berufs-XP (eigene Spezialisierung, getrennt vom Spielerlevel)
    const profId = PROFESSION_BY_ID[reward.profession] ? reward.profession : (PROFESSION_BY_ID[p.activeProfession] ? p.activeProfession : 'lagerarbeiter');
    const profXp = Math.max(0, Math.floor(Number.isFinite(reward.professionXp) ? reward.professionXp : xp * 0.5));
    let profLevelUp = null;
    if (profXp > 0) {
      p.professions = sanitizeProfessions(p.professions);
      const before = professionLevelFromXp(p.professions[profId]?.xp || 0).level;
      const rec = p.professions[profId] || { xp: 0 };
      rec.xp = Math.min(500_000, rec.xp + profXp);
      p.professions[profId] = rec;
      const after = professionLevelFromXp(rec.xp).level;
      if (after > before) profLevelUp = { profession: profId, level: after };
    }
    this.markDirty(p, {
      reward: { orderId: reward.orderId, roomCode: reward.roomCode, orderType: reward.orderType, money, xp, profession: profId, professionXp: profXp },
    });
    const levelInfo = levelFromXp(p.xp);
    const flushPromise = this.flush(playerId).catch((err) => {
      console.error('[Spielstand] Sofortspeicherung nach Auftrag fehlgeschlagen:', explainDbError(err));
    });
    this.metrics.rewards += 1;
    return { ok: true, levelUp: levelInfo.level > beforeLevel, level: levelInfo.level, professionLevelUp: profLevelUp, professionXp: profXp, flushPromise };
  }

  applyOrderFailure(playerId) {
    const p = this.cache.get(playerId);
    if (!p) return;
    p.stats.ordersFailed += 1;
    this.markDirty(p);
  }

  addPlaytime(playerId, seconds) {
    const p = this.cache.get(playerId);
    if (!p || seconds <= 0) return;
    p.playtimeSeconds += seconds;
    p.stats.playtimeSeconds += seconds;
    this.markDirty(p);
  }

  addStat(playerId, key, delta) {
    const p = this.cache.get(playerId);
    if (!p || !(key in DEFAULT_STATS) || !Number.isFinite(delta) || delta === 0) return;
    p.stats[key] = Math.max(0, (p.stats[key] || 0) + delta);
    this.markDirty(p);
  }

  /** Speichert die Rundenauswertung (Auszeichnungen, Statistik) additiv in der Rundhistorie. */
  recordRoundResult(playerId, entry) {
    const p = this.cache.get(playerId);
    if (!p || !entry || typeof entry !== 'object') return { ok: false };
    const awards = Array.isArray(entry.awards) ? entry.awards.map(String).slice(0, 4) : [];
    const rec = {
      at: Date.now(), roomCode: String(entry.roomCode || '').slice(0, 12), mapId: String(entry.mapId || '').slice(0, 24),
      mode: String(entry.mode || '').slice(0, 24), orders: Math.max(0, Math.floor(Number(entry.orders) || 0)),
      money: Math.max(0, Math.floor(Number(entry.money) || 0)), xp: Math.max(0, Math.floor(Number(entry.xp) || 0)),
      transported: Math.max(0, Math.floor(Number(entry.transported) || 0)), chaos: Math.max(0, Math.floor(Number(entry.chaos) || 0)),
      falls: Math.max(0, Math.floor(Number(entry.falls) || 0)), awards, score: Math.max(0, Math.floor(Number(entry.score) || 0)),
    };
    p.roundHistory = [...(Array.isArray(p.roundHistory) ? p.roundHistory : []), rec].slice(-20);
    if (rec.score >= (p.bestRound?.score || 0)) p.bestRound = { score: rec.score, orders: rec.orders, money: rec.money, at: rec.at };
    p.stats.roundsPlayed = (p.stats.roundsPlayed || 0) + 1;
    p.stats.awardsEarned = (p.stats.awardsEarned || 0) + awards.length;
    this.markDirty(p);
    return { ok: true };
  }

  addMoney(playerId, delta) {
    const p = this.cache.get(playerId);
    if (!p) return;
    p.money = Math.max(0, p.money + Math.floor(delta));
    this.markDirty(p);
  }

  /** Löst eine erfüllte Tages-, Wochen- oder Karriere-Aufgabe ein – genau einmal pro Zeitraum. */
  claimTask(playerId, kind, taskId, now = Date.now()) {
    const p = this.cache.get(playerId);
    if (!p) return { ok: false, status: 404, error: 'Spielstand nicht gefunden.' };
    const board = getTaskBoard({ stats: p.stats, tasksState: p.tasks, now });
    p.tasks = board.state;
    const res = claimTaskInBoard(board, kind, taskId);
    if (!res.ok) return res;
    const beforeLevel = p.level;
    p.money += Math.max(0, Math.floor(res.reward.money || 0));
    this._applyXp(p, res.reward.xp);
    // Aufgaben-Belohnungen werden absichtlich nicht als moneyEarned/xpEarned gezählt, damit sie
    // keine neuen Aufgaben-Fortschritte auslösen (kein Kreislauf).
    this.markDirty(p);
    const flushPromise = this.flush(playerId).catch((err) => {
      console.error('[Spielstand] Sofortspeicherung nach Aufgabe fehlgeschlagen:', explainDbError(err));
    });
    return { ok: true, reward: res.reward, kind, taskId, levelUp: p.level > beforeLevel, level: p.level, profile: p, flushPromise };
  }

  buyItem(playerId, itemId) {
    const p = this.cache.get(playerId);
    if (!p) return { ok: false, status: 404, error: 'Spielstand nicht gefunden.' };
    const item = SHOP_BY_ID[itemId];
    if (!item) return { ok: false, status: 400, error: 'Diesen Gegenstand gibt es nicht.' };
    if (p.unlockedItems.includes(itemId)) return { ok: false, status: 409, error: 'Dieser Gegenstand ist bereits freigeschaltet.' };
    if (p.money < item.price) {
      return { ok: false, status: 402, error: `Nicht genug Spielgeld. Es fehlen ${item.price - p.money} €.` };
    }
    p.money -= item.price;
    p.unlockedItems.push(itemId);
    this.markDirty(p);
    const flushPromise = this.flush(playerId).catch((err) => {
      console.error('[Spielstand] Speichern nach Kauf fehlgeschlagen:', explainDbError(err));
    });
    return { ok: true, profile: p, item, flushPromise };
  }

  equip(playerId, raw) {
    const p = this.cache.get(playerId);
    if (!p) return { ok: false, status: 404, error: 'Spielstand nicht gefunden.' };
    const next = { ...p.customization };
    if (!raw || typeof raw !== 'object') return { ok: false, status: 400, error: 'Ungültige Anpassung.' };
    for (const cat of CATEGORY_IDS) {
      if (raw[cat] === undefined) continue;
      const item = SHOP_BY_ID[raw[cat]];
      if (!item || item.category !== cat) return { ok: false, status: 400, error: 'Ungültiger Gegenstand.' };
      if (!p.unlockedItems.includes(item.id)) return { ok: false, status: 403, error: `„${item.name}“ ist nicht freigeschaltet.` };
      next[cat] = item.id;
    }
    p.customization = next;
    this.markDirty(p);
    return { ok: true, profile: p };
  }

  setActiveProfession(playerId, profId) {
    const p = this.cache.get(playerId);
    if (!p) return { ok: false, status: 404, error: 'Spielstand nicht gefunden.' };
    const prof = PROFESSION_BY_ID[profId];
    if (!prof) return { ok: false, status: 400, error: 'Unbekannter Beruf.' };
    if (p.activeProfession !== profId) {
      p.activeProfession = profId;
      this.markDirty(p);
    }
    return { ok: true, profession: professionInfoFor(p, profId) };
  }

  updateSettings(playerId, raw) {
    const p = this.cache.get(playerId);
    if (!p) return { ok: false, status: 404, error: 'Spielstand nicht gefunden.' };
    if (!raw || typeof raw !== 'object') return { ok: false, status: 400, error: 'Ungültige Einstellungen.' };
    if (raw.controls !== undefined) p.controls = sanitizeControls(raw.controls);
    if (raw.graphics !== undefined) p.graphics = sanitizeGraphics(raw.graphics);
    if (raw.audio !== undefined) p.audio = sanitizeAudio(raw.audio);
    this.markDirty(p);
    return { ok: true, profile: p };
  }

  /** Serialisiert alle Speichervorgänge pro Spieler. */
  flush(playerId, { force = false } = {}) {
    const p = this.cache.get(playerId);
    if (!p) return Promise.resolve(true);
    const prev = this.chains.get(playerId) || Promise.resolve();
    const next = prev.catch(() => {}).then(() => this._doFlush(playerId, force));
    this.chains.set(playerId, next);
    next.finally(() => { if (this.chains.get(playerId) === next) this.chains.delete(playerId); }).catch(() => {});
    return next;
  }

  async _doFlush(playerId, force) {
    const p = this.cache.get(playerId);
    if (!p) return true;
    const rewards = this.pendingRewards.get(playerId) || [];
    if (!force && !this.dirty.has(playerId) && rewards.length === 0) return true;
    if (rewards.length) this.pendingRewards.set(playerId, []);
    const snapRev = p.rev;
    try {
      const res = await this.repo.savePlayer(p, { rewards });
      p.version = res.version;
      p.updatedAt = new Date();
      p.savedRev = snapRev;
      if (res.duplicateReward) console.warn(`[Spielstand] Doppelte Auftragsbelohnung in DB erkannt und ignoriert (Spieler ${p.username}).`);
      if (p.rev === snapRev) this.dirty.delete(playerId);
      this.metrics.saves += 1;
      this.lastDbError = null;
      return true;
    } catch (err) {
      this.metrics.failures += 1;
      if (rewards.length) {
        const cur = this.pendingRewards.get(playerId) || [];
        this.pendingRewards.set(playerId, rewards.concat(cur));
      }
      if (err?.code === 'SAVE_CONFLICT') {
        this.metrics.conflicts += 1;
        console.error(`[Spielstand] Konflikt beim Speichern von ${p.username}: Es gibt einen neueren Stand in der Datenbank. Lokale Änderungen werden verworfen.`);
        try {
          const row = await this.repo.findById(playerId);
          if (row) {
            const fresh = rowToPlayer(row);
            // Laufzeit-Referenzen beibehalten, aber den DB-Stand übernehmen.
            for (const k of Object.keys(fresh)) p[k] = fresh[k];
            p.rev = 0; p.savedRev = 0;
            this.dirty.delete(playerId);
            this.pendingRewards.delete(playerId);
          }
        } catch (e) {
          console.error('[Spielstand] Neuladen nach Konflikt fehlgeschlagen:', explainDbError(e));
        }
        return false;
      }
      this.lastDbError = explainDbError(err);
      console.error(`[Spielstand] Speichern von ${p.username} fehlgeschlagen: ${this.lastDbError}`, err?.code || '');
      return false;
    }
  }

  async flushNow(playerId, { force = true } = {}) {
    return this.flush(playerId, { force });
  }

  async flushDirty() {
    const ids = new Set([...this.dirty, ...this.pendingRewards.keys()]);
    const results = await Promise.allSettled([...ids].map((id) => this.flush(id)));
    return results;
  }

  async flushAll() {
    const ids = [...this.cache.keys()];
    for (const id of ids) {
      try { await this.flush(id, { force: true }); } catch { /* _doFlush fängt Fehler */ }
    }
  }

  /** Setzt/entfernt die PIN. Hash wird von auth.js erzeugt und hier persistent gespeichert. */
  async setPinHash(playerId, pinHash) {
    const p = this.cache.get(playerId);
    if (!p) return { ok: false, error: 'Spielstand nicht gefunden.' };
    await this.flush(playerId, { force: true });
    await this.repo.updatePinHash(playerId, pinHash);
    p.pinHash = pinHash;
    return { ok: true };
  }
}

export { SHOP_ITEMS };
