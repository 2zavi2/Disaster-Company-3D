// Disaster Company 3D – Partikeleffekte und Auftragsmarker.
import * as THREE from 'three';

const _color = new THREE.Color();
function clampNum(v, a, b) { return v < a ? a : v > b ? b : v; }

export class Effects {
  constructor(scene, { quality = 'high', particles = true, particleCount = 0 } = {}) {
    this.scene = scene;
    this.enabled = particles !== false;
    this.max = quality === 'high' ? 560 : quality === 'medium' ? 360 : 220;
    const baseCount = quality === 'high' ? 320 : quality === 'medium' ? 240 : 150;
    this.qualityMul = clampNum((Number(particleCount) || baseCount * 1.6) / baseCount, 0.35, 1.7);
    this.parts = [];
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    for (let i = 0; i < this.max; i++) { this.positions[i * 3 + 1] = -999; this.parts.push({ life: 0 }); }
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geo = geo;
    this.mat = new THREE.PointsMaterial({
      size: 0.2, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.activeCount = 0;
  }

  _spawn(x, y, z, vx, vy, vz, colorHex, life, gravity = -9, drag = 0.6) {
    if (!this.enabled) return;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    _color.set(colorHex);
    const p = this.parts[i];
    p.life = life; p.maxLife = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.g = gravity; p.drag = drag;
    this.positions[i * 3] = x; this.positions[i * 3 + 1] = y; this.positions[i * 3 + 2] = z;
    this.colors[i * 3] = _color.r; this.colors[i * 3 + 1] = _color.g; this.colors[i * 3 + 2] = _color.b;
  }

  setParticleBudget(particleCount, level) {
    this.enabled = level !== false && level !== 'off';
    const baseCount = this.max === 560 ? 320 : this.max === 360 ? 240 : 150;
    this.qualityMul = clampNum((Number(particleCount) || baseCount * 1.6) / baseCount, 0.35, 1.7);
    this.mat.size = level === 'low' ? 0.24 : 0.2;
  }

  burst(pos, { count = 16, colors = ['#ffd23f'], speed = 3, up = 2, life = 0.8, gravity = -9, spread = 0.15, drag = 0.9 } = {}) {
    if (!this.enabled) return;
    count = Math.max(1, Math.round(count * this.qualityMul));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.75);
      this._spawn(
        pos.x + (Math.random() - 0.5) * spread * 2, pos.y + (Math.random() - 0.5) * spread, pos.z + (Math.random() - 0.5) * spread * 2,
        Math.cos(a) * s, up * (0.4 + Math.random() * 0.9), Math.sin(a) * s,
        colors[Math.floor(Math.random() * colors.length)], life * (0.6 + Math.random() * 0.6), gravity, drag,
      );
    }
  }

  dust(pos, strength = 0.5) {
    this.burst({ x: pos.x, y: (pos.y || 0) + 0.08, z: pos.z }, { count: Math.round(5 + strength * 7), colors: ['#cfc6b8', '#b9ad9c', '#e2d8c8'], speed: 0.9 + strength, up: 0.5, life: 0.7, gravity: 0.3, spread: 0.3, drag: 1.8 });
  }

  impact(pos, strength = 0.6, material = 'cardboard') {
    const colors = material === 'metal' ? ['#ffe9a8', '#ffffff', '#ffb347']
      : material === 'wood' ? ['#d6a56a', '#b9854d', '#f0c890']
      : material === 'glass' ? ['#cfefff', '#ffffff', '#9fd8ff']
      : ['#d8b784', '#b98a55', '#f2deb9'];
    this.burst({ x: pos.x, y: (pos.y || 0) + 0.15, z: pos.z }, { count: Math.round(6 + strength * 10), colors, speed: 2 + strength * 2.2, up: 1.6 * strength, life: 0.55, gravity: -8, spread: 0.2 });
  }

  cardboard(pos, count = 18) {
    this.burst({ x: pos.x, y: pos.y + 0.15, z: pos.z }, { count, colors: ['#c69a62', '#a87843', '#e0c08f', '#f8f4e8', '#d64545'], speed: 3.2, up: 2.8, life: 1.1, gravity: -9.5, spread: 0.3, drag: 0.5 });
  }

  sparks(pos, count = 12) {
    this.burst(pos, { count, colors: ['#fff4b0', '#ffc233', '#ff8a1f'], speed: 2.8, up: 2.4, life: 0.5, gravity: -11, spread: 0.12, drag: 0.3 });
  }

  confetti(pos, colors = ['#ffd23f', '#ff8a1f', '#38bdf8', '#34d399', '#f472b6', '#a78bfa']) {
    this.burst({ x: pos.x, y: pos.y + 1.4, z: pos.z }, { count: 90, colors, speed: 5.2, up: 6.0, life: 2.2, gravity: -7.5, spread: 0.6, drag: 1.1 });
    this.burst({ x: pos.x, y: pos.y + 1.6, z: pos.z }, { count: 45, colors, speed: 2.6, up: 8.0, life: 2.6, gravity: -6.5, spread: 0.9, drag: 1.5 });
  }

