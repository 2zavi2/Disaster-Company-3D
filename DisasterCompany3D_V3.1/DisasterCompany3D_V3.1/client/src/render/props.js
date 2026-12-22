// Disaster Company 3D – prozedurale Darstellung aller dynamischen Physik-Objekte.
// Alle Modelle, Texturen und Materialien sind original und werden zur Laufzeit erzeugt.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PROP_DEFS, propHalfExtents, COLORS } from '../../../shared/catalog.js';
import { createTextures } from './textures.js';

// ---------------------------------------------------------------- Texturen / Caches

let TEX = null;
function getTex() {
  if (TEX === null) {
    try { TEX = createTextures() || {}; } catch { TEX = {}; }
  }
  return TEX;
}

const GEO = new Map();
const MATS = new Map();
const RAD = Math.PI / 180;
const r3 = (n) => Math.round(n * 1000) / 1000;

let UNIT_BOX = null;
function unitBox() {
  if (!UNIT_BOX) UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
  return UNIT_BOX;
}
let PLANE_GEO = null;
function planeGeo() {
  if (!PLANE_GEO) PLANE_GEO = new THREE.PlaneGeometry(1, 1);
  return PLANE_GEO;
}

function roundedGeo(w, h, d, radius = 0.035, seg = 2) {
  const m = Math.min(w, h, d);
  const rr = Math.max(0.004, Math.min(radius, m * 0.45));
  const key = `rb|${r3(w)}|${r3(h)}|${r3(d)}|${r3(rr)}|${seg}`;
  let g = GEO.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, seg, rr);
    GEO.set(key, g);
  }
  return g;
}

function cylGeo(rTop, rBottom, h, seg = 16, open = false) {
  const key = `cy|${r3(rTop)}|${r3(rBottom)}|${r3(h)}|${seg}|${open ? 1 : 0}`;
  let g = GEO.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open);
    GEO.set(key, g);
  }
  return g;
}

function torusGeo(radius, tube, radialSeg = 8, tubularSeg = 20) {
  const key = `to|${r3(radius)}|${r3(tube)}|${radialSeg}|${tubularSeg}`;
  let g = GEO.get(key);
  if (!g) {
    g = new THREE.TorusGeometry(radius, tube, radialSeg, tubularSeg);
    GEO.set(key, g);
  }
  return g;
}

function M(key, make) {
  let m = MATS.get(key);
  if (!m) {
    m = make();
    MATS.set(key, m);
  }
  return m;
}

