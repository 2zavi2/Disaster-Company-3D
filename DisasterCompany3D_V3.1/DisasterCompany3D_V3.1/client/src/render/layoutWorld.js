// Disaster Company 3D – V2.0: kartengetriebener Welten-Renderer für Logistikzentrum, Hafen und Legacy-Karte.
// Baut die komplette statische Umgebung aus dem Layout (Kollider, Etagen, Türen, Bänder, Maschinen, Zonen).
import * as THREE from 'three';
import { getFloorHeight } from '@shared/layout.js';

const matCache = new Map();
function mat(color, rough = 0.82, metal = 0.05, extra = null) {
  const key = `${color}|${rough}|${metal}|${extra ? JSON.stringify(extra) : ''}`;
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) }); matCache.set(key, m); }
  return m;
}
function hash(str) { let h = 0; for (let i = 0; i < String(str).length; i++) h = (h * 31 + String(str).charCodeAt(i)) >>> 0; return h; }

const CONTAINER_COLORS = ['#c0392b', '#2563eb', '#16a34a', '#e67e22', '#7c3aed', '#0891b2', '#b45309', '#be123c'];
const SKIP_TAGS = new Set(['conveyor', 'machine', 'trailer', 'car', 'elevator-door', 'shaft', 'stair-rail', 'pit-rail']);

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function makeLabel(text, { bg = 'rgba(9,17,32,0.86)', fg = '#ffffff', border = '#ffd23f', size = 40, w = 512, h = 96 } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg; ctx.strokeStyle = border; ctx.lineWidth = 5;
  const r = 20, x0 = 8, y0 = 8, ww = w - 16, hh = h - 16;
  ctx.beginPath(); ctx.moveTo(x0 + r, y0); ctx.lineTo(x0 + ww - r, y0); ctx.quadraticCurveTo(x0 + ww, y0, x0 + ww, y0 + r);
  ctx.lineTo(x0 + ww, y0 + hh - r); ctx.quadraticCurveTo(x0 + ww, y0 + hh, x0 + ww - r, y0 + hh);
  ctx.lineTo(x0 + r, y0 + hh); ctx.quadraticCurveTo(x0, y0 + hh, x0, y0 + hh - r);
  ctx.lineTo(x0, y0 + r); ctx.quadraticCurveTo(x0, y0, x0 + r, y0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = fg; ctx.font = `800 ${size}px Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let t = String(text || '');
  while (ctx.measureText(t).width > ww - 28 && t.length > 3) t = t.slice(0, -2);
  if (t !== String(text || '')) t += '…';
  ctx.fillText(t, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set((w / h) * 0.82, 0.82, 1);
  sprite.userData.labelTex = tex;
  return sprite;
}

export function buildLayoutWorld(scene, layout, { quality = 'high', shadows = true, shadowQuality = 'auto', lighting = 'high', viewDistance = 110, meshBudget = true } = {}) {
  const l = layout;
  const root = new THREE.Group();
  root.name = `world-${l.id}`;
  scene.add(root);
  const castShadow = !!shadows && quality !== 'low';
  const high = quality === 'high';
  let disposed = false;
  let powerOn = true, powerBlend = 1, elapsed = 0;
  const animated = { machines: [], doors: [], belts: [], lamps: [], emissiveOff: [] };
  let elevatorDeck = null, waterMat = null, waterTex = null;
  const ownedGeos = new Set();
  const ownedMats = new Set();
  const ownedTexs = new Set();
  const own = (m) => { ownedMats.add(m); return m; };
  const track = (geo) => { ownedGeos.add(geo); return geo; };
  const box = (w, h, d, material, x, y, z, o = {}) => {
    const geo = track(new THREE.BoxGeometry(Math.max(0.02, w), Math.max(0.02, h), Math.max(0.02, d)));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    if (o.ry) mesh.rotation.y = o.ry;
    if (o.rx) mesh.rotation.x = o.rx;
    if (o.rz) mesh.rotation.z = o.rz;
    mesh.castShadow = o.cast !== false && castShadow;
    mesh.receiveShadow = castShadow;
    (o.parent || root).add(mesh);
    return mesh;
  };
  const cyl = (rt, rb, h, material, x, y, z, o = {}) => {
    const geo = track(new THREE.CylinderGeometry(rt, rb, h, o.seg || 14));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    if (o.rx) mesh.rotation.x = o.rx; if (o.rz) mesh.rotation.z = o.rz; if (o.ry) mesh.rotation.y = o.ry;
    mesh.castShadow = castShadow; mesh.receiveShadow = castShadow;
    (o.parent || root).add(mesh);
    return mesh;
  };

  // ---------------------------------------------------------------- Licht & Himmel
  const hemi = new THREE.HemisphereLight(l.id === 'harbor' ? 0xdbeafe : 0xe8eefc, 0x4a443c, 0.85);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(l.id === 'harbor' ? 0xeaf4ff : 0xfff1d8, 1.45);
  sun.position.set(48, 78, 36);
  if (castShadow) {
    sun.castShadow = true;
    const ext = l.id === 'harbor' ? 74 : 86;
    sun.shadow.camera.left = -ext; sun.shadow.camera.right = ext; sun.shadow.camera.top = ext; sun.shadow.camera.bottom = -ext;
    const sq = ['low', 'medium', 'high', 'ultra'].includes(shadowQuality) ? shadowQuality : (high ? 'high' : quality === 'low' ? 'low' : 'medium');
    const sm = sq === 'ultra' || sq === 'high' ? 2048 : sq === 'medium' ? 1024 : 512;
    sun.shadow.mapSize.set(sm, sm);
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 220; sun.shadow.bias = -0.0006;
  }
  sun.target.position.set(0, 0, 20); root.add(sun.target); root.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.32); fill.position.set(-30, 40, -20); root.add(fill);

  // ---------------------------------------------------------------- Bodenplatten & Straßen
  const asphalt = mat('#59626d', 0.93, 0.02);
  const asphaltDark = mat('#3d4652', 0.9, 0.03);
  const concrete = mat('#c8cdd4', 0.86, 0.02);
  const slabs = l.groundSlabs || [{ x1: l.size?.x1 ?? -44, x2: l.size?.x2 ?? 44, z1: l.size?.z1 ?? -32, z2: l.size?.z2 ?? 58, top: 0 }];
  for (const s of slabs) {
    const top = s.top ?? 0;
    const m = top < -0.5 ? mat('#6b7280', 0.9, 0.02) : asphalt;
    box(s.x2 - s.x1, 0.7, s.z2 - s.z1, m, (s.x1 + s.x2) / 2, top - 0.35, (s.z1 + s.z2) / 2, { cast: false });
  }
  for (const r of l.roads || []) {
    box(r.x2 - r.x1, 0.035, r.z2 - r.z1, asphaltDark, (r.x1 + r.x2) / 2, 0.02, (r.z1 + r.z2) / 2, { cast: false });
    // Mittellinie
    const alongX = (r.x2 - r.x1) > (r.z2 - r.z1);
    const cx = (r.x1 + r.x2) / 2, cz = (r.z1 + r.z2) / 2;
    const len = alongX ? (r.x2 - r.x1) : (r.z2 - r.z1);
    const n = Math.max(2, Math.floor(len / 6));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      box(alongX ? 2.2 : 0.18, 0.02, alongX ? 0.18 : 2.2, mat('#f4f6f8', 0.8, 0), cx + (alongX ? t * len : 0), 0.045, cz + (alongX ? 0 : t * len), { cast: false });
    }
  }
  // Grünflächen / Kiesstreifen (nur Dekoration, außerhalb der Gebäude)
  if (l.id !== 'harbor') {
    const grass = mat('#4e7d4a', 0.95, 0);
    for (const [x, z, w, d] of [[-58, 78, 10, 2.2], [56, 110, 14, 2.4], [33, 58, 6, 2], [-58, 120, 10, 2], [30, 144, 16, 2], [-38, 58, 6, 1.8]]) {
      box(w, 0.06, d, grass, x, 0.03, z, { cast: false });
    }
  }

  // ---------------------------------------------------------------- Wasser (Hafen)
  if (l.water) {
    waterTex = canvasTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#1a6d92'); g.addColorStop(0.5, '#155a7c'); g.addColorStop(1, '#0f4763');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(190,230,255,0.22)'; ctx.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        ctx.beginPath();
        const y0 = (i / 26) * h + Math.sin(i * 1.7) * 5;
        for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y0 + Math.sin((x / w) * Math.PI * 4 + i) * 4);
        ctx.stroke();
      }
    });
    waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping; waterTex.repeat.set(5, 5);
    ownedTexs.add(waterTex);
    waterMat = own(new THREE.MeshStandardMaterial({ map: waterTex, color: '#9fd3ee', roughness: 0.16, metalness: 0.55, transparent: true, opacity: 0.95, emissive: '#0a2c40', emissiveIntensity: 0.25 }));
    const w = l.water;
    const geo = track(new THREE.PlaneGeometry(w.x2 - w.x1, w.z2 - w.z1, 1, 1));
    const plane = new THREE.Mesh(geo, waterMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set((w.x1 + w.x2) / 2, w.y, (w.z1 + w.z2) / 2);
    root.add(plane);
    // Hafenbecken-Tiefe (dunkler Boden unter Wasser)
    box(w.x2 - w.x1, 0.1, w.z2 - w.z1, mat('#0c3347', 0.9, 0), (w.x1 + w.x2) / 2, w.y - 1.6, (w.z1 + w.z2) / 2, { cast: false });
  }

  // ---------------------------------------------------------------- Schiffe
  for (const s of l.ships || []) {
    const w = s.x2 - s.x1, d = s.z2 - s.z1, cx = (s.x1 + s.x2) / 2, cz = (s.z1 + s.z2) / 2;
    const hullMat = mat(s.color || '#b91c1c', 0.55, 0.25);
    const deckMat = mat('#8a6a4a', 0.86, 0.02);
    const white = mat('#f1f5f9', 0.6, 0.08);
    const deckY = s.deckY ?? 0.2;
    // Rumpf
    box(w, 2.6, d, hullMat, cx + 0.4, deckY - 1.42, cz, { cast: true });
    box(w * 0.86, 1.0, d * 0.96, mat('#7f1d1d', 0.6, 0.25), cx + 0.1, deckY - 3.0, cz, { cast: false });
    // Reling
    const rail = mat('#e2e8f0', 0.4, 0.7);
    for (let z = s.z1 + 1; z <= s.z2 - 1; z += 2.4) {
      box(0.08, 1.0, 0.08, rail, s.x1 + 0.4, deckY + 0.5, z, { cast: false });
    }
    box(0.08, 0.08, d - 1, rail, s.x1 + 0.4, deckY + 1.0, cz, { cast: false });
    // Brücke achtern
    const bx = s.x2 - 3.2, bz = s.z1 + Math.min(7, d * 0.2);
    box(4.4, 5.5, 6.2, white, bx, deckY + 2.75, s.z1 + 4.2, { cast: true });
    box(4.8, 0.4, 6.6, mat(s.color || '#b91c1c', 0.5, 0.2), bx, deckY + 5.6, s.z1 + 4.2);
    box(0.12, 1.3, 3.4, mat('#0f172a', 0.2, 0.4, { emissive: '#38bdf8', emissiveIntensity: 0.35 }), bx - 2.24, deckY + 4.0, s.z1 + 4.2, { cast: false });
    // Ladeluken-Rahmen
    box(w * 0.72, 0.25, d * 0.62, deckMat, cx - 2.2, deckY + 0.06, cz + 1.5, { cast: false });
    // Positionslichter
    const lamp = new THREE.PointLight(0xffe2a8, 9, 16, 2); lamp.position.set(bx, deckY + 6.4, s.z1 + 4.2); root.add(lamp); animated.lamps.push(lamp);
  }

  // ---------------------------------------------------------------- Kollider / Gebäude
  const buildingOf = (cx, cz) => (l.buildings || []).find((b) => cx >= b.x1 - 0.5 && cx <= b.x2 + 0.5 && cz >= b.z1 - 0.5 && cz <= b.z2 + 0.5);
  const colliders = l.colliders || [];
  colliders.forEach((c, idx) => {
    if (SKIP_TAGS.has(c.tag)) return;
    const w = c.x2 - c.x1, d = c.z2 - c.z1, h = c.y1 - c.y0, cx = (c.x1 + c.x2) / 2, cz = (c.z1 + c.z2) / 2, cy = (c.y0 + c.y1) / 2;
    if (w <= 0.01 || d <= 0.01 || h <= 0.01) return;
    let material;
    let cast = h > 0.9;
    switch (c.tag) {
      case 'wall': case 'room-wall': {
        const b = buildingOf(cx, cz);
        if (c.y1 >= 9.5) { material = mat('#e3e7ec', 0.85, 0.02); cast = false; } // hohe Außenwände: Rückseiten sichtbar lassen
        else if (b) { const col = new THREE.Color(b.color || '#94a3b8').lerp(new THREE.Color('#e5e7eb'), 0.62); material = mat('#' + col.getHexString(), 0.86, 0.02); }
        else material = mat('#dfe3e8', 0.86, 0.02);
        break;
      }
      case 'wall-lintel': material = mat('#c5ccd6', 0.85, 0.02); cast = false; break;
      case 'column': material = mat('#aab3bf', 0.8, 0.04); break;
      case 'rack': case 'shelf': material = mat(idx % 2 ? '#d97706' : '#2563eb', 0.6, 0.35); break;
      case 'cold-rack': material = mat('#38bdf8', 0.5, 0.3); break;
      case 'container-static': case 'ship-container': material = mat(CONTAINER_COLORS[hash(`${c.x1}|${c.z1}|${c.y0}|${idx}`) % CONTAINER_COLORS.length], 0.58, 0.28); break;
      case 'fence': material = mat('#475569', 0.55, 0.5); cast = false; break;
      case 'quay-wall': case 'pit-wall': case 'ramp-wall': material = mat('#7b8491', 0.9, 0.02); break;
      case 'dock-post': case 'sorter-post': material = mat('#f59e0b', 0.5, 0.35); break;
      case 'packing-table': case 'desk': case 'counter': material = mat('#b98a5c', 0.82, 0.02); cast = false; break;
      case 'vending': material = mat('#1e293b', 0.4, 0.4, { emissive: '#38bdf8', emissiveIntensity: 0.25 }); cast = false; break;
      case 'rail': case 'stair-rail': case 'pit-rail': material = own(new THREE.MeshStandardMaterial({ color: '#93c5fd', roughness: 0.3, metalness: 0.5, transparent: true, opacity: 0.38 })); cast = false; break;
      default: material = mat('#b9c0c9', 0.85, 0.03);
    }
    box(w, h, d, material, cx, cy, cz, { cast });
  });

  // Gebäude-Akzente & Schilder
  for (const b of l.buildings || []) {
    const col = mat(b.color || '#64748b', 0.6, 0.15);
    const cx = (b.x1 + b.x2) / 2, cz = (b.z1 + b.z2) / 2, h = b.h || 6;
    // Dachrand / Fassadenband
    const bandY = Math.min(h, (b.floors || 1) * 4 - 0.35);
    box(b.x2 - b.x1 + 0.3, 0.34, 0.26, col, cx, bandY, b.z1 - 0.08, { cast: false });
    box(b.x2 - b.x1 + 0.3, 0.34, 0.26, col, cx, bandY, b.z2 + 0.08, { cast: false });
    box(0.26, 0.34, b.z2 - b.z1 + 0.3, col, b.x1 - 0.08, bandY, cz, { cast: false });
    box(0.26, 0.34, b.z2 - b.z1 + 0.3, col, b.x2 + 0.08, bandY, cz, { cast: false });
    const sign = makeLabel(b.short || b.name, { border: b.color || '#ffd23f', size: 38 });
    sign.position.set(cx, h + 1.5, b.z1 < 0 || l.id === 'harbor' ? cz : b.z1 - 0.3);
    sign.scale.set(4.6, 0.86, 1);
    root.add(sign);
  }
  // Straßenschilder
  for (const sg of l.signs || []) {
    if (Number.isFinite(sg.x) && Number.isFinite(sg.z)) {
      cyl(0.07, 0.07, 2.8, mat('#94a3b8', 0.5, 0.6), sg.x, 1.4, sg.z, { seg: 8 });
      const s = makeLabel(sg.text, { border: '#38bdf8', size: 34, bg: 'rgba(15,23,42,0.9)' });
      s.position.set(sg.x, 3.15, sg.z); s.scale.set(3.8, 0.72, 1); root.add(s);
    }
  }

  // ---------------------------------------------------------------- Etagen & Treppen
  const mezzMat = mat('#cbb79b', 0.86, 0.02);
  for (const r of l.floorRegions || []) {
    const y = r.y ?? 0;
    const col = y <= 0.3 ? mat('#9c7a52', 0.88, 0.02) : (y >= 3.5 && y <= 4.5 ? mezzMat : concrete);
    const addSlab = (x1, x2, z1, z2) => {
      if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
      box(x2 - x1, 0.18, z2 - z1, col, (x1 + x2) / 2, y - 0.09, (z1 + z2) / 2, { cast: y > 1 });
      // Geländerkante (nur Deko, dünn)
      if (y > 1) box(x2 - x1, 0.06, 0.06, mat('#f59e0b', 0.5, 0.3), (x1 + x2) / 2, y + 1.0, z1 + 0.04, { cast: false });
    };
    if (r.shaft) {
      const s = r.shaft;
      addSlab(r.x1, s.x1, r.z1, r.z2); addSlab(s.x2, r.x2, r.z1, r.z2);
      addSlab(s.x1, s.x2, r.z1, s.z1); addSlab(s.x1, s.x2, s.z2, r.z2);
    } else addSlab(r.x1, r.x2, r.z1, r.z2);
  }
  for (const st of l.stairs || []) {
    const alongZ = (st.axis || 'z') === 'z';
    const run = alongZ ? st.z2 - st.z1 : st.x2 - st.x1;
    const rise = st.yTop - st.yBottom;
    const len = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const w = alongZ ? (st.x2 - st.x1) : (st.z2 - st.z1);
    const mesh = box(alongZ ? w : len, 0.16, alongZ ? len : w, mat('#a8b1bd', 0.86, 0.03), (st.x1 + st.x2) / 2, (st.yTop + st.yBottom) / 2 - 0.1, (st.z1 + st.z2) / 2, { cast: false });
    if (alongZ) mesh.rotation.x = -angle; else mesh.rotation.z = angle;
    // Stufenakzent
    const steps = Math.max(3, Math.round(Math.abs(rise) / 0.45));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      box(w * 0.94, 0.04, 0.08, mat('#fbbf24', 0.6, 0.1), (st.x1 + st.x2) / 2, st.yBottom + rise * t, st.z1 + run * t, { cast: false });
    }
  }

  // ---------------------------------------------------------------- Zonen
  for (const z of Object.values(l.zones || {})) {
    if (!z || !Number.isFinite(z.x) || !Number.isFinite(z.z) || !Number.isFinite(z.r)) continue;
    if (z.id === 'elevatorTop' || z.id === 'elevatorCallTop' || z.id === 'elevatorCallGround') continue;
    const zy = Number.isFinite(z.y) ? z.y : getFloorHeight(z.x, z.z, 0.36, 0, l);
    const col = new THREE.Color(z.color || '#f2c230');
    const ringMat = own(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }));
    const fillMat = own(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    const ring = new THREE.Mesh(track(new THREE.RingGeometry(Math.max(0.2, z.r - 0.16), z.r, 40)), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(z.x, zy + 0.045, z.z); root.add(ring);
    const fill = new THREE.Mesh(track(new THREE.CircleGeometry(Math.max(0.2, z.r - 0.16), 36)), fillMat);
    fill.rotation.x = -Math.PI / 2; fill.position.set(z.x, zy + 0.04, z.z); root.add(fill);
    const label = makeLabel(z.short || z.label || z.id, { border: '#' + col.getHexString(), size: 34, bg: 'rgba(9,17,32,0.78)' });
    label.position.set(z.x, zy + 2.0, z.z); label.scale.set(2.4, 0.48, 1); root.add(label);
  }

  // ---------------------------------------------------------------- Automatische Tore
  const doorFrameMat = mat('#94a3b8', 0.5, 0.55);
  for (const d of l.doors || []) {
    const cx = (d.x1 + d.x2) / 2, cz = (d.z1 + d.z2) / 2;
    const alongX = (d.x2 - d.x1) >= (d.z2 - d.z1);
    const span = alongX ? (d.x2 - d.x1) : (d.z2 - d.z1);
    const h = (d.y1 ?? 3.2) - (d.y0 ?? 0);
    const g = new THREE.Group(); g.position.set(cx, d.y0 ?? 0, cz); root.add(g);
    // Rahmen
    if (alongX) { box(0.22, h + 0.2, 0.34, doorFrameMat, d.x1 - cx - 0.1, (h + 0.2) / 2, 0, { parent: g, cast: false }); box(0.22, h + 0.2, 0.34, doorFrameMat, d.x2 - cx + 0.1, (h + 0.2) / 2, 0, { parent: g, cast: false }); }
    else { box(0.34, h + 0.2, 0.22, doorFrameMat, 0, (h + 0.2) / 2, d.z1 - cz - 0.1, { parent: g, cast: false }); box(0.34, h + 0.2, 0.22, doorFrameMat, 0, (h + 0.2) / 2, d.z2 - cz + 0.1, { parent: g, cast: false }); }
    box(alongX ? span + 0.3 : 0.36, 0.26, alongX ? 0.36 : span + 0.3, doorFrameMat, 0, h + 0.12, 0, { parent: g, cast: false });
    const panelMat = own(new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.55, metalness: 0.35, emissive: '#000000', emissiveIntensity: 0 }));
    const panelMat2 = own(new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5, metalness: 0.25, emissive: '#000000', emissiveIntensity: 0 }));
    const half = span / 2;
    const p1 = new THREE.Group(), p2 = new THREE.Group(); g.add(p1, p2);
    if (alongX) {
      box(half - 0.04, h - 0.08, 0.12, panelMat, -half / 2, h / 2, 0, { parent: p1, cast: false });
      box(half - 0.04, h - 0.08, 0.12, panelMat2, half / 2, h / 2, 0, { parent: p2, cast: false });
      box(0.22, 0.34, 0.16, mat('#0f172a', 0.5, 0.2, { emissive: '#f59e0b', emissiveIntensity: 0.35 }), -half * 0.72, h * 0.55, -0.1, { parent: p1, cast: false });
    } else {
      box(0.12, h - 0.08, half - 0.04, panelMat, 0, h / 2, -half / 2, { parent: p1, cast: false });
      box(0.12, h - 0.08, half - 0.04, panelMat2, 0, h / 2, half / 2, { parent: p2, cast: false });
      box(0.16, 0.34, 0.22, mat('#0f172a', 0.5, 0.2, { emissive: '#f59e0b', emissiveIntensity: 0.35 }), -0.1, h * 0.55, -half * 0.72, { parent: p1, cast: false });
    }
    animated.doors.push({ id: d.id, alongX, half, p1, p2, panelMat, panelMat2, open: 0, broken: false });
  }

  // ---------------------------------------------------------------- Förderbänder
  for (const b of l.belts || []) {
    const alongX = Math.abs(b.dx) > 0.5;
    const tex = canvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1f2937'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#334155';
      for (let i = 0; i < 8; i++) ctx.fillRect(0, i * 16, w, 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(0, 0, 6, h); ctx.fillRect(w - 6, 0, 6, h);
      ctx.fillStyle = 'rgba(148,163,184,0.35)';
      for (let i = 0; i < 4; i++) ctx.fillRect(i * 32 + 8, 0, 3, h);
    });
    ownedTexs.add(tex);
    const len = b.len || 6, wid = b.w || 1.3, top = b.top ?? 0.78;
    // Gestell
    box(alongX ? len : wid * 0.9, top - 0.14, alongX ? wid * 0.9 : len, mat('#475569', 0.5, 0.55), b.cx, (top - 0.14) / 2, b.cz, { cast: false });
    for (const s of [-0.42, 0.42]) {
      const lx = b.cx + (alongX ? s * len : 0), lz = b.cz + (alongX ? 0 : s * len);
      cyl(0.09, 0.09, wid, mat('#94a3b8', 0.45, 0.6), lx, top - 0.08, lz, { seg: 10, rz: alongX ? 0 : Math.PI / 2, rx: alongX ? Math.PI / 2 : 0 });
    }
    const beltMat = own(new THREE.MeshStandardMaterial({ map: tex, color: '#cbd5e1', roughness: 0.7, metalness: 0.15, emissive: '#000000', emissiveIntensity: 0 }));
    if (alongX) tex.repeat.set(len / 1.6, 1); else { tex.repeat.set(wid / 1.6, 1); tex.center.set(0.5, 0.5); tex.rotation = Math.PI / 2; }
    box(alongX ? len : wid, 0.09, alongX ? wid : len, beltMat, b.cx, top, b.cz, { cast: false });
    // Seitenschienen
    const side = mat('#fbbf24', 0.55, 0.3);
    if (alongX) { box(len, 0.14, 0.08, side, b.cx, top + 0.08, b.cz - wid / 2, { cast: false }); box(len, 0.14, 0.08, side, b.cx, top + 0.08, b.cz + wid / 2, { cast: false }); }
    else { box(0.08, 0.14, len, side, b.cx - wid / 2, top + 0.08, b.cz, { cast: false }); box(0.08, 0.14, len, side, b.cx + wid / 2, top + 0.08, b.cz, { cast: false }); }
    animated.belts.push({ id: b.id, tex, mat: beltMat, dir: b.dx, speed: b.speed || 1, alongX, x: b.cx, z: b.cz, top });
  }

  // ---------------------------------------------------------------- Maschinen
  const metal = mat('#8b98a8', 0.42, 0.65);
  const dark = mat('#334155', 0.55, 0.4);
  const yellow = mat('#f59e0b', 0.5, 0.3);
  for (const m of l.machines || []) {
    const g = new THREE.Group(); g.position.set(m.x, 0, m.z); g.rotation.y = m.yaw || 0; root.add(g);
    const hx = m.hx || 0.9, hz = m.hz || 0.9, h = m.h || 2;
    const rec = { id: m.id, type: m.type, group: g, spin: [], platform: null, baseY: 0, light: null };
    if (m.type === 'packer') {
      box(hx * 1.9, 1.5, hz * 1.8, metal, 0, 0.75, 0, { parent: g });
      box(hx * 1.5, 0.25, hz * 1.4, mat('#38bdf8', 0.4, 0.3, { emissive: '#0ea5e9', emissiveIntensity: 0.3 }), 0, 1.62, 0, { parent: g, cast: false });
      const arm = new THREE.Group(); arm.position.set(hx * 0.9, 1.25, 0); g.add(arm);
      box(0.16, 0.16, hz * 1.2, yellow, 0, 0.3, 0, { parent: arm }); rec.spin.push({ obj: arm, axis: 'x', speed: 1 });
      for (let i = -1; i <= 1; i++) cyl(0.11, 0.11, hz * 1.5, dark, -hx * 0.6 + i * 0.34, 0.45, 0, { parent: g, rx: Math.PI / 2, seg: 10 });
      rec.light = new THREE.PointLight(0x38bdf8, 4, 7, 2); rec.light.position.set(0, 2.2, 0); g.add(rec.light);
    } else if (m.type === 'robotarm') {
      cyl(0.48, 0.58, 0.5, dark, 0, 0.25, 0, { parent: g });
      const arm = new THREE.Group(); arm.position.set(0, 0.5, 0); g.add(arm);
      cyl(0.26, 0.32, 1.1, yellow, 0, 0.55, 0, { parent: arm });
      const fore = new THREE.Group(); fore.position.set(0, 1.1, 0); arm.add(fore);
      box(0.3, 1.6, 0.3, yellow, 0, 0.7, 0, { parent: fore });
      box(0.24, 0.24, 0.24, dark, 0, 1.5, 0, { parent: fore });
      const claw = new THREE.Group(); claw.position.set(0, 1.62, 0); fore.add(claw);
      box(0.07, 0.34, 0.07, metal, -0.12, 0.15, 0, { parent: claw, rz: 0.35 }); box(0.07, 0.34, 0.07, metal, 0.12, 0.15, 0, { parent: claw, rz: -0.35 });
      fore.rotation.x = 0.7; rec.spin.push({ obj: arm, axis: 'y', speed: 1 }); rec.fore = fore; rec.claw = claw;
    } else if (m.type === 'lift') {
      box(hx * 2, 0.2, hz * 2, dark, 0, 0.1, 0, { parent: g });
      box(0.22, 2.6, 0.22, metal, -hx + 0.16, 1.3, hz - 0.2, { parent: g }); box(0.22, 2.6, 0.22, metal, hx - 0.16, 1.3, hz - 0.2, { parent: g });
      box(hx * 2, 0.3, 0.2, yellow, 0, 2.45, hz - 0.2, { parent: g });
      const plat = new THREE.Group(); g.add(plat);
      box(hx * 1.9, 0.16, hz * 1.8, mat('#64748b', 0.5, 0.5), 0, 0.12, 0, { parent: plat });
      box(hx * 1.9, 0.06, 0.16, yellow, 0, 0.23, -hz * 0.86, { parent: plat, cast: false }); box(hx * 1.9, 0.06, 0.16, yellow, 0, 0.23, hz * 0.86, { parent: plat, cast: false });
      rec.platform = plat;
      rec.light = new THREE.PointLight(0xf59e0b, 3, 6, 2); rec.light.position.set(0, 2.4, 0); g.add(rec.light);
    } else if (m.type === 'sorter') {
      box(hx * 1.9, 0.9, hz * 1.6, dark, 0, 0.45, 0, { parent: g });
      for (let i = -2; i <= 2; i++) cyl(0.13, 0.13, hz * 1.5, metal, i * (hx * 0.36), 0.98, 0, { parent: g, rx: Math.PI / 2, seg: 10 });
      const scan = new THREE.Group(); scan.position.set(0, 1.3, 0); g.add(scan);
      box(hx * 1.7, 0.22, 0.3, yellow, 0, 0.3, 0, { parent: scan });
      box(0.3, 0.9, 0.2, metal, -hx * 0.8, 0.35, 0, { parent: scan }); box(0.3, 0.9, 0.2, metal, hx * 0.8, 0.35, 0, { parent: scan });
      rec.light = new THREE.PointLight(0x22d3ee, 4, 7, 2); rec.light.position.set(0, 2.1, 0); g.add(rec.light);
    } else if (m.type === 'coldunit') {
      box(hx * 1.8, h, hz * 1.6, mat('#e2e8f0', 0.6, 0.1), 0, h / 2, 0, { parent: g });
      box(hx * 1.2, h * 0.62, 0.08, mat('#38bdf8', 0.3, 0.2, { emissive: '#38bdf8', emissiveIntensity: 0.55 }), 0, h * 0.55, -hz * 0.82, { parent: g, cast: false });
      const fan = new THREE.Group(); fan.position.set(0, h - 0.1, 0); g.add(fan);
      box(0.9, 0.08, 0.14, dark, 0, 0, 0, { parent: fan }); box(0.14, 0.08, 0.9, dark, 0, 0, 0, { parent: fan });
      rec.spin.push({ obj: fan, axis: 'y', speed: 3 });
      rec.light = new THREE.PointLight(0x38bdf8, 5, 9, 2); rec.light.position.set(0, h * 0.7, -hz * 0.9); g.add(rec.light);
    } else if (m.type === 'charger') {
      box(0.5, 1.3, 0.34, mat('#f1f5f9', 0.5, 0.25), 0, 0.65, 0, { parent: g });
      box(0.3, 0.3, 0.04, mat('#22c55e', 0.3, 0.1, { emissive: '#22c55e', emissiveIntensity: 0.7 }), 0, 1.05, -0.2, { parent: g, cast: false });
      cyl(0.05, 0.05, 0.8, dark, 0.3, 0.4, 0.1, { parent: g, seg: 8 });
      rec.light = new THREE.PointLight(0x22c55e, 3.5, 7, 2); rec.light.position.set(0, 1.3, 0); g.add(rec.light);
    } else if (m.type === 'shredder') {
      box(hx * 1.9, 1.2, hz * 1.7, mat('#64748b', 0.5, 0.55), 0, 0.6, 0, { parent: g });
      const drum = new THREE.Group(); drum.position.set(0, 1.32, 0); g.add(drum);
      cyl(0.34, 0.34, hx * 1.5, metal, 0, 0, 0, { parent: drum, rz: Math.PI / 2, seg: 12 });
      for (let i = 0; i < 4; i++) box(0.08, 0.7, 0.12, yellow, -hx * 0.5 + i * (hx * 0.33), 0, 0, { parent: drum, rz: 0.4 });
      rec.spin.push({ obj: drum, axis: 'x', speed: 2 });
      rec.light = new THREE.PointLight(0xf97316, 3, 6, 2); rec.light.position.set(0, 1.8, 0); g.add(rec.light);
    } else {
      box(hx * 1.8, h * 0.8, hz * 1.6, metal, 0, h * 0.4, 0, { parent: g });
      box(hx * 1.2, 0.4, hz * 1.2, yellow, 0, h * 0.82, 0, { parent: g, cast: false });
    }
    animated.machines.push(rec);
  }

  // ---------------------------------------------------------------- Aufzug / Schiffsplattform
  {
    const dk = l.elevatorDeck || { x1: -1, x2: 3, z1: 5.6, z2: 9.4 };
    const w = dk.x2 - dk.x1, d = dk.z2 - dk.z1, cx = (dk.x1 + dk.x2) / 2, cz = (dk.z1 + dk.z2) / 2;
    const deck = new THREE.Group(); deck.position.set(cx, -0.1, cz); root.add(deck);
    box(w, 0.2, d, mat(l.id === 'harbor' ? '#64748b' : '#94a3b8', 0.65, 0.45), 0, 0, 0, { parent: deck });
    const hazTex = canvasTex(256, 32, (ctx, cw, ch) => { ctx.fillStyle = '#facc15'; ctx.fillRect(0, 0, cw, ch); ctx.fillStyle = '#111827'; for (let i = -2; i < 16; i++) { ctx.beginPath(); ctx.moveTo(i * 20, ch); ctx.lineTo(i * 20 + 12, 0); ctx.lineTo(i * 20 + 24, 0); ctx.lineTo(i * 20 + 12, ch); ctx.fill(); } });
    ownedTexs.add(hazTex);
    const hazMat = own(new THREE.MeshBasicMaterial({ map: hazTex }));
    const edgeA = box(w, 0.03, 0.2, hazMat, 0, 0.12, d / 2 - 0.1, { parent: deck, cast: false });
    const edgeB = box(w, 0.03, 0.2, hazMat, 0, 0.12, -d / 2 + 0.1, { parent: deck, cast: false });
    void edgeA; void edgeB;
    if (l.id === 'harbor') {
      // Geländer & Pfosten der beweglichen Schiffsplattform (nur Optik, an den Rändern)
      const postMat = mat('#f59e0b', 0.5, 0.35);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.12, 1.0, 0.12, postMat, sx * (w / 2 - 0.1), 0.5, sz * (d / 2 - 0.1), { parent: deck, cast: false });
      box(0.08, 0.08, d - 0.2, postMat, -w / 2 + 0.1, 1.0, 0, { parent: deck, cast: false });
      box(0.08, 0.08, d - 0.2, postMat, w / 2 - 0.1, 1.0, 0, { parent: deck, cast: false });
    }
    elevatorDeck = deck;
  }

  // ---------------------------------------------------------------- Laternen / dynamische Lichter
  const lampPositions = [];
  for (let x = -50; x <= 66; x += 24) {
    for (let z = l.id === 'harbor' ? -40 : 58; z <= (l.id === 'harbor' ? 44 : 138); z += 34) {
      if (lampPositions.length >= 6) break;
      const p = { x, z };
      if (l.id === 'harbor' && x < -16) continue;
      if (l.id === 'logistics' && x > -34 && x < 38 && z < 48) continue;
      lampPositions.push(p);
    }
  }
  for (const p of lampPositions) {
    cyl(0.08, 0.1, 5.2, mat('#475569', 0.5, 0.5), p.x, 2.6, p.z, { seg: 8 });
    box(0.5, 0.16, 0.5, mat('#fef3c7', 0.4, 0.2, { emissive: '#fde68a', emissiveIntensity: 0.9 }), p.x, 5.25, p.z, { cast: false });
    const pl = new THREE.PointLight(0xffe4b5, 7, 22, 2); pl.position.set(p.x, 5.0, p.z); root.add(pl); animated.lamps.push(pl);
  }

  // ---------------------------------------------------------------- Steuerung
  // ---------------------------------------------------------------- Lichtbudget (Punktlichter sparen Draw-/Shaderkosten)
  const maxMachineLights = lighting === 'low' ? 0 : lighting === 'medium' ? 5 : 12;
  let keptMachineLights = 0;
  const parkedLights = [];
  for (const rec of animated.machines) {
    if (!rec.light) continue;
    if (keptMachineLights >= maxMachineLights) { if (rec.light.parent) rec.light.parent.remove(rec.light); parkedLights.push({ rec, light: rec.light }); rec.light = null; }
    else keptMachineLights++;
  }
  for (let i = 0; i < animated.lamps.length; i++) {
    const pl = animated.lamps[i];
    if (lighting === 'low' && i >= 2) pl.visible = false;
  }

  // ---------------------------------------------------------------- Statisches Instancing (32-m-Chunks, Material + Schattenmodus)
  // Alle direkten statischen Boxen/Zylinder der Welt werden zu wenigen InstancedMeshes zusammengefasst.
  // Dynamische Gruppen (Tore, Maschinen, Aufzug) bleiben einzeln animierbar; Frustum Culling greift pro Instanz-Chunk.
  const instInfo = { batches: 0, instances: 0, savedDrawCalls: 0 };
  if (meshBudget) {
    const unitBox = new THREE.BoxGeometry(1, 1, 1); ownedGeos.add(unitBox);
    const unitCyls = new Map();
    const unitCyl = (seg) => { let g = unitCyls.get(seg); if (!g) { g = new THREE.CylinderGeometry(1, 1, 1, seg); ownedGeos.add(g); unitCyls.set(seg, g); } return g; };
    const CHUNK = 32;
    const groups = new Map();
    for (const obj of [...root.children]) {
      if (!obj.isMesh || obj.isInstancedMesh) continue;
      const geo = obj.geometry;
      const isBox = geo && geo.type === 'BoxGeometry';
      const isCyl = geo && geo.type === 'CylinderGeometry';
      if (!isBox && !isCyl) continue;
      const mat = obj.material;
      if (!mat || Array.isArray(mat) || mat.transparent || mat.depthWrite === false) continue;
      const seg = isCyl ? (geo.parameters?.radialSegments || 12) : 0;
      const cx = Math.floor(obj.position.x / CHUNK), cz = Math.floor(obj.position.z / CHUNK);
      const key = `${mat.uuid}|${isBox ? 'b' : `c${seg}`}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${cx}|${cz}`;
      let grp = groups.get(key);
      if (!grp) { grp = { mat, isBox, seg, cast: obj.castShadow, receive: obj.receiveShadow, items: [] }; groups.set(key, grp); }
      grp.items.push(obj);
    }
    const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
    const _e = new THREE.Euler();
    for (const grp of groups.values()) {
      if (grp.items.length < 2) continue;
      const geo = grp.isBox ? unitBox : unitCyl(grp.seg);
      const inst = new THREE.InstancedMesh(geo, grp.mat, grp.items.length);
      inst.castShadow = grp.cast; inst.receiveShadow = grp.receive;
      inst.frustumCulled = true;
      inst.matrixAutoUpdate = false;
      let i = 0;
      for (const obj of grp.items) {
        const p = obj.geometry?.parameters || {};
        obj.updateMatrix();
        if (grp.isBox) {
          _p.copy(obj.position); _q.copy(obj.quaternion);
          _s.set((p.width || obj.scale.x || 1), (p.height || obj.scale.y || 1), (p.depth || obj.scale.z || 1));
          _m.compose(_p, _q, _s);
        } else {
          _p.copy(obj.position); _q.copy(obj.quaternion);
          const rTop = p.radiusTop ?? 0.1, rBot = p.radiusBottom ?? rTop, h = p.height ?? 1;
          const r = Math.max(0.02, (rTop + rBot) / 2);
          _s.set(obj.scale.x * r, obj.scale.y * h, obj.scale.z * r);
          _m.compose(_p, _q, _s);
        }
        inst.setMatrixAt(i++, _m);
        if (obj.geometry && obj.geometry !== geo) { try { obj.geometry.dispose(); } catch { /* egal */ } ownedGeos.delete(obj.geometry); }
        root.remove(obj);
      }
      inst.instanceMatrix.needsUpdate = true;
      try { inst.computeBoundingSphere(); } catch { /* egal */ }
      root.add(inst);
      instInfo.batches += 1; instInfo.instances += grp.items.length; instInfo.savedDrawCalls += grp.items.length - 1;
    }
    // Nicht verwendete Einheitsgeometrien wieder freigeben
    for (const g of unitCyls.values()) if (!root.children.some((c) => c.geometry === g)) g.dispose();
  }

  function setPower(on) { powerOn = !!on; }

  function setElevatorY(y) {
    if (disposed || !elevatorDeck) return;
    const n = Number(y);
    elevatorDeck.position.y = Number.isFinite(n) ? n - 0.1 : -0.1;
  }

  function update(dt, time, state = {}) {
    if (disposed) return;
    const step = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
    elapsed += step;
    const env = state.env || {};
    if (Number.isFinite(state.elevatorY)) setElevatorY(state.elevatorY);
    if (typeof env.powerOut === 'boolean') powerOn = !env.powerOut;

    // Wasser
    if (waterMat && waterTex) {
      waterTex.offset.x = Math.sin(elapsed * 0.08) * 0.08 + elapsed * 0.006;
      waterTex.offset.y = elapsed * 0.011;
      waterMat.color.setHSL(0.55, 0.45, 0.62 + Math.sin(elapsed * 0.9) * 0.025);
    }

    // Licht
    const target = powerOn ? 1 : 0;
    powerBlend += (target - powerBlend) * (1 - Math.exp(-step * 5));
    const lightsOn = powerBlend > 0.5;
    for (const m of l.machines || []) { /* env liefert Maschinenzustände */ void m; }
    for (const rec of animated.machines) {
      if (rec.light) rec.light.intensity = lightsOn ? 4.5 : 0.3;
    }
    for (let i = 0; i < animated.lamps.length; i++) {
      animated.lamps[i].intensity = 7 * (0.15 + 0.85 * powerBlend) * (0.94 + 0.06 * Math.sin(elapsed * 7 + i));
    }
    if (typeof env.powerOut === 'boolean') {
      for (const d of animated.doors) { /* unten aktualisiert */ }
    }

    // Tore
    const doorState = new Map();
    for (const e of env.doors || []) { if (Array.isArray(e)) doorState.set(e[0], { t: e[1] || 0, broken: !!e[2] }); }
    for (const d of animated.doors) {
      const st = doorState.get(d.id);
      const want = st ? Math.max(0, Math.min(1, st.t)) : 0;
      d.open += (want - d.open) * (1 - Math.exp(-step * 9));
      const slide = d.open * d.half * 0.82;
      if (d.alongX) { d.p1.position.x = -slide; d.p2.position.x = slide; }
      else { d.p1.position.z = -slide; d.p2.position.z = slide; }
      const broken = !!(st && st.broken);
      if (broken !== d.broken) {
        d.broken = broken;
        for (const pm of [d.panelMat, d.panelMat2]) { pm.emissive.set(broken ? '#ef4444' : '#000000'); pm.emissiveIntensity = broken ? 0.8 : 0; }
      }
      if (broken) { const f = 0.55 + 0.45 * Math.abs(Math.sin(elapsed * 9)); d.panelMat.emissiveIntensity = f; }
    }

    // Förderbänder
    const brokenBelts = new Set((env.brokenBelts || []).map((v) => String(v)));
    const beltState = new Map();
    for (const e of env.beltStates || []) { if (Array.isArray(e)) beltState.set(String(e[0]), { dir: e[1] || 1, speed: e[2] ?? 1, running: e[3] !== 0 }); }
    for (const b of animated.belts) {
      const st = beltState.get(String(b.id));
      const broken = brokenBelts.has(String(b.id)) || !powerOn;
      const running = !broken && (!st || st.running);
      const dir = st ? st.dir : 1;
      const spd = (st ? st.speed : 1) * (b.speed || 1) * dir;
      if (running) {
        if (b.alongX) b.tex.offset.x += spd * step * 0.55;
        else b.tex.offset.y += spd * step * 0.55;
      }
      b.mat.emissive.set(broken ? '#7f1d1d' : '#000000');
      b.mat.emissiveIntensity = broken ? (0.35 + 0.25 * Math.abs(Math.sin(elapsed * 6 + b.x))) : 0;
    }

    // Maschinen
    const machState = new Map();
    for (const e of env.machines || []) { if (Array.isArray(e)) machState.set(e[0], { running: !!e[1], broken: !!e[2], angle: e[3] || 0, platformY: e[4] || 0, powered: e[6] !== 0, progress: e[7] || 0 }); }
    for (const rec of animated.machines) {
      const st = machState.get(rec.id);
      const running = st ? (st.running && !st.broken && st.powered && powerOn) : powerOn;
      const angle = st ? st.angle : elapsed;
      for (const sp of rec.spin) {
        if (!running) continue;
        sp.obj.rotation[sp.axis] = sp.speed ? angle * sp.speed : angle;
      }
      if (rec.type === 'robotarm') {
        const a = st ? st.angle : elapsed;
        if (rec.fore) rec.fore.rotation.x = 0.65 + Math.sin(a * 2.1) * 0.35;
        if (rec.claw) rec.claw.rotation.y = a * 1.4;
        if (rec.spin[0]) rec.spin[0].obj.rotation.y = a;
      }
      if (rec.type === 'packer' && rec.spin[0]) rec.spin[0].obj.rotation.x = (st ? st.progress * Math.PI * 2 : 0);
      if (rec.type === 'sorter' && rec.spin[0]) rec.spin[0].obj.rotation.y = angle * 0.8;
      if (rec.type === 'shredder') { /* Trommel über angle */ }
      if (rec.platform) rec.platform.position.y = st ? Math.max(0, st.platformY || 0) : 0;
      if (rec.light) rec.light.intensity = (st && st.broken ? 0.8 : 4.5) * (powerOn ? 1 : 0.15) * (st && st.broken ? (0.5 + 0.5 * Math.abs(Math.sin(elapsed * 9))) : 1);
      if (st && st.broken && rec.light) rec.light.color.setHex(0xef4444);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    root.traverse((o) => {
      if (o.isSprite && o.material) { if (o.material.map && !ownedTexs.has(o.material.map)) o.material.map.dispose(); if (!ownedMats.has(o.material)) o.material.dispose(); }
    });
    scene.remove(root);
    for (const g of ownedGeos) g.dispose();
    for (const m of ownedMats) m.dispose();
    for (const t of ownedTexs) t.dispose();
    root.clear?.();
  }

  function setQuality(cfg = {}) {
    if (disposed) return;
    if (cfg.lighting) {
      const low = cfg.lighting === 'low';
      for (let i = 0; i < animated.lamps.length; i++) animated.lamps[i].visible = !low || i < 2;
      for (const p of parkedLights) if (p.rec && p.rec.light === null) p.rec.light = p.light;
      let kept = 0;
      for (const rec of animated.machines) {
        if (!rec.light) continue;
        const allowed = !low && kept < (cfg.lighting === 'medium' ? 5 : 12);
        if (allowed) kept++;
        rec.light.visible = allowed;
      }
    }
    if (waterMat) waterMat.visible = cfg.reflections !== false;
  }

  return { group: root, layout: l, elevatorDeck, update, setPower, setElevatorY, setQuality, dispose, water: !!l.water, instInfo };
}
