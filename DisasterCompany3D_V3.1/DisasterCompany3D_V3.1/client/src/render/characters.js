// Disaster Company 3D – prozedurale 3D-Charaktere mit Gelenk-Hierarchie und Animationen.
// Alle Modelle, Materialien und Animationen sind vollständig originär und benötigen keine externen Assets.
//
// API:
//   createCharacter(customization, { quality, shadows, isLocal }) ->
//   { group, setCustomization(cust), update(dt, time, anim), trigger(action), dispose() }
//
// Hinweis zur Fahrerposition: Bei anim.vehicle wird anim.y als Fahrzeug-Basis (Bodenhöhe, üblicherweise 0)
// erwartet. Die Sitzhöhe/Beckenposition wird intern aus dem Fahrzeugtyp bestimmt.
// Bei anim.ragdoll && anim.ragQ ist anim.y die Körpermitte des Ragdoll-Körpers auf dem Server.

import * as THREE from 'three';
import { SHOP_BY_ID, DEFAULT_CUSTOMIZATION } from '../../../shared/catalog.js';

// ------------------------------------------------------------------ Qualität

function tierOf(quality) {
  return quality === 'low' ? 'lo' : quality === 'high' || quality === 'medium' ? 'hi' : 'hi';
}

// Globaler Geometrie-Cache (wird nie pro Charakter entsorgt).
const GEO_CACHE = new Map();

function cachedGeo(key, factory) {
  let g = GEO_CACHE.get(key);
  if (!g) {
    g = factory();
    GEO_CACHE.set(key, g);
  }
  return g;
}

function r3(v) {
  return Math.round(v * 1000) / 1000;
}

