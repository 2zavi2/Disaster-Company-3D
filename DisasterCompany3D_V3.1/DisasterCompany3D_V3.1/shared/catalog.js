// Disaster Company 3D – gemeinsamer Katalog für Client und Server (V3.1 – Aufgaben, Foto-Modus & Grafik-Feinschliff).
// Alle Werte hier sind autoritativ für Preise, Ränge, Item-Massen, Berufe und Standardeinstellungen.

export const GAME_VERSION = '3.1.0';
export const MAX_PLAYERS = 32;
export const AUTOSAVE_INTERVAL_MS = 30_000;
export const SHOVE_COOLDOWN_MS = 5_000;
export const RAGDOLL_IMMUNITY_MS = 2_200;
export const THROW_COOLDOWN_MS = 450;
export const GRAB_RANGE = 2.7;
export const GRAB_MAX_MASS = 45;
export const SINGLE_CARRY_MAX_MASS = 12;
export const INTEREST_RADIUS = 50;
export const MAP_VOTE_TIME_MS = 0;

export const COLORS = Object.freeze({
  red: { name: 'Rot', hex: '#e94b4b' },
  blue: { name: 'Blau', hex: '#3b82f6' },
  green: { name: 'Grün', hex: '#34b86b' },
  yellow: { name: 'Gelb', hex: '#f2c230' },
});

export const COLOR_IDS = Object.freeze(Object.keys(COLORS));

// ---------------------------------------------------------------- Fortschritt

export const RANKS = Object.freeze([
  { level: 1, name: 'Praktikant' },
  { level: 5, name: 'Lagerhelfer' },
  { level: 10, name: 'Lagermitarbeiter' },
  { level: 20, name: 'Teamleiter' },
  { level: 35, name: 'Lagerleiter' },
  { level: 50, name: 'Geschäftsführer' },
]);

/** Benötigte XP, um vom angegebenen Level ins nächste Level aufzusteigen. */
export function xpForNextLevel(level) {
  return 100 + (Math.max(1, level) - 1) * 35;
}

/** Berechnet Level und XP-Fortschritt aus den gesamten Erfahrungspunkten. */
export function levelFromXp(totalXp) {
  let remaining = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = 1;
  while (level < 120) {
    const need = xpForNextLevel(level);
    if (remaining < need) break;
    remaining -= need;
    level += 1;
  }
  return {
    level,
    xpIntoLevel: remaining,
    xpForNext: xpForNextLevel(level),
    totalXp: Math.max(0, Math.floor(Number(totalXp) || 0)),
  };
}

export function totalXpForLevel(level) {
  let sum = 0;
  for (let i = 1; i < level; i++) sum += xpForNextLevel(i);
  return sum;
}

export function rankForLevel(level) {
  let rank = RANKS[0];
  for (const r of RANKS) if (level >= r.level) rank = r;
  return rank;
}

export function nextRankForLevel(level) {
  return RANKS.find((r) => r.level > level) || null;
}

// ---------------------------------------------------------------------- Shop

export const SHOP_CATEGORIES = Object.freeze([
  { id: 'color', name: 'Charakterfarben', icon: '🎨' },
  { id: 'outfit', name: 'Arbeitskleidung', icon: '🧥' },
  { id: 'vest', name: 'Warnwesten', icon: '🦺' },
  { id: 'helmet', name: 'Helme', icon: '⛑️' },
  { id: 'hat', name: 'Hüte', icon: '🎩' },
  { id: 'glasses', name: 'Brillen', icon: '🕶️' },
  { id: 'accessory', name: 'Accessoires', icon: '✨' },
  { id: 'costume', name: 'Lustige Kostüme', icon: '🦖' },
  { id: 'backpack', name: 'Rucksäcke', icon: '🎒' },
  { id: 'dance', name: 'Tänze', icon: '💃' },
  { id: 'emote', name: 'Emotes', icon: '😄' },
  { id: 'vehicle_skin', name: 'Fahrzeuglackierungen', icon: '🚚' },
]);

