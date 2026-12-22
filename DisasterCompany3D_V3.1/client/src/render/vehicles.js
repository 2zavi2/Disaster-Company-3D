// Disaster Company 3D – prozedurale Fahrzeugmodelle (Gabelstapler, Palettenheber, Lieferwagen).
// group-Ursprung = Bodenmitte, Forward = lokales -Z. Alle Maße stammen aus VEHICLE_DEFS.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEHICLE_DEFS } from '../../../shared/layout.js';
import { createTextures } from './textures.js';

let TEX = null;
function getTex() {
  if (TEX === null) {
    try { TEX = createTextures() || {}; } catch { TEX = {}; }
  }
  return TEX;
}

const GEO = new Map();
const MATS = new Map();
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

let UNIT_BOX = null;
let PLANE = null;
function unitBox() { if (!UNIT_BOX) UNIT_BOX = new THREE.BoxGeometry(1, 1, 1); return UNIT_BOX; }
function planeGeo() { if (!PLANE) PLANE = new THREE.PlaneGeometry(1, 1); return PLANE; }

function roundedGeo(w, h, d, radius = 0.04, seg = 2) {
  const m = Math.min(w, h, d);
  const rr = Math.max(0.004, Math.min(radius, m * 0.46));
  const key = `rb|${r3(w)}|${r3(h)}|${r3(d)}|${r3(rr)}|${seg}`;
  let g = GEO.get(key);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, seg, rr); GEO.set(key, g); }
  return g;
}

function cylGeo(rt, rb, h, seg = 16, open = false) {
  const key = `cy|${r3(rt)}|${r3(rb)}|${r3(h)}|${seg}|${open ? 1 : 0}`;
  let g = GEO.get(key);
  if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); GEO.set(key, g); }
  return g;
}

function torusGeo(radius, tube, radialSeg = 8, tubularSeg = 20, arc = Math.PI * 2) {
  const key = `to|${r3(radius)}|${r3(tube)}|${radialSeg}|${tubularSeg}|${r3(arc)}`;
  let g = GEO.get(key);
  if (!g) { g = new THREE.TorusGeometry(radius, tube, radialSeg, tubularSeg, arc); GEO.set(key, g); }
  return g;
}

function sphereGeo(w = 14, h = 10) {
  const key = `sp|${w}|${h}`;
  let g = GEO.get(key);
  if (!g) { g = new THREE.SphereGeometry(1, w, h); GEO.set(key, g); }
  return g;
}

function M(key, make) {
  let m = MATS.get(key);
  if (!m) { m = make(); MATS.set(key, m); }
  return m;
}

function P(color, rough = 0.75, metal = 0.05, extra = null) {
  const ek = extra ? JSON.stringify(extra) : '';
  return M(`p|${color}|${rough}|${metal}|${ek}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) }));
}

function matMetal(color = '#9aa6b2', rough = 0.38, metal = 0.78) {
  return M(`metal|${color}|${rough}|${metal}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
}

function matTire() {
  return M('tire', () => new THREE.MeshStandardMaterial({ color: '#1b1e22', roughness: 0.94, metalness: 0.02 }));
}

function matStripe() {
  return M('vanStripe', () => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 128);
    // Orangefarbenes Schrägband mit dunkler Kontur
    g.fillStyle = '#f07a1f';
    g.beginPath(); g.moveTo(40, 128); g.lineTo(138, 0); g.lineTo(512, 0); g.lineTo(512, 128); g.closePath(); g.fill();
    g.fillStyle = '#c95c10';
    g.beginPath(); g.moveTo(16, 128); g.lineTo(114, 0); g.lineTo(140, 0); g.lineTo(42, 128); g.closePath(); g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'italic bold 58px Arial, sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('DC3D', 190, 50);
    g.font = 'bold 24px Arial, sans-serif';
    g.fillText('EXPRESS', 192, 92);
    // Zwei weiße Zierstreifen
    g.fillStyle = '#ffffff'; g.fillRect(380, 22, 118, 10); g.fillRect(380, 96, 118, 10);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: tx, transparent: true, roughness: 0.55, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  });
}

