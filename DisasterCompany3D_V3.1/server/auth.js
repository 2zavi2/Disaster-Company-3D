import crypto from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import { explainDbError, isDbUnavailable } from './db.js';

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT_N = 16384, SCRYPT_R = 8, SCRYPT_P = 1, KEYLEN = 64;

const USERNAME_RE = /^[A-Za-z0-9_\-äöüÄÖÜß]{3,20}$/;
const PIN_RE = /^[0-9]{4,8}$/;
const USERNAME_HINT = 'Der Benutzername muss 3–20 Zeichen lang sein und darf nur Buchstaben, Zahlen, _ und - enthalten.';

export function normalizeUsernameKey(username) {
  return String(username || '').trim().toLowerCase();
}

export function validateUsername(raw) {
  const username = String(raw ?? '').trim();
  if (!USERNAME_RE.test(username)) return { ok: false, error: USERNAME_HINT };
  return { ok: true, username, key: username.toLowerCase() };
}

export function validatePin(raw, { optional = true } = {}) {
  if (raw === undefined || raw === null || raw === '') {
    if (optional) return { ok: true, pin: null };
    return { ok: false, error: 'Bitte gib eine PIN mit 4–8 Ziffern ein.' };
  }
  const pin = String(raw).trim();
  if (!PIN_RE.test(pin)) return { ok: false, error: 'Die PIN muss aus 4–8 Ziffern bestehen.' };
  return { ok: true, pin };
}