export const SHOP_ITEMS = Object.freeze([
  // ---------------------------------------------------------------- Farben
  { id: 'color_blue', category: 'color', name: 'Klassisch Blau', price: 0, value: '#3b82f6', desc: 'Der Standardlook der Disaster Company.' },
  { id: 'color_green', category: 'color', name: 'Signalgrün', price: 80, value: '#2e9e63', desc: 'Immer gut sichtbar.' },
  { id: 'color_orange', category: 'color', name: 'Warnorange', price: 90, value: '#ef7a1a', desc: 'Wie eine Frisbee-Weste.' },
  { id: 'color_red', category: 'color', name: 'Feuerrot', price: 120, value: '#d9413b', desc: 'Fällt garantiert auf.' },
  { id: 'color_yellow', category: 'color', name: 'Postgelb', price: 120, value: '#e3b52c', desc: 'Pakete mögen diese Farbe.' },
  { id: 'color_purple', category: 'color', name: 'Lila Luxus', price: 160, value: '#8b5cf6', desc: 'Für aufstrebende Lagerleiter.' },
  { id: 'color_pink', category: 'color', name: 'Pink Panne', price: 160, value: '#ec5c9a', desc: 'Auffällig, aber stilvoll.' },
  { id: 'color_black', category: 'color', name: 'Nachtschicht', price: 200, value: '#28303d', desc: 'Perfekt für die Spätschicht.' },
  // ------------------------------------------------------- Arbeitskleidung
  { id: 'outfit_jacket', category: 'outfit', name: 'Arbeitsjacke', price: 0, desc: 'Robuste Jacke mit Reflexstreifen.' },
  { id: 'outfit_overalls', category: 'outfit', name: 'Latzhose', price: 140, desc: 'Klassiker mit vielen Taschen.' },
  { id: 'outfit_vest', category: 'outfit', name: 'Warnweste', price: 180, desc: 'Doppelte Sichtbarkeit inklusive.' },
  { id: 'outfit_shirt', category: 'outfit', name: 'Firmenhemd', price: 220, desc: 'Sieht fast seriös aus.' },
  { id: 'outfit_raincoat', category: 'outfit', name: 'Regenjacke', price: 300, desc: 'Für alle Eventualitäten im Außenbereich.' },
  { id: 'outfit_mechanic', category: 'outfit', name: 'Mechaniker-Overall', price: 260, desc: 'Schmutzabweisend und mit vielen Werkzeugtaschen.' },
  { id: 'outfit_chef', category: 'outfit', name: 'Küchenjacke', price: 240, desc: 'Weiß, knapp und immer bereit für die Kantine.' },
  { id: 'outfit_hi_vis', category: 'outfit', name: 'Hafen-Ölzeug', price: 320, desc: 'Gelbes Ölzeug für Wind und Wetter am Kai.' },
  { id: 'outfit_security', category: 'outfit', name: 'Werkschutz', price: 340, desc: 'Dunkle Uniform mit goldenen Schulterklappen.' },
  { id: 'outfit_manager', category: 'outfit', name: 'Management-Anzug', price: 480, desc: 'Für Besprechungen, in denen niemand etwas versteht.' },
  // ------------------------------------------------------------- Warnwesten
  { id: 'vest_none', category: 'vest', name: 'Keine Weste', price: 0, desc: 'Ohne zusätzliche Weste.' },
  { id: 'vest_classic', category: 'vest', name: 'Warnweste Orange', price: 110, desc: 'Leuchtet schon von weitem.' },
  { id: 'vest_neon', category: 'vest', name: 'Neonweste', price: 190, desc: 'Extrem auffällig, auch bei Nacht.' },
  { id: 'vest_led', category: 'vest', name: 'LED-Sicherheitsweste', price: 330, desc: 'Mit leuchtenden Streifen für die Spätschicht.' },
  // ------------------------------------------------------------------ Helme
  { id: 'helmet_yellow', category: 'helmet', name: 'Bauhelm Gelb', price: 0, value: '#f5c518', desc: 'Der Klassiker.' },
  { id: 'helmet_none', category: 'helmet', name: 'Ohne Helm', price: 0, value: null, desc: 'Mutig. Oder vergesslich.' },
  { id: 'helmet_white', category: 'helmet', name: 'Bauhelm Weiß', price: 90, value: '#f1f5f9', desc: 'Für die Chefetage.' },
  { id: 'helmet_red', category: 'helmet', name: 'Bauhelm Rot', price: 110, value: '#e0483e', desc: 'Wie eine rote Warnleuchte.' },
  { id: 'helmet_blue', category: 'helmet', name: 'Bauhelm Blau', price: 110, value: '#2f7de1', desc: 'Passt zu fast jeder Schicht.' },
  { id: 'helmet_cap', category: 'helmet', name: 'Schirmmütze', price: 130, value: '#1f2937', desc: 'Wendig und luftig.' },
  { id: 'helmet_bucket', category: 'helmet', name: 'Eimer-Helm', price: 180, value: '#9ca3af', desc: 'Erfüllt fast alle Sicherheitsvorschriften.' },
  { id: 'helmet_gold', category: 'helmet', name: 'Goldener Helm', price: 520, value: '#f6c945', desc: 'Nur für echte Lagerlegenden.' },
  { id: 'helmet_vr', category: 'helmet', name: 'VR-Arbeitsvisier', price: 360, value: '#38bdf8', desc: 'Mit futuristischem Visier.' },
  { id: 'helmet_chef', category: 'helmet', name: 'Kochmütze', price: 210, value: '#f8fafc', desc: 'Passt perfekt zur Kantine.' },
  // -------------------------------------------------------------------- Hüte
  { id: 'hat_none', category: 'hat', name: 'Kein Hut', price: 0, desc: 'Freier Kopf.' },
  { id: 'hat_cap', category: 'hat', name: 'Baseballkappe', price: 80, desc: 'Schirm nach vorn, Blick nach vorn.' },
  { id: 'hat_beanie', category: 'hat', name: 'Wintermütze', price: 100, desc: 'Auch im Kühlhaus angenehm.' },
  { id: 'hat_cowboy', category: 'hat', name: 'Cowboyhut', price: 170, desc: 'Der schnellste Paketjäger im Westen.' },
  { id: 'hat_tophat', category: 'hat', name: 'Zylinder', price: 260, desc: 'Für feierliche Augenblicke.' },
  // ----------------------------------------------------------------- Brillen
  { id: 'glasses_none', category: 'glasses', name: 'Keine Brille', price: 0, desc: 'Freie Sicht.' },
  { id: 'glasses_sun', category: 'glasses', name: 'Sonnenbrille', price: 90, desc: 'Cool, selbst im Lager.' },
  { id: 'glasses_safety', category: 'glasses', name: 'Schutzbrille', price: 70, desc: 'Für sicheres Arbeiten an Maschinen.' },
  { id: 'glasses_3d', category: 'glasses', name: '3D-Brille', price: 140, desc: 'Lässt Kartons dreidimensionaler wirken.' },
  { id: 'glasses_star', category: 'glasses', name: 'Sternenbrille', price: 190, desc: 'Mit funkelnden Sternengläsern.' },
  { id: 'glasses_monocle', category: 'glasses', name: 'Monokel', price: 250, desc: 'Für den gehobenen Qualitätscheck.' },
  // ------------------------------------------------------------- Accessoires
  { id: 'acc_none', category: 'accessory', name: 'Kein Accessoire', price: 0, desc: 'Schlicht und konzentriert.' },
  { id: 'acc_glasses', category: 'accessory', name: 'Arbeitsbrille', price: 80, desc: 'Durchblick im Paketchaos.' },
  { id: 'acc_mustache', category: 'accessory', name: 'Schnurrbart', price: 100, desc: 'Verleiht sofort Autorität.' },
  { id: 'acc_duck', category: 'accessory', name: 'Schulter-Ente', price: 140, desc: 'Quietscht bei jedem Schritt.' },
  { id: 'acc_vest', category: 'accessory', name: 'Leuchtkragen', price: 170, desc: 'Wie eine mobile Warnleuchte.' },
  { id: 'acc_boxhat', category: 'accessory', name: 'Kartonhut', price: 210, desc: 'Upcycling der Extraklasse.' },
  { id: 'acc_crown', category: 'accessory', name: 'Goldene Krone', price: 380, desc: 'Für den wahren Lagerkönig.' },
  // --------------------------------------------------------------- Kostüme
  { id: 'costume_none', category: 'costume', name: 'Kein Kostüm', price: 0, desc: 'Alltagskleidung.' },
  { id: 'costume_dino', category: 'costume', name: 'Dino-Kostüm', price: 420, desc: 'Mit Stacheln und Schwanz.' },
  { id: 'costume_robot', category: 'costume', name: 'Roboter-Kostüm', price: 460, desc: 'Blechtorso mit Antenne.' },
  { id: 'costume_banana', category: 'costume', name: 'Bananen-Kostüm', price: 380, desc: 'Gelb, krumm und unvergesslich.' },
  { id: 'costume_pirate', category: 'costume', name: 'Piratenkostüm', price: 400, desc: 'Mit Hut, Augenklappe und Mantel.' },
  { id: 'costume_astro', category: 'costume', name: 'Astronauten-Kostüm', price: 540, desc: 'Für die ganz großen Sprünge.' },
  // --------------------------------------------------------------- Rucksäcke
  { id: 'backpack_none', category: 'backpack', name: 'Kein Rucksack', price: 0, desc: 'Leichter unterwegs.' },
  { id: 'backpack_tool', category: 'backpack', name: 'Werkzeugrucksack', price: 130, desc: 'Mit Werkzeuggriffen und Taschen.' },
  { id: 'backpack_cooler', category: 'backpack', name: 'Kühlrucksack', price: 190, desc: 'Hält die Pausensnacks frisch.' },
  { id: 'backpack_parachute', category: 'backpack', name: 'Fallschirmrucksack', price: 320, desc: 'Sieht aus, als wäre er nützlich.' },
  { id: 'backpack_jet', category: 'backpack', name: 'Düsenrucksack', price: 420, desc: 'Mit zwei Attrappen-Düsen.' },
  // ------------------------------------------------------------------- Tänze
  { id: 'dance_none', category: 'dance', name: 'Kein Tanz', price: 0, desc: 'Normaler Arbeitstag.' },
  { id: 'dance_robot', category: 'dance', name: 'Roboter-Tanz', price: 150, desc: 'Steife Bewegungen, großer Auftritt.' },
  { id: 'dance_floss', category: 'dance', name: 'Floss-Tanz', price: 160, desc: 'Arme schwingen, Hüfte mit.' },
  { id: 'dance_moonwalk', category: 'dance', name: 'Moonwalk', price: 210, desc: 'Rückwärts, aber stilvoll.' },
  { id: 'dance_chicken', category: 'dance', name: 'Hühnertanz', price: 140, desc: 'Flügel flattern, Kopf wackeln.' },
  { id: 'dance_confetti', category: 'dance', name: 'Konfetti-Tanz', price: 270, desc: 'Beim Tanzen rieselt Konfetti.' },
  // ------------------------------------------------------------------ Emotes
  { id: 'emote_none', category: 'emote', name: 'Standard-Emotes', price: 0, desc: 'Winken, Tanzen, Lachen und Facepalm.' },
  { id: 'emote_salute', category: 'emote', name: 'Salutieren', price: 80, desc: 'Disziplin zeigt Wirkung.' },
  { id: 'emote_clap', category: 'emote', name: 'Applaudieren', price: 80, desc: 'Für besonders schwere Kartons.' },
  { id: 'emote_flex', category: 'emote', name: 'Muskeln zeigen', price: 100, desc: 'Nach dem zehnten Paket.' },
  { id: 'emote_spin', category: 'emote', name: 'Freudensprung', price: 140, desc: 'Ein Hüpfer mit Drehung.' },
  { id: 'emote_think', category: 'emote', name: 'Nachdenken', price: 90, desc: 'Wo war noch gleich Palette 7?' },
  { id: 'emote_sleep', category: 'emote', name: 'Gähnen', price: 90, desc: 'Für die Nachtschicht.' },
  // ---------------------------------------------------- Fahrzeuglackierungen
  { id: 'skin_default', category: 'vehicle_skin', name: 'Werkslackierung', price: 0, value: null, desc: 'Originalfarben der Disaster Company.' },
  { id: 'skin_company', category: 'vehicle_skin', name: 'Firmenblau', price: 190, value: '#2f6fb0', desc: 'Klassisches Blau mit weißen Streifen.' },
  { id: 'skin_hazard', category: 'vehicle_skin', name: 'Warnstreifen', price: 260, value: '#f2c230', desc: 'Gelb-schwarze Gefahrenoptik.' },
  { id: 'skin_rusty', category: 'vehicle_skin', name: 'Rost-Look', price: 160, value: '#9a5b32', desc: 'Sieht älter aus, fährt wie neu.' },
  { id: 'skin_neon', category: 'vehicle_skin', name: 'Neon-Grün', price: 360, value: '#7dff4f', desc: 'Leuchtet fast im Dunkeln.' },
  { id: 'skin_chrome', category: 'vehicle_skin', name: 'Chrom-Lackierung', price: 480, value: '#d7e3ee', desc: 'Blendet die Konkurrenz.' },
]);

export const SHOP_BY_ID = Object.freeze(Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, i])));
export const CATEGORY_IDS = Object.freeze(SHOP_CATEGORIES.map((c) => c.id));
const FREE_FOR_CATEGORY = Object.fromEntries(SHOP_CATEGORIES.map((c) => [c.id, SHOP_ITEMS.find((i) => i.category === c.id && i.price === 0)?.id]));

export const DEFAULT_UNLOCKED = Object.freeze(CATEGORY_IDS.map((c) => FREE_FOR_CATEGORY[c]).filter(Boolean));
export const DEFAULT_CUSTOMIZATION = Object.freeze(Object.fromEntries(CATEGORY_IDS.map((c) => [c, FREE_FOR_CATEGORY[c]])));

// ------------------------------------------------------------ Steuerung / Optionen