function textPlate(text, bg = '#1f2937', fg = '#ffffff', w = 256, h = 64, size = 36, italic = false) {
  const key = `txt|${text}|${bg}|${fg}|${w}|${h}|${size}|${italic}`;
  return M(key, () => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } else g.clearRect(0, 0, w, h);
    g.fillStyle = fg; g.font = `${italic ? 'italic ' : ''}bold ${size}px Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: tx, transparent: !bg, roughness: 0.7, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  });
}

function addBox(parent, mat, w, h, d, x = 0, y = 0, z = 0, o = {}) {
  const geo = o.round ? roundedGeo(w, h, d, o.r ?? 0.04, o.seg ?? 2) : unitBox();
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

function addCyl(parent, mat, rt, rb, h, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(cylGeo(rt, rb, h, o.seg ?? 16, !!o.open), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  if (o.noShadow) m.userData.noShadow = true;
  parent.add(m);
  return m;
}

function addSphere(parent, mat, r, x, y, z, sx = 1, sy = 1, sz = 1, o = {}) {
  const m = new THREE.Mesh(sphereGeo(o.wide ?? 14, o.high ?? 10), mat);
  m.scale.set(r * sx, r * sy, r * sz);
  m.position.set(x, y, z);
  if (o.noShadow) m.userData.noShadow = true;
  parent.add(m);
  return m;
}

function addTorus(parent, mat, radius, tube, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(torusGeo(radius, tube, o.radialSeg ?? 8, o.tubularSeg ?? 20, o.arc ?? Math.PI * 2), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  if (o.noShadow) m.userData.noShadow = true;
  parent.add(m);
  return m;
}

function addPlane(parent, mat, w, h, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(planeGeo(), mat);
  m.scale.set(w, h, 1);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.userData.noShadow = true;
  parent.add(m);
  return m;
}

/**
 * Fasst statische Meshes eines Knotens je Material (und Schatten-Flag) zu einem Mesh zusammen.
 * Dadurch bleiben die Modelle sehr detailliert, verursachen aber nur wenige Draw-Calls.
 * Knoten mit userData.noMerge (Räder, Gabelträger, Türen, Deichsel) bleiben unangetastet.
 */
function mergeStatic(root) {
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const tmp = new THREE.Matrix4();
  const buckets = new Map();
  const remove = [];
  (function walk(node) {
    for (const child of [...node.children]) {
      if (child.userData.noMerge) continue;
      if (child.isMesh) {
        const mat = child.material;
        if (!mat || Array.isArray(mat)) continue;
        const no = child.userData.noShadow === true;
        const key = `${mat.uuid}|${no ? 1 : 0}`;
        let b = buckets.get(key);
        if (!b) { b = { mat, no, geos: [] }; buckets.set(key, b); }
        const src = child.geometry.clone();
        tmp.multiplyMatrices(inv, child.matrixWorld);
        src.applyMatrix4(tmp);
        const ng = src.index ? src.toNonIndexed() : src;
        if (ng !== src) src.dispose();
        b.geos.push(ng);
        remove.push(child);
      } else {
        walk(child);
      }
    }
  })(root);
  for (const m of remove) m.removeFromParent();
  let merged = 0;
  for (const b of buckets.values()) {
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (b.geos.length > 1) for (const gg of b.geos) gg.dispose();
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.userData.noShadow = b.no;
    if (!root.userData.mergedGeos) root.userData.mergedGeos = [];
    root.userData.mergedGeos.push(geo);
    root.add(mesh);
    merged++;
  }
  return merged;
}

/** Rad mit Lenk-Pivot (Y) und Roll-Pivot (X), intern je Material zusammengefasst. */
function addWheel(parent, x, y, z, radius, width, hubMat, o = {}) {
  const steerPivot = new THREE.Group();
  steerPivot.position.set(x, y, z);
  steerPivot.userData.noMerge = true;
  parent.add(steerPivot);
  const spin = new THREE.Group();
  spin.userData.noMerge = true;
  steerPivot.add(spin);
  const tireMat = matTire();
  const tire = new THREE.Mesh(cylGeo(radius, radius, width, 20), tireMat);
  tire.rotation.z = Math.PI / 2;
  spin.add(tire);
  // Profilstreifen, damit die Raddrehung sichtbar ist
  if (o.tread !== false) {
    const treadMat = P('#2b2f35', 0.95, 0.02);
    for (const s of [-1, 1]) {
      addBox(spin, treadMat, width * 1.015, 0.03, radius * 0.34, 0, s * (radius - 0.004), 0, { noShadow: true });
    }
  }
  addCyl(spin, hubMat, radius * 0.56, radius * 0.56, width + 0.028, 0, 0, 0, { seg: 14, rz: Math.PI / 2 });
  for (const a of [0, Math.PI / 2]) {
    addBox(spin, hubMat, width + 0.05, 0.042, radius * 1.02, 0, 0, 0, { rx: a });
  }
  addCyl(spin, hubMat, radius * 0.2, radius * 0.2, width + 0.062, 0, 0, 0, { seg: 10, rz: Math.PI / 2 });
  mergeStatic(spin);
  return { steerPivot, spin, steered: !!o.steered, baseSteer: o.baseSteer ?? 0 };
}

function finishShadows(group, shadows) {
  group.traverse((o) => {
    if (o.isMesh) {
      const no = o.userData.noShadow === true;
      o.castShadow = !!shadows && !no;
      o.receiveShadow = !!shadows && !no;
    }
  });
}

// ------------------------------------------------------------------ Gabelstapler

function buildForklift(opts = {}) {
  const shadows = opts.shadows !== false;
  const low = opts.quality === 'low';
  const D = VEHICLE_DEFS.forklift;
  const g = new THREE.Group();

  const orange = P('#f07a1f', 0.5, 0.22);
  const orangeD = P('#cc5d10', 0.55, 0.25);
  const dark = P('#2b313a', 0.58, 0.3);
  const black = P('#20242a', 0.62, 0.25);
  const steel = matMetal('#59636f', 0.4, 0.72);
  const steelD = matMetal('#343c46', 0.42, 0.65);
  const hub = matMetal('#d9a23a', 0.42, 0.5);
  const seatMat = P('#2a2f36', 0.8, 0.04);
  const redLight = P('#b91c1c', 0.4, 0.1, { emissive: '#ff2a2a', emissiveIntensity: 0.55 });
  const beaconMat = P('#ffb020', 0.3, 0.05, { emissive: '#ff8a00', emissiveIntensity: 0.9 });
  const lampMat = P('#fff4d6', 0.3, 0.05, { emissive: '#fff0b8', emissiveIntensity: 0.85 });

  // Chassis und Gegengewicht
  addBox(g, orangeD, 1.04, 0.22, 1.85, 0, 0.42, 0.22, { round: true, r: 0.06 });
  addBox(g, orange, 1.02, 0.5, 1.55, 0, 0.66, 0.28, { round: true, r: 0.085 });
  addBox(g, dark, 1.12, 0.78, 0.42, 0, 0.62, 1.12, { round: true, r: 0.11 });
  addBox(g, dark, 1.0, 0.22, 0.2, 0, 0.9, 1.23, { round: true, r: 0.08 });
  // Warnstreifen am Heck
  addBox(g, orange, 0.17, 0.5, 0.025, -0.3, 0.6, 1.338, { noShadow: true });
  addBox(g, orange, 0.17, 0.5, 0.025, 0.3, 0.6, 1.338, { noShadow: true });
  addBox(g, P('#f2c230', 0.55, 0.1), 1.06, 0.08, 0.03, 0, 0.3, 1.34, { noShadow: true });
  // Rücklichter
  for (const sx of [-1, 1]) addBox(g, redLight, 0.14, 0.09, 0.03, sx * 0.44, 0.93, 1.34, { noShadow: true, round: true, r: 0.02, seg: 1 });
  // Seitliche Logos
  const logo = textPlate('DC3D', '#20242a', '#ffffff', 256, 96, 58, true);
  addPlane(g, logo, 0.52, 0.2, 0.564, 0.67, 0.92, 0, Math.PI / 2);
  addPlane(g, logo, 0.52, 0.2, -0.564, 0.67, 0.92, 0, -Math.PI / 2);

  // Motorhaube / Sitzkonsole
  addBox(g, orange, 0.92, 0.34, 0.82, 0, 0.93, 0.45, { round: true, r: 0.075 });
  addBox(g, orangeD, 0.96, 0.07, 0.86, 0, 1.105, 0.44, { round: true, r: 0.03, seg: 1 });
  // Trittstufen
  for (const sx of [-1, 1]) addBox(g, dark, 0.13, 0.07, 0.56, sx * 0.585, 0.36, 0.06, { round: true, r: 0.025, seg: 1 });

  // Kotflügel
  for (const sx of [-1, 1]) {
    addBox(g, orange, 0.25, 0.085, 0.74, sx * 0.565, 0.64, -0.4, { round: true, r: 0.035 });
    addBox(g, orangeD, 0.25, 0.08, 0.64, sx * 0.565, 0.66, 0.82, { round: true, r: 0.035 });
  }
  // Bodenblech
  addBox(g, black, 0.88, 0.05, 0.44, 0, 0.575, -0.3, { round: true, r: 0.015, seg: 1 });

  // Fahrersitz
  addBox(g, seatMat, 0.52, 0.14, 0.5, 0, 0.975, 0.2, { round: true, r: 0.055 });
  addBox(g, seatMat, 0.52, 0.56, 0.13, 0, 1.26, 0.47, { round: true, r: 0.055, rx: 0.1 });
  addBox(g, orange, 0.04, 0.5, 0.02, 0, 1.26, 0.4, { rx: 0.1, noShadow: true });
  addBox(g, dark, 0.08, 0.2, 0.08, 0, 0.92, 0.4);

  // Überrollbügel
  for (const sx of [-1, 1]) {
    addBox(g, black, 0.065, 1.16, 0.065, sx * 0.5, 1.5, -0.06);
    addBox(g, black, 0.065, 1.16, 0.065, sx * 0.5, 1.5, 0.77);
  }
  addBox(g, black, 1.2, 0.08, 1.1, 0, 2.1, 0.355, { round: true, r: 0.03 });
  for (const z of [-0.05, 0.18, 0.42, 0.66, 0.76]) addBox(g, dark, 1.08, 0.03, 0.06, 0, 2.15, z);
  addBox(g, dark, 1.0, 0.045, 0.05, 0, 1.95, 0.77);
  // Rundumleuchte
  addCyl(g, black, 0.085, 0.1, 0.06, -0.37, 2.17, 0.42, { seg: 12 });
  addCyl(g, beaconMat, 0.07, 0.082, 0.1, -0.37, 2.25, 0.42, { seg: 12, noShadow: true });
  addSphere(g, beaconMat, 0.071, -0.37, 2.3, 0.42, 1, 0.6, 1, { noShadow: true });
  // Arbeitsscheinwerfer
  for (const sx of [-1, 1]) {
    addBox(g, black, 0.23, 0.14, 0.09, sx * 0.36, 2.02, -0.16, { round: true, r: 0.025, seg: 1 });
    addBox(g, lampMat, 0.19, 0.1, 0.02, sx * 0.36, 2.02, -0.205, { noShadow: true });
  }

  // Lenksäule und Lenkrad
  addCyl(g, steelD, 0.035, 0.04, 0.48, 0, 1.13, -0.17, { seg: 10, rx: 0.63 });
  addTorus(g, black, 0.16, 0.027, 0, 1.275, -0.07, { rx: -1.0, tubularSeg: 20 });
  addCyl(g, dark, 0.045, 0.045, 0.03, 0, 1.275, -0.07, { seg: 10, rx: -1.0 + Math.PI / 2 });
  addBox(g, black, 0.5, 0.17, 0.13, 0, 1.0, -0.37, { round: true, r: 0.035 });
  addBox(g, P('#34d399', 0.4, 0.1, { emissive: '#34d399', emissiveIntensity: 0.6 }), 0.05, 0.03, 0.015, 0.14, 1.05, -0.315, { noShadow: true });

  // Hubmast
  const mz = D.mastZ;
  for (const sx of [-1, 1]) {
    addBox(g, steelD, 0.085, 2.36, 0.15, sx * 0.43, 1.3, mz);
    addBox(g, steel, 0.06, 2.12, 0.1, sx * 0.3, 1.26, mz - 0.075);
    addBox(g, steelD, 0.025, 1.75, 0.025, sx * 0.19, 1.5, mz - 0.09, { noShadow: true });
  }
  addBox(g, orange, 0.95, 0.12, 0.15, 0, 0.2, mz, { round: true, r: 0.03, seg: 1 });
  addBox(g, orange, 0.95, 0.1, 0.15, 0, 1.58, mz, { round: true, r: 0.03, seg: 1 });
  addBox(g, orange, 0.95, 0.13, 0.16, 0, 2.45, mz, { round: true, r: 0.03, seg: 1 });
  addCyl(g, steel, 0.06, 0.06, 1.95, 0, 1.24, mz + 0.03, { seg: 12 });
  addCyl(g, steelD, 0.085, 0.085, 0.26, 0, 2.22, mz + 0.03, { seg: 12 });
  addBox(g, steelD, 0.9, 0.08, 0.04, 0, 0.28, mz - 0.1);

  // Gabelträger (hebt und neigt)
  const carriage = new THREE.Group();
  carriage.position.set(0, 0, mz - 0.06);
  carriage.userData.noMerge = true;
  g.add(carriage);
  const tiltGroup = new THREE.Group();
  tiltGroup.position.set(0, 0.45, 0);
  carriage.add(tiltGroup);
  addBox(tiltGroup, orangeD, 1.02, 0.68, 0.06, 0, 0, 0, { round: true, r: 0.025 });
  addBox(tiltGroup, steelD, 0.9, 0.05, 0.03, 0, 0.27, 0.045, { noShadow: true });
  addBox(tiltGroup, steelD, 0.9, 0.05, 0.03, 0, -0.27, 0.045, { noShadow: true });
  for (const sx of [-1, 1]) {
    // Gabelzinken: Oberkante liegt bei y = state.fork
    addBox(tiltGroup, steel, D.forkWidth, 0.055, D.forkLength + 0.06, sx * 0.28, -0.48, -0.67, { round: true, r: 0.022, seg: 1 });
    addBox(tiltGroup, steel, D.forkWidth, 0.16, 0.07, sx * 0.28, -0.39, -0.1, { round: true, r: 0.022, seg: 1 });
    addBox(tiltGroup, P('#d64545', 0.5, 0.2), D.forkWidth + 0.005, 0.062, 0.09, sx * 0.28, -0.478, -1.24, { round: true, r: 0.018, seg: 1, noShadow: true });
  }
  // Führungsschlitten am Mast
  for (const sx of [-1, 1]) addBox(carriage, steel, 0.1, 0.2, 0.12, sx * 0.36, 0.1, -0.04, { round: true, r: 0.02, seg: 1 });

  // Räder
  const wheels = [];
  for (const sx of [-1, 1]) {
    wheels.push(addWheel(g, sx * 0.53, 0.31, -0.42, 0.31, 0.24, hub, { steered: true, tread: !low }));
    wheels.push(addWheel(g, sx * 0.52, 0.28, 0.8, 0.28, 0.22, hub, { tread: !low }));
  }

  mergeStatic(g);
  finishShadows(g, shadows);
  const maxSteer = 0.55;
  function update(dt, time, state = {}) {
    g.position.set(num(state.x), 0, num(state.z));
    g.rotation.y = num(state.yaw);
    const steer = clamp(num(state.steer), -1, 1);
    const fork = clamp(num(state.fork), 0, D.forkMax);
    const tilt = clamp(num(state.tilt), -D.tiltMax, D.tiltMax);
    for (const w of wheels) {
      if (w.steered) w.steerPivot.rotation.y = steer * maxSteer;
      w.spin.rotation.x = -num(state.wheelSpin);
    }
    carriage.position.y = fork;
    tiltGroup.rotation.x = tilt;
    beaconMat.emissiveIntensity = 0.55 + 0.45 * Math.sin(time * 7.5);
  }
  return { group: g, update, _beaconMat: beaconMat };
}

// --------------------------------------------------------------- Palettenheber

function buildPalletJack(opts = {}) {
  const shadows = opts.shadows !== false;
  const low = opts.quality === 'low';
  const D = VEHICLE_DEFS.palletjack;
  const g = new THREE.Group();
  const blue = P('#2f6fd0', 0.5, 0.25);
  const blueD = P('#1f4f9e', 0.52, 0.3);
  const blueL = P('#4b8be8', 0.48, 0.2);
  const steel = matMetal('#6b7682', 0.38, 0.72);
  const steelD = matMetal('#343c46', 0.42, 0.65);
  const black = P('#20242a', 0.62, 0.25);
  const red = P('#d64545', 0.5, 0.2);
  const hubMat = matMetal('#d7dde3', 0.35, 0.7);

  // Pumpenkörper
  addBox(g, blue, 0.46, 0.44, 0.42, 0, 0.34, -0.22, { round: true, r: 0.075 });
  addBox(g, blueD, 0.5, 0.15, 0.44, 0, 0.62, -0.22, { round: true, r: 0.055 });
  addBox(g, blue, 0.36, 0.1, 0.3, 0, 0.72, -0.22, { round: true, r: 0.04 });
  for (const sx of [-1, 1]) {
    addBox(g, blueD, 0.07, 0.24, 0.34, sx * 0.25, 0.36, -0.26, { round: true, r: 0.03, seg: 1 });
    addBox(g, blueL, 0.02, 0.05, 0.38, sx * 0.235, 0.52, -0.22, { round: true, r: 0.008, seg: 1, noShadow: true });
  }
  // Hubzylinder
  addCyl(g, steel, 0.068, 0.075, 0.3, 0, 0.86, -0.23, { seg: 14 });
  addCyl(g, steelD, 0.085, 0.085, 0.08, 0, 1.02, -0.23, { seg: 14 });
  // Seitliches Logo
  const logo = textPlate('DC3D', null, '#ffffff', 192, 64, 42, true);
  addPlane(g, logo, 0.27, 0.09, 0.236, 0.36, -0.22, 0, Math.PI / 2);
  addPlane(g, logo, 0.27, 0.09, -0.236, 0.36, -0.22, 0, -Math.PI / 2);
  // Fußbremse
  addBox(g, black, 0.34, 0.04, 0.09, 0, 0.11, 0.0, { round: true, r: 0.015, seg: 1 });

  // Deichsel (schwenkt mit der Lenkung)
  const steerPivot = new THREE.Group();
  steerPivot.position.set(0, 0.86, -0.245);
  steerPivot.userData.noMerge = true;
  g.add(steerPivot);
  const tiller = new THREE.Group();
  tiller.rotation.x = 0.82;
  steerPivot.add(tiller);
  addBox(tiller, blue, 0.13, 0.2, 0.13, 0, 0.03, 0, { round: true, r: 0.04 });
  addBox(tiller, blueD, 0.085, 0.58, 0.075, 0, 0.32, 0, { round: true, r: 0.032 });
  addBox(tiller, blueL, 0.048, 0.4, 0.028, 0, 0.34, -0.043, { round: true, r: 0.012, seg: 1, noShadow: true });
  addBox(tiller, black, 0.036, 0.07, 0.2, -0.2, 0.585, 0, { round: true, r: 0.015, seg: 1 });
  addBox(tiller, black, 0.036, 0.07, 0.2, 0.2, 0.585, 0, { round: true, r: 0.015, seg: 1 });
  addCyl(tiller, black, 0.036, 0.036, 0.47, 0, 0.585, 0.085, { seg: 12, rz: Math.PI / 2 });
  addCyl(tiller, P('#3a414a', 0.7, 0.05), 0.03, 0.03, 0.26, 0, 0.585, 0.085, { seg: 10, rz: Math.PI / 2 });
  // Steuerhebel für Senken
  addBox(tiller, red, 0.04, 0.15, 0.045, 0.11, 0.45, 0.075, { round: true, r: 0.018, seg: 1 });
  addCyl(tiller, black, 0.012, 0.012, 0.2, 0.11, 0.37, 0.05, { seg: 6, rx: 0.3, noShadow: true });

  // Gabelträger mit Gabeln und Lastrollen (hebt mit state.fork)
  const forks = new THREE.Group();
  forks.userData.noMerge = true;
  g.add(forks);
  addBox(forks, steelD, 0.62, 0.13, 0.12, 0, 0.115, -0.44, { round: true, r: 0.03 });
  addBox(forks, blueD, 0.16, 0.2, 0.14, 0, 0.15, -0.5, { round: true, r: 0.04 });
  const rollers = [];
  for (const sx of [-1, 1]) {
    addBox(forks, steel, 0.14, 0.055, 1.15, sx * 0.24, 0.085, -1.0, { round: true, r: 0.022, seg: 1 });
    addBox(forks, red, 0.142, 0.058, 0.09, sx * 0.24, 0.085, -1.565, { round: true, r: 0.02, seg: 1, noShadow: true });
    addBox(forks, steelD, 0.14, 0.16, 0.075, sx * 0.24, 0.14, -0.45, { round: true, r: 0.025, seg: 1 });
    addBox(forks, steelD, 0.15, 0.04, 0.5, sx * 0.24, 0.062, -0.7, { noShadow: true });
    // Lastrollen
    const rp = new THREE.Group();
    rp.position.set(sx * 0.24, 0.062, -1.44);
    rp.userData.noMerge = true;
    forks.add(rp);
    const spin = new THREE.Group();
    spin.userData.noMerge = true;
    rp.add(spin);
    const tireMat = matTire();
    const tire = new THREE.Mesh(cylGeo(0.06, 0.06, 0.095, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    spin.add(tire);
    addCyl(spin, hubMat, 0.03, 0.03, 0.105, 0, 0, 0, { seg: 10, rz: Math.PI / 2 });
    for (const a of [0, Math.PI / 2]) addBox(spin, hubMat, 0.075, 0.022, 0.066, 0, 0, 0, { rx: a });
    mergeStatic(spin);
    addBox(rp, steelD, 0.125, 0.03, 0.14, 0, 0.052, 0);
    rollers.push(spin);
  }

  // Steuerräder
  const wheels = [];
  for (const sx of [-1, 1]) wheels.push(addWheel(g, sx * 0.1, 0.155, -0.04, 0.155, 0.095, blueL, { steered: true, tread: !low }));

  mergeStatic(g);
  finishShadows(g, shadows);
  function update(dt, time, state = {}) {
    g.position.set(num(state.x), 0, num(state.z));
    g.rotation.y = num(state.yaw);
    const steer = clamp(num(state.steer), -1, 1);
    const fork = clamp(num(state.fork), 0, D.forkMax);
    forks.position.y = fork;
    steerPivot.rotation.y = -steer * 0.55;
    for (const w of wheels) {
      w.steerPivot.rotation.y = -steer * 0.38;
      w.spin.rotation.x = -num(state.wheelSpin);
    }
    for (const sp of rollers) sp.rotation.x = -num(state.wheelSpin) * 1.8;
  }
  return { group: g, update };
}

// ------------------------------------------------------------------ Lieferwagen

function buildVan(opts = {}) {
  const shadows = opts.shadows !== false;
  const low = opts.quality === 'low';
  const D = VEHICLE_DEFS.van;
  const g = new THREE.Group();
  const white = P('#f1f3f5', 0.42, 0.15);
  const whiteD = P('#d9dee4', 0.46, 0.15);
  const orange = P('#f07a1f', 0.5, 0.2);
  const dark = P('#2b313a', 0.58, 0.3);
  const black = P('#1f242b', 0.62, 0.25);
  const glass = P('#15263a', 0.1, 0.45, { emissive: '#0f2238', emissiveIntensity: 0.22 });
  const chrome = matMetal('#c9d1da', 0.28, 0.85);
  const interior = P('#8c97a3', 0.82, 0.05);
  const floorMat = P('#3a4048', 0.88, 0.06);
  const redLight = P('#b91c1c', 0.35, 0.1, { emissive: '#ff2a2a', emissiveIntensity: 0.6 });
  const amberLight = P('#f59e0b', 0.35, 0.05, { emissive: '#f59e0b', emissiveIntensity: 0.55 });
  const headLight = P('#fff6dc', 0.25, 0.05, { emissive: '#fff3c4', emissiveIntensity: 0.95 });
  const interiorLamp = P('#fff3d0', 0.4, 0.05, { emissive: '#ffe8b0', emissiveIntensity: 0.85 });
  const hubMat = matMetal('#cfd6dd', 0.32, 0.75);
  const seatMat = P('#2a2f36', 0.82, 0.04);

  // Fahrgestell
  addBox(g, dark, 1.86, 0.3, 4.46, 0, 0.46, 0.02, { round: true, r: 0.08 });
  for (const sx of [-1, 1]) addBox(g, dark, 0.08, 0.22, 1.2, sx * 0.93, 0.46, 0.2, { round: true, r: 0.03, seg: 1 });

  // Laderaum: Boden (Oberkante exakt 0.62), Wände, Dach, Trennwand
  addBox(g, whiteD, 1.92, 0.1, 2.45, 0, 0.57, 1.03, { round: true, r: 0.02, seg: 1 });
  addBox(g, floorMat, 1.62, 0.012, 1.84, 0, 0.613, 1.0, { noShadow: true });
  for (let i = 0; i < 5; i++) addBox(g, P('#4b535e', 0.86, 0.08), 1.56, 0.008, 0.045, 0, 0.622, 0.22 + i * 0.39, { noShadow: true });
  for (const sx of [-1, 1]) {
    addBox(g, white, 0.16, 1.72, 2.42, sx * 0.9, 1.48, 1.03, { round: true, r: 0.03, seg: 1 });
    for (const z of [0.3, 0.75, 1.25, 1.75]) addBox(g, interior, 0.025, 1.42, 0.06, sx * 0.815, 1.47, z, { noShadow: true });
    // Radkästen innen
    addBox(g, interior, 0.1, 0.3, 0.86, sx * 0.79, 0.77, 1.38, { round: true, r: 0.04, seg: 1, noShadow: true });
  }
  addBox(g, white, 1.94, 0.14, 2.46, 0, 2.31, 1.02, { round: true, r: 0.05 });
  addBox(g, interior, 1.62, 0.025, 2.1, 0, 2.233, 1.0, { noShadow: true });
  addBox(g, interiorLamp, 0.52, 0.025, 0.13, 0, 2.212, 0.95, { noShadow: true });
  addBox(g, white, 1.96, 1.9, 0.14, 0, 1.42, -0.16, { round: true, r: 0.04 });
  // Dachlängsrippen
  for (const sx of [-1, 1]) addBox(g, whiteD, 0.09, 0.035, 2.2, sx * 0.55, 2.385, 1.02, { round: true, r: 0.015, seg: 1, noShadow: true });

  // Heckrahmen, Stoßstange, Beleuchtung
  for (const sx of [-1, 1]) addBox(g, dark, 0.12, 1.74, 0.12, sx * 0.9, 1.48, 2.25, { round: true, r: 0.03, seg: 1 });
  addBox(g, dark, 1.98, 0.2, 0.16, 0, 0.48, 2.35, { round: true, r: 0.06 });
  addBox(g, chrome, 0.72, 0.045, 0.14, 0, 0.59, 2.365, { round: true, r: 0.018, seg: 1 });
  addPlane(g, textPlate('DC 3D 100', '#f8fafc', '#111827', 256, 64, 34), 0.48, 0.115, 0, 0.48, 2.434, 0, 0, 0);
  for (const sx of [-1, 1]) {
    addBox(g, redLight, 0.16, 0.085, 0.035, sx * 0.7, 0.485, 2.434, { round: true, r: 0.02, seg: 1, noShadow: true });
    addBox(g, amberLight, 0.08, 0.085, 0.035, sx * 0.85, 0.485, 2.434, { round: true, r: 0.02, seg: 1, noShadow: true });
  }
  // Rückfahrleuchten
  addBox(g, P('#e8edf2', 0.3, 0.05, { emissive: '#cfd8e3', emissiveIntensity: 0.3 }), 0.1, 0.06, 0.03, 0, 0.485, 2.434, { noShadow: true });

  // Fahrerhaus
  addBox(g, white, 1.9, 0.62, 1.42, 0, 0.94, -0.91, { round: true, r: 0.075 });
  addBox(g, white, 1.88, 0.62, 0.95, 0, 1.08, -1.78, { round: true, r: 0.09 });
  addBox(g, whiteD, 1.9, 0.09, 1.42, 0, 1.26, -0.91, { round: true, r: 0.035, seg: 1 });
  for (const sx of [-1, 1]) {
    // A- und B-Säule, Dachholm
    addBox(g, white, 0.12, 0.94, 0.18, sx * 0.92, 1.7, -1.55, { round: true, r: 0.035 });
    addBox(g, white, 0.12, 0.94, 0.42, sx * 0.92, 1.7, -0.41, { round: true, r: 0.035 });
    addBox(g, white, 0.12, 0.12, 1.25, sx * 0.92, 2.14, -0.92, { round: true, r: 0.03, seg: 1 });
    // Seitenfenster
    addBox(g, black, 0.035, 0.78, 0.92, sx * 0.928, 1.75, -1.06, { round: true, r: 0.03, seg: 1, noShadow: true });
    addBox(g, glass, 0.035, 0.68, 0.84, sx * 0.938, 1.75, -1.06, { round: true, r: 0.025, seg: 1, noShadow: true });
    addBox(g, black, 0.04, 0.7, 0.035, sx * 0.946, 1.75, -1.08, { noShadow: true });
    // Türgriff und Türfugen
    addBox(g, dark, 0.04, 0.055, 0.18, sx * 0.956, 1.44, -0.5, { round: true, r: 0.02, seg: 1 });
    addBox(g, whiteD, 0.02, 0.9, 0.022, sx * 0.957, 1.68, -0.64, { noShadow: true });
    addBox(g, whiteD, 0.02, 0.9, 0.022, sx * 0.957, 1.68, -1.44, { noShadow: true });
    // Außenspiegel
    addBox(g, dark, 0.16, 0.035, 0.035, sx * 1.03, 1.56, -1.42);
    addBox(g, black, 0.1, 0.27, 0.19, sx * 1.11, 1.63, -1.44, { round: true, r: 0.038, seg: 1 });
    addBox(g, glass, 0.016, 0.19, 0.13, sx * 1.058, 1.63, -1.43, { noShadow: true });
  }
  // Windschutzscheibe mit Rahmen
  const ws = new THREE.Group();
  ws.position.set(0, 1.82, -1.5);
  ws.rotation.x = 0.42;
  g.add(ws);
  addBox(ws, glass, 1.7, 0.9, 0.045, 0, 0, 0, { round: true, r: 0.025, seg: 1, noShadow: true });
  addBox(ws, dark, 1.78, 0.075, 0.07, 0, 0.45, -0.025, { round: true, r: 0.02, seg: 1 });
  addBox(ws, dark, 1.78, 0.075, 0.07, 0, -0.45, -0.025, { round: true, r: 0.02, seg: 1 });
  for (const sx of [-1, 1]) addBox(ws, dark, 0.075, 0.9, 0.07, sx * 0.865, 0, -0.025, { round: true, r: 0.02, seg: 1 });
  addBox(ws, black, 0.95, 0.03, 0.025, -0.25, -0.34, 0.035, { rz: 0.1, noShadow: true });
  addBox(ws, black, 0.95, 0.03, 0.025, 0.32, -0.34, 0.035, { rz: 0.1, noShadow: true });
  // Dach des Fahrerhauses
  addBox(g, white, 1.9, 0.16, 1.55, 0, 2.28, -0.87, { round: true, r: 0.07 });
  for (const x of [-0.46, 0, 0.46]) addBox(g, amberLight, 0.1, 0.035, 0.07, x, 2.365, -1.6, { round: true, r: 0.015, seg: 1, noShadow: true });

  // Front: Stoßstange, Kühlergrill, Scheinwerfer
  addBox(g, dark, 1.98, 0.3, 0.26, 0, 0.58, -2.32, { round: true, r: 0.08 });
  addBox(g, chrome, 1.0, 0.035, 0.05, 0, 0.66, -2.445, { round: true, r: 0.015, seg: 1 });
  addBox(g, black, 1.0, 0.22, 0.055, 0, 1.0, -2.268, { round: true, r: 0.035, seg: 1 });
  addBox(g, chrome, 0.86, 0.028, 0.03, 0, 1.045, -2.3, { noShadow: true });
  addBox(g, chrome, 0.86, 0.028, 0.03, 0, 0.985, -2.3, { noShadow: true });
  addBox(g, orange, 1.15, 0.05, 0.02, 0, 1.33, -2.262, { round: true, r: 0.01, seg: 1, noShadow: true });
  for (const sx of [-1, 1]) {
    addBox(g, black, 0.43, 0.25, 0.055, sx * 0.68, 1.08, -2.248, { round: true, r: 0.045, seg: 1 });
    addBox(g, headLight, 0.37, 0.19, 0.06, sx * 0.68, 1.08, -2.278, { round: true, r: 0.04, seg: 1, noShadow: true });
    addBox(g, P('#fff6dc', 0.25, 0.05, { emissive: '#fff3c4', emissiveIntensity: 0.9 }), 0.15, 0.075, 0.04, sx * 0.68, 0.585, -2.458, { round: true, r: 0.025, seg: 1, noShadow: true });
  }

  // Innenraum: Sitze, Lenkrad, Armaturenbrett
  addBox(g, black, 1.62, 0.14, 0.34, 0, 1.32, -1.38, { round: true, r: 0.045 });
  for (const sx of [-1, 1]) {
    addBox(g, seatMat, 0.54, 0.12, 0.52, 0.42 * sx, 1.33, -0.72, { round: true, r: 0.05, seg: 1 });
    addBox(g, seatMat, 0.54, 0.56, 0.12, 0.42 * sx, 1.62, -0.45, { round: true, r: 0.05, seg: 1, rx: 0.1 });
  }
  addTorus(g, black, 0.16, 0.026, 0.42, 1.48, -1.02, { rx: -0.95, tubularSeg: 18 });
  addCyl(g, dark, 0.032, 0.036, 0.38, 0.42, 1.38, -1.2, { rx: 0.68, seg: 10 });
  addBox(g, dark, 0.3, 0.08, 0.2, 0.42, 1.4, -1.28, { round: true, r: 0.03, seg: 1 });

  // Seitliche Werbebanden
  const stripe = matStripe();
  addPlane(g, stripe, 2.15, 0.54, 0.984, 1.2, 1.0, 0, Math.PI / 2);
  addPlane(g, stripe, 2.15, 0.54, -0.984, 1.2, 1.0, 0, -Math.PI / 2);
  addPlane(g, stripe, 1.05, 0.27, 0.953, 0.98, -1.08, 0, Math.PI / 2);
  addPlane(g, stripe, 1.05, 0.27, -0.953, 0.98, -1.08, 0, -Math.PI / 2);
  addBox(g, chrome, 1.55, 0.04, 0.04, 0, 0.75, 2.24, { round: true, r: 0.015, seg: 1 });

  // Radkästen und Räder
  const wheels = [];
  for (const sx of [-1, 1]) {
    for (const z of [-1.52, 1.38]) {
      addBox(g, dark, 0.085, 0.15, 1.0, sx * 0.985, 0.77, z, { round: true, r: 0.06, seg: 1 });
      wheels.push(addWheel(g, sx * 0.9, 0.37, z, 0.37, 0.25, hubMat, { steered: z < 0, tread: !low }));
    }
  }

  // Heckflügeltüren (öffnen nach außen)
  const leafW = 0.84, leafH = 1.58;
  const mkDoor = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.9, 1.45, 2.27);
    pivot.userData.noMerge = true;
    g.add(pivot);
    const cx = -side * leafW / 2;
    addBox(pivot, white, leafW, leafH, 0.06, cx, 0, 0.03, { round: true, r: 0.025, seg: 1 });
    addBox(pivot, whiteD, leafW, 0.09, 0.075, cx, -leafH / 2 + 0.05, 0.03, { round: true, r: 0.02, seg: 1 });
    addBox(pivot, interior, leafW - 0.12, leafH - 0.16, 0.02, cx, 0, -0.01, { noShadow: true });
    // Fenster
    addBox(pivot, black, 0.52, 0.48, 0.022, cx, 0.37, 0.062, { round: true, r: 0.04, seg: 1, noShadow: true });
    addBox(pivot, glass, 0.44, 0.4, 0.024, cx, 0.37, 0.066, { round: true, r: 0.035, seg: 1, noShadow: true });
    // Griff
    addBox(pivot, dark, 0.13, 0.04, 0.055, cx - side * leafW * 0.36, -0.04, 0.085, { round: true, r: 0.018, seg: 1 });
    addBox(pivot, black, 0.06, 0.16, 0.05, cx - side * leafW * 0.36, -0.04, 0.06, { round: true, r: 0.02, seg: 1 });
    // Werbeband
    addPlane(pivot, stripe, leafW * 0.78, 0.22, cx, -0.34, 0.066, 0, 0, 0);
    // Scharniere
    for (const hy of [-0.55, 0.0, 0.55]) addCyl(pivot, chrome, 0.022, 0.022, 0.12, 0, hy, 0.075, { seg: 8 });
    return pivot;
  };
  const doorL = mkDoor(-1);
  const doorR = mkDoor(1);

  mergeStatic(g);
  finishShadows(g, shadows);
  const maxSteer = 0.46;
  function update(dt, time, state = {}) {
    g.position.set(num(state.x), 0, num(state.z));
    g.rotation.y = num(state.yaw);
    const steer = clamp(num(state.steer), -1, 1);
    let open = num(state.doorsOpen, 0);
    if (state.doorsOpen === true) open = 1;
    open = clamp(open, 0, 1);
    doorL.rotation.y = -open * 1.95;
    doorR.rotation.y = open * 1.95;
    for (const w of wheels) {
      if (w.steered) w.steerPivot.rotation.y = steer * maxSteer;
      w.spin.rotation.x = -num(state.wheelSpin) * (0.37 / 0.37);
    }
  }
  return { group: g, update };
}


// ------------------------------------------------------------------ V2-Fahrzeuge

function buildV2Vehicle(type, opts = {}) {
  const shadows = opts.shadows !== false;
  const low = opts.quality === 'low';
  const D = VEHICLE_DEFS[type];
  const g = new THREE.Group();
  const hx = D.halfX, hz = D.halfZ, H = D.height;
  const bodyCol = opts.skinColor || D.color || '#f59e0b';
  const body = P(bodyCol, 0.48, 0.28);
  const bodyD = P('#2b313a', 0.58, 0.3);
  const dark = P('#1f242b', 0.62, 0.28);
  const steel = matMetal('#59636f', 0.4, 0.72);
  const steelD = matMetal('#343c46', 0.42, 0.65);
  const hub = matMetal('#d9a23a', 0.42, 0.5);
  const glass = P('#15263a', 0.1, 0.45, { emissive: '#0f2238', emissiveIntensity: 0.22 });
  const white = P('#f1f5f9', 0.5, 0.1);
  const red = P('#b91c1c', 0.35, 0.1, { emissive: '#ff2a2a', emissiveIntensity: 0.55 });
  const amber = P('#f59e0b', 0.35, 0.05, { emissive: '#f59e0b', emissiveIntensity: 0.75 });
  const headMat = P('#fff4d6', 0.3, 0.05, { emissive: '#fff0b8', emissiveIntensity: 0.85 });
  const hazard = P('#facc15', 0.55, 0.12);
  const wheels = [];
  const maxSteer = 0.5;
  const dynamic = [];

  const addAxles = (r, w, zs, steeredFront = true) => {
    let i = 0;
    for (const z of zs) {
      for (const sx of [-1, 1]) {
        wheels.push(addWheel(g, sx * (hx - w * 0.45), r, z, r, w, hub, { steered: steeredFront && i < 2 }));
      }
      i += 2;
    }
  };
  let forkGroup = null;
  let craneRig = null;
  const brushes = [];
  let rearDoors = null;

  const addCrane = (pivotY, elev, boomLen) => {
    const pivotZ = D.crane.pivotZ;
    addCyl(g, steelD, 0.55, 0.65, 0.5, 0, pivotY + 0.1, pivotZ, { seg: 14 });
    const craneG = new THREE.Group();
    craneG.position.set(0, pivotY + 0.25, pivotZ);
    craneG.userData.noMerge = true;
    g.add(craneG);
    addBox(craneG, bodyD, 1.3, 0.7, 1.5, 0, 0.15, 0.3, { round: true, r: 0.06 });
    addBox(craneG, glass, 0.9, 0.6, 0.08, 0, 0.42, -0.42, { noShadow: true });
    addBox(craneG, amber, 0.24, 0.12, 0.24, 0, 0.62, 0.78, { noShadow: true });
    const boomG = new THREE.Group(); craneG.add(boomG);
    const L = boomLen;
    const dy = Math.sin(elev) * L, dz = -Math.cos(elev) * L;
    const boom = addBox(boomG, body, 0.42, 0.42, Math.hypot(L, 0.3), 0, 0.55 + dy / 2, dz / 2, { round: true, r: 0.05 });
    boom.rotation.x = -Math.atan2(dy, -dz);
    addBox(boomG, hazard, 0.46, 0.08, 0.6, 0, 0.55 + dy * 0.96, dz * 0.96, { rx: boom.rotation.x, noShadow: true });
    const trolley = new THREE.Group(); trolley.userData.noMerge = true; craneG.add(trolley);
    addBox(trolley, steelD, 0.56, 0.22, 0.56, 0, 0, 0, { round: true, r: 0.04 });
    const cableMat = matMetal('#111827', 0.6, 0.4);
    const cable = new THREE.Mesh(cylGeo(0.03, 0.03, 1, 8), cableMat);
    cable.userData.noMerge = true; craneG.add(cable);
    const hookG = new THREE.Group(); hookG.userData.noMerge = true; craneG.add(hookG);
    addBox(hookG, steelD, 0.34, 0.24, 0.34, 0, 0.05, 0, { round: true, r: 0.05 });
    addTorus(hookG, steel, 0.17, 0.045, 0, -0.2, 0, { rx: Math.PI / 2, arc: Math.PI * 1.35 });
    addBox(hookG, hazard, 0.5, 0.08, 0.16, 0, 0.22, 0, { noShadow: true });
    craneRig = { craneG, trolley, cable, hookG, pivotZ, elev, L, pivotY: pivotY + 0.25 };
  };

  if (type === 'truck') {
    addBox(g, bodyD, hx * 1.7, 0.32, hz * 1.9, 0, 0.62, 0, { round: true, r: 0.06 });
    const cz = -hz + 1.3;
    addBox(g, body, hx * 1.8, H * 0.72, 2.2, 0, 0.95 + H * 0.36, cz, { round: true, r: 0.12 });
    addBox(g, glass, hx * 1.55, H * 0.26, 0.08, 0, 1.0 + H * 0.5, cz - 1.11, { noShadow: true });
    for (const sx of [-1, 1]) {
      addBox(g, glass, 0.08, H * 0.24, 1.0, sx * (hx * 0.905), 1.0 + H * 0.5, cz - 0.2, { noShadow: true });
      addBox(g, headMat, 0.42, 0.22, 0.06, sx * hx * 0.62, 1.0, -hz + 0.12, { noShadow: true });
      addCyl(g, steel, 0.09, 0.09, H * 0.7, sx * (hx * 0.8), 1.3 + H * 0.35, cz + 1.15, { seg: 10 });
    }
    addBox(g, dark, hx * 1.86, 0.3, 0.28, 0, 0.82, -hz + 0.12);
    addBox(g, steelD, hx * 1.9, 0.22, hz * 2 - 2.8, 0, 1.12, 1.22, { round: true, r: 0.04 });
    for (let i = -2; i <= 2; i++) addBox(g, steel, hx * 1.9, 0.05, 0.1, 0, 1.25, 1.3 + i * (hz * 0.34), { noShadow: true });
    addBox(g, hazard, hx * 1.8, 0.24, 0.14, 0, 0.9, hz - 0.18);
    for (const sx of [-1, 1]) addBox(g, red, 0.32, 0.16, 0.06, sx * hx * 0.72, 0.95, hz - 0.08, { noShadow: true });
    addAxles(0.54, 0.36, [-hz + 1.35, hz * 0.42, hz * 0.98], true);
  } else if (type === 'trailer') {
    addBox(g, bodyD, hx * 1.86, 0.24, hz * 1.94, 0, 1.02, 0, { round: true, r: 0.05 });
    addBox(g, steel, hx * 1.86, 0.06, hz * 1.94, 0, 1.17, 0, { noShadow: true });
    for (const sx of [-1, 1]) addBox(g, body, 0.12, 1.05, hz * 1.94, sx * (hx * 0.93), 1.7, 0, { round: true, r: 0.03 });
    addBox(g, body, hx * 1.86, 1.05, 0.12, 0, 1.7, -hz * 0.97, { round: true, r: 0.03 });
    addBox(g, hazard, hx * 1.88, 0.12, 0.16, 0, 1.22, hz * 0.96);
    for (const sx of [-1, 1]) { addBox(g, red, 0.3, 0.14, 0.06, sx * hx * 0.72, 0.95, hz + 0.02, { noShadow: true }); addCyl(g, steelD, 0.07, 0.07, 0.85, sx * hx * 0.45, 0.45, -hz + 0.7, { seg: 8 }); }
    addBox(g, steelD, 0.18, 0.18, 1.3, 0, 0.86, -hz - 0.5);
    addAxles(0.5, 0.34, [hz * 0.38, hz * 0.88], false);
  } else if (type === 'evan') {
    addBox(g, bodyD, hx * 1.86, 0.3, hz * 1.9, 0, 0.5, 0, { round: true, r: 0.08 });
    addBox(g, white, hx * 1.9, H * 0.64, hz * 1.2, 0, 0.65 + H * 0.32, -hz * 0.42, { round: true, r: 0.14 });
    addBox(g, glass, hx * 1.68, H * 0.22, 0.08, 0, 1.05 + H * 0.36, -hz + 0.12, { noShadow: true });
    for (const sx of [-1, 1]) {
      addBox(g, glass, 0.08, H * 0.2, 0.95, sx * hx * 0.955, 1.05 + H * 0.36, -hz * 0.82, { noShadow: true });
      addBox(g, headMat, 0.36, 0.18, 0.06, sx * hx * 0.62, 0.92, -hz + 0.08, { noShadow: true });
      addBox(g, P('#22c55e', 0.4, 0.2, { emissive: '#22c55e', emissiveIntensity: 0.35 }), 0.05, 0.34, hz * 0.55, sx * hx * 0.957, 1.35, hz * 0.42, { noShadow: true });
      addBox(g, white, 0.14, H * 0.7, hz * 1.15, sx * hx * 0.9, 0.62 + H * 0.35, hz * 0.16, { round: true, r: 0.04 });
      addBox(g, red, 0.24, 0.16, 0.05, sx * hx * 0.78, 0.78, hz * 0.795, { noShadow: true });
    }
    addBox(g, P('#e2e8f0', 0.5, 0.12), hx * 1.86, H * 0.7, 0.14, 0, 0.62 + H * 0.35, -hz * 0.42 + hz * 0.61, { round: true, r: 0.04 });
    addBox(g, white, hx * 1.86, H * 0.1, hz * 1.15, 0, 0.66 + H * 0.65, hz * 0.16, { round: true, r: 0.04 });
    const dL = new THREE.Group(); dL.position.set(-hx * 0.9, 0.7, hz * 0.78); dL.userData.noMerge = true; g.add(dL);
    const dR = new THREE.Group(); dR.position.set(hx * 0.9, 0.7, hz * 0.78); dR.userData.noMerge = true; g.add(dR);
    addBox(dL, white, hx * 0.9, H * 0.66, 0.08, hx * 0.45, H * 0.33, 0, { round: true, r: 0.03 });
    addBox(dR, white, hx * 0.9, H * 0.66, 0.08, -hx * 0.45, H * 0.33, 0, { round: true, r: 0.03 });
    rearDoors = { dL, dR };
    addAxles(0.42, 0.28, [-hz * 0.45, hz * 0.68], true);
  } else if (type === 'wheel_loader') {
    addBox(g, bodyD, hx * 1.4, 0.5, hz * 1.2, 0, 0.95, 0.25, { round: true, r: 0.08 });
    addBox(g, body, hx * 1.1, 1.25, 1.5, 0, 1.8, 0.45, { round: true, r: 0.1 });
    addBox(g, glass, hx * 0.95, 0.72, 0.08, 0, 2.05, -0.32, { noShadow: true });
    for (const sx of [-1, 1]) addBox(g, glass, 0.08, 0.66, 1.0, sx * hx * 0.56, 2.05, 0.45, { noShadow: true });
    addBox(g, body, hx * 1.24, 0.16, 1.5, 0, 2.5, 0.45, { round: true, r: 0.05 });
    addBox(g, amber, 0.24, 0.18, 0.24, 0, 2.68, 0.95, { noShadow: true });
    for (const sx of [-1, 1]) addBox(g, headMat, 0.3, 0.2, 0.06, sx * hx * 0.52, 1.35, -0.34, { noShadow: true });
    forkGroup = new THREE.Group(); forkGroup.position.set(0, 1.55, -hz * 0.5); forkGroup.userData.noMerge = true; g.add(forkGroup);
    for (const sx of [-1, 1]) {
      addBox(forkGroup, hazard, 0.2, 0.22, hz * 1.05, sx * 0.62, 0.1, -hz * 0.4, { round: true, r: 0.04 });
      addBox(forkGroup, body, 0.26, 0.3, 0.5, sx * 0.62, 0.1, 0.2, { round: true, r: 0.04 });
    }
    addBox(forkGroup, steelD, hx * 1.9, 0.22, 0.28, 0, 0.1, -hz * 0.94, { round: true, r: 0.04 });
    addBox(forkGroup, steel, hx * 1.7, 1.05, 0.16, 0, -0.1, -hz - 0.2, { round: true, r: 0.04 });
    for (const sx of [-1, 1]) addBox(forkGroup, steel, 0.18, 0.14, 1.05, sx * 0.55, -0.55, -hz - 0.62);
    addBox(forkGroup, hazard, hx * 1.7, 0.12, 0.06, 0, 0.42, -hz - 0.3, { noShadow: true });
    addAxles(0.74, 0.48, [-hz * 0.58, hz * 0.42], true);
  } else if (type === 'excavator') {
    for (const sx of [-1, 1]) {
      addBox(g, dark, 0.62, 0.72, hz * 1.85, sx * hx * 0.72, 0.42, 0, { round: true, r: 0.14 });
      addBox(g, steelD, 0.5, 0.16, hz * 1.7, sx * hx * 0.72, 0.16, 0, { noShadow: true });
    }
    addBox(g, bodyD, hx * 1.5, 0.5, hz * 1.05, 0, 1.0, 0.2, { round: true, r: 0.1 });
    addBox(g, body, hx * 1.3, 1.35, 1.7, 0, 1.95, 0.55, { round: true, r: 0.12 });
    addBox(g, glass, hx * 1.08, 0.82, 0.08, 0, 2.25, -0.33, { noShadow: true });
    for (const sx of [-1, 1]) addBox(g, glass, 0.08, 0.8, 1.15, sx * hx * 0.66, 2.25, 0.55, { noShadow: true });
    addBox(g, amber, 0.24, 0.18, 0.24, 0, 2.74, 1.15, { noShadow: true });
    forkGroup = new THREE.Group(); forkGroup.position.set(0, 2.05, -hz * 0.3); forkGroup.userData.noMerge = true; g.add(forkGroup);
    addBox(forkGroup, body, 0.44, 0.46, hz * 0.85, 0, 0.25, -hz * 0.32, { round: true, r: 0.07 });
    const stickG = new THREE.Group(); stickG.position.set(0, 0.3, -hz * 0.72); forkGroup.add(stickG);
    addBox(stickG, body, 0.34, 0.36, hz * 0.9, 0, -hz * 0.22, -hz * 0.18, { round: true, r: 0.06, rx: 0.75 });
    const bucketG = new THREE.Group(); bucketG.position.set(0, -hz * 0.44, -hz * 0.5); stickG.add(bucketG);
    addBox(bucketG, steelD, hx * 1.25, 0.75, 0.9, 0, -0.15, -0.2, { round: true, r: 0.08 });
    addBox(bucketG, steel, hx * 1.3, 0.2, 0.16, 0, -0.55, -0.62);
    for (let i = -2; i <= 2; i++) addBox(bucketG, steel, 0.12, 0.14, 0.34, i * 0.3, -0.62, -0.76);
    craneRig = { excavatorArm: true, forkGroup, stickG, bucketG };
  } else if (type === 'mobile_crane') {
    addBox(g, bodyD, hx * 1.8, 0.36, hz * 1.9, 0, 0.78, 0, { round: true, r: 0.07 });
    addBox(g, body, hx * 1.82, H * 0.34, 1.8, 0, 0.95 + H * 0.17, -hz + 1.15, { round: true, r: 0.12 });
    addBox(g, glass, hx * 1.6, H * 0.16, 0.08, 0, 0.98 + H * 0.22, -hz + 0.24, { noShadow: true });
    for (const sx of [-1, 1]) {
      addBox(g, headMat, 0.4, 0.22, 0.06, sx * hx * 0.62, 0.92, -hz + 0.1, { noShadow: true });
      for (const z of [-hz * 0.5, hz * 0.1, hz * 0.62]) addBox(g, steelD, 0.16, 0.16, 1.1, sx * (hx * 0.95), 0.95, z, { round: true, r: 0.04 });
      addBox(g, hazard, 0.3, 0.22, 0.3, sx * (hx * 0.98), 0.3, 0.9, { noShadow: true });
    }
    addBox(g, hazard, hx * 1.86, 0.2, 0.18, 0, 1.0, hz * 0.94);
    addCrane(1.25, 0.62, D.crane.boomLength);
    addAxles(0.56, 0.38, [-hz * 0.62, hz * 0.18, hz * 0.72], true);
  } else if (type === 'harborcrane') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, body, 0.5, 8.6, 0.5, sx * (hx - 0.35), 4.3, sz * (hz - 0.35), { round: true, r: 0.06 });
    for (const sx of [-1, 1]) {
      addBox(g, body, hx * 2, 0.42, 0.42, 0, 8.35, sx * (hz - 0.35));
      addBox(g, body, 0.42, 0.42, hz * 2, sx * (hx - 0.35), 8.35, 0);
      addBox(g, bodyD, 0.7, 0.6, hz * 2, sx * (hx - 0.35), 0.3, 0);
    }
    addBox(g, hazard, hx * 1.3, 0.3, 0.3, 0, 0.4, -hz + 0.35, { noShadow: true });
    addBox(g, steelD, hx * 2.1, 0.32, hz * 2.1, 0, 8.75, 0, { round: true, r: 0.05 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, body, 0.45, 0.45, 0.45, sx * (hx - 0.35), 8.75, sz * (hz - 0.35));
    addBox(g, white, 1.7, 2.5, 2.0, 0, 10.2, 0.8, { round: true, r: 0.1 });
    addBox(g, glass, 1.1, 0.8, 0.08, 0.1, 10.7, -0.24, { noShadow: true });
    addBox(g, amber, 0.26, 0.2, 0.26, 0, 11.6, 0.4, { noShadow: true });
    addBox(g, white, 1.2, 1.3, 1.0, 0, 9.7, -hz + 0.9, { round: true, r: 0.08 });
    addBox(g, glass, 0.9, 0.6, 0.08, 0, 9.95, -hz + 0.38, { noShadow: true });
    addCrane(9.0, 0.68, D.crane.boomLength);
  } else if (type === 'container_truck') {
    addBox(g, bodyD, hx * 1.8, 0.34, hz * 1.9, 0, 0.72, 0, { round: true, r: 0.06 });
    addBox(g, body, hx * 1.8, H * 0.7, 2.0, 0, 1.0 + H * 0.35, -hz + 1.2, { round: true, r: 0.12 });
    addBox(g, glass, hx * 1.56, H * 0.24, 0.08, 0, 1.08 + H * 0.46, -hz + 0.22, { noShadow: true });
    for (const sx of [-1, 1]) {
      addBox(g, headMat, 0.4, 0.22, 0.06, sx * hx * 0.62, 0.95, -hz + 0.12, { noShadow: true });
      addBox(g, amber, 0.16, 0.2, 0.16, sx * hx * 0.7, H * 0.86, -hz + 0.7, { noShadow: true });
    }
    addBox(g, steelD, hx * 1.9, 0.28, hz * 1.9 - 2.2, 0, 1.05, 1.15, { round: true, r: 0.05 });
    for (const sx of [-1, 1]) for (const sz of [-0.75, 0.75]) {
      addBox(g, steel, 0.2, 0.32, 0.2, sx * (hx * 0.82), 1.26, 1.15 + sz * (hz * 0.85), { round: true, r: 0.04 });
      addBox(g, hazard, 0.24, 0.08, 0.24, sx * (hx * 0.82), 1.44, 1.15 + sz * (hz * 0.85), { noShadow: true });
    }
    addBox(g, hazard, hx * 1.84, 0.2, 0.16, 0, 0.98, hz - 0.1);
    addAxles(0.56, 0.38, [-hz + 1.3, hz * 0.35, hz * 0.88], true);
  } else if (type === 'sweeper') {
    addBox(g, bodyD, hx * 1.7, 0.46, hz * 1.75, 0, 0.62, 0, { round: true, r: 0.1 });
    addBox(g, body, hx * 1.8, 0.9, hz * 0.95, 0, 1.2, 0.25, { round: true, r: 0.16 });
    addBox(g, glass, hx * 1.5, 0.55, 0.08, 0, 1.38, -hz * 0.24 + 0.02, { noShadow: true });
    addBox(g, glass, hx * 1.4, 0.2, hz * 0.7, 0, 1.72, 0.22, { round: true, r: 0.05, noShadow: true });
    addBox(g, amber, 0.2, 0.18, 0.2, 0, 1.86, 0.5, { noShadow: true });
    for (const sx of [-1, 1]) {
      addBox(g, headMat, 0.28, 0.18, 0.06, sx * hx * 0.56, 0.9, -hz + 0.08, { noShadow: true });
      const br = new THREE.Group(); br.position.set(sx * (hx * 0.55), 0.3, -hz + 0.42); br.userData.noMerge = true; g.add(br);
      addCyl(br, P('#facc15', 0.7, 0.05), 0.44, 0.44, 0.14, 0, 0, 0, { seg: 14 });
      for (let i = 0; i < 6; i++) addBox(br, dark, 0.08, 0.1, 0.46, 0, 0.04, 0, { ry: (i / 6) * Math.PI * 2, noShadow: true });
      brushes.push(br);
    }
    addBox(g, bodyD, hx * 1.5, 0.5, 0.5, 0, 0.55, hz - 0.22, { round: true, r: 0.1 });
    addBox(g, P('#334155', 0.7, 0.2), hx * 1.3, 0.12, 0.32, 0, 0.28, hz - 0.05, { noShadow: true });
    addAxles(0.36, 0.26, [-hz * 0.55, hz * 0.55], true);
  } else if (type === 'tow_truck') {
    addBox(g, bodyD, hx * 1.8, 0.34, hz * 1.9, 0, 0.66, 0, { round: true, r: 0.06 });
    addBox(g, body, hx * 1.82, H * 0.56, 2.1, 0, 0.92 + H * 0.28, -hz + 1.25, { round: true, r: 0.12 });
    addBox(g, glass, hx * 1.6, H * 0.22, 0.08, 0, 1.02 + H * 0.4, -hz + 0.2, { noShadow: true });
    addBox(g, steelD, hx * 1.86, 0.18, hz * 1.3, 0, 1.0, 0.9, { round: true, r: 0.04 });
    const craneBase = new THREE.Group(); craneBase.position.set(0, 1.1, hz * 0.5); craneBase.userData.noMerge = true; g.add(craneBase);
    addBox(craneBase, hazard, 0.5, 0.36, 0.5, 0, 0.1, 0, { round: true, r: 0.05 });
    addBox(craneBase, body, 0.34, 0.34, hz * 0.8, 0, 1.15, 0.75, { round: true, r: 0.05, rx: -1.05 });
    const towCable = new THREE.Mesh(cylGeo(0.025, 0.025, 1, 8), steelD); towCable.position.set(0, 0.5, hz * 0.92); craneBase.add(towCable);
    addTorus(craneBase, steel, 0.16, 0.04, 0, 0.05, hz * 0.94 + 0.1, { rx: Math.PI / 2, arc: Math.PI * 1.3 });
    const bar = new THREE.Group(); bar.position.set(0, H * 0.86, -hz + 1.35); bar.userData.noMerge = true; g.add(bar);
    for (const sx of [-1, -0.35, 0.35, 1]) addBox(bar, sx < 0 ? amber : P('#1d4ed8', 0.4, 0.1, { emissive: '#2563eb', emissiveIntensity: 0.6 }), 0.24, 0.16, 0.2, sx * hx * 0.5, 0, 0, { noShadow: true });
    dynamic.push(bar);
    for (const sx of [-1, 1]) addBox(g, headMat, 0.36, 0.2, 0.06, sx * hx * 0.62, 0.9, -hz + 0.12, { noShadow: true });
    addAxles(0.5, 0.34, [-hz + 1.3, hz * 0.55], true);
  } else if (type === 'reach_stacker') {
    addBox(g, bodyD, hx * 1.5, 0.42, hz * 1.5, 0, 0.85, 0.65, { round: true, r: 0.08 });
    addBox(g, body, hx * 1.3, 1.35, 1.6, 0, 1.65, 0.95, { round: true, r: 0.12 });
    addBox(g, glass, hx * 1.1, 0.75, 0.08, 0, 1.95, 0.15, { noShadow: true });
    for (const sx of [-1, 1]) addBox(g, glass, 0.08, 0.7, 1.05, sx * hx * 0.66, 1.95, 0.95, { noShadow: true });
    addBox(g, body, hx * 1.4, 0.16, 1.7, 0, 2.42, 0.95, { round: true, r: 0.05 });
    addBox(g, amber, 0.24, 0.18, 0.24, 0, 2.6, 1.6, { noShadow: true });
    for (const sx of [-1, 1]) addBox(g, steelD, 0.2, 3.4, 0.2, sx * hx * 0.5, 2.2, -hz + 0.55);
    forkGroup = new THREE.Group(); forkGroup.position.set(0, 0.55, -hz + 0.45); forkGroup.userData.noMerge = true; g.add(forkGroup);
    addBox(forkGroup, steelD, hx * 1.25, 0.2, 0.2, 0, 0.15, 0);
    for (const sx of [-1, 1]) addBox(forkGroup, steel, 0.16, 0.1, 1.25, sx * 0.3, 0.05, -0.72);
    addBox(forkGroup, hazard, hx * 1.25, 0.14, 0.06, 0, 0.42, 0.12, { noShadow: true });
    for (const sx of [-1, 1]) addBox(forkGroup, steel, 0.14, 1.25, 0.14, sx * hx * 0.55, -0.5, 0);
    addAxles(0.6, 0.42, [-hz * 0.55, hz * 0.32], true);
  }

  mergeStatic(g);
  finishShadows(g, shadows);
  function update(dt, time, state = {}) {
    g.position.set(num(state.x), num(state.y, 0), num(state.z));
    g.rotation.y = num(state.yaw);
    const steer = clamp(num(state.steer), -1, 1);
    const spin = num(state.wheelSpin);
    for (const w of wheels) {
      if (w.steered) w.steerPivot.rotation.y = steer * maxSteer;
      w.spin.rotation.x = -spin;
    }
    const fork = clamp(num(state.fork), 0, D.forkMax);
    const tilt = clamp(num(state.tilt), -(D.tiltMax || 0), D.tiltMax || 0);
    if (type === 'wheel_loader' && forkGroup) {
      forkGroup.position.y = 1.25 + fork * 0.62;
      forkGroup.rotation.x = clamp(tilt, -0.9, 0.5) * 0.9 + (state.forkUp ? -0.1 : 0);
    } else if (type === 'excavator' && forkGroup) {
      forkGroup.position.y = 1.6 + fork * 0.42;
      forkGroup.rotation.x = clamp(tilt, -0.9, 1.1) * 0.8;
      if (craneRig?.bucketG) craneRig.bucketG.rotation.x = clamp(tilt, -0.6, 1.2) * 0.9;
    } else if (type === 'reach_stacker' && forkGroup) {
      forkGroup.position.y = 0.55 + fork * 0.92;
      forkGroup.rotation.x = clamp(tilt, -0.5, 0.6) * 0.7;
    }
    if (craneRig && !craneRig.excavatorArm) {
      const cy = num(state.craneYaw, 0);
      const t = clamp(num(state.trolley, 0), 0, D.crane.maxTrolley);
      craneRig.craneG.rotation.y = cy;
      const f = clamp(t / (D.crane.boomLength * Math.cos(craneRig.elev)), 0, 0.98);
      const ty = 0.55 + Math.sin(craneRig.elev) * craneRig.L * f;
      const tz = -Math.cos(craneRig.elev) * craneRig.L * f;
      craneRig.trolley.position.set(0, ty, tz);
      const hookY = Math.max(0.35, fork);
      craneRig.hookG.position.set(0, hookY, tz);
      const dy = Math.max(0.05, ty - hookY);
      craneRig.cable.position.set(0, hookY + dy / 2, tz);
      craneRig.cable.scale.set(1, Math.max(0.02, dy / Math.max(0.02, craneRig.L)), 1);
    }
    if (rearDoors) {
      const open = clamp(num(state.doorsOpen, 0), 0, 1);
      rearDoors.dL.rotation.y = -open * 1.9;
      rearDoors.dR.rotation.y = open * 1.9;
    }
    for (const br of brushes) br.rotation.y = spin * 1.5;
    if (dynamic.length) dynamic[0].rotation.y = Math.sin(time * 9) > 0 ? 0.15 : -0.15;
    void low;
  }
  return { group: g, update };
}

// ------------------------------------------------------------------- Factory

const BUILDERS = {
  forklift: buildForklift,
  palletjack: buildPalletJack,
  van: buildVan,
};
for (const t of ['truck', 'trailer', 'evan', 'wheel_loader', 'excavator', 'mobile_crane', 'harborcrane', 'container_truck', 'sweeper', 'tow_truck', 'reach_stacker']) {
  BUILDERS[t] = (opts = {}) => buildV2Vehicle(t, opts);
}

let liveVehicles = 0;

function disposeSharedCaches() {
  for (const g of GEO.values()) g.dispose();
  GEO.clear();
  for (const m of MATS.values()) {
    if (m.map && m.map.isCanvasTexture) m.map.dispose();
    m.dispose();
  }
  MATS.clear();
  if (UNIT_BOX) { UNIT_BOX.dispose(); UNIT_BOX = null; }
  if (PLANE) { PLANE.dispose(); PLANE = null; }
  TEX = null;
}

/**
 * Erstellt ein Fahrzeugmodell.
 * @param {'forklift'|'palletjack'|'van'} type
 * @param {{quality?: 'high'|'medium'|'low', shadows?: boolean}} [opts]
 * @returns {{group: THREE.Group, update: (dt:number, time:number, state:object)=>void, dispose: ()=>void}}
 */
export function createVehicleVisual(type, opts = {}) {
  const { quality = 'high', shadows = true } = opts;
  const builder = BUILDERS[type] || BUILDERS.forklift;
  const visual = builder({ ...opts, quality, shadows });
  liveVehicles++;
  let disposed = false;
  const group = visual.group;
  group.name = `vehicle-${type}`;
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (group.parent) group.parent.remove(group);
    group.traverse((node) => {
      const geos = node.userData && node.userData.mergedGeos;
      if (geos) for (const gg of geos) gg.dispose();
    });
    liveVehicles = Math.max(0, liveVehicles - 1);
    if (liveVehicles === 0) disposeSharedCaches();
  }
  return { group, update: visual.update, dispose };
}
