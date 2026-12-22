// Disaster Company 3D – App-Einstieg: Login, Hauptmenü, Lobby, Einstellungen, Pause.
import { NetClient, api, ApiError } from './net.js';
import { GameAudio } from './audio.js';
import { InputManager } from './input.js';
import { MenuScene, CharacterPreview } from './menu.js';
import { GameClient } from './game.js';
import {
  $, $$, esc, fmtMoney, fmtNumber, fmtDuration, fmtDate, keyLabel, isMobileDevice, graphicsFor, toast, setBusy,
  inviteLink, copyText,
} from './ui-utils.js';
import {
  DEFAULT_CONTROLS, DEFAULT_GRAPHICS, KEY_ACTIONS, SHOP_ITEMS, SHOP_BY_ID, SHOP_CATEGORIES, EVENT_INFO, GAME_VERSION,
  SABOTAGE_METHODS, PROFESSIONS, PROFESSION_BY_ID, GAME_MODES, GAME_MODE_BY_ID,
  COMPANY_COLORS, COMPANY_LOGO_ICONS, COMPANY_LOGO_SHAPES, COMPANY_ROLES,
  GRAPHICS_PRESETS, GRAPHICS_PRESET_IDS, FPS_LIMITS, applyGraphicsPreset, CHAOS_SHIFT_FREQUENCIES, ORDER_TYPE_INFO,
} from '@shared/catalog.js';
import { MAX_ORDER_CHAIN, describeOrderChain, decodeOrderChain, encodeOrderChain } from '@shared/orderChain.js';
import { getDevice, resolveGraphicsSettings, qualityLabel, recommendGraphicsFromMeasurement } from './performance.js';

const $id = (id) => document.getElementById(id);

const STAT_DEFS = [
  { key: 'ordersCompleted', label: 'Aufträge erfüllt', ico: '✅', fmt: 'num' },
  { key: 'ordersFailed', label: 'Aufträge fehlgeschlagen', ico: '⏰', fmt: 'num' },
  { key: 'packagesDelivered', label: 'Pakete geliefert', ico: '📦', fmt: 'num' },
  { key: 'packagesBroken', label: 'Pakete zerbrochen', ico: '💥', fmt: 'num' },
  { key: 'coopsCompleted', label: 'Team-Aufträge', ico: '🤝', fmt: 'num' },
  { key: 'itemsThrown', label: 'Gegenstände geworfen', ico: '🎯', fmt: 'num' },
  { key: 'playersShoved', label: 'Spieler geschubst', ico: '💨', fmt: 'num' },
  { key: 'timesRagdolled', label: 'Hin- & weggeflogen', ico: '🤸', fmt: 'num' },
  { key: 'distanceWalked', label: 'Meter gelaufen', ico: '🚶', fmt: 'm' },
  { key: 'distanceDriven', label: 'Meter gefahren', ico: '🚗', fmt: 'm' },
  { key: 'playtimeSeconds', label: 'Spielzeit', ico: '⏱️', fmt: 'dur' },
  { key: 'moneyEarned', label: 'Spielgeld verdient', ico: '💰', fmt: 'money' },
  { key: 'xpEarned', label: 'XP gesammelt', ico: '⭐', fmt: 'num' },
  { key: 'eventsSurvived', label: 'Ereignisse erlebt', ico: '⚡', fmt: 'num' },
  { key: 'vehiclesEntered', label: 'Fahrzeuge benutzt', ico: '🚜', fmt: 'num' },
];

const OUTFIT_ICONS = { outfit_jacket: '🧥', outfit_overalls: '👖', outfit_vest: '🦺', outfit_shirt: '👔', outfit_raincoat: '🧥', outfit_mechanic: '🔧', outfit_chef: '👨‍🍳', outfit_hi_vis: '🌊', outfit_security: '🛡️', outfit_manager: '💼' };
const HELMET_ICONS = { helmet_yellow: '⛑️', helmet_none: '🙂', helmet_white: '⛑️', helmet_red: '⛑️', helmet_blue: '⛑️', helmet_cap: '🧢', helmet_bucket: '🪣', helmet_gold: '👑', helmet_vr: '🥽', helmet_chef: '👨‍🍳' };
const ACC_ICONS = { acc_none: '➖', acc_glasses: '👓', acc_mustache: '🥸', acc_duck: '🦆', acc_vest: '🔆', acc_boxhat: '📦', acc_crown: '👑' };
const CAT_ICONS = Object.fromEntries(SHOP_CATEGORIES.map((c) => [c.id, c.icon]));
const VEST_ICONS = { vest_none: '➖', vest_classic: '🦺', vest_neon: '🌟', vest_led: '💡' };
const HAT_ICONS = { hat_none: '➖', hat_cap: '🧢', hat_beanie: '🎿', hat_cowboy: '🤠', hat_tophat: '🎩' };
const GLASSES_ICONS = { glasses_none: '➖', glasses_sun: '🕶️', glasses_safety: '🥽', glasses_3d: '🎬', glasses_star: '🌟', glasses_monocle: '🧐' };
const COSTUME_ICONS = { costume_none: '➖', costume_dino: '🦖', costume_robot: '🤖', costume_banana: '🍌', costume_pirate: '🏴‍☠️', costume_astro: '👨‍🚀' };
const BACKPACK_ICONS = { backpack_none: '➖', backpack_tool: '🧰', backpack_cooler: '🧊', backpack_parachute: '🪂', backpack_jet: '🚀' };
const DANCE_ICONS = { dance_none: '➖', dance_robot: '🤖', dance_floss: '🕺', dance_moonwalk: '🌙', dance_chicken: '🐔', dance_confetti: '🎊' };
const EMOTE_ICONS = { emote_none: '➖', emote_salute: '🫡', emote_clap: '👏', emote_flex: '💪', emote_spin: '🌀', emote_think: '🤔', emote_sleep: '😴' };
const SKIN_ICONS = { skin_default: '🏭', skin_company: '🔵', skin_hazard: '⚠️', skin_rusty: '🟤', skin_neon: '🟢', skin_chrome: '⚪' };
const SLOT_ICONS = { vest: VEST_ICONS, hat: HAT_ICONS, glasses: GLASSES_ICONS, costume: COSTUME_ICONS, backpack: BACKPACK_ICONS, dance: DANCE_ICONS, emote: EMOTE_ICONS, vehicle_skin: SKIN_ICONS };

function itemIcon(item) {
  if (item.category === 'outfit') return OUTFIT_ICONS[item.id] || '🧥';
  if (item.category === 'helmet') return HELMET_ICONS[item.id] || '⛑️';
  if (item.category === 'accessory') return ACC_ICONS[item.id] || '✨';
  const slot = SLOT_ICONS[item.category];
  if (slot && slot[item.id]) return slot[item.id];
  return CAT_ICONS[item.category] || '✨';
}

class App {
  constructor() {
    this.net = new NetClient();
    this.audio = new GameAudio();
    this.profile = null;
    this.device = getDevice();
    this.measuredPerf = null;
    this.gfx = graphicsFor(null);
    this.screen = 'boot';
    this.section = 'play';
    this.menuScene = null;
    this.preview = null;
    this.game = null;
    this.lobbyState = null;
    this.lastRoomState = null;
    this.rooms = [];
    this.online = 0;
    this.activeCharCat = 'color';
    this.shopCat = 'all';
    this.selectedCharItem = null;
    this.companyData = null;
    this.companyDraft = { shape: 'circle', icon: '🏭', color: '#f97316' };
    this.leaderboardData = null;
    this.roundEndTimer = null;
    this.settingsTimer = null;
    this.settingsStatusTimer = null;
    this.profileSyncTimer = null;
    this.claimingTask = false;
    this.gfxCheckRunning = false;
    this.resultTimer = null;
    this.resultCountdown = null;
    this.eventTimer = null;
    this.eventCountdown = null;
    this.orderBannerTimer = null;
    this.capturing = null;
    this.audioUnlocked = false;
    this.autoJoinCode = null;
    this.pendingJoinCode = null;
    this.connectedOnce = false;
    this.socketWaiters = [];

    this.gameCanvas = $id('game-canvas');
    document.body.classList.toggle('is-mobile', isMobileDevice());
    this.isTouch = document.body.classList.contains('is-mobile');

    try {
      const params = new URLSearchParams(window.location.search);
      const room = (params.get('room') || '').trim().toUpperCase();
      if (room) this.pendingJoinCode = room;
    } catch { /* egal */ }

    this.input = new InputManager(this.gameCanvas, DEFAULT_CONTROLS);
    this.input.setEnabled(false);
    this.bindGlobal();
    this.bindNet();
    this.bindUi();
  }

  // ============================================================ Start / Boot

  async start() {
    this.showBoot('Verbinde mit dem Server …');
    try {
      const [status, me] = await Promise.allSettled([api('/api/status', { timeoutMs: 9000 }), api('/api/me', { timeoutMs: 9000 })]);
      if (status.status === 'fulfilled') this.updateLoginStatus(status.value);
      if (me.status === 'fulfilled' && me.value?.profile) {
        this.enterSession(me.value.profile);
        return;
      }
      if (me.status === 'rejected' && me.reason instanceof ApiError && me.reason.status !== 401) {
        this.loginBootError = me.reason.message;
      } else this.loginBootError = '';
      this.showLogin();
    } catch (err) {
      this.loginBootError = err?.message || 'Der Server ist nicht erreichbar.';
      this.showLogin();
    }
  }

  showBoot(text) {
    this.screen = 'boot';
    $id('boot-screen').classList.remove('hidden');
    $id('boot-text').textContent = text || 'Lade …';
  }

  updateLoginStatus(status) {
    const dot = $id('login-status-dot');
    const text = $id('login-status-text');
    if (!dot || !text) return;
    if (status && status.db === 'ok') {
      dot.classList.add('on'); dot.classList.remove('off');
      text.textContent = `Server online · ${status.online ?? 0} Spieler aktiv · ${status.rooms?.length ?? 0} öffentliche Räume · V${status.version || GAME_VERSION}`;
    } else {
      dot.classList.add('off'); dot.classList.remove('on');
      text.textContent = status?.dbError || 'Datenbank derzeit nicht erreichbar. Bitte versuche es gleich noch einmal.';
    }
  }

  async refreshLoginStatus() {
    try { this.updateLoginStatus(await api('/api/status', { timeoutMs: 6000 })); }
    catch { const t = $id('login-status-text'); if (t) t.textContent = 'Server nicht erreichbar.'; const d = $id('login-status-dot'); if (d) { d.classList.add('off'); d.classList.remove('on'); } }
  }

  showLogin() {
    this.destroyGame(false);
    this.lobbyState = null;
    this.screen = 'login';
    this.hideAllScreens();
    $id('screen-login').classList.remove('hidden');
    $id('boot-screen').classList.add('hidden');
    this.ensureMenuScene();
    this.syncMenuMusic();
    this.setLoginError(this.loginBootError || '');
    if (window.location.search.includes('room=')) {
      const hint = $id('login-hint');
      hint.textContent = `Du wurdest zu Server ${this.pendingJoinCode} eingeladen. Melde dich an, um beizutreten.`;
      hint.classList.remove('hidden');
    }
    setTimeout(() => { if (this.screen === 'login') $id('login-username')?.focus(); }, 60);
    this.refreshLoginStatus();
  }

  setLoginError(text) {
    const el = $id('login-error');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
  }

  hideAllScreens() {
    for (const id of ['screen-login', 'screen-menu', 'screen-lobby', 'screen-game']) $id(id)?.classList.add('hidden');
  }

  unlockAudio() {
    if (this.audioUnlocked) return;
    this.audioUnlocked = true;
    try {
      Promise.resolve(this.audio.init()).then(() => { this.syncMenuMusic(); this.audio.resume(); }).catch(() => {});
    } catch { /* egal */ }
  }

  syncMenuMusic() {
    if (!this.audioUnlocked) return;
    try {
      if (this.screen === 'menu' || this.screen === 'lobby' || this.screen === 'login') this.audio.startMenuMusic();
      else this.audio.stopMenuMusic();
    } catch { /* egal */ }
  }

  /** Wendet Barrierefreiheits-Optionen (Farbenblind-Hilfe, weniger Bewegung, größere Schrift) an. */
  applyAccessibility() {
    const g = this.profile?.graphics || {};
    const root = document.documentElement;
    for (const mode of ['deuteranopia', 'protanopia', 'tritanopia']) root.classList.toggle(`cb-${mode}`, g.colorBlind === mode);
    root.classList.toggle('reduce-motion', !!g.reducedMotion);
    root.classList.toggle('large-text', !!g.largeText);
  }

  applyHudScale() {
    const p = this.profile; if (!p) return;
    this.applyAccessibility();
    const g = p.graphics || {};
    const scale = clamp(Number(g.hudScale) || 1, 0.75, 1.25);
    document.documentElement.style.setProperty('--hud-scale', String(scale));
    const mm = $id('hud-minimap');
    if (mm) mm.style.display = g.showMinimap === false ? 'none' : '';
    const touchScale = clamp(Number(p.controls?.touchScale) || 1, 0.7, 1.4);
    document.documentElement.style.setProperty('--touch-scale', String(touchScale));
  }

  /** Wird vom QualityController im Spiel aufgerufen, wenn automatisch nachgeregelt wurde. */
  onAutoQualityChanged(cfg, info) {
    if (!cfg) return;
    this.gfx = { ...this.gfx, ...cfg };
    const label = info?.direction === 'down' ? 'gesenkt' : 'erhöht';
    if (info?.label) toast(`Auto-Optimierung: ${info.label} ${label}.`, 'info', 2200);
  }

  /** Übernimmt gemessene Geräteleistung in die automatische Profilwahl. */
  setMeasuredPerf(measured) {
    if (!measured) return;
    this.measuredPerf = measured;
    if (!this.profile) return;
    const preset = this.profile.graphics?.preset || 'auto';
    if (preset === 'auto') {
      this.gfx = graphicsFor(this.profile, measured);
      this.applyMeasureToScene();
    }
  }

  applyMeasureToScene() {
    const id = 'gfx-device-info';
    const el = $id(id);
    const d = this.gfx?.device || this.device;
    if (el && d) {
      const m = this.measuredPerf;
      el.textContent = `${d.label} · ${d.cores ?? '–'} Kerne · GPU: ${d.gpu || 'unbekannt'} · Profil: ${qualityLabel(this.gfx.quality)} · Auflösung ${Math.round((this.gfx.renderScale || 1) * 100)} %${m ? ` · Messung: ${m.fpsAvg ?? '–'} FPS` : ''}`;
    }
  }

  // ============================================================ Menü-Szene

  ensureMenuScene() {
    const canvas = $id('menu-canvas');
    if (this.menuScene && this.menuScene.quality === this.gfx.quality && this.menuScene.shadows === this.gfx.shadows) return;
    if (this.menuScene) { try { this.menuScene.dispose(); } catch { /* egal */ } this.menuScene = null; }
    try {
      this.menuScene = new MenuScene(canvas, { quality: this.gfx.quality, shadows: this.gfx.shadows });
      canvas.style.display = 'block';
    } catch (err) {
      console.warn('[Menü] 3D-Hintergrund nicht verfügbar:', err);
      canvas.style.display = 'none';
    }
  }

  disposeMenuScene() {
    if (this.menuScene) { try { this.menuScene.dispose(); } catch { /* egal */ } this.menuScene = null; }
  }

  // ============================================================ Session / Login

  async submitLogin(e) {
    e.preventDefault();
    const btn = $id('login-submit');
    const username = $id('login-username').value.trim();
    const pin = $id('login-pin').value.trim();
    const errEl = $id('login-error');
    const hintEl = $id('login-hint');
    this.unlockAudio();
    this.setLoginError('');
    hintEl.classList.add('hidden');
    if (username.length < 3) { this.setLoginError('Bitte gib einen Benutzernamen mit mindestens 3 Zeichen ein.'); $id('login-username').focus(); return; }
    if (pin && !/^[0-9]{4,8}$/.test(pin)) { this.setLoginError('Die PIN muss aus 4–8 Ziffern bestehen (oder leer bleiben).'); $id('login-pin').focus(); return; }
    setBusy(btn, true, 'Anmelden …');
    try {
      const body = { username };
      if (pin) body.pin = pin;
      const res = await api('/api/auth/login', { method: 'POST', body });
      $id('login-pin').value = '';
      this.audio.ui('success');
      this.enterSession(res.profile);
      if (res.created) toast(`Willkommen, ${res.profile.username}! Dein Konto wurde erstellt.`, 'success', 4200);
      else toast(`Willkommen zurück, ${res.profile.username}!`, 'success', 3000);
      if (!res.created && !res.hasPin && pin) toast('Hinweis: Für dieses Konto war noch keine PIN gesetzt. Du kannst sie im Profil einrichten.', 'info', 4600);
      if (res.created && !pin) toast('Tipp: Richte im Profil eine PIN ein, damit niemand sonst deinen Spielstand öffnen kann.', 'info', 5200);
    } catch (err) {
      this.audio.ui('error');
      this.setLoginError(err?.message || 'Anmeldung fehlgeschlagen.');
      if (err?.needsPin || err?.code === 'PIN_REQUIRED') {
        hintEl.textContent = 'Für diesen Benutzernamen existiert bereits ein Spielstand mit PIN. Gib die richtige PIN ein.';
        hintEl.classList.remove('hidden');
        $id('login-pin').focus();
      }
    } finally {
      setBusy(btn, false);
    }
  }

  enterSession(profile) {
    this.profile = profile;
    this.gfx = graphicsFor(profile, this.measuredPerf);
    this.input.setControls(profile.controls);
    this.audio.setVolumes(profile.audio);
    this.net.connect();
    this.showMenu('play');
    this.loadLobbyList();
    if (this.pendingJoinCode) {
      const code = this.pendingJoinCode;
      this.pendingJoinCode = null;
      try { window.history.replaceState({}, '', window.location.pathname); } catch { /* egal */ }
      this.waitForSocket(6000).then((ok) => {
        if (ok && this.screen === 'menu' && !this.lobbyState) this.joinByCode(code, true);
      }).catch(() => {});
    }
  }

