// Disaster Company 3D – statische 3D-Welt "Logistikzentrum" (Three.js, rein prozedural).
// Räumlich abgestimmt auf shared/layout.js (Kollisionen, Zonen, Förderbänder, Empore, Aufzug).

import * as THREE from 'three';
import {
  MAP, ZONES, BELTS, HIGH_RACKS, PARCEL_SHELVES, PACKING_TABLES, DESKS, COLUMNS,
  SORTER_POSTS, PARKED_CARS, STATIC_COLLIDERS, stairHeightAt,
} from '../../../shared/layout.js';
import { createTextures } from './textures.js';

const PI = Math.PI;

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function localToWorld(cx, cz, yaw, lx, lz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c };
}

export function buildStaticWorld(scene, { quality = 'high', menu = false } = {}) {
  const q = ['low', 'medium', 'high'].includes(quality) ? quality : 'high';
  const isLow = q === 'low';
  const isMed = q === 'medium';
  const isHigh = q === 'high';
  const detail = isLow ? 0 : isMed ? 1 : 2;
  const castShadows = detail >= 1;
  const tex = createTextures();

  const root = new THREE.Group();
  root.name = 'StaticWorld';
  scene.add(root);

  // ------------------------------------------------------------ Ressourcen
  const mats = [];
  const geos = [];
  const clonedTex = [];
  const extraTex = [];
  const signTex = [];

  const G = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
    cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    cone: new THREE.ConeGeometry(0.5, 1, 14),
    sphere: new THREE.SphereGeometry(0.5, 12, 8),
    plane: new THREE.PlaneGeometry(1, 1),
  };
  for (const g of Object.values(G)) geos.push(g);

  function tclone(texture, rx, ry) {
    const t = texture.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    clonedTex.push(t);
    return t;
  }
  function TM(texture, rx, ry, opts = {}) {
    const m = new THREE.MeshStandardMaterial({ map: tclone(texture, rx, ry), roughness: 0.8, metalness: 0.05, ...opts });
    mats.push(m);
    return m;
  }
  function SM(opts = {}) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05, ...opts });
    mats.push(m);
    return m;
  }
  function BM(opts = {}) {
    const m = new THREE.MeshBasicMaterial(opts);
    mats.push(m);
    return m;
  }
  function canvasTex(w, h, draw, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
    let canvas;
    if (typeof document !== 'undefined' && document.createElement) {
      canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
    } else if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(w, h);
    } else return null;
    draw(canvas.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.repeat.set(repeatX, repeatY);
    t.needsUpdate = true;
    extraTex.push(t);
    return t;
  }

  // -------------------------------------------------------------- Materialien
  const matLawn = SM({ color: 0x5c7a55, roughness: 1 });
  const matConcreteFloor = TM(tex.concrete, 14, 9.2, { roughness: 0.92, metalness: 0.02 });
  const matAsphalt = TM(tex.asphalt, 11, 4.3, { roughness: 0.95 });
  const matApron = TM(tex.concrete, 3, 1, { roughness: 0.92, color: 0x9aa0a6 });
  const matWallOuter = TM(tex.corrugated, 8, 2.6, { roughness: 0.78, metalness: 0.12, color: 0xd8e0e8 });
  const matWallOuterSmall = TM(tex.corrugated, 1.4, 2.6, { roughness: 0.78, metalness: 0.12, color: 0xd8e0e8 });
  const matWallBase = SM({ color: 0x44566b, roughness: 0.85 });
  const matWallAccent = SM({ color: 0x2f6fb0, roughness: 0.6, metalness: 0.2 });
  const matWallInner = SM({ color: 0xe3e8ee, roughness: 0.9 });
  const matRoomWall = SM({ color: 0xeef1f4, roughness: 0.88 });
  const matSteelBlue = SM({ color: 0x3b5a7a, roughness: 0.5, metalness: 0.38 });
  const matSteelDark = SM({ color: 0x2a333e, roughness: 0.5, metalness: 0.48 });
  const matSteelLight = SM({ color: 0x9baab9, roughness: 0.42, metalness: 0.55 });
  const matSteelPale = SM({ color: 0xc6d0da, roughness: 0.5, metalness: 0.35 });
  const matRackBlue = SM({ color: 0x2f5f96, roughness: 0.48, metalness: 0.35 });
  const matRackOrange = SM({ color: 0xe06a1f, roughness: 0.48, metalness: 0.3 });
  const matSorterBlue = SM({ color: 0x245a94, roughness: 0.48, metalness: 0.35 });
  const matColumn = SM({ color: 0x8794a3, roughness: 0.72, metalness: 0.15 });
  const matRailDark = SM({ color: 0x30465c, roughness: 0.48, metalness: 0.45 });
  const matRailYellow = SM({ color: 0xe7b32c, roughness: 0.55, metalness: 0.2 });
  const matYellowPaint = SM({ color: 0xf2c230, roughness: 0.78 });
  const matWhitePaint = SM({ color: 0xe9edf0, roughness: 0.8 });
  const matHazard = TM(tex.hazard, 1, 6, { roughness: 0.72 });
  const matHazardShort = TM(tex.hazard, 2, 0.6, { roughness: 0.72 });
  const matHazardPost = TM(tex.hazard, 1, 2.2, { roughness: 0.72 });
  const matCardboardDecor = TM(tex.cardboard, 1, 1, { roughness: 0.86, color: 0xffffff });
  const matCardboardPlain = SM({ color: 0xbd8c57, roughness: 0.88 });
  const matCardboardDark = SM({ color: 0xa47243, roughness: 0.88 });
  const matCrateBlue = SM({ color: 0x2f6fb5, roughness: 0.55 });
  const matCrateRed = SM({ color: 0xb84a3f, roughness: 0.6 });
  const matDecorPallet = TM(tex.wood, 1, 1, { roughness: 0.84, color: 0xe4cfb0 });
  const matTape = SM({ color: 0xdcc89a, roughness: 0.6 });
  const matTableTop = SM({ color: 0xd8dee5, roughness: 0.5, metalness: 0.1 });
  const matMezzFloor = TM(tex.concrete, 5, 3, { roughness: 0.86, color: 0xb9c4d0 });
  const matStair = SM({ color: 0x687787, roughness: 0.75, metalness: 0.15 });
  const matGlass = SM({ color: 0xa9dcff, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.3, emissive: 0x4f93c4, emissiveIntensity: 0.25, depthWrite: false });
  const matWindowGlow = SM({ color: 0x86b6d8, roughness: 0.25, metalness: 0.3, emissive: 0xbfe6ff, emissiveIntensity: 0.5 });
  const matSkylight = SM({ color: 0xd4ecff, roughness: 0.2, metalness: 0.1, emissive: 0xa9d8ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, depthWrite: false });
  const matTruss = SM({ color: 0x7a8a9c, roughness: 0.5, metalness: 0.5 });
  const matLampShade = SM({ color: 0x2b3a4a, roughness: 0.42, metalness: 0.55, emissive: 0xffd9a0, emissiveIntensity: 0.15, side: THREE.DoubleSide });
  const matLampBulb = SM({ color: 0xfff6dd, emissive: 0xffd28a, emissiveIntensity: 2.4, roughness: 0.3 });
  const matRoomLight = SM({ color: 0xf4f8ff, emissive: 0xe6f1ff, emissiveIntensity: 1.5, roughness: 0.4 });
  const matEmergency = SM({ color: 0xff5a4a, emissive: 0xff2a1a, emissiveIntensity: 0.15, roughness: 0.4 });
  const matElevatorLight = SM({ color: 0xfff3d6, emissive: 0xffe0a8, emissiveIntensity: 1.5, roughness: 0.4 });
  const matBeltFrame = SM({ color: 0x313c48, roughness: 0.5, metalness: 0.45 });
  const matRoller = SM({ color: 0xa9b6c3, roughness: 0.35, metalness: 0.65 });
  const matSignBack = SM({ color: 0x17212c, roughness: 0.55, metalness: 0.3 });
  const matWoodDark = SM({ color: 0x7a5a3a, roughness: 0.8 });
  const matCarpet = SM({ color: 0x3f5670, roughness: 0.95 });
  const matRugTeal = SM({ color: 0x2f5d6b, roughness: 0.95 });
  const matDeskTop = TM(tex.wood, 2, 1, { roughness: 0.58, color: 0xeadcc6 });
  const matDeskFrame = SM({ color: 0xe4e9ee, roughness: 0.7, metalness: 0.08 });
  const matMonitor = SM({ color: 0x1d232b, roughness: 0.45, metalness: 0.25 });
  const matScreenGlow = SM({ color: 0x7ec8ff, emissive: 0x3b9cff, emissiveIntensity: 0.85, roughness: 0.25 });
  const matKeyboard = SM({ color: 0x2c343e, roughness: 0.6 });
  const matPaper = SM({ color: 0xf4f1e8, roughness: 0.9 });
  const matMug = SM({ color: 0xe7e2d8, roughness: 0.45 });
  const matPot = SM({ color: 0xb56b48, roughness: 0.8 });
  const matLeaf = SM({ color: 0x3d8a53, roughness: 0.75 });
  const matLeafDark = SM({ color: 0x2e6d44, roughness: 0.8 });
  const matCabinet = SM({ color: 0x4d647d, roughness: 0.6, metalness: 0.12 });
  const matCabinetLight = SM({ color: 0xc7d1dc, roughness: 0.65 });
  const matCounterTop = SM({ color: 0xe4e8ec, roughness: 0.4, metalness: 0.1 });
  const matVending = SM({ color: 0x1e4fb0, roughness: 0.42, metalness: 0.2 });
  const matTire = SM({ color: 0x1b1f24, roughness: 0.85 });
  const matHub = SM({ color: 0xaeb8c2, roughness: 0.4, metalness: 0.6 });
  const matFencePost = SM({ color: 0x3e4b58, roughness: 0.55, metalness: 0.45 });
  const matTrailerSide = TM(tex.corrugated, 5, 1.6, { roughness: 0.55, metalness: 0.2, color: 0xe7ecf1 });
  const matTrailerBlue = SM({ color: 0x245a94, roughness: 0.5, metalness: 0.2 });
  const matTrailerDark = SM({ color: 0x2a323c, roughness: 0.55, metalness: 0.4 });
  const matStreetBulb = SM({ color: 0xfff1cf, emissive: 0xffdf9e, emissiveIntensity: 1.9, roughness: 0.4 });
  const matPaintRed = SM({ color: 0xc9413a, roughness: 0.7 });
  const matPaintOrange = SM({ color: 0xe9822f, roughness: 0.7 });
  const matSofaDecor = SM({ color: 0x93664a, roughness: 0.9 });

  // Beleuchtungs-Materialien, die bei Stromausfall gedimmt werden
  const powerMats = [
    { m: matLampShade, on: 0.15, off: 0.0 },
    { m: matLampBulb, on: 2.4, off: 0.06 },
    { m: matWindowGlow, on: 0.5, off: 0.04 },
    { m: matSkylight, on: 0.6, off: 0.18 },
    { m: matRoomLight, on: 1.5, off: 0.05 },
    { m: matEmergency, on: 0.15, off: 3.2 },
    { m: matElevatorLight, on: 1.5, off: 0.15 },
    { m: matStreetBulb, on: 1.9, off: 0.08 },
  ];

  // --------------------------------------------------------------- Helfer
  function compose(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4();
    m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    return m;
  }
  function box(w, h, d, material, x, y, z, opts = {}) {
    const { rx = 0, ry = 0, rz = 0, parent = root, cast = false, receive = false, name = '' } = opts;
    const mesh = new THREE.Mesh(G.box, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = cast && castShadows;
    mesh.receiveShadow = receive;
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  function cylMesh(diameter, height, material, x, y, z, opts = {}) {
    const { rx = 0, ry = 0, rz = 0, parent = root, cast = false, receive = false, seg = 14 } = opts;
    const mesh = new THREE.Mesh(seg <= 8 ? G.cyl8 : G.cyl, material);
    mesh.scale.set(diameter, height, diameter);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = cast && castShadows;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    return mesh;
  }
  function inst(geometry, material, matrices, opts = {}) {
    const { cast = false, receive = false, colors = null, parent = root, name = '' } = opts;
    if (!matrices.length) return null;
    const im = new THREE.InstancedMesh(geometry, material, matrices.length);
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    if (colors) {
      for (let i = 0; i < colors.length; i++) im.setColorAt(i, colors[i] instanceof THREE.Color ? colors[i] : new THREE.Color(colors[i]));
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = cast && castShadows;
    im.receiveShadow = receive;
    if (name) im.name = name;
    im.computeBoundingSphere();
    parent.add(im);
    return im;
  }

  // ---------------------------------------------------------------- Schilder
  function drawSignTexture(text, opts = {}) {
    const { width = 3, height = 0.7, bg = '#162033', fg = '#ffffff', accent = '#f2bf2a', sub = '' } = opts;
    const cw = 1024;
    const ch = Math.max(140, Math.min(640, Math.round((cw * height) / width)));
    return canvasTex(cw, ch, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const bar = Math.max(8, h * 0.065);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      let fontSize = sub ? Math.round(h * 0.46) : Math.round(h * 0.58);
      const maxW = w - 90;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      do {
        ctx.font = `900 ${fontSize}px "Arial Black", "Segoe UI", Arial, sans-serif`;
        fontSize -= 2;
      } while (ctx.measureText(text).width > maxW && fontSize > 18);
      ctx.fillStyle = fg;
      const mainY = sub ? h * 0.44 : h * 0.52;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      ctx.fillText(text, w / 2, mainY);
      if (sub) {
        ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        let sSize = Math.round(h * 0.19);
        do {
          ctx.font = `700 ${sSize}px "Segoe UI", Arial, sans-serif`;
          sSize -= 1;
        } while (ctx.measureText(sub).width > maxW * 0.92 && sSize > 12);
        ctx.fillStyle = accent;
        ctx.fillText(sub, w / 2, h * 0.76);
      }
    }, { srgb: true });
  }

  function addSignBoard(text, opts, x, y, z, ry = 0, { doubleFaced = false, backing = true } = {}) {
    const width = opts.width ?? 3;
    const height = opts.height ?? 0.7;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    root.add(g);
    if (backing) {
      const back = box(width + 0.14, height + 0.14, 0.07, matSignBack, 0, 0, -0.04, { parent: g, cast: true });
      back.receiveShadow = false;
    }
    const st = drawSignTexture(text, opts);
    if (!st) return g;
    signTex.push(st);
    const sm = new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, metalness: 0.05, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.16 });
    mats.push(sm);
    const front = new THREE.Mesh(G.plane, sm);
    front.scale.set(width, height, 1);
    front.position.z = backing ? 0.002 : 0.0;
    g.add(front);
    if (doubleFaced) {
      const backPlane = new THREE.Mesh(G.plane, sm);
      backPlane.scale.set(width, height, 1);
      backPlane.position.z = backing ? -0.078 : -0.004;
      backPlane.rotation.y = PI;
      g.add(backPlane);
    }
    return g;
  }

  function addFloorDecal(text, x, z, opts = {}) {
    const { width = 4, height = 1, color = '#f2c230', bg = null, rotY = 0, y = 0.048, opacity = 0.88 } = opts;
    const cw = 512, ch = Math.max(64, Math.min(512, Math.round((cw * height) / width)));
    const t = canvasTex(cw, ch, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); }
      let fs = Math.round(h * 0.68);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      do { ctx.font = `900 ${fs}px "Arial Black", Arial, sans-serif`; fs -= 2; } while (ctx.measureText(text).width > w * 0.9 && fs > 12);
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, h * 0.53);
    }, { srgb: true });
    if (!t) return null;
    const m = BM({ map: t, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new THREE.Mesh(G.plane, m);
    mesh.scale.set(width, height, 1);
    mesh.rotation.x = -PI / 2;
    mesh.position.set(x, y, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    mesh.position.set(0, 0, 0);
    g.add(mesh);
    root.add(g);
    return g;
  }

  function addZonePad(zone, { fill = 0.18, width = 0.11, ringOpacity = 0.95, y = 0.05 } = {}) {
    const g = new THREE.Group();
    g.position.set(zone.x, y, zone.z);
    const fillMat = BM({ color: zone.color, transparent: true, opacity: fill, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const ringMat = BM({ color: zone.color, transparent: true, opacity: ringOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(zone.r, 48), fillMat);
    geos.push(disc.geometry);
    disc.rotation.x = -PI / 2;
    g.add(disc);
    const ringGeo = new THREE.RingGeometry(zone.r - width, zone.r, 64);
    geos.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -PI / 2;
    ring.position.y = 0.004;
    g.add(ring);
    const innerGeo = new THREE.RingGeometry(zone.r * 0.34, zone.r * 0.34 + 0.035, 36);
    geos.push(innerGeo);
    const inner = new THREE.Mesh(innerGeo, ringMat);
    inner.rotation.x = -PI / 2;
    inner.position.y = 0.004;
    g.add(inner);
    root.add(g);
    return g;
  }

  // ------------------------------------------------------------- Lichtbasis
  const HEMI_BASE = 0.95;
  const SUN_BASE = 2.35;
  const hemi = new THREE.HemisphereLight(0xdcecff, 0x5a5148, HEMI_BASE);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1da, SUN_BASE);
  sun.position.set(-28, 42, 22);
  sun.target.position.set(0, 0, 2);
  root.add(sun.target);
  if (castShadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(isHigh ? 2048 : 1024, isHigh ? 2048 : 1024);
    const sc = sun.shadow.camera;
    sc.left = -48; sc.right = 48; sc.top = 42; sc.bottom = -42; sc.near = 5; sc.far = 115;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.045;
  }
  root.add(sun);

  const lamps = [];
  const emergencyLights = [];
  function addPointLight(x, y, z, intensity, color = 0xffe3b8, distance = 24) {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(x, y, z);
    l.userData.baseIntensity = intensity;
    root.add(l);
    lamps.push(l);
    return l;
  }
  function addEmergencyLight(x, y, z, intensity = 16) {
    const l = new THREE.PointLight(0xff3322, 0, 24, 2);
    l.position.set(x, y, z);
    l.userData.baseIntensity = intensity;
    root.add(l);
    emergencyLights.push(l);
    return l;
  }

  // ============================================================ Böden & Außen
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(190, 170), matLawn);
  geos.push(lawn.geometry);
  lawn.rotation.x = -PI / 2;
  lawn.position.set(0, -0.07, 14);
  lawn.receiveShadow = true;
  root.add(lawn);

  // Außenasphalt (Parkplatz + Vorplatz)
  const outerAsphalt = new THREE.Mesh(new THREE.PlaneGeometry(72, 26), matAsphalt);
  geos.push(outerAsphalt.geometry);
  outerAsphalt.rotation.x = -PI / 2;
  outerAsphalt.position.set(0, 0.006, 36.2);
  outerAsphalt.receiveShadow = true;
  root.add(outerAsphalt);
  const parking = new THREE.Mesh(new THREE.PlaneGeometry(64.4, 24.6), matAsphalt);
  geos.push(parking.geometry);
  parking.rotation.x = -PI / 2;
  parking.position.set(0, 0.014, 35.7);
  parking.receiveShadow = true;
  root.add(parking);

  // Hallenboden
  const hallFloor = new THREE.Mesh(new THREE.PlaneGeometry(70, 46), matConcreteFloor);
  geos.push(hallFloor.geometry);
  hallFloor.rotation.x = -PI / 2;
  hallFloor.position.set(0, 0.022, 0);
  hallFloor.receiveShadow = true;
  root.add(hallFloor);

  // Sicherheitszonen und Bodenmarkierungen
  addZonePad(ZONES.receiving, { fill: 0.16, width: 0.12 });
  addZonePad(ZONES.cleanup, { fill: 0.14, width: 0.12 });
  addZonePad(ZONES.packing, { fill: 0.045, width: 0.09, ringOpacity: 0.7 });
  for (const z of Object.values(ZONES.bins)) addZonePad(z, { fill: 0.2, width: 0.13 });
  for (const z of Object.values(ZONES.stations)) addZonePad(z, { fill: 0.15, width: 0.11 });
  for (const z of Object.values(ZONES.storage)) addZonePad(z, { fill: 0.14, width: 0.12 });
  addFloorDecal('WARENANNAHME', -25.5, -9.2, { width: 5.6, height: 0.85, color: '#f2c230', rotY: PI, opacity: 0.8 });
  addFloorDecal('AUFFANGZONE', -29.5, -15.6, { width: 3.6, height: 0.6, color: '#f2c230', rotY: PI, opacity: 0.75 });
  addFloorDecal('VERPACKUNG', -10.5, 12.5, { width: 4.4, height: 0.7, color: '#7dd3fc', rotY: PI, opacity: 0.72 });
  addFloorDecal('L1', ZONES.storage.s1.x, ZONES.storage.s1.z, { width: 1.5, height: 1.2, color: '#facc15', rotY: 0, opacity: 0.85, y: 0.058 });
  addFloorDecal('L2', ZONES.storage.s2.x, ZONES.storage.s2.z, { width: 1.5, height: 1.2, color: '#facc15', rotY: 0, opacity: 0.85, y: 0.058 });
  addFloorDecal('L3', ZONES.storage.s3.x, ZONES.storage.s3.z, { width: 1.5, height: 1.2, color: '#facc15', rotY: 0, opacity: 0.85, y: 0.058 });
  addFloorDecal('VERSAND 1', ZONES.stations.s1.x, 16.6, { width: 3.0, height: 0.6, color: '#e2f2ff', rotY: PI, opacity: 0.8 });
  addFloorDecal('VERSAND 2', ZONES.stations.s2.x, 16.6, { width: 3.0, height: 0.6, color: '#e2f2ff', rotY: PI, opacity: 0.8 });
  addFloorDecal('VERSAND 3', ZONES.stations.s3.x, 16.6, { width: 3.0, height: 0.6, color: '#e2f2ff', rotY: PI, opacity: 0.8 });
  addFloorDecal('SORTIERUNG', 21.5, -1.3, { width: 5.4, height: 0.75, color: '#dbeafe', rotY: 0, opacity: 0.65, y: 0.047 });

  // Gelbe Fahrspur / Laufweg durch die Halle
  {
    const dashes = [];
    for (let x = -19; x <= 8; x += 2.2) dashes.push(compose(x, 0.036, 8.6, 1.25, 0.012, 0.1));
    inst(G.box, matYellowPaint, dashes, { receive: true });
    // Förderband-Schutzzonen
    box(15.4, 0.012, 0.12, matHazardShort, -8, 0.035, -4.9, { receive: true });
    box(9.0, 0.012, 0.12, matHazardShort, 4.5, 0.035, -4.9, { receive: true });
    // Kranken-/Gabelstapler-Spur vom Tor 1 zur Warenannahme
    const lane = [];
    for (let x = 7.5; x >= -17; x -= 2.8) lane.push(compose(x, 0.036, 3.4, 1.5, 0.012, 0.1));
    inst(G.box, matWhitePaint, lane, { receive: true });
  }

  // ============================================================== Außenwände
  box(0.4, 10, 46.8, matWallOuter, -35.2, 5, 0, { cast: true, receive: true });
  box(70.8, 10, 0.4, matWallOuter, 0, 5, -23.2, { cast: true, receive: true });
  box(0.4, 10, 46.8, matWallOuter, 35.2, 5, 0, { cast: true, receive: true });
  const southSegs = [
    { x1: -35.4, x2: 10.8 }, { x1: 15.2, x2: 17.8 }, { x1: 22.2, x2: 24.8 }, { x1: 29.2, x2: 35.4 },
  ];
  for (const s of southSegs) {
    const w = s.x2 - s.x1;
    box(w, 10, 0.4, matWallOuterSmall, (s.x1 + s.x2) / 2, 5, 23.2, { cast: true, receive: true });
  }
  for (const d of MAP.dockDoors) {
    box(d.x2 - d.x1, 5.1, 0.4, matWallOuterSmall, d.cx, 7.45, 23.2, { cast: true, receive: true });
  }

  // Sockel (Wandverkleidung) und Akzentbänder innen
  box(0.06, 1.45, 45.8, matWallBase, -34.97, 0.74, 0, { receive: true });
  box(69.4, 1.45, 0.06, matWallBase, 0, 0.74, -22.97, { receive: true });
  box(0.06, 1.45, 45.8, matWallBase, 34.97, 0.74, 0, { receive: true });
  for (const s of southSegs) {
    box(s.x2 - s.x1, 1.45, 0.06, matWallBase, (s.x1 + s.x2) / 2, 0.74, 22.97, { receive: true });
  }
  box(0.05, 0.2, 45.8, matWallAccent, -34.94, 2.55, 0);
  box(69.4, 0.2, 0.05, matWallAccent, 0, 2.55, -22.94);
  box(0.05, 0.2, 45.8, matWallAccent, 34.94, 2.55, 0);

  // Wandpfeiler (instanziert)
  {
    const pil = [];
    for (const x of [-31, -24, -17, -10, -3, 4, 11, 18, 25, 32]) pil.push(compose(x, 5, -22.8, 0.5, 10, 0.36));
    for (const z of [-19, -12.5, -6, 0.5, 7, 13.5, 20]) {
      pil.push(compose(-34.8, 5, z, 0.36, 10, 0.5));
      pil.push(compose(34.8, 5, z, 0.36, 10, 0.5));
    }
    inst(G.box, matColumn, pil, { cast: false, receive: true });
  }

  // Hohe Fensterbänder (leuchten bei Stromausfall nur schwach)
  {
    const win = [];
    for (const x of [-27.5, -20.5, -13.5, -6.5, 0.5, 7.5, 14.5, 21.5, 28.5]) win.push(compose(x, 8.65, -22.96, 5.3, 1.15, 0.06));
    for (const z of [-16.2, -9.6, -3, 3.6, 10.2, 16.8]) {
      win.push(compose(-34.96, 8.65, z, 0.06, 1.15, 5.3));
      win.push(compose(34.96, 8.65, z, 0.06, 1.15, 5.3));
    }
    inst(G.box, matWindowGlow, win, { receive: false });
    // Fensterrahmen
    box(69.2, 0.09, 0.12, matSteelDark, 0, 8.03, -22.9);
    box(69.2, 0.09, 0.12, matSteelDark, 0, 9.27, -22.9);
    box(0.12, 0.09, 45.6, matSteelDark, -34.9, 8.03, 0);
    box(0.12, 0.09, 45.6, matSteelDark, -34.9, 9.27, 0);
    box(0.12, 0.09, 45.6, matSteelDark, 34.9, 8.03, 0);
    box(0.12, 0.09, 45.6, matSteelDark, 34.9, 9.27, 0);
  }

  // Docktore (Südwand): Rolltore, Dichtungen, Warnstreifen, Schilder
  MAP.dockDoors.forEach((d, idx) => {
    const width = d.x2 - d.x1;
    box(width + 0.25, 0.55, 0.42, matSteelDark, d.cx, 5.18, 23.05, { cast: true });
    cylMesh(0.38, width - 0.35, matSteelLight, d.cx, 5.2, 23.05, { rz: PI / 2, seg: 8 });
    box(0.14, 4.72, 0.18, matSteelDark, d.x1 + 0.09, 2.4, 23.05);
    box(0.14, 4.72, 0.18, matSteelDark, d.x2 - 0.09, 2.4, 23.05);
    box(0.22, 4.25, 0.3, matTire, d.x1 + 0.03, 2.3, 22.94);
    box(0.22, 4.25, 0.3, matTire, d.x2 - 0.03, 2.3, 22.94);
    box(width, 0.24, 0.3, matTire, d.cx, 4.56, 22.94);
    box(width - 0.15, 0.02, 0.36, matHazardShort, d.cx, 0.04, 22.68, { receive: true });
    box(0.34, 4.05, 0.04, matHazard, d.x1 - 0.34, 2.45, 22.77);
    box(0.34, 4.05, 0.04, matHazard, d.x2 + 0.34, 2.45, 22.77);
    box(width + 0.35, 0.05, 1.5, matApron, d.cx, 0.03, 23.92, { receive: true });
    box(width - 0.15, 0.016, 0.3, matHazardShort, d.cx, 0.06, 23.68);
    addSignBoard(`TOR ${idx + 1}`, { width: 2.2, height: 0.56, bg: '#162033', accent: '#f2bf2a' }, d.cx, 6.2, 22.78, PI);
  });
  // Poller / Torpfosten mit Warnstreifen (passend zu den Kollisionen)
  {
    const posts = STATIC_COLLIDERS.filter((c) => c.tag === 'dock-post');
    const pm = posts.map((c) => compose((c.x1 + c.x2) / 2, 0.58, (c.z1 + c.z2) / 2, c.x2 - c.x1, 1.16, c.z2 - c.z1));
    inst(G.box, matHazardPost, pm, { cast: true });
  }

  // ======================================================== Dachstuhl & Licht
  {
    const trussXs = [-31, -24, -17, -10, -3, 4, 11, 18, 25, 31.4];
    const chords = [];
    const webs = [];
    for (const x of trussXs) {
      chords.push(compose(x, 9.15, 0, 0.22, 0.3, 46.6));
      chords.push(compose(x, 10.0, 0, 0.22, 0.2, 46.6));
      for (let k = 0; k < 19; k++) {
        const z = -21.9 + k * 2.43;
        const sign = k % 2 === 0 ? 1 : -1;
        webs.push(compose(x, 9.58, z, 0.11, 0.11, 2.12, sign * 0.34, 0, 0));
      }
      for (let k = 0; k < 10; k++) webs.push(compose(x, 9.58, -22 + k * 4.9, 0.1, 0.72, 0.1));
    }
    inst(G.box, matTruss, chords, { cast: false });
    inst(G.box, matTruss, webs, { cast: false });
    // Pfetten entlang der Halle
    for (const z of [-20, -10, 0, 10, 20]) box(67.5, 0.15, 0.22, matTruss, 0, 10.08, z);
    // Oberlichter (Lichtbänder, ohne Schattenwurf)
    for (const z of [-14.5, -2.5, 9.5, 16.5]) box(65.5, 0.04, 1.45, matSkylight, 0, 10.15, z);
    for (const z of [-14.5, -2.5, 9.5, 16.5]) {
      box(65.5, 0.07, 0.1, matSteelDark, 0, 10.12, z - 0.76);
      box(65.5, 0.07, 0.1, matSteelDark, 0, 10.12, z + 0.76);
    }
  }

  // Hängelampen (instanziert) + Punktlichter
  {
    const lampPos = [];
    if (isHigh) {
      for (const x of [-30, -20, -10, 0, 10, 20, 30]) for (const z of [-17.5, -8.5, 0.5, 9.5, 17.5]) lampPos.push([x, z]);
    } else if (isMed) {
      for (const x of [-28, -14, 0, 14, 28]) for (const z of [-15.5, -4.5, 6.5, 17.5]) lampPos.push([x, z]);
    } else {
      for (const x of [-25, 0, 25]) for (const z of [-13, 1.5, 16]) lampPos.push([x, z]);
    }
    const cables = [], shades = [], bulbs = [];
    for (const [x, z] of lampPos) {
      cables.push(compose(x, 8.84, z, 0.035, 0.62, 0.035));
      shades.push(compose(x, 8.46, z, 1.25, 0.42, 1.25));
      bulbs.push(compose(x, 8.3, z, 0.36, 0.2, 0.36));
    }
    inst(G.cyl8, matSteelDark, cables);
    inst(G.cone, matLampShade, shades);
    inst(G.sphere, matLampBulb, bulbs);

    const pointDefs = isHigh ? [
      [-24, 7.85, -12, 68, 0xffe3b8, 27], [-6, 7.85, -2, 68, 0xffe3b8, 26],
      [12, 7.85, -15, 68, 0xffe3b8, 28], [24, 7.85, -4, 68, 0xffe3b8, 26],
      [16, 7.85, 12, 62, 0xffe3b8, 26], [-10.5, 3.15, 13.5, 38, 0xfff0d8, 15],
      [-26, 6.3, 14.8, 32, 0xfff0d8, 17], [-10.5, 6.3, 14.8, 34, 0xf0f6ff, 18],
    ] : isMed ? [
      [-24, 7.85, -12, 68, 0xffe3b8, 27], [-6, 7.85, -2, 68, 0xffe3b8, 26],
      [14, 7.85, -12, 68, 0xffe3b8, 27], [16, 7.85, 12, 62, 0xffe3b8, 26],
      [-10.5, 3.15, 13.5, 38, 0xfff0d8, 15], [-10.5, 6.3, 14.8, 34, 0xf0f6ff, 18],
    ] : [
      [-20, 7.85, -10, 68, 0xffe3b8, 28], [14, 7.85, -8, 68, 0xffe3b8, 28],
      [-10.5, 3.15, 13.5, 38, 0xfff0d8, 15],
    ];
    for (const [x, y, z, inten, color, dist] of pointDefs) addPointLight(x, y, z, inten, color, dist);

    // Deckenleuchten unter der Empore (Verpackung) und in den Räumen
    for (const x of [-16.2, -12.4, -8.6, -4.8]) box(2.2, 0.05, 0.42, matRoomLight, x, 3.61, 14.2);
    for (const [x, z] of [[-29.8, 14.6], [-22.6, 14.6], [-31.0, 11.0], [-21.5, 11.0]]) box(2.0, 0.06, 0.4, matRoomLight, x, 7.05, z);
    for (const x of [-15.6, -10.4]) for (const z of [11.2, 15.0, 18.8]) box(2.2, 0.06, 0.4, matRoomLight, x, 7.05, z);
    for (const [x, z] of [[-29.8, 14.6], [-22.6, 14.6], [-15.6, 11.2], [-10.4, 11.2], [-15.6, 18.8], [-10.4, 18.8]]) {
      box(0.025, 0.34, 0.025, matSteelDark, x - 0.7, 7.25, z);
      box(0.025, 0.34, 0.025, matSteelDark, x + 0.7, 7.25, z);
    }
  }

  // Notlicht-Baken (leuchten nur bei Stromausfall) + Notlicht-Punktlichter
  const beacons = [];
  for (const [x, y, z] of [[-34.55, 6.1, -7], [34.55, 6.1, -7], [-34.55, 6.1, 12], [34.55, 6.1, 12], [0, 6.6, 22.6]]) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const b = box(0.26, 0.34, 0.26, matEmergency, 0, 0, 0, { parent: g, cast: false });
    b.rotation.y = 0.4;
    box(0.36, 0.08, 0.36, matSteelDark, 0, 0.2, 0, { parent: g });
    root.add(g);
    beacons.push(g);
  }
  addEmergencyLight(-24, 7.2, -8, 16);
  addEmergencyLight(18, 7.2, -2, 16);
  addEmergencyLight(-4, 7.0, 15, 13);

  // Glatter Boden: transparenter Glanzschleier über dem Hallenboden
  const slipperyTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (let i = 0; i < 13; i++) {
      const y = (i / 13) * h + 8;
      const grad = ctx.createLinearGradient(0, y, w, y - 70);
      grad.addColorStop(0, 'rgba(210,240,255,0)');
      grad.addColorStop(0.45, 'rgba(220,245,255,0.5)');
      grad.addColorStop(1, 'rgba(210,240,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 4 + (i % 3) * 2;
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.lineTo(w + 20, y - 85);
      ctx.stroke();
    }
  }, { repeatX: 6, repeatY: 4 });
  const slipperyMat = BM({ color: 0xcdeeff, map: slipperyTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const slipperyPlane = new THREE.Mesh(new THREE.PlaneGeometry(69.4, 45.4), slipperyMat);
  geos.push(slipperyPlane.geometry);
  slipperyPlane.rotation.x = -PI / 2;
  slipperyPlane.position.set(0, 0.07, 0);
  slipperyPlane.renderOrder = 3;
  root.add(slipperyPlane);

  // Funken-Emitter für defekte Förderbänder
  const sparkEmitters = [];
  for (const b of BELTS) {
    const alongX = Math.abs(b.dx) > 0.5;
    const yaw = alongX ? 0 : PI / 2;
    const local = localToWorld(b.cx, b.cz, yaw, b.len / 2 - 0.85, b.w / 2 + 0.1);
    const n = 22;
    const positions = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { positions[i * 3 + 1] = -999; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geos.push(geo);
    const pm = new THREE.PointsMaterial({ color: 0xffcf6e, size: 0.13, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    mats.push(pm);
    const points = new THREE.Points(geo, pm);
    points.frustumCulled = false;
    points.visible = false;
    root.add(points);
    sparkEmitters.push({
      id: b.id, points, positions, origin: { x: local.x, y: b.top + 0.18, z: local.z },
      parts: Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 })), active: false,
    });
  }

  // ============================================================ Hochregallager
  {
    const rng = makeRng(4242);
    const uprights = [], beams = [], braces = [], decks = [], decoPallets = [], decoBoxes = [], decoBlue = [], decoRed = [];
    const boxColors = [], blueColors = [], redColors = [];
    const tints = ['#ffffff', '#f4eadf', '#eadfce', '#e2d2bd', '#f8f0e6'];
    for (const r of HIGH_RACKS) {
      const len = r.x2 - r.x1;
      const bayLen = len / r.bays;
      const zc = (r.z1 + r.z2) / 2;
      for (let i = 0; i <= r.bays; i++) {
        const x = r.x1 + i * bayLen;
        uprights.push(compose(x, r.height / 2, r.z1 + 0.12, 0.13, r.height, 0.13));
        uprights.push(compose(x, r.height / 2, r.z2 - 0.12, 0.13, r.height, 0.13));
      }
      const beamYs = [1.6, 3.2, 4.8, 6.2];
      for (let i = 0; i < r.bays; i++) {
        const xc = r.x1 + (i + 0.5) * bayLen;
        for (const by of beamYs) {
          beams.push(compose(xc, by, r.z1 + 0.14, bayLen - 0.16, 0.12, 0.09));
          beams.push(compose(xc, by, r.z2 - 0.14, bayLen - 0.16, 0.12, 0.09));
        }
        // Diagonalstreben an ausgewählten Rahmen
        if (i % 3 === 0) {
          const bl = Math.hypot(bayLen, 3.2);
          braces.push(compose(xc, 3.2, r.z1 + 0.02, bl, 0.07, 0.07, 0, 0, Math.atan2(3.2, bayLen)));
          braces.push(compose(xc, 3.2, r.z2 - 0.02, bl, 0.07, 0.07, 0, 0, -Math.atan2(3.2, bayLen)));
        }
        for (let bi = 0; bi < 3; bi++) {
          const deckY = beamYs[bi] + 0.085;
          decks.push(compose(xc, deckY, zc, bayLen - 0.2, 0.05, 1.05));
          if (rng() < 0.84) {
            const px = xc + (rng() - 0.5) * 0.14;
            const pz = zc + (rng() - 0.5) * 0.08;
            const palY = deckY + 0.025 + 0.06;
            decoPallets.push(compose(px, palY, pz, 0.95, 0.12, 0.86));
            const top = palY + 0.06 + 0.005;
            const nBoxes = 2 + Math.floor(rng() * 2);
            for (let k = 0; k < nBoxes; k++) {
              const exists = k < 2 || rng() < 0.55;
              if (!exists) continue;
              const bw = 0.5 + rng() * 0.2, bh = 0.34 + rng() * 0.16, bd = 0.46 + rng() * 0.16;
              const ox = k === 0 ? -0.22 : k === 1 ? 0.22 : (rng() - 0.5) * 0.2;
              const oz = (rng() - 0.5) * 0.16;
              const kind = rng();
              if (kind < 0.16) {
                decoBlue.push(compose(px + ox, top + 0.21, pz + oz, 0.5, 0.42, 0.46));
                blueColors.push(rng() > 0.5 ? '#ffffff' : '#dbeafe');
              } else if (kind < 0.24) {
                decoRed.push(compose(px + ox, top + 0.19, pz + oz, 0.46, 0.38, 0.44));
                redColors.push('#ffffff');
              } else {
                decoBoxes.push(compose(px + ox, top + bh / 2, pz + oz, bw, bh, bd));
                boxColors.push(tints[Math.floor(rng() * tints.length)]);
              }
            }
            if (rng() < 0.3) {
              const th = 0.26;
              decoBoxes.push(compose(px + (rng() - 0.5) * 0.3, top + 0.42 + th / 2, pz + (rng() - 0.5) * 0.2, 0.42, th, 0.4));
              boxColors.push(tints[Math.floor(rng() * tints.length)]);
            }
          }
        }
        // Oberste Ebene: einzelne leichte Kartons
        const topDeckY = beamYs[3] + 0.085;
        if (rng() < 0.55) {
          decks.push(compose(xc, topDeckY, zc, bayLen - 0.2, 0.05, 1.05));
          if (rng() < 0.6) {
            decoBoxes.push(compose(xc, topDeckY + 0.025 + 0.15, zc, 0.56, 0.3, 0.5));
            boxColors.push(tints[Math.floor(rng() * tints.length)]);
          }
        }
      }
    }
    inst(G.box, matRackBlue, uprights, { cast: true });
    inst(G.box, matRackOrange, beams, { cast: true });
    inst(G.box, matRackOrange, braces, {});
    inst(G.box, matSteelBlue, decks, { cast: isHigh, receive: true });
    inst(G.box, matDecorPallet, decoPallets, { cast: isHigh });
    inst(G.box, matCardboardDecor, decoBoxes, { cast: isHigh, colors: boxColors });
    inst(G.box, matCrateBlue, decoBlue, { colors: blueColors });
    inst(G.box, matCrateRed, decoRed, { colors: redColors });

    // Schutzpoller am Regalzugang
    for (const [x, z] of [[9.25, -20.0], [9.25, -10.6], [9.25, -19.0], [9.25, -9.5]]) {
      cylMesh(0.22, 0.95, matRailYellow, x, 0.475, z, { cast: true, seg: 8 });
      cylMesh(0.24, 0.16, matSteelDark, x, 0.86, z, { seg: 8 });
    }
    addSignBoard('HOCHREGALLAGER', { width: 6.4, height: 0.74, bg: '#162033', accent: '#f2bf2a', sub: 'LAGERPLÄTZE L1 – L3' }, 21.3, 7.52, -22.88, 0);
    [1, 2, 3].forEach((n, i) => {
      const z = ZONES.storage[`s${n}`];
      addSignBoard(`LAGERPLATZ ${n}`, { width: 2.7, height: 0.52, bg: '#1f2c3a', accent: '#facc15' }, z.x, 6.15, -8.84, 0);
    });
  }

  // =============================================================== Paketlager
  {
    const rng = makeRng(5252);
    const uprights = [], shelves = [], boxes = [], crates = [];
    const boxColors = [], crateColors = [];
    const tints = ['#ffffff', '#f4eadf', '#eadfce', '#e2d2bd'];
    for (const s of PARCEL_SHELVES) {
      const len = s.x2 - s.x1;
      const bays = 4;
      const bayLen = len / bays;
      const zc = (s.z1 + s.z2) / 2;
      for (let i = 0; i <= bays; i++) {
        const x = s.x1 + i * bayLen;
        uprights.push(compose(x, s.height / 2, s.z1 + 0.06, 0.1, s.height, 0.1));
        uprights.push(compose(x, s.height / 2, s.z2 - 0.06, 0.1, s.height, 0.1));
      }
      const shelfYs = [0.28, 0.92, 1.56, 2.15];
      for (const sy of shelfYs) shelves.push(compose((s.x1 + s.x2) / 2, sy, zc, len - 0.08, 0.055, 0.74));
      for (let i = 0; i < bays; i++) {
        const xc = s.x1 + (i + 0.5) * bayLen;
        shelfYs.forEach((sy, level) => {
          const top = sy + 0.0275;
          if (rng() < 0.12) return;
          const count = 1 + Math.floor(rng() * 3);
          for (let k = 0; k < count; k++) {
            const isTop = level === shelfYs.length - 1;
            const bw = 0.36 + rng() * 0.26;
            const bh = isTop ? 0.18 + rng() * 0.12 : 0.28 + rng() * 0.2;
            const bd = 0.42 + rng() * 0.18;
            const slotW = (bayLen - 0.2) / Math.max(1, count);
            const ox = -slotW * (count - 1) / 2 + k * slotW;
            const gx = xc + ox + (rng() - 0.5) * 0.08;
            const gz = zc + (rng() - 0.5) * 0.12;
            if (rng() < 0.2) {
              crates.push(compose(gx, top + 0.15, gz, 0.42, 0.3, 0.48));
              crateColors.push(rng() > 0.5 ? '#ffffff' : '#dbeafe');
            } else {
              boxes.push(compose(gx, top + bh / 2, gz, bw, bh, bd));
              boxColors.push(tints[Math.floor(rng() * tints.length)]);
            }
          }
        });
      }
    }
    inst(G.box, matRackBlue, uprights, { cast: true });
    inst(G.box, matSteelPale, shelves, { cast: true, receive: true });
    inst(G.box, matCardboardDecor, boxes, { colors: boxColors });
    inst(G.box, matCrateBlue, crates, { colors: crateColors });
    // Schild über der vorderen Regalreihe
    addSignBoard('PAKETLAGER', { width: 3.6, height: 0.68, bg: '#162033', accent: '#38bdf8', sub: 'KLEIN- UND MITTELPAKETE' }, -26, 3.02, -2.56, 0);
    box(0.07, 0.62, 0.07, matSteelDark, -27.4, 2.72, -2.62);
    box(0.07, 0.62, 0.07, matSteelDark, -24.6, 2.72, -2.62);
  }

  // ============================================== Warenannahme: Regal Nordwand
  {
    const rng = makeRng(6262);
    const x1 = -33.0, x2 = -21.0, z1 = -22.8, z2 = -21.9, height = 3.2;
    const uprights = [], shelves = [], boxes = [], crates = [];
    const boxColors = [], crateColors = [];
    const tints = ['#ffffff', '#f4eadf', '#eadfce', '#e2d2bd'];
    const bays = 4, bayLen = (x2 - x1) / bays, zc = (z1 + z2) / 2;
    for (let i = 0; i <= bays; i++) {
      const x = x1 + i * bayLen;
      uprights.push(compose(x, height / 2, z1 + 0.06, 0.12, height, 0.12));
      uprights.push(compose(x, height / 2, z2 - 0.06, 0.12, height, 0.12));
    }
    const shelfYs = [0.3, 1.05, 1.8, 2.55, 3.1];
    for (const sy of shelfYs) shelves.push(compose((x1 + x2) / 2, sy, zc, x2 - x1 - 0.08, 0.06, 0.82));
    for (let i = 0; i < bays; i++) {
      const xc = x1 + (i + 0.5) * bayLen;
      for (let li = 0; li < 4; li++) {
        const top = shelfYs[li] + 0.03;
        if (rng() < 0.1) continue;
        const count = 1 + Math.floor(rng() * 3);
        for (let k = 0; k < count; k++) {
          const bw = 0.44 + rng() * 0.34;
          const bh = li === 3 ? 0.34 + rng() * 0.14 : 0.3 + rng() * 0.28;
          const bd = 0.48 + rng() * 0.2;
          const slotW = (bayLen - 0.24) / Math.max(1, count);
          const ox = -slotW * (count - 1) / 2 + k * slotW;
          const gx = xc + ox + (rng() - 0.5) * 0.1;
          const gz = zc + (rng() - 0.5) * 0.1;
          if (rng() < 0.22) {
            crates.push(compose(gx, top + 0.16, gz, 0.48, 0.32, 0.52));
            crateColors.push(rng() > 0.5 ? '#ffffff' : '#bfdbfe');
          } else {
            boxes.push(compose(gx, top + bh / 2, gz, Math.min(bw, 0.62), bh, Math.min(bd, 0.66)));
            boxColors.push(tints[Math.floor(rng() * tints.length)]);
          }
        }
      }
    }
    inst(G.box, matRackBlue, uprights, { cast: true });
    inst(G.box, matSteelPale, shelves, { cast: true, receive: true });
    inst(G.box, matCardboardDecor, boxes, { colors: boxColors });
    inst(G.box, matCrateBlue, crates, { colors: crateColors });
    addSignBoard('WARENANNAHME', { width: 6.0, height: 0.78, bg: '#162033', accent: '#f2bf2a', sub: 'ANLIEFERUNG · KONTROLLE · EINLAGERUNG' }, -26.5, 5.45, -22.88, 0);
  }

  // ============================================================ Förderbänder
  const beltScroll = [];
  for (const b of BELTS) {
    const alongX = Math.abs(b.dx) > 0.5;
    const yaw = alongX ? 0 : PI / 2; // lokale +X-Achse zeigt in Laufrichtung
    const g = new THREE.Group();
    g.position.set(b.cx, 0, b.cz);
    g.rotation.y = yaw;
    root.add(g);
    const len = b.len, w = b.w, top = b.top;
    // Rahmen und Bett
    box(len, 0.16, w + 0.14, matBeltFrame, 0, top - 0.12, 0, { parent: g, cast: true });
    const beltMat = TM(tex.belt, len / 1.35, 1, { roughness: 0.82, metalness: 0.04 });
    box(len - 0.04, 0.04, w - 0.06, beltMat, 0, top - 0.02, 0, { parent: g, receive: true });
    // Seitenwangen mit gelber Schutzkante
    for (const sz of [-1, 1]) {
      box(len + 0.06, 0.2, 0.07, matSteelBlue, 0, top - 0.03, sz * (w / 2 + 0.075), { parent: g, cast: true });
      box(len + 0.08, 0.035, 0.045, matRailYellow, 0, top + 0.078, sz * (w / 2 + 0.075), { parent: g });
      box(len - 0.7, 0.07, 0.06, matSteelBlue, 0, 0.38, sz * (w / 2 - 0.01), { parent: g });
    }
    // Rollen (sichtbar an den Enden und dazwischen)
    for (const lx of [-len / 2 + 0.12, -len / 2 + 1.8, len / 2 - 1.8, len / 2 - 0.12]) {
      cylMesh(0.2, w + 0.2, matRoller, lx, top - 0.13, 0, { parent: g, rx: PI / 2, seg: 8 });
    }
    // Beine und Füße
    for (const lx of [-len / 2 + 0.4, 0, len / 2 - 0.4]) {
      for (const sz of [-1, 1]) {
        box(0.08, top - 0.2, 0.08, matSteelDark, lx, (top - 0.2) / 2, sz * (w / 2 - 0.01), { parent: g });
        box(0.2, 0.04, 0.2, matSteelDark, lx, 0.02, sz * (w / 2 - 0.01), { parent: g });
      }
    }
    // Antriebsmotor
    box(0.42, 0.34, 0.3, matSteelDark, len / 2 - 0.42, top - 0.26, -(w / 2 + 0.13), { parent: g, cast: true });
    box(0.16, 0.1, 0.05, matRailYellow, len / 2 - 0.42, top - 0.24, -(w / 2 + 0.3), { parent: g });
    beltScroll.push({ id: b.id, tex: beltMat.map, speed: b.speed, surface: null });
  }

  // ======================================================= Paketsortieranlage
  {
    const posts = [], sleeves = [];
    for (const [px, pz] of SORTER_POSTS) {
      posts.push(compose(px, 1.575, pz, 0.26, 3.15, 0.26));
      sleeves.push(compose(px, 0.5, pz, 0.32, 1.0, 0.32));
    }
    inst(G.box, matSorterBlue, posts, { cast: true });
    inst(G.box, matHazardPost, sleeves, { cast: true });
    // Querträger
    box(20.7, 0.25, 0.28, matSorterBlue, 21.35, 3.28, -5.5, { cast: true });
    box(20.7, 0.08, 0.09, matSteelLight, 21.35, 3.04, -4.95);

    for (const bz of Object.values(ZONES.bins)) {
      const dark = new THREE.Color(bz.color).multiplyScalar(0.8).getHex();
      const cm = SM({ color: dark, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide });
      const g = new THREE.Group();
      g.position.set(bz.x, 2.5, -4.95);
      g.rotation.x = 0.763; // Schräge: +Z-Ende tiefer
      root.add(g);
      box(1.18, 0.06, 1.6, cm, 0, 0, 0, { parent: g, cast: true });
      box(0.06, 0.26, 1.6, cm, -0.58, 0.13, 0, { parent: g, cast: true });
      box(0.06, 0.26, 1.6, cm, 0.58, 0.13, 0, { parent: g, cast: true });
      box(1.2, 0.09, 0.06, matSteelDark, 0, 0.03, 0.8, { parent: g });
      // Einwurftrichter oben
      const funnel = new THREE.Mesh(G.box, matSteelDark);
      funnel.scale.set(0.9, 0.06, 0.5);
      funnel.position.set(bz.x, 3.08, -5.42);
      funnel.rotation.x = 0.35;
      root.add(funnel);
      const fg = bz.id === 'yellow' ? '#162033' : '#ffffff';
      addSignBoard(bz.short.toUpperCase(), { width: 1.55, height: 0.46, bg: bz.color, fg, accent: '#162033' }, bz.x, 3.44, -5.18, 0);
    }

    // Scannerbogen über Förderband C
    box(0.11, 2.56, 0.11, matSteelDark, 19.12, 1.28, 0.4, { cast: true });
    box(0.11, 2.56, 0.11, matSteelDark, 20.88, 1.28, 0.4, { cast: true });
    box(2.1, 0.24, 0.28, matSteelDark, 20, 2.62, 0.4, { cast: true });
    box(0.86, 0.16, 0.22, matMonitor, 20, 2.44, 0.4);
    const matLaser = SM({ color: 0xff8a8a, emissive: 0xff3355, emissiveIntensity: 1.8, roughness: 0.3 });
    box(0.7, 0.035, 0.035, matLaser, 20, 2.345, 0.42);
    box(0.12, 0.12, 0.04, matScreenGlow, 19.12, 2.15, 0.47);
    box(0.12, 0.12, 0.04, matScreenGlow, 20.88, 2.15, 0.47);
    addSignBoard('SCANNER', { width: 1.25, height: 0.24, bg: '#101820', accent: '#38bdf8' }, 20, 2.63, 0.55, 0);
    // Große Hängeschilder über der Anlage
    box(0.04, 4.75, 0.04, matSteelDark, 17.9, 6.72, -5.38);
    box(0.04, 4.75, 0.04, matSteelDark, 24.8, 6.72, -5.38);
    addSignBoard('PAKETSORTIERANLAGE', { width: 6.4, height: 0.78, bg: '#162033', accent: '#38bdf8', sub: 'ROT · BLAU · GRÜN · GELB' }, 21.35, 4.6, -5.38, 0, { doubleFaced: true });
  }

  // ======================================================== Verpackungsbereich
  {
    const rng = makeRng(7272);
    const tapeRolls = [], smallBoxes = [], dispensers = [], dispenserRolls = [], papers = [], tools = [];
    const boxColors = [];
    for (const t of PACKING_TABLES) {
      const x = t.x, z = t.z, topY = 0.9;
      box(2.66, 0.09, 1.12, matTableTop, x, topY - 0.045, z, { cast: true, receive: true });
      box(2.68, 0.035, 0.06, matSteelBlue, x, topY - 0.05, z + 0.565);
      box(2.68, 0.035, 0.06, matSteelBlue, x, topY - 0.05, z - 0.565);
      for (const lx of [-1.18, 1.18]) for (const lz of [-0.45, 0.45]) {
        box(0.08, 0.76, 0.08, matSteelDark, x + lx, 0.4, z + lz, { cast: true });
      }
      box(2.42, 0.05, 0.9, matSteelPale, x, 0.34, z);
      box(2.3, 0.22, 0.045, matSteelBlue, x, 0.56, z - 0.5);
      // Dekorative Werkzeuge und Packmittel auf der Tischplatte
      tapeRolls.push(compose(x - 0.88 + rng() * 0.2, topY + 0.07, z - 0.22 + rng() * 0.1, 0.16, 0.14, 0.16));
      smallBoxes.push(compose(x + 0.62 + rng() * 0.12, topY + 0.19, z - 0.22, 0.46 + rng() * 0.08, 0.38, 0.4 + rng() * 0.06, 0, (rng() - 0.5) * 0.3, 0));
      boxColors.push(rng() > 0.5 ? '#ffffff' : '#f1e5d6');
      dispensers.push(compose(x - 0.15 + rng() * 0.2, topY + 0.05, z + 0.22, 0.32, 0.1, 0.18, 0, rng() * 0.4, 0));
      dispenserRolls.push(compose(x - 0.05, topY + 0.14, z + 0.22, 0.13, 0.12, 0.13));
      papers.push(compose(x + 0.28, topY + 0.006, z + 0.12, 0.3, 0.012, 0.22, 0, rng() * 0.5, 0));
      tools.push(compose(x - 0.6, topY + 0.03, z + 0.25, 0.22, 0.06, 0.1, 0, rng() * 0.8, 0));
    }
    inst(G.cyl, matTape, tapeRolls, {});
    inst(G.box, matCardboardDecor, smallBoxes, { colors: boxColors });
    inst(G.box, matMonitor, dispensers, {});
    inst(G.cyl, matTape, dispenserRolls, {});
    inst(G.box, matPaper, papers, {});
    inst(G.box, matRailYellow, tools, {});
    // Hängeschild unter der Empore
    box(0.04, 0.4, 0.04, matSteelDark, -12.0, 3.45, 6.2);
    box(0.04, 0.4, 0.04, matSteelDark, -9.0, 3.45, 6.2);
    addSignBoard('VERPACKUNG', { width: 3.2, height: 0.62, bg: '#162033', accent: '#7dd3fc', sub: 'KARTONS · KLEBEBAND · ETIKETTEN' }, -10.5, 3.03, 6.2, PI);
  }

  // ==================================================== Gabelstaplerparkplatz
  {
    const lines = [];
    for (const x of [-4.6, -2.3, 0, 2.3, 4.6]) lines.push(compose(x, 0.036, 16.85, 0.1, 0.012, 7.5));
    lines.push(compose(0, 0.036, 13.1, 9.2, 0.012, 0.1));
    lines.push(compose(0, 0.036, 20.6, 9.2, 0.012, 0.1));
    // Stellplatz für den Lieferwagen
    lines.push(compose(5.3, 0.036, 15.8, 0.1, 0.012, 4.7));
    lines.push(compose(10.5, 0.036, 15.8, 0.1, 0.012, 4.7));
    lines.push(compose(7.9, 0.036, 13.5, 5.1, 0.012, 0.1));
    lines.push(compose(7.9, 0.036, 18.1, 5.1, 0.012, 0.1));
    inst(G.box, matWhitePaint, lines, { receive: true });
    box(0.04, 0.4, 0.04, matSteelDark, 0.2, 3.45, 6.2);
    box(0.04, 0.4, 0.04, matSteelDark, 3.8, 3.45, 6.2);
    addSignBoard('GABELSTAPLER', { width: 3.4, height: 0.62, bg: '#162033', accent: '#f2bf2a', sub: 'PALETTENHEBER · LIEFERWAGEN' }, 2.0, 3.03, 6.2, PI);
  }

  // ============================================== Empore, Treppe, Geländer
  {
    // Bodenplatten der Empore (Aussparung für den Aufzugsschacht)
    const floorRects = [
      { x1: -34, x2: 4.2, z1: 5, z2: 5.4 },
      { x1: -34, x2: -1.2, z1: 5.4, z2: 21 },
      { x1: 3.2, x2: 4.2, z1: 5.4, z2: 21 },
      { x1: -1.2, x2: 3.2, z1: 9.6, z2: 21 },
    ];
    for (const r of floorRects) {
      box(r.x2 - r.x1, 0.35, r.z2 - r.z1, matMezzFloor, (r.x1 + r.x2) / 2, 3.825, (r.z1 + r.z2) / 2, { cast: true, receive: true });
    }
    // Attika / Abschlusskante vorn
    box(38.2, 0.38, 0.1, matSteelBlue, -14.9, 3.82, 4.96, { cast: true });
    box(23.7, 0.03, 0.16, matRailYellow, -22.15, 4.016, 5.08, { receive: true });
    box(9.9, 0.03, 0.16, matRailYellow, -0.75, 4.016, 5.08, { receive: true });
    // Läufer im Flur
    box(29.4, 0.016, 1.15, matCarpet, -18.7, 4.012, 7.15, { receive: true });
    // Unterzüge unter der Empore
    for (const z of [5.65, 13.2, 20.5]) box(38.0, 0.32, 0.26, matSteelBlue, -14.9, 3.44, z);
    for (const x of [-33, -22, -11, 1]) box(0.24, 0.3, 15.5, matSteelBlue, x, 3.45, 13.1);

    // Stahlstützen inkl. Warnstreifen-Sockel und Kapitelle
    const cols = [], colSleeves = [], colCaps = [];
    for (const [cx, cz] of COLUMNS) {
      cols.push(compose(cx, 2, cz, 0.48, 4, 0.48));
      colSleeves.push(compose(cx, 0.46, cz, 0.53, 0.92, 0.53));
      colCaps.push(compose(cx, 3.9, cz, 0.7, 0.2, 0.7));
    }
    inst(G.box, matColumn, cols, { cast: true, receive: true });
    inst(G.box, matHazardPost, colSleeves, { cast: true });
    inst(G.box, matSteelBlue, colCaps, {});

    // Geländer: Pfosten, Holm, Mittelholm, Fußleiste
    const rPosts = [], rTop = [], rMid = [], rKick = [];
    const railY = 4.0;
    function railX(x1, x2, z) {
      const len = x2 - x1, n = Math.max(2, Math.ceil(len / 1.9));
      for (let i = 0; i <= n; i++) rPosts.push(compose(x1 + (len * i) / n, railY + 0.53, z, 0.065, 1.06, 0.065));
      rTop.push(compose((x1 + x2) / 2, railY + 1.08, z, len, 0.07, 0.08));
      rMid.push(compose((x1 + x2) / 2, railY + 0.56, z, len, 0.04, 0.045));
      rKick.push(compose((x1 + x2) / 2, railY + 0.1, z, len, 0.07, 0.035));
    }
    function railZ(z1, z2, x) {
      const len = z2 - z1, n = Math.max(2, Math.ceil(len / 1.7));
      for (let i = 0; i <= n; i++) rPosts.push(compose(x, railY + 0.53, z1 + (len * i) / n, 0.065, 1.06, 0.065));
      rTop.push(compose(x, railY + 1.08, (z1 + z2) / 2, 0.08, 0.07, len));
      rMid.push(compose(x, railY + 0.56, (z1 + z2) / 2, 0.045, 0.04, len));
      rKick.push(compose(x, railY + 0.1, (z1 + z2) / 2, 0.035, 0.07, len));
    }
    railX(-34, -10.3, 4.91);
    railX(-5.7, 4.2, 4.91);
    railZ(5.0, 21.0, 4.29);
    railX(-34, 4.2, 20.95);
    inst(G.box, matRailDark, rPosts, { cast: true });
    inst(G.box, matRailYellow, rTop, { cast: true });
    inst(G.box, matRailDark, rMid, {});
    inst(G.box, matRailDark, rKick, {});

    // Treppe: 12 Stufen entlang der Rampe (x -10.3..-5.7, z -1..5)
    const steps = [], nosings = [];
    const rise = 4 / 12;
    for (let i = 0; i < 12; i++) {
      const zc = -1 + (i + 0.5) * 0.5;
      const top = (i + 1) * rise;
      steps.push(compose(-8, top / 2, zc, 4.6, top, 0.5));
      nosings.push(compose(-8, top + 0.014, zc + 0.2, 4.6, 0.028, 0.08));
    }
    inst(G.box, matStair, steps, { cast: true, receive: true });
    inst(G.box, matRailYellow, nosings, {});
    // Schräge Wangen
    const slopeAngle = -Math.atan2(4, 6);
    box(0.1, 0.38, 7.25, matSteelBlue, -10.4, 1.82, 2.0, { rx: slopeAngle, cast: true });
    box(0.1, 0.38, 7.25, matSteelBlue, -5.6, 1.82, 2.0, { rx: slopeAngle, cast: true });
    // Treppengeländer (seitlich, entlang der Steigung)
    const sPosts = [], sTops = [], sMids = [];
    for (const x of [-10.46, -5.54]) {
      for (let i = 0; i <= 6; i++) {
        const z = -1 + i;
        const ramp = (2 / 3) * (z + 1);
        sPosts.push(compose(x, ramp + 0.525, z, 0.07, 1.05, 0.07));
      }
      sTops.push(compose(x, 3.06, 2.0, 0.08, 0.085, 7.215, slopeAngle, 0, 0));
      sMids.push(compose(x, 2.55, 2.0, 0.045, 0.05, 7.215, slopeAngle, 0, 0));
    }
    inst(G.box, matRailDark, sPosts, { cast: true });
    inst(G.box, matRailYellow, sTops, { cast: true });
    inst(G.box, matRailDark, sMids, {});
  }

  // ============================================ Pausenraum & Großraumbüro (Wände)
  {
    const roomWalls = STATIC_COLLIDERS.filter((c) => c.tag === 'room-wall');
    for (const c of roomWalls) {
      const cx = (c.x1 + c.x2) / 2, cz = (c.z1 + c.z2) / 2;
      const w = c.x2 - c.x1, d = c.z2 - c.z1;
      const isFront = Math.abs(c.z1 - 9.4) < 0.02 && Math.abs(c.z2 - 9.58) < 0.02;
      if (isFront && w > 0.6) {
        const lowTop = 5.15, glassTop = 6.55;
        box(w, lowTop - 4.0, d, matRoomWall, cx, (4.0 + lowTop) / 2, cz, { receive: true, cast: true });
        box(w - 0.14, glassTop - lowTop, 0.09, matGlass, cx, (lowTop + glassTop) / 2, cz, {});
        box(w, 0.09, d + 0.06, matSteelBlue, cx, lowTop + 0.02, cz);
        box(w, 0.09, d + 0.06, matSteelBlue, cx, glassTop, cz);
        const nBar = Math.max(2, Math.round(w / 1.6));
        for (let k = 1; k < nBar; k++) box(0.07, glassTop - lowTop, 0.15, matSteelBlue, c.x1 + (w * k) / nBar, (lowTop + glassTop) / 2, cz);
        box(w, c.y1 - glassTop, d, matRoomWall, cx, (glassTop + c.y1) / 2, cz, { receive: true, cast: true });
      } else {
        box(w, c.y1 - c.y0, d, matRoomWall, cx, (c.y0 + c.y1) / 2, cz, { receive: true, cast: true });
      }
      box(w + 0.05, 0.09, d + 0.05, matSteelBlue, cx, c.y1 + 0.02, cz);
    }

    // Türrahmen mit geöffneten Türblättern
    const matDoor = TM(tex.wood, 1, 1, { roughness: 0.6, color: 0xb6c2cf });
    const matDoorHinge = SM({ color: 0xc6ced6, roughness: 0.35, metalness: 0.6 });
    const doors = [{ x1: -27.5, x2: -25.9 }, { x1: -16.2, x2: -14.6 }, { x1: -7.4, x2: -5.8 }];
    for (const dr of doors) {
      const midX = (dr.x1 + dr.x2) / 2, zc = 9.49;
      box(0.11, 2.36, 0.23, matSteelBlue, dr.x1 + 0.02, 5.18, zc, { cast: true });
      box(0.11, 2.36, 0.23, matSteelBlue, dr.x2 - 0.02, 5.18, zc, { cast: true });
      box(dr.x2 - dr.x1, 0.14, 0.23, matSteelBlue, midX, 6.38, zc, { cast: true });
      box(dr.x2 - dr.x1 - 0.04, 0.96, 0.18, matRoomWall, midX, 6.92, zc);
      box(dr.x2 - dr.x1, 0.08, 0.23, matSteelBlue, midX, 7.42, zc);
      const leafW = dr.x2 - dr.x1 - 0.14;
      const hinge = new THREE.Group();
      hinge.position.set(dr.x2 - 0.07, 4.0, 9.56);
      hinge.rotation.y = 1.12;
      root.add(hinge);
      box(leafW, 2.22, 0.045, matDoor, -leafW / 2, 1.11, 0, { parent: hinge, cast: true, receive: true });
      box(leafW * 0.46, 0.72, 0.055, matGlass, -leafW / 2, 1.58, 0, { parent: hinge });
      box(0.08, 0.22, 0.07, matDoorHinge, -leafW + 0.1, 1.05, 0.04, { parent: hinge });
      box(0.08, 0.22, 0.07, matDoorHinge, -leafW + 0.1, 1.05, -0.04, { parent: hinge });
    }

    addSignBoard('PAUSE', { width: 1.9, height: 0.42, bg: '#162033', accent: '#f2bf2a' }, -26.7, 6.97, 9.38, PI);
    addSignBoard('BÜRO', { width: 2.1, height: 0.42, bg: '#162033', accent: '#38bdf8' }, -10.4, 6.97, 9.38, PI);
  }

  // ============================================================ Großraumbüro
  {
    const rng = makeRng(8282);
    const tops = [], frames = [], monBases = [], monStands = [], monBodies = [], monScreens = [], keybs = [], mice = [], mugs = [], papers = [];
    for (const d of DESKS) {
      const topY = 4.78;
      tops.push(compose(d.x, topY - 0.035, d.z, 2.5, 0.07, 1.24));
      frames.push(compose(d.x - 1.18, 4.39, d.z, 0.06, 0.74, 1.1));
      frames.push(compose(d.x + 1.18, 4.39, d.z, 0.06, 0.74, 1.1));
      frames.push(compose(d.x, 4.42, d.z - 0.5, 2.3, 0.58, 0.04));
      frames.push(compose(d.x, 4.55, d.z, 0.08, 0.42, 0.94));
      for (const ox of [-0.6, 0.6]) {
        monBases.push(compose(d.x + ox, topY + 0.015, d.z - 0.18, 0.26, 0.025, 0.18));
        monStands.push(compose(d.x + ox, topY + 0.1, d.z - 0.18, 0.06, 0.17, 0.05));
        monBodies.push(compose(d.x + ox, topY + 0.32, d.z - 0.13, 0.58, 0.36, 0.05));
        monScreens.push(compose(d.x + ox, topY + 0.32, d.z - 0.1, 0.52, 0.3, 0.012));
        keybs.push(compose(d.x + ox, topY + 0.014, d.z + 0.28, 0.44, 0.025, 0.15));
        mice.push(compose(d.x + ox + 0.32, topY + 0.014, d.z + 0.28, 0.065, 0.026, 0.1));
      }
      mugs.push(compose(d.x - 0.2, topY + 0.05, d.z + 0.2, 0.09, 0.1, 0.09));
      papers.push(compose(d.x + 1.02, topY + 0.007, d.z + 0.3, 0.2, 0.012, 0.28, 0, (rng() - 0.5) * 0.5, 0));
      papers.push(compose(d.x - 1.02, topY + 0.007, d.z - 0.25, 0.21, 0.012, 0.3, 0, (rng() - 0.5) * 0.5, 0));
      papers.push(compose(d.x + 0.08, topY + 0.007, d.z + 0.35, 0.23, 0.012, 0.3, 0, (rng() - 0.5) * 0.4, 0));
    }
    inst(G.box, matDeskTop, tops, { cast: true, receive: true });
    inst(G.box, matDeskFrame, frames, { cast: true, receive: true });
    inst(G.box, matMonitor, monBases, {});
    inst(G.box, matMonitor, monStands, {});
    inst(G.box, matMonitor, monBodies, { cast: true });
    inst(G.box, matScreenGlow, monScreens, {});
    inst(G.box, matKeyboard, keybs, {});
    inst(G.box, matKeyboard, mice, {});
    inst(G.cyl8, matMug, mugs, {});
    inst(G.box, matPaper, papers, {});

    // Teppichläufer zwischen den Tischreihen
    box(11.0, 0.014, 1.45, matCarpet, -10.4, 4.022, 15.1, { receive: true });

    // Whiteboard an der Westwand des Büros
    const wbTex = canvasTex(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f7f9fb'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1f3c63'; ctx.fillRect(0, 0, w, 42);
      ctx.fillStyle = '#ffffff'; ctx.font = '700 24px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('SCHICHTPLAN & AUFTRÄGE', 18, 22);
      ctx.strokeStyle = '#9fb2c6'; ctx.lineWidth = 2;
      for (const x of [30, 175, 330, 480]) { ctx.beginPath(); ctx.moveTo(x, 52); ctx.lineTo(x, h - 12); ctx.stroke(); }
      for (const y of [96, 140, 184, 226]) { ctx.beginPath(); ctx.moveTo(12, y); ctx.lineTo(w - 12, y); ctx.stroke(); }
      ctx.fillStyle = '#d6493d'; ctx.fillRect(34, 62, 64, 44);
      ctx.fillStyle = '#f2bf2a'; ctx.fillRect(108, 100, 56, 36);
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(40, 148, 60, 44);
      ctx.fillStyle = '#34b86b'; ctx.fillRect(344, 150, 70, 52);
      ctx.fillStyle = '#27303c';
      for (let i = 0; i < 9; i++) ctx.fillRect(188, 56 + i * 20, 80 + (i % 3) * 25, 5);
      ctx.fillStyle = '#f472b6'; ctx.fillRect(200, 160, 54, 40);
      ctx.fillStyle = '#1f3c63'; ctx.font = '700 18px Arial, sans-serif';
      ctx.fillText('L1  L2  L3', 352, 70); ctx.fillText('TOR 1-3', 352, 108);
    });
    if (wbTex) {
      const wbMat = SM({ map: wbTex, roughness: 0.55, metalness: 0.05 });
      const board = new THREE.Mesh(G.plane, wbMat);
      board.scale.set(2.8, 1.28, 1);
      board.position.set(-17.95, 5.9, 15.0);
      board.rotation.y = PI / 2;
      root.add(board);
    }
    box(0.07, 0.07, 2.96, matSteelDark, -17.94, 6.57, 15.0);
    box(0.07, 0.07, 2.96, matSteelDark, -17.94, 5.23, 15.0);
    box(0.07, 1.4, 0.07, matSteelDark, -17.94, 5.9, 15.0 - 1.44);
    box(0.07, 1.4, 0.07, matSteelDark, -17.94, 5.9, 15.0 + 1.44);
    box(0.12, 0.05, 1.0, matSteelDark, -17.88, 5.2, 15.3);
  }

  // ============================================ Außenbereich: Zaun, Autos, Laternen
  {
    // Zaun entlang der Parkplatzgrenzen (passend zu den Kollisionen)
    const posts = [], bars = [], rails = [];
    const fenceH = 2.15;
    // axis 'z': Zaun verläuft entlang Z bei fester X-Position (Übergabe: zStart, zEnde)
    // axis 'x': Zaun verläuft entlang X bei fester Z-Position (Übergabe: xStart, xEnde)
    function fenceRun(start, end, axis, fixed) {
      const a = start, b = end;
      const len = b - a;
      const nPosts = Math.max(1, Math.round(len / 3.2));
      for (let i = 0; i <= nPosts; i++) {
        const p = a + (len * i) / nPosts;
        if (axis === 'z') posts.push(compose(fixed, fenceH / 2, p, 0.11, fenceH, 0.11));
        else posts.push(compose(p, fenceH / 2, fixed, 0.11, fenceH, 0.11));
      }
      const nBars = Math.floor(len / 0.34);
      for (let i = 1; i < nBars; i++) {
        const p = a + i * 0.34;
        if (axis === 'z') bars.push(compose(fixed, fenceH / 2 + 0.05, p, 0.035, fenceH - 0.25, 0.035));
        else bars.push(compose(p, fenceH / 2 + 0.05, fixed, 0.035, fenceH - 0.25, 0.035));
      }
      for (const ry of [0.32, 1.05, 1.95]) {
        if (axis === 'z') rails.push(compose(fixed, ry, (a + b) / 2, 0.055, 0.06, len));
        else rails.push(compose((a + b) / 2, ry, fixed, len, 0.06, 0.055));
      }
    }
    fenceRun(23.5, 48.0, 'z', -32.35);
    fenceRun(23.5, 48.0, 'z', 32.35);
    fenceRun(-32.35, 32.35, 'x', 48.05);
    inst(G.box, matFencePost, posts, { cast: true });
    inst(G.box, matSteelLight, bars, {});
    inst(G.box, matSteelLight, rails, {});

    // Geparkte Autos (Deko, Kollisionen aus PARKED_CARS)
    for (const car of PARKED_CARS) {
      const g = new THREE.Group();
      g.position.set(car.x, 0, car.z);
      g.rotation.y = car.yaw || 0;
      root.add(g);
      const paint = SM({ color: car.color, roughness: 0.38, metalness: 0.35 });
      box(1.78, 0.52, 3.92, paint, 0, 0.62, 0, { parent: g, cast: true, receive: true });
      box(1.56, 0.44, 1.95, paint, 0, 1.08, 0.12, { parent: g, cast: true });
      box(1.44, 0.34, 0.05, matGlass, 0, 1.12, -0.9, { parent: g, rx: -0.22 });
      box(1.44, 0.34, 0.05, matGlass, 0, 1.12, 1.14, { parent: g, rx: 0.22 });
      box(0.04, 0.32, 1.74, matGlass, 0.79, 1.11, 0.12, { parent: g });
      box(0.04, 0.32, 1.74, matGlass, -0.79, 1.11, 0.12, { parent: g });
      box(1.7, 0.12, 0.16, matTire, 0, 0.38, -1.94, { parent: g });
      box(1.7, 0.12, 0.16, matTire, 0, 0.38, 1.94, { parent: g });
      for (const sx of [-1, 1]) {
        for (const sz of [-1.24, 1.26]) {
          cylMesh(0.66, 0.22, matTire, sx * 0.86, 0.34, sz, { parent: g, rz: PI / 2, seg: 12 });
          cylMesh(0.34, 0.235, matHub, sx * 0.87, 0.34, sz, { parent: g, rz: PI / 2, seg: 8 });
        }
        box(0.36, 0.13, 0.05, matStreetBulb, sx * 0.6, 0.67, -1.965, { parent: g });
        box(0.34, 0.12, 0.05, matPaintRed, sx * 0.6, 0.67, 1.965, { parent: g });
      }
    }

    // Lichtmasten am Parkplatzrand
    for (const [lx, lz, dir] of [[-31.3, 27.2, 1], [31.3, 27.2, -1], [-31.3, 41.2, 1], [31.3, 41.2, -1], [0, 47.3, 0]]) {
      const g = new THREE.Group();
      g.position.set(lx, 0, lz);
      root.add(g);
      cylMesh(0.36, 0.36, matApron, 0, 0.18, 0, { parent: g, seg: 10 });
      cylMesh(0.16, 7.2, matSteelDark, 0, 3.7, 0, { parent: g, seg: 10, cast: true });
      if (dir !== 0) {
        box(1.6, 0.11, 0.11, matSteelDark, dir * 0.72, 7.25, 0, { parent: g });
        box(0.7, 0.12, 0.3, matSteelDark, dir * 1.42, 7.18, 0, { parent: g });
        box(0.56, 0.06, 0.22, matStreetBulb, dir * 1.42, 7.1, 0, { parent: g });
      } else {
        box(0.3, 0.12, 0.7, matSteelDark, 0, 7.25, 0.3, { parent: g });
        box(0.22, 0.06, 0.56, matStreetBulb, 0, 7.17, 0.3, { parent: g });
      }
    }

    // Sattelauflieger an Tor 3 (Kollision: x 25.55..28.45, z 23.75..33.6)
    {
      const g = new THREE.Group();
      g.position.set(27, 0, 0);
      root.add(g);
      // Kastenaufbau
      box(0.09, 2.52, 9.35, matTrailerSide, -1.37, 2.3, 28.63, { parent: g, cast: true });
      box(0.09, 2.52, 9.35, matTrailerSide, 1.37, 2.3, 28.63, { parent: g, cast: true });
      box(2.82, 0.1, 9.35, matTrailerDark, 0, 3.59, 28.63, { parent: g, cast: true });
      box(2.72, 0.1, 9.2, matTrailerDark, 0, 1.02, 28.63, { parent: g });
      box(2.84, 2.6, 0.1, matTrailerBlue, 0, 2.3, 33.34, { parent: g, cast: true });
      // Heck im Bereich des Tores (z = 23.9)
      box(2.84, 2.6, 0.12, matTrailerBlue, 0, 2.3, 23.9, { parent: g });
      for (const sx of [-0.7, 0.7]) {
        box(1.32, 2.42, 0.07, matTrailerSide, sx, 2.3, 23.82, { parent: g });
        box(0.06, 2.46, 0.1, matSteelLight, sx + (sx < 0 ? 0.4 : -0.4), 2.3, 23.77, { parent: g });
        box(0.1, 0.22, 0.08, matHazardPost, sx + (sx < 0 ? 0.44 : -0.44), 2.3, 23.76, { parent: g });
      }
      // Seitliche Logos
      addSignBoard('DC3D LOGISTICS', { width: 5.0, height: 1.05, bg: '#f2f5f8', fg: '#17365c', accent: '#e9822f', sub: 'DISASTER COMPANY 3D · V1.0' }, 25.545, 2.55, 29.0, -PI / 2);
      addSignBoard('DC3D LOGISTICS', { width: 5.0, height: 1.05, bg: '#f2f5f8', fg: '#17365c', accent: '#e9822f', sub: 'DISASTER COMPANY 3D · V1.0' }, 28.455, 2.55, 29.0, PI / 2);
      // Unterfahrschutz, Stützen, Räder
      box(2.7, 0.16, 0.14, matHazardShort, 0, 0.92, 24.0, { parent: g });
      for (const sz of [24.35, 25.0]) box(2.4, 0.18, 0.16, matTrailerDark, 0, 0.82, sz, { parent: g });
      // Stützbeine
      for (const sx of [-0.82, 0.82]) {
        box(0.16, 1.05, 0.16, matSteelDark, sx, 0.52, 30.3, { parent: g });
        box(0.5, 0.08, 0.5, matSteelDark, sx, 0.05, 30.3, { parent: g });
      }
      // Radachsen (Tandem)
      for (const sz of [31.35, 32.45]) {
        for (const sx of [-1, 1]) {
          cylMesh(1.0, 0.34, matTire, sx * 1.12, 0.5, sz, { parent: g, rz: PI / 2, seg: 14, cast: true });
          cylMesh(0.52, 0.36, matHub, sx * 1.13, 0.5, sz, { parent: g, rz: PI / 2, seg: 10 });
        }
        box(2.1, 0.16, 0.18, matTrailerDark, 0, 0.5, sz, { parent: g });
      }
      box(2.75, 0.55, 0.05, matTire, 0, 0.58, 32.95, { parent: g });
      // Seitenunterfahrschutz
      for (const sx of [-1.39, 1.39]) {
        box(0.05, 0.1, 3.6, matSteelLight, sx, 0.55, 29.2, { parent: g });
        box(0.05, 0.1, 3.6, matSteelLight, sx, 0.8, 29.2, { parent: g });
        for (const sz of [27.7, 29.2, 30.7]) box(0.07, 0.5, 0.07, matSteelDark, sx, 0.65, sz, { parent: g });
      }
    }
  }

  // ================================================================ Aufzug
  let elevatorDeck = null;
  let elevatorDoorLeaves = [];
  const elevatorDoorOpen = [1, 0]; // Index 0 = untere Etage, 1 = obere Etage
  let elevatorLight = null;
  {
    const sx1 = MAP.shaft.x1, sx2 = MAP.shaft.x2, sz1 = MAP.shaft.z1, sz2 = MAP.shaft.z2;
    const deckCx = (MAP.elevatorDeck.x1 + MAP.elevatorDeck.x2) / 2; // 1.0
    const deckCz = (MAP.elevatorDeck.z1 + MAP.elevatorDeck.z2) / 2; // 7.5
    const shaftH = 7.55;
    const glassT = 0.055;

    // Glassegmente an Nord-, Süd- und Ostseite (untere und obere Etage)
    for (const y of [1.82, 5.8]) {
      const h = y < 3 ? 3.25 : 2.95;
      // Nordwand (z = sz1 + 0.11)
      box(sx2 - sx1 - 0.24, h, glassT, matGlass, (sx1 + sx2) / 2, y, sz1 + 0.11, { parent: root });
      // Südwand (z = sz2 - 0.11)
      box(sx2 - sx1 - 0.24, h, glassT, matGlass, (sx1 + sx2) / 2, y, sz2 - 0.11, { parent: root });
      // Ostwand (x = sx2 - 0.11)
      box(glassT, h, sz2 - sz1 - 0.24, matGlass, sx2 - 0.11, y, (sz1 + sz2) / 2, { parent: root });
      // Westwand links/rechts der Türöffnung
      const dz1 = MAP.elevator.doorZ1, dz2 = MAP.elevator.doorZ2;
      const wSegs = [
        [sz1 + 0.06, dz1 - 0.06],
        [dz2 + 0.06, sz2 - 0.06],
      ];
      for (const [a, b] of wSegs) {
        if (b - a > 0.1) box(glassT, h, b - a, matGlass, sx1 + 0.11, y, (a + b) / 2, { parent: root });
      }
    }

    // Stahlrahmen: Pfosten, Riegel, Sockelblenden
    const vPosts = [];
    for (const [px, pz] of [[sx1 + 0.11, sz1 + 0.11], [sx1 + 0.11, sz2 - 0.11], [sx2 - 0.11, sz1 + 0.11], [sx2 - 0.11, sz2 - 0.11], [sx1 + 0.11, MAP.elevator.doorZ1], [sx1 + 0.11, MAP.elevator.doorZ2]]) {
      vPosts.push(compose(px, shaftH / 2, pz, 0.17, shaftH, 0.17));
    }
    for (const px of [-0.05, 2.05]) {
      vPosts.push(compose(px, shaftH / 2, sz1 + 0.11, 0.09, shaftH, 0.09));
      vPosts.push(compose(px, shaftH / 2, sz2 - 0.11, 0.09, shaftH, 0.09));
    }
    for (const pz of [6.55, 8.45]) vPosts.push(compose(sx2 - 0.11, shaftH / 2, pz, 0.09, shaftH, 0.09));
    inst(G.box, matSteelBlue, vPosts, { cast: true });
    // Horizontale Riegel
    for (const yy of [0.1, 2.82, 4.02, 6.72, 7.48]) {
      box(sx2 - sx1 - 0.1, 0.13, 0.15, matSteelDark, (sx1 + sx2) / 2, yy, sz1 + 0.11);
      box(sx2 - sx1 - 0.1, 0.13, 0.15, matSteelDark, (sx1 + sx2) / 2, yy, sz2 - 0.11);
      box(0.15, 0.13, sz2 - sz1 - 0.1, matSteelDark, sx2 - 0.11, yy, (sz1 + sz2) / 2);
    }
    // Sockelblenden (bündig zu den Schachtwänden)
    for (const yy of [0.45, 4.45]) {
      const hh = 0.7;
      box(sx2 - sx1 - 0.2, hh, 0.07, matSteelBlue, (sx1 + sx2) / 2, yy, sz1 + 0.07);
      box(sx2 - sx1 - 0.2, hh, 0.07, matSteelBlue, (sx1 + sx2) / 2, yy, sz2 - 0.07);
      box(0.07, hh, sz2 - sz1 - 0.2, matSteelBlue, sx2 - 0.07, yy, (sz1 + sz2) / 2);
    }
    // Warnstreifen an den Türpfosten
    box(0.16, 2.35, 0.15, matHazardPost, sx1 + 0.11, 1.28, MAP.elevator.doorZ1 - 0.1);
    box(0.16, 2.35, 0.15, matHazardPost, sx1 + 0.11, 1.28, MAP.elevator.doorZ2 + 0.1);
    box(0.16, 2.35, 0.15, matHazardPost, sx1 + 0.11, 5.28, MAP.elevator.doorZ1 - 0.1);
    box(0.16, 2.35, 0.15, matHazardPost, sx1 + 0.11, 5.28, MAP.elevator.doorZ2 + 0.1);
    // Schwellenbleche unten und oben
    box(0.36, 0.025, 2.0, matSteelLight, sx1 - 0.06, 0.022, deckCz, { receive: true });
    box(0.36, 0.025, 2.0, matSteelLight, sx1 - 0.06, 4.022, deckCz, { receive: true });

    // Schiebetüren: je Etage zwei Glastüren, die zur Seite aufgehen
    for (const [levelIdx, baseY] of [[0, 0], [1, 4]]) {
      for (const side of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(sx1 + 0.02, baseY, deckCz + side * 0.5);
        root.add(g);
        // Türblatt (Breite 1.0 entlang z, Höhe 2.5)
        box(0.055, 2.34, 0.9, matGlass, 0, 1.3, 0, { parent: g });
        box(0.07, 0.16, 1.0, matSteelBlue, 0, 0.1, 0, { parent: g });
        box(0.07, 0.1, 1.0, matSteelBlue, 0, 2.5, 0, { parent: g });
        box(0.07, 2.5, 0.07, matSteelBlue, 0, 1.3, -0.47, { parent: g });
        box(0.07, 2.5, 0.07, matSteelBlue, 0, 1.3, 0.47, { parent: g });
        box(0.065, 0.24, 0.86, matHazardShort, 0, 1.32, 0, { parent: g });
        g.userData.side = side;
        g.userData.level = levelIdx;
        g.userData.closedZ = deckCz + side * 0.5;
        elevatorDoorLeaves.push(g);
      }
    }

    // Beschilderung und Rufpaneele
    addSignBoard('AUFZUG', { width: 1.5, height: 0.42, bg: '#162033', accent: '#f2bf2a', sub: 'ETAGE 0 · 1' }, sx1 - 0.12, 2.98, deckCz, -PI / 2);
    addSignBoard('AUFZUG', { width: 1.5, height: 0.42, bg: '#162033', accent: '#f2bf2a', sub: 'ETAGE 0 · 1' }, sx1 - 0.12, 6.92, deckCz, -PI / 2);
    for (const py of [1.42, 5.38]) {
      box(0.07, 0.34, 0.22, matSteelDark, sx1 - 0.17, py, 6.25);
      box(0.035, 0.09, 0.09, matScreenGlow, sx1 - 0.22, py + 0.05, 6.25);
      box(0.035, 0.09, 0.09, matEmergency, sx1 - 0.22, py - 0.09, 6.25);
      box(0.05, 0.05, 0.05, matRailYellow, sx1 - 0.2, py - 0.24, 6.25);
    }

    // Bewegliche Aufzugskabine (Oberfläche bei lokaler y = 0)
    elevatorDeck = new THREE.Group();
    elevatorDeck.name = 'ElevatorDeck';
    elevatorDeck.position.set(deckCx, 0, deckCz);
    root.add(elevatorDeck);
    // Kabinenboden 4.0 x 3.8 m, Oberkante bei y = 0
    box(4.0, 0.14, 3.8, matSteelBlue, 0, -0.07, 0, { parent: elevatorDeck, receive: true });
    box(3.86, 0.03, 3.66, matTableTop, 0, 0.004, 0, { parent: elevatorDeck, receive: true });
    // Rutschfeste Streifen + Warnkante an der Tür
    box(0.16, 0.016, 3.8, matHazardShort, -1.93, 0.022, 0, { parent: elevatorDeck });
    box(0.16, 0.016, 3.8, matRailYellow, 1.93, 0.022, 0, { parent: elevatorDeck });
    box(4.0, 0.016, 0.14, matRailYellow, 0, 0.022, -1.84, { parent: elevatorDeck });
    box(4.0, 0.016, 0.14, matRailYellow, 0, 0.022, 1.84, { parent: elevatorDeck });
    // Rückwand (Ost, x=+1.96) und Seitenwände (Nord/Süd) mit Sockel + Glas
    for (const sz of [-1, 1]) {
      box(3.9, 0.95, 0.07, matSteelBlue, 0, 0.48, sz * 1.88, { parent: elevatorDeck });
      box(3.8, 1.35, 0.045, matGlass, 0, 1.64, sz * 1.88, { parent: elevatorDeck });
      box(3.94, 0.08, 0.09, matSteelLight, 0, 2.36, sz * 1.88, { parent: elevatorDeck });
      box(0.07, 2.4, 0.09, matSteelBlue, -1.9, 1.2, sz * 1.88, { parent: elevatorDeck });
    }
    box(0.07, 0.95, 3.68, matSteelBlue, 1.94, 0.48, 0, { parent: elevatorDeck });
    box(0.045, 1.35, 3.6, matGlass, 1.94, 1.64, 0, { parent: elevatorDeck });
    box(0.09, 2.4, 0.08, matSteelBlue, 1.94, 1.2, 0, { parent: elevatorDeck });
    box(0.09, 2.4, 0.08, matSteelLight, 1.94, 1.2, -1.3, { parent: elevatorDeck });
    box(0.09, 2.4, 0.08, matSteelLight, 1.94, 1.2, 1.3, { parent: elevatorDeck });
    // Handläufe
    box(0.055, 0.055, 3.3, matSteelLight, 1.8, 1.02, 0, { parent: elevatorDeck });
    for (const hz of [-1.2, 0, 1.2]) box(0.06, 0.06, 0.16, matSteelDark, 1.87, 1.02, hz, { parent: elevatorDeck });
    // Decke mit Leuchtpanel
    box(3.98, 0.1, 3.78, matSteelDark, 0, 2.42, 0, { parent: elevatorDeck });
    box(1.5, 0.035, 0.62, matElevatorLight, 0, 2.355, 0, { parent: elevatorDeck });
    box(1.62, 0.05, 0.74, matSteelBlue, 0, 2.39, 0, { parent: elevatorDeck });
    // Spiegel an der Rückwand
    box(0.025, 1.25, 1.3, matWindowGlow, 1.9, 1.66, 0, { parent: elevatorDeck });
    // Kabinen-Rufpaneel an der Ostwand
    box(0.06, 0.42, 0.2, matSteelDark, 1.89, 1.25, 0.9, { parent: elevatorDeck });
    box(0.035, 0.09, 0.09, matScreenGlow, 1.85, 1.34, 0.9, { parent: elevatorDeck });
    box(0.035, 0.09, 0.09, matRailYellow, 1.85, 1.18, 0.9, { parent: elevatorDeck });
    // Kabinenlicht (bewegt sich mit)
    elevatorLight = new THREE.PointLight(0xffe8be, 11, 6.5, 2);
    elevatorLight.position.set(0, 2.12, 0);
    elevatorLight.userData.baseIntensity = 11;
    elevatorDeck.add(elevatorLight);
  }

  // ============================================================== Laufzeit-API
  let disposed = false;
  let powerOn = true;
  let powerBlend = 1;
  let elapsed = 0;
  const sparks = sparkEmitters.map((e) => ({ ...e, spawnAcc: 0 }));

  function applyPower(blend) {
    const b = Math.max(0, Math.min(1, blend));
    for (const pm of powerMats) {
      pm.m.emissiveIntensity = pm.off + (pm.on - pm.off) * b;
    }
    hemi.intensity = HEMI_BASE * (0.32 + 0.68 * b);
    sun.intensity = SUN_BASE * (0.26 + 0.74 * b);
    for (const l of lamps) {
      const base = l.userData.baseIntensity ?? l.intensity;
      l.intensity = base * b;
    }
    for (const l of emergencyLights) {
      const base = l.userData.baseIntensity ?? 12;
      l.intensity = base * (1 - b);
    }
    if (elevatorLight) {
      const base = elevatorLight.userData.baseIntensity ?? 11;
      elevatorLight.intensity = base * (0.2 + 0.8 * b);
    }
  }

  function setPower(on) {
    if (disposed) return;
    powerOn = !!on;
    powerBlend = powerOn ? 1 : 0;
    applyPower(powerBlend);
  }

  function setElevatorY(y) {
    if (disposed || !elevatorDeck) return;
    const n = Number(y);
    const cy = Number.isFinite(n) ? Math.max(MAP.elevator.bottomY, Math.min(MAP.elevator.topY, n)) : 0;
    elevatorDeck.position.y = cy;
  }

  function updateSparks(dt, brokenBelts) {
    const brokenSet = new Set((brokenBelts || []).map((v) => Number(v)));
    for (const em of sparks) {
      const active = brokenSet.has(em.id);
      em.points.visible = active;
      em.active = active;
      if (!active) {
        for (let i = 0; i < em.parts.length; i++) em.positions[i * 3 + 1] = -999;
        em.points.geometry.attributes.position.needsUpdate = true;
        continue;
      }
      em.spawnAcc += dt * 34;
      let spawned = 0;
      for (let i = 0; i < em.parts.length; i++) {
        const p = em.parts[i];
        if (p.life <= 0) {
          if (em.spawnAcc >= 1 && spawned < 4) {
            em.spawnAcc -= 1; spawned++;
            p.x = em.origin.x + (Math.random() - 0.5) * 0.22;
            p.y = em.origin.y;
            p.z = em.origin.z + (Math.random() - 0.5) * 0.22;
            p.vx = (Math.random() - 0.5) * 2.6;
            p.vy = 1.4 + Math.random() * 2.6;
            p.vz = (Math.random() - 0.5) * 2.6;
            p.life = 0.28 + Math.random() * 0.42;
          } else {
            em.positions[i * 3 + 1] = -999;
            continue;
          }
        }
        p.life -= dt;
        p.vy -= 9.5 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.life <= 0 || p.y < em.origin.y - 0.25) { p.life = 0; em.positions[i * 3 + 1] = -999; continue; }
        em.positions[i * 3] = p.x;
        em.positions[i * 3 + 1] = p.y;
        em.positions[i * 3 + 2] = p.z;
      }
      if (em.spawnAcc > 6) em.spawnAcc = 6;
      em.points.geometry.attributes.position.needsUpdate = true;
    }
  }

  function update(dt, time, state = {}) {
    if (disposed) return;
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    elapsed += step;
    const st = state && typeof state === 'object' ? state : {};
    const env = st.env && typeof st.env === 'object' ? st.env : {};
    const brokenBelts = Array.isArray(env.brokenBelts) ? env.brokenBelts : [];
    const brokenSet = new Set(brokenBelts.map((v) => Number(v)));

    // Aufzug
    if (Number.isFinite(st.elevatorY)) setElevatorY(st.elevatorY);
    const ey = elevatorDeck ? elevatorDeck.position.y : 0;
    const targetBottom = Math.abs(ey) < 0.06 ? 1 : 0;
    const targetTop = Math.abs(ey - MAP.elevator.topY) < 0.06 ? 1 : 0;
    const k = 1 - Math.exp(-step * 7.5);
    elevatorDoorOpen[0] += (targetBottom - elevatorDoorOpen[0]) * k;
    elevatorDoorOpen[1] += (targetTop - elevatorDoorOpen[1]) * k;
    for (const leaf of elevatorDoorLeaves) {
      const open = elevatorDoorOpen[leaf.userData.level] || 0;
      leaf.position.z = leaf.userData.closedZ + leaf.userData.side * 0.92 * open;
    }

    // Förderbänder
    for (const b of beltScroll) {
      if (brokenSet.has(b.id) || !b.tex) continue;
      b.tex.offset.x -= (b.speed / 1.35) * step;
      if (b.tex.offset.x < 0) b.tex.offset.x += 1;
    }

    // Stromausfall / Beleuchtung (env.powerOut ist die Quelle, setPower wirkt ebenfalls)
    if (typeof env.powerOut === 'boolean') powerOn = !env.powerOut;
    const targetBlend = powerOn ? 1 : 0;
    powerBlend += (targetBlend - powerBlend) * (1 - Math.exp(-step * 5.5));
    if (Math.abs(powerBlend - targetBlend) < 0.002) powerBlend = targetBlend;
    applyPower(powerBlend);
    if (powerBlend < 0.985) {
      const flick = 0.78 + 0.22 * Math.abs(Math.sin(elapsed * 19.0) * Math.sin(elapsed * 6.7 + 0.8));
      for (const l of lamps) {
        const base = l.userData.baseIntensity ?? 0;
        l.intensity = base * powerBlend * (0.4 + 0.6 * flick);
      }
      for (const l of emergencyLights) {
        const base = l.userData.baseIntensity ?? 12;
        l.intensity = base * (1 - powerBlend * 0.92) * (0.62 + 0.38 * Math.abs(Math.sin(elapsed * 4.2 + (l.position.x || 0))));
      }
      for (const beacon of beacons) {
        const s = 1 + 0.07 * Math.sin(elapsed * 6.5 + beacon.position.x);
        beacon.scale.setScalar(s);
      }
    } else {
      for (const b of beacons) b.scale.setScalar(1);
    }

    // Glatter Boden
    const slipTarget = env.slippery ? 0.22 : 0;
    slipperyMat.opacity += (slipTarget - slipperyMat.opacity) * (1 - Math.exp(-step * 4));
    slipperyPlane.visible = slipperyMat.opacity > 0.004;
    if (slipperyPlane.visible && slipperyTex) {
      slipperyTex.offset.x = (elapsed * 0.025) % 1;
      slipperyTex.offset.y = Math.sin(elapsed * 0.4) * 0.03;
    }

    // Funken an defekten Bändern
    updateSparks(step, brokenBelts);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (root.parent) root.parent.remove(root);
    root.clear();
    for (const g of geos) { try { g.dispose(); } catch { /* bereits freigegeben */ } }
    for (const m of mats) {
      if (m.map && !clonedTex.includes(m.map) && !extraTex.includes(m.map) && !signTex.includes(m.map)) {
        // Texturen aus dem gemeinsamen Cache nicht freigeben
      }
      try { m.dispose(); } catch { /* bereits freigegeben */ }
    }
    for (const t of clonedTex) { try { t.dispose(); } catch { /* ignorieren */ } }
    for (const t of extraTex) { try { t.dispose(); } catch { /* ignorieren */ } }
    for (const t of signTex) { try { t.dispose(); } catch { /* ignorieren */ } }
    geos.length = 0; mats.length = 0; clonedTex.length = 0; extraTex.length = 0; signTex.length = 0;
  }

  // Startzustand anwenden (untere Etage, Türen offen, Strom an)
  setElevatorY(0);
  applyPower(1);
  for (const leaf of elevatorDoorLeaves) {
    const open = elevatorDoorOpen[leaf.userData.level] || 0;
    leaf.position.z = leaf.userData.closedZ + leaf.userData.side * 0.92 * open;
  }

  return {
    root,
    update,
    setPower,
    setElevatorY,
    lights: { hemi, sun, lamps },
    elevatorDeck,
    dispose,
  };
}