export const KEY_ACTIONS = Object.freeze([
  { id: 'forward', label: 'Vorwärts' },
  { id: 'back', label: 'Rückwärts' },
  { id: 'left', label: 'Links' },
  { id: 'right', label: 'Rechts' },
  { id: 'jump', label: 'Springen' },
  { id: 'sprint', label: 'Rennen' },
  { id: 'interact', label: 'Interagieren' },
  { id: 'grab', label: 'Gegenstand greifen' },
  { id: 'throw', label: 'Gegenstand werfen' },
  { id: 'rotate', label: 'Gegenstand drehen' },
  { id: 'drop', label: 'Gegenstand ablegen' },
  { id: 'vehicle', label: 'Fahrzeug betreten/verlassen' },
  { id: 'shove', label: 'Spieler schubsen' },
  { id: 'chat', label: 'Chat öffnen' },
  { id: 'scoreboard', label: 'Spielerliste' },
  { id: 'pause', label: 'Pausenmenü' },
  { id: 'vehicleUp', label: 'Fahrzeug: Gabel/Haken heben' },
  { id: 'vehicleDown', label: 'Fahrzeug: Gabel/Haken senken' },
  { id: 'vehicleTilt', label: 'Fahrzeug: Neigen/Lock/Trennen' },
  { id: 'cameraView', label: 'Kameraansicht wechseln' },
  { id: 'fotoMode', label: 'Foto-Modus' },
  { id: 'sabotageMenu', label: 'Sabotage-Menü' },
]);

export const DEFAULT_CONTROLS = Object.freeze({
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  interact: 'KeyE',
  grab: 'Mouse0',
  throw: 'Mouse2',
  rotate: 'KeyQ',
  drop: 'KeyG',
  vehicle: 'KeyF',
  shove: 'KeyX',
  chat: 'KeyT',
  scoreboard: 'Tab',
  pause: 'Escape',
  vehicleUp: 'KeyR',
  vehicleDown: 'KeyC',
  vehicleTilt: 'KeyV',
  cameraView: 'KeyB',
  fotoMode: 'KeyP',
  sabotageMenu: 'KeyZ',
  sensitivity: 1.0,
  invertY: false,
  invertX: false,
  cameraDistance: 1.0,
  gamepadDeadzone: 0.16,
  touchScale: 1.0,
});

// Grafikprofile und einzeln einstellbare Werte (V3.0).
export const GRAPHICS_PRESETS = Object.freeze({
  ultra_performance: { label: 'Ultra Performance', quality: 'low', renderScale: 0.5, shadows: false, shadowQuality: 'off', particles: 'low', viewDistance: 45, textureQuality: 'low', lighting: 'low', reflections: false, antialiasing: false, modelDetail: 0, fpsLimit: 60 },
  low: { label: 'Niedrig', quality: 'low', renderScale: 0.7, shadows: true, shadowQuality: 'low', particles: 'low', viewDistance: 70, textureQuality: 'low', lighting: 'low', reflections: false, antialiasing: false, modelDetail: 1, fpsLimit: 60 },
  medium: { label: 'Mittel', quality: 'medium', renderScale: 0.85, shadows: true, shadowQuality: 'medium', particles: 'medium', viewDistance: 110, textureQuality: 'medium', lighting: 'medium', reflections: false, antialiasing: true, modelDetail: 2, fpsLimit: 60 },
  high: { label: 'Hoch', quality: 'high', renderScale: 1, shadows: true, shadowQuality: 'high', particles: 'high', viewDistance: 160, textureQuality: 'high', lighting: 'high', reflections: true, antialiasing: true, modelDetail: 2, fpsLimit: 144 },
  ultra: { label: 'Ultra', quality: 'high', renderScale: 1, shadows: true, shadowQuality: 'ultra', particles: 'high', viewDistance: 230, textureQuality: 'high', lighting: 'high', reflections: true, antialiasing: true, modelDetail: 3, fpsLimit: 0 },
  auto: { label: 'Automatisch', quality: 'auto', renderScale: 'auto', shadows: true, shadowQuality: 'auto', particles: 'medium', viewDistance: 110, textureQuality: 'auto', lighting: 'auto', reflections: 'auto', antialiasing: 'auto', modelDetail: 'auto', fpsLimit: 60 },
});
export const GRAPHICS_PRESET_IDS = Object.freeze(Object.keys(GRAPHICS_PRESETS));
export const FPS_LIMITS = Object.freeze([30, 60, 90, 120, 144, 0]);
// V3.1: Barrierefreiheit (Farbenblind-Hilfe) – erlaubte Werte.
export const COLOR_BLIND_MODES = Object.freeze(['off', 'deuteranopia', 'protanopia', 'tritanopia']);

export const DEFAULT_GRAPHICS = Object.freeze({
  preset: 'auto',
  quality: 'auto', // auto | low | medium | high (abgeleitet aus dem Profil)
  resolutionScale: 'auto', // auto oder Zahl 0.5..1
  renderScale: 1,
  shadows: true,
  shadowQuality: 'auto', // off | low | medium | high | ultra | auto
  particles: 'medium', // low | medium | high
  viewDistance: 110,
  textureQuality: 'auto', // low | medium | high | auto
  lighting: 'auto', // low | medium | high | auto
  reflections: 'auto',
  antialiasing: 'auto',
  modelDetail: 'auto', // 0..3 | auto
  fpsLimit: 60, // 30 | 60 | 90 | 120 | 144 | 0 (unbegrenzt)
  autoOptimize: true,
  networkRate: 15, // gewünschte Snapshotrate in Hz (10 | 15 | 20)
  showFps: true,
  fov: 72,
  hudScale: 1,
  showMinimap: true,
  showDebug: false,
  // V3.1: Barrierefreiheit & Komfort
  colorBlind: 'off', // off | deuteranopia | protanopia | tritanopia
  reducedMotion: false,
  largeText: false,
});

export const DEFAULT_AUDIO = Object.freeze({
  master: 0.8,
  sfx: 0.9,
  ambient: 0.55,
  music: 0.5,
  muted: false,
});