  waitForSocket(timeoutMs = 5000) {
    if (this.net.connected) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.socketWaiters = this.socketWaiters.filter((w) => w !== done); resolve(this.net.connected); }, timeoutMs);
      const done = (ok) => { clearTimeout(timer); resolve(ok); };
      this.socketWaiters.push(done);
    });
  }

  async logout() {
    this.unlockAudio();
    try { if (this.net.connected) await this.net.emitAck('room:leave', {}, 1500); } catch { /* egal */ }
    try { await api('/api/profile/save', { method: 'POST', body: {}, timeoutMs: 5000 }); } catch { /* egal */ }
    try { await api('/api/auth/logout', { method: 'POST', body: {}, timeoutMs: 5000 }); } catch { /* egal */ }
    this.net.close();
    this.destroyGame(false);
    this.connectedOnce = false;
    this.lobbyState = null;
    this.lastRoomState = null;
    this.profile = null;
    this.applyAccessibility();
    this.audio.stopAllEngines();
    $id('login-username').value = '';
    $id('login-pin').value = '';
    this.showLogin();
  }

  // ============================================================ Netzwerk

  bindNet() {
    this.net.statusListeners.add(({ connected, ping, detail }) => {
      this.updateTopPing();
      const banner = $id('conn-banner');
      const show = !!this.profile && !connected && this.screen !== 'login' && this.screen !== 'boot';
      if (banner) {
        banner.classList.toggle('hidden', !show);
        if (show) banner.textContent = detail === 'io client disconnect' ? '⚠️ Verbindung getrennt.' : '⚠️ Verbindung zum Server verloren – versuche erneut zu verbinden …';
      }
      if (connected) {
        const waiters = this.socketWaiters; this.socketWaiters = [];
        for (const w of waiters) w(true);
        if (this.connectedOnce && this.profile) {
          try { this.net.socket.emit('lobby:list'); } catch { /* egal */ }
          // Nach einem Verbindungsabbruch prüfen, ob Lobby/Runde auf dem Server noch existieren.
          // (Nach einem Server-Neustart sind die In-Memory-Räume weg und es kommt keine Antwort.)
          if (this.screen === 'lobby' || this.screen === 'game') {
            this.roomCheckPending = true;
            try { this.net.socket.emit('room:state:request'); } catch { /* egal */ }
            if (this.roomCheckTimer) clearTimeout(this.roomCheckTimer);
            this.roomCheckTimer = setTimeout(() => {
              this.roomCheckTimer = null;
              if (!this.roomCheckPending) return;
              this.roomCheckPending = false;
              toast('Der Raum ist auf dem Server nicht mehr vorhanden. Du kehrst zum Hauptmenü zurück.', 'warn', 6000);
              this.hidePause();
              this.destroyGame(true);
              this.lobbyState = null;
              this.lastRoomState = null;
              if (this.screen !== 'menu') this.showMenu('play');
            }, 3500);
          }
        }
        this.connectedOnce = true;
      }
    });
    const on = (ev, fn) => this.net.on(ev, fn);
    on('lobby:list', (d) => {
      this.rooms = Array.isArray(d?.rooms) ? d.rooms : [];
      this.online = Number(d?.online) || 0;
      this.renderServers();
      this.renderHeroStats();
      this.refreshLoginStatus();
    });
    on('room:state', (s) => this.onRoomState(s));
    on('game:init', (p) => this.startGame(p));
    on('game:returnedToLobby', () => this.returnToLobbyUi());
    on('round:ended', (r) => this.onRoundEnded(r));
    on('profile:update', (d) => { if (d?.profile) this.applyProfile(d.profile); });
    on('room:kicked', (d) => this.onRoomClosed(d, 'Du wurdest vom Host aus dem Raum entfernt.'));
    on('room:closed', (d) => this.onRoomClosed(d, d?.reason || 'Der Raum wurde geschlossen.'));
    on('chat:message', (m) => this.onLobbyChat(m));
    on('server:shutdown', (d) => toast(d?.reason || 'Der Server wird neu gestartet …', 'warn', 5000));
    on('connect_error', () => this.updateTopPing());
  }

  onRoomState(s) {
    if (!s || !this.profile) return;
    this.roomCheckPending = false;
    if (this.roomCheckTimer) { clearTimeout(this.roomCheckTimer); this.roomCheckTimer = null; }
    this.lastRoomState = s;
    this.lobbyState = s;
    if (s.state === 'lobby' || s.state === 'waiting') {
      if (this.game) this.destroyGame(false);
      if (this.screen === 'lobby' || this.screen === 'menu') this.showLobby(s);
      return;
    }
    // Runde läuft / startet: In der Lobby nur den Status aktualisieren; game:init folgt gleich.
    if (this.screen === 'lobby' && !this.game) this.updateLobbyHeader();
  }

  onRoomClosed(d, fallbackReason) {
    const reason = d?.reason || fallbackReason || 'Der Raum wurde geschlossen.';
    this.roomCheckPending = false;
    if (this.roomCheckTimer) { clearTimeout(this.roomCheckTimer); this.roomCheckTimer = null; }
    toast(reason, 'warn', 5000);
    this.audio.ui('error');
    this.hidePause();
    this.destroyGame(true);
    this.lobbyState = null;
    this.lastRoomState = null;
    if (this.screen !== 'menu') this.showMenu('play');
    else this.loadLobbyList();
  }

  onLobbyChat(m) {
    if (!m) return;
    if (this.screen === 'lobby' && this.lobbyState && !this.game) {
      this.lobbyState.chatHistory = this.lobbyState.chatHistory || [];
      this.lobbyState.chatHistory.push(m);
      if (this.lobbyState.chatHistory.length > 30) this.lobbyState.chatHistory.shift();
      this.appendLobbyChat(m);
    }
  }

  loadLobbyList() {
    if (this.net.connected) { try { this.net.emit('lobby:list'); } catch { /* egal */ } }
  }

  async syncProfile() {
    if (!this.profile) return;
    try {
      let res;
      if (this.net.connected) res = await this.net.emitAck('profile:sync', {}, 5000);
      else res = await api('/api/me');
      if (res?.profile) this.applyProfile(res.profile);
    } catch { /* egal */ }
  }

  syncProfileSoon(delay = 500) {
    if (this.profileSyncTimer) clearTimeout(this.profileSyncTimer);
    this.profileSyncTimer = setTimeout(() => { this.profileSyncTimer = null; this.syncProfile(); }, delay);
  }

  // ============================================================ Screens

  showMenu(section = null) {
    this.screen = 'menu';
    this.hideAllScreens();
    $id('boot-screen').classList.add('hidden');
    $id('screen-menu').classList.remove('hidden');
    this.hidePause();
    this.ensureMenuScene();
    this.syncMenuMusic();
    this.applyProfileToUi();
    this.setSection(section || this.section || 'play');
    this.updateTopPing();
  }

  showLobby(state) {
    this.lobbyState = state;
    this.screen = 'lobby';
    this.hideAllScreens();
    $id('boot-screen').classList.add('hidden');
    $id('screen-lobby').classList.remove('hidden');
    this.hidePause();
    this.ensureMenuScene();
    this.syncMenuMusic();
    this.renderLobby(state);
    this.updateTopPing();
  }

  updateTopPing() {
    const text = $id('top-ping-text'); const dot = $id('top-ping-dot');
    if (!text || !dot) return;
    if (this.net.connected) {
      text.textContent = `Online · ${this.net.pingMs || '–'} ms`;
      dot.classList.add('on'); dot.classList.remove('off');
    } else {
      text.textContent = 'Verbindung …';
      dot.classList.add('off'); dot.classList.remove('on');
    }
  }

  // ============================================================ Login/UI-Bindings

  bindGlobal() {
    const unlock = () => this.unlockAudio();
    document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    document.addEventListener('keydown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return;
      const ae = document.activeElement;
      const aeType = String(ae?.type || 'text').toLowerCase();
      // Nur echte Textfelder/Auswahlfelder schlucken Escape – Regler, Schalter und Buttons nicht.
      const textLike = !!ae && (ae.isContentEditable || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT'
        || (ae.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(aeType)));
      if (textLike) return;
      if (this.capturing) return;
      if (this.screen === 'game' && this.game?.paused) { e.preventDefault(); this.resumeGame(); }
      else if (!$id('order-result').classList.contains('hidden')) this.hideOrderResult();
    });
    setInterval(() => {
      if (this.profile && this.screen !== 'login' && this.screen !== 'boot') this.updateTopPing();
      if (this.screen === 'menu' && this.section === 'servers' && this.net.connected) { try { this.net.socket.emit('lobby:list'); } catch { /* egal */ } }
    }, 4000);
    window.addEventListener('beforeunload', () => {
      if (this.profile && this.net.connected) {
        try { this.net.connected && navigator.sendBeacon && navigator.sendBeacon('/api/profile/save', new Blob(['{}'], { type: 'application/json' })); } catch { /* egal */ }
      }
    });
  }

  bindUi() {
    $id('login-form').addEventListener('submit', (e) => this.submitLogin(e));
    $id('login-username').addEventListener('input', () => this.setLoginError(''));
    $id('login-pin').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 8); });
    $id('boot-retry')?.addEventListener('click', () => this.start());

    $$('.nav-btn').forEach((btn) => btn.addEventListener('click', () => { this.audio.ui('click'); this.setSection(btn.dataset.section); }));
    $$('[data-goto]').forEach((btn) => btn.addEventListener('click', () => this.setSection(btn.dataset.goto)));
    $id('menu-logout').addEventListener('click', () => this.logout());
    $id('profile-logout').addEventListener('click', () => this.logout());
    $id('btn-quick-create').addEventListener('click', (e) => this.quickCreate(e.currentTarget));

    // Server erstellen
    $id('create-form').addEventListener('submit', (e) => this.submitCreate(e));
    // Server beitreten
    $id('join-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); });
    $id('join-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $id('join-code').value.trim().toUpperCase();
      if (code.length < 4) { this.setJoinError('Bitte gib einen gültigen Servercode ein.'); return; }
      this.joinByCode(code, false);
    });
    $id('join-code').addEventListener('input', () => this.setJoinError(''));
    $id('servers-refresh').addEventListener('click', () => { this.audio.ui('click'); this.loadLobbyList(); this.renderServers(); });

    // Charakter / Shop
    $id('char-cats').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-char-cat]');
      if (!tab) return;
      this.activeCharCat = tab.dataset.charCat;
      this.selectedCharItem = null;
      this.audio.ui('click');
      this.renderCharacterSection();
    });
    $id('char-items').addEventListener('click', (e) => {
      const card = e.target.closest('[data-char-item]');
      if (!card) return;
      const item = SHOP_BY_ID[card.dataset.charItem];
      if (!item || !this.profile) return;
      this.selectedCharItem = item.id;
      if (this.profile.unlockedItems.includes(item.id)) {
        if (this.profile.customization[item.category] !== item.id) this.equipItem(item, false);
        else this.renderCharacterSection();
      } else {
        this.audio.ui('click');
        this.renderCharacterSection();
      }
    });
    // 3D-Charaktereditor: Drehen per Knöpfen und Ziehen
    $id('char-rot-left')?.addEventListener('click', () => { if (this.preview) { this.preview.setYaw((this.preview.manualYaw ?? 0) - 0.45); this.audio.ui('click'); } });
    $id('char-rot-right')?.addEventListener('click', () => { if (this.preview) { this.preview.setYaw((this.preview.manualYaw ?? 0) + 0.45); this.audio.ui('click'); } });
    $id('char-rot-auto')?.addEventListener('click', () => { if (this.preview) { this.preview.setYaw(null); this.audio.ui('click'); } });
    $id('char-reset-view')?.addEventListener('click', () => { if (this.preview) { this.preview.setYaw(0); this.audio.ui('click'); } });
    {
      const pv = $id('char-preview-canvas');
      if (pv) {
        let drag = null;
        pv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, yaw: this.preview?.manualYaw ?? 0 }; try { pv.setPointerCapture(e.pointerId); } catch { /* egal */ } });
        pv.addEventListener('pointermove', (e) => { if (!drag || !this.preview) return; this.preview.setYaw(drag.yaw + (e.clientX - drag.x) * 0.011); });
        const endDrag = () => { drag = null; };
        pv.addEventListener('pointerup', endDrag);
        pv.addEventListener('pointercancel', endDrag);
      }
    }
    $id('char-selected').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-char-action]');
      if (!btn) return;
      const item = SHOP_BY_ID[btn.dataset.itemId];
      if (!item) return;
      if (btn.dataset.charAction === 'equip') this.equipItem(item);
      else if (btn.dataset.charAction === 'buy') this.buyItem(item);
    });
    $id('shop-filters').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-shop-cat]');
      if (!tab) return;
      this.shopCat = tab.dataset.shopCat;
      this.audio.ui('click');
      this.renderShop();
    });
    $id('shop-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-shop-action]');
      if (!btn) return;
      const item = SHOP_BY_ID[btn.dataset.itemId];
      if (!item) return;
      if (btn.dataset.shopAction === 'equip') this.equipItem(item);
      else if (btn.dataset.shopAction === 'buy') this.buyItem(item);
    });

    // PIN
    $id('pin-form').addEventListener('submit', (e) => this.submitPin(e));
    $id('pin-remove').addEventListener('click', () => this.removePin());
    $id('pin-new').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 8); });
    $id('pin-current').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 8); });

    // Einstellungen
    this.bindSettings();
    this.bindPauseGraphics();
    this.bindLobbyChain();
    $id('tasks-root')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-claim-kind]');
      if (!btn) return;
      this.claimTask(btn.dataset.claimKind, btn.dataset.claimId, btn);
    });
    $id('tasks-refresh')?.addEventListener('click', async () => {
      this.audio.ui('click');
      await this.syncProfile();
      if (this.section === 'tasks') this.renderTasks();
    });
    $id('pause-resume').addEventListener('click', () => { this.audio.ui('click'); this.resumeGame(); });
    $id('pause-leave').addEventListener('click', (e) => { this.audio.ui('click'); this.leaveRoomAndMenu(e.currentTarget); });
    $id('pause-guide-toggle').addEventListener('click', () => { this.audio.ui('click'); $id('pause-controls').classList.toggle('hidden'); });
    $id('pause-return-lobby').addEventListener('click', async (e) => {
      const btn = e.currentTarget; setBusy(btn, true, 'Wechsle …');
      try { const res = await this.net.emitAck('room:returnToLobby', {}); if (res && res.ok === false) toast(res.error || 'Konnte nicht zur Lobby zurückkehren.', 'warn'); }
      catch (err) { toast(err?.message || 'Konnte nicht zur Lobby zurückkehren.', 'warn'); }
      finally { setBusy(btn, false); }
    });
    $id('pause-event').addEventListener('click', async (e) => {
      const btn = e.currentTarget; setBusy(btn, true, 'Löse aus …');
      const type = $id('pause-event-type').value || null;
      try {
        const res = await this.net.emitAck('room:triggerEvent', { type });
        if (res?.ok) { this.audio.ui('success'); this.resumeGame(); }
        else toast(res?.error || 'Ereignis konnte nicht ausgelöst werden.', 'warn');
      } catch (err) { toast(err?.message || 'Ereignis konnte nicht ausgelöst werden.', 'warn'); }
      finally { setBusy(btn, false); }
    });
    $id('pause-camera')?.addEventListener('click', () => { this.audio.ui('click'); this.game?._cycleCamera?.(); });
    $id('pause-debug')?.addEventListener('click', () => { this.audio.ui('click'); this.game?.toggleDebug?.(); });
    $id('pause-photo')?.addEventListener('click', () => { this.audio.ui('click'); this.hidePause(); if (this.game) { this.game.setPaused(false); this.game.togglePhotoMode?.(true); } });
    $id('round-end-close')?.addEventListener('click', () => { this.audio.ui('click'); this.hideRoundEnd(); });
    $id('company-refresh')?.addEventListener('click', () => { this.audio.ui('click'); this.loadCompany(true); });
    $id('leaderboard-refresh')?.addEventListener('click', () => { this.audio.ui('click'); this.loadLeaderboard(true); });
    $id('company-root')?.addEventListener('click', (e) => this.onCompanyClick(e));
    $id('company-root')?.addEventListener('submit', (e) => this.onCompanySubmit(e));
    $id('company-root')?.addEventListener('change', async (e) => {
      const sel = e.target.closest?.('[data-co-role-select]');
      if (!sel) return;
      try {
        await api('/api/companies/role', { method: 'POST', body: { playerId: sel.dataset.coRoleSelect, role: sel.value } });
        toast('Rolle aktualisiert.', 'success', 2200);
      } catch (err) {
        toast(err?.message || 'Rolle konnte nicht geändert werden.', 'error', 3000);
      }
      await this.loadCompany(true);
    });
    // Pausenmenü: alle Ereignisse aus dem Katalog
    {
      const sel = $id('pause-event-type');
      if (sel) sel.innerHTML = '<option value="">🎲 Zufälliges Ereignis</option>' + Object.entries(EVENT_INFO).map(([id, ev]) => `<option value="${esc(id)}">${esc(ev.icon || '⚡')} ${esc(ev.name)}</option>`).join('');
    }
    // Lobby: Kartenabstimmung
    $id('lobby-vote')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-vote-map]');
      if (!btn) return;
      this.audio.ui('click');
      try {
        const res = await this.net.emitAck('room:voteMap', { mapId: btn.dataset.voteMap });
        if (res && res.ok === false) toast(res.error || 'Abstimmung fehlgeschlagen.', 'warn', 2600);
        else toast(`Stimme für „${btn.dataset.voteName || 'Karte'}“ gespeichert.`, 'success', 2000);
      } catch (err) { toast(err?.message || 'Abstimmung fehlgeschlagen.', 'warn'); }
    });
    $id('order-result').addEventListener('click', (e) => { if (e.target.id === 'order-result') this.hideOrderResult(); });
    $id('result-close').addEventListener('click', () => { this.audio.ui('click'); this.hideOrderResult(); });
    $id('hud-pause-btn').addEventListener('click', (e) => { e.currentTarget.blur(); this.openPause(); });
    $id('hud-mute-btn').addEventListener('click', (e) => { e.currentTarget.blur(); this.toggleMute(); });
    $id('mobile-chat-btn').addEventListener('click', (e) => { e.currentTarget.blur(); if (this.game && !this.game.paused) this.game.openChat(); });
    $id('event-banner').addEventListener('click', () => this.hideEventBanner());

    // Lobby
    $id('lobby-copy').addEventListener('click', async () => {
      const code = this.lobbyState?.code || '';
      if (!code) return;
      toast(await copyText(code) ? `Servercode ${code} kopiert.` : `Servercode: ${code}`, 'info', 2400);
    });
    $id('lobby-copy-link').addEventListener('click', async () => {
      const code = this.lobbyState?.code || '';
      if (!code) return;
      const link = inviteLink(code);
      toast(await copyText(link) ? 'Einladungslink kopiert – einfach im Chat teilen!' : `Link: ${link}`, 'info', 3200);
    });
    $id('lobby-leave').addEventListener('click', async (e) => {
      this.unlockAudio();
      await this.leaveRoomAndMenu(e.currentTarget);
    });
    $id('lobby-start').addEventListener('click', async (e) => {
      const btn = e.currentTarget; setBusy(btn, true, 'Starte Runde …');
      try {
        const res = await this.net.emitAck('room:start', {});
        if (res && res.ok === false) { toast(res.error || 'Runde konnte nicht gestartet werden.', 'warn'); this.audio.ui('error'); }
        else this.audio.ui('success');
      } catch (err) { toast(err?.message || 'Runde konnte nicht gestartet werden.', 'warn'); this.audio.ui('error'); }
      finally { setBusy(btn, false); this.updateLobbyHeader(); }
    });
    $id('lobby-players').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-kick]');
      if (!btn) return;
      const name = btn.dataset.kickName || 'Spieler';
      if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Wirklich?'; setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = '0'; btn.textContent = 'Entfernen'; } }, 2600); return; }
      try {
        const res = await this.net.emitAck('room:kick', { playerId: btn.dataset.kick });
        if (res && res.ok === false) toast(res.error || 'Spieler konnte nicht entfernt werden.', 'warn');
        else toast(`${name} wurde aus dem Raum entfernt.`, 'info', 2400);
      } catch (err) { toast(err?.message || 'Spieler konnte nicht entfernt werden.', 'warn'); }
    });
    $id('lobby-settings-save').addEventListener('click', (e) => this.saveLobbySettings(e.currentTarget));
    $id('lobby-chat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = $id('lobby-chat-input'); const text = inp.value.trim(); if (!text) return; inp.value = '';
      try { const res = await this.net.emitAck('chat:send', { text }); if (res && res.ok === false && res.error) toast(res.error, 'warn', 2200); }
      catch (err) { toast(err?.message || 'Nachricht konnte nicht gesendet werden.', 'warn'); }
    });
  }

  // ============================================================ Screens: Menu sections

  setSection(name) {
    if (!this.profile) return;
    this.section = name;
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.section === name));
    $$('.menu-section').forEach((s) => s.classList.toggle('hidden', s.dataset.section !== name));
    const content = document.querySelector('.menu-content');
    if (content) content.scrollTop = 0;
    if (name === 'servers') { this.renderServers(); this.loadLobbyList(); }
    else if (name === 'character') { this.ensurePreview(); this.renderCharacterSection(); requestAnimationFrame(() => this.preview?.resize()); }
    else if (name === 'shop') this.renderShop();
    else if (name === 'profile') this.renderProfile();
    else if (name === 'stats') this.renderStats();
    else if (name === 'settings') this.renderSettings();
    else if (name === 'guide') this.renderGuide();
    else if (name === 'company') this.loadCompany();
    else if (name === 'leaderboard') this.loadLeaderboard();
    else if (name === 'tasks') this.renderTasks();
    else if (name === 'play') this.renderHeroStats();
  }

  applyProfileToUi() {
    if (!this.profile) return;
    const p = this.profile;
    const set = (id, text) => { const el = $id(id); if (el) el.textContent = text; };
    set('top-money', `💰 ${fmtMoney(p.money)}`);
    set('top-level', `Lv. ${p.level} · ${p.rank}`);
    set('top-user', `👤 ${p.username}`);
    set('play-username', p.username);
    set('hud-money', fmtMoney(p.money));
    set('hud-level', `Lv. ${p.level} · ${p.rank}`);
    this.applyHudScale();
    const muteBtn = $id('hud-mute-btn'); if (muteBtn) muteBtn.textContent = p.audio?.muted ? '🔇' : '🔊';
    this.renderHeroStats();
    this.renderProfile();
    this.renderStats();
    if (this.section === 'character' && this.screen === 'menu') this.renderCharacterSection();
    if (this.section === 'shop' && this.screen === 'menu') this.renderShop();
    if (this.section === 'guide' && this.screen === 'menu') this.renderGuide();
    if (this.section === 'settings' && this.screen === 'menu') this.renderSettings();
    if (this.section === 'tasks' && this.screen === 'menu') this.renderTasks();
  }

  applyProfile(profile) {
    if (!profile) return;
    const oldQuality = this.gfx.quality, oldShadows = this.gfx.shadows;
    this.profile = profile;
    this.applyAccessibility();
    this.gfx = graphicsFor(profile, this.measuredPerf);
    this.input.setControls(profile.controls);
    this.audio.setVolumes(profile.audio);
    if (this.game) {
      const m = $id('hud-money'); if (m) m.textContent = fmtMoney(profile.money);
      const l = $id('hud-level'); if (l) l.textContent = `Lv. ${profile.level} · ${profile.rank}`;
    }
    if (this.screen !== 'game') {
      this.applyProfileToUi();
      if (this.screen === 'menu' && (oldQuality !== this.gfx.quality || oldShadows !== this.gfx.shadows)) this.ensureMenuScene();
    }
  }

  renderHeroStats() {
    if (!this.profile) return;
    const p = this.profile;
    const el = $id('hero-stats');
    if (!el) return;
    el.innerHTML = `
      <div class="hero-stat"><b>${esc(p.rank)}</b><span>Level ${esc(p.level)}</span></div>
      <div class="hero-stat"><b>${fmtMoney(p.money)}</b><span>Spielgeld</span></div>
      <div class="hero-stat"><b>${fmtNumber(p.completedOrders || 0)}</b><span>Aufträge erfüllt</span></div>
      <div class="hero-stat"><b>${esc(fmtDuration(p.playtimeSeconds || 0))}</b><span>Spielzeit</span></div>
      <div class="hero-stat"><b>${esc(this.online || 0)}</b><span>Spieler online</span></div>
      <div class="hero-stat"><b>${esc(this.rooms.length || 0)}</b><span>öffentliche Räume</span></div>`;
  }

  // ---------- Charakter & Shop ----------

  ensurePreview() {
    if (!this.profile) return;
    if (this.preview && this.preview.quality === this.gfx.quality) return;
    if (this.preview) { try { this.preview.dispose(); } catch { /* egal */ } this.preview = null; }
    try {
      this.preview = new CharacterPreview($id('char-preview-canvas'), { quality: this.gfx.quality, shadows: false, customization: this.profile.customization });
    } catch (err) {
      console.warn('[Charakter] Vorschau nicht verfügbar:', err);
      this.preview = null;
    }
  }

  swatchHtml(item) {
    if (item.category === 'color') return `<span class="item-swatch" style="background:${esc(item.value)}"></span>`;
    if (item.category === 'vehicle_skin' && item.value) return `<span class="item-swatch" style="box-shadow: inset 0 0 0 5px ${esc(item.value)}">${itemIcon(item)}</span>`;
    if (item.category === 'vest' && item.id === 'vest_classic') return `<span class="item-swatch" style="box-shadow: inset 0 0 0 5px #f97316">${itemIcon(item)}</span>`;
    if (item.category === 'vest' && item.id === 'vest_neon') return `<span class="item-swatch" style="box-shadow: inset 0 0 0 5px #bef264">${itemIcon(item)}</span>`;
    if (item.category === 'helmet' && item.value) return `<span class="item-swatch" style="box-shadow: inset 0 0 0 4px ${esc(item.value)}, inset 0 0 0 5px rgba(0,0,0,.25)">${itemIcon(item)}</span>`;
    return `<span class="item-swatch">${itemIcon(item)}</span>`;
  }

  renderCharacterSection() {
    const p = this.profile; if (!p) return;
    const moneyEl = $id('char-money'); if (moneyEl) moneyEl.textContent = `💰 ${fmtMoney(p.money)}`;
    const nameEl = $id('char-preview-name'); if (nameEl) nameEl.textContent = `${p.username} · ${p.rank}`;
    const cats = $id('char-cats');
    if (cats) cats.innerHTML = SHOP_CATEGORIES.map((c) => `<button class="tab${c.id === this.activeCharCat ? ' active' : ''}" data-char-cat="${c.id}">${c.icon || ''} ${esc(c.name)}</button>`).join('');
    const items = SHOP_ITEMS.filter((i) => i.category === this.activeCharCat);
    const grid = $id('char-items');
    const owned = new Set(p.unlockedItems || []);
    const equippedId = p.customization[this.activeCharCat];
    if (grid) {
      grid.innerHTML = items.map((item) => {
        const isOwned = owned.has(item.id), isEq = equippedId === item.id;
        return `<button class="item-card${isEq ? ' equipped' : ''}${isOwned ? '' : ' locked'}${this.selectedCharItem === item.id ? ' selected' : ''}" data-char-item="${esc(item.id)}">
          ${this.swatchHtml(item)}
          <span class="item-name">${esc(item.name)}</span>
          <span class="item-desc">${esc(item.desc)}</span>
          <span class="item-foot">${isEq ? '<span class="item-badge eq">Ausgerüstet</span>' : isOwned ? '<span class="item-badge">Freigeschaltet</span>' : `<span class="item-price${p.money < item.price ? ' cant' : ''}">${fmtMoney(item.price)}</span>`}${!isOwned && !isEq ? '<span class="muted small">Kaufen</span>' : ''}</span>
        </button>`;
      }).join('');
    }
    // Auswahl / Kaufbereich
    const selEl = $id('char-selected');
    if (selEl) {
      let item = this.selectedCharItem ? SHOP_BY_ID[this.selectedCharItem] : null;
      if (item && item.category !== this.activeCharCat) item = null;
      if (!item) item = SHOP_BY_ID[equippedId] || items[0];
      if (!item) { selEl.innerHTML = ''; return; }
      const isOwned = owned.has(item.id), isEq = p.customization[item.category] === item.id;
      const canAfford = p.money >= item.price;
      let action = '';
      if (isEq) action = `<button class="btn btn-ghost" disabled>✓ Ausgerüstet</button>`;
      else if (isOwned) action = `<button class="btn btn-primary" data-char-action="equip" data-item-id="${esc(item.id)}">Ausrüsten</button>`;
      else action = `<button class="btn btn-primary" data-char-action="buy" data-item-id="${esc(item.id)}" ${canAfford ? '' : 'disabled'}>${canAfford ? `Kaufen – ${fmtMoney(item.price)}` : `Zu wenig Geld (${fmtMoney(item.price)})`}</button>`;
      selEl.innerHTML = `<div class="char-selected-info"><strong>${esc(item.name)} ${isEq ? '<span class="item-badge eq">aktiv</span>' : ''}</strong><span>${esc(item.desc)}${isOwned ? '' : ` · Preis: ${fmtMoney(item.price)} · Dein Guthaben: ${fmtMoney(p.money)}`}</span></div><div class="char-selected-actions">${action}</div>`;
    }
  }

  renderShop() {
    const p = this.profile; if (!p) return;
    const moneyEl = $id('shop-money'); if (moneyEl) moneyEl.textContent = `💰 ${fmtMoney(p.money)}`;
    const filters = $id('shop-filters');
    if (filters) {
      filters.innerHTML = `<button class="tab${this.shopCat === 'all' ? ' active' : ''}" data-shop-cat="all">Alle (${SHOP_ITEMS.length})</button>` +
        SHOP_CATEGORIES.map((c) => `<button class="tab${this.shopCat === c.id ? ' active' : ''}" data-shop-cat="${c.id}">${c.icon || ''} ${esc(c.name)}</button>`).join('');
    }
    const grid = $id('shop-grid'); if (!grid) return;
    const owned = new Set(p.unlockedItems || []);
    const list = SHOP_ITEMS.filter((i) => this.shopCat === 'all' || i.category === this.shopCat);
    grid.innerHTML = list.map((item) => {
      const isOwned = owned.has(item.id);
      const isEq = p.customization[item.category] === item.id;
      const canAfford = p.money >= item.price;
      let btn;
      if (isEq) btn = `<button class="btn btn-ghost btn-sm" disabled>✓ Ausgerüstet</button>`;
      else if (isOwned) btn = `<button class="btn btn-secondary btn-sm" data-shop-action="equip" data-item-id="${esc(item.id)}">Ausrüsten</button>`;
      else btn = `<button class="btn ${canAfford ? 'btn-primary' : 'btn-ghost'} btn-sm" data-shop-action="buy" data-item-id="${esc(item.id)}" ${canAfford ? '' : 'disabled'}>${canAfford ? `Kaufen – ${fmtMoney(item.price)}` : `Nicht genug Geld (${fmtMoney(item.price)})`}</button>`;
      return `<div class="shop-card${isEq ? ' equipped' : ''}">
        <div class="shop-card-top">${this.swatchHtml(item)}<div><h4>${esc(item.name)}</h4><span class="muted small">${esc(SHOP_CATEGORIES.find((c) => c.id === item.category)?.name || '')}${item.price === 0 ? ' · Gratis' : ` · ${fmtMoney(item.price)}`}</span></div></div>
        <p class="item-desc">${esc(item.desc)}</p>${btn}</div>`;
    }).join('');
  }

  async equipItem(item, announce = true) {
    if (!this.profile) return;
    if (!this.profile.unlockedItems.includes(item.id)) return;
    try {
      const res = await api('/api/profile/customize', { method: 'POST', body: { customization: { [item.category]: item.id } } });
      if (res?.profile) {
        this.applyProfile(res.profile);
        if (this.preview) this.preview.setCustomization(res.profile.customization);
        this.selectedCharItem = item.id;
        if (this.section === 'character') this.renderCharacterSection();
        if (this.section === 'shop') this.renderShop();
        this.audio.ui('click');
        if (announce) toast(`„${item.name}“ ausgerüstet.`, 'success', 2000);
      }
    } catch (err) {
      this.audio.ui('error');
      toast(err?.message || 'Ausrüsten fehlgeschlagen.', 'warn');
    }
  }

  async buyItem(item) {
    if (!this.profile) return;
    const p = this.profile;
    if (p.unlockedItems.includes(item.id)) { this.equipItem(item); return; }
    if (p.money < item.price) { this.audio.ui('error'); toast(`Nicht genug Spielgeld. Es fehlen ${fmtMoney(item.price - p.money)}.`, 'warn'); return; }
    try {
      const res = await api('/api/shop/buy', { method: 'POST', body: { itemId: item.id } });
      this.audio.ui('success');
      if (res?.profile) this.applyProfile(res.profile);
      toast(res?.message || `„${item.name}“ freigeschaltet.`, 'success', 2800);
      if (res?.profile) await this.equipItem(item, false);
      this.selectedCharItem = item.id;
      if (this.section === 'character') this.renderCharacterSection();
      if (this.section === 'shop') this.renderShop();
    } catch (err) {
      this.audio.ui('error');
      toast(err?.message || 'Kauf fehlgeschlagen.', 'warn', 3600);
    }
  }

  // ---------- Profil / Statistiken ----------

  renderProfile() {
    const p = this.profile; if (!p) return;
    const set = (id, text) => { const el = $id(id); if (el) el.textContent = text; };
    set('profile-username', p.username);
    set('profile-rank', p.rank);
    set('profile-level', `Level ${p.level}`);
    set('profile-money', fmtMoney(p.money));
    set('profile-avatar', String(p.username || '?').trim().charAt(0).toUpperCase() || '👷');
    set('profile-created', fmtDate(p.createdAt));
    set('profile-playtime', fmtDuration(p.playtimeSeconds || 0));
    set('profile-orders', fmtNumber(p.completedOrders || 0));
    const pct = Math.max(0, Math.min(100, (p.xpIntoLevel / Math.max(1, p.xpForNext)) * 100));
    const bar = $id('profile-xpbar'); if (bar) bar.style.width = `${pct}%`;
    set('profile-xptext', `${fmtNumber(p.xpIntoLevel)} / ${fmtNumber(p.xpForNext)} XP · Level ${p.level}`);
    set('profile-nextrank', p.nextRank ? `${p.nextRank.name} ab Level ${p.nextRank.level} (noch ${fmtNumber(p.nextRank.xpNeeded)} XP)` : 'Höchster Rang erreicht!');
    const mini = $id('profile-mini-stats');
    if (mini) {
      const s = p.stats || {};
      mini.innerHTML = `<span class="chip">📦 ${fmtNumber(s.packagesDelivered || 0)} Pakete geliefert</span><span class="chip">💥 ${fmtNumber(s.packagesBroken || 0)} zerbrochen</span><span class="chip">🚗 ${fmtNumber(Math.round(s.distanceDriven || 0))} m gefahren</span><span class="chip">⭐ ${fmtNumber(p.xp || 0)} XP gesamt</span>`;
    }
    const pinState = $id('pin-state');
    if (pinState) {
      pinState.className = `pin-state ${p.hasPin ? 'on' : 'off'}`;
      pinState.textContent = p.hasPin ? '🔒 PIN-Schutz aktiv – dein Spielstand ist geschützt.' : '⚠️ Kein PIN-Schutz – jeder mit deinem Namen kann den Spielstand öffnen.';
    }
    $id('pin-current-field')?.classList.toggle('hidden', !p.hasPin);
    $id('pin-remove')?.classList.toggle('hidden', !p.hasPin);
    set('pin-submit', p.hasPin ? 'PIN ändern' : 'PIN setzen');
    const muteBtn = $id('hud-mute-btn'); if (muteBtn) muteBtn.textContent = p.audio?.muted ? '🔇' : '🔊';
  }

  renderStats() {
    const p = this.profile; if (!p) return;
    const el = $id('stats-grid'); if (!el) return;
    const s = { ...(p.stats || {}), playtimeSeconds: p.playtimeSeconds || p.stats?.playtimeSeconds || 0 };
    el.innerHTML = STAT_DEFS.map((d) => {
      const v = Number(s[d.key]) || 0;
      const text = d.fmt === 'dur' ? fmtDuration(v) : d.fmt === 'money' ? fmtMoney(v) : d.fmt === 'm' ? `${fmtNumber(v)} m` : fmtNumber(v);
      return `<div class="stat-card"><div class="stat-ico">${d.ico}</div><div><b>${esc(text)}</b><span>${esc(d.label)}</span></div></div>`;
    }).join('');
    const profEl = $id('stats-professions');
    if (profEl) {
      const active = p.activeProfession || 'lagerarbeiter';
      profEl.innerHTML = PROFESSIONS.map((def) => {
        const info = p.professions?.[def.id] || { level: 1, xp: 0, xpIntoLevel: 0, xpForNext: 150 };
        const pct = Math.round(clamp((info.xpIntoLevel || 0) / Math.max(1, info.xpForNext || 150), 0, 1) * 100);
        return `<div class="profession-card${def.id === active ? ' active' : ''}" style="border-left:4px solid ${esc(def.color || '#38bdf8')}">
          <h4>${esc(def.icon)} ${esc(def.name)} ${def.id === active ? '<span class="item-badge eq">Aktiv</span>' : ''}</h4>
          <p>${esc(def.desc || '')}</p>
          <p><b>Vorteil:</b> ${esc(def.perk || '')}</p>
          <div class="xp-bar"><div style="width:${pct}%"></div></div>
          <small class="muted">Stufe ${esc(info.level || 1)} · ${fmtNumber(info.xpIntoLevel || 0)} / ${fmtNumber(info.xpForNext || 150)} XP · Aufgaben: ${esc((def.tasks || []).join(', '))}</small>
          <button class="btn ${def.id === active ? 'btn-ghost' : 'btn-secondary'} btn-sm" data-prof-pick="${esc(def.id)}" ${def.id === active ? 'disabled' : ''}>${def.id === active ? '✓ Gewählt' : 'Als Beruf wählen'}</button>
        </div>`;
      }).join('');
      profEl.querySelectorAll('[data-prof-pick]').forEach((btn) => btn.addEventListener('click', () => this.pickProfession(btn.dataset.profPick)));
    }
  }

  async pickProfession(id) {
    try {
      const res = await api('/api/profession', { method: 'POST', body: { profession: id } });
      if (res?.profile) this.applyProfile(res.profile);
      this.audio.ui('success');
      toast(res?.message || `Beruf gewechselt: ${PROFESSION_BY_ID[id]?.name || id}`, 'success', 2400);
      if (this.section === 'stats') this.renderStats();
    } catch (err) {
      this.audio.ui('error');
      toast(err?.message || 'Beruf konnte nicht gewechselt werden.', 'warn');
    }
  }

  // ============================================================ Firma

  async loadCompany(silent = false) {
    const root = $id('company-root'); if (!root) return;
    if (!silent && !this.companyData) root.innerHTML = '<div class="muted">Lade Firmendaten …</div>';
    try {
      const data = await api('/api/companies');
      this.companyData = data;
      this.renderCompany();
    } catch (err) {
      root.innerHTML = `<div class="empty-state"><div class="big-ico">🏢</div><strong>Firma konnte nicht geladen werden.</strong><span>${esc(err?.message || 'Bitte versuche es später erneut.')}</span></div>`;
    }
  }

  companyLogoHtml(shape, icon, color, size = 68) {
    const radius = shape === 'circle' ? '50%' : shape === 'square' ? '10px' : shape === 'shield' ? '16px 16px 50% 50%' : '22px';
    return `<div class="company-logo" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.48)}px;background:${esc(color)};border-radius:${radius}">${esc(icon)}</div>`;
  }

  renderCompany() {
    const root = $id('company-root'); if (!root) return;
    const data = this.companyData || {};
    const c = data.company;
    const invites = data.invites || [];
    const inviteHtml = invites.length ? `<div class="panel" style="padding:14px"><h3 style="margin-top:0">📨 Offene Einladungen</h3>${invites.map((inv) => `<div class="company-member"><span>Einladung von <b>${esc(inv.companyName || inv.name || 'Firma')}</b>${(inv.fromUsername || inv.invitedByUsername) ? ` (von ${esc(inv.fromUsername || inv.invitedByUsername)})` : ''}</span><span style="margin-left:auto;display:flex;gap:6px"><button class="btn btn-primary btn-sm" data-co-action="invite-accept" data-invite="${esc(inv.id)}">Annehmen</button><button class="btn btn-ghost btn-sm" data-co-action="invite-decline" data-invite="${esc(inv.id)}">Ablehnen</button></span></div>`).join('')}</div>` : '';
    if (!c) {
      const d = this.companyDraft;
      root.innerHTML = `${inviteHtml}
        <div class="panel" style="padding:18px">
          <h3 style="margin-top:0">🏢 Eigene Firma gründen</h3>
          <p class="muted">Gründe mit Freunden eine virtuelle Firma. Gemeinsame Aufträge bringen Firmen-XP und Geld auf das Firmenkonto – getrennt von deinem persönlichen Fortschritt. Rollen: Firmenchef, Manager, Mitarbeiter.</p>
          <form id="company-create-form" class="company-form-grid">
            <label class="field" style="grid-column:1/-1"><span>Firmenname (3–28 Zeichen)</span><input id="co-name" maxlength="28" placeholder="z. B. Blitz Logistik GmbH" required /></label>
            <div class="field"><span>Firmenfarbe</span><div class="color-choice" id="co-colors">${COMPANY_COLORS.map((col) => `<button type="button" data-co-color="${col}" class="${d.color === col ? 'active' : ''}" style="background:${col}"></button>`).join('')}</div></div>
            <div class="field"><span>Logo-Form</span><div class="logo-choice" id="co-shapes">${COMPANY_LOGO_SHAPES.map((sh) => `<button type="button" data-co-shape="${sh}" class="${d.shape === sh ? 'active' : ''}" title="${sh}">${sh === 'circle' ? '●' : sh === 'shield' ? '🛡' : sh === 'hex' ? '⬢' : '■'}</button>`).join('')}</div></div>
            <div class="field" style="grid-column:1/-1"><span>Logo-Symbol</span><div class="logo-choice" id="co-icons">${COMPANY_LOGO_ICONS.map((ic) => `<button type="button" data-co-icon="${ic}" class="${d.icon === ic ? 'active' : ''}">${ic}</button>`).join('')}</div></div>
            <div style="grid-column:1/-1;display:flex;gap:12px;align-items:center;flex-wrap:wrap">
              <span>Vorschau:</span><span id="co-preview">${this.companyLogoHtml(d.shape, d.icon, d.color, 52)}</span>
              <button type="submit" class="btn btn-primary">🏢 Firma gründen</button>
            </div>
          </form>
        </div>`;
      this.refreshCompanyDraft();
      return;
    }
    const perms = c.permissions || {};
    const canEdit = !!perms.edit, canInvite = !!perms.invite, canKick = !!perms.kick, canRoles = !!perms.roles, canDissolve = !!perms.dissolve;
    const pct = Math.round(clamp((c.xpIntoLevel || 0) / Math.max(1, c.xpForNext || 1), 0, 1) * 100);
    const stat = (label, val, ico) => `<div class="company-stat"><b>${ico} ${esc(val)}</b><span>${esc(label)}</span></div>`;
    const members = (c.members || []).map((m) => {
      const isMe = m.playerId === this.profile.id;
      const roleSel = canRoles && !isMe && m.role !== 'chef'
        ? `<select data-co-role-select="${esc(m.playerId)}" style="margin-left:8px">${COMPANY_ROLES.filter((r) => r.id !== 'chef').map((r) => `<option value="${r.id}" ${r.id === m.role ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`
        : `<span class="role-badge">${esc(m.roleName || m.role)}</span>`;
      const kickBtn = canKick && !isMe && m.role !== 'chef' && !(c.myRole === 'manager' && m.role !== 'mitglied')
        ? `<button class="btn btn-ghost btn-sm" data-co-action="kick" data-player="${esc(m.playerId)}" data-name="${esc(m.username)}">Entfernen</button>` : '';
      return `<div class="company-member"><span class="player-swatch" style="width:26px;height:26px;font-size:12px;background:#334155">${esc(String(m.username || '?').charAt(0).toUpperCase())}</span><b>${esc(m.username)}</b>${isMe ? ' <span class="badge-you">Du</span>' : ''}${m.online ? ' <span class="muted small">● online</span>' : ''}<span style="margin-left:auto;display:flex;gap:6px;align-items:center">${roleSel}${kickBtn}</span></div>`;
    }).join('');
    const unlocks = (c.vehicleUnlocks || []).map((u) => `<span class="chip" style="${c.level >= u.level ? '' : 'opacity:.45'}">${c.level >= u.level ? '✅' : '🔒'} Lv. ${u.level}: ${esc(u.label)}</span>`).join('');
    const stats = c.stats || {};
    root.innerHTML = `${inviteHtml}
      <div class="panel" style="padding:18px;display:grid;gap:14px">
        <div class="company-head">
          ${this.companyLogoHtml(c.logoShape, c.logoIcon, c.color)}
          <div style="flex:1;min-width:200px">
            <h3 style="margin:0">${esc(c.name)}</h3>
            <div class="muted small">Level ${esc(c.level)} · ${esc(c.myRole ? (COMPANY_ROLES.find((r) => r.id === c.myRole)?.name || c.myRole) : 'Mitglied')} · ${fmtNumber(c.memberCount || 0)} Mitglieder</div>
            <div class="xp-bar" style="margin-top:6px"><div style="width:${pct}%;background:linear-gradient(90deg,${esc(c.color)},#34d399)"></div></div>
            <div class="muted small">${fmtNumber(c.xpIntoLevel || 0)} / ${fmtNumber(c.xpForNext || 0)} Firmen-XP bis Level ${esc((c.level || 1) + 1)}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${canInvite ? '' : ''}
            <button class="btn btn-ghost btn-sm" data-co-action="leave">🚪 Firma verlassen</button>
            ${canDissolve ? '<button class="btn btn-danger btn-sm" data-co-action="dissolve">🗑️ Firma auflösen</button>' : ''}
          </div>
        </div>
        <div class="company-stats">
          ${stat('Firmenkonto', fmtMoney(c.money || 0), '💰')}
          ${stat('Firmen-XP', fmtNumber(c.xp || 0), '⭐')}
          ${stat('Aufträge erfüllt', fmtNumber(stats.ordersCompleted || 0), '✅')}
          ${stat('Verdientes Geld', fmtMoney(stats.moneyEarned || 0), '📈')}
          ${stat('Mitglieder', fmtNumber(c.memberCount || 0), '👥')}
          ${stat('Firmenlevel', c.level || 1, '🏆')}
        </div>
        <div><span class="field-label">Freigeschaltete Fahrzeuge</span><div style="display:flex;gap:6px;flex-wrap:wrap">${unlocks}</div></div>
      </div>
      <div class="company-grid-2">
        <div class="panel" style="padding:14px">
          <h4 style="margin-top:0">👥 Mitglieder &amp; Rollen</h4>
          ${members || '<div class="muted">Keine Mitglieder.</div>'}
          <p class="muted small">Firmenchef: alles · Manager: Gestaltung, Einladen, Mitglieder entfernen · Mitarbeiter: trägt bei.</p>
        </div>
        <div style="display:grid;gap:14px;align-content:start">
          ${canInvite ? `<div class="panel" style="padding:14px"><h4 style="margin-top:0">📨 Mitglied einladen</h4><form id="company-invite-form" style="display:flex;gap:8px;flex-wrap:wrap"><input id="co-invite-name" placeholder="Benutzername" maxlength="20" style="flex:1;min-width:140px" required /><button type="submit" class="btn btn-primary btn-sm">Einladen</button></form></div>` : ''}
          ${canEdit ? `<div class="panel" style="padding:14px"><h4 style="margin-top:0">🎨 Firma gestalten</h4>
            <form id="company-edit-form" class="company-form-grid">
              <label class="field" style="grid-column:1/-1"><span>Firmenname</span><input id="co-edit-name" maxlength="28" value="${esc(c.name)}" required /></label>
              <div class="field"><span>Farbe</span><div class="color-choice" id="co-edit-colors">${COMPANY_COLORS.map((col) => `<button type="button" data-co-edit-color="${col}" class="${c.color === col ? 'active' : ''}" style="background:${col}"></button>`).join('')}</div></div>
              <div class="field"><span>Logo-Form</span><div class="logo-choice" id="co-edit-shapes">${COMPANY_LOGO_SHAPES.map((sh) => `<button type="button" data-co-edit-shape="${sh}" class="${c.logoShape === sh ? 'active' : ''}">${sh === 'circle' ? '●' : sh === 'shield' ? '🛡' : sh === 'hex' ? '⬢' : '■'}</button>`).join('')}</div></div>
              <div class="field" style="grid-column:1/-1"><span>Logo-Symbol</span><div class="logo-choice" id="co-edit-icons">${COMPANY_LOGO_ICONS.map((ic) => `<button type="button" data-co-edit-icon="${ic}" class="${c.logoIcon === ic ? 'active' : ''}">${ic}</button>`).join('')}</div></div>
              <div style="grid-column:1/-1;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span id="co-edit-preview">${this.companyLogoHtml(c.logoShape, c.logoIcon, c.color, 46)}</span><button type="submit" class="btn btn-primary btn-sm">💾 Speichern</button></div>
            </form></div>` : '<div class="panel" style="padding:14px"><span class="muted small">🔒 Nur Firmenchef und Manager können die Firma gestalten und Mitglieder einladen.</span></div>'}
        </div>
      </div>`;
  }

  refreshCompanyDraft(rootSel = 'co', draft = this.companyDraft) {
    const prev = $id(rootSel === 'co' ? 'co-preview' : 'co-edit-preview');
    if (prev) prev.innerHTML = this.companyLogoHtml(draft.shape, draft.icon, draft.color, 52);
  }

  async onCompanyClick(e) {
    const data = this.companyData || {};
    const c = data.company;
    // Entwurfs-Auswahl (Gründen / Bearbeiten)
    const colBtn = e.target.closest('[data-co-color],[data-co-edit-color]');
    const shapeBtn = e.target.closest('[data-co-shape],[data-co-edit-shape]');
    const iconBtn = e.target.closest('[data-co-icon],[data-co-edit-icon]');
    if (colBtn || shapeBtn || iconBtn) {
      this.audio.ui('click');
      if (colBtn) {
        const isEdit = !!colBtn.dataset.coEditColor; const val = colBtn.dataset.coEditColor || colBtn.dataset.coColor;
        if (isEdit && c) { c.color = val; colBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === colBtn)); this.refreshCompanyDraft('co-edit', c); }
        else { this.companyDraft.color = val; colBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === colBtn)); this.refreshCompanyDraft('co', this.companyDraft); }
      } else if (shapeBtn) {
        const isEdit = !!shapeBtn.dataset.coEditShape; const val = shapeBtn.dataset.coEditShape || shapeBtn.dataset.coShape;
        if (isEdit && c) { c.logoShape = val; shapeBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === shapeBtn)); this.refreshCompanyDraft('co-edit', c); }
        else { this.companyDraft.shape = val; shapeBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === shapeBtn)); this.refreshCompanyDraft('co', this.companyDraft); }
      } else {
        const isEdit = !!iconBtn.dataset.coEditIcon; const val = iconBtn.dataset.coEditIcon || iconBtn.dataset.coIcon;
        if (isEdit && c) { c.logoIcon = val; iconBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === iconBtn)); this.refreshCompanyDraft('co-edit', c); }
        else { this.companyDraft.icon = val; iconBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === iconBtn)); this.refreshCompanyDraft('co', this.companyDraft); }
      }
      return;
    }
    const btn = e.target.closest('[data-co-action]');
    if (btn) {
      const action = btn.dataset.coAction;
      try {
        if (action === 'invite-accept' || action === 'invite-decline') {
          const res = await api('/api/companies/invite/respond', { method: 'POST', body: { inviteId: btn.dataset.invite, accept: action === 'invite-accept' } });
          toast(res?.message || (action === 'invite-accept' ? 'Einladung angenommen.' : 'Einladung abgelehnt.'), action === 'invite-accept' ? 'success' : 'info', 2800);
        } else if (action === 'kick') {
          if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Wirklich?'; setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = '0'; btn.textContent = 'Entfernen'; } }, 2600); return; }
          await api('/api/companies/kick', { method: 'POST', body: { playerId: btn.dataset.player } });
          toast(`${btn.dataset.name || 'Mitglied'} wurde aus der Firma entfernt.`, 'info', 2400);
        } else if (action === 'leave') {
          if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Wirklich verlassen?'; setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = '0'; btn.textContent = '🚪 Firma verlassen'; } }, 2600); return; }
          await api('/api/companies/leave', { method: 'POST', body: {} });
          toast('Du hast die Firma verlassen.', 'info', 2400);
        } else if (action === 'dissolve') {
          if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Wirklich auflösen?'; setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = '0'; btn.textContent = '🗑️ Firma auflösen'; } }, 2600); return; }
          await api('/api/companies/dissolve', { method: 'POST', body: {} });
          toast('Die Firma wurde aufgelöst.', 'info', 2400);
        }
        this.audio.ui('success');
        await this.loadCompany(true);
      } catch (err) {
        this.audio.ui('error');
        toast(err?.message || 'Aktion fehlgeschlagen.', 'warn', 3400);
      }
    }
  }

  async onCompanySubmit(e) {
    const form = e.target;
    e.preventDefault();
    try {
      if (form.id === 'company-create-form') {
        const name = $id('co-name').value.trim();
        const d = this.companyDraft;
        setBusy(form.querySelector('button[type=submit]'), true, 'Gründe …');
        const res = await api('/api/companies/create', { method: 'POST', body: { name, color: d.color, logoShape: d.shape, logoIcon: d.icon } });
        toast(res?.message || `Firma „${name}“ gegründet!`, 'success', 3200);
        this.audio.ui('success');
        await this.loadCompany(true);
      } else if (form.id === 'company-invite-form') {
        const username = $id('co-invite-name').value.trim();
        const res = await api('/api/companies/invite', { method: 'POST', body: { username } });
        toast(res?.message || `Einladung an ${username} gesendet.`, 'success', 2800);
        this.audio.ui('click');
        $id('co-invite-name').value = '';
        await this.loadCompany(true);
      } else if (form.id === 'company-edit-form') {
        const c = this.companyData?.company; if (!c) return;
        const name = $id('co-edit-name').value.trim();
        const res = await api('/api/companies/update', { method: 'POST', body: { name, color: c.color, logoShape: c.logoShape, logoIcon: c.logoIcon } });
        toast(res?.message || 'Firma gespeichert.', 'success', 2400);
        this.audio.ui('success');
        await this.loadCompany(true);
      }
    } catch (err) {
      this.audio.ui('error');
      toast(err?.message || 'Speichern fehlgeschlagen.', 'warn', 3400);
    }
  }

  // ============================================================ Bestenlisten

  async loadLeaderboard(silent = false) {
    const root = $id('leaderboard-root'); if (!root) return;
    if (!silent && !this.leaderboardData) root.innerHTML = '<div class="muted">Lade Bestenlisten …</div>';
    try {
      const data = await api('/api/leaderboards');
      this.leaderboardData = data;
      this.renderLeaderboard();
    } catch (err) {
      root.innerHTML = `<div class="empty-state"><div class="big-ico">🏆</div><strong>Bestenlisten konnten nicht geladen werden.</strong><span>${esc(err?.message || 'Bitte versuche es später erneut.')}</span></div>`;
    }
  }

  renderLeaderboard() {
    const root = $id('leaderboard-root'); if (!root) return;
    const d = this.leaderboardData || {};
    const me = this.profile?.username;
    const table = (rows, cols) => {
      if (!rows || !rows.length) return '<div class="muted small">Noch keine Einträge.</div>';
      return `<table class="lb-table"><thead><tr><th>#</th>${cols.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr class="${r.username === me ? 'me' : ''}">${cols.map((c, i) => `<td class="${c.num ? 'num' : ''}">${esc(i === 0 ? `#${r.rank}` : c.get(r))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    };
    const pCols = (extra) => [
      { label: 'Spieler', get: (r) => r.username },
      { label: 'Level', get: (r) => `Lv. ${r.level}` },
      ...extra,
    ];
    const players = d.players || {};
    const comps = (d.companies || []).map((c) => ({ ...c, username: null }));
    root.innerHTML = `<p class="muted small">Stand: ${d.updatedAt ? fmtDate(d.updatedAt) : '—'} · Dein Name wird hervorgehoben.</p>
      <div class="leaderboard-grid">
        <div class="panel" style="padding:14px"><h3 style="margin-top:0">✅ Abgeschlossene Aufträge</h3>${table(players.orders, pCols([{ label: 'Aufträge', get: (r) => fmtNumber(r.completedOrders), num: true }, { label: 'Pakete', get: (r) => fmtNumber(r.packagesDelivered), num: true }]))}</div>
        <div class="panel" style="padding:14px"><h3 style="margin-top:0">⭐ Meiste Erfahrung</h3>${table(players.xp, [{ label: 'Spieler', get: (r) => r.username }, { label: 'Rang', get: (r) => r.rankName }, { label: 'XP', get: (r) => fmtNumber(r.xp), num: true }])}</div>
        <div class="panel" style="padding:14px"><h3 style="margin-top:0">💰 Reichste Spieler</h3>${table(players.money, [{ label: 'Spieler', get: (r) => r.username }, { label: 'Level', get: (r) => `Lv. ${r.level}` }, { label: 'Spielgeld', get: (r) => fmtMoney(r.money), num: true }])}</div>
        <div class="panel" style="padding:14px"><h3 style="margin-top:0">🏢 Beste Firmen</h3>${table(comps, [{ label: 'Firma', get: (r) => `${r.logoIcon || '🏢'} ${r.name}` }, { label: 'Level', get: (r) => `Lv. ${r.level}` }, { label: 'XP', get: (r) => fmtNumber(r.xp), num: true }, { label: 'Aufträge', get: (r) => fmtNumber(r.orders || 0), num: true }])}</div>
      </div>`;
  }

  async submitPin(e) {
    e.preventDefault();
    const p = this.profile; if (!p) return;
    const status = $id('pin-status');
    const show = (text, ok) => { status.textContent = text; status.classList.remove('hidden'); status.classList.toggle('ok', !!ok); };
    const current = $id('pin-current').value.trim();
    const next = $id('pin-new').value.trim();
    if (!next && !p.hasPin) { show('Bitte gib eine PIN mit 4–8 Ziffern ein.', false); return; }
    if (p.hasPin && !current) { show('Bitte gib zuerst deine aktuelle PIN ein.', false); return; }
    if (!next && p.hasPin) { show('Gib eine neue PIN ein oder nutze „PIN entfernen“.', false); return; }
    if (!/^[0-9]{4,8}$/.test(next)) { show('Die neue PIN muss aus 4–8 Ziffern bestehen.', false); return; }
    const btn = $id('pin-submit'); setBusy(btn, true, 'Speichere …');
    try {
      const res = await api('/api/profile/pin', { method: 'POST', body: { pin: next, currentPin: current || undefined } });
      if (res?.profile) this.applyProfile(res.profile);
      $id('pin-current').value = ''; $id('pin-new').value = '';
      show(res?.message || 'PIN gespeichert.', true);
      this.audio.ui('success');
      toast(res?.message || 'PIN gespeichert.', 'success', 2800);
    } catch (err) {
      this.audio.ui('error');
      show(err?.message || 'PIN konnte nicht gespeichert werden.', false);
    } finally { setBusy(btn, false); }
  }

  async removePin() {
    const p = this.profile; if (!p || !p.hasPin) return;
    const status = $id('pin-status');
    const show = (text, ok) => { status.textContent = text; status.classList.remove('hidden'); status.classList.toggle('ok', !!ok); };
    const current = $id('pin-current').value.trim();
    if (!current) { show('Gib zuerst deine aktuelle PIN ein, um sie zu entfernen.', false); $id('pin-current').focus(); return; }
    const btn = $id('pin-remove'); setBusy(btn, true, 'Entferne …');
    try {
      const res = await api('/api/profile/pin', { method: 'POST', body: { pin: null, currentPin: current } });
      if (res?.profile) this.applyProfile(res.profile);
      $id('pin-current').value = ''; $id('pin-new').value = '';
      show(res?.message || 'PIN entfernt.', true);
      toast(res?.message || 'PIN entfernt.', 'success', 2800);
    } catch (err) {
      this.audio.ui('error');
      show(err?.message || 'PIN konnte nicht entfernt werden.', false);
    } finally { setBusy(btn, false); }
  }

  // ---------- Einstellungen ----------

  bindSettings() {
    const save = () => { this.collectSettings(); this.scheduleSettingsSave(); };
    const $q = (id) => $id(id);
    const gfxIds = ['set-res', 'set-autopt', 'set-fpslimit', 'set-shadow-quality', 'set-particles', 'set-texture', 'set-lighting', 'set-detail', 'set-reflections', 'set-antialias', 'set-shadows', 'set-fps', 'set-netrate', 'set-colorblind', 'set-reduced-motion', 'set-largetext'];
    for (const id of gfxIds) {
      const el = $q(id);
      if (el) el.addEventListener('change', () => { save(); this.applyGraphicsLive(); });
    }
    $q('gfx-check-run')?.addEventListener('click', (e) => this.runGraphicsCheck(e.currentTarget));
    // Profilauswahl setzt alle Einzelwerte auf das gewählte Preset zurück.
    $q('set-preset')?.addEventListener('change', () => {
      if (!this.profile) return;
      const presetId = $q('set-preset').value;
      this.profile.graphics = applyGraphicsPreset(this.profile.graphics || {}, presetId);
      this.renderSettings();
      this.collectSettings();
      this.applyGraphicsLive();
      this.scheduleSettingsSave();
      this.audio.ui('click');
    });
    $q('set-graphics-reset')?.addEventListener('click', () => {
      if (!this.profile) return;
      this.profile.graphics = { ...DEFAULT_GRAPHICS };
      this.renderSettings();
      this.collectSettings();
      this.applyGraphicsLive();
      this.scheduleSettingsSave();
      toast('Grafikeinstellungen auf Standard zurückgesetzt.', 'info', 2400);
    });
    $q('set-view')?.addEventListener('input', () => { $id('set-view-val').textContent = `${$id('set-view').value} m`; save(); this.applyGraphicsLive(); });
    $q('set-hudscale')?.addEventListener('input', () => {
      $id('set-hudscale-val').textContent = `${$id('set-hudscale').value} %`;
      save(); this.applyHudScale();
    });
    $q('set-fov')?.addEventListener('input', () => { $id('set-fov-val').textContent = `${$id('set-fov').value}°`; save(); this.applyGraphicsLive(); });
    $q('set-master')?.addEventListener('input', () => { $id('set-master-val').textContent = `${$id('set-master').value} %`; save(); });
    $q('set-sfx')?.addEventListener('input', () => { $id('set-sfx-val').textContent = `${$id('set-sfx').value} %`; save(); });
    $q('set-ambient')?.addEventListener('input', () => { $id('set-ambient-val').textContent = `${$id('set-ambient').value} %`; save(); });
    $q('set-muted')?.addEventListener('change', save);
    $q('set-sensitivity')?.addEventListener('input', () => { $id('set-sensitivity-val').textContent = `${(Number($id('set-sensitivity').value) / 100).toFixed(2)}×`; save(); this.applyGraphicsLive(); });
    for (const [id, out, fmt] of [
      ['set-camdist', 'set-camdist-val', (v) => `${(v / 100).toFixed(2)}×`],
      ['set-deadzone', 'set-deadzone-val', (v) => `${Math.round(v)} %`],
      ['set-touchscale', 'set-touchscale-val', (v) => `${Math.round(v)} %`],
    ]) {
      const el = $q(id);
      if (el) el.addEventListener('input', () => { const o = $id(out); if (o) o.textContent = fmt(Number(el.value)); save(); this.applyHudScale(); this.applyGraphicsLive(); });
    }
    for (const id of ['set-inverty', 'set-invertx']) $q(id)?.addEventListener('change', () => { save(); this.applyGraphicsLive(); });
    $q('set-controls-reset')?.addEventListener('click', () => {
      if (!this.profile) return;
      this.profile.controls = { ...DEFAULT_CONTROLS };
      this.input.setControls(this.profile.controls);
      this.collectSettings();
      this.renderKeybindList();
      this.renderSettings();
      this.applyHudScale();
      this.scheduleSettingsSave();
      toast('Steuerung auf Standard zurückgesetzt.', 'info', 2200);
    });
  }

  collectSettings() {
    const p = this.profile; if (!p) return;
    const num = (id, d) => { const el = $id(id); if (!el) return d; const v = Number(el.value); return Number.isFinite(v) ? v : d; };
    const val = (id, d) => { const el = $id(id); return el ? el.value : d; };
    const chk = (id, d) => { const el = $id(id); return el ? !!el.checked : d; };
    const old = p.graphics || {};
    const res = val('set-res', 'auto');
    const detailRaw = val('set-detail', 'auto');
    p.graphics = {
      ...old,
      preset: val('set-preset', old.preset || 'auto'),
      autoOptimize: chk('set-autopt', old.autoOptimize !== false),
      resolutionScale: res === 'auto' ? 'auto' : Number(res),
      shadows: chk('set-shadows', old.shadows !== false),
      shadowQuality: val('set-shadow-quality', old.shadowQuality || 'auto'),
      particles: val('set-particles', typeof old.particles === 'string' ? old.particles : 'medium'),
      viewDistance: clamp(num('set-view', old.viewDistance || 110), 35, 240),
      textureQuality: val('set-texture', old.textureQuality || 'auto'),
      lighting: val('set-lighting', old.lighting || 'auto'),
      reflections: chk('set-reflections', old.reflections !== false),
      antialiasing: chk('set-antialias', old.antialiasing !== false),
      modelDetail: detailRaw === 'auto' ? 'auto' : Number(detailRaw),
      fpsLimit: Number(val('set-fpslimit', old.fpsLimit ?? 60)),
      networkRate: Number(val('set-netrate', old.networkRate ?? 15)),
      showFps: chk('set-fps', old.showFps !== false),
      fov: clamp(num('set-fov', old.fov ?? 72), 55, 95),
      hudScale: clamp(num('set-hudscale', (old.hudScale ?? 1) * 100) / 100, 0.75, 1.25),
      showMinimap: old.showMinimap !== false,
      showDebug: old.showDebug === true,
      colorBlind: val('set-colorblind', old.colorBlind || 'off'),
      reducedMotion: chk('set-reduced-motion', !!old.reducedMotion),
      largeText: chk('set-largetext', !!old.largeText),
    };
    this.applyHudScale();
    // Qualität für Menü/Abbreitungen aus dem Profil ableiten (bleibt mit Preset kompatibel).
    this.gfx = graphicsFor(p, this.measuredPerf);
    p.audio = {
      ...p.audio,
      master: clamp(num('set-master', 80) / 100, 0, 1), sfx: clamp(num('set-sfx', 90) / 100, 0, 1),
      ambient: clamp(num('set-ambient', 55) / 100, 0, 1), muted: chk('set-muted', !!p.audio?.muted),
    };
    p.controls = {
      ...p.controls,
      sensitivity: clamp(num('set-sensitivity', 100) / 100, 0.2, 3),
      invertY: chk('set-inverty', false),
      invertX: chk('set-invertx', false),
      cameraDistance: clamp(num('set-camdist', 100) / 100, 0.6, 1.6),
      gamepadDeadzone: clamp(num('set-deadzone', 16) / 100, 0.04, 0.35),
      touchScale: clamp(num('set-touchscale', 100) / 100, 0.7, 1.4),
    };
    this.input.setControls(p.controls);
    this.audio.setVolumes(p.audio);
    const muteBtn = $id('hud-mute-btn'); if (muteBtn) muteBtn.textContent = p.audio.muted ? '🔇' : '🔊';
  }

  applyGraphicsLive() {
    if (!this.profile) return;
    const oldQ = this.gfx.quality, oldS = this.gfx.shadows, oldAA = this.gfx.antialiasing;
    this.gfx = graphicsFor(this.profile, this.measuredPerf);
    this.applyHudScale();
    this.applyMeasureToScene();
    if (this.screen === 'menu' || this.screen === 'lobby') {
      if (oldQ !== this.gfx.quality || oldS !== this.gfx.shadows || oldAA !== this.gfx.antialiasing) {
        this.ensureMenuScene();
        if (this.preview && this.preview.quality !== this.gfx.quality) { this.ensurePreview(); requestAnimationFrame(() => this.preview?.resize()); }
      }
    }
    if (this.game && this.game.applyGraphics) this.game.applyGraphics(this.gfx);
    try { if (this.net.connected) this.net.emit('player:netRate', { hz: this.gfx.networkRate }); } catch { /* egal */ }
  }

  scheduleSettingsSave() {
    if (!this.profile) return;
    const st = $id('settings-status');
    if (st) st.textContent = '💾 Speichere …';
    if (this.settingsTimer) clearTimeout(this.settingsTimer);
    this.settingsTimer = setTimeout(() => { this.settingsTimer = null; this.saveSettings(); }, 450);
  }

  async saveSettings() {
    const p = this.profile; if (!p) return;
    const st = $id('settings-status');
    try {
      const res = await api('/api/profile/settings', { method: 'PATCH', body: { graphics: p.graphics, audio: p.audio, controls: p.controls } });
      if (res?.profile) {
        // Nur Einstellungen übernehmen, Spielstandswerte (Geld/XP) nicht mit älteren Daten überschreiben
        p.graphics = res.profile.graphics; p.audio = res.profile.audio; p.controls = res.profile.controls;
      }
      if (st) { st.textContent = '✅ Gespeichert'; }
      clearTimeout(this.settingsStatusTimer);
      this.settingsStatusTimer = setTimeout(() => { const el = $id('settings-status'); if (el) el.textContent = '💾 Automatisch gespeichert'; }, 1800);
    } catch (err) {
      if (st) st.textContent = '⚠️ Nicht gespeichert';
      toast(err?.message || 'Einstellungen konnten nicht gespeichert werden.', 'warn', 3600);
    }
  }

  renderSettings() {
    const p = this.profile; if (!p) return;
    const g = p.graphics || {}, a = p.audio || {}, c = p.controls || {};
    const setVal = (id, v) => { const el = $id(id); if (el && el.tagName === 'SELECT') { const s = String(v); el.value = [...el.options].some((o) => o.value === s) ? s : (el.options[0]?.value || s); } };
    setVal('set-preset', g.preset || 'auto');
    const autoEl = $id('set-autopt'); if (autoEl) autoEl.checked = g.autoOptimize !== false;
    setVal('set-res', g.resolutionScale === 'auto' || g.resolutionScale === undefined ? 'auto' : String(Number(g.resolutionScale)));
    setVal('set-fpslimit', String(g.fpsLimit ?? 60));
    setVal('set-shadow-quality', g.shadowQuality || 'auto');
    setVal('set-particles', typeof g.particles === 'string' ? g.particles : (g.particles === false ? 'low' : 'medium'));
    setVal('set-texture', g.textureQuality || 'auto');
    setVal('set-lighting', g.lighting || 'auto');
    setVal('set-detail', String(g.modelDetail ?? 'auto'));
    setVal('set-netrate', String(g.networkRate ?? 15));
    const view = $id('set-view'); if (view) { view.value = String(g.viewDistance ?? 110); $id('set-view-val').textContent = `${view.value} m`; }
    const setChk = (id, v) => { const el = $id(id); if (el) el.checked = !!v; };
    setChk('set-shadows', g.shadows !== false);
    setChk('set-reflections', g.reflections !== false);
    setChk('set-antialias', g.antialiasing !== false);
    setChk('set-fps', g.showFps !== false);
    setVal('set-colorblind', g.colorBlind || 'off');
    setChk('set-reduced-motion', !!g.reducedMotion);
    setChk('set-largetext', !!g.largeText);
    setChk('set-invertx', !!c.invertX);
    const hs = $id('set-hudscale'); if (hs) { hs.value = String(Math.round((g.hudScale ?? 1) * 100)); $id('set-hudscale-val').textContent = `${Math.round((g.hudScale ?? 1) * 100)} %`; }
    const fov = $id('set-fov'); if (fov) { fov.value = String(g.fov ?? 72); $id('set-fov-val').textContent = `${g.fov ?? 72}°`; }
    const cd = $id('set-camdist'); if (cd) { cd.value = String(Math.round((c.cameraDistance ?? 1) * 100)); $id('set-camdist-val').textContent = `${(c.cameraDistance ?? 1).toFixed(2)}×`; }
    const dz = $id('set-deadzone'); if (dz) { dz.value = String(Math.round((c.gamepadDeadzone ?? 0.16) * 100)); $id('set-deadzone-val').textContent = `${Math.round((c.gamepadDeadzone ?? 0.16) * 100)} %`; }
    const ts = $id('set-touchscale'); if (ts) { ts.value = String(Math.round((c.touchScale ?? 1) * 100)); $id('set-touchscale-val').textContent = `${Math.round((c.touchScale ?? 1) * 100)} %`; }
    const setRange = (id, valId, v, fmt) => { const el = $id(id); if (!el) return; el.value = String(Math.round(v * 100)); const o = $id(valId); if (o) o.textContent = fmt(v); };
    setRange('set-master', 'set-master-val', a.master ?? 0.8, (v) => `${Math.round(v * 100)} %`);
    setRange('set-sfx', 'set-sfx-val', a.sfx ?? 0.9, (v) => `${Math.round(v * 100)} %`);
    setRange('set-ambient', 'set-ambient-val', a.ambient ?? 0.55, (v) => `${Math.round(v * 100)} %`);
    setChk('set-muted', !!a.muted);
    setRange('set-sensitivity', 'set-sensitivity-val', c.sensitivity ?? 1, (v) => `${v.toFixed(2)}×`);
    setChk('set-inverty', !!c.invertY);
    this.applyMeasureToScene();
    const st = $id('settings-status');
    if (st && !this.settingsTimer) st.textContent = '💾 Automatisch gespeichert';
    if (!this.capturing) this.renderKeybindList();
  }

  // ---------- Aufgaben-Zentrale (V3.1) ----------

  renderTasks() {
    const root = $id('tasks-root'); if (!root || !this.profile) return;
    const t = this.profile.tasks;
    if (!t || !t.daily || !t.weekly || !t.career) { root.innerHTML = '<div class="muted">Aufgaben werden geladen …</div>'; return; }
    const fmtLeft = (ms) => {
      const mins = Math.max(1, Math.round((Number(ms) || 0) / 60000));
      if (mins < 60) return `${mins} Min.`;
      const h = Math.floor(mins / 60), m = mins % 60;
      return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
    };
    const allTasks = [...t.daily.tasks, ...t.weekly.tasks, ...t.career.milestones];
    const claimable = allTasks.filter((x) => x.claimable).length;
    const open = allTasks.filter((x) => !x.claimed).length;
    const sum = $id('tasks-summary'); if (sum) sum.textContent = claimable ? `🎁 ${claimable} einlösbar` : `🎯 ${open} offen`;
    const bar = (task) => {
      const pct = Math.max(0, Math.min(100, Math.round((task.progress / Math.max(1, task.goal)) * 100)));
      return `<div class="task-bar"><div class="task-bar-fill${task.done ? ' done' : ''}" style="width:${pct}%"></div></div>`;
    };
    const action = (task) => {
      if (task.claimed) return '<span class="task-claimed">✅ Eingelöst</span>';
      if (task.claimable) return `<button type="button" class="btn btn-primary btn-sm" data-claim-kind="${esc(task.kind)}" data-claim-id="${esc(task.id)}">🎁 Einlösen</button>`;
      return `<span class="task-progress-text">${fmtNumber(task.progress)} / ${fmtNumber(task.goal)}</span>`;
    };
    const card = (task) => `<div class="task-card panel${task.claimable ? ' claimable' : ''}${task.claimed ? ' claimed' : ''}">
      <div class="task-card-head"><span class="task-ico">${esc(task.icon || '🎯')}</span><div><strong>${esc(task.title)}</strong><small class="muted">${esc(task.desc || '')}</small></div></div>
      ${bar(task)}
      <div class="task-card-foot"><span class="task-reward">🎁 ${fmtMoney(task.reward.money)} · ${fmtNumber(task.reward.xp)} XP</span>${action(task)}</div>
    </div>`;
    const period = (title, ico, data, resetText) => `<section class="task-section">
      <div class="task-section-head"><h3>${ico} ${title}</h3><small class="muted">${esc(resetText)}</small></div>
      <div class="tasks-grid">${data.tasks.map(card).join('')}</div>
    </section>`;
    const careerClaimed = t.career.milestones.filter((m) => m.claimed).length;
    const nextCareer = t.career.milestones.find((m) => !m.claimed);
    root.innerHTML = [
      period('Tagesaufgaben', '☀️', t.daily, `Wechsel in ${fmtLeft(t.daily.resetsInMs)}`),
      period('Wochenaufgaben', '🗓️', t.weekly, `Wechsel in ${fmtLeft(t.weekly.resetsInMs)}`),
      `<section class="task-section">
        <div class="task-section-head"><h3>🚀 Karriere-Meilensteine</h3><small class="muted">${careerClaimed} / ${t.career.total} eingelöst${nextCareer ? ` · Nächstes Ziel: ${esc(nextCareer.title)}` : ' · Alle Meilensteine geschafft!'}</small></div>
        <div class="tasks-grid career-grid">${t.career.milestones.map(card).join('')}</div>
      </section>`,
    ].join('');
  }

  async claimTask(kind, taskId, btn) {
    if (!this.profile || this.claimingTask) return;
    this.claimingTask = true;
    if (btn) setBusy(btn, true, 'Löse ein …');
    try {
      const res = await api('/api/tasks/claim', { method: 'POST', body: { kind, taskId } });
      if (res?.profile) this.applyProfile(res.profile);
      this.audio.ui('success');
      toast(res?.message || 'Belohnung eingelöst!', 'success', 3400);
      if (this.section === 'tasks') this.renderTasks();
    } catch (err) {
      this.audio.ui('error');
      toast(err?.message || 'Aufgabe konnte nicht eingelöst werden.', 'warn', 3400);
      if (err?.status === 409 || err?.status === 400) this.syncProfile();
    } finally { this.claimingTask = false; if (btn) setBusy(btn, false); }
  }

  // ---------- Grafik-Check: Einstellungen an den eigenen PC anpassen (V3.1) ----------

  /** Misst echte Frame-Zeiten der laufenden 3D-Menüszene über requestAnimationFrame. */
  _measureMenuFps(durationMs = 2800, warmupMs = 450) {
    return new Promise((resolve) => {
      const deltas = [];
      let warmAt = 0, startedAt = 0, last = 0;
      const tick = (now) => {
        if (!warmAt) { warmAt = now; last = now; requestAnimationFrame(tick); return; }
        if (now - warmAt < warmupMs) { last = now; requestAnimationFrame(tick); return; }
        if (!startedAt) { startedAt = now; last = now; requestAnimationFrame(tick); return; }
        const dt = now - last; last = now;
        if (dt > 0 && dt < 1000) deltas.push(dt);
        if (now - startedAt >= durationMs) {
          const sorted = [...deltas].sort((a, b) => a - b);
          const n = sorted.length || 1;
          const avgMs = (deltas.reduce((a, b) => a + b, 0) / n) || 16.7;
          const k = Math.max(1, Math.floor(n * 0.01));
          const worst = sorted.slice(-k);
          const worstMs = (worst.reduce((a, b) => a + b, 0) / Math.max(1, worst.length)) || avgMs;
          resolve({ fpsAvg: 1000 / avgMs, onePercentLow: 1000 / worstMs, frames: deltas.length });
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  async runGraphicsCheck(btn) {
    if (this.gfxCheckRunning || !this.profile) return;
    const out = $id('gfx-check-result');
    this.ensureMenuScene();
    if (!this.menuScene) {
      if (out) out.textContent = 'Kein 3D-Hintergrund verfügbar (WebGL). Bitte wähle das Grafikprofil manuell.';
      return;
    }
    this.gfxCheckRunning = true;
    const oldText = btn?.textContent || '▶ PC-Test starten';
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Test läuft …'; }
    try {
      if (out) out.textContent = 'Test läuft: Die 3D-Szene wird 3 Sekunden lang gemessen …';
      await new Promise((r) => setTimeout(r, 250));
      const before = await this._measureMenuFps(2600, 350);
      const rec = recommendGraphicsFromMeasurement(before, this.device);
      this.measuredPerf = {
        fpsAvg: Math.round(before.fpsAvg), onePercentLow: Math.round(before.onePercentLow),
        preset: rec.preset, renderScale: GRAPHICS_PRESETS[rec.preset]?.renderScale,
      };
      this.profile.graphics = applyGraphicsPreset(this.profile.graphics || {}, rec.preset);
      this.renderSettings();
      this.collectSettings();
      this.applyGraphicsLive();
      this.scheduleSettingsSave();
      if (out) out.textContent = `Empfehlung: ${rec.label}. Die neuen Einstellungen werden gemessen …`;
      await new Promise((r) => setTimeout(r, 350));
      const after = await this._measureMenuFps(1500, 250);
      if (out) {
        out.innerHTML = `<strong>Ergebnis:</strong> Empfohlenes Profil <strong>${esc(rec.label)}</strong> – ${esc(rec.reason)} ` +
          `Vorher Ø ${Math.round(before.fpsAvg)} FPS (1%-Low ${Math.round(before.onePercentLow)}) → jetzt Ø ${Math.round(after.fpsAvg)} FPS (1%-Low ${Math.round(after.onePercentLow)}). ` +
          'Profil, Renderauflösung, Schatten, Partikel und Details wurden passend eingestellt. Die Auto-Optimierung bleibt aktiv und regelt im Spiel weiter nach.';
      }
      this.audio.ui('success');
      toast(`Grafik-Check: Profil „${rec.label}“ eingestellt (Ø ${Math.round(after.fpsAvg)} FPS im Test).`, 'success', 4200);
    } catch (err) {
      if (out) out.textContent = `Der Grafik-Check ist fehlgeschlagen: ${err?.message || 'unbekannter Fehler'}`;
      toast('Grafik-Check fehlgeschlagen.', 'warn', 3000);
    } finally {
      this.gfxCheckRunning = false;
      if (btn) { btn.disabled = false; btn.textContent = oldText; }
    }
  }

  renderKeybindList() {
    const el = $id('keybind-list'); if (!el || !this.profile) return;
    const c = this.profile.controls;
    el.innerHTML = KEY_ACTIONS.map((a) => `<div class="keybind-row"><span>${esc(a.label)}</span><button type="button" class="keybind-btn" data-key-action="${a.id}">${esc(keyLabel(c[a.id]))}</button></div>`).join('');
    el.querySelectorAll('[data-key-action]').forEach((btn) => btn.addEventListener('click', () => this.startKeyCapture(btn.dataset.keyAction, btn)));
    this.renderGuide();
  }

  startKeyCapture(action, btn) {
    if (!this.profile) return;
    if (this.capturing) this.cancelCapture();
    const c = this.profile.controls;
    const label = KEY_ACTIONS.find((a) => a.id === action)?.label || action;
    const oldText = btn.textContent;
    this.capturing = { action, btn, oldText };
    btn.textContent = 'Taste drücken …';
    btn.classList.add('capturing');
    const cleanup = () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onMouse, true);
      window.removeEventListener('contextmenu', onCtx, true);
      btn.classList.remove('capturing');
      this.capturing = null;
      this.cancelCapture = null;
      if (btn.isConnected) btn.textContent = keyLabel(this.profile.controls[action]);
    };
    const finish = (code) => {
      cleanup();
      if (!code) return;
      const prev = c[action];
      for (const a of KEY_ACTIONS) { if (a.id !== action && c[a.id] === code) c[a.id] = prev; }
      c[action] = code;
      this.input.setControls(c);
      this.collectSettings();
      this.renderKeybindList();
      this.scheduleSettingsSave();
      this.audio.ui('click');
      toast(`${label}: ${keyLabel(code)}`, 'success', 2000);
    };
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Escape') { cleanup(); return; }
      finish(e.code);
    };
    const onMouse = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.button >= 0 && e.button <= 2) finish(`Mouse${e.button}`);
    };
    const onCtx = (e) => { e.preventDefault(); e.stopPropagation(); };
    this.cancelCapture = null;
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    window.addEventListener('contextmenu', onCtx, true);
  }

  cancelCapture() {
    if (this.capturing && this.cancelCapture) this.cancelCapture();
  }

  renderGuide() {
    const el = $id('guide-controls-body');
    if (!el || !this.profile) return;
    const c = this.profile.controls;
    el.innerHTML = KEY_ACTIONS.map((a) => `<div class="guide-key-row"><span>${esc(a.label)}</span><kbd>${esc(keyLabel(c[a.id]))}</kbd></div>`).join('');
  }

  renderPauseControls() {
    const el = $id('pause-controls'); if (!el || !this.profile) return;
    const c = this.profile.controls;
    el.innerHTML = `<h4>Tastenbelegung</h4><div class="guide-keys">${KEY_ACTIONS.map((a) => `<div class="guide-key-row"><span>${esc(a.label)}</span><kbd>${esc(keyLabel(c[a.id]))}</kbd></div>`).join('')}</div>
      <p class="muted small" style="margin:10px 0 0">Gamepad: linker Stick bewegen, rechter Stick Kamera, A springen, B greifen, X interagieren, Y werfen, Start Pause. Mobil: rechter Stick bewegen, linke Knöpfe, Kamera per Fingerziehen.</p>`;
  }

  toggleMute() {
    if (!this.profile) return;
    const a = { ...(this.profile.audio || {}), muted: !(this.profile.audio?.muted) };
    this.profile.audio = a;
    this.audio.setVolumes(a);
    const btn = $id('hud-mute-btn'); if (btn) btn.textContent = a.muted ? '🔇' : '🔊';
    const chk = $id('set-muted'); if (chk) chk.checked = a.muted;
    toast(a.muted ? 'Ton stummgeschaltet.' : 'Ton wieder an.', 'info', 1600);
    this.scheduleSettingsSave();
  }

  // ============================================================ Server erstellen / beitreten / Liste

  setJoinError(text) { const el = $id('join-error'); if (!el) return; el.textContent = text || ''; el.classList.toggle('hidden', !text); }
  setCreateError(text) { const el = $id('create-error'); if (!el) return; el.textContent = text || ''; el.classList.toggle('hidden', !text); }

  async quickCreate(btn) {
    if (!this.profile) return;
    const name = `${this.profile.username}s Halle`.slice(0, 28);
    await this.createRoom({ name, maxPlayers: 12, isPrivate: false, allowLateJoin: true, sabotageEnabled: true, eventFrequency: 'normal' }, btn);
  }

  async submitCreate(e) {
    e.preventDefault();
    this.setCreateError('');
    const name = $id('create-name').value.trim();
    const maxPlayers = Math.floor(Number($id('create-max').value));
    if (name.length < 2) { this.setCreateError('Bitte gib einen Lobbynamen mit mindestens 2 Zeichen ein.'); $id('create-name').focus(); return; }
    if (!Number.isFinite(maxPlayers) || maxPlayers < 1 || maxPlayers > 32) { this.setCreateError('Die maximale Spielerzahl muss zwischen 1 und 32 liegen.'); $id('create-max').focus(); return; }
    const payload = {
      name, maxPlayers, isPrivate: $id('create-private').checked, allowLateJoin: $id('create-late').checked,
      sabotageEnabled: $id('create-sabotage').checked, eventFrequency: $id('create-events').value,
    };
    await this.createRoom(payload, $id('create-submit'));
  }

  async createRoom(payload, btn) {
    this.unlockAudio();
    setBusy(btn, true, 'Erstelle Raum …');
    try {
      const res = await this.net.emitAck('room:create', payload);
      if (!res?.ok) {
        const msg = res?.error || 'Raum konnte nicht erstellt werden.';
        if (this.screen === 'menu' && this.section === 'create') this.setCreateError(msg);
        toast(msg, 'warn', 3600); this.audio.ui('error'); return;
      }
      this.audio.ui('success');
      if (res.room) { this.lobbyState = res.room; this.lastRoomState = res.room; this.showLobby(res.room); }
    } catch (err) {
      toast(err?.message || 'Raum konnte nicht erstellt werden. Bitte versuche es erneut.', 'warn', 3600);
      this.audio.ui('error');
    } finally { setBusy(btn, false); }
  }

  async joinByCode(code, fromAuto = false) {
    this.unlockAudio();
    const clean = String(code || '').trim().toUpperCase();
    const btn = $id('join-submit');
    if (fromAuto) toast(`Trete Server ${clean} bei …`, 'info', 2200);
    else { setBusy(btn, true, 'Trete bei …'); this.setJoinError(''); }
    try {
      const res = await this.net.emitAck('room:join', { code: clean }, 9000);
      if (!res?.ok) {
        const msg = res?.error || 'Beitritt fehlgeschlagen.';
        this.audio.ui('error');
        if (fromAuto) { toast(msg, 'warn', 4200); if (this.screen === 'menu') { $id('join-code').value = clean; this.setSection('join'); this.setJoinError(msg); } }
        else this.setJoinError(msg);
        return;
      }
      this.audio.ui('success');
      const room = res.room || this.lobbyState;
      if (room && room.state !== 'playing') { this.lobbyState = room; this.lastRoomState = room; this.showLobby(room); }
    } catch (err) {
      const msg = err?.message || 'Beitritt fehlgeschlagen. Bitte versuche es erneut.';
      this.audio.ui('error');
      if (fromAuto) { toast(msg, 'warn', 4200); if (this.screen === 'menu') { $id('join-code').value = clean; this.setSection('join'); this.setJoinError(msg); } }
      else this.setJoinError(msg);
    } finally { if (!fromAuto) setBusy(btn, false); }
  }

  renderServers() {
    const list = $id('servers-list'); if (!list) return;
    const onlineEl = $id('servers-online');
    if (onlineEl) onlineEl.textContent = `🟢 ${this.online || 0} online · ${this.rooms.length} öffentliche Räume`;
    const note = $id('servers-note'); if (note) note.textContent = 'Private Räume erscheinen nicht in der Liste. Tritt ihnen mit dem Servercode bei.';
    if (!this.rooms.length) {
      list.innerHTML = `<div class="empty-state"><div class="big-ico">📡</div><strong>Gerade sind keine öffentlichen Server offen.</strong><span>Eröffne deinen eigenen Server – du kannst auch allein spielen.</span></div>`;
      return;
    }
    list.innerHTML = this.rooms.map((r) => {
      const playing = r.state === 'playing';
      const full = r.playerCount >= r.maxPlayers;
      const joinable = !full && (!playing || r.allowLateJoin);
      const label = full ? 'Voll' : playing && !r.allowLateJoin ? 'Läuft bereits' : playing ? 'Spiel läuft · Beitreten' : 'Beitreten';
      const stateBadge = playing ? '<span class="badge playing">● Runde läuft</span>' : '<span class="badge">● Wartet auf Spieler</span>';
      return `<div class="server-card panel">
        <div class="server-head"><div><div class="server-name">${esc(r.name)}</div><div class="server-host">Host: ${esc(r.hostName || '—')}</div></div>${stateBadge}</div>
        <div class="server-meta"><span class="chip">${r.isPrivate ? '🔒 Privat' : '🌐 Öffentlich'}</span><span class="chip">${r.allowLateJoin ? '🚪 Spätbeitritt' : '⛔ Kein Spätbeitritt'}</span><span class="chip">⚡ Ereignisse: ${esc({ off: 'Aus', low: 'Selten', normal: 'Normal', high: 'Häufig' }[r.eventFrequency] || 'Normal')}</span></div>
        <div class="server-foot"><span class="server-players">👥 ${r.playerCount}/${r.maxPlayers} Spieler</span><button class="btn ${joinable ? 'btn-primary' : 'btn-ghost'} btn-sm" data-join-code="${esc(r.code)}" ${joinable ? '' : 'disabled'}>${label}</button></div>
      </div>`;
    }).join('');
    list.querySelectorAll('[data-join-code]').forEach((btn) => btn.addEventListener('click', () => this.joinFromList(btn.dataset.joinCode, btn)));
  }

  async joinFromList(code, btn) {
    this.unlockAudio();
    setBusy(btn, true, 'Trete bei …');
    try {
      const res = await this.net.emitAck('room:join', { code }, 9000);
      if (!res?.ok) { toast(res?.error || 'Beitritt fehlgeschlagen.', 'warn', 3400); this.audio.ui('error'); return; }
      this.audio.ui('success');
      const room = res.room || this.lobbyState;
      if (room && room.state !== 'playing') { this.lobbyState = room; this.lastRoomState = room; this.showLobby(room); }
    } catch (err) { toast(err?.message || 'Beitritt fehlgeschlagen.', 'warn', 3400); this.audio.ui('error'); }
    finally { setBusy(btn, false); this.loadLobbyList(); }
  }

  // ============================================================ Lobby

  updateLobbyHeader() {
    const s = this.lobbyState; if (!s) return;
    const isHost = !!s.you?.isHost;
    const stateEl = $id('lobby-state');
    if (stateEl) {
      const playing = s.state === 'playing';
      stateEl.textContent = playing ? '● Runde startet …' : '● Warte auf Start';
      stateEl.classList.toggle('playing', playing);
    }
    const countEl = $id('lobby-count'); if (countEl) countEl.textContent = `${s.players?.length || 0}/${s.maxPlayers}`;
    const startBtn = $id('lobby-start');
    if (startBtn) {
      startBtn.disabled = !isHost || s.state === 'playing';
      startBtn.textContent = isHost ? '▶ Runde starten' : '⏳ Warte auf Host …';
    }
    const hint = $id('lobby-start-hint');
    if (hint) hint.textContent = isHost ? 'Du bist Host: Starte die Runde, sobald alle bereit sind. Du kannst auch allein starten.' : `Der Host (${s.hostName || '—'}) startet die Runde. Du kannst dich solange im Chat absprechen.`;
  }

  renderLobby(s) {
    if (!s) return;
    const isHost = !!s.you?.isHost;
    const set = (id, text) => { const el = $id(id); if (el) el.textContent = text; };
    set('lobby-name', s.name || 'Raum');
    set('lobby-code', s.code || '-----');
    this.updateLobbyHeader();
    // Spielerliste
    const list = $id('lobby-players');
    if (list) {
      const players = s.players || [];
      set('lobby-players-sub', `${players.filter((p) => p.connected !== false).length} verbunden · ${players.length} insgesamt`);
      list.innerHTML = players.map((p) => {
        const colorHex = SHOP_BY_ID[p.customization?.color]?.value || '#3b82f6';
        const letter = String(p.username || '?').trim().charAt(0).toUpperCase();
        const offline = p.connected === false;
        const teamBadge = s.settings?.mode === 'team_battle' ? `<span class="chip" style="padding:1px 6px;font-size:10px">${p.team === 'beta' ? '🔴 Beta' : '🔵 Alpha'}</span>` : '';
        return `<div class="player-row${p.id === s.you?.id ? ' me' : ''}${offline ? ' offline' : ''}">
          <div class="player-swatch" style="background:${esc(colorHex)}">${esc(letter)}</div>
          <div class="player-info"><strong>${esc(p.username)}${offline ? ' <small>(getrennt)</small>' : ''}</strong><small>Level ${esc(p.level)} · ${esc(p.rank)} · ${esc(p.professionIcon || '📦')} ${esc(p.professionName || 'Lagerarbeiter')}${p.professionLevel ? ` (Stufe ${esc(p.professionLevel)})` : ''}</small></div>
          <div class="player-badges">${teamBadge}${p.isHost ? '<span class="badge-host">★ Host</span>' : ''}${p.id === s.you?.id ? '<span class="badge-you">Du</span>' : ''}${isHost && p.id !== s.you?.id ? `<button class="player-kick" data-kick="${esc(p.id)}" data-kick-name="${esc(p.username)}">Entfernen</button>` : ''}</div>
        </div>`;
      }).join('');
    }
    // Einstellungen (V2: Modus, Karte/Abstimmung, Rundenzeit, Score-Limit, Rotation, Sabotage-Methoden)
    const maxEl = $id('lobby-max'), lateEl = $id('lobby-late'), sabEl = $id('lobby-sabotage'), evEl = $id('lobby-events');
    const modeEl = $id('lobby-mode'), rsEl = $id('lobby-round-seconds'), slEl = $id('lobby-score-limit');
    const rotEl = $id('lobby-rotation'), autoEl = $id('lobby-auto');
    const cfEl = $id('lobby-chaos-freq'), ciEl = $id('lobby-chaos-intensity'), cmEl = $id('lobby-chaos-max'), nrEl = $id('lobby-netrate');
    const st = s.settings || {};
    const setIf = (el, prop, val) => { if (!el || document.activeElement === el) return; if (prop === 'checked') el.checked = !!val; else el.value = String(val); };
    setIf(maxEl, 'value', s.maxPlayers ?? 12);
    setIf(lateEl, 'checked', st.allowLateJoin !== false);
    setIf(sabEl, 'checked', st.sabotageEnabled !== false);
    setIf(evEl, 'value', st.eventFrequency || 'normal');
    setIf(modeEl, 'value', st.mode || 'teamwork');
    setIf(rsEl, 'value', st.roundSeconds ?? 600);
    setIf(slEl, 'value', st.scoreLimit ?? 10);
    setIf(rotEl, 'checked', st.mapRotation !== false && st.mapRotation !== undefined ? st.mapRotation : false);
    setIf(autoEl, 'checked', !!st.autoNextRound);
    setIf(cfEl, 'value', st.chaosFrequency || 'normal');
    setIf(ciEl, 'value', st.chaosIntensity || 'normal');
    setIf(cmEl, 'value', st.maxChaosEvents ?? 3);
    setIf(nrEl, 'value', s.you?.netRate || st.networkRate || 15);
    for (const el of [maxEl, lateEl, sabEl, evEl, modeEl, rsEl, slEl, rotEl, autoEl, cfEl, ciEl, cmEl, nrEl]) if (el) el.disabled = !isHost || s.state === 'playing';
    // Kartenabstimmung
    const voteEl = $id('lobby-vote');
    if (voteEl) {
      const mv = s.mapVotes || { counts: {}, total: 0, myVote: null };
      const activeId = s.activeMapId || st.mapId;
      voteEl.innerHTML = (s.maps || []).map((m) => {
        const cnt = mv.counts?.[m.id] || 0;
        const voted = mv.myVote === m.id;
        const isActive = activeId === m.id;
        return `<button type="button" class="vote-card${voted ? ' voted' : ''}" data-vote-map="${esc(m.id)}" data-vote-name="${esc(m.name)}">
          <strong>${isActive ? '📍 ' : ''}${esc(m.name)} ${voted ? '<span class="badge-you">Deine Stimme</span>' : ''}</strong>
          <small>${esc(m.description || '')}</small>
          <span class="vote-count">🗳️ ${cnt} ${cnt === 1 ? 'Stimme' : 'Stimmen'}${isActive ? ' · aktuell gespielt' : ''}</span>
        </button>`;
      }).join('') + `<div class="muted small" style="grid-column:1/-1">Abgestimmt: ${mv.total || 0} Spieler · Die Karte mit den meisten Stimmen wird als Nächstes gespielt${st.mapRotation ? ' (Kartenrotation aktiv)' : ''}.</div>`;
    }
    // Sabotagemethoden einzeln
    const sabList = $id('lobby-sabotage-methods');
    if (sabList) {
      const sm = st.sabotageMethods || {};
      sabList.innerHTML = SABOTAGE_METHODS.map((m) => `<label class="sab-check" title="${esc(m.desc || '')}"><input type="checkbox" data-sab-method="${esc(m.id)}" ${sm[m.id] !== false ? 'checked' : ''} ${!isHost || s.state === 'playing' ? 'disabled' : ''} /><span>${esc(m.icon || '😈')} ${esc(m.name)} <small class="muted">(${Math.round((m.cooldownMs || 5000) / 1000)} s)</small></span></label>`).join('');
    }
    const saveBtn = $id('lobby-settings-save'); if (saveBtn) saveBtn.disabled = !isHost;
    set('lobby-settings-role', isHost ? '– du bist Host' : '– nur der Host kann ändern');
    set('lobby-settings-status', isHost ? '' : '🔒 Nur der Host kann die Einstellungen ändern.');
    const startHint = $id('lobby-start-hint');
    const mi = s.modeInfo || GAME_MODE_BY_ID[st.mode];
    if (startHint && mi && isHost) startHint.textContent = `${mi.icon || ''} ${mi.name}: ${mi.desc || ''} Du bist Host – starte die Runde, sobald alle bereit sind.`;
    this.renderLobbyChain(s);
    // Chat
    this.renderLobbyChat(s);
  }

  renderLobbyChat(s) {
    const log = $id('lobby-chat-log'); if (!log) return;
    log.innerHTML = '';
    const hist = Array.isArray(s.chatHistory) ? s.chatHistory : [];
    if (!hist.length) { const empty = document.createElement('div'); empty.className = 'chat-empty'; empty.textContent = 'Noch keine Nachrichten. Sag Hallo!'; log.appendChild(empty); return; }
    for (const m of hist) this.appendLobbyChat(m, false);
    log.scrollTop = log.scrollHeight;
  }

  appendLobbyChat(m, scroll = true) {
    const log = $id('lobby-chat-log'); if (!log || !m) return;
    const empty = log.querySelector('.chat-empty'); if (empty) empty.remove();
    const line = document.createElement('div');
    line.className = `chat-line${m.system ? ' chat-system' : ''}`;
    if (m.system) line.textContent = m.text;
    else {
      const who = document.createElement('span'); who.className = 'chat-author'; who.textContent = `${m.username}: `;
      line.appendChild(who); line.appendChild(document.createTextNode(m.text));
    }
    log.appendChild(line);
    while (log.children.length > 60) log.removeChild(log.firstChild);
    if (scroll) log.scrollTop = log.scrollHeight;
  }

  async saveLobbySettings(btn) {
    const s = this.lobbyState; if (!s || !s.you?.isHost) { toast('Nur der Host kann die Einstellungen ändern.', 'warn'); return; }
    const maxPlayers = Math.floor(Number($id('lobby-max').value));
    if (!Number.isFinite(maxPlayers) || maxPlayers < 1 || maxPlayers > 32) { toast('Die maximale Spielerzahl muss zwischen 1 und 32 liegen.', 'warn'); return; }
    const patch = { maxPlayers, allowLateJoin: $id('lobby-late').checked, sabotageEnabled: $id('lobby-sabotage').checked, eventFrequency: $id('lobby-events').value };
    const modeEl = $id('lobby-mode'), rsEl = $id('lobby-round-seconds'), slEl = $id('lobby-score-limit'), rotEl = $id('lobby-rotation'), autoEl = $id('lobby-auto');
    if (modeEl) patch.mode = modeEl.value;
    if (rsEl) patch.roundSeconds = Math.floor(Number(rsEl.value));
    if (slEl) patch.scoreLimit = Math.floor(Number(slEl.value));
    if (rotEl) patch.mapRotation = rotEl.checked;
    if (autoEl) patch.autoNextRound = autoEl.checked;
    const cf = $id('lobby-chaos-freq'), ci = $id('lobby-chaos-intensity'), cm = $id('lobby-chaos-max'), nr = $id('lobby-netrate');
    if (cf) patch.chaosFrequency = cf.value;
    if (ci) patch.chaosIntensity = ci.value;
    if (cm) patch.maxChaosEvents = Number(cm.value);
    if (nr) patch.networkRate = Number(nr.value);
    const smEls = document.querySelectorAll('[data-sab-method]');
    if (smEls.length) { patch.sabotageMethods = {}; smEls.forEach((el) => { patch.sabotageMethods[el.dataset.sabMethod] = el.checked; }); }
    setBusy(btn, true, 'Speichere …');
    const status = $id('lobby-settings-status');
    try {
      const res = await this.net.emitAck('room:updateSettings', patch);
      if (!res?.ok) { if (status) status.textContent = res?.error || 'Speichern fehlgeschlagen.'; toast(res?.error || 'Einstellungen konnten nicht gespeichert werden.', 'warn'); this.audio.ui('error'); }
      else { if (status) status.textContent = '✅ Gespeichert'; this.audio.ui('click'); }
    } catch (err) { if (status) status.textContent = 'Speichern fehlgeschlagen.'; toast(err?.message || 'Einstellungen konnten nicht gespeichert werden.', 'warn'); }
    finally { setBusy(btn, false); }
  }

  // ---------- Auftrags-Editor in der Lobby (V3.1) ----------

  renderLobbyChain(s = this.lobbyState) {
    if (!s) return;
    const st = s.settings || {};
    const chain = Array.isArray(st.orderChain) ? st.orderChain : [];
    const isHost = !!s.you?.isHost;
    const locked = s.state === 'playing';
    const editable = isHost && !locked;
    const mapId = s.activeMapId || st.mapId || 'logistics';
    const mapInfo = (s.maps || []).find((m) => m.id === mapId);
    const allowed = Array.isArray(mapInfo?.orderTypes) ? mapInfo.orderTypes : [];
    const addSel = $id('lobby-chain-add');
    const addBtn = $id('lobby-chain-add-btn');
    if (addSel) {
      const cur = addSel.value;
      addSel.innerHTML = '<option value="">Auftragstyp wählen …</option>' + allowed.map((id) => `<option value="${esc(id)}">${esc(ORDER_TYPE_INFO[id]?.icon || '📦')} ${esc(ORDER_TYPE_INFO[id]?.title || id)}</option>`).join('');
      addSel.value = allowed.includes(cur) ? cur : '';
      addSel.disabled = !editable || chain.length >= MAX_ORDER_CHAIN;
    }
    if (addBtn) addBtn.disabled = !editable || chain.length >= MAX_ORDER_CHAIN;
    const list = $id('lobby-chain-list');
    if (list) {
      const items = describeOrderChain(chain);
      list.innerHTML = items.length
        ? items.map((it, i) => `<span class="chain-chip"><b>${i + 1}.</b> ${esc(it.icon)} ${esc(it.title)}${editable ? `<button type="button" class="chain-remove" data-chain-remove="${i}" title="Auftrag aus dem Plan entfernen">✖</button>` : ''}</span>`).join('')
        : '<span class="muted small">Aktuell kein eigener Plan – die Aufträge werden zufällig gewählt.</span>';
    }
    const code = encodeOrderChain(chain);
    const codeEl = $id('lobby-chain-code');
    if (codeEl && document.activeElement !== codeEl) { codeEl.value = code; codeEl.placeholder = 'Plan-Code, z. B. DCK1-sort_packages.load_van'; }
    const copyBtn = $id('lobby-chain-copy'); if (copyBtn) copyBtn.disabled = !chain.length;
    const importBtn = $id('lobby-chain-import'); if (importBtn) importBtn.disabled = !editable;
    const status = $id('lobby-chain-status');
    if (status) {
      if (locked) status.textContent = 'Während der Runde kann der Plan nicht geändert werden.';
      else if (!isHost) status.textContent = chain.length ? 'Der Host hat einen eigenen Auftragsplan festgelegt.' : 'Nur der Host kann einen Auftragsplan festlegen.';
      else status.textContent = chain.length ? `Eigener Plan aktiv: ${chain.length} ${chain.length === 1 ? 'Auftrag' : 'Aufträge'} in fester Reihenfolge.` : 'Ohne eigenen Plan werden die Aufträge zufällig gewählt.';
    }
  }

  async applyOrderChain(chain) {
    const s = this.lobbyState;
    if (!s || !s.you?.isHost) { toast('Nur der Host kann den Auftragsplan ändern.', 'warn'); return false; }
    if (s.state === 'playing') { toast('Der Auftragsplan kann nur in der Lobby geändert werden.', 'warn'); return false; }
    const status = $id('lobby-chain-status');
    try {
      const res = await this.net.emitAck('room:updateSettings', { orderChain: chain });
      if (!res?.ok) {
        const msg = res?.error || 'Auftragsplan konnte nicht gespeichert werden.';
        if (status) status.textContent = msg;
        toast(msg, 'warn', 3000); this.audio.ui('error'); return false;
      }
      this.audio.ui('click');
      return true;
    } catch (err) { toast(err?.message || 'Auftragsplan konnte nicht gespeichert werden.', 'warn', 3000); return false; }
  }

  bindLobbyChain() {
    $id('lobby-chain-add-btn')?.addEventListener('click', async () => {
      const s = this.lobbyState; if (!s) return;
      const sel = $id('lobby-chain-add'); const id = sel?.value || '';
      const chain = Array.isArray(s.settings?.orderChain) ? s.settings.orderChain : [];
      if (!id) { toast('Bitte wähle zuerst einen Auftragstyp aus.', 'info', 2200); return; }
      if (chain.includes(id)) { toast('Dieser Auftragstyp ist bereits im Plan.', 'info', 2200); return; }
      if (chain.length >= MAX_ORDER_CHAIN) { toast(`Ein Plan darf höchstens ${MAX_ORDER_CHAIN} Aufträge enthalten.`, 'info', 2400); return; }
      await this.applyOrderChain([...chain, id]);
    });
    $id('lobby-chain-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-chain-remove]'); if (!btn) return;
      const chain = Array.isArray(this.lobbyState?.settings?.orderChain) ? this.lobbyState.settings.orderChain : [];
      const idx = Number(btn.dataset.chainRemove);
      if (!Number.isInteger(idx) || idx < 0 || idx >= chain.length) return;
      await this.applyOrderChain(chain.filter((_, i) => i !== idx));
    });
    $id('lobby-chain-copy')?.addEventListener('click', async () => {
      const chain = this.lobbyState?.settings?.orderChain || [];
      const code = encodeOrderChain(chain);
      if (!code) { toast('Es gibt noch keinen Auftragsplan zum Kopieren.', 'info', 2400); return; }
      toast(await copyText(code) ? `Plan-Code kopiert: ${code}` : `Plan-Code: ${code}`, 'info', 3000);
    });
    $id('lobby-chain-import')?.addEventListener('click', async () => {
      const input = $id('lobby-chain-code'); const status = $id('lobby-chain-status');
      const decoded = decodeOrderChain(input?.value || '');
      if (!decoded.ok) { if (status) status.textContent = decoded.error; toast(decoded.error, 'warn', 3000); this.audio.ui('error'); return; }
      const s = this.lobbyState; const mapId = s?.activeMapId || s?.settings?.mapId || 'logistics';
      const mapInfo = (s?.maps || []).find((m) => m.id === mapId);
      const allowed = Array.isArray(mapInfo?.orderTypes) ? mapInfo.orderTypes : [];
      const usable = allowed.length ? decoded.chain.filter((t) => allowed.includes(t)) : decoded.chain;
      if (!usable.length) { const msg = 'Kein Auftrag aus dem Code passt zur aktuellen Karte.'; if (status) status.textContent = msg; toast(msg, 'warn', 3000); return; }
      const ok = await this.applyOrderChain(usable);
      if (ok) toast(`Auftragsplan geladen (${usable.length} ${usable.length === 1 ? 'Auftrag' : 'Aufträge'}).${usable.length < decoded.chain.length ? ' Nicht passende Aufträge der anderen Karte wurden entfernt.' : ''}`, 'success', 3200);
    });
  }

  async leaveRoomAndMenu(btn) {
    if (btn) setBusy(btn, true, 'Verlasse …');
    this.hidePause();
    this.destroyGame(false);
    this.lobbyState = null;
    this.lastRoomState = null;
    try { if (this.net.connected) await this.net.emitAck('room:leave', {}, 3000); } catch { /* egal */ }
    if (btn) setBusy(btn, false);
    this.showMenu('play');
    this.syncProfileSoon(350);
  }

  // ============================================================ Spielstart / -ende / Pause

  startGame(payload) {
    if (!payload || !this.profile) return;
    this.destroyGame(false);
    this.lobbyState = payload.room || this.lobbyState;
    this.lastRoomState = payload.room || this.lastRoomState;
    this.hideOrderResult();
    this.hideEventBanner();
    this.hideOrderBanner();
    $id('pause-overlay').classList.add('hidden');
    this.hideRoundEnd();
    this.showScreenGame();
    this.disposeMenuScene();
    this.syncMenuMusic();
    try {
      this.game = new GameClient(this);
      this.game.init(payload);
      this.screen = 'game';
    } catch (err) {
      console.error('[Spiel] Start fehlgeschlagen:', err);
      toast(`Die Spielwelt konnte nicht geladen werden: ${err?.message || 'Unbekannter Fehler'}`, 'error', 5500);
      this.game = null;
      this.leaveRoomAndMenu(null);
    }
  }

  showScreenGame() {
    this.hideAllScreens();
    $id('boot-screen').classList.add('hidden');
    $id('screen-game').classList.remove('hidden');
    const mc = $id('mobile-controls'); if (mc) mc.classList.remove('in-vehicle');
  }

  destroyGame(showMenuAfter = false) {
    if (this.resultTimer) { clearTimeout(this.resultTimer); this.resultTimer = null; }
    if (this.resultCountdown) { clearInterval(this.resultCountdown); this.resultCountdown = null; }
    this.hideEventBanner(); this.hideOrderBanner();
    $id('order-result')?.classList.add('hidden');
    if (this.game) {
      try { this.game.destroy(); } catch (err) { console.warn('[Spiel] Aufräumen:', err); }
      this.game = null;
    }
    const mc = $id('mobile-controls'); if (mc) { mc.classList.remove('in-vehicle'); }
    $id('hud-scoreboard')?.classList.add('hidden');
    void showMenuAfter;
  }

  returnToLobbyUi() {
    this.hidePause();
    this.hideRoundEnd();
    this.destroyGame(false);
    const s = this.lobbyState || this.lastRoomState;
    if (s && (s.state === 'waiting' || s.state === 'lobby')) { this.showLobby(s); }
    else if (s) { this.lobbyState = { ...s, state: 'waiting' }; this.showLobby(this.lobbyState); try { this.net.emit('room:state:request'); } catch { /* egal */ } }
    else { this.showMenu('play'); try { this.net.emit('room:state:request'); } catch { /* egal */ } }
    this.syncProfileSoon(300);
  }

  onRoundEnded(r) {
    if (!r) return;
    const el = $id('round-end'); if (!el) return;
    const tb = r.mode === 'team_battle';
    const title = tb ? (r.winner === 'draw' ? 'Unentschieden!' : r.winner === 'alpha' ? 'Team Alpha gewinnt!' : r.winner === 'beta' ? 'Team Beta gewinnt!' : 'Runde beendet!') : r.mode === 'sandbox' ? 'Sandbox beendet' : 'Runde beendet!';
    $id('round-end-title').textContent = title;
    const reason = r.reason === 'time' ? '⏱ Zeit abgelaufen' : r.reason === 'score' ? '🏁 Punktelimit erreicht' : '🚪 Vom Host beendet';
    const mapName = (this.lobbyState?.maps || this.lastRoomState?.maps || []).find((m) => m.id === r.mapId)?.name || r.mapId || '—';
    const t = r.totals || {};
    const me = this.game?.you || this.profile?.id;
    const rows = Array.isArray(r.players) ? [...r.players].sort((a, b) => (b.score || 0) - (a.score || 0)) : [];
    const awards = Array.isArray(r.awards) ? r.awards : [];
    const tp = r.teamPerformance || {};
    const fmtT = (v) => fmtNumber(Math.round(v || 0));
    const teamHtml = r.mode === 'team_battle' ? `
      <div class="round-eval-teams">
        <div class="round-eval-team alpha"><b>🔵 Alpha</b><span>${fmtT(tp.alpha?.orders)} Aufträge · ${fmtMoney(tp.alpha?.money || 0)} · ${fmtT(tp.alpha?.xp)} XP</span></div>
        <div class="round-eval-team beta"><b>🔴 Beta</b><span>${fmtT(tp.beta?.orders)} Aufträge · ${fmtMoney(tp.beta?.money || 0)} · ${fmtT(tp.beta?.xp)} XP</span></div>
      </div>` : '';
    const awardHtml = awards.length ? `<div class="round-eval-awards"><h4>🏆 Auszeichnungen</h4><div class="round-eval-award-grid">${awards.map((a) => `<div class="round-eval-award"><span class="ico">${esc(a.icon || '🏅')}</span><div><b>${esc(a.name || a.id)}</b><small>${esc(a.username || '')} · ${fmtT(a.value)}</small><p>${esc(a.desc || '')}</p></div></div>`).join('')}</div></div>` : '';
    const mishap = r.funniestMishap?.text ? `<div class="round-eval-mishap"><b>😂 Lustigstes Missgeschick</b><span>${esc(r.funniestMishap.text)}</span></div>` : '';
    const tableHtml = rows.length ? `<div class="round-eval-table-wrap"><table class="round-eval-table"><thead><tr><th>Spieler</th><th>Aufträge</th><th>Geld</th><th>XP</th><th>Transport</th><th>Chaos</th><th>Stürze</th><th>Punkte</th></tr></thead><tbody>${rows.map((p) => `<tr class="${p.id === me ? 'me' : ''}"><td><b>${esc(p.username)}</b>${p.id === me ? ' <span class="badge-you">Du</span>' : ''}<div class="round-eval-badges">${(p.awards || []).map((a) => `<span title="${esc(a.desc || '')}">${esc(a.icon || '🏅')} ${esc(a.name || '')}</span>`).join('')}</div></td><td>${fmtT(p.orders)}</td><td>${fmtMoney(p.money || 0)}</td><td>${fmtT(p.xp)}</td><td>${fmtT(p.transported)}</td><td>${fmtT(p.chaos)}</td><td>${fmtT(p.falls)}</td><td><b>${fmtT(p.score)}</b></td></tr>`).join('')}</tbody></table></div>` : '';
    $id('round-end-body').innerHTML = `<div class="muted">${esc(reason)} · Karte: ${esc(mapName)} · Modus: ${esc(GAME_MODE_BY_ID[r.mode]?.name || r.modeName || r.mode || '—')}</div>
      ${tb ? `<div class="round-end-score"><span class="alpha">Alpha ${r.teamScores?.alpha ?? 0}</span><span>:</span><span class="beta">${r.teamScores?.beta ?? 0} Beta</span></div>` : ''}
      <div class="round-eval-totals">
        <div><span>✅</span><b>${fmtT(t.orders ?? r.ordersCompleted)}</b><small>Aufträge</small></div>
        <div><span>💰</span><b>${fmtMoney(t.money || 0)}</b><small>Spielgeld</small></div>
        <div><span>⭐</span><b>${fmtT(t.xp)}</b><small>Erfahrung</small></div>
        <div><span>📦</span><b>${fmtT(t.transported)}</b><small>Transportiert</small></div>
        <div><span>😈</span><b>${fmtT(t.chaos)}</b><small>Chaos</small></div>
        <div><span>🤸</span><b>${fmtT(t.falls)}</b><small>Umgefallen</small></div>
      </div>
      ${teamHtml}${mishap}${awardHtml}${tableHtml}`;
    $id('round-end-hint').textContent = 'Alle Fortschritte und Auszeichnungen wurden gespeichert. Die Lobby öffnet sich in wenigen Sekunden automatisch.';
    el.classList.remove('hidden');
    this.audio.ui('success');
    if (this.roundEndTimer) clearTimeout(this.roundEndTimer);
    this.roundEndTimer = setTimeout(() => this.hideRoundEnd(), 16000);
  }

  hideRoundEnd() {
    if (this.roundEndTimer) { clearTimeout(this.roundEndTimer); this.roundEndTimer = null; }
    $id('round-end')?.classList.add('hidden');
  }

  openPause() {
    if (!this.game || this.game.paused) return;
    this.game.setPaused(true);
    const s = this.lastRoomState || this.lobbyState;
    const isHost = !!s?.you?.isHost;
    $$('.pause-host').forEach((el) => el.classList.toggle('hidden', !isHost));
    const roomEl = $id('pause-room'); if (roomEl) roomEl.textContent = s ? `${s.name} · Code ${s.code}` : '';
    $id('pause-event-type').value = '';
    this.renderPauseControls();
    this.renderPauseGraphics();
    $id('pause-controls').classList.add('hidden');
    $id('pause-overlay').classList.remove('hidden');
    this.audio.ui('click');
  }

  hidePause() {
    $id('pause-overlay')?.classList.add('hidden');
  }

  resumeGame() {
    this.hidePause();
    if (this.game) this.game.setPaused(false);
  }

  // ---------- Grafik im Pausenmenü sofort ändern (V3.1) ----------

  renderPauseGraphics() {
    if (!this.profile) return;
    const g = this.profile.graphics || {};
    const setVal = (id, v) => { const el = $id(id); if (el && el.tagName === 'SELECT') { const s = String(v); el.value = [...el.options].some((o) => o.value === s) ? s : (el.options[0]?.value || s); } };
    setVal('pause-gfx-preset', g.preset || 'auto');
    setVal('pause-gfx-res', g.resolutionScale === 'auto' || g.resolutionScale === undefined ? 'auto' : String(Number(g.resolutionScale)));
    setVal('pause-gfx-fps', String(g.fpsLimit ?? 60));
    const auto = $id('pause-gfx-auto'); if (auto) auto.checked = g.autoOptimize !== false;
    const info = $id('pause-gfx-info');
    if (info && this.game) {
      const fs = this.game.frameStats || {};
      const gm = this.gfx || {};
      info.textContent = `Aktuell: Ø ${Math.round(fs.avgFps || this.game.fps || 0)} FPS · 1%-Low ${Math.round(fs.onePercentLow || 0)} FPS · Qualität ${qualityLabel(gm.quality)} · Auflösung ${Math.round((gm.renderScale || 1) * 100)} %`;
    }
  }

  bindPauseGraphics() {
    const applyLive = () => {
      this.renderSettings();
      this.applyGraphicsLive();
      this.scheduleSettingsSave();
      this.renderPauseGraphics();
    };
    $id('pause-gfx-preset')?.addEventListener('change', (e) => {
      if (!this.profile) return;
      this.profile.graphics = applyGraphicsPreset(this.profile.graphics || {}, e.currentTarget.value);
      applyLive();
      this.audio.ui('click');
      toast(`Grafikprofil: ${qualityLabel(this.gfx.quality)} · Auflösung ${Math.round((this.gfx.renderScale || 1) * 100)} %`, 'info', 2000);
    });
    $id('pause-gfx-res')?.addEventListener('change', (e) => {
      if (!this.profile) return;
      const v = e.currentTarget.value;
      this.profile.graphics = { ...(this.profile.graphics || {}), resolutionScale: v === 'auto' ? 'auto' : Number(v) };
      applyLive();
    });
    $id('pause-gfx-fps')?.addEventListener('change', (e) => {
      if (!this.profile) return;
      this.profile.graphics = { ...(this.profile.graphics || {}), fpsLimit: Number(e.currentTarget.value) };
      applyLive();
    });
    $id('pause-gfx-auto')?.addEventListener('change', (e) => {
      if (!this.profile) return;
      this.profile.graphics = { ...(this.profile.graphics || {}), autoOptimize: !!e.currentTarget.checked };
      applyLive();
    });
  }

  // ============================================================ Banner / Ergebnisse

  showOrderBanner(o) {
    if (!o) return;
    this.hideOrderResult();
    const el = $id('order-banner');
    $id('order-banner-icon').textContent = o.icon || '📦';
    $id('order-banner-title').textContent = o.title || 'Neuer Auftrag';
    $id('order-banner-desc').textContent = `${o.desc || ''} · +${fmtMoney(o.reward?.money)} / +${o.reward?.xp || 0} XP`;
    el.classList.remove('hidden');
    if (this.orderBannerTimer) clearTimeout(this.orderBannerTimer);
    this.orderBannerTimer = setTimeout(() => this.hideOrderBanner(), 4200);
  }

  hideOrderBanner() {
    if (this.orderBannerTimer) { clearTimeout(this.orderBannerTimer); this.orderBannerTimer = null; }
    $id('order-banner')?.classList.add('hidden');
  }

  showEventBanner(ev) {
    if (!ev) return;
    const el = $id('event-banner'); if (!el) return;
    $id('event-icon').textContent = ev.icon || '⚡';
    $id('event-title').textContent = `Ereignis: ${ev.name || 'Störung'}`;
    $id('event-desc').textContent = ev.desc || '';
    const fill = $id('event-timer-fill');
    el.classList.remove('hidden');
    const total = 5200;
    if (fill) {
      fill.style.transition = 'none'; fill.style.width = '100%';
      requestAnimationFrame(() => { fill.style.transition = `width ${total}ms linear`; fill.style.width = '0%'; });
    }
    if (this.eventTimer) clearTimeout(this.eventTimer);
    this.eventTimer = setTimeout(() => this.hideEventBanner(), total + 300);
  }

  hideEventBanner() {
    if (this.eventTimer) { clearTimeout(this.eventTimer); this.eventTimer = null; }
    $id('event-banner')?.classList.add('hidden');
  }

  showOrderResult(r) {
    if (!r) return;
    const overlay = $id('order-result');
    const card = overlay.querySelector('.result-card');
    const ok = r.status === 'completed';
    card.classList.toggle('failed', !ok);
    $id('result-icon').textContent = ok ? '🎉' : '⏰';
    $id('result-title').textContent = ok ? 'Auftrag erfüllt!' : 'Zeit abgelaufen!';
    $id('result-sub').textContent = `${r.icon || '📦'} ${r.title || 'Auftrag'}`;
    $id('result-progress').textContent = `Fortschritt: ${r.progress ?? 0} / ${r.goal ?? 0}`;
    const me = this.game?.you || this.profile?.id;
    const rewards = Array.isArray(r.rewards) ? r.rewards : [];
    const rewEl = $id('result-rewards');
    if (ok) {
      rewEl.innerHTML = rewards.length ? rewards.map((rw) => `<div class="reward-row${rw.id === me ? ' me' : ''}"><span>${esc(rw.username)}${rw.id === me ? ' <span class="badge-you">Du</span>' : ''}${rw.levelUp ? ` <span class="levelup-tag">⬆ Level ${esc(rw.level)}!</span>` : ''}</span><b>+${fmtMoney(rw.money)} · +${esc(rw.xp)} XP</b></div>`).join('')
        : '<div class="muted small">Keine aktiven Spieler für die Belohnung erfasst.</div>';
    } else {
      rewEl.innerHTML = '<div class="muted small">Diesmal gab es keine Belohnung. Der nächste Auftrag kommt gleich – dann klappt es bestimmt!</div>';
    }
    const nextEl = $id('result-next');
    const totalMs = Math.max(1000, Number(r.nextOrderInMs) || 6000);
    const endsAt = Date.now() + totalMs;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      nextEl.textContent = left > 0 ? `Nächster Auftrag in ${left} s …` : 'Der nächste Auftrag kommt jetzt …';
      if (left <= 0) { clearInterval(this.resultCountdown); this.resultCountdown = null; }
    };
    tick();
    if (this.resultCountdown) clearInterval(this.resultCountdown);
    this.resultCountdown = setInterval(tick, 250);
    overlay.classList.remove('hidden');
    if (this.resultTimer) clearTimeout(this.resultTimer);
    this.resultTimer = setTimeout(() => this.hideOrderResult(), Math.min(9000, totalMs + 1800));
  }

  hideOrderResult() {
    if (this.resultTimer) { clearTimeout(this.resultTimer); this.resultTimer = null; }
    if (this.resultCountdown) { clearInterval(this.resultCountdown); this.resultCountdown = null; }
    $id('order-result')?.classList.add('hidden');
  }
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

const app = new App();
window.__dcApp = app; // für gezielte Diagnose im Browser (z. B. Konsole)
app.start();