  update(dt) {
    if (!this.enabled) return;
    let active = 0;
    const d = Math.min(0.05, dt);
    for (let i = 0; i < this.max; i++) {
      const p = this.parts[i];
      if (p.life <= 0) continue;
      p.life -= d;
      if (p.life <= 0) { this.positions[i * 3 + 1] = -999; continue; }
      active++;
      const k = Math.exp(-p.drag * d);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.g * d;
      p.x += p.vx * d; p.y += p.vy * d; p.z += p.vz * d;
      if (p.y < 0.03) { p.y = 0.03; p.vy = Math.abs(p.vy) * 0.25; p.vx *= 0.7; p.vz *= 0.7; }
      this.positions[i * 3] = p.x; this.positions[i * 3 + 1] = p.y; this.positions[i * 3 + 2] = p.z;
    }
    this.activeCount = active;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.points);
    this.geo.dispose();
    this.mat.dispose();
  }
}

function makeLabelSprite(text, colorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(10,16,28,0.86)';
  ctx.strokeStyle = colorHex || '#ffd23f';
  ctx.lineWidth = 7;
  const r = 26;
  ctx.beginPath();
  ctx.moveTo(16 + r, 14); ctx.lineTo(496 - r, 14); ctx.quadraticCurveTo(496, 14, 496, 14 + r);
  ctx.lineTo(496, 114 - r); ctx.quadraticCurveTo(496, 114, 496 - r, 114);
  ctx.lineTo(16 + r, 114); ctx.quadraticCurveTo(16, 114, 16, 114 - r);
  ctx.lineTo(16, 14 + r); ctx.quadraticCurveTo(16, 14, 16 + r, 14); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 50px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let label = String(text || '');
  while (ctx.measureText(label).width > 440 && label.length > 4) label = label.slice(0, -2);
  ctx.fillText(label, 256, 67);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.9, 0.72, 1);
  return { sprite, tex, mat };
}

/** Leuchtende Bodenmarkierungen, Lichtsäulen und Schilder für den aktuellen Auftrag. */
export class OrderMarkers {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'OrderMarkers';
    scene.add(this.group);
    this.items = [];
    this.ringGeo = new THREE.RingGeometry(0.88, 1.0, 56);
    this.discGeo = new THREE.CircleGeometry(0.87, 48);
    this.beamGeo = new THREE.CylinderGeometry(0.07, 0.24, 5.2, 12, 1, true);
    this.coneGeo = new THREE.ConeGeometry(0.22, 0.42, 4);
    this.materials = [];
  }

  clear() {
    for (const it of this.items) {
      this.group.remove(it.root);
      it.ringMat.dispose(); it.discMat.dispose(); it.beamMat.dispose(); it.coneMat?.dispose();
      if (it.label) { it.label.tex.dispose(); it.label.mat.dispose(); }
    }
    this.items = [];
  }

  setMarkers(markers) {
    this.clear();
    for (const m of markers || []) {
      const color = new THREE.Color(m.color || '#ffd23f');
      const root = new THREE.Group();
      const radius = Math.max(0.8, m.r || 1.6);
      const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(this.ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(radius); ring.position.y = 0.065; ring.renderOrder = 4;
      root.add(ring);
      const discMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false });
      const disc = new THREE.Mesh(this.discGeo, discMat);
      disc.rotation.x = -Math.PI / 2; disc.scale.setScalar(radius); disc.position.y = 0.06; disc.renderOrder = 3;
      root.add(disc);
      const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const beam = new THREE.Mesh(this.beamGeo, beamMat);
      beam.position.y = 2.65; root.add(beam);
      const coneMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
      const cone = new THREE.Mesh(this.coneGeo, coneMat);
      cone.rotation.x = Math.PI; cone.position.y = 3.15; root.add(cone);
      const label = makeLabelSprite(m.label || '', m.color || '#ffd23f');
      label.sprite.position.y = 3.75;
      root.add(label.sprite);
      root.position.set(m.x, 0.02, m.z);
      this.group.add(root);
      this.items.push({ root, marker: m, ring, disc, beam, cone, label, ringMat, discMat, beamMat, coneMat, radius, phase: Math.random() * 6.28 });
    }
  }

  update(dt, time, vehicles) {
    for (const it of this.items) {
      const m = it.marker;
      if (m.kind === 'van' && vehicles) {
        const v = vehicles.get('van-1');
        if (v) { it.root.position.x = v.x; it.root.position.z = v.z; it.ring.scale.setScalar(Math.max(2.3, m.r || 2.7)); it.disc.scale.setScalar(Math.max(2.3, m.r || 2.7)); }
      }
      const pulse = 1 + Math.sin(time * 3.2 + it.phase) * 0.045;
      const baseR = m.kind === 'van' ? Math.max(2.3, m.r || 2.7) : it.radius;
      it.ring.scale.setScalar(baseR * pulse);
      it.disc.scale.setScalar(baseR * (1.6 + 0.12 * Math.sin(time * 2 + it.phase)));
      it.ringMat.opacity = 0.72 + 0.25 * Math.sin(time * 4 + it.phase);
      it.beamMat.opacity = 0.2 + 0.1 * Math.sin(time * 2.6 + it.phase);
      it.cone.position.y = 3.15 + Math.sin(time * 3 + it.phase) * 0.12;
      it.cone.rotation.y = time * 1.6;
      if (it.label) it.label.sprite.position.y = 3.8 + Math.sin(time * 2 + it.phase) * 0.07;
    }
  }

  dispose() {
    this.clear();
    this.scene.remove(this.group);
    this.ringGeo.dispose(); this.discGeo.dispose(); this.beamGeo.dispose(); this.coneGeo.dispose();
  }
}