function boxGeo(w, h, d) {
  return cachedGeo(`box:${r3(w)}:${r3(h)}:${r3(d)}`, () => new THREE.BoxGeometry(w, h, d));
}
function cylGeo(rTop, rBot, h, seg, open = false) {
  return cachedGeo(`cyl:${r3(rTop)}:${r3(rBot)}:${r3(h)}:${seg}:${open ? 1 : 0}`, () => new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open));
}
function sphereGeo(r, tier) {
  const w = tier === 'lo' ? 8 : 16;
  const h = tier === 'lo' ? 6 : 12;
  return cachedGeo(`sph:${r3(r)}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
}
function capsuleGeo(r, len, tier) {
  const cap = tier === 'lo' ? 2 : 5;
  const rad = tier === 'lo' ? 8 : 14;
  return cachedGeo(`cap:${r3(r)}:${r3(len)}:${cap}:${rad}`, () => new THREE.CapsuleGeometry(r, len, cap, rad));
}
function torusGeo(radius, tube, tier, tubular) {
  const radial = tier === 'lo' ? 6 : 10;
  const tub = tubular || (tier === 'lo' ? 12 : 20);
  return cachedGeo(`tor:${r3(radius)}:${r3(tube)}:${radial}:${tub}`, () => new THREE.TorusGeometry(radius, tube, radial, tub));
}

// -------------------------------------------------------------- Farb-Helfer

function col(hex) {
  return new THREE.Color(hex);
}
function mix(hexA, hexB, t) {
  return new THREE.Color(hexA).lerp(new THREE.Color(hexB), t);
}
function shade(color, factor) {
  const c = color.clone();
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l * factor)));
  return c;
}

const OUTFIT_STYLES = ['outfit_jacket', 'outfit_overalls', 'outfit_vest', 'outfit_shirt', 'outfit_raincoat', 'outfit_mechanic', 'outfit_chef', 'outfit_hi_vis', 'outfit_security', 'outfit_manager'];
const HELMET_ITEMS = ['helmet_yellow', 'helmet_none', 'helmet_white', 'helmet_red', 'helmet_blue', 'helmet_cap', 'helmet_bucket'];

function resolveCustomization(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const pick = (value, fallback, list) => (list.includes(value) ? value : fallback);
  const colorItem = SHOP_BY_ID[r.color];
  const color = colorItem && colorItem.category === 'color' ? r.color : DEFAULT_CUSTOMIZATION.color;
  const outfit = pick(r.outfit, DEFAULT_CUSTOMIZATION.outfit, OUTFIT_STYLES);
  const helmet = pick(r.helmet, DEFAULT_CUSTOMIZATION.helmet, HELMET_ITEMS);
  const accItem = SHOP_BY_ID[r.accessory];
  const accessory = accItem && accItem.category === 'accessory' ? r.accessory : DEFAULT_CUSTOMIZATION.accessory;
  const cat = (key) => { const it = SHOP_BY_ID[r[key]]; return it && it.category === key ? r[key] : DEFAULT_CUSTOMIZATION[key]; };
  return { color, outfit, helmet, accessory, vest: cat('vest'), hat: cat('hat'), glasses: cat('glasses'), costume: cat('costume'), backpack: cat('backpack'), dance: cat('dance'), emote: cat('emote') };
}

// ------------------------------------------------------------------ Posen

const POSE_KEYS = [
  'torsoX', 'torsoY', 'torsoZ', 'headX', 'headY', 'headZ',
  'lShX', 'lShY', 'lShZ', 'lElX', 'lElY', 'lElZ', 'lHaX', 'lHaZ',
  'rShX', 'rShY', 'rShZ', 'rElX', 'rElY', 'rElZ', 'rHaX', 'rHaZ',
  'lHipX', 'lHipY', 'lHipZ', 'lKneeX', 'lFootX',
  'rHipX', 'rHipY', 'rHipZ', 'rKneeX', 'rFootX',
];

function makePose() {
  return {
    torsoX: 0, torsoY: 0, torsoZ: 0, headX: 0, headY: 0, headZ: 0,
    lShX: 0, lShY: 0, lShZ: 0, lElX: 0, lElY: 0, lElZ: 0, lHaX: 0, lHaZ: 0,
    rShX: 0, rShY: 0, rShZ: 0, rElX: 0, rElY: 0, rElZ: 0, rHaX: 0, rHaZ: 0,
    lHipX: 0, lHipY: 0, lHipZ: 0, lKneeX: 0, lFootX: 0,
    rHipX: 0, rHipY: 0, rHipZ: 0, rKneeX: 0, rFootX: 0,
  };
}

function copyPose(src) {
  const out = {};
  for (let i = 0; i < POSE_KEYS.length; i++) out[POSE_KEYS[i]] = src[POSE_KEYS[i]];
  return out;
}

function blendPoseInto(base, target, t) {
  if (t <= 0) return;
  if (t >= 1) {
    for (let i = 0; i < POSE_KEYS.length; i++) {
      const k = POSE_KEYS[i];
      base[k] = target[k];
    }
    return;
  }
  for (let i = 0; i < POSE_KEYS.length; i++) {
    const k = POSE_KEYS[i];
    base[k] += (target[k] - base[k]) * t;
  }
}

function blendPose(base, target, t) {
  // Für Teil-Overlays: Zielpose startet als Kopie der Basis, daher werden alle Schlüssel gemischt.
  blendPoseInto(base, target, t);
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function angleDelta(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

const SIT_CONFIG = {
  forklift: { pivotY: 0.64, hip: 1.32, knee: -1.30, lean: 0.10, armX: 1.02, armZ: 0.16, elbow: 0.50 },
  van: { pivotY: 0.74, hip: 1.44, knee: -1.48, lean: 0.05, armX: 1.12, armZ: 0.14, elbow: 0.42 },
  // Auf dem Palettenheber wird geduckt gestanden/gehockt.
  palletjack: { pivotY: 0.82, hip: 0.46, knee: -0.86, lean: 0.20, armX: 1.08, armZ: 0.15, elbow: 0.40 },
};

const ACTION_DURATIONS = { throw: 0.44, shove: 0.34, grab: 0.32, land: 0.30, hit: 0.32 };

const IDENTITY_Q = new THREE.Quaternion();
const _qTarget = new THREE.Quaternion();

// ================================================================ Charakter

export function createCharacter(customization, opts = {}) {
  const quality = opts.quality || 'high';
  const shadows = opts.shadows !== false && quality !== 'low';
  const isLocal = !!opts.isLocal;
  const tier = tierOf(quality);
  const seg = tier === 'lo' ? 8 : 14;
  const seed = Math.random() * Math.PI * 2;

  // ---------------------------------------------------------- Materialien
  const M = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02, ...extra });
  const mats = {
    skin: M('#e7b38a', { roughness: 0.82 }),
    skinShade: M('#cf9872', { roughness: 0.85 }),
    torso: M('#3b82f6'),
    sleeve: M('#3b82f6'),
    pants: M('#27324a'),
    accent: M('#f0b429'),
    cuff: M('#27324a'),
    reflective: M('#e6f56a', { emissive: '#a8c81e', emissiveIntensity: 0.45, roughness: 0.55 }),
    belt: M('#3a2c20', { roughness: 0.6 }),
    buckle: M('#f0c34a', { metalness: 0.65, roughness: 0.3, emissive: '#6b4d00', emissiveIntensity: 0.15 }),
    boot: M('#2d2622', { roughness: 0.65 }),
    eyeWhite: M('#f8fafc', { roughness: 0.35 }),
    pupil: M('#1a202c', { roughness: 0.25 }),
    mouth: M('#7c3f33', { roughness: 0.7 }),
    hair: M('#5b3b25', { roughness: 0.9 }),
    shirtLight: M('#f2eee4', { roughness: 0.85 }),
    tie: M('#d64545', { roughness: 0.6 }),
    helmet: M('#f5c518', { roughness: 0.42, metalness: 0.08 }),
    bucket: M('#9ca3af', { roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide }),
    dark: M('#1f2937', { roughness: 0.5 }),
    gold: M('#f6c945', { roughness: 0.28, metalness: 0.78, side: THREE.DoubleSide, emissive: '#7a5600', emissiveIntensity: 0.22 }),
    cardboard: M('#b98a55', { roughness: 0.92 }),
    tape: M('#e3c58f', { roughness: 0.7 }),
    label: M('#f5f0e2', { roughness: 0.9 }),
    duck: M('#ffd23f', { roughness: 0.55 }),
    beak: M('#ff8a1f', { roughness: 0.5 }),
    glow: M('#e8ff5a', { emissive: '#c8ff2e', emissiveIntensity: 1.1, roughness: 0.4 }),
    gem: M('#ef4444', { emissive: '#7f1d1d', emissiveIntensity: 0.35, roughness: 0.25 }),
    vestV2: M('#f97316', { roughness: 0.6 }),
    vestStripe: M('#e6f56a', { emissive: '#a8c81e', emissiveIntensity: 0.5, roughness: 0.5 }),
    hatV2: M('#1f2937', { roughness: 0.75 }),
    glassesFrame: M('#111827', { roughness: 0.35, metalness: 0.3 }),
    glassesLens: M('#0ea5e9', { roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.72 }),
    costumeV2: M('#22a55b', { roughness: 0.7 }),
    costumeBelly: M('#fde68a', { roughness: 0.8 }),
    costumeDark: M('#334155', { roughness: 0.55, metalness: 0.35 }),
    backpackV2: M('#6b7280', { roughness: 0.8 }),
    strapV2: M('#2b3444', { roughness: 0.8 }),
    white: M('#f8fafc', { roughness: 0.6 }),
  };
  const materialList = Object.values(mats);

  // ---------------------------------------------------------- Mesh-Helfer
  const shadowOpts = { cast: shadows, receive: false };
  function addMesh(parent, geometry, material, pos = null, rot = null, scale = null, meshOpts = null) {
    const m = new THREE.Mesh(geometry, material);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    const o = meshOpts || shadowOpts;
    m.castShadow = !!o.cast;
    m.receiveShadow = !!o.receive;
    parent.add(m);
    return m;
  }
  const noShadow = { cast: false, receive: false };
  function clearGroup(group) {
    for (let i = group.children.length - 1; i >= 0; i--) group.remove(group.children[i]);
  }

  // ---------------------------------------------------------- Hierarchie
  const group = new THREE.Group();
  group.name = 'Character';

  // Pivot liegt auf Beckenhöhe (0.90 m). Kinder sind relativ zu dieser Mitte positioniert.
  const pivot = new THREE.Group();
  pivot.position.y = 0.90;
  group.add(pivot);

  // ---- Becken / Gürtel
  const pelvis = addMesh(pivot, boxGeo(0.34, 0.22, 0.24), mats.pants, [0, 0.0, 0]);
  const belt = addMesh(pivot, boxGeo(0.355, 0.055, 0.255), mats.belt, [0, 0.105, 0], null, null, { cast: false, receive: false });
  const buckle = addMesh(pivot, boxGeo(0.075, 0.06, 0.025), mats.buckle, [0, 0.105, -0.133], null, null, { cast: false, receive: false });

  // ---- Torso (Oberkörper neigt sich um die Hüfte)
  const torso = new THREE.Group();
  torso.position.set(0, 0, 0);
  pivot.add(torso);

  const torsoLower = addMesh(torso, boxGeo(0.305, 0.22, 0.205), mats.torso, [0, 0.185, 0]);
  const torsoUpper = addMesh(
    torso,
    capsuleGeo(0.19, 0.11, tier),
    mats.torso,
    [0, 0.33, 0],
    null,
    [1.12, 1.0, 0.68],
  );
  // Optionales Westen-Overlay (nur bei Warnweste sichtbar)
  const vestOverlay = addMesh(
    torso,
    capsuleGeo(0.19, 0.11, tier),
    mats.torso,
    [0, 0.33, 0],
    null,
    [1.165, 1.045, 0.71],
  );
  vestOverlay.visible = false;

  const outfitExtras = new THREE.Group();
  torso.add(outfitExtras);

  // ---- Kopf
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.555, 0);
  torso.add(headGroup);

  const neck = addMesh(headGroup, cylGeo(0.072, 0.082, 0.11, seg), mats.skin, [0, 0.015, 0.0], null, null, { cast: shadows, receive: false });
  const head = addMesh(
    headGroup,
    sphereGeo(0.15, tier),
    mats.skin,
    [0, 0.17, -0.005],
    null,
    [0.98, 1.05, 0.95],
  );
  // Haare (hinter und über dem Kopf, Gesicht bleibt frei)
  const hair = addMesh(
    headGroup,
    sphereGeo(0.15, tier),
    mats.hair,
    [0, 0.215, 0.032],
    null,
    [1.025, 0.86, 0.95],
    noShadow,
  );
  // Augen, Nase, Mund
  addMesh(headGroup, sphereGeo(0.034, tier), mats.eyeWhite, [-0.058, 0.195, -0.128], null, [0.86, 1.08, 0.62], noShadow);
  addMesh(headGroup, sphereGeo(0.034, tier), mats.eyeWhite, [0.058, 0.195, -0.128], null, [0.86, 1.08, 0.62], noShadow);
  addMesh(headGroup, sphereGeo(0.017, tier), mats.pupil, [-0.056, 0.194, -0.147], null, [0.9, 1.05, 0.65], noShadow);
  addMesh(headGroup, sphereGeo(0.017, tier), mats.pupil, [0.056, 0.194, -0.147], null, [0.9, 1.05, 0.65], noShadow);
  addMesh(headGroup, sphereGeo(0.033, tier), mats.skinShade, [0, 0.152, -0.15], null, [0.95, 0.9, 1.25], noShadow);
  addMesh(headGroup, boxGeo(0.08, 0.02, 0.02), mats.mouth, [0, 0.094, -0.134], null, null, noShadow);

  const helmetGroup = new THREE.Group();
  headGroup.add(helmetGroup);
  const headAccGroup = new THREE.Group();
  headGroup.add(headAccGroup);
  const torsoAccGroup = new THREE.Group();
  torso.add(torsoAccGroup);
  const duckGroup = new THREE.Group();
  torso.add(duckGroup);
  const vestGroup = new THREE.Group();
  torso.add(vestGroup);
  const costumeGroup = new THREE.Group();
  torso.add(costumeGroup);
  const backpackGroup = new THREE.Group();
  torso.add(backpackGroup);
  const hatGroup = new THREE.Group();
  headGroup.add(hatGroup);
  const glassesGroup = new THREE.Group();
  headGroup.add(glassesGroup);

  // ---- Arme
  function buildArm(side) {
    // side = -1 (links, -X) oder +1 (rechts, +X)
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.255, 0.455, 0);
    torso.add(shoulder);
    // Die Kapsel oben bildet die Schulter mit ab (spart ein zusätzliches Mesh).
    const upperArm = addMesh(shoulder, capsuleGeo(0.078, 0.145, tier), mats.sleeve, [0, -0.155, 0], null, [1.0, 1.0, 1.0]);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.305, 0);
    shoulder.add(elbow);
    const forearm = addMesh(elbow, capsuleGeo(0.064, 0.13, tier), mats.sleeve, [0, -0.135, 0], null, [1.0, 1.0, 1.0]);
    const cuff = addMesh(elbow, cylGeo(0.07, 0.07, 0.055, seg), mats.cuff, [0, -0.232, 0], null, null, noShadow);
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.275, 0);
    elbow.add(handGroup);
    const hand = addMesh(handGroup, sphereGeo(0.076, tier), mats.skin, [0, -0.025, 0], null, [0.95, 0.95, 1.06]);
    // Großer Daumen für einen stilisierten Look
    const thumb = addMesh(handGroup, capsuleGeo(0.026, 0.035, tier), mats.skin, [side * -0.062, -0.02, -0.035], [0.2, 0, side * 0.65], null, noShadow);
    return { shoulder, elbow, handGroup, upperArm, forearm, hand, thumb, cuff };
  }
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // ---- Beine
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.102, -0.035, 0);
    pivot.add(hip);
    const thigh = addMesh(hip, capsuleGeo(0.086, 0.235, tier), mats.pants, [0, -0.20, 0], null, [1.0, 1.0, 1.04]);
    const knee = new THREE.Group();
    knee.position.set(0, -0.40, 0);
    hip.add(knee);
    const shin = addMesh(knee, capsuleGeo(0.07, 0.22, tier), mats.pants, [0, -0.18, 0], null, [1.0, 1.0, 1.02]);
    // Fußgruppe am Sprunggelenk: Stiefel, Schaft und Zehenkappe drehen gemeinsam.
    const foot = new THREE.Group();
    foot.position.set(0, -0.36, 0);
    knee.add(foot);
    // Stiefel: kompakter Stiefelkörper + Schaft (Zehenkappe ist in die Form integriert).
    const boot = addMesh(foot, boxGeo(0.16, 0.125, 0.29), mats.boot, [0, -0.025, -0.058]);
    const bootCuff = addMesh(foot, cylGeo(0.083, 0.088, 0.09, seg), mats.boot, [0, 0.05, 0.005], null, null, noShadow);
    return { hip, knee, thigh, shin, foot, boot, bootCuff };
  }
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Arm-Bänder (Ärmel-Reflexstreifen) werden pro Outfit neu gebaut
  const armExtraL = new THREE.Group();
  const armExtraR = new THREE.Group();
  armL.shoulder.add(armExtraL);
  armR.shoulder.add(armExtraR);

  // Rechteck-Kanten-Highlight für lokalen Spieler ist bewusst nicht Teil des Modells.

  // ---------------------------------------------------------- Zustand
  let currentCustomization = resolveCustomization(customization);
  let timeInternal = 0;
  let currentYaw = 0;
  let phase = 0;
  let action = null;
  let lastVehicle = null;
  let lastEmote = null;
  let lastCarryMode = 'single';

  const blend = {
    move: 0, run: 0, air: 0, sit: 0, ride: 0, carry: 0, drag: 0, push: 0, emote: 0, rag: 0, getUp: 0,
  };
  const ragQuat = new THREE.Quaternion();
  const pose = makePose();
  const target = makePose();

  // ---------------------------------------------------------- Customization

  function applyOutfitColors() {
    const colorId = currentCustomization.color;
    const colorItem = SHOP_BY_ID[colorId];
    const base = col(colorItem && colorItem.value ? colorItem.value : '#3b82f6');
    const primaryDark = shade(base, 0.72);
    const navy = col('#27324a');
    const shirt = col('#f2eee4');
    const rawOutfit = currentCustomization.outfit;
    const outfit = rawOutfit === 'outfit_mechanic' ? 'outfit_overalls' : rawOutfit === 'outfit_chef' ? 'outfit_shirt' : rawOutfit === 'outfit_hi_vis' ? 'outfit_raincoat' : (rawOutfit === 'outfit_security' || rawOutfit === 'outfit_manager') ? 'outfit_shirt' : rawOutfit;

    let torsoC = base, sleeveC = base, pantsC = mix(base.getHex(), '#27324a', 0.58);
    let accentC = col('#f0b429'), cuffC = primaryDark, vestOn = false;

    if (outfit === 'outfit_jacket') {
      torsoC = base; sleeveC = base; pantsC = mix(base.getHex(), '#27324a', 0.62);
      accentC = col('#f0b429'); cuffC = primaryDark;
    } else if (outfit === 'outfit_overalls') {
      torsoC = shirt; sleeveC = shirt; pantsC = base.clone();
      accentC = primaryDark; cuffC = base.clone();
    } else if (outfit === 'outfit_vest') {
      torsoC = base.clone().lerp(col('#f59e0b'), 0.12); sleeveC = shirt; pantsC = navy.clone();
      accentC = primaryDark; cuffC = navy.clone(); vestOn = true;
    } else if (outfit === 'outfit_shirt') {
      torsoC = shade(base, 1.04); sleeveC = torsoC.clone(); pantsC = navy.clone();
      accentC = col('#27324a'); cuffC = shirt.clone();
    } else if (outfit === 'outfit_raincoat') {
      torsoC = shade(base, 0.9); sleeveC = shade(base, 0.96); pantsC = col('#263244');
      accentC = col('#f4d35e'); cuffC = primaryDark;
    }

    if (rawOutfit === 'outfit_mechanic') { torsoC = col('#2f5f9e'); sleeveC = col('#2f5f9e'); pantsC = col('#243247'); cuffC = col('#1c2740'); }
    else if (rawOutfit === 'outfit_chef') { torsoC = col('#f1f5f9'); sleeveC = col('#f1f5f9'); pantsC = col('#334155'); cuffC = col('#cbd5e1'); }
    else if (rawOutfit === 'outfit_hi_vis') { torsoC = col('#f2c230'); sleeveC = col('#e0ac1e'); pantsC = col('#d97706'); accentC = col('#1e293b'); cuffC = col('#b45309'); }
    else if (rawOutfit === 'outfit_security') { torsoC = col('#1f2937'); sleeveC = col('#1f2937'); pantsC = col('#111827'); accentC = col('#f6c945'); cuffC = col('#0f172a'); }
    else if (rawOutfit === 'outfit_manager') { torsoC = col('#334155'); sleeveC = col('#334155'); pantsC = col('#1e293b'); accentC = col('#38bdf8'); cuffC = col('#f8fafc'); }

    mats.torso.color.copy(torsoC);
    mats.sleeve.color.copy(sleeveC);
    mats.pants.color.copy(pantsC);
    mats.accent.color.copy(accentC);
    mats.cuff.color.copy(cuffC);
    mats.tie.color.copy(pantsC.clone().lerp(base, 0.35));

    vestOverlay.visible = vestOn;
    // Westen-Overlay liegt minimal über der Grundkapsel und nutzt dieselbe Farbe.
    mats.reflective.color.set('#e6f56a');
  }

  function buildOutfitExtras() {
    clearGroup(outfitExtras);
    clearGroup(armExtraL);
    clearGroup(armExtraR);
    outfitExtras.visible = true;
    const rawOutfit = currentCustomization.outfit;
    const outfit = rawOutfit === 'outfit_mechanic' ? 'outfit_overalls' : rawOutfit === 'outfit_chef' ? 'outfit_shirt' : rawOutfit === 'outfit_hi_vis' ? 'outfit_raincoat' : (rawOutfit === 'outfit_security' || rawOutfit === 'outfit_manager') ? 'outfit_shirt' : rawOutfit;

    if (outfit === 'outfit_jacket') {
      // Reflexstreifen auf der Brust
      addMesh(outfitExtras, boxGeo(0.37, 0.055, 0.022), mats.reflective, [0, 0.345, -0.138], null, null, noShadow);
      // Reißverschluss
      addMesh(outfitExtras, boxGeo(0.026, 0.315, 0.02), mats.accent, [0, 0.285, -0.129], null, null, noShadow);
      // Kragen
      addMesh(outfitExtras, boxGeo(0.115, 0.055, 0.075), mats.accent, [-0.078, 0.535, -0.08], [0.15, 0.38, -0.15], null, noShadow);
      addMesh(outfitExtras, boxGeo(0.115, 0.055, 0.075), mats.accent, [0.078, 0.535, -0.08], [0.15, -0.38, 0.15], null, noShadow);
      // Reflexbänder an den Oberarmen
      addMesh(armExtraL, cylGeo(0.080, 0.080, 0.046, seg), mats.reflective, [0, -0.165, 0], null, null, noShadow);
      addMesh(armExtraR, cylGeo(0.080, 0.080, 0.046, seg), mats.reflective, [0, -0.165, 0], null, null, noShadow);
    } else if (outfit === 'outfit_overalls') {
      // Latz
      addMesh(outfitExtras, boxGeo(0.245, 0.225, 0.035), mats.pants, [0, 0.275, -0.116], null, null, noShadow);
      // Träger
      addMesh(outfitExtras, boxGeo(0.045, 0.235, 0.028), mats.pants, [-0.10, 0.43, -0.122], [0.06, 0, -0.04], null, noShadow);
      addMesh(outfitExtras, boxGeo(0.045, 0.235, 0.028), mats.pants, [0.10, 0.43, -0.122], [0.06, 0, 0.04], null, noShadow);
      // Knöpfe
      addMesh(outfitExtras, sphereGeo(0.022, tier), mats.buckle, [-0.088, 0.372, -0.142], null, null, noShadow);
      addMesh(outfitExtras, sphereGeo(0.022, tier), mats.buckle, [0.088, 0.372, -0.142], null, null, noShadow);
      // Tasche
      addMesh(outfitExtras, boxGeo(0.13, 0.085, 0.02), mats.accent, [0, 0.24, -0.14], null, null, noShadow);
    } else if (outfit === 'outfit_vest') {
      // Reflexstreifen vorn und hinten
      addMesh(outfitExtras, boxGeo(0.058, 0.30, 0.022), mats.reflective, [-0.105, 0.34, -0.143], null, null, noShadow);
      addMesh(outfitExtras, boxGeo(0.058, 0.30, 0.022), mats.reflective, [0.105, 0.34, -0.143], null, null, noShadow);
      addMesh(outfitExtras, boxGeo(0.058, 0.30, 0.022), mats.reflective, [-0.105, 0.34, 0.143], null, null, noShadow);
      addMesh(outfitExtras, boxGeo(0.058, 0.30, 0.022), mats.reflective, [0.105, 0.34, 0.143], null, null, noShadow);
      addMesh(outfitExtras, boxGeo(0.335, 0.045, 0.028), mats.reflective, [0, 0.155, -0.106], null, null, noShadow);
      // Kontrastkragen
      addMesh(outfitExtras, boxGeo(0.20, 0.045, 0.11), mats.torso, [0, 0.54, -0.01], null, null, noShadow);
    } else if (outfit === 'outfit_shirt') {
      // Hemdkragen
      addMesh(outfitExtras, boxGeo(0.10, 0.055, 0.065), mats.shirtLight, [-0.068, 0.535, -0.092], [0.12, 0.36, -0.12], null, noShadow);
      addMesh(outfitExtras, boxGeo(0.10, 0.055, 0.065), mats.shirtLight, [0.068, 0.535, -0.092], [0.12, -0.36, 0.12], null, noShadow);
      // Krawatte
      addMesh(outfitExtras, boxGeo(0.058, 0.055, 0.03), mats.tie, [0, 0.495, -0.126], null, null, noShadow);
      addMesh(outfitExtras, boxGeo(0.075, 0.235, 0.024), mats.tie, [0, 0.36, -0.135], null, [1, 1, 1], noShadow);
      // Knöpfe
      addMesh(outfitExtras, sphereGeo(0.014, tier), mats.shirtLight, [0, 0.265, -0.108], null, null, noShadow);
      addMesh(outfitExtras, sphereGeo(0.014, tier), mats.shirtLight, [0, 0.20, -0.108], null, null, noShadow);
    } else if (outfit === 'outfit_raincoat') {
      // Langer Regenmantel: Rück- und Seitenbahnen
      addMesh(outfitExtras, boxGeo(0.40, 0.42, 0.05), mats.torso, [0, -0.055, 0.125], [0.06, 0, 0], null, noShadow);
      addMesh(outfitExtras, boxGeo(0.045, 0.42, 0.25), mats.torso, [-0.205, -0.055, 0.005], [0, 0, -0.05], null, noShadow);
      addMesh(outfitExtras, boxGeo(0.045, 0.42, 0.25), mats.torso, [0.205, -0.055, 0.005], [0, 0, 0.05], null, noShadow);
      // Reflexsaum hinten
      addMesh(outfitExtras, boxGeo(0.40, 0.042, 0.022), mats.reflective, [0, -0.245, 0.155], null, null, noShadow);
      // Kapuze im Nacken
      addMesh(outfitExtras, sphereGeo(0.15, tier), mats.torso, [0, 0.545, 0.115], [0.3, 0, 0], [1.15, 0.72, 0.72], { cast: shadows, receive: false });
      // Große Knöpfe
      addMesh(outfitExtras, sphereGeo(0.026, tier), mats.accent, [0, 0.34, -0.132], null, null, noShadow);
      addMesh(outfitExtras, sphereGeo(0.026, tier), mats.accent, [0, 0.20, -0.108], null, null, noShadow);
    }
  }

  function buildHelmet() {
    clearGroup(helmetGroup);
    const id = currentCustomization.helmet;
    if (id === 'helmet_none') return;
    const item = SHOP_BY_ID[id];
    const helmetColor = item && item.value ? item.value : '#f5c518';

    if (id === 'helmet_cap') {
      mats.helmet.color.set(helmetColor);
      addMesh(helmetGroup, sphereGeo(0.162, tier), mats.helmet, [0, 0.302, 0.008], null, [1.02, 0.62, 1.03]);
      addMesh(helmetGroup, boxGeo(0.245, 0.03, 0.16), mats.helmet, [0, 0.287, -0.185], [-0.14, 0, 0], null, null);
      addMesh(helmetGroup, sphereGeo(0.022, tier), mats.helmet, [0, 0.402, 0.005], null, null, noShadow);
      return;
    }
    if (id === 'helmet_bucket') {
      mats.bucket.color.set(helmetColor);
      addMesh(helmetGroup, cylGeo(0.192, 0.152, 0.28, seg, true), mats.bucket, [0, 0.355, 0], null, null, null);
      addMesh(helmetGroup, torusGeo(0.192, 0.014, tier), mats.bucket, [0, 0.495, 0], [Math.PI / 2, 0, 0], null, null);
      addMesh(helmetGroup, torusGeo(0.155, 0.011, tier), mats.bucket, [0, 0.36, 0.02], [0.35, 0, 0], [1, 1, 0.85], noShadow);
      return;
    }
    // Bauhelm (gelb/weiß/rot/blau)
    mats.helmet.color.set(helmetColor);
    addMesh(helmetGroup, sphereGeo(0.18, tier), mats.helmet, [0, 0.274, 0.0], null, [1.0, 0.72, 1.08]);
    addMesh(helmetGroup, cylGeo(0.212, 0.226, 0.03, seg), mats.helmet, [0, 0.232, -0.012], null, [1.0, 1.0, 1.13], null);
    addMesh(helmetGroup, boxGeo(0.05, 0.034, 0.235), mats.helmet, [0, 0.392, 0.004], null, null, { cast: false, receive: false });
    if (tier !== 'lo') {
      // Kleiner Kinnriemen als dunkler Akzent
      addMesh(helmetGroup, torusGeo(0.148, 0.011, tier, 16), mats.dark, [0, 0.175, 0.0], [Math.PI / 2, 0, 0], [0.93, 1.0, 1.04], noShadow);
    }
  }

  function buildAccessories() {
    clearGroup(headAccGroup);
    clearGroup(torsoAccGroup);
    clearGroup(duckGroup);
    const id = currentCustomization.accessory;

    // Kartonhut verdeckt den Helm, damit nichts durchdringt.
    helmetGroup.visible = !(id === 'acc_boxhat' && currentCustomization.helmet !== 'helmet_none');

    if (id === 'acc_glasses') {
      addMesh(headAccGroup, torusGeo(0.047, 0.009, tier, 14), mats.dark, [-0.06, 0.195, -0.148], null, null, noShadow);
      addMesh(headAccGroup, torusGeo(0.047, 0.009, tier, 14), mats.dark, [0.06, 0.195, -0.148], null, null, noShadow);
      addMesh(headAccGroup, boxGeo(0.035, 0.012, 0.012), mats.dark, [0, 0.20, -0.152], null, null, noShadow);
    } else if (id === 'acc_mustache') {
      addMesh(headAccGroup, boxGeo(0.078, 0.026, 0.026), mats.hair, [-0.038, 0.108, -0.143], [0, 0, 0.3], null, noShadow);
      addMesh(headAccGroup, boxGeo(0.078, 0.026, 0.026), mats.hair, [0.038, 0.108, -0.143], [0, 0, -0.3], null, noShadow);
    } else if (id === 'acc_duck') {
      addMesh(duckGroup, sphereGeo(0.068, tier), mats.duck, [0.268, 0.592, 0.012], null, [1.16, 0.9, 1.04]);
      addMesh(duckGroup, sphereGeo(0.046, tier), mats.duck, [0.292, 0.657, -0.028], null, [1.0, 1.0, 1.0]);
      addMesh(duckGroup, boxGeo(0.058, 0.026, 0.065), mats.beak, [0.292, 0.646, -0.086], null, null, noShadow);
    } else if (id === 'acc_vest') {
      addMesh(torsoAccGroup, torusGeo(0.172, 0.034, tier, 18), mats.glow, [0, 0.54, 0.0], [Math.PI / 2, 0, 0], [1.0, 1.0, 0.86], noShadow);
    } else if (id === 'acc_boxhat') {
      addMesh(headAccGroup, boxGeo(0.40, 0.32, 0.40), mats.cardboard, [0, 0.50, 0.0], null, null, { cast: shadows, receive: false });
      addMesh(headAccGroup, boxGeo(0.065, 0.02, 0.408), mats.tape, [0, 0.667, 0], null, null, noShadow);
      addMesh(headAccGroup, boxGeo(0.12, 0.085, 0.014), mats.label, [0.075, 0.515, -0.204], null, null, noShadow);
      addMesh(headAccGroup, boxGeo(0.085, 0.016, 0.018), mats.dark, [0.075, 0.53, -0.212], null, null, noShadow);
    } else if (id === 'acc_crown') {
      addMesh(headAccGroup, cylGeo(0.162, 0.172, 0.12, seg, true), mats.gold, [0, 0.44, 0.0], null, null, { cast: false, receive: false });
      const spikeGeo = cylGeo(0.0, 0.036, 0.115, Math.max(6, seg - 4));
      const spikes = [
        [0, 0.552, -0.134], [-0.14, 0.552, 0], [0.14, 0.552, 0],
      ];
      for (const p of spikes) addMesh(headAccGroup, spikeGeo, mats.gold, p, null, null, noShadow);
      addMesh(headAccGroup, sphereGeo(0.026, tier), mats.gem, [0, 0.462, -0.176], null, null, noShadow);
    }
  }

  function buildExtraGear() {
    clearGroup(vestGroup); clearGroup(costumeGroup); clearGroup(backpackGroup); clearGroup(hatGroup); clearGroup(glassesGroup);
    const cu = currentCustomization;

    // ---- Warnwesten
    if (cu.vest === 'vest_classic' || cu.vest === 'vest_neon' || cu.vest === 'vest_led') {
      mats.vestV2.color.set(cu.vest === 'vest_neon' ? '#d9f99d' : cu.vest === 'vest_led' ? '#1e293b' : '#f97316');
      mats.vestStripe.color.set(cu.vest === 'vest_led' ? '#38bdf8' : '#e6f56a');
      if (cu.vest === 'vest_led') mats.vestStripe.emissiveIntensity = 1.4; else mats.vestStripe.emissiveIntensity = 0.5;
      addMesh(vestGroup, capsuleGeo(0.19, 0.11, tier), mats.vestV2, [0, 0.33, 0], null, [1.18, 1.05, 0.72], null);
      for (const z of [-0.142, 0.142]) {
        addMesh(vestGroup, boxGeo(0.042, 0.30, 0.012), mats.vestStripe, [-0.105, 0.33, z], null, null, noShadow);
        addMesh(vestGroup, boxGeo(0.042, 0.30, 0.012), mats.vestStripe, [0.105, 0.33, z], null, null, noShadow);
      }
      addMesh(vestGroup, boxGeo(0.36, 0.04, 0.02), mats.vestStripe, [0, 0.21, -0.146], null, null, noShadow);
      addMesh(vestGroup, boxGeo(0.36, 0.04, 0.02), mats.vestStripe, [0, 0.21, 0.146], null, null, noShadow);
    }

    // ---- Hüte (oberhalb des Helms, damit nichts durchdringt)
    if (cu.hat !== 'hat_none') {
      const y0 = 0.40;
      if (cu.hat === 'hat_cap') {
        mats.hatV2.color.set('#1e3a8a');
        addMesh(hatGroup, sphereGeo(0.155, tier), mats.hatV2, [0, y0 + 0.05, 0], null, [1.02, 0.62, 1.02]);
        addMesh(hatGroup, boxGeo(0.24, 0.025, 0.15), mats.hatV2, [0, y0 + 0.025, -0.185], [-0.12, 0, 0], null, noShadow);
      } else if (cu.hat === 'hat_beanie') {
        mats.hatV2.color.set('#b91c1c');
        addMesh(hatGroup, sphereGeo(0.165, tier), mats.hatV2, [0, y0 + 0.04, 0.01], null, [1.0, 0.72, 1.0]);
        addMesh(hatGroup, torusGeo(0.163, 0.03, tier, 18), mats.white, [0, y0 - 0.02, 0.01], [Math.PI / 2, 0, 0], null, noShadow);
        addMesh(hatGroup, sphereGeo(0.045, tier), mats.white, [0, y0 + 0.17, 0.01], null, null, noShadow);
      } else if (cu.hat === 'hat_cowboy') {
        mats.hatV2.color.set('#8b5a2b');
        addMesh(hatGroup, cylGeo(0.30, 0.32, 0.03, Math.max(12, seg)), mats.hatV2, [0, y0 + 0.01, 0], null, [1, 1, 1.05]);
        addMesh(hatGroup, sphereGeo(0.15, tier), mats.hatV2, [0, y0 + 0.11, 0], null, [0.95, 0.85, 0.95]);
        addMesh(hatGroup, torusGeo(0.15, 0.022, tier, 18), mats.dark, [0, y0 + 0.05, 0], [Math.PI / 2, 0, 0], null, noShadow);
      } else if (cu.hat === 'hat_tophat') {
        mats.hatV2.color.set('#111827');
        addMesh(hatGroup, cylGeo(0.24, 0.24, 0.025, Math.max(12, seg)), mats.hatV2, [0, y0 + 0.01, 0]);
        addMesh(hatGroup, cylGeo(0.155, 0.17, 0.32, Math.max(12, seg)), mats.hatV2, [0, y0 + 0.18, 0]);
        addMesh(hatGroup, cylGeo(0.172, 0.172, 0.05, Math.max(12, seg)), mats.accent, [0, y0 + 0.07, 0], null, null, noShadow);
      }
    }

    // ---- Brillen
    if (cu.glasses !== 'glasses_none') {
      const g = cu.glasses;
      const lensMat = g === 'glasses_3d' ? null : mats.glassesLens;
      if (g === 'glasses_monocle') {
        addMesh(glassesGroup, torusGeo(0.058, 0.011, tier, 16), mats.gold, [0.06, 0.195, -0.152], null, null, noShadow);
        addMesh(glassesGroup, sphereGeo(0.05, tier), mats.glassesLens, [0.06, 0.195, -0.148], null, [1, 1, 0.25], noShadow);
        addMesh(glassesGroup, boxGeo(0.012, 0.22, 0.012), mats.gold, [0.12, 0.08, -0.14], [0, 0, -0.12], null, noShadow);
      } else {
        const lensColor = g === 'glasses_sun' ? '#0f172a' : g === 'glasses_safety' ? '#bae6fd' : g === 'glasses_star' ? '#f472b6' : '#0ea5e9';
        mats.glassesLens.color.set(lensColor);
        mats.glassesLens.opacity = g === 'glasses_sun' ? 0.92 : g === 'glasses_safety' ? 0.42 : 0.8;
        const frame = g === 'glasses_star' ? mats.gold : mats.glassesFrame;
        for (const s of [-1, 1]) {
          addMesh(glassesGroup, boxGeo(0.105, 0.072, 0.022), g === 'glasses_3d' && s === -1 ? new THREE.MeshBasicMaterial({ color: '#ef4444' }) : g === 'glasses_3d' ? new THREE.MeshBasicMaterial({ color: '#22d3ee' }) : frame, [s * 0.062, 0.196, -0.143], null, null, noShadow);
          if (lensMat) addMesh(glassesGroup, boxGeo(0.086, 0.052, 0.012), lensMat, [s * 0.062, 0.196, -0.156], null, null, noShadow);
          if (g === 'glasses_star') addMesh(glassesGroup, sphereGeo(0.03, tier), mats.glow, [s * 0.062, 0.196, -0.162], null, null, noShadow);
        }
        addMesh(glassesGroup, boxGeo(0.04, 0.016, 0.02), frame, [0, 0.2, -0.148], null, null, noShadow);
        addMesh(glassesGroup, boxGeo(0.012, 0.02, 0.16), frame, [-0.122, 0.2, -0.06], null, null, noShadow);
        addMesh(glassesGroup, boxGeo(0.012, 0.02, 0.16), frame, [0.122, 0.2, -0.06], null, null, noShadow);
      }
    }

    // ---- Rucksäcke
    if (cu.backpack !== 'backpack_none') {
      const colMap = { backpack_tool: '#b45309', backpack_cooler: '#0ea5e9', backpack_parachute: '#7c3aed', backpack_jet: '#475569' };
      mats.backpackV2.color.set(colMap[cu.backpack] || '#6b7280');
      const big = cu.backpack === 'backpack_parachute' ? 1.22 : 1;
      addMesh(backpackGroup, boxGeo(0.32 * big, 0.4 * big, 0.19), mats.backpackV2, [0, 0.34, 0.245], null, null, null);
      addMesh(backpackGroup, boxGeo(0.22, 0.11, 0.06), mats.strapV2, [0, 0.25, 0.345], null, null, noShadow);
      if (cu.backpack === 'backpack_tool') {
        addMesh(backpackGroup, boxGeo(0.05, 0.2, 0.05), mats.gold, [-0.09, 0.56, 0.26], null, null, noShadow);
        addMesh(backpackGroup, boxGeo(0.05, 0.16, 0.05), mats.white, [0.06, 0.54, 0.26], null, null, noShadow);
      } else if (cu.backpack === 'backpack_jet') {
        addMesh(backpackGroup, cylGeo(0.055, 0.07, 0.16, Math.max(8, seg)), mats.dark, [-0.1, 0.22, 0.34], [0.2, 0, 0], null, noShadow);
        addMesh(backpackGroup, cylGeo(0.055, 0.07, 0.16, Math.max(8, seg)), mats.dark, [0.1, 0.22, 0.34], [0.2, 0, 0], null, noShadow);
        addMesh(backpackGroup, sphereGeo(0.04, tier), mats.glow, [-0.1, 0.15, 0.37], null, null, noShadow);
        addMesh(backpackGroup, sphereGeo(0.04, tier), mats.glow, [0.1, 0.15, 0.37], null, null, noShadow);
      } else if (cu.backpack === 'backpack_parachute') {
        addMesh(backpackGroup, sphereGeo(0.13, tier), mats.white, [0, 0.56, 0.25], null, [1.4, 0.6, 0.8], noShadow);
      }
      addMesh(backpackGroup, boxGeo(0.045, 0.42, 0.03), mats.strapV2, [-0.12, 0.38, -0.118], null, null, noShadow);
      addMesh(backpackGroup, boxGeo(0.045, 0.42, 0.03), mats.strapV2, [0.12, 0.38, -0.118], null, null, noShadow);
    }

    // ---- Lustige Kostüme
    const c = cu.costume;
    if (c === 'costume_dino') {
      mats.costumeV2.color.set('#22a55b');
      addMesh(costumeGroup, capsuleGeo(0.20, 0.13, tier), mats.costumeV2, [0, 0.34, 0.02], null, [1.2, 1.05, 0.85], null);
      addMesh(costumeGroup, boxGeo(0.22, 0.34, 0.04), mats.costumeBelly, [0, 0.30, -0.165], null, null, noShadow);
      for (let i = 0; i < 5; i++) addMesh(costumeGroup, cylGeo(0, 0.055, 0.16, 6), mats.costumeBelly, [0, 0.62 - i * 0.1, 0.15 + i * 0.045], [-0.5, 0, 0], null, noShadow);
      addMesh(costumeGroup, cylGeo(0.02, 0.10, 0.55, 8), mats.costumeV2, [0, 0.08, 0.52], [1.25, 0, 0], null, null);
      addMesh(costumeGroup, sphereGeo(0.13, tier), mats.costumeV2, [0, 0.70, 0.0], null, [1.25, 0.55, 1.1], null);
    } else if (c === 'costume_robot') {
      mats.costumeDark.color.set('#94a3b8');
      addMesh(costumeGroup, boxGeo(0.44, 0.46, 0.32), mats.costumeDark, [0, 0.33, 0], null, null, null);
      addMesh(costumeGroup, boxGeo(0.24, 0.12, 0.03), mats.dark, [0, 0.38, -0.17], null, null, noShadow);
      addMesh(costumeGroup, sphereGeo(0.035, tier), mats.gem, [-0.06, 0.38, -0.185], null, null, noShadow);
      addMesh(costumeGroup, sphereGeo(0.035, tier), mats.glow, [0.06, 0.38, -0.185], null, null, noShadow);
      addMesh(costumeGroup, cylGeo(0.012, 0.012, 0.22, 6), mats.costumeDark, [0, 0.83, 0], null, null, noShadow);
      addMesh(costumeGroup, sphereGeo(0.035, tier), mats.gem, [0, 0.95, 0], null, null, noShadow);
      addMesh(costumeGroup, boxGeo(0.45, 0.09, 0.34), mats.costumeDark, [0, 0.84, 0.0], null, null, noShadow);
    } else if (c === 'costume_banana') {
      mats.costumeBelly.color.set('#facc15');
      addMesh(costumeGroup, capsuleGeo(0.26, 0.25, tier), mats.costumeBelly, [0, 0.28, 0.02], [0, 0, 0.12], [1.05, 1.0, 0.9], null);
      addMesh(costumeGroup, sphereGeo(0.07, tier), mats.costumeBelly, [0.14, 0.72, 0], [0, 0, -0.4], [1.8, 0.9, 0.9], null);
      addMesh(costumeGroup, sphereGeo(0.035, tier), mats.belt, [0.27, 0.80, 0], null, null, noShadow);
      addMesh(costumeGroup, sphereGeo(0.035, tier), mats.belt, [-0.16, -0.18, 0], null, null, noShadow);
    } else if (c === 'costume_pirate') {
      mats.costumeDark.color.set('#7f1d1d');
      addMesh(costumeGroup, boxGeo(0.48, 0.5, 0.08), mats.costumeDark, [0, 0.26, 0.16], [0.1, 0, 0], null, null);
      addMesh(costumeGroup, boxGeo(0.13, 0.5, 0.06), mats.costumeDark, [-0.24, 0.3, 0.0], null, null, null);
      addMesh(costumeGroup, boxGeo(0.13, 0.5, 0.06), mats.costumeDark, [0.24, 0.3, 0.0], null, null, null);
      mats.hatV2.color.set('#111827');
      addMesh(hatGroup, cylGeo(0.24, 0.26, 0.05, Math.max(10, seg)), mats.hatV2, [0, 0.42, 0], null, [1, 1, 0.85], null);
      addMesh(hatGroup, cylGeo(0.16, 0.20, 0.15, Math.max(10, seg)), mats.hatV2, [0, 0.50, 0], null, [1, 1, 0.9], null);
      addMesh(hatGroup, boxGeo(0.07, 0.055, 0.02), mats.dark, [-0.058, 0.195, -0.158], null, null, noShadow);
      addMesh(hatGroup, boxGeo(0.09, 0.012, 0.012), mats.dark, [-0.058, 0.185, -0.168], [0, 0, -0.6], null, noShadow);
    } else if (c === 'costume_astro') {
      mats.white.color.set('#f1f5f9');
      addMesh(costumeGroup, capsuleGeo(0.23, 0.16, tier), mats.white, [0, 0.31, 0], [0, 0, 0], [1.18, 1.0, 0.9], null);
      addMesh(costumeGroup, boxGeo(0.34, 0.44, 0.2), mats.white, [0, 0.34, 0.24], null, null, null);
      addMesh(costumeGroup, boxGeo(0.16, 0.1, 0.03), mats.accent, [0, 0.42, 0.345], null, null, noShadow);
      addMesh(costumeGroup, sphereGeo(0.20, tier), mats.white, [0, 0.72, 0.0], null, [1.0, 1.0, 1.0], null);
      addMesh(costumeGroup, sphereGeo(0.165, tier), mats.glassesLens, [0, 0.72, -0.07], null, [0.9, 0.78, 0.85], noShadow);
    }
  }

  function setCustomization(cust) {
    currentCustomization = resolveCustomization(cust);
    applyOutfitColors();
    buildOutfitExtras();
    buildHelmet();
    buildAccessories();
    buildExtraGear();
  }

  // ---------------------------------------------------------- Animationen

  function buildBasePose(t, moving, speed) {
    const p = pose;
    for (let i = 0; i < POSE_KEYS.length; i++) p[POSE_KEYS[i]] = 0;

    const amp = clamp(speed / 4.3, 0, 1.25);
    const run = clamp((speed - 4.6) / 2.0, 0, 1);
    const movingW = blend.move;
    const idleW = clamp(1 - movingW - blend.air - blend.sit - blend.rag, 0, 1);
    const sp = Math.sin(phase);
    const cp = Math.cos(phase);

    const stride = (0.56 + run * 0.24) * (moving ? Math.min(1, 0.45 + amp * 0.55) : 0) * movingW;
    const legL = sp * stride;
    const legR = -sp * stride;
    const kneeBase = 0.07;
    const kneeAmp = (0.7 + run * 0.55) * movingW;
    // Vorwärtsschwung fast gestreckt, Rückholphase gebeugt.
    const kneeL = moving ? -(kneeBase + Math.max(0, -Math.sin(phase - 0.25) * 0.3 + Math.max(0, cp) * 0.62) * kneeAmp) : -0.04;
    const kneeR = moving ? -(kneeBase + Math.max(0, Math.sin(phase - 0.25) * 0.3 + Math.max(0, -cp) * 0.62) * kneeAmp) : -0.04;

    const breath = Math.sin(t * 1.7);
    const sway = Math.sin(t * 0.85);

    // Torso
    p.torsoX = 0.045 + run * 0.10 * movingW + 0.025 * movingW + breath * 0.012 * idleW;
    p.torsoY = sp * 0.085 * movingW;
    p.torsoZ = sway * 0.028 * idleW + cp * 0.022 * movingW;
    p.headX = -0.035 - run * 0.05 * movingW - breath * 0.012 * idleW;
    p.headY = -sp * 0.05 * movingW + Math.sin(t * 0.52) * 0.09 * idleW;
    p.headZ = -p.torsoZ * 0.5 + breath * 0.012 * idleW;

    // Arme: Gegenschwung zu den Beinen
    p.lShX = 0.05 - sp * stride * (0.95 + run * 0.2) + breath * 0.012 * idleW;
    p.rShX = 0.05 + sp * stride * (0.95 + run * 0.2) + breath * 0.012 * idleW;
    p.lShZ = -0.095 - run * 0.04 * movingW + sway * 0.02 * idleW;
    p.rShZ = 0.095 + run * 0.04 * movingW + sway * 0.02 * idleW;
    p.lShY = 0.02;
    p.rShY = -0.02;
    p.lElX = 0.24 + run * 0.72 * movingW + Math.max(0, -sp) * 0.28 * movingW + breath * 0.02 * idleW;
    p.rElX = 0.24 + run * 0.72 * movingW + Math.max(0, sp) * 0.28 * movingW + breath * 0.02 * idleW;
    p.lElZ = -0.05;
    p.rElZ = 0.05;

    // Hüften & Beine
    p.lHipX = legL + 0.025;
    p.rHipX = legR + 0.025;
    p.lHipZ = -0.032 + sway * 0.015 * idleW;
    p.rHipZ = 0.032 + sway * 0.015 * idleW;
    p.lHipY = -0.10;
    p.rHipY = 0.10;
    p.lKneeX = kneeL - Math.max(0, -sway) * 0.06 * idleW;
    p.rKneeX = kneeR - Math.max(0, sway) * 0.06 * idleW;
    // Füße gleichen den Kniewinkel teilweise aus, damit die Stiefel flach wirken.
    p.lFootX = -(p.lHipX + p.lKneeX) * 0.62 + (moving ? 0.05 : 0);
    p.rFootX = -(p.rHipX + p.rKneeX) * 0.62 + (moving ? 0.05 : 0);
    return p;
  }

  function buildAirPose(out) {
    for (let i = 0; i < POSE_KEYS.length; i++) out[POSE_KEYS[i]] = 0;
    out.torsoX = 0.14;
    out.headX = -0.10;
    out.headZ = 0.02;
    out.lShX = 0.35;
    out.rShX = 0.35;
    out.lShZ = -0.62;
    out.rShZ = 0.62;
    out.lElX = 0.62;
    out.rElX = 0.62;
    out.lElZ = -0.15;
    out.rElZ = 0.15;
    out.lHipX = 0.58;
    out.rHipX = 0.16;
    out.lHipZ = -0.08;
    out.rHipZ = 0.08;
    out.lKneeX = -1.02;
    out.rKneeX = -0.62;
    out.lFootX = 0.25;
    out.rFootX = 0.18;
    return out;
  }

  function buildSitPose(out, vehicleType) {
    const cfg = SIT_CONFIG[vehicleType] || SIT_CONFIG.forklift;
    for (let i = 0; i < POSE_KEYS.length; i++) out[POSE_KEYS[i]] = 0;
    out.torsoX = cfg.lean;
    out.headX = 0.015;
    out.lShX = cfg.armX;
    out.rShX = cfg.armX;
    out.lShZ = cfg.armZ;
    out.rShZ = -cfg.armZ;
    out.lElX = cfg.elbow;
    out.rElX = cfg.elbow;
    out.lElZ = -0.12;
    out.rElZ = 0.12;
    out.lHaX = 0.2;
    out.rHaX = 0.2;
    out.lHipX = cfg.hip;
    out.rHipX = cfg.hip;
    out.lHipZ = -0.14;
    out.rHipZ = 0.14;
    out.lKneeX = cfg.knee;
    out.rKneeX = cfg.knee;
    out.lFootX = 0.06;
    out.rFootX = 0.06;
    return { pose: out, pivotY: cfg.pivotY };
  }

  function buildRidePose() {
    const base = copyPose(pose);
    base.lShX = 0.18;
    base.rShX = 0.18;
    base.lShZ = -0.95 - Math.sin(timeInternal * 3.1 + seed) * 0.08;
    base.rShZ = 0.95 + Math.sin(timeInternal * 3.1 + seed) * 0.08;
    base.lElX = 0.38;
    base.rElX = 0.38;
    base.lElZ = -0.18;
    base.rElZ = 0.18;
    base.lHipX = 0.14;
    base.rHipX = 0.14;
    base.lKneeX = -0.28;
    base.rKneeX = -0.28;
    base.lFootX = 0.12;
    base.rFootX = 0.12;
    base.torsoX = 0.06;
    base.torsoZ += Math.sin(timeInternal * 3.1 + seed) * 0.045;
    return base;
  }

  function buildCarryOverlay(mode) {
    const o = copyPose(pose);
    if (mode === 'drag') {
      o.torsoX = 0.34;
      o.torsoY *= 0.3;
      o.torsoZ *= 0.2;
      o.headX = -0.16;
      o.lShX = 0.62;
      o.rShX = 0.62;
      o.lShZ = -0.2;
      o.rShZ = 0.2;
      o.lElX = 0.16;
      o.rElX = 0.16;
      o.lElZ = -0.08;
      o.rElZ = 0.08;
      o.lHaX = -0.35;
      o.rHaX = -0.35;
      o.lKneeX -= 0.22;
      o.rKneeX -= 0.14;
      o.lHipX += 0.12;
      o.rHipX += 0.06;
    } else {
      const pair = mode === 'pair';
      o.torsoX = Math.max(-0.02, o.torsoX - 0.045);
      o.headX += 0.05;
      o.lShX = pair ? 1.13 : 1.03;
      o.rShX = pair ? 1.13 : 1.03;
      o.lShZ = pair ? -0.15 : -0.11;
      o.rShZ = pair ? 0.15 : 0.11;
      o.lElX = pair ? 0.30 : 0.42;
      o.rElX = pair ? 0.30 : 0.42;
      o.lElZ = pair ? -0.10 : -0.06;
      o.rElZ = pair ? 0.10 : 0.06;
      o.lHaX = 0.25;
      o.rHaX = 0.25;
      if (blend.move > 0.2) {
        o.lShX += Math.sin(phase * 2) * 0.018 * blend.move;
        o.rShX += Math.sin(phase * 2) * 0.018 * blend.move;
      }
    }
    return o;
  }

  function buildPushOverlay() {
    const o = copyPose(pose);
    o.torsoX = 0.31;
    o.headX = -0.17;
    o.lShX = 1.24;
    o.rShX = 1.24;
    o.lShZ = -0.07;
    o.rShZ = 0.07;
    o.lElX = 0.12;
    o.rElX = 0.12;
    o.lElZ = -0.04;
    o.rElZ = 0.04;
    o.lHaX = -0.4;
    o.rHaX = -0.4;
    return o;
  }

  function buildEmoteOverlay(emote) {
    const o = copyPose(pose);
    const t = timeInternal;
    if (emote === 'wave') {
      o.rShX = 0.12;
      o.rShZ = 2.42;
      o.rShY = -0.1;
      o.rElX = 0.12;
      o.rElZ = 0.35 + Math.sin(t * 9.5) * 0.5;
      o.rHaZ = Math.sin(t * 9.5 + 0.4) * 0.25;
      o.lShX = 0.08;
      o.lShZ = -0.12;
      o.torsoZ -= 0.055;
      o.torsoY += 0.08;
      o.headY = 0.14 + Math.sin(t * 1.6) * 0.04;
      o.headZ = 0.05;
      o.lHipZ -= 0.02;
    } else if (emote === 'dance') {
      const s = Math.sin(t * 6.4 + seed * 0.2);
      const s2 = Math.sin(t * 3.2 + seed * 0.2);
      o.torsoX = 0.05;
      o.torsoY = s2 * 0.36;
      o.torsoZ = s * 0.15;
      o.headX = -0.04;
      o.headY = -s2 * 0.25;
      o.headZ = s * 0.13;
      o.lShX = 0.55 + s * 0.5;
      o.rShX = 0.55 - s * 0.5;
      o.lShZ = -1.38 - s * 0.45;
      o.rShZ = 1.38 - s * 0.45;
      o.lElX = 0.55 + s * 0.45;
      o.rElX = 0.55 - s * 0.45;
      o.lElZ = -0.2;
      o.rElZ = 0.2;
      o.lHipX = 0.18 + s * 0.2;
      o.rHipX = 0.18 - s * 0.2;
      o.lKneeX = -0.34 - Math.max(0, s) * 0.28;
      o.rKneeX = -0.34 - Math.max(0, -s) * 0.28;
      o.lFootX = 0.08;
      o.rFootX = 0.08;
    } else if (emote === 'laugh') {
      const s = Math.sin(t * 13.0 + seed * 0.3);
      o.torsoX = -0.10 + s * 0.05;
      o.torsoZ = Math.sin(t * 6.5) * 0.03;
      o.headX = -0.20 - s * 0.055;
      o.headZ = Math.sin(t * 6.5) * 0.04;
      o.rShX = 0.46 + s * 0.025;
      o.rShZ = -0.34;
      o.rShY = 0.3;
      o.rElX = 1.72;
      o.rElZ = -0.52;
      o.rHaX = 0.3;
      o.lShX = 0.1;
      o.lShZ = -0.16;
      o.lElX = 0.4;
      o.lKneeX -= 0.12;
      o.rKneeX -= 0.12;
      o.lHipX += 0.07;
      o.rHipX += 0.07;
    } else if (emote === 'facepalm') {
      o.torsoX = 0.10;
      o.torsoY = 0.06;
      o.headX = 0.29;
      o.headY = -0.10 + Math.sin(t * 2.2) * 0.13;
      o.headZ = -0.06;
      o.rShX = 1.30;
      o.rShZ = 0.50;
      o.rShY = -0.35;
      o.rElX = 2.02;
      o.rElZ = -0.36;
      o.rHaX = 0.25;
      o.lShX = 0.08;
      o.lShZ = -0.34;
      o.lElX = 0.55;
      o.lHipZ -= 0.02;
    } else if (emote === 'dance_robot') {
      const s = Math.sin(t * 5.2); const step = Math.sign(Math.sin(t * 2.6));
      o.torsoY = step * 0.3; o.torsoX = 0.03;
      o.headY = -step * 0.35; o.headZ = 0.05 * step;
      o.lShX = 0.9; o.lShZ = -1.05 + 0.35 * step; o.lElX = 1.45; o.lElZ = -0.5;
      o.rShX = 0.9; o.rShZ = 1.05 - 0.35 * step; o.rElX = 1.45; o.rElZ = 0.5;
      o.lHipX = 0.04; o.rHipX = 0.04; o.lKneeX = -0.08; o.rKneeX = -0.08;
      void s;
    } else if (emote === 'dance_floss') {
      const s = Math.sin(t * 7.0 + seed * 0.2); const s2 = Math.sin(t * 7.0 + Math.PI + seed * 0.2);
      o.torsoY = s * 0.34; o.torsoZ = -s * 0.12; o.headY = -s * 0.2;
      o.lShX = 0.1; o.lShZ = -1.45 - s * 0.95; o.lElX = 0.1; o.lElZ = 0.2;
      o.rShX = 0.1; o.rShZ = 1.45 - s * 0.95; o.rElX = 0.1; o.rElZ = -0.2;
      o.lHipX = -0.2 * s2; o.rHipX = 0.2 * s2; o.lKneeX = -0.25; o.rKneeX = -0.25;
    } else if (emote === 'dance_moonwalk') {
      const s = Math.sin(t * 6.0); const s2 = Math.cos(t * 6.0);
      o.torsoX = 0.12; o.torsoY = s * 0.22; o.headX = -0.1;
      o.lShX = 0.7 + s * 0.25; o.rShX = 0.7 - s * 0.25;
      o.lShZ = -0.4 - s * 0.3; o.rShZ = 0.4 - s * 0.3;
      o.lElX = 1.1; o.rElX = 1.1;
      o.lHipX = 0.45 * Math.max(0, s2); o.lKneeX = -0.75 * Math.max(0, s2);
      o.rHipX = 0.4 * Math.max(0, -s2); o.rKneeX = -0.7 * Math.max(0, -s2);
      o.lFootX = 0.3 * s; o.rFootX = -0.3 * s;
    } else if (emote === 'dance_chicken') {
      const f = Math.sin(t * 11.0); const bob2 = Math.sin(t * 5.5);
      o.torsoY = bob2 * 0.2; o.torsoX = 0.18; o.headX = 0.2 + Math.sin(t * 5.5) * 0.16;
      o.lShX = 0.35; o.lShZ = -0.65 - f * 0.4; o.lElX = 1.7; o.lElZ = 0.2;
      o.rShX = 0.35; o.rShZ = 0.65 + f * 0.4; o.rElX = 1.7; o.rElZ = -0.2;
      o.lHipX = 0.2; o.rHipX = 0.2; o.lKneeX = -0.45 - Math.max(0, bob2) * 0.25; o.rKneeX = -0.45 - Math.max(0, -bob2) * 0.25;
    } else if (emote === 'dance_confetti') {
      const s = Math.sin(t * 8.0); const hop = Math.abs(Math.sin(t * 4.0));
      o.torsoX = 0.04; o.torsoY = s * 0.3; o.torsoZ = s * 0.08;
      o.lShX = 0.2; o.lShZ = -2.4 + s * 0.35; o.rShX = 0.2; o.rShZ = 2.4 + s * 0.35;
      o.lElX = 0.3; o.rElX = 0.3;
      o.lHipX = 0.25 * hop; o.rHipX = 0.25 * hop; o.lKneeX = -0.4 * hop; o.rKneeX = -0.4 * hop;
      o.headX = -0.15;
    } else if (emote === 'emote_salute') {
      o.torsoX = -0.03; o.headX = -0.05;
      o.rShX = 0.55; o.rShZ = 0.85; o.rShY = -0.5; o.rElX = 2.25; o.rElZ = -0.1; o.rHaX = 0.5;
      o.lShX = 0.05; o.lShZ = -0.08;
    } else if (emote === 'emote_clap') {
      const c2 = Math.abs(Math.sin(t * 10.0));
      o.torsoX = 0.04; o.headX = -0.04;
      o.lShX = 0.95; o.rShX = 0.95; o.lShZ = -0.28 - c2 * 0.16; o.rShZ = 0.28 + c2 * 0.16;
      o.lElX = 1.05; o.rElX = 1.05;
    } else if (emote === 'emote_flex') {
      const f = Math.sin(t * 4.0) * 0.06;
      o.torsoX = -0.06; o.torsoY = 0.1;
      for (const [a, b] of [['lShX', 'rShX'], ['lShZ', 'rShZ'], ['lElX', 'rElX'], ['rShY', 'lShY']]) void a, void b;
      o.lShX = 0.1; o.rShX = 0.1; o.lShZ = -1.75 - f; o.rShZ = 1.75 + f; o.rShY = -0.55; o.lShY = 0.55;
      o.lElX = 1.9; o.rElX = 1.9; o.lElZ = -0.4; o.rElZ = 0.4;
      o.headX = -0.12;
    } else if (emote === 'emote_spin') {
      const k = (t * 0.9) % 1; const air = Math.sin(Math.min(1, k * 2.2) * Math.PI);
      o.torsoY = k * Math.PI * 2;
      o.lShX = 0.1; o.rShX = 0.1; o.lShZ = -1.2 * air - 0.15; o.rShZ = 1.2 * air + 0.15;
      o.lHipX = 0.35 * air; o.rHipX = 0.35 * air; o.lKneeX = -0.6 * air; o.rKneeX = -0.6 * air;
    } else if (emote === 'emote_think') {
      o.torsoX = 0.05; o.torsoY = -0.1; o.headX = -0.1; o.headY = 0.22 + Math.sin(t * 1.8) * 0.06;
      o.rShX = 0.85; o.rShZ = 0.2; o.rElX = 1.95; o.rElZ = -0.3; o.rHaX = 0.6;
      o.lShX = 0.2; o.lShZ = -0.35; o.lElX = 1.6;
    } else if (emote === 'emote_sleep') {
      const b = Math.sin(t * 1.5);
      o.torsoX = -0.08 + b * 0.04; o.torsoZ = b * 0.03; o.headX = 0.26; o.headZ = 0.1 * b;
      o.rShX = 0.45; o.rShZ = -0.45; o.rShY = 0.4; o.rElX = 2.35; o.rElZ = -0.55; o.rHaX = 0.3;
      o.lShX = 0.05; o.lShZ = -0.1;
    }
    return o;
  }

  function buildActionOverlay(act) {
    const o = copyPose(pose);
    const p = clamp(act.t / act.dur, 0, 1);
    const arc = Math.sin(p * Math.PI);
    if (act.name === 'throw') {
      const e = easeInOut(p);
      o.rShX = 2.65 + (0.55 - 2.65) * e;
      o.rShZ = 0.16;
      o.rShY = -0.08;
      o.rElX = 1.35 + (0.12 - 1.35) * e;
      o.rElZ = 0.05;
      o.rHaX = -0.3 * (1 - e);
      o.lShX = -0.25 + 0.8 * e;
      o.lShZ = -0.2;
      o.lElX = 0.55;
      o.torsoY = 0.3 - 0.6 * e;
      o.torsoX = 0.08 + 0.06 * arc;
      o.headX = -0.08;
      o.headY = -o.torsoY * 0.5;
    } else if (act.name === 'shove') {
      o.torsoX = 0.10 + 0.24 * arc;
      o.headX = -0.12;
      o.lShX = 0.9 + 0.48 * arc;
      o.rShX = 0.9 + 0.48 * arc;
      o.lShZ = -0.08;
      o.rShZ = 0.08;
      o.lElX = 0.55 - 0.42 * arc;
      o.rElX = 0.55 - 0.42 * arc;
      o.lHaX = -0.3 * arc;
      o.rHaX = -0.3 * arc;
      o.lHipX += 0.18 * arc;
      o.rHipX -= 0.12 * arc;
      o.lKneeX -= 0.2 * arc;
      o.rKneeX -= 0.08 * arc;
    } else if (act.name === 'grab') {
      o.lShX = 0.3 + 0.85 * arc;
      o.rShX = 0.3 + 0.85 * arc;
      o.lShZ = -0.14;
      o.rShZ = 0.14;
      o.lElX = 0.5 - 0.25 * arc;
      o.rElX = 0.5 - 0.25 * arc;
      o.torsoX = 0.07 + 0.12 * arc;
      o.headX = -0.05 + 0.12 * arc;
    } else if (act.name === 'hit') {
      o.torsoX = -0.24 * arc;
      o.torsoZ = 0.12 * arc;
      o.headX = -0.2 * arc;
      o.headZ = 0.12 * arc;
      o.lShX = 0.25 * arc;
      o.rShX = 0.25 * arc;
      o.lShZ = -0.45 * arc - 0.09;
      o.rShZ = 0.45 * arc + 0.09;
      o.lElX = 0.55 * arc + 0.24;
      o.rElX = 0.55 * arc + 0.24;
    }
    // 'land' wird separat über Pivot-Höhe und Knie behandelt
    return { pose: o, weight: Math.min(1, arc * 1.65) };
  }

  function buildRagdollPose(out) {
    const t = timeInternal + seed;
    for (let i = 0; i < POSE_KEYS.length; i++) out[POSE_KEYS[i]] = 0;
    out.torsoX = 0.16 + Math.sin(t * 2.1) * 0.08;
    out.torsoY = Math.sin(t * 1.3) * 0.1;
    out.torsoZ = Math.sin(t * 1.7) * 0.12;
    out.headX = -0.28 + Math.sin(t * 2.6) * 0.08;
    out.headY = 0.22;
    out.headZ = Math.sin(t * 2.0) * 0.24;
    out.lShX = 0.62 + Math.sin(t * 3.1) * 0.22;
    out.rShX = -0.32 + Math.sin(t * 2.7 + 1.0) * 0.22;
    out.lShZ = -1.25 - Math.sin(t * 2.3) * 0.18;
    out.rShZ = 1.32 + Math.sin(t * 2.2 + 0.6) * 0.18;
    out.lShY = 0.2;
    out.rShY = -0.25;
    out.lElX = 0.55 + Math.sin(t * 4.1) * 0.22;
    out.rElX = 0.7 + Math.sin(t * 3.7 + 0.8) * 0.22;
    out.lElZ = -0.32;
    out.rElZ = 0.38;
    out.lHaX = 0.3;
    out.rHaX = -0.3;
    out.lHipX = 0.46 + Math.sin(t * 2.6) * 0.16;
    out.rHipX = -0.22 + Math.sin(t * 2.2 + 1.2) * 0.16;
    out.lHipZ = -0.44;
    out.rHipZ = 0.38;
    out.lHipY = -0.18;
    out.rHipY = 0.2;
    out.lKneeX = -0.78 + Math.sin(t * 3.4) * 0.18;
    out.rKneeX = -0.36 + Math.sin(t * 3.0 + 0.5) * 0.18;
    out.lFootX = 0.3;
    out.rFootX = 0.2;
    return out;
  }

  function update(dt, time, anim) {
    const delta = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    const t = Number.isFinite(time) ? time : (timeInternal += delta);
    timeInternal = t;
    const a = anim && typeof anim === 'object' ? anim : {};

    const x = Number.isFinite(a.x) ? a.x : 0;
    const y = Number.isFinite(a.y) ? a.y : 0;
    const z = Number.isFinite(a.z) ? a.z : 0;
    const targetYaw = Number.isFinite(a.yaw) ? a.yaw : 0;
    const speed = Math.max(0, Number.isFinite(a.speed) ? a.speed : 0);
    const grounded = a.grounded !== false;
    const ragdoll = !!a.ragdoll;
    const vehicle = a.vehicle && SIT_CONFIG[a.vehicle] ? a.vehicle : null;
    const riding = !!a.ridingCart;
    const carrying = a.carrying === 'single' || a.carrying === 'pair' || a.carrying === 'drag' ? a.carrying : null;
    const pushing = !!a.pushing && !vehicle;
    let emote = a.emote || null;
    if (emote === 'dance') {
      const d = currentCustomization.dance;
      if (d && d !== 'dance_none') emote = d;
    } else if (emote === 'emote') {
      const e = currentCustomization.emote;
      if (e && e !== 'emote_none') emote = e;
    }

    // Letzte gültige Zustände merken, damit Ein-/Ausblendungen ohne Sprung funktionieren.
    if (vehicle) lastVehicle = vehicle;
    if (carrying) lastCarryMode = carrying === 'drag' ? 'drag' : carrying;
    if (emote) lastEmote = emote;

    // ---- Blends glätten
    const moving = speed > 0.15 && grounded && !vehicle && !riding && !ragdoll;
    blend.move = damp(blend.move, moving ? 1 : 0, 12, delta);
    blend.run = damp(blend.run, speed > 4.7 && moving ? 1 : 0, 9, delta);
    blend.air = damp(blend.air, !grounded && !vehicle && !riding && !ragdoll ? 1 : 0, 12, delta);
    blend.sit = damp(blend.sit, vehicle ? 1 : 0, 11, delta);
    blend.ride = damp(blend.ride, riding && !vehicle ? 1 : 0, 11, delta);
    blend.carry = damp(blend.carry, carrying === 'single' || carrying === 'pair' ? 1 : 0, 13, delta);
    blend.drag = damp(blend.drag, carrying === 'drag' ? 1 : 0, 13, delta);
    blend.push = damp(blend.push, pushing && !carrying ? 1 : 0, 12, delta);
    blend.emote = damp(blend.emote, emote && !vehicle && !ragdoll ? 1 : 0, 10, delta);
    blend.rag = damp(blend.rag, ragdoll ? 1 : 0, ragdoll ? 16 : 7.5, delta);
    if (blend.rag < 0.002 && !ragdoll) blend.rag = 0;
    blend.getUp = damp(blend.getUp, !ragdoll && blend.rag > 0.04 ? 1 : 0, 9, delta);

    if (moving) phase += delta * (3.5 + speed * 1.02);
    else phase += delta * 0.0;

    // ---- Yaw glätten (kürzester Winkel)
    currentYaw += angleDelta(currentYaw, targetYaw) * (1 - Math.exp(-(isLocal ? 22 : 16) * delta));

    // ---- Ragdoll-Quaternion
    if (ragdoll && a.ragQ) {
      const q = a.ragQ;
      _qTarget.set(Number(q.x) || 0, Number(q.y) || 0, Number(q.z) || 0, Number.isFinite(q.w) ? q.w : 1).normalize();
      ragQuat.slerp(_qTarget, 1 - Math.exp(-22 * delta));
    } else if (ragQuat.lengthSq() < 0.5) {
      ragQuat.identity();
    }

    // ---- Aktions-Timer
    let actionWeight = 0;
    if (action) {
      action.t += delta;
      if (action.t >= action.dur) action = null;
    }

    // ---- Aufrechte Pose aufbauen
    buildBasePose(t, moving, speed);
    let bob = moving ? Math.abs(Math.sin(phase)) * (0.03 + blend.run * 0.03) * blend.move : Math.sin(t * 1.7) * 0.006 * (1 - blend.sit);
    let extraCrouch = 0;

    // In der Luft
    if (blend.air > 0.001) {
      buildAirPose(target);
      blendPose(pose, target, blend.air);
    }
    // Sitzen / Fahrzeug
    let sitPivotY = 0.9;
    if (blend.sit > 0.001) {
      const sitData = buildSitPose(target, vehicle || lastVehicle || 'forklift');
      sitPivotY = sitData.pivotY;
      blendPose(pose, sitData.pose, blend.sit);
      bob *= 1 - blend.sit;
    }
    // Auf Wagen stehen
    if (blend.ride > 0.001) {
      const ride = buildRidePose();
      blendPose(pose, ride, blend.ride);
    }
    // Tragen (Teil-Overlay)
    if (blend.carry > 0.001) {
      const mode = carrying === 'pair' || carrying === 'single' ? carrying : (lastCarryMode === 'pair' ? 'pair' : 'single');
      const carry = buildCarryOverlay(mode);
      blendPose(pose, carry, blend.carry);
    }
    // Schleppen (Teil-Overlay)
    if (blend.drag > 0.001) {
      const drag = buildCarryOverlay('drag');
      blendPose(pose, drag, blend.drag);
    }
    // Schieben (Teil-Overlay)
    if (blend.push > 0.001) {
      const push = buildPushOverlay();
      blendPose(pose, push, blend.push);
    }
    // Emote (Teil-Overlay, nur wenn nicht getragen/geschoben)
    if (blend.emote > 0.001 && lastEmote && blend.carry < 0.5 && blend.drag < 0.5 && blend.push < 0.5) {
      const em = buildEmoteOverlay(lastEmote);
      if (lastEmote === 'dance' || String(lastEmote).startsWith('dance_')) bob += Math.abs(Math.sin(t * 6.4 + seed * 0.2)) * 0.055;
      blendPose(pose, em, blend.emote);
    }
    // Einmal-Aktion
    if (action) {
      if (action.name === 'land') {
        const p = clamp(action.t / action.dur, 0, 1);
        const arc = Math.sin(p * Math.PI);
        extraCrouch += 0.115 * arc;
        pose.lHipX += 0.34 * arc;
        pose.rHipX += 0.34 * arc;
        pose.lKneeX -= 0.62 * arc;
        pose.rKneeX -= 0.62 * arc;
        pose.lFootX += 0.25 * arc;
        pose.rFootX += 0.25 * arc;
        pose.torsoX += 0.2 * arc;
        pose.headX -= 0.08 * arc;
        pose.lShX -= 0.25 * arc;
        pose.rShX -= 0.25 * arc;
        pose.lShZ -= 0.22 * arc;
        pose.rShZ += 0.22 * arc;
      } else {
        const res = buildActionOverlay(action);
        blendPose(pose, res.pose, res.weight * (action.name === 'throw' ? 0.92 : 0.88));
        actionWeight = res.weight;
      }
    }
    // Aufsteh-Übergang nach Ragdoll
    if (blend.getUp > 0.01 && !ragdoll) {
      const k = blend.getUp * blend.rag;
      extraCrouch += 0.22 * k;
      pose.lHipX += 0.55 * k;
      pose.rHipX += 0.45 * k;
      pose.lKneeX -= 0.95 * k;
      pose.rKneeX -= 0.8 * k;
      pose.torsoX += 0.32 * k;
      pose.headX -= 0.12 * k;
      pose.lShX += 0.35 * k;
      pose.rShX += 0.35 * k;
    }

    // ---- Ragdoll-Overlay
    let finalPivotY;
    let groupY;
    if (blend.rag > 0.001) {
      buildRagdollPose(target);
      // Während des Aufstehens die Zielpose leicht in Richtung Normalpose ziehen
      blendPose(pose, target, blend.rag);
    }

    // Beckenhöhe: im Sitzen die Sitzhöhe, beim Aufstehen sanft zurück auf 0,9 m.
    const uprightPivotY = 0.9 + (sitPivotY - 0.9) * blend.sit + bob - extraCrouch;
    finalPivotY = uprightPivotY + (0.9 - uprightPivotY) * blend.rag;
    groupY = y - 0.9 * blend.rag;

    // ---- Posen auf Gelenke anwenden
    torso.rotation.set(pose.torsoX, pose.torsoY, pose.torsoZ);
    headGroup.rotation.set(pose.headX, pose.headY, pose.headZ);
    armL.shoulder.rotation.set(pose.lShX, pose.lShY, pose.lShZ);
    armL.elbow.rotation.set(pose.lElX, pose.lElY, pose.lElZ);
    armL.handGroup.rotation.set(pose.lHaX, 0, pose.lHaZ);
    armR.shoulder.rotation.set(pose.rShX, pose.rShY, pose.rShZ);
    armR.elbow.rotation.set(pose.rElX, pose.rElY, pose.rElZ);
    armR.handGroup.rotation.set(pose.rHaX, 0, pose.rHaZ);
    legL.hip.rotation.set(pose.lHipX, pose.lHipY, pose.lHipZ);
    legL.knee.rotation.x = pose.lKneeX;
    legL.knee.rotation.z = 0;
    legL.knee.rotation.y = 0;
    legR.hip.rotation.set(pose.rHipX, pose.rHipY, pose.rHipZ);
    legR.knee.rotation.x = pose.rKneeX;
    legR.knee.rotation.z = 0;
    legR.knee.rotation.y = 0;
    // Fußrotation um das Sprunggelenk (Stiefel, Schaft und Zehenkappe drehen gemeinsam).
    legL.foot.rotation.x = pose.lFootX;
    legR.foot.rotation.x = pose.rFootX;

    // ---- Pivot & Gruppe positionieren
    pivot.position.set(0, finalPivotY, 0);
    pivot.quaternion.copy(IDENTITY_Q).slerp(ragQuat, blend.rag);
    group.position.set(x, groupY, z);
    group.rotation.set(0, currentYaw * (1 - blend.rag), 0);

    void actionWeight;
  }

  function trigger(name) {
    if (!ACTION_DURATIONS[name]) return false;
    action = { name, t: 0, dur: ACTION_DURATIONS[name] };
    return true;
  }

  function dispose() {
    clearGroup(outfitExtras);
    clearGroup(armExtraL);
    clearGroup(armExtraR);
    clearGroup(helmetGroup);
    clearGroup(headAccGroup);
    clearGroup(torsoAccGroup);
    clearGroup(duckGroup);
    clearGroup(vestGroup); clearGroup(costumeGroup); clearGroup(backpackGroup); clearGroup(hatGroup); clearGroup(glassesGroup);
    for (const m of materialList) m.dispose();
    group.removeFromParent();
  }

  // Startwerte
  pivot.position.y = 0.9;
  group.rotation.set(0, 0, 0);
  setCustomization(customization);

  return { group, setCustomization, update, trigger, dispose };
}
