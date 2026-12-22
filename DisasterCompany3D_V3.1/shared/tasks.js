// Disaster Company 3D – V3.1 Aufgaben-Zentrale: Tages-, Wochen- und Karriere-Aufgaben.
// Der Fortschritt wird vollständig aus den bestehenden Spielstatistiken abgeleitet.
// Dadurch entstehen im Spiel und auf dem Server keine zusätzlichen Berechnungen pro Tick.

import { DEFAULT_STATS } from './catalog.js';

export const TASK_KINDS = Object.freeze(['daily', 'weekly', 'career']);
export const COLOR_BLIND_MODES = Object.freeze(['off', 'deuteranopia', 'protanopia', 'tritanopia']);
export const DAILY_TASK_COUNT = 3;
export const WEEKLY_TASK_COUNT = 3;

export const DAILY_TASK_POOL = Object.freeze([
  { id: 'daily_orders', stat: 'ordersCompleted', goal: 3, icon: '✅', title: 'Drei Aufträge erledigen', desc: 'Schließe 3 Aufträge ab – egal in welchem Modus.', reward: { money: 150, xp: 80 } },
  { id: 'daily_packages', stat: 'packagesDelivered', goal: 10, icon: '📦', title: 'Pakete auf die Reise schicken', desc: 'Liefere 10 Pakete aus.', reward: { money: 120, xp: 60 } },
  { id: 'daily_money', stat: 'moneyEarned', goal: 400, icon: '💰', title: 'Umsatz machen', desc: 'Verdiene 400 € mit erfüllten Aufträgen.', reward: { money: 100, xp: 70 } },
  { id: 'daily_drive', stat: 'distanceDriven', goal: 300, icon: '🚚', title: 'Meter sammeln', desc: 'Fahre 300 Meter mit Fahrzeugen.', reward: { money: 90, xp: 50 } },
  { id: 'daily_vehicles', stat: 'vehiclesEntered', goal: 3, icon: '🚜', title: 'Fuhrpark testen', desc: 'Benutze 3 Fahrzeuge.', reward: { money: 80, xp: 45 } },
  { id: 'daily_playtime', stat: 'playtimeSeconds', goal: 600, icon: '⏱️', title: 'Schicht einlegen', desc: 'Spiele 10 Minuten.', reward: { money: 80, xp: 40 } },
  { id: 'daily_coop', stat: 'coopsCompleted', goal: 1, icon: '🤝', title: 'Gemeinsam anpacken', desc: 'Erfülle einen Auftrag mit mindestens einer weiteren Person.', reward: { money: 140, xp: 90 } },
  { id: 'daily_repair', stat: 'vehiclesRepaired', goal: 1, icon: '🔧', title: 'Werkstatt-Einsatz', desc: 'Repariere ein Fahrzeug.', reward: { money: 110, xp: 70 } },
]);

export const WEEKLY_TASK_POOL = Object.freeze([
  { id: 'weekly_orders', stat: 'ordersCompleted', goal: 15, icon: '🏆', title: 'Wochenpensum', desc: 'Erfülle 15 Aufträge in dieser Woche.', reward: { money: 900, xp: 500 } },
  { id: 'weekly_packages', stat: 'packagesDelivered', goal: 60, icon: '📦', title: 'Paketflut', desc: 'Liefere 60 Pakete in dieser Woche aus.', reward: { money: 800, xp: 450 } },
  { id: 'weekly_money', stat: 'moneyEarned', goal: 2500, icon: '💰', title: 'Gute Woche', desc: 'Verdiene 2.500 € in dieser Woche.', reward: { money: 700, xp: 450 } },
  { id: 'weekly_drive', stat: 'distanceDriven', goal: 2500, icon: '🚚', title: 'Viel unterwegs', desc: 'Fahre 2.500 Meter in dieser Woche.', reward: { money: 600, xp: 350 } },
  { id: 'weekly_playtime', stat: 'playtimeSeconds', goal: 3600, icon: '⏱️', title: 'Volle Schicht', desc: 'Spiele 1 Stunde in dieser Woche.', reward: { money: 500, xp: 300 } },
  { id: 'weekly_vehicles', stat: 'vehiclesEntered', goal: 15, icon: '🚜', title: 'Fahrzeugprofi', desc: 'Benutze 15 Fahrzeuge in dieser Woche.', reward: { money: 500, xp: 300 } },
  { id: 'weekly_coop', stat: 'coopsCompleted', goal: 5, icon: '🤝', title: 'Teamwoche', desc: 'Erfülle 5 gemeinsame Aufträge in dieser Woche.', reward: { money: 750, xp: 450 } },
  { id: 'weekly_rounds', stat: 'roundsPlayed', goal: 4, icon: '🎬', title: 'Rundensammler', desc: 'Spiele 4 Runden bis zum Ende.', reward: { money: 600, xp: 350 } },
]);

