// Disaster Company 3D – V2.0 Firmensystem.
// Persistente Firmen mit Logo/Farbe, Rollen, Einladungen, gemeinsamem Konto, Firmen-XP,
// Level-Freischaltungen und idempotenten Beiträgen pro Auftrag.

import { randomUUID } from 'node:crypto';
import { withTransaction } from './db.js';
import {
  COMPANY_COLORS, COMPANY_LOGO_ICONS, COMPANY_LOGO_SHAPES, COMPANY_ROLE_BY_ID, COMPANY_UNLOCKS,
  companyLevelFromXp, companyUnlockedVehicles, companyXpForNext,
} from '../shared/catalog.js';

const DEFAULT_COMPANY_STATS = Object.freeze({
  ordersCompleted: 0,
  moneyEarned: 0,
  xpEarned: 0,
  invitesAccepted: 0,
  membersEver: 0,
});

export class CompaniesService {
  constructor(pool, profiles) {
    this.pool = pool;
    this.profiles = profiles;
  }

  _cleanName(raw) {
    if (typeof raw !== 'string') return null;
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name.length < 3 || name.length > 28) return null;
    if (!/^[\p{L}\p{N} ._\-&!]+$/u.test(name)) return null;
    return name;
  }

  _cleanColor(raw) {
    if (typeof raw === 'string' && COMPANY_COLORS.some((c) => c.toLowerCase() === raw.toLowerCase())) return raw.toLowerCase();
    return COMPANY_COLORS[0];
  }

  _cleanShape(raw) {
    return COMPANY_LOGO_SHAPES.includes(raw) ? raw : COMPANY_LOGO_SHAPES[0];
  }

  _cleanIcon(raw) {
    return COMPANY_LOGO_ICONS.includes(raw) ? raw : COMPANY_LOGO_ICONS[0];
  }

  async _usernames(ids) {
    const out = new Map();
    for (const id of ids) {
      const cached = this.profiles?.cache?.get(id);
      if (cached) out.set(id, cached.username);
    }
    const missing = ids.filter((id) => !out.has(id));
    if (missing.length) {
      const res = await this.pool.query('SELECT id, username FROM players WHERE id = ANY($1::uuid[])', [missing]);
      for (const row of res.rows) out.set(row.id, row.username);
    }
    return out;
  }

  _public(row, members = [], myPlayerId = null, extra = {}) {
    const lv = companyLevelFromXp(Number(row.xp) || 0);
    const nextLevel = lv.level + 1;
    const nextUnlock = COMPANY_UNLOCKS.find((u) => u.level === nextLevel) || null;
    const myRole = members.find((m) => m.playerId === myPlayerId)?.role || null;
    const roleInfo = myRole ? COMPANY_ROLE_BY_ID[myRole] : null;
    return {
      id: row.id,
      name: row.name,
      color: row.color,
      logoShape: row.logo_shape,
      logoIcon: row.logo_icon,
      xp: lv.xp,
      level: lv.level,
      xpIntoLevel: lv.xpIntoLevel,
      xpForNext: lv.xpForNext || companyXpForNext(lv.level),
      money: Math.max(0, Math.floor(Number(row.money) || 0)),
      stats: { ...DEFAULT_COMPANY_STATS, ...(row.stats || {}) },
      members,
      memberCount: members.length,
      unlockedVehicles: companyUnlockedVehicles(lv.level),
      nextUnlock: nextUnlock ? { level: nextUnlock.level, label: nextUnlock.label, vehicles: nextUnlock.vehicles || null } : null,
      vehicleUnlocks: COMPANY_UNLOCKS.map((u) => ({ level: u.level, vehicles: [...u.vehicles], label: u.label })),
      myRole,
      permissions: roleInfo ? roleInfo.permissions : {},
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      ...extra,
    };
  }

  async _membersFor(companyId) {
    const res = await this.pool.query(
      `SELECT cm.player_id, cm.role, cm.joined_at, p.username
       FROM company_members cm JOIN players p ON p.id = cm.player_id
       WHERE cm.company_id = $1 ORDER BY cm.joined_at ASC`,
      [companyId],
    );
    return res.rows.map((r) => ({
      playerId: r.player_id,
      username: r.username,
      role: r.role,
      roleName: COMPANY_ROLE_BY_ID[r.role]?.name || r.role,
      joinedAt: r.joined_at,
      online: !!this.profiles?.cache?.get(r.player_id),
    }));
  }

  async _membership(playerId, client = null) {
    const q = client || this.pool;
    const res = await q.query(
      `SELECT c.*, cm.role AS my_role FROM company_members cm JOIN companies c ON c.id = cm.company_id
       WHERE cm.player_id = $1`,
      [playerId],
    );
    return res.rows[0] || null;
  }

  async getForPlayer(playerId) {
    const row = await this._membership(playerId);
    if (!row) {
      const invites = await this.listInvites(playerId);
      return { company: null, invites };
    }
    const members = await this._membersFor(row.id);
    const invites = ['chef', 'manager'].includes(row.my_role)
      ? await this._pendingInvites(row.id)
      : [];
    return { company: this._public(row, members, playerId, { invites }), invites: await this.listInvites(playerId) };
  }

  async _pendingInvites(companyId) {
    const res = await this.pool.query(
      `SELECT ci.id, ci.to_player, p.username, ci.created_at
       FROM company_invites ci JOIN players p ON p.id = ci.to_player
       WHERE ci.company_id = $1 AND ci.status = 'offen' ORDER BY ci.created_at DESC LIMIT 30`,
      [companyId],
    );
    return res.rows.map((r) => ({ id: r.id, toPlayerId: r.to_player, username: r.username, createdAt: r.created_at }));
  }

  async listInvites(playerId) {
    const res = await this.pool.query(
      `SELECT ci.id, ci.company_id, ci.created_at, c.name AS company_name, c.color, c.logo_shape, c.logo_icon,
              c.xp AS company_xp, pf.username AS from_username
       FROM company_invites ci JOIN companies c ON c.id = ci.company_id
       LEFT JOIN players pf ON pf.id = ci.from_player
       WHERE ci.to_player = $1 AND ci.status = 'offen' ORDER BY ci.created_at DESC LIMIT 20`,
      [playerId],
    );
    return res.rows.map((r) => ({
      id: r.id,
      companyId: r.company_id,
      companyName: r.company_name,
      color: r.color,
      logoShape: r.logo_shape,
      logoIcon: r.logo_icon,
      companyLevel: companyLevelFromXp(Number(r.company_xp) || 0).level,
      fromUsername: r.from_username,
      createdAt: r.created_at,
    }));
  }

  async create(playerId, raw) {
    const name = this._cleanName(raw?.name);
    if (!name) return { ok: false, status: 400, error: 'Firmenname: 3–28 Zeichen, nur Buchstaben, Zahlen, Leerzeichen und . _ - & !' };
    const nameKey = name.toLowerCase();
    const color = this._cleanColor(raw?.color);
    const logoShape = this._cleanShape(raw?.logoShape);
    const logoIcon = this._cleanIcon(raw?.logoIcon);
    try {
      const out = await withTransaction(this.pool, async (client) => {
        const existing = await client.query(
          'SELECT c.id FROM company_members cm JOIN companies c ON c.id = cm.company_id WHERE cm.player_id = $1',
          [playerId],
        );
        if (existing.rowCount > 0) {
          const err = new Error('ALREADY_IN_COMPANY'); err.code = 'ALREADY_IN_COMPANY'; throw err;
        }
        const dup = await client.query('SELECT id FROM companies WHERE name_key = $1', [nameKey]);
        if (dup.rowCount > 0) {
          const err = new Error('NAME_TAKEN'); err.code = 'NAME_TAKEN'; throw err;
        }
        const id = randomUUID();
        const stats = { ...DEFAULT_COMPANY_STATS, membersEver: 1 };
        const ins = await client.query(
          `INSERT INTO companies (id, name, name_key, color, logo_shape, logo_icon, created_by, stats)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING *`,
          [id, name, nameKey, color, logoShape, logoIcon, playerId, JSON.stringify(stats)],
        );
        await client.query(
          'INSERT INTO company_members (company_id, player_id, role) VALUES ($1,$2,$3)',
          [id, playerId, 'chef'],
        );
        // Offene Einladungen anderer Firmen für diesen Spieler ablehnen
        await client.query(
          "UPDATE company_invites SET status = 'abgelehnt', answered_at = now() WHERE to_player = $1 AND status = 'offen'",
          [playerId],
        );
        return ins.rows[0];
      });
      const members = await this._membersFor(out.id);
      return { ok: true, company: this._public(out, members, playerId) };
    } catch (err) {
      if (err?.code === 'ALREADY_IN_COMPANY') return { ok: false, status: 409, error: 'Du bist bereits Mitglied einer Firma. Verlasse sie zuerst.' };
      if (err?.code === 'NAME_TAKEN') return { ok: false, status: 409, error: 'Diesen Firmennamen gibt es bereits.' };
      if (err?.code === '23505') return { ok: false, status: 409, error: 'Diesen Firmennamen gibt es bereits.' };
      throw err;
    }
  }

  async _requireRole(playerId, allowed, client = this.pool) {
    const m = await this._membership(playerId, client);
    if (!m) return { error: { ok: false, status: 404, error: 'Du bist in keiner Firma.' } };
    if (!allowed.includes(m.my_role)) return { error: { ok: false, status: 403, error: 'Deine Rolle darf das nicht.' } };
    return { membership: m };
  }

  async updateSettings(playerId, raw) {
    const check = await this._requireRole(playerId, ['chef', 'manager']);
    if (check.error) return check.error;
    const m = check.membership;
    let name = m.name;
    if (raw?.name !== undefined) {
      const clean = this._cleanName(raw.name);
      if (!clean) return { ok: false, status: 400, error: 'Firmenname: 3–28 Zeichen, nur Buchstaben, Zahlen, Leerzeichen und . _ - & !' };
      name = clean;
    }
    const color = raw?.color !== undefined ? this._cleanColor(raw.color) : m.color;
    const logoShape = raw?.logoShape !== undefined ? this._cleanShape(raw.logoShape) : m.logo_shape;
    const logoIcon = raw?.logoIcon !== undefined ? this._cleanIcon(raw.logoIcon) : m.logo_icon;
    try {
      const res = await this.pool.query(
        `UPDATE companies SET name = $2, name_key = $3, color = $4, logo_shape = $5, logo_icon = $6, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [m.id, name, name.toLowerCase(), color, logoShape, logoIcon],
      );
      const members = await this._membersFor(m.id);
      return { ok: true, company: this._public(res.rows[0], members, playerId) };
    } catch (err) {
      if (err?.code === '23505') return { ok: false, status: 409, error: 'Diesen Firmennamen gibt es bereits.' };
      throw err;
    }
  }

  async invite(playerId, username) {
    const check = await this._requireRole(playerId, ['chef', 'manager']);
    if (check.error) return check.error;
    const m = check.membership;
    if (typeof username !== 'string' || !username.trim()) return { ok: false, status: 400, error: 'Bitte einen Spielernamen angeben.' };
    const key = username.trim().toLowerCase();
    const target = await this.pool.query('SELECT id, username FROM players WHERE username_key = $1', [key]);
    if (!target.rows[0]) return { ok: false, status: 404, error: 'Spieler nicht gefunden.' };
    const targetId = target.rows[0].id;
    if (targetId === playerId) return { ok: false, status: 400, error: 'Du kannst dich nicht selbst einladen.' };
    const inCompany = await this.pool.query('SELECT company_id FROM company_members WHERE player_id = $1', [targetId]);
    if (inCompany.rows[0]) return { ok: false, status: 409, error: `${target.rows[0].username} ist bereits in einer Firma.` };
    const existing = await this.pool.query(
      "SELECT id FROM company_invites WHERE company_id = $1 AND to_player = $2 AND status = 'offen'",
      [m.id, targetId],
    );
    if (existing.rows[0]) return { ok: false, status: 409, error: 'Diese Einladung ist bereits offen.' };
    await this.pool.query(
      'INSERT INTO company_invites (id, company_id, from_player, to_player) VALUES ($1,$2,$3,$4)',
      [randomUUID(), m.id, playerId, targetId],
    );
    return { ok: true, message: `Einladung an ${target.rows[0].username} gesendet.` };
  }

  async respondInvite(playerId, inviteId, accept) {
    if (typeof inviteId !== 'string') return { ok: false, status: 400, error: 'Ungültige Einladung.' };
    try {
      const out = await withTransaction(this.pool, async (client) => {
        const inv = await client.query('SELECT * FROM company_invites WHERE id = $1 FOR UPDATE', [inviteId]);
        const row = inv.rows[0];
        if (!row || row.to_player !== playerId) { const e = new Error('NOT_FOUND'); e.code = 'NOT_FOUND'; throw e; }
        if (row.status !== 'offen') { const e = new Error('CLOSED'); e.code = 'CLOSED'; throw e; }
        if (!accept) {
          await client.query("UPDATE company_invites SET status = 'abgelehnt', answered_at = now() WHERE id = $1", [inviteId]);
          return { accepted: false };
        }
        const member = await client.query('SELECT company_id FROM company_members WHERE player_id = $1', [playerId]);
        if (member.rows[0]) { const e = new Error('ALREADY'); e.code = 'ALREADY'; throw e; }
        await client.query("UPDATE company_invites SET status = 'angenommen', answered_at = now() WHERE id = $1", [inviteId]);
        await client.query(
          "UPDATE company_invites SET status = 'abgelehnt', answered_at = now() WHERE to_player = $1 AND status = 'offen'",
          [playerId],
        );
        await client.query('INSERT INTO company_members (company_id, player_id, role) VALUES ($1,$2,$3)', [row.company_id, playerId, 'mitglied']);
        const comp = await client.query('SELECT * FROM companies WHERE id = $1 FOR UPDATE', [row.company_id]);
        const stats = { ...DEFAULT_COMPANY_STATS, ...(comp.rows[0].stats || {}) };
        stats.invitesAccepted += 1;
        stats.membersEver += 1;
        await client.query('UPDATE companies SET stats = $2::jsonb, updated_at = now() WHERE id = $1', [row.company_id, JSON.stringify(stats)]);
        return { accepted: true, companyId: row.company_id };
      });
      const summary = await this.getForPlayer(playerId);
      return { ok: true, ...out, ...summary };
    } catch (err) {
      if (err?.code === 'NOT_FOUND') return { ok: false, status: 404, error: 'Einladung nicht gefunden.' };
      if (err?.code === 'CLOSED') return { ok: false, status: 409, error: 'Einladung wurde bereits beantwortet.' };
      if (err?.code === 'ALREADY') return { ok: false, status: 409, error: 'Du bist bereits in einer Firma.' };
      throw err;
    }
  }

  async setRole(playerId, targetPlayerId, role) {
    const check = await this._requireRole(playerId, ['chef']);
    if (check.error) return check.error;
    if (!COMPANY_ROLE_BY_ID[role]) return { ok: false, status: 400, error: 'Unbekannte Rolle.' };
    const m = check.membership;
    if (targetPlayerId === playerId) return { ok: false, status: 400, error: 'Die eigene Rolle kann nicht geändert werden.' };
    const target = await this.pool.query('SELECT * FROM company_members WHERE company_id = $1 AND player_id = $2', [m.id, targetPlayerId]);
    if (!target.rows[0]) return { ok: false, status: 404, error: 'Mitglied nicht gefunden.' };
    await withTransaction(this.pool, async (client) => {
      if (role === 'chef') {
        await client.query("UPDATE company_members SET role = 'manager' WHERE company_id = $1 AND player_id = $2", [m.id, playerId]);
      }
      await client.query('UPDATE company_members SET role = $3 WHERE company_id = $1 AND player_id = $2', [m.id, targetPlayerId, role]);
    });
    const summary = await this.getForPlayer(playerId);
    return { ok: true, ...summary };
  }

  async kick(playerId, targetPlayerId) {
    const check = await this._requireRole(playerId, ['chef', 'manager']);
    if (check.error) return check.error;
    const m = check.membership;
    if (targetPlayerId === playerId) return { ok: false, status: 400, error: 'Zum Verlassen bitte „Firma verlassen“ nutzen.' };
    const target = await this.pool.query('SELECT * FROM company_members WHERE company_id = $1 AND player_id = $2', [m.id, targetPlayerId]);
    if (!target.rows[0]) return { ok: false, status: 404, error: 'Mitglied nicht gefunden.' };
    if (target.rows[0].role === 'chef') return { ok: false, status: 403, error: 'Der Firmenchef kann nicht entfernt werden.' };
    if (m.my_role === 'manager' && target.rows[0].role !== 'mitglied') return { ok: false, status: 403, error: 'Manager können nur Mitglieder entfernen.' };
    await this.pool.query('DELETE FROM company_members WHERE company_id = $1 AND player_id = $2', [m.id, targetPlayerId]);
    const summary = await this.getForPlayer(playerId);
    return { ok: true, ...summary };
  }

  async leave(playerId) {
    const m = await this._membership(playerId);
    if (!m) return { ok: false, status: 404, error: 'Du bist in keiner Firma.' };
    const count = await this.pool.query('SELECT COUNT(*)::int AS n FROM company_members WHERE company_id = $1', [m.id]);
    if (m.my_role === 'chef' && count.rows[0].n > 1) {
      return { ok: false, status: 409, error: 'Übertrage zuerst die Chef-Rolle an ein Mitglied oder entferne alle Mitglieder.' };
    }
    await withTransaction(this.pool, async (client) => {
      await client.query('DELETE FROM company_members WHERE company_id = $1 AND player_id = $2', [m.id, playerId]);
      if (count.rows[0].n <= 1) await client.query('DELETE FROM companies WHERE id = $1', [m.id]);
    });
    const summary = await this.getForPlayer(playerId);
    return { ok: true, ...summary };
  }

  async dissolve(playerId) {
    const m = await this._membership(playerId);
    if (!m) return { ok: false, status: 404, error: 'Du bist in keiner Firma.' };
    if (m.my_role !== 'chef') return { ok: false, status: 403, error: 'Nur der Firmenchef kann die Firma auflösen.' };
    await withTransaction(this.pool, async (client) => {
      await client.query('DELETE FROM company_invites WHERE company_id = $1', [m.id]);
      await client.query('DELETE FROM company_members WHERE company_id = $1', [m.id]);
      await client.query('DELETE FROM companies WHERE id = $1', [m.id]);
    });
    const summary = await this.getForPlayer(playerId);
    return { ok: true, message: 'Die Firma wurde aufgelöst.', ...summary };
  }

  async cancelInvite(playerId, inviteId) {
    const check = await this._requireRole(playerId, ['chef', 'manager']);
    if (check.error) return check.error;
    await this.pool.query(
      "UPDATE company_invites SET status = 'abgebrochen', answered_at = now() WHERE id = $1 AND company_id = $2 AND status = 'offen'",
      [inviteId, check.membership.id],
    );
    const summary = await this.getForPlayer(playerId);
    return { ok: true, ...summary };
  }

  /**
   * Idempotenter Firmenbeitrag nach einem abgeschlossenen Auftrag.
   * companyId wird serverseitig aus der Mitgliedschaft des Spielers ermittelt.
   */
  async applyOrderReward(playerId, { orderId, roomCode = null, orderType = null, money = 0, xp = 0 }) {
    const m = await this._membership(playerId);
    if (!m) return { ok: false, reason: 'keine Firma' };
    const cMoney = Math.max(0, Math.floor(money));
    const cXp = Math.max(0, Math.floor(xp));
    try {
      return await withTransaction(this.pool, async (client) => {
        const ins = await client.query(
          `INSERT INTO company_rewards (order_id, company_id, room_code, order_type, money, xp)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (order_id, company_id) DO NOTHING RETURNING order_id`,
          [orderId, m.id, roomCode, orderType, cMoney, cXp],
        );
        if (ins.rowCount === 0) return { ok: false, reason: 'bereits gutgeschrieben' };
        const comp = await client.query('SELECT * FROM companies WHERE id = $1 FOR UPDATE', [m.id]);
        const row = comp.rows[0];
        const stats = { ...DEFAULT_COMPANY_STATS, ...(row.stats || {}) };
        stats.ordersCompleted += 1;
        stats.moneyEarned += cMoney;
        stats.xpEarned += cXp;
        await client.query(
          'UPDATE companies SET xp = xp + $2, money = money + $3, stats = $4::jsonb, updated_at = now() WHERE id = $1',
          [m.id, cXp, cMoney, JSON.stringify(stats)],
        );
        return { ok: true, companyId: m.id };
      });
    } catch (err) {
      console.error('[Firma] Beitragsfehler:', err?.message || err);
      return { ok: false, reason: 'Fehler' };
    }
  }

  async leaderboard(limit = 10, metric = 'xp') {
    const n = Math.min(50, Math.max(3, Math.floor(Number(limit) || 10)));
    const res = await this.pool.query(
      'SELECT * FROM companies ORDER BY xp DESC, money DESC, created_at ASC LIMIT $1',
      [n],
    );
    return res.rows.map((row, i) => {
      const lv = companyLevelFromXp(Number(row.xp) || 0);
      return {
        rank: i + 1,
        id: row.id,
        name: row.name,
        color: row.color,
        logoShape: row.logo_shape,
        logoIcon: row.logo_icon,
        level: lv.level,
        xp: lv.xp,
        money: Number(row.money) || 0,
        orders: Number(row.stats?.ordersCompleted) || 0,
        metric,
      };
    });
  }
}