/** Erzeugt einen gesalzenen scrypt-Hash. Klartext-PINs werden nie gespeichert. */
export async function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(pin, salt, KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPin(pin, stored) {
  try {
    if (!stored || typeof pin !== 'string') return false;
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || expected.length !== KEYLEN) return false;
    const derived = await scryptAsync(pin, salt, KEYLEN, { N, r, p, maxmem: 64 * 1024 * 1024 });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createAuth({ pool, profiles, repo, config }) {
  const cookieName = config.cookieName;
  const sessionMs = config.sessionDays * 24 * 60 * 60 * 1000;
  const loginAttempts = new Map();

  function cookieOptions(maxAgeMs) {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      maxAge: maxAgeMs,
    };
  }

  function setSessionCookie(res, token) {
    res.cookie(cookieName, token, cookieOptions(sessionMs));
  }

  function clearSessionCookie(res) {
    res.clearCookie(cookieName, { httpOnly: true, sameSite: 'lax', secure: config.isProduction, path: '/' });
  }

  async function createSession(playerId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + sessionMs);
    await pool.query(
      'INSERT INTO sessions (token_hash, player_id, expires_at) VALUES ($1, $2, $3)',
      [hashToken(token), playerId, expiresAt],
    );
    return token;
  }

  async function resolveSession(token) {
    if (!token || typeof token !== 'string' || token.length < 20) return null;
    const res = await pool.query(
      `SELECT p.* FROM sessions s JOIN players p ON p.id = s.player_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(token)],
    );
    return res.rows[0] || null;
  }

  async function destroySession(token) {
    if (!token) return;
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  }

  async function cleanupExpiredSessions() {
    try { await pool.query('DELETE FROM sessions WHERE expires_at <= now()'); } catch { /* später erneut */ }
  }
  const sessionTimer = setInterval(cleanupExpiredSessions, 60 * 60 * 1000);
  sessionTimer.unref?.();

  // Einfacher In-Memory-Rate-Limiter für Login-Versuche
  function attemptKey(req, key) {
    return `${req.ip || 'unknown'}|${key}`;
  }
  function isRateLimited(req, key) {
    const rec = loginAttempts.get(attemptKey(req, key));
    if (!rec) return false;
    if (Date.now() > rec.resetAt) { loginAttempts.delete(attemptKey(req, key)); return false; }
    return rec.count >= 12;
  }
  function noteFailure(req, key) {
    const k = attemptKey(req, key);
    const rec = loginAttempts.get(k);
    if (!rec || Date.now() > rec.resetAt) loginAttempts.set(k, { count: 1, resetAt: Date.now() + 5 * 60 * 1000 });
    else rec.count += 1;
  }
  function resetFailures(req, key) {
    loginAttempts.delete(attemptKey(req, key));
  }
  const limitTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of loginAttempts) if (now > v.resetAt) loginAttempts.delete(k);
  }, 5 * 60 * 1000);
  limitTimer.unref?.();

  /** Express-Middleware: liest Session-Cookie und lädt den Spielstand. */
  async function attachSession(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    req.cookies = parseCookies(req.headers.cookie);
    const token = req.cookies[cookieName];
    req.sessionToken = token || null;
    if (!token) return next();
    try {
      const row = await resolveSession(token);
      if (row) req.player = profiles._adoptRow(row);
      else clearSessionCookie(res);
      next();
    } catch (err) {
      req.dbError = explainDbError(err);
      console.error('[Anmeldung] Session konnte nicht geladen werden:', req.dbError, err?.code || '');
      next();
    }
  }

  /** Socket.IO-Middleware-Helfer: liefert den Spieler zur Cookie-Session oder null. */
  async function authenticateSocket(socket) {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = cookies[cookieName];
    if (!token) return null;
    const row = await resolveSession(token);
    if (!row) return null;
    return profiles._adoptRow(row);
  }

  async function handleLogin(req, res) {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const u = validateUsername(body.username);
    if (!u.ok) return res.status(400).json({ error: u.error, code: 'INVALID_USERNAME' });
    const pv = validatePin(body.pin, { optional: true });
    if (!pv.ok) return res.status(400).json({ error: pv.error, code: 'INVALID_PIN' });

    if (isRateLimited(req, u.key)) {
      return res.status(429).json({ error: 'Zu viele Anmeldeversuche. Bitte warte 5 Minuten und versuche es erneut.', code: 'RATE_LIMITED' });
    }

    try {
      let row = await repo.findByUsernameKey(u.key);
      let created = false;
      if (!row) {
        const pinHash = pv.pin ? await hashPin(pv.pin) : null;
        try {
          row = await repo.createPlayer({ username: u.username, usernameKey: u.key, pinHash });
          created = true;
        } catch (err) {
          if (err?.code === '23505') {
            // Gleichzeitige Erstellung desselben Namens: existierenden Spielstand verwenden.
            row = await repo.findByUsernameKey(u.key);
          } else {
            throw err;
          }
        }
      }
      if (!created) {
        if (row.pin_hash) {
          if (!pv.pin || !(await verifyPin(pv.pin, row.pin_hash))) {
            noteFailure(req, u.key);
            return res.status(401).json({
              error: 'Für diesen Benutzernamen gibt es bereits einen Spielstand mit PIN. Bitte gib die richtige PIN ein.',
              code: 'PIN_REQUIRED',
              needsPin: true,
            });
          }
        }
      }
      const player = profiles._adoptRow(row);
      let token;
      try {
        token = await createSession(player.id);
      } catch (err) {
        // Anmeldung soll auch bei Session-Schreibfehler nicht mit unklarer Meldung enden.
        throw err;
      }
      resetFailures(req, u.key);
      const existedBefore = !created;
      setSessionCookie(res, token);
      return res.json({
        ok: true,
        created: !existedBefore,
        hasPin: !!player.pinHash,
        profile: profiles.publicProfile(player),
      });
    } catch (err) {
      console.error('[Anmeldung] Fehler:', explainDbError(err), err?.code || '');
      return res.status(503).json({
        error: `${explainDbError(err)} Dein Spielstand ist sicher; bitte versuche es gleich noch einmal.`,
        code: 'DB_ERROR',
      });
    }
  }

  const router = express.Router();

  router.post('/auth/login', handleLogin);

  router.get('/me', (req, res) => {
    if (req.dbError) return res.status(503).json({ error: req.dbError, code: 'DB_ERROR' });
    if (!req.player) return res.status(401).json({ error: 'Nicht angemeldet.', code: 'NOT_AUTHENTICATED' });
    return res.json({ ok: true, profile: profiles.publicProfile(req.player) });
  });

  router.post('/auth/logout', async (req, res) => {
    try {
      if (req.player) await profiles.flushNow(req.player.id, { force: true });
      if (req.sessionToken) await destroySession(req.sessionToken);
    } catch (err) {
      console.error('[Anmeldung] Abmelden:', explainDbError(err));
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  function requireAuth(req, res, next) {
    if (req.dbError) return res.status(503).json({ error: req.dbError, code: 'DB_ERROR' });
    if (!req.player) return res.status(401).json({ error: 'Bitte melde dich zuerst an.', code: 'NOT_AUTHENTICATED' });
    return next();
  }

  router.patch('/profile/settings', requireAuth, async (req, res) => {
    const result = profiles.updateSettings(req.player.id, req.body || {});
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    profiles.flush(req.player.id).catch((err) => console.error('[Spielstand] Einstellungen speichern:', explainDbError(err)));
    return res.json({ ok: true, profile: profiles.publicProfile(result.profile) });
  });

  router.post('/profile/customize', requireAuth, (req, res) => {
    const result = profiles.equip(req.player.id, req.body?.customization ?? req.body);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    profiles.flush(req.player.id).catch((err) => console.error('[Spielstand] Anpassung speichern:', explainDbError(err)));
    return res.json({ ok: true, profile: profiles.publicProfile(result.profile) });
  });

  router.post('/shop/buy', requireAuth, (req, res) => {
    const result = profiles.buyItem(req.player.id, String(req.body?.itemId || ''));
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json({
      ok: true,
      message: `„${result.item.name}“ wurde freigeschaltet.`,
      item: result.item,
      profile: profiles.publicProfile(result.profile),
    });
  });

  router.post('/profile/pin', requireAuth, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const player = req.player;
    if (isRateLimited(req, `pin:${player.usernameKey}`)) {
      return res.status(429).json({ error: 'Zu viele Versuche. Bitte warte kurz.' });
    }
    try {
      if (player.pinHash) {
        const current = typeof body.currentPin === 'string' ? body.currentPin : '';
        if (!(await verifyPin(current, player.pinHash))) {
          noteFailure(req, `pin:${player.usernameKey}`);
          return res.status(401).json({ error: 'Die aktuelle PIN ist nicht korrekt.' });
        }
      }
      const hasNew = body.pin !== undefined && body.pin !== null && body.pin !== '';
      if (!hasNew && !player.pinHash) {
        return res.status(400).json({ error: 'Bitte gib eine PIN mit 4–8 Ziffern ein.' });
      }
      let newHash = null;
      if (hasNew) {
        const pv = validatePin(body.pin, { optional: false });
        if (!pv.ok) return res.status(400).json({ error: pv.error });
        newHash = await hashPin(pv.pin);
      }
      await profiles.setPinHash(player.id, newHash);
      resetFailures(req, `pin:${player.usernameKey}`);
      return res.json({
        ok: true,
        hasPin: !!newHash,
        message: newHash ? 'PIN gespeichert. Dieser Spielstand ist jetzt geschützt.' : 'PIN entfernt. Der Spielstand ist jetzt ohne PIN erreichbar.',
        profile: profiles.publicProfile(player),
      });
    } catch (err) {
      console.error('[PIN] Fehler:', explainDbError(err), err?.code || '');
      return res.status(503).json({ error: explainDbError(err), code: 'DB_ERROR' });
    }
  });

  router.post('/profile/save', requireAuth, async (req, res) => {
    const ok = await profiles.flushNow(req.player.id, { force: true });
    if (!ok) {
      const error = profiles.lastDbError || 'Der Spielstand konnte nicht gespeichert werden.';
      return res.status(503).json({ error, code: 'DB_ERROR', saved: false });
    }
    return res.json({ ok: true, saved: true, profile: profiles.publicProfile(req.player) });
  });

  // V3.1: Aufgaben-Zentrale – erfüllte Tages-/Wochen-/Karriere-Aufgabe einlösen.
  router.post('/tasks/claim', requireAuth, (req, res) => {
    const kind = String(req.body?.kind || '');
    const taskId = String(req.body?.taskId || '');
    const result = profiles.claimTask(req.player.id, kind, taskId);
    if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
    profiles.flush(req.player.id).catch((err) => console.error('[Spielstand] Aufgabe speichern:', explainDbError(err)));
    const reward = result.reward;
    return res.json({
      ok: true,
      message: `Aufgabe eingelöst: +${reward.money} € und +${reward.xp} XP`,
      reward,
      levelUp: result.levelUp,
      profile: profiles.publicProfile(req.player),
    });
  });

  router.get('/profile/export', requireAuth, (req, res) => {
    return res.json({ ok: true, profile: profiles.publicProfile(req.player) });
  });

  router.use((req, res) => res.status(404).json({ error: 'API-Endpunkt nicht gefunden.', code: 'NOT_FOUND' }));

  return {
    router, attachSession, authenticateSocket, createSession, destroySession, resolveSession,
    setSessionCookie, clearSessionCookie, hashPin, verifyPin, requireAuth, cleanup() {
      clearInterval(sessionTimer); clearInterval(limitTimer);
    },
  };
}

export { isDbUnavailable };