function P(color, rough = 0.78, metal = 0.02, extra = null) {
  const ek = extra ? JSON.stringify(extra) : '';
  return M(`p|${color}|${rough}|${metal}|${ek}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) }));
}

function matMetal(color = '#9aa6b2', rough = 0.38, metal = 0.78) {
  return M(`metal|${color}|${rough}|${metal}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
}

function matCardboard(style = 'mid') {
  const tint = getTex().cardboard
    ? ({ mid: '#f8ecdd', light: '#fff6ea', dark: '#e6c8a8', fragile: '#fff9f2' }[style] || '#f8ecdd')
    : ({ mid: '#c9975f', light: '#d9a971', dark: '#b98652', fragile: '#e6d2b8' }[style] || '#c9975f');
  return M(`card|${style}`, () => new THREE.MeshStandardMaterial({ map: getTex().cardboard || null, color: tint, roughness: 0.9, metalness: 0 }));
}

function matCardTint(hex) {
  const base = new THREE.Color(hex || '#e94b4b').lerp(new THREE.Color('#ffffff'), 0.18);
  const col = '#' + base.getHexString();
  return M(`cardtint|${hex}`, () => new THREE.MeshStandardMaterial({ map: getTex().cardboard || null, color: getTex().cardboard ? col : '#a56b55', roughness: 0.86, metalness: 0 }));
}

function matWood(style = 'light') {
  const tint = getTex().wood
    ? ({ light: '#fff8ee', mid: '#ecd7ba', dark: '#c9a47a' }[style] || '#ecd7ba')
    : ({ light: '#d9b485', mid: '#bd9563', dark: '#8f6a43' }[style] || '#bd9563');
  return M(`wood|${style}`, () => new THREE.MeshStandardMaterial({ map: getTex().wood || null, color: tint, roughness: 0.84, metalness: 0 }));
}

function matHazard() {
  return M('hazard', () => new THREE.MeshStandardMaterial({
    map: getTex().hazard || null,
    color: getTex().hazard ? '#ffffff' : '#eab308',
    roughness: 0.62,
    metalness: 0.05,
  }));
}

function matTape(color = '#d7b47b', rough = 0.5) {
  return P(color, rough, 0.0);
}

function matFabric(color, rough = 0.96) {
  return M(`fab|${color}|${rough}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }));
}

// ---------------------------------------------------------------- Label-Texturen

function drawBarcode(g, x, y, w, h, seed = 1) {
  g.fillStyle = '#1f2937';
  let cx = x;
  let i = 0;
  while (cx < x + w - 2) {
    const bw = 1 + ((i * 7 + seed * 5) % 3);
    g.fillRect(cx, y, Math.min(bw, x + w - cx), h);
    cx += bw + 1 + ((i + seed) % 2);
    i++;
  }
}

function labelMaterial(kind, text = '', colorHex = '#2563eb') {
  const key = `label|${kind}|${text}|${colorHex}`;
  return M(key, () => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#f6f0e2'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#c9bfa8'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 124);
    if (kind === 'color' || kind === 'sort') {
      g.fillStyle = colorHex; g.fillRect(6, 6, 116, 38);
      g.fillStyle = '#ffffff'; g.font = 'bold 24px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((text || 'PAKET').toUpperCase().slice(0, 7), 64, 26);
      g.fillStyle = '#1f2937'; g.font = 'bold 17px Arial, sans-serif';
      g.fillText(kind === 'sort' ? 'SORTIERUNG' : 'ZIEL', 64, 62);
      drawBarcode(g, 16, 78, 96, 28, 3);
      g.font = 'bold 10px Arial, sans-serif'; g.fillStyle = '#6b5b45';
      g.fillText('DC3D · EXPRESS', 64, 117);
    } else if (kind === 'fragile') {
      g.fillStyle = '#d64040'; g.fillRect(6, 6, 116, 34);
      g.fillStyle = '#ffffff'; g.font = 'bold 24px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('FRAGIL', 64, 24);
      // Weinglas-Symbol
      g.strokeStyle = '#b91c1c'; g.lineWidth = 5; g.beginPath();
      g.moveTo(44, 48); g.lineTo(46, 72); g.quadraticCurveTo(64, 92, 82, 72); g.lineTo(84, 48); g.stroke();
      g.beginPath(); g.moveTo(64, 82); g.lineTo(64, 102); g.moveTo(48, 102); g.lineTo(80, 102); g.stroke();
      g.fillStyle = '#7f1d1d'; g.font = 'bold 11px Arial, sans-serif';
      g.fillText('VORSICHT · NICHT WERFEN', 64, 118);
    } else if (kind === 'heavy') {
      g.fillStyle = '#f2c230'; g.fillRect(6, 6, 116, 34);
      g.fillStyle = '#1f2937'; g.font = 'bold 25px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('SCHWER', 64, 24);
      g.font = 'bold 15px Arial, sans-serif'; g.fillText('ZU ZWEIT TRAGEN', 64, 58);
      // Pfeile
      g.strokeStyle = '#1f2937'; g.lineWidth = 4;
      for (const ax of [40, 64, 88]) {
        g.beginPath(); g.moveTo(ax, 92); g.lineTo(ax, 68); g.moveTo(ax - 6, 76); g.lineTo(ax, 68); g.lineTo(ax + 6, 76); g.stroke();
      }
      g.font = 'bold 9px Arial, sans-serif'; g.fillStyle = '#4b5563'; g.fillText('DC3D LOGISTICS', 64, 116);
    } else {
      g.fillStyle = '#2b3442'; g.fillRect(6, 6, 116, 32);
      g.fillStyle = '#f8fafc'; g.font = 'bold 22px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('DC3D', 64, 23);
      g.fillStyle = '#1f2937'; g.font = 'bold 14px Arial, sans-serif';
      g.fillText(text || 'STANDARD', 64, 55);
      drawBarcode(g, 16, 72, 96, 30, 1);
      g.font = 'bold 9px Arial, sans-serif'; g.fillStyle = '#6b5b45';
      g.fillText('LOGISTIKZENTRUM · V1.0', 64, 116);
    }
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 4;
    return new THREE.MeshStandardMaterial({
      map: tx, roughness: 0.86, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
  });
}

// ---------------------------------------------------------------- Mesh-Helfer

function addBox(parent, mat, w, h, d, x = 0, y = 0, z = 0, o = {}) {
  let geo;
  if (o.round) geo = roundedGeo(w, h, d, o.r ?? 0.035, o.seg ?? 2);
  else geo = unitBox();
  const m = new THREE.Mesh(geo, mat);
  if (!o.round) m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  if (o.noShadow) m.userData.noShadow = true;
  parent.add(m);
  return m;
}

function addCyl(parent, mat, rTop, rBottom, h, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(cylGeo(rTop, rBottom, h, o.seg ?? 16, !!o.open), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  if (o.noShadow) m.userData.noShadow = true;
  parent.add(m);
  return m;
}

function addRing(parent, mat, radius, tube, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(torusGeo(radius, tube, o.radialSeg ?? 8, o.tubularSeg ?? 20), mat);
  m.position.set(x, y, z);
  m.rotation.x = o.rx ?? Math.PI / 2;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  parent.add(m);
  return m;
}

function addLabel(parent, mat, w, h, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(planeGeo(), mat);
  m.scale.set(w, h, 1);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.userData.noShadow = true;
  parent.add(m);
  return m;
}

function addSphere(parent, mat, radius, x, y, z, sx = 1, sy = 1, sz = 1, o = {}) {
  const key = `sph|${o.wide ?? 12}|${o.high ?? 8}`;
  let geo = GEO.get(key);
  if (!geo) { geo = new THREE.SphereGeometry(1, o.wide ?? 12, o.high ?? 8); GEO.set(key, geo); }
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(radius * sx, radius * sy, radius * sz);
  m.position.set(x, y, z);
  if (o.noShadow) m.userData.noShadow = true;
  parent.add(m);
  return m;
}

function hashVariant(prop) {
  const v = prop && prop.variant;
  if (Number.isFinite(+v)) return Math.abs(Math.floor(+v));
  const s = String(v ?? prop?.id ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

// Riss-Overlay für beschädigte Kartons/Kisten (wird bei health < 60 eingeblendet)
function addCracks(group, w, h, d) {
  const grp = new THREE.Group();
  const mat = P('#34200f', 0.95, 0);
  const top = h / 2 + 0.012;
  addBox(grp, mat, w * 0.30, 0.007, 0.020, -w * 0.13, top, d * 0.08, { ry: 0.55, noShadow: true });
  addBox(grp, mat, w * 0.22, 0.007, 0.017, w * 0.04, top, -d * 0.12, { ry: -0.68, noShadow: true });
  addBox(grp, mat, w * 0.18, 0.007, 0.015, -w * 0.26, top, d * 0.20, { ry: 0.18, noShadow: true });
  addBox(grp, mat, w * 0.25, 0.017, 0.007, -w * 0.16, -h * 0.04, d / 2 + 0.011, { rz: 0.72, noShadow: true });
  addBox(grp, mat, w * 0.20, 0.015, 0.007, w * 0.02, h * 0.14, d / 2 + 0.011, { rz: -0.52, noShadow: true });
  addBox(grp, mat, d * 0.22, 0.016, 0.007, w / 2 + 0.011, -h * 0.08, d * 0.05, { ry: Math.PI / 2, rz: 0.6, noShadow: true });
  grp.visible = false;
  group.add(grp);
  group.userData.damageGroup = grp;
  return grp;
}

// ---------------------------------------------------------------- Prop-Renderer

const LOD_DISTANCE = 28;
const LOD_KINDS = new Set([
  'box_small', 'box_medium', 'box_large', 'package_fragile', 'parcel_sort', 'heavy_crate',
  'pallet', 'barrel', 'office_chair', 'table', 'desk_small', 'sofa', 'cabinet',
  'cart_shopping', 'cart_transport', 'rack_unit',
  'inflatable_sofa', 'shopping_cart', 'confetti_cannon', 'trampoline', 'magnet_platform', 'giant_plush',
]);

let liveRenderers = 0;

export function createPropRenderer(scene, { quality = 'high', shadows = true } = {}) {
  liveRenderers++;
  const useLod = quality !== 'low';
  let castShadows = !!shadows && quality !== 'low';
  let lodDist = quality === 'high' ? 30 : 22;
  if (quality === 'low') lodDist = 16;
  const records = new Map();
  let disposed = false;

  function applyTransform(rec, prop, t) {
    t = t || {};
    const root = rec.root;
    root.position.set(Number(t.x) || 0, Number(t.y) || 0, Number(t.z) || 0);
    let qx = Number(t.qx) || 0, qy = Number(t.qy) || 0, qz = Number(t.qz) || 0;
    let qw = Number.isFinite(t.qw) ? Number(t.qw) : 1;
    const ql = Math.hypot(qx, qy, qz, qw);
    if (ql < 1e-6) { qx = 0; qy = 0; qz = 0; qw = 1; } else { qx /= ql; qy /= ql; qz /= ql; qw /= ql; }
    root.quaternion.set(qx, qy, qz, qw);

    const health = Number.isFinite(t.health) ? t.health : 100;
    const broken = t.broken === true || health <= 0;
    if (health !== rec.lastHealth || broken !== rec.lastBroken) {
      rec.lastHealth = health;
      rec.lastBroken = broken;
      const showCracks = !broken && health > 0 && health < 60;
      if (rec.damageGroup) rec.damageGroup.visible = showCracks;
      if (broken) root.scale.set(1.08, 0.55, 1.08);
      else root.scale.set(1, 1, 1);
    }
  }

  function addProp(prop, transform) {
    if (disposed || !prop || prop.id == null || records.has(prop.id)) return;
    const kind = PROP_DEFS[prop.kind] ? prop.kind : 'box_medium';
    const def = PROP_DEFS[kind];
    const [hx, hy, hz] = propHalfExtents(kind);
    const s = Math.min(1.6, Math.max(0.6, Number(prop.sizeScale) || 1));
    const dims = { w: hx * 2 * s, h: hy * 2 * s, d: hz * 2 * s };

    const builder = BUILDERS[kind] || buildCardbox;
    const lodKind = LOD_KINDS.has(kind) && lodDist > 0;
    const detailed = (!useLod && lodKind) ? null : builder(prop, def, dims);
    let root;
    if (lodKind) {
      const simple = (SIMPLE[kind] || simpleGeneric)(prop, def, dims);
      if (useLod) {
        const lod = new THREE.LOD();
        lod.addLevel(detailed, 0);
        lod.addLevel(simple, lodDist);
        root = lod;
      } else {
        root = simple;
      }
    } else {
      root = detailed;
    }
    root.traverse((o) => {
      if (o.isMesh) {
        const no = o.userData.noShadow === true;
        o.castShadow = castShadows && !no;
        o.receiveShadow = castShadows && !no;
      }
    });
    const rec = {
      id: prop.id, prop, kind, root,
      lod: root.isLOD ? root : null,
      damageGroup: detailed?.userData.damageGroup || null,
      lastHealth: -1, lastBroken: null,
    };
    records.set(prop.id, rec);
    scene.add(root);
    applyTransform(rec, prop, transform || {});
  }

  function updateProp(prop, transform) {
    if (disposed || !prop) return;
    const rec = records.get(prop.id);
    if (!rec) {
      addProp(prop, transform);
      return;
    }
    applyTransform(rec, prop, transform);
  }

  function removeProp(id) {
    const rec = records.get(id);
    if (!rec) return;
    scene.remove(rec.root);
    records.delete(id);
  }

  function update(dt, time, camera, env) {
    if (!camera) return;
    for (const rec of records.values()) {
      if (rec.lod) rec.lod.update(camera);
    }
  }

  function clear() {
    for (const rec of records.values()) scene.remove(rec.root);
    records.clear();
  }

  function setQuality(cfg = {}) {
    if (disposed) return;
    const q = cfg.quality || quality;
    castShadows = !!cfg.shadows && q !== 'low';
    const md = Number.isFinite(cfg.modelDetail) ? cfg.modelDetail : 2;
    lodDist = q === 'low' ? 14 : (q === 'high' ? 26 + md * 3 : 20 + md * 2);
    for (const rec of records.values()) {
      if (rec.lod) {
        if (rec.lod.levels[1]) rec.lod.levels[1].distance = Math.max(6, lodDist || LOD_DISTANCE);
        rec.lod.visible = true;
      }
      rec.root.traverse((o) => {
        if (o.isMesh) { const no = o.userData.noShadow === true; o.castShadow = castShadows && !no; o.receiveShadow = castShadows && !no; }
      });
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clear();
    liveRenderers = Math.max(0, liveRenderers - 1);
    if (liveRenderers === 0) disposeSharedCaches();
  }

  return { addProp, updateProp, removeProp, update, clear, setQuality, dispose, get lodDistance() { return lodDist; } };
}

function disposeSharedCaches() {
  for (const g of GEO.values()) g.dispose();
  GEO.clear();
  for (const m of MATS.values()) {
    if (m.map && m.map.isCanvasTexture) m.map.dispose();
    m.dispose();
  }
  MATS.clear();
  if (UNIT_BOX) { UNIT_BOX.dispose(); UNIT_BOX = null; }
  if (PLANE_GEO) { PLANE_GEO.dispose(); PLANE_GEO = null; }
  TEX = null;
}

// ---------------------------------------------------------------- Detail-Builder

function tone(hex, t) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(t < 0 ? '#000000' : '#ffffff'), Math.abs(t));
  return '#' + c.getHexString();
}

function buildCardbox(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const fragile = prop.fragile === true || def.fragile === true || prop.kind === 'package_fragile';
  const colorInfo = prop.color ? COLORS[prop.color] : null;
  const colorHex = prop.colorHex || colorInfo?.hex || null;
  const colored = !!colorHex;
  const card = colored ? matCardTint(colorHex) : matCardboard(fragile ? 'fragile' : (['mid', 'light', 'dark'][v % 3] || 'mid'));
  addBox(g, card, w * 0.985, h * 0.985, d * 0.985, 0, 0, 0, { round: true, r: Math.min(w, h, d) * 0.055, seg: 2 });

  const tapeColor = colored ? colorHex : fragile ? '#d64545' : ['#d8b784', '#c9a36b', '#e3c592'][v % 3];
  const tape = matTape(tapeColor, colored ? 0.42 : 0.52);
  const tW = w * 0.135;
  addBox(g, tape, tW, 0.012, d + 0.014, 0, h / 2 + 0.004, 0, { noShadow: true });
  addBox(g, tape, tW, h * 0.3, 0.012, 0, h / 2 - h * 0.15 + 0.006, d / 2 + 0.004, { noShadow: true });
  addBox(g, tape, tW, h * 0.3, 0.012, 0, h / 2 - h * 0.15 + 0.006, -d / 2 - 0.004, { noShadow: true });
  const seam = P('#6b4b2c', 0.92, 0);
  addBox(g, seam, w * 0.94, 0.006, 0.012, 0, h / 2 + 0.003, -d * 0.17, { noShadow: true });
  addBox(g, seam, w * 0.94, 0.006, 0.012, 0, h / 2 + 0.003, d * 0.17, { noShadow: true });

  let labMat;
  if (colored) labMat = labelMaterial('color', colorInfo?.name || 'PAKET', colorHex);
  else if (fragile) labMat = labelMaterial('fragile');
  else if (prop.kind === 'parcel_sort') labMat = labelMaterial('sort', 'SORT');
  else labMat = labelMaterial('standard', prop.kind === 'box_large' ? 'LARGE' : 'STANDARD');
  addLabel(g, labMat, w * 0.44, d * 0.34, w * 0.22, h / 2 + 0.013, d * 0.04, -Math.PI / 2);
  addLabel(g, labMat, w * 0.30, w * 0.30, -w * 0.22, -h * 0.04, d / 2 + 0.010, 0);

  if (fragile) {
    const redTape = matTape('#d64545', 0.45);
    addBox(g, redTape, 0.010, h + 0.014, d * 0.17, w / 2 + 0.004, 0, 0, { noShadow: true });
    addBox(g, redTape, 0.010, h + 0.014, d * 0.17, -w / 2 - 0.004, 0, 0, { noShadow: true });
    addBox(g, redTape, w * 0.17, 0.010, d + 0.014, w * 0.27, h * 0.2, 0, { noShadow: true });
  }
  if (colored) {
    const accent = matTape(colorHex, 0.5);
    addBox(g, accent, 0.010, h * 0.22, d + 0.014, w / 2 + 0.003, -h * 0.24, 0, { noShadow: true });
    addBox(g, accent, 0.010, h * 0.22, d + 0.014, -w / 2 - 0.003, -h * 0.24, 0, { noShadow: true });
    addLabel(g, labMat, d * 0.34, d * 0.34, w / 2 + 0.011, h * 0.05, 0, 0, Math.PI / 2);
  }
  addCracks(g, w, h, d);
  return g;
}

function buildCrate(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const wood = matWood(v % 2 ? 'light' : 'mid');
  const woodL = matWood('light'), woodD = matWood('dark');
  const metal = matMetal('#aab4c0', 0.35, 0.8);
  const darkMetal = matMetal('#343d49', 0.42, 0.75);
  addBox(g, wood, w * 0.97, h * 0.95, d * 0.97, 0, 0, 0, { round: true, r: 0.03, seg: 2 });
  const rail = 0.09;
  // Umlaufender Holzrahmen vorn/hinten
  for (const sz of [-1, 1]) {
    addBox(g, woodL, w + 0.02, rail, 0.045, 0, h / 2 - rail / 2 - 0.005, sz * (d / 2 + 0.004));
    addBox(g, woodL, w + 0.02, rail, 0.045, 0, -h / 2 + rail / 2 + 0.005, sz * (d / 2 + 0.004));
    addBox(g, woodD, 0.085, h + 0.01, 0.04, -(w / 2 - 0.055), 0, sz * (d / 2 + 0.006));
    addBox(g, woodD, 0.085, h + 0.01, 0.04, w / 2 - 0.055, 0, sz * (d / 2 + 0.006));
    // Diagonale Verstrebung
    addBox(g, woodL, w * 0.9, 0.085, 0.035, 0, 0, sz * (d / 2 + 0.016), { rz: sz * 0.58 });
    // Metall-Eckwinkel
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      addBox(g, metal, 0.1, 0.1, 0.022, sx * (w / 2 - 0.055), sy * (h / 2 - 0.055), sz * (d / 2 + 0.024));
    }
  }
  // Rahmen an den Seiten
  for (const sx of [-1, 1]) {
    addBox(g, woodL, 0.045, rail, d + 0.02, sx * (w / 2 + 0.004), h / 2 - rail / 2 - 0.005, 0);
    addBox(g, woodL, 0.045, rail, d + 0.02, sx * (w / 2 + 0.004), -h / 2 + rail / 2 + 0.005, 0);
    addBox(g, woodD, 0.04, h + 0.01, 0.085, sx * (w / 2 + 0.006), 0, -(d / 2 - 0.055));
    addBox(g, woodD, 0.04, h + 0.01, 0.085, sx * (w / 2 + 0.006), 0, d / 2 - 0.055);
    // Griffmulde
    addBox(g, darkMetal, 0.035, 0.075, 0.28, sx * (w / 2 + 0.03), h * 0.12, 0);
  }
  // Stahlbänder
  addBox(g, metal, 0.048, h + 0.026, d + 0.036, -w * 0.27, 0, 0);
  addBox(g, metal, 0.048, h + 0.026, d + 0.036, w * 0.27, 0, 0);
  addLabel(g, labelMaterial('heavy'), w * 0.3, w * 0.3, -w * 0.13, h * 0.1, d / 2 + 0.046, 0);
  addCracks(g, w, h, d);
  return g;
}

function buildPallet(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const woods = [matWood('light'), matWood('mid'), matWood('dark')];
  // Untere Längskufen
  for (let i = 0; i < 3; i++) {
    const z = (i - 1) * d * 0.4;
    addBox(g, woods[(v + i) % 3], w - 0.02, 0.034, 0.10, 0, -h / 2 + 0.017, z);
  }
  // Klötze
  for (const sx of [-1, 0, 1]) for (let i = 0; i < 3; i++) {
    addBox(g, woods[(v + 1 + i) % 3], 0.125, 0.07, 0.125, sx * w * 0.41, -h / 2 + 0.034 + 0.035, (i - 1) * d * 0.4);
  }
  // Obere Querbretter
  const deckY = -h / 2 + 0.034 + 0.07 + 0.016;
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * d * 0.207;
    addBox(g, woods[(v + i + 2) % 3], w - 0.01, 0.032, d * 0.158, 0, deckY, z);
  }
  // Nagelköpfe
  const nail = matMetal('#4b5563', 0.4, 0.8);
  for (const sx of [-1, 1]) for (const zi of [-2, 0, 2]) {
    addBox(g, nail, 0.026, 0.006, 0.03, sx * (w / 2 - 0.055), h / 2 + 0.002, zi * d * 0.207, { noShadow: true });
  }
  return g;
}

function buildBarrel(prop, def, dims) {
  const { w, h, d } = dims;
  const r = Math.min(w, d) / 2;
  const v = hashVariant(prop);
  const cols = ['#2f6fd0', '#c4473d', '#5f7f4a', '#d98b26', '#4a5568'];
  const col = cols[v % cols.length];
  const g = new THREE.Group();
  const bodyMat = matMetal(col, 0.46, 0.55);
  const lidMat = matMetal(tone(col, -0.28), 0.4, 0.7);
  const rimMat = matMetal(tone(col, -0.12), 0.36, 0.72);
  addCyl(g, bodyMat, r * 0.99, r * 0.99, h - 0.028, 0, 0, 0, { seg: 20 });
  addCyl(g, lidMat, r * 0.945, r * 0.945, 0.026, 0, h / 2 - 0.011, 0, { seg: 20 });
  addRing(g, rimMat, r * 0.99, 0.024, 0, h / 2 - 0.022, 0, { tubularSeg: 24 });
  addRing(g, rimMat, r * 0.99, 0.022, 0, -h / 2 + 0.024, 0, { tubularSeg: 24 });
  addRing(g, rimMat, r + 0.006, 0.016, 0, -h * 0.28, 0, { tubularSeg: 24 });
  addRing(g, rimMat, r + 0.006, 0.016, 0, h * 0.28, 0, { tubularSeg: 24 });
  // Warnband in der Mitte
  const bandMat = matHazard();
  addCyl(g, bandMat, r + 0.007, r + 0.007, h * 0.24, 0, 0, 0, { seg: 20, open: true, noShadow: true });
  // Deckelstopfen
  addCyl(g, matMetal('#303844', 0.4, 0.7), r * 0.16, r * 0.16, 0.03, r * 0.44, h / 2 + 0.012, r * 0.08, { seg: 12 });
  addCyl(g, matMetal('#303844', 0.4, 0.7), r * 0.085, r * 0.085, 0.026, -r * 0.42, h / 2 + 0.010, -r * 0.12, { seg: 10 });
  return g;
}

function buildChair(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const fabrics = ['#2f4f7a', '#3b4654', '#3f7a78', '#7a3f4f', '#b06a2c'];
  const fc = fabrics[v % fabrics.length];
  const fab = matFabric(fc), fabL = matFabric(tone(fc, 0.14));
  const dark = P('#20252d', 0.6, 0.35);
  const chrome = matMetal('#c3ccd6', 0.3, 0.82);
  const plastic = P('#252a31', 0.55, 0.08);
  const floorY = -h / 2;
  // 5-Stern-Fuß mit Rollen
  const armLen = 0.29;
  for (let i = 0; i < 5; i++) {
    const a = new THREE.Group();
    a.rotation.y = i * (Math.PI * 2 / 5) + 0.3;
    g.add(a);
    addBox(a, dark, armLen, 0.038, 0.062, armLen / 2 + 0.03, floorY + 0.078, 0, { round: true, r: 0.018, seg: 1 });
    addBox(a, chrome, 0.05, 0.04, 0.08, armLen + 0.025, floorY + 0.072, 0);
    addCyl(a, plastic, 0.037, 0.037, 0.05, armLen + 0.04, floorY + 0.037, 0, { seg: 12, rz: Math.PI / 2 });
  }
  addCyl(g, dark, 0.075, 0.088, 0.075, 0, floorY + 0.088, 0, { seg: 14 });
  addCyl(g, chrome, 0.03, 0.03, 0.2, 0, floorY + 0.225, 0, { seg: 12 });
  addCyl(g, plastic, 0.048, 0.058, 0.075, 0, floorY + 0.315, 0, { seg: 12 });
  // Sitzschale und Polster
  addBox(g, dark, 0.42, 0.045, 0.42, 0, floorY + 0.36, 0, { round: true, r: 0.02, seg: 1 });
  addBox(g, fab, w * 0.86, 0.095, d * 0.8, 0, floorY + 0.425, 0, { round: true, r: 0.045, seg: 2 });
  addBox(g, fabL, w * 0.7, 0.036, d * 0.64, 0, floorY + 0.485, 0, { round: true, r: 0.017, seg: 2 });
  // Rückenlehne (hinten = +Z)
  const back = new THREE.Group();
  back.position.set(0, 0.185, d * 0.25);
  back.rotation.x = 0.1;
  g.add(back);
  addBox(back, fab, w * 0.82, h * 0.5, 0.085, 0, 0, 0, { round: true, r: 0.04, seg: 2 });
  addBox(back, fabL, w * 0.62, h * 0.33, 0.03, 0, 0.015, -0.055, { round: true, r: 0.015, seg: 2 });
  addBox(back, dark, 0.075, 0.26, 0.05, 0, -h * 0.33, -0.02);
  addBox(back, chrome, 0.32, 0.032, 0.03, 0, -h * 0.27, 0.055);
  // Armlehnen
  for (const sx of [-1, 1]) {
    addBox(g, dark, 0.05, 0.21, 0.06, sx * w * 0.45, -h * 0.005, -0.02);
    addBox(g, plastic, 0.078, 0.042, 0.34, sx * w * 0.46, h * 0.105, -0.035, { round: true, r: 0.018, seg: 1 });
  }
  return g;
}

function buildTable(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const isWhite = v % 3 === 2;
  const topMat = isWhite ? P('#e7e2d8', 0.46, 0.02) : matWood(v % 2 ? 'light' : 'mid');
  const apronMat = isWhite ? P('#c9c3b7', 0.58, 0.1) : matWood('dark');
  const legMat = isWhite ? matMetal('#cfd3d8', 0.42, 0.4) : matMetal('#454e5a', 0.4, 0.65);
  addBox(g, topMat, w, 0.065, d, 0, h / 2 - 0.0325, 0, { round: true, r: 0.024, seg: 2 });
  for (const sx of [-1, 1]) {
    addBox(g, apronMat, 0.06, 0.075, d - 0.17, sx * (w / 2 - 0.12), h / 2 - 0.103, 0);
    addBox(g, legMat, 0.075, h - 0.065, 0.075, sx * (w / 2 - 0.105), -0.0325, -(d / 2 - 0.09));
    addBox(g, legMat, 0.075, h - 0.065, 0.075, sx * (w / 2 - 0.105), -0.0325, d / 2 - 0.09);
  }
  for (const sz of [-1, 1]) addBox(g, apronMat, w - 0.26, 0.075, 0.05, 0, h / 2 - 0.103, sz * (d / 2 - 0.085));
  // Querstrebe
  addBox(g, legMat, w - 0.24, 0.045, 0.045, 0, -h / 2 + 0.16, 0);
  return g;
}

function buildDeskSmall(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const topMat = v % 2 ? P('#e7e2d8', 0.46, 0.02) : matWood('light');
  const frame = matMetal('#4a535f', 0.42, 0.65);
  addBox(g, topMat, w, 0.05, d, 0, h / 2 - 0.025, 0, { round: true, r: 0.02, seg: 2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(g, frame, 0.05, h - 0.05, 0.05, sx * (w / 2 - 0.075), -0.025, sz * (d / 2 - 0.07));
  }
  for (const sz of [-1, 1]) {
    addBox(g, frame, w - 0.17, 0.045, 0.035, 0, h / 2 - 0.073, sz * (d / 2 - 0.07));
  }
  // Ablagefach
  addBox(g, v % 2 ? P('#d6d0c5', 0.55, 0.05) : matWood('mid'), w - 0.14, 0.028, d - 0.13, 0, -0.13, 0);
  addBox(g, frame, w - 0.18, 0.12, 0.03, 0, -0.19, d / 2 - 0.07);
  return g;
}

function buildTrashBin(prop, def, dims) {
  const { w, h } = dims;
  const r = Math.min(w, dims.d) / 2;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const col = v % 2 ? '#7d8894' : '#5f7f9a';
  const body = matMetal(col, 0.48, 0.55);
  const rim = matMetal(tone(col, -0.22), 0.4, 0.65);
  const dark = P('#1e242b', 0.85, 0.05);
  const accent = P(['#2e9e63', '#3b82f6', '#eab308', '#64748b'][v % 4], 0.55, 0.1);
  addCyl(g, body, r * 0.98, r * 0.9, h * 0.9, 0, -h * 0.05, 0, { seg: 18 });
  addRing(g, matMetal('#3a434d', 0.45, 0.6), r * 0.9, 0.02, 0, -h / 2 + 0.02, 0, { tubularSeg: 20 });
  addRing(g, rim, r * 0.985, 0.026, 0, h * 0.4, 0, { tubularSeg: 20 });
  addCyl(g, dark, r * 0.9, r * 0.9, 0.02, 0, h * 0.383, 0, { seg: 18, noShadow: true });
  addRing(g, body, r * 0.975, 0.011, 0, -h * 0.22, 0, { tubularSeg: 20 });
  addRing(g, body, r * 0.985, 0.011, 0, h * 0.1, 0, { tubularSeg: 20 });
  addCyl(g, accent, r * 0.978, r * 0.955, h * 0.17, 0, -h * 0.06, 0, { seg: 18, open: true, noShadow: true });
  addLabel(g, labelMaterial('standard', 'MÜLL'), r * 0.98, r * 0.98, 0, -h * 0.06, r * 0.955 + 0.012, 0);
  return g;
}

function buildCone(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const orange = P('#f26b1d', 0.58, 0.05);
  const white = P('#f4f6f8', 0.5, 0.05, { emissive: '#ffffff', emissiveIntensity: 0.12 });
  const rubber = P('#23272c', 0.86, 0.02);
  addBox(g, rubber, w, 0.045, d, 0, -h / 2 + 0.0225, 0, { round: true, r: 0.018, seg: 1 });
  const baseTop = -h / 2 + 0.045;
  const coneH = h - 0.045;
  const rBot = Math.min(w, d) * 0.42;
  const rTop = 0.042;
  addCyl(g, orange, rTop, rBot, coneH, 0, baseTop + coneH / 2, 0, { seg: 16 });
  const radiusAt = (y) => rBot + (rTop - rBot) * Math.min(1, Math.max(0, (y - baseTop) / coneH));
  const band = (yc, bh) => {
    addCyl(g, white, radiusAt(yc + bh / 2) + 0.007, radiusAt(yc - bh / 2) + 0.007, bh, 0, yc, 0, { seg: 16, open: true, noShadow: true });
  };
  band(-h * 0.015, h * 0.18);
  band(h * 0.155, h * 0.08);
  return g;
}

function buildToolbox(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const col = v % 2 ? '#c93a35' : '#2f6fd0';
  const body = matMetal(col, 0.42, 0.4);
  const bodyDark = matMetal(tone(col, -0.25), 0.45, 0.45);
  const dark = P('#242a32', 0.6, 0.25);
  const latch = matMetal('#d7dde3', 0.3, 0.8);
  // Korpus
  addBox(g, body, w * 0.98, h * 0.56, d * 0.98, 0, -h * 0.22, 0, { round: true, r: 0.025, seg: 2 });
  // Deckel
  addBox(g, body, w, h * 0.23, d, 0, h * 0.18, 0, { round: true, r: 0.022, seg: 2 });
  // Trennlinie / Scharnier
  addBox(g, bodyDark, w * 0.985, 0.018, d * 0.99, 0, h * 0.055, 0, { noShadow: true });
  addBox(g, latch, w * 0.42, 0.022, 0.028, 0, h * 0.058, d / 2 + 0.006, { noShadow: true });
  // Tragegriff
  addBox(g, dark, 0.04, 0.07, 0.055, -w * 0.18, h * 0.33, 0);
  addBox(g, dark, 0.04, 0.07, 0.055, w * 0.18, h * 0.33, 0);
  addBox(g, dark, w * 0.46, 0.038, 0.06, 0, h * 0.43, 0, { round: true, r: 0.016, seg: 1 });
  // Verschlüsse
  for (const sx of [-1, 1]) {
    addBox(g, latch, 0.06, h * 0.2, 0.028, sx * w * 0.3, h * 0.15, d / 2 + 0.012);
    addBox(g, dark, 0.026, h * 0.1, 0.034, sx * w * 0.3, h * 0.14, d / 2 + 0.022, { noShadow: true });
    // Scharniere hinten
    addBox(g, latch, 0.09, 0.035, 0.03, sx * w * 0.22, h * 0.07, -d / 2 - 0.01);
  }
  // Füße
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(g, dark, 0.06, 0.022, 0.06, sx * (w / 2 - 0.07), -h / 2 + 0.011, sz * (d / 2 - 0.06), { noShadow: true });
  }
  return g;
}

function buildSofa(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const cols = ['#51627a', '#b7793a', '#3f7f6a', '#8a3d4e'];
  const fc = cols[v % cols.length];
  const fab = matFabric(fc), fabL = matFabric(tone(fc, 0.14));
  const wood = matWood('dark');
  const floorY = -h / 2;
  // Füße
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addCyl(g, wood, 0.035, 0.045, 0.08, sx * (w / 2 - 0.13), floorY + 0.04, sz * (d / 2 - 0.12), { seg: 8 });
  }
  const baseY = floorY + 0.08 + 0.15;
  addBox(g, fab, w * 0.96, 0.30, d * 0.92, 0, baseY, 0, { round: true, r: 0.06, seg: 2 });
  const seatTop = baseY + 0.13;
  for (const sx of [-1, 1]) {
    addBox(g, fabL, w * 0.43, 0.145, d * 0.62, sx * w * 0.225, seatTop + 0.052, -d * 0.045, { round: true, r: 0.055, seg: 2 });
    // Rückenpolster
    const bc = new THREE.Group();
    bc.position.set(sx * w * 0.22, h * 0.22, d * 0.255);
    bc.rotation.x = 0.12; g.add(bc);
    addBox(bc, fabL, w * 0.42, h * 0.44, 0.13, 0, 0, 0, { round: true, r: 0.055, seg: 2 });
  }
  addBox(g, fab, w * 0.98, h * 0.52, 0.2, 0, h * 0.17, d * 0.355, { round: true, r: 0.07, seg: 2, rx: 0.08 });
  // Armlehnen
  for (const sx of [-1, 1]) {
    addBox(g, fab, 0.19, 0.48, d * 0.94, sx * (w / 2 - 0.085), floorY + 0.08 + 0.24, 0, { round: true, r: 0.07, seg: 2 });
  }
  // Dekokissen
  const pil = [matFabric('#e8c46a'), matFabric('#d9d2c4')];
  for (const sx of [-1, 1]) {
    addBox(g, pil[sx > 0 ? 0 : 1], w * 0.16, h * 0.22, 0.12, sx * w * 0.335, h * 0.21, d * 0.16, { round: true, r: 0.055, seg: 2, rz: sx * 0.28, rx: -0.2 });
  }
  return g;
}

function buildCabinet(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const col = ['#8b97a4', '#5e7388', '#9a8f80'][v % 3];
  const body = matMetal(col, 0.45, 0.55);
  const front = matMetal(tone(col, 0.1), 0.4, 0.5);
  const dark = matMetal(tone(col, -0.4), 0.45, 0.6);
  const handle = matMetal('#d7dde3', 0.3, 0.82);
  addBox(g, body, w, h * 0.96, d, 0, 0, 0, { round: true, r: 0.022, seg: 2 });
  addBox(g, front, w + 0.024, 0.036, d + 0.024, 0, h / 2 - 0.018, 0, { round: true, r: 0.012, seg: 1 });
  addBox(g, dark, w * 0.92, 0.06, d * 0.92, 0, -h / 2 + 0.03, 0);
  const dh = h * 0.275;
  const drawerLabel = labelMaterial('standard', 'AKTEN');
  for (let i = 0; i < 3; i++) {
    const y = h * 0.305 - i * (dh + 0.028);
    addBox(g, front, w * 0.9, dh, 0.035, 0, y, d / 2 + 0.014, { round: true, r: 0.014, seg: 1 });
    addBox(g, handle, w * 0.28, 0.026, 0.032, 0, y + dh * 0.2, d / 2 + 0.044, { round: true, r: 0.01, seg: 1 });
    addBox(g, dark, w * 0.012, 0.026, 0.014, -w * 0.09, y + dh * 0.2, d / 2 + 0.03, { noShadow: true });
    addBox(g, dark, w * 0.012, 0.026, 0.014, w * 0.09, y + dh * 0.2, d / 2 + 0.03, { noShadow: true });
    addBox(g, P('#f1ece0', 0.85, 0, { polygonOffset: true }), w * 0.24, 0.05, 0.008, 0, y - dh * 0.16, d / 2 + 0.034, { noShadow: true });
    addLabel(g, drawerLabel, w * 0.12, w * 0.12, 0, y - dh * 0.16, d / 2 + 0.0395, 0);
  }
  // Lüftungsschlitze an der Seite
  for (let i = 0; i < 4; i++) addBox(g, dark, 0.008, 0.022, d * 0.3, w / 2 + 0.004, h * 0.25 - i * 0.045, 0, { noShadow: true });
  return g;
}

function buildShoppingCart(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const chrome = matMetal('#cbd4dd', 0.28, 0.85);
  const dark = P('#262c35', 0.6, 0.1);
  const accent = P(['#e2572b', '#2f6fd0', '#2e9e63'][v % 3], 0.55, 0.08);
  const floorY = -h / 2;
  const topY = 0.27, botY = -0.16;
  const hxTop = w * 0.47, hxBot = 0.22, zF = -d * 0.405, zB = d * 0.285;
  // Oberer und unterer Korbrand
  for (const sx of [-1, 1]) {
    addBox(g, chrome, 0.034, 0.034, zB - zF + 0.02, sx * hxTop, topY, (zF + zB) / 2);
    addBox(g, chrome, 0.03, 0.03, zB - zF - 0.05, sx * hxBot, botY, (zF + zB) / 2);
    // Senkrechte Ecken
    addBox(g, chrome, 0.03, topY - botY, 0.03, sx * (hxTop - 0.01), (topY + botY) / 2, zF + 0.03);
    addBox(g, chrome, 0.03, topY - botY, 0.03, sx * (hxTop - 0.01), (topY + botY) / 2, zB - 0.02);
    // Seitliche Zwischenstreben
    addBox(g, chrome, 0.022, 0.022, zB - zF - 0.04, sx * (hxTop - 0.012), 0.095, (zF + zB) / 2);
    addBox(g, chrome, 0.022, 0.022, zB - zF - 0.06, sx * (hxTop - 0.012), -0.035, (zF + zB) / 2);
    addBox(g, chrome, 0.018, topY - botY, 0.018, sx * (hxTop - 0.012), (topY + botY) / 2, -0.1);
  }
  for (const z of [zF, zB]) {
    addBox(g, chrome, hxTop * 2 + 0.02, 0.034, 0.034, 0, topY, z);
    addBox(g, chrome, hxBot * 2, 0.03, 0.03, 0, botY, z - 0.02);
  }
  addBox(g, chrome, hxTop * 2, 0.022, 0.022, 0, 0.095, zF);
  addBox(g, chrome, hxTop * 2, 0.022, 0.022, 0, -0.035, zF);
  for (const x of [-0.15, 0, 0.15]) addBox(g, chrome, 0.018, topY - botY, 0.018, x, (topY + botY) / 2, zF + 0.012);
  addBox(g, chrome, hxTop * 2 - 0.04, 0.024, 0.024, 0, 0.16, zB - 0.01);
  // Unterer Ablagekorb
  const rackY = -0.315;
  for (const sx of [-1, 1]) addBox(g, chrome, 0.028, 0.028, 0.6, sx * 0.225, rackY, -0.04);
  for (const z of [-0.34, 0.26]) addBox(g, chrome, 0.45, 0.028, 0.028, 0, rackY, z);
  for (const x of [-0.15, 0, 0.15]) addBox(g, chrome, 0.022, 0.022, 0.6, x, rackY, -0.04);
  // Rollen und Gabeln
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wx = sx * 0.235, wz = sz * 0.27;
    addCyl(g, dark, 0.042, 0.042, 0.05, wx, floorY + 0.042, wz, { seg: 12, rz: Math.PI / 2 });
    addBox(g, chrome, 0.03, 0.035, 0.035, wx, floorY + 0.09, wz);
    addBox(g, chrome, 0.035, 0.11, 0.035, wx, rackY - 0.05, wz);
  }
  // Schiebegriff
  const handleY = 0.385, handleZ = d * 0.455;
  addBox(g, chrome, w * 0.95, 0.04, 0.04, 0, handleY, handleZ, { round: true, r: 0.016, seg: 1 });
  const braceLen = Math.hypot(0.12, handleZ - zB + 0.005);
  const braceRx = Math.atan2(handleZ - zB, handleY - topY);
  for (const sx of [-1, 1]) {
    addBox(g, chrome, 0.034, braceLen, 0.034, sx * hxTop, (handleY + topY) / 2, (handleZ + zB) / 2, { rx: braceRx });
  }
  addCyl(g, dark, 0.034, 0.034, w * 0.5, 0, handleY, handleZ, { seg: 12, rz: Math.PI / 2 });
  // Kindersitzklappe
  addBox(g, accent, 0.46, 0.31, 0.035, 0, 0.07, zB + 0.012, { round: true, r: 0.025, seg: 1, rx: -0.12 });
  addBox(g, dark, 0.045, 0.30, 0.012, -0.11, 0.07, zB + 0.034, { rx: -0.12, noShadow: true });
  addBox(g, dark, 0.045, 0.30, 0.012, 0.11, 0.07, zB + 0.034, { rx: -0.12, noShadow: true });
  addBox(g, accent, 0.44, 0.028, 0.2, 0, -0.025, zB - 0.1);
  // Eckschoner
  for (const sx of [-1, 1]) for (const z of [zF, zB]) {
    addBox(g, accent, 0.07, 0.07, 0.07, sx * hxTop, topY, z, { round: true, r: 0.028, seg: 1 });
  }
  return g;
}

function buildTransportCart(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const frame = P(v % 2 ? '#2f6fd0' : '#e06a1f', 0.5, 0.3);
  const dark = P('#252b33', 0.62, 0.2);
  const rubber = P('#1e2227', 0.9, 0.02);
  const deckMat = P(v % 2 ? '#3b7ddd' : '#ea7a2e', 0.58, 0.22);
  const floorY = -h / 2;
  // Plattform
  addBox(g, deckMat, w, 0.08, d, 0, -0.35, 0, { round: true, r: 0.028, seg: 2 });
  // Warnstreifen an den Rändern
  addBox(g, matHazard(), w + 0.004, 0.056, 0.085, 0, -0.35, -d / 2 + 0.07, { noShadow: true });
  addBox(g, matHazard(), w + 0.004, 0.056, 0.085, 0, -0.35, d / 2 - 0.07, { noShadow: true });
  addBox(g, dark, w * 0.9, 0.055, d * 0.9, 0, -0.408, 0);
  // Rollen
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wx = sx * (w / 2 - 0.13), wz = sz * (d / 2 - 0.32);
    addCyl(g, rubber, 0.085, 0.085, 0.065, wx, floorY + 0.085, wz, { seg: 14, rz: Math.PI / 2 });
    addCyl(g, matMetal('#aab4c0', 0.4, 0.7), 0.035, 0.035, 0.072, wx, floorY + 0.085, wz, { seg: 10, rz: Math.PI / 2 });
    addBox(g, dark, 0.085, 0.085, 0.05, wx, floorY + 0.14, wz);
  }
  // Schiebebügel
  const postX = w / 2 - 0.075, postZ = d / 2 - 0.065, postTop = 0.43, postBot = -0.36;
  for (const sx of [-1, 1]) {
    addBox(g, frame, 0.055, postTop - postBot, 0.055, sx * postX, (postTop + postBot) / 2, postZ);
    addBox(g, dark, 0.09, 0.06, 0.09, sx * postX, postBot + 0.03, postZ, { round: true, r: 0.02, seg: 1 });
  }
  addBox(g, frame, w - 0.09, 0.055, 0.055, 0, postTop, postZ, { round: true, r: 0.02, seg: 1 });
  addCyl(g, rubber, 0.035, 0.035, w * 0.42, 0, postTop, postZ, { seg: 12, rz: Math.PI / 2 });
  // Front- und Seitenbügel
  addBox(g, frame, w - 0.12, 0.05, 0.05, 0, 0.06, -d / 2 + 0.055, { round: true, r: 0.02, seg: 1 });
  for (const sx of [-1, 1]) {
    addBox(g, frame, 0.045, 0.44, 0.045, sx * (w / 2 - 0.055), -0.12, -d / 2 + 0.055);
    addBox(g, frame, 0.045, 0.045, d * 0.55, sx * (w / 2 - 0.045), 0.06, -d * 0.18);
  }
  // Gummimatten-Profil auf der Plattform
  for (let i = 0; i < 4; i++) addBox(g, dark, w * 0.78, 0.012, 0.06, 0, -0.307, -d * 0.3 + i * d * 0.19, { noShadow: true });
  return g;
}

function buildRackUnit(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const frame = matMetal(v % 2 ? '#e06a1f' : '#2f6fd0', 0.42, 0.55);
  const shelfMat = P('#b7a58c', 0.82, 0.04);
  const dark = matMetal('#343c46', 0.45, 0.65);
  const ux = w / 2 - 0.07, uz = d / 2 - 0.07;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(g, frame, 0.085, h, 0.085, sx * ux, 0, sz * uz);
    addBox(g, dark, 0.2, 0.03, 0.2, sx * ux, -h / 2 + 0.015, sz * uz);
  }
  const levels = [-h * 0.32, -h * 0.11, h * 0.1, h * 0.31];
  for (const y of levels) {
    addBox(g, shelfMat, w - 0.12, 0.055, d - 0.1, 0, y, 0);
    for (const sz of [-1, 1]) addBox(g, frame, w - 0.05, 0.085, 0.06, 0, y - 0.035, sz * (d / 2 - 0.035));
  }
  // Kreuzstreben an den Stirnseiten
  for (const sx of [-1, 1]) {
    const bx = sx * (w / 2 - 0.07);
    addBox(g, frame, 0.045, 0.95, 0.055, bx, levels[2] + 0.36, 0, { rx: 0.72 });
    addBox(g, frame, 0.045, 0.95, 0.055, bx, levels[0] + 0.36, 0, { rx: -0.72 });
    addBox(g, frame, 0.045, 0.95, 0.055, bx, levels[1] + 0.36, 0, { rx: 0.72 });
  }
  // Deko-Kartons auf den Brettern
  const card = matCardboard('mid');
  const tape = matTape('#d7b47b', 0.5);
  const spots = [
    [-0.45, levels[1] + 0.0275 + 0.21, 0.02, 0.55, 0.42, 0.5, 0.05],
    [0.38, levels[1] + 0.0275 + 0.19, -0.02, 0.46, 0.38, 0.44, -0.08],
    [0.18, levels[2] + 0.0275 + 0.18, 0.0, 0.52, 0.36, 0.48, 0.1],
    [-0.4, levels[3] + 0.0275 + 0.15, 0.0, 0.42, 0.30, 0.4, -0.06],
  ];
  for (const [x, y, z, bw, bh, bd, ry] of spots) {
    addBox(g, card, bw, bh, bd, x, y, z, { round: true, r: 0.025, seg: 1, ry });
    addBox(g, tape, bw * 0.15, 0.01, bd + 0.01, x, y + bh / 2 + 0.006, z, { ry, noShadow: true });
  }
  return g;
}

let TORN_GEOS = null;
function tornGeo(seed) {
  if (!TORN_GEOS) TORN_GEOS = [0, 1, 2].map((s) => {
    const geo = new THREE.BoxGeometry(0.34, 0.28, 0.32, 2, 2, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const ox = pos.getX(i), oy = pos.getY(i), oz = pos.getZ(i);
      const n = Math.sin((ox + s * 1.7) * 12.9898 + (oy + 0.3) * 7.13 + (oz + 0.7) * 3.31) * 43758.5453;
      const j = (n - Math.floor(n) - 0.5) * 0.09;
      const n2 = Math.sin((ox - 1.1) * 5.1 + (oy + s) * 9.7 + oz * 6.3) * 14375.85;
      const j2 = (n2 - Math.floor(n2) - 0.5) * 0.07;
      pos.setXYZ(i, ox + j, oy + j2 * 0.7, oz + j2);
    }
    geo.computeVertexNormals();
    return geo;
  });
  return TORN_GEOS[seed % 3];
}

function buildDebris(prop, def, dims) {
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const m = new THREE.Mesh(tornGeo(v), matCardboard(v % 2 ? 'light' : 'dark'));
  m.scale.set(dims.w / 0.34, dims.h / 0.28, dims.d / 0.32);
  g.add(m);
  addBox(g, matTape(v % 2 ? '#d64545' : '#d7b47b', 0.6), dims.w * 0.22, dims.h * 0.7, dims.d * 0.42, dims.w * 0.18, 0.01, 0, { rz: 0.45, noShadow: true });
  return g;
}

function buildPaperBall(prop, def, dims) {
  const g = new THREE.Group();
  const mat = M('paperball', () => new THREE.MeshStandardMaterial({ color: '#f1ede4', roughness: 0.96, metalness: 0, flatShading: true }));
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const m1 = new THREE.Mesh(geo, mat);
  const r = Math.min(dims.w, dims.h, dims.d) * 0.5;
  m1.scale.set(r * 1.05, r * 0.95, r * 1.0);
  m1.rotation.set(0.4 * (hashVariant(prop) % 4), 0.9, 0.2);
  m1.userData.noShadow = true;
  g.add(m1);
  const m2 = new THREE.Mesh(geo, mat);
  m2.scale.set(r * 0.62, r * 0.7, r * 0.58);
  m2.position.set(r * 0.42, r * 0.28, r * 0.18);
  m2.rotation.set(1.1, 0.3, 0.6);
  m2.userData.noShadow = true;
  g.add(m2);
  // Papierknitter-Falten
  const crease = P('#c9c2b4', 0.95, 0.02);
  addBox(g, crease, r * 0.09, r * 1.45, r * 0.06, r * 0.15, 0, r * 0.82, { rz: 0.5, noShadow: true });
  addBox(g, crease, r * 0.08, r * 1.2, r * 0.06, -r * 0.58, r * 0.1, r * 0.3, { rz: -0.7, noShadow: true });
  return g;
}

// ---------------------------------------------------------------- LOD-Sparmodelle

function simpleCardbox(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const colorInfo = prop.color ? COLORS[prop.color] : null;
  const colorHex = prop.colorHex || colorInfo?.hex || null;
  const fragile = prop.fragile === true || def.fragile === true || prop.kind === 'package_fragile';
  const mat = colorHex ? matCardTint(colorHex) : matCardboard(fragile ? 'fragile' : 'mid');
  addBox(g, mat, w * 0.985, h * 0.985, d * 0.985, 0, 0, 0, { round: true, r: Math.min(w, h, d) * 0.055, seg: 1 });
  addBox(g, matTape(colorHex || (fragile ? '#d64545' : '#d0ad7c'), 0.5), w * 0.14, 0.014, d + 0.016, 0, h / 2 + 0.004, 0, { noShadow: true });
  return g;
}

function simpleCrate(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  addBox(g, matWood('mid'), w * 0.97, h * 0.95, d * 0.97, 0, 0, 0, { round: true, r: 0.03, seg: 1 });
  addBox(g, matWood('dark'), w * 0.94, 0.085, d + 0.03, 0, 0, 0, { rz: 0.58 });
  return g;
}

function simplePallet(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  addBox(g, matWood('mid'), w - 0.01, h * 0.42, d, 0, h * 0.28, 0);
  addBox(g, matWood('dark'), w - 0.03, h * 0.45, d * 0.86, 0, -h * 0.27, 0);
  return g;
}

function simpleBarrel(prop, def, dims) {
  const { h } = dims;
  const r = Math.min(dims.w, dims.d) / 2;
  const v = hashVariant(prop);
  const col = ['#2f6fd0', '#c4473d', '#5f7f4a', '#d98b26', '#4a5568'][v % 5];
  const g = new THREE.Group();
  addCyl(g, matMetal(col, 0.46, 0.55), r * 0.98, r * 0.98, h - 0.02, 0, 0, 0, { seg: 12 });
  addCyl(g, matMetal(tone(col, -0.28), 0.4, 0.7), r * 0.9, r * 0.9, 0.026, 0, h / 2 - 0.011, 0, { seg: 12 });
  return g;
}

function simpleChair(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const fab = matFabric(['#2f4f7a', '#3b4654', '#3f7a78', '#7a3f4f', '#b06a2c'][v % 5]);
  const dark = P('#20252d', 0.6, 0.35);
  addBox(g, dark, 0.52, 0.06, 0.52, 0, -h / 2 + 0.09, 0);
  addBox(g, dark, 0.07, 0.3, 0.07, 0, -h / 2 + 0.26, 0);
  addBox(g, fab, w * 0.84, 0.12, d * 0.78, 0, -h / 2 + 0.43, 0, { round: true, r: 0.045, seg: 1 });
  addBox(g, fab, w * 0.82, h * 0.5, 0.09, 0, h * 0.2, d * 0.25, { round: true, r: 0.04, seg: 1, rx: 0.1 });
  return g;
}

function simpleTable(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const topMat = v % 3 === 2 ? P('#e7e2d8', 0.46, 0.02) : matWood(v % 2 ? 'light' : 'mid');
  const legMat = matMetal('#454e5a', 0.4, 0.65);
  addBox(g, topMat, w, 0.065, d, 0, h / 2 - 0.0325, 0, { round: true, r: 0.022, seg: 1 });
  for (const sx of [-1, 1]) addBox(g, legMat, 0.075, h - 0.065, d * 0.82, sx * (w / 2 - 0.11), -0.0325, 0);
  return g;
}

function simpleDeskSmall(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const topMat = v % 2 ? P('#e7e2d8', 0.46, 0.02) : matWood('light');
  const frame = matMetal('#4a535f', 0.42, 0.65);
  addBox(g, topMat, w, 0.05, d, 0, h / 2 - 0.025, 0, { round: true, r: 0.02, seg: 1 });
  for (const sx of [-1, 1]) addBox(g, frame, 0.05, h - 0.05, d * 0.82, sx * (w / 2 - 0.075), -0.025, 0);
  addBox(g, frame, w - 0.14, 0.03, d - 0.13, 0, -0.13, 0);
  return g;
}

function simpleSofa(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const fab = matFabric(['#51627a', '#b7793a', '#3f7f6a', '#8a3d4e'][v % 4]);
  addBox(g, fab, w * 0.96, 0.42, d * 0.92, 0, -h / 2 + 0.29, 0, { round: true, r: 0.06, seg: 1 });
  addBox(g, fab, w * 0.98, h * 0.52, 0.2, 0, h * 0.17, d * 0.355, { round: true, r: 0.06, seg: 1, rx: 0.08 });
  for (const sx of [-1, 1]) addBox(g, fab, 0.19, 0.48, d * 0.94, sx * (w / 2 - 0.085), -h / 2 + 0.32, 0, { round: true, r: 0.065, seg: 1 });
  return g;
}

function simpleCabinet(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const col = ['#8b97a4', '#5e7388', '#9a8f80'][v % 3];
  addBox(g, matMetal(col, 0.45, 0.55), w, h * 0.96, d, 0, 0, 0, { round: true, r: 0.02, seg: 1 });
  for (let i = 0; i < 3; i++) addBox(g, matMetal(tone(col, 0.1), 0.4, 0.5), w * 0.9, h * 0.27, 0.04, 0, h * 0.305 - i * (h * 0.275 + 0.028), d / 2 + 0.012);
  return g;
}

function simpleShoppingCart(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const wire = M('simple_cart', () => new THREE.MeshStandardMaterial({ color: '#b8c2cc', roughness: 0.4, metalness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }));
  const chrome = matMetal('#cbd4dd', 0.28, 0.85);
  const dark = P('#262c35', 0.6, 0.1);
  addBox(g, wire, w * 0.86, 0.42, d * 0.62, 0, 0.055, -0.05);
  addBox(g, chrome, w * 0.72, 0.035, d * 0.6, 0, -0.315, -0.04);
  addBox(g, chrome, w * 0.95, 0.045, 0.045, 0, 0.385, d * 0.455);
  for (const sx of [-1, 1]) addBox(g, chrome, 0.035, 0.2, 0.035, sx * w * 0.45, 0.33, d * 0.37, { rx: 0.91 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(g, dark, 0.042, 0.042, 0.05, sx * 0.235, -h / 2 + 0.042, sz * 0.27, { seg: 8, rz: Math.PI / 2 });
  return g;
}

function simpleTransportCart(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const frame = P(v % 2 ? '#2f6fd0' : '#e06a1f', 0.5, 0.3);
  const dark = P('#252b33', 0.62, 0.2);
  addBox(g, P(v % 2 ? '#3b7ddd' : '#ea7a2e', 0.58, 0.22), w, 0.08, d, 0, -0.35, 0, { round: true, r: 0.025, seg: 1 });
  for (const sx of [-1, 1]) addBox(g, frame, 0.055, 0.79, 0.055, sx * (w / 2 - 0.075), 0.035, d / 2 - 0.065);
  addBox(g, frame, w - 0.09, 0.055, 0.055, 0, 0.43, d / 2 - 0.065);
  addBox(g, frame, w - 0.12, 0.05, 0.05, 0, 0.06, -d / 2 + 0.055);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(g, dark, 0.085, 0.085, 0.065, sx * (w / 2 - 0.13), -h / 2 + 0.085, sz * (d / 2 - 0.32), { seg: 10, rz: Math.PI / 2 });
  return g;
}

function simpleRackUnit(prop, def, dims) {
  const { w, h, d } = dims;
  const g = new THREE.Group();
  const v = hashVariant(prop);
  const frame = matMetal(v % 2 ? '#e06a1f' : '#2f6fd0', 0.42, 0.55);
  const shelfMat = P('#b7a58c', 0.82, 0.04);
  for (const sx of [-1, 1]) addBox(g, frame, 0.085, h, d * 0.92, sx * (w / 2 - 0.07), 0, 0);
  for (const y of [-h * 0.32, -h * 0.11, h * 0.1, h * 0.31]) addBox(g, shelfMat, w - 0.12, 0.055, d - 0.1, 0, y, 0);
  addBox(g, matCardboard('mid'), 0.55, 0.42, 0.5, -0.4, -h * 0.11 + 0.24, 0, { round: true, r: 0.02, seg: 1 });
  addBox(g, matCardboard('mid'), 0.46, 0.38, 0.44, 0.35, -h * 0.11 + 0.22, 0, { round: true, r: 0.02, seg: 1 });
  return g;
}

function simpleGeneric(prop, def, dims) {
  const g = new THREE.Group();
  addBox(g, matCardboard('mid'), dims.w, dims.h, dims.d, 0, 0, 0, { round: true, r: 0.03, seg: 1 });
  return g;
}


// ---------------------------------------------------------------- V2-Gegenstände

function buildShippingContainer(prop, def, dims) {
  const g = new THREE.Group();
  const small = prop.kind === 'shipping_container_small';
  const base = prop.colorHex || (small ? '#3b82f6' : '#c0392b');
  const mat = P(base, 0.58, 0.3);
  const dark = P('#1f2937', 0.6, 0.35);
  addBox(g, mat, dims.w, dims.h, dims.d, 0, 0, 0);
  // Wellblech-Rippen
  const ribs = small ? 5 : 9;
  for (let i = 0; i < ribs; i++) {
    const x = -dims.w * 0.42 + (i / (ribs - 1)) * dims.w * 0.84;
    addBox(g, mat, dims.w * 0.035, dims.h * 0.9, 0.035, x, 0, dims.d / 2 + 0.018, { noShadow: true });
    addBox(g, mat, dims.w * 0.035, dims.h * 0.9, 0.035, x, 0, -dims.d / 2 - 0.018, { noShadow: true });
  }
  addBox(g, dark, dims.w * 1.012, 0.06, dims.d * 1.012, 0, dims.h * 0.44, 0, { noShadow: true });
  addBox(g, dark, dims.w * 1.012, 0.06, dims.d * 1.012, 0, -dims.h * 0.44, 0, { noShadow: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, dark, 0.08, dims.h, 0.08, sx * (dims.w / 2), 0, sz * (dims.d / 2));
  addBox(g, dark, 0.03, dims.h * 0.86, 0.02, 0, 0, dims.d / 2 + 0.045, { noShadow: true });
  return g;
}

function buildColdBox(prop, def, dims) {
  const g = new THREE.Group();
  addBox(g, P('#e0f2fe', 0.55, 0.08), dims.w * 0.96, dims.h * 0.84, dims.d * 0.96, 0, -dims.h * 0.08, 0, { round: true, r: 0.05 });
  addBox(g, P('#f8fafc', 0.5, 0.1), dims.w, dims.h * 0.2, dims.d, 0, dims.h * 0.4, 0, { round: true, r: 0.04 });
  addBox(g, P('#38bdf8', 0.4, 0.1, { emissive: '#0ea5e9', emissiveIntensity: 0.25 }), dims.w * 0.42, dims.h * 0.2, 0.02, 0, -dims.h * 0.02, dims.d / 2 + 0.022, { noShadow: true });
  addBox(g, P('#0ea5e9', 0.5, 0.05), dims.w * 0.07, dims.h * 0.26, 0.02, 0, -dims.h * 0.02, dims.d / 2 + 0.03, { noShadow: true });
  return g;
}

function buildBriefcase(prop, def, dims) {
  const g = new THREE.Group();
  addBox(g, P('#4b3a2a', 0.7, 0.05), dims.w, dims.h * 0.8, dims.d, 0, -dims.h * 0.08, 0, { round: true, r: 0.045 });
  addBox(g, matMetal('#cbd5e1', 0.35, 0.8), dims.w * 0.36, 0.05, 0.07, 0, dims.h * 0.37, 0);
  addBox(g, matMetal('#d1d5db', 0.3, 0.85), dims.w * 0.22, 0.09, 0.05, 0, dims.h * 0.1, dims.d / 2 + 0.03);
  addBox(g, P('#f8fafc', 0.85, 0), dims.w * 0.3, dims.h * 0.22, 0.02, 0, -dims.h * 0.05, dims.d / 2 + 0.03, { noShadow: true });
  return g;
}

function buildSparePart(prop, def, dims) {
  const g = new THREE.Group();
  const metal = matMetal('#94a3b8', 0.4, 0.75);
  addBox(g, P('#475569', 0.6, 0.3), dims.w * 0.95, dims.h * 0.55, dims.d * 0.9, 0, -dims.h * 0.18, 0);
  addCyl(g, metal, dims.w * 0.28, dims.w * 0.28, dims.h * 0.35, 0, dims.h * 0.32, 0, { seg: 14 });
  addCyl(g, P('#f59e0b', 0.5, 0.2), dims.w * 0.12, dims.w * 0.12, dims.h * 0.42, 0, dims.h * 0.36, 0, { seg: 10 });
  addCyl(g, metal, dims.w * 0.14, dims.w * 0.14, dims.d * 0.96, dims.w * 0.3, -dims.h * 0.15, 0, { rx: Math.PI / 2, seg: 10 });
  return g;
}

function buildChicken(prop, def, dims) {
  const g = new THREE.Group();
  const white = P('#f8fafc', 0.92, 0);
  addSphere(g, white, dims.h * 0.42, 0, -dims.h * 0.05, 0, 1.0, 0.95, 1.25);
  addSphere(g, white, dims.h * 0.24, 0, dims.h * 0.28, -dims.d * 0.3);
  addBox(g, P('#f97316', 0.6, 0), dims.w * 0.14, dims.h * 0.1, dims.d * 0.22, 0, dims.h * 0.26, -dims.d * 0.5, { noShadow: true });
  addBox(g, P('#dc2626', 0.6, 0), dims.w * 0.1, dims.h * 0.12, dims.d * 0.14, 0, dims.h * 0.44, -dims.d * 0.28, { noShadow: true });
  for (const sx of [-1, 1]) {
    addSphere(g, P('#111827', 0.3, 0), dims.w * 0.04, sx * dims.w * 0.15, dims.h * 0.32, -dims.d * 0.46, 1, 1, 1);
    addBox(g, P('#f97316', 0.6, 0), 0.05, dims.h * 0.2, 0.05, sx * dims.w * 0.16, -dims.h * 0.42, 0, { noShadow: true });
    addBox(g, white, dims.w * 0.1, dims.h * 0.28, dims.d * 0.4, sx * dims.w * 0.42, 0, 0.04, { noShadow: true });
  }
  return g;
}

function buildRcCar(prop, def, dims) {
  const g = new THREE.Group();
  const col = prop.colorHex || (hashVariant(prop) % 2 ? '#ef4444' : '#3b82f6');
  addBox(g, P(col, 0.35, 0.25), dims.w * 0.86, dims.h * 0.55, dims.d * 0.86, 0, -dims.h * 0.08, 0, { round: true, r: 0.04 });
  addBox(g, P('#0f172a', 0.25, 0.3), dims.w * 0.66, dims.h * 0.34, dims.d * 0.42, 0, dims.h * 0.26, 0.02);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(g, P('#111827', 0.8, 0), dims.h * 0.28, dims.h * 0.28, dims.w * 0.14, sx * dims.w * 0.42, -dims.h * 0.34, sz * dims.d * 0.3, { rz: Math.PI / 2, seg: 10 });
  addBox(g, matMetal('#cbd5e1', 0.4, 0.7), 0.02, dims.h * 0.7, 0.02, dims.w * 0.2, dims.h * 0.5, dims.d * 0.2, { noShadow: true });
  return g;
}

function buildFoamBall(prop, def, dims) {
  const g = new THREE.Group();
  addSphere(g, P('#f43f5e', 0.75, 0), dims.w * 0.46, 0, 0, 0);
  addBox(g, P('#fde047', 0.7, 0), dims.w * 0.92, dims.h * 0.23, dims.d * 0.08, 0, 0, 0, { noShadow: true });
  return g;
}

function buildScrapPile(prop, def, dims) {
  const g = new THREE.Group();
  const m1 = matMetal('#64748b', 0.6, 0.6), m2 = matMetal('#94a3b8', 0.45, 0.65);
  addBox(g, m1, dims.w * 0.7, dims.h * 0.35, dims.d * 0.65, -0.05, -dims.h * 0.26, 0, { ry: 0.3 });
  addBox(g, m2, dims.w * 0.55, dims.h * 0.28, dims.d * 0.5, 0.12, -dims.h * 0.1, 0.06, { ry: -0.4 });
  addCyl(g, P('#b45309', 0.5, 0.5), 0.09, 0.09, dims.w * 0.8, 0.0, 0.05, -0.04, { rz: 1.2 });
  addBox(g, P('#475569', 0.55, 0.5), dims.w * 0.4, dims.h * 0.2, dims.d * 0.4, -0.08, dims.h * 0.12, 0.04, { ry: 0.8 });
  return g;
}

function buildTrashBag(prop, def, dims) {
  const g = new THREE.Group();
  const mat = P('#1f2937', 0.62, 0.05);
  addSphere(g, mat, dims.w * 0.5, 0, -dims.h * 0.08, 0, 1.0, 0.9, 1.0);
  addCyl(g, mat, 0.06, 0.12, dims.h * 0.28, 0, dims.h * 0.38, 0, { seg: 8 });
  addSphere(g, mat, 0.07, 0.06, dims.h * 0.52, 0.02, 1, 1, 1);
  return g;
}

function buildParcelPacked(prop, def, dims) {
  const g = new THREE.Group();
  addBox(g, matCardboard('light'), dims.w, dims.h, dims.d, 0, 0, 0, { round: true, r: 0.04 });
  addBox(g, matTape('#d7b47b', 0.5), dims.w * 0.16, 0.012, dims.d * 1.01, 0, dims.h / 2 + 0.008, 0, { noShadow: true });
  addBox(g, matTape('#f8fafc', 0.8), dims.w * 0.5, dims.h * 0.34, 0.012, dims.w * 0.18, -dims.h * 0.05, dims.d / 2 + 0.012, { noShadow: true });
  return g;
}

function buildHugeParcel(prop, def, dims) {
  const g = new THREE.Group();
  addBox(g, matCardboard('light'), dims.w, dims.h, dims.d, 0, 0, 0, { round: true, r: 0.06 });
  addBox(g, matTape('#d7b47b', 0.5), dims.w * 0.14, 0.02, dims.d * 1.01, 0, dims.h / 2 + 0.012, 0, { noShadow: true });
  addBox(g, matTape('#ef4444', 0.7), dims.w * 0.82, dims.h * 0.16, 0.014, 0, -dims.h * 0.22, dims.d / 2 + 0.014, { noShadow: true });
  addBox(g, P('#f8fafc', 0.85, 0), dims.w * 0.4, dims.h * 0.26, 0.016, dims.w * 0.2, dims.h * 0.12, dims.d / 2 + 0.014, { noShadow: true });
  addBox(g, matTape('#d7b47b', 0.5), dims.w * 0.018, dims.h * 1.004, dims.d * 1.004, 0, 0, 0, { noShadow: true });
  addCracks(g, dims.w, dims.h, dims.d);
  return g;
}

function buildScrapBarrel(prop, def, dims) {
  const g = new THREE.Group();
  const mat = P('#78716c', 0.62, 0.55);
  addCyl(g, mat, dims.w * 0.46, dims.w * 0.46, dims.h, 0, 0, 0, { seg: 16 });
  for (const y of [-dims.h * 0.28, dims.h * 0.28]) addCyl(g, P('#57534e', 0.55, 0.6), dims.w * 0.49, dims.w * 0.49, 0.06, 0, y, 0, { seg: 16, noShadow: true });
  addBox(g, P('#b45309', 0.7, 0.2), dims.w * 0.5, dims.h * 0.2, 0.02, 0.03, 0.02, dims.w * 0.42, { noShadow: true });
  return g;
}

// ---------------------------------------------------------------- V3.0: Lustige Gegenstände
function buildInflatableSofa(prop, def, dims) {
  const g = new THREE.Group();
  const col = prop.colorHex || '#f472b6';
  const vinyl = P(col, 0.32, 0.08, { transparent: false });
  const light = P('#fef3c7', 0.35, 0.05);
  const w = dims.w, h = dims.h, d = dims.d;
  addBox(g, vinyl, w * 0.96, h * 0.32, d * 0.92, 0, -h * 0.28, 0, { round: true, r: 0.12, seg: 3 });
  addBox(g, vinyl, w * 0.94, h * 0.66, d * 0.28, 0, h * 0.12, -d * 0.34, { round: true, r: 0.12, seg: 3 });
  addCyl(g, vinyl, h * 0.2, h * 0.2, d * 0.86, -w * 0.46, -h * 0.02, 0, { seg: 12, rx: Math.PI / 2 });
  addCyl(g, vinyl, h * 0.2, h * 0.2, d * 0.86, w * 0.46, -h * 0.02, 0, { seg: 12, rx: Math.PI / 2 });
  addBox(g, light, w * 0.42, h * 0.06, d * 0.42, -w * 0.22, h * 0.02, 0, { round: true, r: 0.04, noShadow: true });
  addBox(g, light, w * 0.42, h * 0.06, d * 0.42, w * 0.22, h * 0.02, 0, { round: true, r: 0.04, noShadow: true });
  return g;
}
function buildBallV3(prop, def, dims, colorA, colorB) {
  const g = new THREE.Group();
  const r = Math.min(dims.w, dims.h, dims.d) * 0.5;
  const a = P(colorA, 0.38, 0.02);
  addSphere(g, a, r, 0, 0, 0, 1, 1, 1, { wide: 18, high: 12 });
  const b = P(colorB, 0.42, 0.02);
  addRing(g, b, r * 0.98, r * 0.07, 0, 0, 0, { rx: 0, tubularSeg: 24 });
  addRing(g, b, r * 0.98, r * 0.07, 0, 0, 0, { rx: Math.PI / 2, tubularSeg: 24 });
  addSphere(g, P('#ffffff', 0.3, 0.05), r * 0.97, 0, 0, 0, 0.16, 0.16, 0.16, { noShadow: true });
  return g;
}
function buildMegaBall(prop, def, dims) { return buildBallV3(prop, def, dims, prop.colorHex || '#ef4444', '#fef08a'); }
function buildBounceBall(prop, def, dims) { return buildBallV3(prop, def, dims, prop.colorHex || '#38bdf8', '#ffffff'); }
function buildShoppingCartV3(prop, def, dims) {
  const g = new THREE.Group();
  const metal = matMetal('#cbd5e1', 0.35, 0.72), dark = P('#334155', 0.55, 0.35), col = P(prop.colorHex || '#f97316', 0.5, 0.15);
  const w = dims.w, h = dims.h, d = dims.d, y0 = -h * 0.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, metal, 0.035, h * 0.62, 0.035, sx * w * 0.42, y0 + h * 0.44, sz * d * 0.42, { noShadow: true });
  for (const yy of [0.42, 0.7, 0.95]) {
    addBox(g, metal, w * 0.88, 0.03, 0.03, 0, y0 + h * yy, -d * 0.42); addBox(g, metal, w * 0.88, 0.03, 0.03, 0, y0 + h * yy, d * 0.42);
    addBox(g, metal, 0.03, 0.03, d * 0.86, -w * 0.42, y0 + h * yy, 0); addBox(g, metal, 0.03, 0.03, d * 0.86, w * 0.42, y0 + h * yy, 0);
  }
  addBox(g, dark, w * 0.94, h * 0.05, d * 0.9, 0, y0 + h * 0.18, 0);
  addBox(g, col, w * 0.95, 0.07, 0.07, 0, y0 + h * 0.95, -d * 0.48, { round: true, r: 0.03 });
  addBox(g, col, 0.06, h * 0.2, 0.06, -w * 0.45, y0 + h * 0.86, -d * 0.46); addBox(g, col, 0.06, h * 0.2, 0.06, w * 0.45, y0 + h * 0.86, -d * 0.46);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(g, dark, 0.055, 0.055, 0.05, sx * w * 0.36, y0 + 0.06, sz * d * 0.36, { seg: 10, rz: Math.PI / 2 });
  addBox(g, P('#f8fafc', 0.7, 0.05), w * 0.42, 0.16, 0.02, 0, y0 + h * 0.55, -d * 0.431, { noShadow: true });
  return g;
}
function buildToyCar(prop, def, dims) {
  const g = new THREE.Group();
  const col = P(prop.colorHex || '#ef4444', 0.32, 0.25), dark = P('#1e293b', 0.6, 0.3), glass = P('#7dd3fc', 0.15, 0.5), light = P('#fef9c3', 0.3, 0.1, { emissive: '#fde047', emissiveIntensity: 0.4 });
  const w = dims.w, h = dims.h, d = dims.d;
  addBox(g, col, w, h * 0.52, d * 0.94, 0, -h * 0.08, 0, { round: true, r: 0.05, seg: 2 });
  addBox(g, col, w * 0.82, h * 0.4, d * 0.46, 0, h * 0.3, -d * 0.04, { round: true, r: 0.05, seg: 2 });
  addBox(g, glass, w * 0.7, h * 0.24, 0.02, 0, h * 0.32, d * 0.2, { noShadow: true });
  addBox(g, dark, w * 0.94, 0.05, d * 0.16, 0, -h * 0.28, d * 0.42, { noShadow: true });
  for (const sx of [-1, 1]) {
    addCyl(g, dark, h * 0.32, h * 0.32, w * 0.2, sx * w * 0.48, -h * 0.26, d * 0.28, { seg: 12, rz: Math.PI / 2 });
    addCyl(g, dark, h * 0.32, h * 0.32, w * 0.2, sx * w * 0.48, -h * 0.26, -d * 0.28, { seg: 12, rz: Math.PI / 2 });
    addBox(g, light, w * 0.22, h * 0.14, 0.03, sx * w * 0.3, -h * 0.02, d * 0.47, { noShadow: true });
  }
  addCyl(g, dark, 0.012, 0.012, h * 0.8, w * 0.3, h * 0.65, -d * 0.2, { seg: 6, rx: 0.25, noShadow: true });
  return g;
}
function buildRollingBin(prop, def, dims) {
  const g = new THREE.Group();
  const col = P(prop.colorHex || '#16a34a', 0.62, 0.08), dark = P('#1f2937', 0.62, 0.15);
  const r = Math.min(dims.w, dims.d) * 0.46, h = dims.h;
  addCyl(g, col, r * 1.06, r * 0.86, h * 0.86, 0, -h * 0.06, 0, { seg: 16 });
  addCyl(g, dark, r * 1.12, r * 1.12, h * 0.1, 0, h * 0.43, 0, { seg: 16 });
  addBox(g, dark, r * 0.9, h * 0.08, 0.12, 0, h * 0.5, -r * 0.74, { round: true, r: 0.03 });
  for (const sx of [-1, 1]) addCyl(g, dark, h * 0.11, h * 0.11, 0.09, sx * r * 0.95, -h * 0.48, -r * 0.55, { seg: 12, rz: Math.PI / 2 });
  addBox(g, P('#e2e8f0', 0.75, 0.02), r * 0.7, h * 0.22, 0.02, 0, -h * 0.02, r * 1.0, { noShadow: true });
  return g;
}
function buildConfettiCannon(prop, def, dims) {
  const g = new THREE.Group();
  const col = P(prop.colorHex || '#e11d48', 0.42, 0.3), gold = P('#facc15', 0.35, 0.5), dark = P('#1e293b', 0.55, 0.3);
  const w = dims.w, h = dims.h, d = dims.d, y0 = -h * 0.5;
  addCyl(g, dark, w * 0.46, w * 0.5, 0.1, 0, y0 + 0.05, 0, { seg: 14 });
  addBox(g, col, w * 0.46, h * 0.34, d * 0.46, 0, y0 + h * 0.22, 0, { round: true, r: 0.06, seg: 2 });
  addCyl(g, gold, w * 0.26, w * 0.3, h * 0.66, 0, y0 + h * 0.66, 0, { seg: 14, rx: 0.42 });
  addRing(g, P('#fef08a', 0.3, 0.35), w * 0.28, w * 0.04, 0, y0 + h * 0.86, -d * 0.2, { rx: 0.42 + Math.PI / 2, tubularSeg: 16 });
  for (const sx of [-1, 1]) addCyl(g, dark, 0.08, 0.08, 0.07, sx * w * 0.32, y0 + 0.07, 0, { seg: 10, rz: Math.PI / 2 });
  addBox(g, P('#fde047', 0.6, 0.1, { emissive: '#facc15', emissiveIntensity: 0.25 }), w * 0.28, 0.05, 0.02, 0, y0 + h * 0.3, d * 0.235, { noShadow: true });
  return g;
}
function buildTrampoline(prop, def, dims) {
  const g = new THREE.Group();
  const r = Math.min(dims.w, dims.d) * 0.5, h = dims.h;
  addCyl(g, P('#111827', 0.92, 0.02), r * 0.88, r * 0.88, 0.05, 0, h * 0.28, 0, { seg: 24 });
  addRing(g, P(prop.colorHex || '#38bdf8', 0.5, 0.15), r * 0.94, 0.07, 0, h * 0.32, 0, { tubularSeg: 28 });
  addRing(g, P('#facc15', 0.45, 0.25), r * 0.92, 0.03, 0, h * 0.3, 0, { tubularSeg: 24 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; addCyl(g, P('#64748b', 0.5, 0.55), 0.045, 0.045, h * 0.62, Math.cos(a) * r * 0.72, -h * 0.05, Math.sin(a) * r * 0.72, { seg: 8 }); }
  return g;
}
function buildMagnetPlatform(prop, def, dims) {
  const g = new THREE.Group();
  const w = dims.w, h = dims.h, d = dims.d, col = prop.colorHex || '#7c3aed';
  const base = P('#334155', 0.45, 0.55), glow = P(col, 0.3, 0.35, { emissive: col, emissiveIntensity: 0.45 }), cyan = P('#22d3ee', 0.3, 0.2, { emissive: '#22d3ee', emissiveIntensity: 0.55 });
  addBox(g, base, w, h * 0.62, d, 0, 0, 0, { round: true, r: 0.07, seg: 2 });
  addBox(g, glow, w * 0.86, h * 0.16, d * 0.86, 0, h * 0.38, 0, { round: true, r: 0.04, noShadow: true });
  addBox(g, cyan, w * 0.5, h * 0.1, d * 0.5, 0, h * 0.48, 0, { round: true, r: 0.03, noShadow: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(g, glow, 0.11, 0.13, h * 0.5, sx * w * 0.36, h * 0.42, sz * d * 0.36, { seg: 12 });
  return g;
}
function buildGiantPlush(prop, def, dims) {
  const g = new THREE.Group();
  const w = dims.w, h = dims.h, d = dims.d, y0 = -h * 0.5;
  const fur = matFabric(prop.colorHex || '#d97706', 0.98), cream = matFabric('#fde68a', 0.98), dark = P('#1f2937', 0.5, 0.05);
  addSphere(g, fur, w * 0.44, 0, y0 + h * 0.34, 0, 1, 1.05, d / w * 0.86, { wide: 14, high: 10 });
  addSphere(g, fur, w * 0.36, 0, y0 + h * 0.76, 0, 1, 1, d / w * 0.8, { wide: 14, high: 10 });
  for (const sx of [-1, 1]) {
    addSphere(g, fur, w * 0.14, sx * w * 0.3, y0 + h * 0.94, 0, 1, 1, 0.65, { wide: 10, high: 8 });
    addSphere(g, cream, w * 0.1, sx * w * 0.31, y0 + h * 0.95, 0.03, 1, 1, 0.5, { wide: 8, high: 6, noShadow: true });
    addSphere(g, fur, w * 0.17, sx * w * 0.46, y0 + h * 0.5, 0, 0.75, 1.15, 0.75, { wide: 10, high: 8 });
    addSphere(g, fur, w * 0.2, sx * w * 0.22, y0 + h * 0.06, 0.04, 0.9, 0.8, 1, { wide: 10, high: 8 });
    addSphere(g, dark, w * 0.035, sx * w * 0.13, y0 + h * 0.82, d * 0.3, 1, 1, 0.6, { wide: 8, high: 6, noShadow: true });
  }
  addSphere(g, cream, w * 0.17, 0, y0 + h * 0.69, d * 0.28, 1.05, 0.8, 0.62, { wide: 12, high: 8, noShadow: true });
  addSphere(g, dark, w * 0.055, 0, y0 + h * 0.72, d * 0.4, 1, 0.8, 0.6, { wide: 8, high: 6, noShadow: true });
  addBox(g, P('#ef4444', 0.7, 0.02), w * 0.3, h * 0.07, 0.02, 0, y0 + h * 0.57, d * 0.355, { round: true, r: 0.03, noShadow: true });
  return g;
}

const BUILDERS = {
  inflatable_sofa: buildInflatableSofa,
  mega_ball: buildMegaBall,
  bounce_ball: buildBounceBall,
  shopping_cart: buildShoppingCartV3,
  toy_car: buildToyCar,
  rolling_bin: buildRollingBin,
  confetti_cannon: buildConfettiCannon,
  trampoline: buildTrampoline,
  magnet_platform: buildMagnetPlatform,
  giant_plush: buildGiantPlush,
  box_small: buildCardbox,
  box_medium: buildCardbox,
  box_large: buildCardbox,
  package_fragile: buildCardbox,
  parcel_sort: buildCardbox,
  heavy_crate: buildCrate,
  pallet: buildPallet,
  barrel: buildBarrel,
  office_chair: buildChair,
  table: buildTable,
  desk_small: buildDeskSmall,
  trash_bin: buildTrashBin,
  traffic_cone: buildCone,
  toolbox: buildToolbox,
  sofa: buildSofa,
  cabinet: buildCabinet,
  cart_shopping: buildShoppingCart,
  cart_transport: buildTransportCart,
  rack_unit: buildRackUnit,
  debris: buildDebris,
  paper_ball: buildPaperBall,
  shipping_container: buildShippingContainer,
  shipping_container_small: buildShippingContainer,
  cold_box: buildColdBox,
  document_box: buildBriefcase,
  spare_part: buildSparePart,
  chicken: buildChicken,
  rc_car: buildRcCar,
  foam_ball: buildFoamBall,
  scrap_pile: buildScrapPile,
  trash_bag: buildTrashBag,
  parcel_packed: buildParcelPacked,
  huge_parcel: buildHugeParcel,
  scrap_barrel: buildScrapBarrel,
};

const SIMPLE = {
  box_small: simpleCardbox,
  box_medium: simpleCardbox,
  box_large: simpleCardbox,
  package_fragile: simpleCardbox,
  parcel_sort: simpleCardbox,
  heavy_crate: simpleCrate,
  pallet: simplePallet,
  barrel: simpleBarrel,
  office_chair: simpleChair,
  table: simpleTable,
  desk_small: simpleDeskSmall,
  sofa: simpleSofa,
  cabinet: simpleCabinet,
  cart_shopping: simpleShoppingCart,
  cart_transport: simpleTransportCart,
  rack_unit: simpleRackUnit,
};