// Karriere-Meilensteine: einmalige Ziele, die auf den Lebenszeit-Statistiken basieren.
export const CAREER_MILESTONES = Object.freeze([
  { id: 'career_first_order', stat: 'ordersCompleted', goal: 1, icon: '🌱', title: 'Erster Auftrag', desc: 'Erfülle deinen ersten Auftrag.', reward: { money: 100, xp: 60 } },
  { id: 'career_helper', stat: 'ordersCompleted', goal: 5, icon: '📋', title: 'Eingearbeitet', desc: 'Erfülle 5 Aufträge.', reward: { money: 250, xp: 150 } },
  { id: 'career_packages', stat: 'packagesDelivered', goal: 50, icon: '📦', title: 'Paketbote', desc: 'Liefere 50 Pakete aus.', reward: { money: 300, xp: 200 } },
  { id: 'career_driver', stat: 'distanceDriven', goal: 2000, icon: '🚚', title: 'Viel Fahrer', desc: 'Fahre insgesamt 2.000 Meter.', reward: { money: 300, xp: 180 } },
  { id: 'career_pro', stat: 'ordersCompleted', goal: 25, icon: '⭐', title: 'Erfahrener Logistiker', desc: 'Erfülle 25 Aufträge.', reward: { money: 600, xp: 400 } },
  { id: 'career_team', stat: 'coopsCompleted', goal: 10, icon: '🤝', title: 'Teamplayer', desc: 'Erfülle 10 gemeinsame Aufträge.', reward: { money: 500, xp: 350 } },
  { id: 'career_turnover', stat: 'moneyEarned', goal: 10000, icon: '💶', title: 'Guter Umsatz', desc: 'Verdiene insgesamt 10.000 €.', reward: { money: 700, xp: 450 } },
  { id: 'career_marathon', stat: 'playtimeSeconds', goal: 7200, icon: '⏱️', title: 'Durchhaltevermögen', desc: 'Spiele insgesamt 2 Stunden.', reward: { money: 500, xp: 300 } },
  { id: 'career_expert', stat: 'ordersCompleted', goal: 60, icon: '🎖️', title: 'Logistik-Experte', desc: 'Erfülle 60 Aufträge.', reward: { money: 1000, xp: 700 } },
  { id: 'career_legend', stat: 'ordersCompleted', goal: 150, icon: '👑', title: 'Lagermythe', desc: 'Erfülle 150 Aufträge.', reward: { money: 2000, xp: 1500 } },
]);

const DAY_MS = 86_400_000;
const pad2 = (n) => String(n).padStart(2, '0');
const cleanInt = (v) => Math.max(0, Math.floor(Number(v) || 0));

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministische Auswahl (gleicher Schlüssel = gleiche Aufgaben), ohne Zufallsquelle zur Laufzeit. */
function seededShuffle(list, seedText) {
  const out = [...list];
  let s = hashString(seedText) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Tages-Schlüssel in UTC, z. B. 2026-12-22. */
export function dayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function isoWeekInfo(now = Date.now()) {
  const d = new Date(now);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum); // Donnerstag bestimmt die ISO-Woche
  const year = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((date - yearStart) / DAY_MS) + 1) / 7);
  return { year, week, dayNum };
}

/** Wochen-Schlüssel nach ISO 8601, z. B. 2026-W52. */
export function weekKey(now = Date.now()) {
  const { year, week } = isoWeekInfo(now);
  return `${year}-W${pad2(week)}`;
}

export function msUntilNextDay(now = Date.now()) {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(0, next - now);
}

export function msUntilNextWeek(now = Date.now()) {
  const d = new Date(now);
  const dayNum = d.getUTCDay() || 7; // Montag = 1 … Sonntag = 7
  const daysLeft = (8 - dayNum) % 7 || 7;
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + daysLeft);
  return Math.max(0, next - now);
}

function templateView(t, kind) {
  return {
    id: t.id, kind, stat: t.stat, goal: t.goal, icon: t.icon, title: t.title, desc: t.desc,
    reward: { money: t.reward.money, xp: t.reward.xp },
  };
}

export function getDailyTasks(key = dayKey()) {
  return seededShuffle(DAILY_TASK_POOL, `daily:${key}`).slice(0, DAILY_TASK_COUNT).map((t) => templateView(t, 'daily'));
}

export function getWeeklyTasks(key = weekKey()) {
  return seededShuffle(WEEKLY_TASK_POOL, `weekly:${key}`).slice(0, WEEKLY_TASK_COUNT).map((t) => templateView(t, 'weekly'));
}

const CLAIMED_ID_RE = /^[a-z0-9_]{2,40}$/;