const isSafeKey = (v) => typeof v === 'string' && /^(Key[A-Z]|Digit[0-9]|F[1-9]|F1[0-2]|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Space|Tab|Escape|Enter|Backspace|CapsLock|Arrow(Up|Down|Left|Right)|Mouse[0-2]|[A-Za-z0-9`~!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?])$/.test(v);

export function sanitizeControls(raw) {
  const out = { ...DEFAULT_CONTROLS };
  if (raw && typeof raw === 'object') {
    for (const { id } of KEY_ACTIONS) if (isSafeKey(raw[id])) out[id] = raw[id];
    if (Number.isFinite(raw.sensitivity)) out.sensitivity = Math.min(3, Math.max(0.2, Number(raw.sensitivity)));
    if (typeof raw.invertY === 'boolean') out.invertY = raw.invertY;
    if (typeof raw.invertX === 'boolean') out.invertX = raw.invertX;
    if (Number.isFinite(raw.cameraDistance)) out.cameraDistance = Math.min(1.6, Math.max(0.6, Number(raw.cameraDistance)));
    if (Number.isFinite(raw.gamepadDeadzone)) out.gamepadDeadzone = Math.min(0.35, Math.max(0.04, Number(raw.gamepadDeadzone)));
    if (Number.isFinite(raw.touchScale)) out.touchScale = Math.min(1.4, Math.max(0.7, Number(raw.touchScale)));
  }
  return out;
}

/** Wendet ein Grafik-Preset an und behält einzeln abweichende Werte bei Bedarf bei. */
export function applyGraphicsPreset(raw, presetId) {
  const id = GRAPHICS_PRESETS[presetId] ? presetId : 'auto';
  const base = sanitizeGraphics({ ...(raw || {}), ...GRAPHICS_PRESETS[id], preset: id });
  return base;
}

export function sanitizeGraphics(raw) {
  const out = { ...DEFAULT_GRAPHICS };
  if (raw && typeof raw === 'object') {
    if (GRAPHICS_PRESETS[raw.preset]) out.preset = raw.preset;
    if (['auto', 'low', 'medium', 'high'].includes(raw.quality)) out.quality = raw.quality;
    if (raw.resolutionScale === 'auto') out.resolutionScale = 'auto';
    else if (Number.isFinite(raw.resolutionScale)) out.resolutionScale = Math.min(1, Math.max(0.5, Number(raw.resolutionScale)));
    if (Number.isFinite(raw.renderScale)) out.renderScale = Math.min(1, Math.max(0.5, Number(raw.renderScale)));
    if (typeof raw.shadows === 'boolean') out.shadows = raw.shadows;
    if (['off', 'low', 'medium', 'high', 'ultra', 'auto'].includes(raw.shadowQuality)) out.shadowQuality = raw.shadowQuality;
    if (['low', 'medium', 'high'].includes(raw.particles)) out.particles = raw.particles;
    else if (typeof raw.particles === 'boolean') out.particles = raw.particles ? 'medium' : 'low';
    if (Number.isFinite(raw.viewDistance)) out.viewDistance = Math.min(240, Math.max(35, Number(raw.viewDistance)));
    if (['low', 'medium', 'high', 'auto'].includes(raw.textureQuality)) out.textureQuality = raw.textureQuality;
    if (['low', 'medium', 'high', 'auto'].includes(raw.lighting)) out.lighting = raw.lighting;
    if (typeof raw.reflections === 'boolean' || raw.reflections === 'auto') out.reflections = raw.reflections;
    if (typeof raw.antialiasing === 'boolean' || raw.antialiasing === 'auto') out.antialiasing = raw.antialiasing;
    if (['auto', 0, 1, 2, 3].includes(raw.modelDetail)) out.modelDetail = raw.modelDetail;
    else if (Number.isFinite(raw.modelDetail)) out.modelDetail = Math.min(3, Math.max(0, Math.round(Number(raw.modelDetail))));
    if (FPS_LIMITS.includes(Number(raw.fpsLimit))) out.fpsLimit = Number(raw.fpsLimit);
    if (typeof raw.autoOptimize === 'boolean') out.autoOptimize = raw.autoOptimize;
    if ([10, 15, 20].includes(Number(raw.networkRate))) out.networkRate = Number(raw.networkRate);
    if (typeof raw.showFps === 'boolean') out.showFps = raw.showFps;
    if (Number.isFinite(raw.fov)) out.fov = Math.min(95, Math.max(55, Number(raw.fov)));
    if (Number.isFinite(raw.hudScale)) out.hudScale = Math.min(1.25, Math.max(0.75, Number(raw.hudScale)));
    if (typeof raw.showMinimap === 'boolean') out.showMinimap = raw.showMinimap;
    if (typeof raw.showDebug === 'boolean') out.showDebug = raw.showDebug;
    // V3.1: Barrierefreiheit
    if (COLOR_BLIND_MODES.includes(raw.colorBlind)) out.colorBlind = raw.colorBlind;
    if (typeof raw.reducedMotion === 'boolean') out.reducedMotion = raw.reducedMotion;
    if (typeof raw.largeText === 'boolean') out.largeText = raw.largeText;
  }
  return out;
}

export function sanitizeAudio(raw) {
  const out = { ...DEFAULT_AUDIO };
  if (raw && typeof raw === 'object') {
    for (const k of ['master', 'sfx', 'ambient', 'music']) {
      if (Number.isFinite(raw[k])) out[k] = Math.min(1, Math.max(0, Number(raw[k])));
    }
    if (typeof raw.muted === 'boolean') out.muted = raw.muted;
  }
  return out;
}

export function sanitizeCustomization(raw, unlocked = DEFAULT_UNLOCKED) {
  const owned = new Set(unlocked);
  const out = { ...DEFAULT_CUSTOMIZATION };
  if (raw && typeof raw === 'object') {
    for (const cat of CATEGORY_IDS) {
      const fallback = FREE_FOR_CATEGORY[cat];
      const item = SHOP_BY_ID[raw[cat]];
      if (item && item.category === cat) {
        out[cat] = owned.has(item.id) ? item.id : fallback;
      }
    }
  }
  return out;
}

export const DEFAULT_STATS = Object.freeze({
  ordersCompleted: 0,
  ordersFailed: 0,
  packagesDelivered: 0,
  packagesBroken: 0,
  itemsThrown: 0,
  playersShoved: 0,
  timesRagdolled: 0,
  distanceWalked: 0,
  distanceDriven: 0,
  playtimeSeconds: 0,
  moneyEarned: 0,
  xpEarned: 0,
  eventsSurvived: 0,
  vehiclesEntered: 0,
  coopsCompleted: 0,
  vehiclesRepaired: 0,
  machinesRepaired: 0,
  containersMoved: 0,
  sabotageUsed: 0,
  eventTasksCompleted: 0,
  roundsWon: 0,
  litterCleaned: 0,
  // ---------------------------------------------------------------- V3
  timesFell: 0,
  chaosCaused: 0,
  itemsTransported: 0,
  awardsEarned: 0,
  roundsPlayed: 0,
  zeroGRagdolls: 0,
});

export function sanitizeStats(raw) {
  const out = { ...DEFAULT_STATS };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(DEFAULT_STATS)) {
      if (Number.isFinite(raw[k]) && raw[k] >= 0) out[k] = raw[k];
    }
  }
  return out;
}

export function defaultProfileFields() {
  return {
    money: 0,
    xp: 0,
    unlockedItems: [...DEFAULT_UNLOCKED],
    customization: { ...DEFAULT_CUSTOMIZATION },
    completedOrders: 0,
    playtimeSeconds: 0,
    stats: { ...DEFAULT_STATS },
    controls: { ...DEFAULT_CONTROLS },
    graphics: { ...DEFAULT_GRAPHICS },
    audio: { ...DEFAULT_AUDIO },
    professions: {},
    activeProfession: 'lagerarbeiter',
    tasks: {},
  };
}

// ------------------------------------------------------------------ Item-Defs

// size/radius = volle Größe. Alle dynamischen Körper nutzen diese Maße für Physik und Rendering.
export const PROP_DEFS = Object.freeze({
  box_small: { name: 'Kleiner Karton', shape: 'box', size: [0.46, 0.42, 0.46], mass: 2, friction: 0.72, restitution: 0.08, pushable: true, liftable: false },
  box_medium: { name: 'Mittlerer Karton', shape: 'box', size: [0.64, 0.56, 0.60], mass: 7, friction: 0.74, restitution: 0.08, pushable: true, liftable: false },
  box_large: { name: 'Großer Karton', shape: 'box', size: [0.92, 0.80, 0.88], mass: 19, friction: 0.78, restitution: 0.06, pushable: false, liftable: false },
  package_fragile: { name: 'Zerbrechliches Paket', shape: 'box', size: [0.56, 0.46, 0.52], mass: 5, friction: 0.7, restitution: 0.06, pushable: true, fragile: true, health: 100, liftable: false },
  parcel_sort: { name: 'Sortierpaket', shape: 'box', size: [0.50, 0.42, 0.48], mass: 4, friction: 0.72, restitution: 0.06, pushable: true, fragile: false, liftable: false },
  heavy_crate: { name: 'Schwerlastkiste', shape: 'box', size: [1.00, 0.78, 0.78], mass: 36, friction: 0.82, restitution: 0.04, pushable: false, liftable: false },
  pallet: { name: 'Palette', shape: 'box', size: [1.20, 0.14, 1.00], mass: 14, friction: 0.8, restitution: 0.04, pushable: false, liftable: true },
  barrel: { name: 'Fass', shape: 'cylinder', radius: 0.32, halfHeight: 0.46, mass: 26, friction: 0.62, restitution: 0.18, pushable: false, liftable: false },
  office_chair: { name: 'Bürostuhl', shape: 'box', size: [0.62, 0.92, 0.62], mass: 6, friction: 0.45, restitution: 0.12, pushable: true, liftable: false },
  table: { name: 'Tisch', shape: 'box', size: [1.60, 0.76, 0.82], mass: 30, friction: 0.72, restitution: 0.05, pushable: false, liftable: false },
  desk_small: { name: 'Beistelltisch', shape: 'box', size: [1.10, 0.72, 0.62], mass: 20, friction: 0.72, restitution: 0.05, pushable: false, liftable: false },
  trash_bin: { name: 'Mülltonne', shape: 'cylinder', radius: 0.28, halfHeight: 0.39, mass: 5, friction: 0.58, restitution: 0.15, pushable: true, liftable: false },
  traffic_cone: { name: 'Verkehrskegel', shape: 'box', size: [0.38, 0.62, 0.38], mass: 1.5, friction: 0.65, restitution: 0.2, pushable: true, liftable: false },
  toolbox: { name: 'Werkzeugkiste', shape: 'box', size: [0.62, 0.30, 0.34], mass: 5, friction: 0.7, restitution: 0.08, pushable: true, liftable: false },
  sofa: { name: 'Sofa', shape: 'box', size: [1.70, 0.80, 0.82], mass: 38, friction: 0.82, restitution: 0.03, pushable: false, liftable: false },
  cabinet: { name: 'Aktenschrank', shape: 'box', size: [0.70, 1.10, 0.50], mass: 26, friction: 0.7, restitution: 0.04, pushable: false, liftable: false },
  cart_shopping: { name: 'Einkaufswagen', shape: 'box', size: [0.62, 0.96, 0.95], mass: 15, friction: 0.32, restitution: 0.1, pushable: true, grabbable: false, rideable: true, wheeled: true },
  cart_transport: { name: 'Transportwagen', shape: 'box', size: [1.05, 0.96, 1.85], mass: 24, friction: 0.32, restitution: 0.08, pushable: true, grabbable: false, rideable: true, wheeled: true },
  rack_unit: { name: 'Umgestürztes Regal', shape: 'box', size: [1.80, 3.40, 1.00], mass: 58, friction: 0.85, restitution: 0.02, pushable: false, grabbable: false },
  debris: { name: 'Kartonbruchstück', shape: 'box', size: [0.34, 0.28, 0.32], mass: 0.8, friction: 0.8, restitution: 0.12, pushable: true, grabbable: false },
  paper_ball: { name: 'Papierkugel', shape: 'box', size: [0.26, 0.26, 0.26], mass: 0.5, friction: 0.6, restitution: 0.25, pushable: true, grabbable: false },
  // ------------------------------------------------------------ V2 Gegenstände
  shipping_container: { name: 'Seecontainer', shape: 'box', size: [6.0, 2.5, 2.4], mass: 620, friction: 0.78, restitution: 0.03, pushable: false, grabbable: false, material: 'metal' },
  shipping_container_small: { name: 'Halbcontainer', shape: 'box', size: [3.0, 2.4, 2.3], mass: 260, friction: 0.78, restitution: 0.03, pushable: false, grabbable: false, material: 'metal' },
  cold_box: { name: 'Kühlware', shape: 'box', size: [0.58, 0.48, 0.54], mass: 6, friction: 0.66, restitution: 0.05, pushable: true, fragile: true, health: 100, liftable: false },
  document_box: { name: 'Aktenkoffer', shape: 'box', size: [0.46, 0.32, 0.34], mass: 3, friction: 0.6, restitution: 0.08, pushable: true, liftable: false },
  spare_part: { name: 'Ersatzteil', shape: 'box', size: [0.56, 0.40, 0.42], mass: 6, friction: 0.7, restitution: 0.06, pushable: true, liftable: false },
  chicken: { name: 'Huhn', shape: 'box', size: [0.34, 0.44, 0.46], mass: 1.1, friction: 0.6, restitution: 0.2, pushable: true, grabbable: false, liftable: false },
  rc_car: { name: 'RC-Spielzeugauto', shape: 'box', size: [0.34, 0.20, 0.52], mass: 1.3, friction: 0.4, restitution: 0.2, pushable: false, grabbable: false, liftable: false },
  foam_ball: { name: 'Schaumstoffball', shape: 'box', size: [0.26, 0.26, 0.26], mass: 0.35, friction: 0.5, restitution: 0.35, pushable: true, grabbable: false, liftable: false },
  scrap_pile: { name: 'Schrottstück', shape: 'box', size: [0.66, 0.36, 0.52], mass: 8, friction: 0.78, restitution: 0.05, pushable: true, liftable: false },
  trash_bag: { name: 'Müllsack', shape: 'box', size: [0.50, 0.58, 0.50], mass: 4, friction: 0.72, restitution: 0.1, pushable: true, liftable: false },
  huge_parcel: { name: 'Riesenpaket', shape: 'box', size: [1.35, 1.05, 1.15], mass: 28, friction: 0.76, restitution: 0.05, pushable: false, fragile: true, health: 140, liftable: false },
  parcel_packed: { name: 'Fertig verpacktes Paket', shape: 'box', size: [0.58, 0.46, 0.54], mass: 5, friction: 0.7, restitution: 0.05, pushable: true, liftable: false },
  scrap_barrel: { name: 'Sonderabfall-Fass', shape: 'cylinder', radius: 0.32, halfHeight: 0.46, mass: 20, friction: 0.62, restitution: 0.1, pushable: false, liftable: false },
  // ------------------------------------------------------------ V3 Chaos-Gegenstände
  inflatable_sofa: { name: 'Aufblasbares Sofa', shape: 'box', size: [1.85, 0.82, 0.92], mass: 7, friction: 0.42, restitution: 0.32, pushable: true, liftable: true, bouncy: true },
  mega_ball: { name: 'Riesiger Gummiball', shape: 'cylinder', radius: 0.72, halfHeight: 0.72, mass: 5, friction: 0.35, restitution: 0.86, pushable: true, grabbable: false, liftable: false, fun: 'roll' },
  bounce_ball: { name: 'Hüpfball', shape: 'cylinder', radius: 0.36, halfHeight: 0.36, mass: 2.2, friction: 0.45, restitution: 0.92, pushable: true, liftable: false, fun: 'bounce' },
  shopping_cart: { name: 'Einkaufswagen', shape: 'box', size: [0.66, 1.0, 1.02], mass: 14, friction: 0.3, restitution: 0.1, pushable: true, grabbable: false, rideable: true, wheeled: true },
  toy_car: { name: 'Ferngesteuertes Spielzeugauto', shape: 'box', size: [0.38, 0.22, 0.58], mass: 1.2, friction: 0.38, restitution: 0.2, pushable: true, liftable: true, fun: 'drive' },
  rolling_bin: { name: 'Rollbare Mülltonne', shape: 'cylinder', radius: 0.34, halfHeight: 0.52, mass: 6, friction: 0.3, restitution: 0.18, pushable: true, liftable: false, wheeled: true },
  confetti_cannon: { name: 'Konfettikanone', shape: 'box', size: [0.56, 0.72, 0.56], mass: 9, friction: 0.72, restitution: 0.08, pushable: true, liftable: false, fun: 'confetti' },
  trampoline: { name: 'Trampolin', shape: 'cylinder', radius: 1.15, halfHeight: 0.14, mass: 18, friction: 0.84, restitution: 0.96, pushable: false, grabbable: false, fun: 'jump' },
  magnet_platform: { name: 'Magnetische Transportplattform', shape: 'box', size: [1.6, 0.22, 1.6], mass: 22, friction: 0.6, restitution: 0.04, pushable: true, grabbable: false, fun: 'magnet' },
  giant_plush: { name: 'Überdimensionales Kuscheltier', shape: 'box', size: [1.35, 1.55, 0.95], mass: 8, friction: 0.7, restitution: 0.25, pushable: true, liftable: true, bouncy: true },
});

export function propHalfExtents(kind) {
  const d = PROP_DEFS[kind];
  if (!d) return [0.25, 0.25, 0.25];
  if (d.shape === 'cylinder') return [d.radius, d.halfHeight, d.radius];
  return [d.size[0] / 2, d.size[1] / 2, d.size[2] / 2];
}

export function propHeight(kind) {
  return propHalfExtents(kind)[1] * 2;
}

/** Anzahl benötigter Träger: 0 = zu schwer / nicht tragbar, 1 = allein, 2 = gemeinsam. */
export function requiredHoldersFor(kind) {
  const d = PROP_DEFS[kind];
  if (!d) return 0;
  if (d.grabbable === false) return 0;
  if (d.mass <= SINGLE_CARRY_MAX_MASS) return 1;
  if (d.mass <= GRAB_MAX_MASS) return 2;
  return 0;
}

export function isGrabbableDef(kind) {
  return requiredHoldersFor(kind) > 0;
}

// ------------------------------------------------------------------- Berufe

export const PROFESSIONS = Object.freeze([
  { id: 'lagerarbeiter', name: 'Lagerarbeiter', icon: '📦', color: '#f59e0b', desc: 'Allrounder für Kommissionierung, Tragen und Sortieren.', perk: '+15 % Tragegeschwindigkeit, +10 % XP auf Lageraufträge', bonus: { carry: 1.15, xp: 1.1 }, tasks: ['Sortieren', 'Tragen', 'Einlagern'] },
  { id: 'gabelstaplerfahrer', name: 'Gabelstaplerfahrer', icon: '🚜', color: '#f97316', desc: 'Profi an Gabel, Hubmast und Hochregalstapler.', perk: '+25 % Hubgeschwindigkeit, +10 % Stapler-Tempo', bonus: { lift: 1.25, forkliftSpeed: 1.1, xp: 1.08 }, tasks: ['Paletten heben', 'Verladen', 'Hochregal'] },
  { id: 'lkw_fahrer', name: 'LKW-Fahrer', icon: '🚛', color: '#38bdf8', desc: 'Bringt Lieferungen sicher ans Ziel.', perk: '+12 % Fahrgeschwindigkeit, +15 % XP auf Transportaufträge', bonus: { drive: 1.12, xp: 1.1 }, tasks: ['Fahren', 'Anhänger', 'Lieferungen'] },
  { id: 'kranfuehrer', name: 'Kranführer', icon: '🏗️', color: '#eab308', desc: 'Steuert Mobilkran, Hafenkran und schwere Container.', perk: '+30 % Seil- und Schwenkgeschwindigkeit, sicherer Lock', bonus: { crane: 1.3, craneLock: 1.35, xp: 1.08 }, tasks: ['Kran', 'Container', 'Schwerlast'] },
  { id: 'mechaniker', name: 'Mechaniker', icon: '🔧', color: '#94a3b8', desc: 'Repariert Fahrzeuge und Maschinen schneller.', perk: 'Reparaturen überall und 1,8× schneller', bonus: { repair: 1.8, xp: 1.05 }, tasks: ['Fahrzeuge reparieren', 'Maschinen warten'] },
  { id: 'elektriker', name: 'Elektriker', icon: '⚡', color: '#facc15', desc: 'Behebt Störungen an Förderbändern, Türen und Aufzügen.', perk: 'Behebt Störungen sofort und 1,5× schneller', bonus: { electric: 1.5, xp: 1.05 }, tasks: ['Störungen beheben', 'Technik prüfen'] },
  { id: 'reinigungskraft', name: 'Reinigungskraft', icon: '🧹', color: '#2dd4bf', desc: 'Hält Hallen, Kantinen und den Kai sauber.', perk: '+20 % Tempo, Kehrmaschine effizienter', bonus: { clean: 1.2, xp: 1.08 }, tasks: ['Aufräumen', 'Kehren', 'Müll'] },
  { id: 'logistikmanager', name: 'Logistikmanager', icon: '📋', color: '#a78bfa', desc: 'Koordiniert Aufträge und steigert den Ertrag.', perk: '+10 % Geld für alle Mitwirkenden, +15 % XP', bonus: { manage: 1.1, xp: 1.15 }, tasks: ['Planen', 'Qualitätskontrolle', 'Koordination'] },
]);

export const PROFESSION_BY_ID = Object.freeze(Object.fromEntries(PROFESSIONS.map((p) => [p.id, p])));
export const DEFAULT_PROFESSION = 'lagerarbeiter';

export function professionXpForNext(level) {
  return 120 + (Math.max(1, level) - 1) * 85;
}
export function professionLevelFromXp(xp) {
  let remaining = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  while (level < 25) {
    const need = professionXpForNext(level);
    if (remaining < need) break;
    remaining -= need;
    level += 1;
  }
  return { level, xpIntoLevel: remaining, xpForNext: professionXpForNext(level), xp: Math.max(0, Math.floor(Number(xp) || 0)) };
}
export function sanitizeProfessions(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const p of PROFESSIONS) {
      const rec = raw[p.id];
      if (rec && typeof rec === 'object' && Number.isFinite(rec.xp) && rec.xp >= 0) out[p.id] = { xp: Math.floor(Math.min(500_000, rec.xp)) };
    }
  }
  return out;
}

export function professionInfoFor(profile, profId = null) {
  const id = PROFESSION_BY_ID[profId] ? profId : (PROFESSION_BY_ID[profile?.activeProfession] ? profile.activeProfession : DEFAULT_PROFESSION);
  const rec = profile?.professions?.[id] || { xp: 0 };
  const lv = professionLevelFromXp(rec.xp);
  return { id, ...PROFESSION_BY_ID[id], xp: lv.xp, level: lv.level, xpIntoLevel: lv.xpIntoLevel, xpForNext: lv.xpForNext };
}

// ------------------------------------------------------------------ Sabotage

// Jede direkte Sabotage hat mindestens 5 s Abklingzeit. Der Host kann jede Methode einzeln abschalten.
export const SABOTAGE_METHODS = Object.freeze([
  { id: 'shove', name: 'Schubsen', icon: '💨', cooldownMs: 5_000, direct: true, desc: 'Schubst einen Kollegen in Blickrichtung um.' },
  { id: 'throw_item', name: 'Schaumstoffball werfen', icon: '🎯', cooldownMs: 5_000, direct: true, desc: 'Wirft einen harmlosen Ball auf einen Kollegen.' },
  { id: 'chair_pull', name: 'Bürostuhl wegziehen', icon: '🪑', cooldownMs: 6_000, direct: true, desc: 'Zieht einem Kollegen den Stuhl weg – harmloser Purzelbaum.' },
  { id: 'box_drop', name: 'Leeren Karton fallen lassen', icon: '📦', cooldownMs: 6_000, direct: true, desc: 'Ein leerer Karton landet kurz über dem Ziel.' },
  { id: 'belt_toggle', name: 'Förderband umstellen', icon: '🔄', cooldownMs: 8_000, direct: false, desc: 'Dreht ein Förderband kurz in die Gegenrichtung.' },
  { id: 'bubble_trap', name: 'Seifenblasenfalle', icon: '🫧', cooldownMs: 7_000, direct: false, desc: 'Seifenblasen lassen Kollegen kurz ausrutschen.' },
  { id: 'confetti_trap', name: 'Konfettifalle', icon: '🎉', cooldownMs: 7_000, direct: false, desc: 'Ein Konfettiregen überrascht alle in der Nähe.' },
  { id: 'cart_push', name: 'Transportwagen anschubsen', icon: '🛒', cooldownMs: 5_000, direct: false, desc: 'Schubst den nächsten freien Wagen kräftig an.' },
  { id: 'rc_car', name: 'RC-Spielzeugauto', icon: '🏎️', cooldownMs: 6_000, direct: false, desc: 'Schickt ein ferngesteuertes Auto auf Irrfahrt.' },
]);

export const SABOTAGE_BY_ID = Object.freeze(Object.fromEntries(SABOTAGE_METHODS.map((m) => [m.id, m])));
export const DEFAULT_SABOTAGE_METHODS = Object.freeze(Object.fromEntries(SABOTAGE_METHODS.map((m) => [m.id, true])));
export const SABOTAGE_TARGET_IMMUNITY_MS = 15_000;
export const SABOTAGE_PROTECT_WINDOW_MS = 30_000;
export const SABOTAGE_PROTECT_LIMIT = 3;
export const SABOTAGE_PROTECT_MS = 20_000;

export function sanitizeSabotageMethods(raw) {
  const out = { ...DEFAULT_SABOTAGE_METHODS };
  if (raw && typeof raw === 'object') {
    for (const m of SABOTAGE_METHODS) if (typeof raw[m.id] === 'boolean') out[m.id] = raw[m.id];
  }
  return out;
}

// ------------------------------------------------------------------- Spielmodi

export const GAME_MODES = Object.freeze([
  { id: 'teamwork', name: 'Teamwork', icon: '🤝', desc: 'Alle arbeiten zusammen an gemeinsamen Aufträgen.', rules: ['Gemeinsame Aufträge', 'Jeder Mitwirkende erhält die volle Belohnung', 'Optional Ereignisse'] },
  { id: 'team_battle', name: 'Team Battle', icon: '⚔️', desc: 'Zwei Firmen treten gegeneinander an. Es gewinnt das Team mit mehr erfüllten Aufträgen.', rules: ['Zwei Teams (Alpha & Beta)', 'Punkte nur für das Team der Mitwirkenden', 'Sieg bei den meisten Aufträgen oder nach Zeitablauf'] },
  { id: 'disaster', name: 'Disaster Mode', icon: '🌪️', desc: 'Katastrophenalarm! Ereignisse treten besonders häufig auf.', rules: ['Ereignisse im Chaos-Takt', 'Mehr Belohnung pro Auftrag (+25 %)', 'Reparaturen und Aufräumen sind ständig gefragt'] },
  { id: 'sandbox', name: 'Sandbox', icon: '🧪', desc: 'Freies Spielen ohne Zeitlimit. Probiere alle Fahrzeuge und Maschinen aus.', rules: ['Aufträge ohne Zeitlimit', 'Keine automatischen Ereignisse', 'Alle Fahrzeuge und Maschinen frei nutzbar'] },
  { id: 'chaos_shift', name: 'Chaos Shift', icon: '🌀', desc: 'Übersteht gemeinsam eine Arbeitsschicht, während regelmäßig chaotische Ereignisse die Halle aufmischen.', rules: ['Gemeinsame Aufträge mit Rundenziel', 'Regelmäßige Chaos-Ereignisse (Häufigkeit & Intensität einstellbar)', 'Ereignisse werden nach Performance-Budget begrenzt'] },
]);
export const GAME_MODE_IDS = Object.freeze(GAME_MODES.map((m) => m.id));
export const GAME_MODE_BY_ID = Object.freeze(Object.fromEntries(GAME_MODES.map((m) => [m.id, m])));

// ------------------------------------------------------------------- Aufträge

export const ORDER_COOLDOWN_SECONDS = 6;
export const V1_ORDER_TYPES = Object.freeze([
  'sort_packages', 'load_van', 'pallet_storage', 'unload_delivery', 'fragile_delivery',
  'cleanup', 'timed_rush', 'team_lift', 'color_sort', 'shipping_station',
]);
export const V2_ORDER_TYPES = Object.freeze([
  'cold_chain', 'asrs_storage', 'repair_vehicle', 'garage_delivery', 'production_supply',
  'packaging_run', 'container_loading', 'admin_delivery', 'underground_retrieval', 'truck_loading',
  'canteen_supply', 'recycling_sort', 'forklift_course', 'ev_charge', 'cleaning_shift',
  'machine_repair', 'quality_control', 'crane_lift', 'heavy_transport', 'express_courier',
  'ship_unload', 'quay_transfer', 'giga_chain',
]);
export const ORDER_TYPES = Object.freeze([...V1_ORDER_TYPES, ...V2_ORDER_TYPES]);

export const ORDER_TYPE_INFO = Object.freeze({
  sort_packages: { title: 'Pakete richtig sortieren', icon: '📦', desc: 'Sortiere die Pakete in die passenden Farb-Buchten der Sortieranlage.' },
  load_van: { title: 'Lieferwagen beladen', icon: '🚚', desc: 'Lade alle Auftragspakete in den Laderaum des Lieferwagens.' },
  pallet_storage: { title: 'Paletten einlagern', icon: '🏗️', desc: 'Transportiere die Paletten zu den markierten Lagerplätzen im Hochregallager.' },
  unload_delivery: { title: 'Lieferung entladen', icon: '📥', desc: 'Entlade den Lieferwagen und bringe alle Pakete in die Warenannahme.' },
  fragile_delivery: { title: 'Zerbrechliche Lieferung', icon: '🥚', desc: 'Bringe die zerbrechlichen Pakete unbeschädigt zur markierten Versandstation.' },
  cleanup: { title: 'Lagerhalle aufräumen', icon: '🧹', desc: 'Sammle die herumliegenden Gegenstände in der gelben Auffangzone ein.' },
  timed_rush: { title: 'Blitzauftrag', icon: '⏱️', desc: 'Erledige den Auftrag innerhalb des kurzen Zeitlimits.' },
  team_lift: { title: 'Gemeinsam schwer tragen', icon: '🤝', desc: 'Tragt die schwere Last zu zweit zum markierten Ziel.' },
  color_sort: { title: 'Nach Farben sortieren', icon: '🎨', desc: 'Bringe jedes farbige Paket in die Buchte mit der gleichen Farbe.' },
  shipping_station: { title: 'An die richtige Versandstation', icon: '🚛', desc: 'Liefere jedes Paket an die auf dem Etikett angegebene Versandstation.' },
  // ---------------------------------------------------------------- V2
  cold_chain: { title: 'Kühlkette sichern', icon: '❄️', desc: 'Bringe die Kühlware zügig und unbeschädigt ins Kühlwarenlager.' },
  asrs_storage: { title: 'Hochregal einlagern', icon: '🏗️', desc: 'Lagere Paletten im automatisierten Hochregallager ein – mit Stapler oder Hochregalstapler.' },
  repair_vehicle: { title: 'Fahrzeugwerkstatt', icon: '🔧', desc: 'Repariere das beschädigte Fahrzeug in der Reparaturwerkstatt.' },
  garage_delivery: { title: 'Ersatzteile zur Garage', icon: '🛠️', desc: 'Liefere Ersatzteile und Werkzeug zur Fahrzeuggarage.' },
  production_supply: { title: 'Produktion versorgen', icon: '🏭', desc: 'Bringe Rohmaterial in die Produktionshalle an die Maschinen.' },
  packaging_run: { title: 'Verpackungsstraße', icon: '📦', desc: 'Führe Pakete der Verpackungsmaschine zu und liefere die fertigen Pakete aus.' },
  container_loading: { title: 'Container verladen', icon: '🧱', desc: 'Verlade Seecontainer mit Kran oder Hochregalstapler auf den Containertransporter.' },
  admin_delivery: { title: 'Akten zur Verwaltung', icon: '🏢', desc: 'Bringe die Aktenkoffer in das Verwaltungsgebäude – auch in die oberen Stockwerke.' },
  underground_retrieval: { title: 'Tiefenlager bergen', icon: '🕳️', desc: 'Hole die Kartons aus dem unterirdischen Lagerbereich zurück ans Tageslicht.' },
  truck_loading: { title: 'LKW verladestation', icon: '🚛', desc: 'Öffne den Anhänger und belade den Sattelzug an der LKW-Verladestation.' },
  canteen_supply: { title: 'Kantine beliefern', icon: '🍽️', desc: 'Bringe Lebensmittel und Getränke in die Mitarbeiterkantine.' },
  recycling_sort: { title: 'Recycling anliefern', icon: '♻️', desc: 'Sortiere Schrott und Müll in der Recyclinganlage.' },
  forklift_course: { title: 'Stapler-Parcours', icon: '🚜', desc: 'Transportiere Paletten durch den Parcours zu den markierten Ablageplätzen.' },
  ev_charge: { title: 'E-Lieferung', icon: '🔋', desc: 'Belade den elektrischen Lieferwagen und liefere die Pakete an der Ladestation ab.' },
  cleaning_shift: { title: 'Reinigungsschicht', icon: '🧹', desc: 'Sammle Papierkugeln und Schmutz ein – mit Kehrmaschine oder zu Fuß.' },
  machine_repair: { title: 'Maschinenwartung', icon: '⚙️', desc: 'Repariere die gestörten Maschinen an den markierten Stationen.' },
  quality_control: { title: 'Qualitätskontrolle', icon: '🔍', desc: 'Bringe Pakete zur Qualitätskontrolle und prüfe sie am Kontrolltisch.' },
  crane_lift: { title: 'Kranhub', icon: '🏗️', desc: 'Hebe den Seecontainer mit dem Kran auf die markierte Zielzone.' },
  heavy_transport: { title: 'Schwertransport', icon: '🚚', desc: 'Ziehe das Fahrzeug mit dem Abschleppwagen in die Werkstatt.' },
  express_courier: { title: 'Expresskurier', icon: '⚡', desc: 'Liefere die Pakete schnell an die markierten Stationen.' },
  ship_unload: { title: 'Schiff entladen', icon: '🚢', desc: 'Lade die Container vom Schiff mit dem Hafenkran auf den Kai um.' },
  quay_transfer: { title: 'Kai-Umschlag', icon: '⚓', desc: 'Verlade Container vom Kai auf das Containerschiff.' },
  giga_chain: { title: 'Giga-Auftrag', icon: '🏆', desc: 'Ein mehrstufiger Großauftrag: Jeder Schritt baut auf dem vorherigen auf.' },
});

export const EVENT_TYPES = Object.freeze([
  'power_outage', 'conveyor_fault', 'slippery_floor', 'fallen_racks', 'big_delivery', 'elevator_outage', 'misrouted_packages',
  'huge_order', 'broken_forklift', 'stuck_conveyor', 'misrouted_containers', 'water_damage', 'broken_door',
  'packer_breakdown', 'warehouse_overflow', 'rogue_cleaner', 'escaped_chickens', 'surprise_inspection',
  'giant_packages', 'stuck_elevator', 'collapsed_box_tower', 'crane_fault',
  // V3.0 Chaos-Shift-Ereignisse
  'reverse_belts', 'super_slippery', 'giant_delivery', 'zero_gravity', 'bouncy_packages', 'confetti_storm', 'turbo_carts', 'moving_furniture',
]);

export const EVENT_INFO = Object.freeze({
  power_outage: { name: 'Stromausfall', icon: '🔌', desc: 'Die Beleuchtung und die Förderbänder fallen aus.' },
  conveyor_fault: { name: 'Defektes Förderband', icon: '⚙️', desc: 'Ein Förderband steht still und funkelt.' },
  slippery_floor: { name: 'Glatter Boden', icon: '🧊', desc: 'Der Boden ist frisch gewischt und ziemlich rutschig.' },
  fallen_racks: { name: 'Umgefallene Warenregale', icon: '🏚️', desc: 'Regale sind umgestürzt und versperren den Weg.' },
  big_delivery: { name: 'Großlieferung', icon: '📦', desc: 'Eine überraschende Lieferung türmt sich in der Warenannahme.' },
  elevator_outage: { name: 'Aufzug außer Betrieb', icon: '🛗', desc: 'Der Aufzug bleibt vorübergehend stecken.' },
  misrouted_packages: { name: 'Fehlgeleitete Pakete', icon: '🧭', desc: 'Einige Pakete sind am falschen Ort gelandet.' },
  huge_order: { name: 'Unerwartete Großbestellung', icon: '📋', desc: 'Ein Großkunde bestellt sofort – räumt die markierten Extrapakete in die Versandzone!' },
  broken_forklift: { name: 'Defekter Gabelstapler', icon: '🚜', desc: 'Ein Gabelstapler raucht und fährt nur noch im Schritttempo. Ab in die Werkstatt!' },
  stuck_conveyor: { name: 'Stehen gebliebenes Förderband', icon: '🛑', desc: 'Ein Förderband klemmt. Ein Techniker muss es wieder in Gang bringen.' },
  misrouted_containers: { name: 'Fehlgeleitete Container', icon: '🧱', desc: 'Container stehen kreuz und quer. Der Kranführer muss sie wieder sortieren.' },
  water_damage: { name: 'Wasserschaden', icon: '💧', desc: 'Wasser läuft aus! Der Boden ist glatt und die Kehrmaschine wird gebraucht.' },
  broken_door: { name: 'Defektes Lagertor', icon: '🚪', desc: 'Ein automatisches Tor klemmt. Ein Elektriker kann es reparieren.' },
  packer_breakdown: { name: 'Verpackungsmaschine defekt', icon: '🛠️', desc: 'Die Verpackungsmaschine streikt, bis sie repariert wird.' },
  warehouse_overflow: { name: 'Überfülltes Warenlager', icon: '📦', desc: 'Überall türmen sich Kartons – schafft Platz in der Auffangzone!' },
  rogue_cleaner: { name: 'Verrücktspielender Reinigungsroboter', icon: '🤖', desc: 'Ein Roboter saust durch die Halle und hinterlässt Chaos.' },
  escaped_chickens: { name: 'Entlaufene Hühner', icon: '🐔', desc: 'Fünf Hühner flitzen durch das Lager. Fangt sie mit [E] ein!' },
  surprise_inspection: { name: 'Firmeninspektion', icon: '🕵️', desc: 'Die Inspektion ist da! Räumt die markierten Mängel an den Prüfpunkten auf.' },
  giant_packages: { name: 'Ungewöhnlich große Pakete', icon: '📏', desc: 'Riesenpakete sind eingetroffen. Sie brauchen zwei Träger oder ein Fahrzeug.' },
  stuck_elevator: { name: 'Feststeckender Aufzug', icon: '🛗', desc: 'Der Aufzug steckt fest. Ein Elektriker befreit ihn mit [E] am Schacht.' },
  collapsed_box_tower: { name: 'Umgefallener Kartonturm', icon: '📦', desc: 'Ein Kartonturm ist eingestürzt. Räumt die Trümmer in die Auffangzone.' },
  crane_fault: { name: 'Kranstörung', icon: '🏗️', desc: 'Ein Containerkran ist blockiert. Ein Techniker muss ihn neu starten.' },
  // ---------------------------------------------------------------- V3.0 Chaos Shift
  reverse_belts: { name: 'Förderbänder rückwärts', icon: '🔄', desc: 'Plötzlich laufen die Förderbänder rückwärts! Sortiert die Pakete von Hand weiter.' },
  super_slippery: { name: 'Extrem rutschiger Boden', icon: '🧼', desc: 'Der ganze Boden ist spiegelglatt. Bloß nicht zu schnell rennen!' },
  giant_delivery: { name: 'Riesige Kartonlieferung', icon: '📦', desc: 'Ein Berg riesiger Kartons fällt in die Halle. Räumt ihn gemeinsam beiseite.' },
  zero_gravity: { name: 'Kurzzeitige Schwerelosigkeit', icon: '🪐', desc: 'Die Gravitation setzt kurz aus! Spieler und Gegenstände schweben.' },
  bouncy_packages: { name: 'Hüpfende Pakete', icon: '🏀', desc: 'Alle Pakete hüpfen wie Flummis durch die Halle.' },
  confetti_storm: { name: 'Konfetti-Explosionen', icon: '🎉', desc: 'Überall explodieren Konfettikanonen – festlicher Chaos-Alarm!' },
  turbo_carts: { name: 'Ungewöhnlich schnelle Transportwagen', icon: '🛒', desc: 'Transportwagen und Einkaufswagen rasen plötzlich wie Rennwagen.' },
  moving_furniture: { name: 'Bewegliche Möbel', icon: '🪑', desc: 'Tische, Stühle und Sofas rutschen wie von Geisterhand durch die Halle.' },
});

// Pool für den Spielmodus „Chaos Shift“: 12 typische Chaos-Ereignisse.
export const CHAOS_SHIFT_EVENTS = Object.freeze([
  'giant_packages', 'reverse_belts', 'rogue_cleaner', 'super_slippery', 'giant_delivery', 'escaped_chickens',
  'zero_gravity', 'bouncy_packages', 'confetti_storm', 'turbo_carts', 'moving_furniture', 'surprise_inspection',
]);
export const CHAOS_SHIFT_FREQUENCIES = Object.freeze({
  low: 75_000, normal: 48_000, high: 30_000, chaos: 18_000,
});
export const CHAOS_SHIFT_INTENSITY = Object.freeze({
  low: { label: 'Sanft', durationMult: 0.75, strengthMult: 0.75, spawnMult: 0.6 },
  normal: { label: 'Normal', durationMult: 1, strengthMult: 1, spawnMult: 1 },
  high: { label: 'Wild', durationMult: 1.2, strengthMult: 1.25, spawnMult: 1.25 },
});
export const MAX_CONCURRENT_CHAOS_EVENTS = 3;

export const EVENT_FREQUENCY_MS = Object.freeze({
  off: 0,
  low: 420_000,
  normal: 210_000,
  high: 115_000,
  chaos: 55_000,
});

export const EVENT_MIN_DELAY_MS = Object.freeze({ off: 0, low: 120_000, normal: 65_000, high: 45_000, chaos: 28_000 });

export const V2_EVENT_TYPES = Object.freeze(EVENT_TYPES.slice(7, 22));
export const V1_EVENT_TYPES = Object.freeze(EVENT_TYPES.slice(0, 7));
export const NEW_EVENT_TYPES = Object.freeze(EVENT_TYPES.slice(7, 22));
export const V3_EVENT_TYPES = Object.freeze(EVENT_TYPES.slice(22));

// ---------------------------------------------------------------- V3 Rundenauszeichnungen
export const ROUND_AWARDS = Object.freeze([
  { id: 'employee_month', name: 'Mitarbeiter des Monats', icon: '🏆', desc: 'Meiste erledigte Aufträge in dieser Runde.' },
  { id: 'chaos_king', name: 'Chaos-König', icon: '😈', desc: 'Meistes Chaos verursacht (Schubsen, Sabotage, Unfälle).' },
  { id: 'box_master', name: 'Karton-Meister', icon: '📦', desc: 'Meiste transportierte Gegenstände.' },
  { id: 'forklift_pro', name: 'Gabelstapler-Profi', icon: '🚜', desc: 'Meiste Fahrzeug-Meilensteine in dieser Runde.' },
  { id: 'ragdoll_champion', name: 'Ragdoll-Champion', icon: '🤸', desc: 'Häufigstes Umfallen – mit Stil.' },
  { id: 'office_acrobat', name: 'Büroakrobat', icon: '🪑', desc: 'Meiste Stürze von beweglichen Plattformen oder Stühlen.' },
  { id: 'team_player', name: 'Teamplayer', icon: '🤝', desc: 'Meiste gemeinsame Beiträge und Teamhilfe.' },
]);

export const PERFORMANCE_BUDGETS = Object.freeze({
  drawCalls: { ultraPerformance: 120, low: 220, medium: 350, high: 520, ultra: 650 },
  activePhysicsBodies: { weakMobile: 45, normal: 110, desktop: 190 },
  frameTimeMs: { weakMobile: 33.4, laptop: 16.7, gamingPc: 6.9 },
  network: {     downKbpsPerClient: 300,
    upKbpsPerClient: 45, snapshotHz: { min: 10, max: 20 } },
  server: { tickBudgetMs: 8, physicsStepMs: 5, snapshotBuildMs: 4, maxRooms: 30 },
});

// ------------------------------------------------------------------- Firmen

export const COMPANY_ROLES = Object.freeze([
  { id: 'chef', name: 'Firmenchef', rank: 3, desc: 'Darf Firma umbenennen, lackieren, Mitglieder verwalten und auflösen.', permissions: { edit: true, invite: true, kick: true, roles: true, dissolve: true } },
  { id: 'manager', name: 'Manager', rank: 2, desc: 'Darf die Firma gestalten, einladen und Mitglieder entfernen.', permissions: { edit: true, invite: true, kick: true, roles: false, dissolve: false } },
  { id: 'mitglied', name: 'Mitarbeiter', rank: 1, desc: 'Trägt zum Firmenfortschritt bei.', permissions: { edit: false, invite: false, kick: false, roles: false, dissolve: false } },
]);
export const COMPANY_ROLE_BY_ID = Object.freeze(Object.fromEntries(COMPANY_ROLES.map((r) => [r.id, r])));
export const COMPANY_COLORS = Object.freeze(['#f97316', '#38bdf8', '#34d399', '#a78bfa', '#f43f5e', '#facc15', '#e2e8f0', '#14b8a6']);
export const COMPANY_LOGO_SHAPES = Object.freeze(['circle', 'shield', 'hex', 'square']);
export const COMPANY_LOGO_ICONS = Object.freeze(['🏭', '🚚', '📦', '⚓', '🏗️', '⚙️', '🦁', '🚀', '⭐', '🔧']);
export const COMPANY_UNLOCKS = Object.freeze([
  { level: 1, vehicles: ['forklift', 'palletjack', 'van'], label: 'Basis-Fuhrpark' },
  { level: 2, vehicles: ['evan', 'sweeper'], label: 'E-Flotte & Reinigung' },
  { level: 3, vehicles: ['wheel_loader', 'tow_truck'], label: 'Schwere Technik' },
  { level: 4, vehicles: ['truck', 'container_truck'], label: 'Fernverkehr & Container' },
  { level: 6, vehicles: ['reach_stacker', 'mobile_crane'], label: 'Hochregal & Schwerlastkran' },
  { level: 8, vehicles: ['excavator'], label: 'Tiefbau-Spezial' },
  { level: 10, vehicles: ['harborcrane'], label: 'Hafenkran-Meister' },
]);
export function companyXpForNext(level) { return 500 + (Math.max(1, level) - 1) * 450; }
export function companyLevelFromXp(xp) {
  let remaining = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  while (level < 30) {
    const need = companyXpForNext(level);
    if (remaining < need) break;
    remaining -= need;
    level += 1;
  }
  return { level, xpIntoLevel: remaining, xpForNext: companyXpForNext(level) };
}
export function companyUnlockedVehicles(level) {
  const out = [];
  for (const u of COMPANY_UNLOCKS) if (level >= u.level) out.push(...u.vehicles);
  return [...new Set(out)];
}
export function companyLevelForVehicles(vehicleTypes) {
  if (!vehicleTypes.length) return 1;
  let lvl = 1;
  for (const u of COMPANY_UNLOCKS) if (vehicleTypes.every((t) => u.vehicles.includes(t))) lvl = u.level;
  // Falls Fahrzeug in mehreren Stufen vorkommt: niedrigste passende Stufe verwenden.
  for (const u of COMPANY_UNLOCKS) if (vehicleTypes.every((t) => u.vehicles.includes(t))) return u.level;
  return lvl;
}

// Aus V1 bekannte Standardwerte, die beim Laden alter Spielstände erhalten bleiben.
export const LEGACY_CUSTOMIZATION_KEYS = Object.freeze(['color', 'outfit', 'helmet', 'accessory']);