/** Bereinigt den gespeicherten Aufgaben-Zustand (Baseline, Schlüssel, eingelöste IDs). */
export function sanitizeTasksState(raw) {
  const out = {
    daily: { key: '', baseline: {}, claimed: [] },
    weekly: { key: '', baseline: {}, claimed: [] },
    career: { claimed: [] },
  };
  if (!raw || typeof raw !== 'object') return out;
  for (const kind of ['daily', 'weekly']) {
    const rec = raw[kind];
    if (!rec || typeof rec !== 'object') continue;
    if (typeof rec.key === 'string' && rec.key.length <= 16) out[kind].key = rec.key;
    if (rec.baseline && typeof rec.baseline === 'object') {
      for (const [k, v] of Object.entries(rec.baseline)) {
        if (k in DEFAULT_STATS && Number.isFinite(v) && v >= 0) out[kind].baseline[k] = Math.floor(v);
      }
    }
    if (Array.isArray(rec.claimed)) {
      out[kind].claimed = [...new Set(rec.claimed.filter((x) => typeof x === 'string' && CLAIMED_ID_RE.test(x)))].slice(0, 12);
    }
  }
  if (raw.career && Array.isArray(raw.career.claimed)) {
    out.career.claimed = [...new Set(raw.career.claimed.filter((x) => typeof x === 'string' && CLAIMED_ID_RE.test(x)))].slice(0, 32);
  }
  return out;
}

/**
 * Erstellt das Aufgaben-Board für einen Spieler. Läuft ausschließlich bei Profilabrufen,
 * Aufgabenwechseln oder beim Einlösen – nicht pro Frame oder pro Tick.
 * @returns {{ state: object, daily: object, weekly: object, career: object }}
 */
export function getTaskBoard({ stats = {}, tasksState = {}, now = Date.now() } = {}) {
  const safeStats = stats && typeof stats === 'object' ? stats : {};
  const state = sanitizeTasksState(tasksState);
  const dKey = dayKey(now);
  const wKey = weekKey(now);
  const dailyTemplates = getDailyTasks(dKey);
  const weeklyTemplates = getWeeklyTasks(wKey);

  for (const [kind, key, templates] of [['daily', dKey, dailyTemplates], ['weekly', wKey, weeklyTemplates]]) {
    const cur = state[kind];
    if (cur.key !== key) {
      // Neuer Zeitraum: Statistik-Basislinie einfrieren und alte Einlösungen zurücksetzen.
      cur.key = key;
      cur.claimed = [];
      cur.baseline = {};
      for (const t of templates) cur.baseline[t.stat] = cleanInt(safeStats[t.stat]);
    }
  }

  const buildPeriod = (kind, key, templates, resetsInMs) => ({
    key,
    resetsInMs,
    tasks: templates.map((t) => {
      const cur = state[kind];
      const curVal = cleanInt(safeStats[t.stat]);
      const base = cleanInt(cur.baseline[t.stat]);
      const progress = Math.max(0, Math.min(t.goal, curVal - base));
      const claimed = cur.claimed.includes(t.id);
      return { ...t, progress, done: progress >= t.goal, claimed, claimable: progress >= t.goal && !claimed };
    }),
  });

  const milestones = CAREER_MILESTONES.map((m) => {
    const progress = Math.max(0, Math.min(m.goal, cleanInt(safeStats[m.stat])));
    const claimed = state.career.claimed.includes(m.id);
    return {
      ...templateView(m, 'career'), progress, done: progress >= m.goal, claimed, claimable: progress >= m.goal && !claimed,
    };
  });

  return {
    state,
    daily: buildPeriod('daily', dKey, dailyTemplates, msUntilNextDay(now)),
    weekly: buildPeriod('weekly', wKey, weeklyTemplates, msUntilNextWeek(now)),
    career: { milestones, claimedCount: milestones.filter((m) => m.claimed).length, total: milestones.length },
  };
}

/** Öffentliche Client-Ansicht ohne interne Basislinien. */
export function taskBoardForClient(board) {
  return { daily: board.daily, weekly: board.weekly, career: board.career };
}

/** Sucht eine Aufgabe im Board (für das Einlösen von Belohnungen). */
export function findTaskInBoard(board, kind, taskId) {
  if (!board || !TASK_KINDS.includes(kind) || typeof taskId !== 'string') return null;
  const list = kind === 'career' ? board.career.milestones : board[kind].tasks;
  const task = list.find((t) => t.id === taskId) || null;
  return task ? { task, list } : null;
}

/** Prüft, ob eine Aufgabe eingelöst werden darf, und liefert die Belohnung. */
export function claimTaskInBoard(board, kind, taskId) {
  const found = findTaskInBoard(board, kind, taskId);
  if (!found) return { ok: false, status: 400, error: 'Diese Aufgabe gibt es nicht (mehr).' };
  const { task, list } = found;
  if (task.claimed) return { ok: false, status: 409, error: 'Diese Belohnung wurde bereits eingelöst.' };
  if (!task.done) return { ok: false, status: 400, error: 'Diese Aufgabe ist noch nicht abgeschlossen.' };
  // Eingelöst markieren (Status wird im Aufgaben-Zustand gespeichert).
  const bucket = kind === 'career' ? board.state.career : board.state[kind];
  bucket.claimed.push(task.id);
  task.claimed = true; task.claimable = false;
  if (!list.length) return { ok: false, status: 400, error: 'Diese Aufgabe gibt es nicht (mehr).' };
  return { ok: true, reward: { ...task.reward }, task };
}
