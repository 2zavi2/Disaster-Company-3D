// Disaster Company 3D – animierte 3D-Hauptmenü-Szene und Charaktervorschau.
import * as THREE from 'three';
import { buildStaticWorld } from './render/staticWorld.js';
import { createCharacter } from './render/characters.js';
import { DEFAULT_CUSTOMIZATION } from '@shared/catalog.js';

export class MenuScene {
  constructor(canvas, { quality = 'high', shadows = true } = {}) {
    this.canvas = canvas;
    this.quality = quality;
    this.shadows = shadows;
    this.disposed = false;
    this.time = 0;
    this.last = performance.now();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1424');
    this.scene.fog = new THREE.Fog('#0b1424', 34, 80);
    this.camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 120);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !!shadows && quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.basePR = Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 1.75);
    this.world = buildStaticWorld(this.scene, { quality, menu: true });
    this.crowd = [];
    const spots = [
      { x: -2.4, z: 6.2, yaw: 2.5, cust: { ...DEFAULT_CUSTOMIZATION, color: 'color_orange', outfit: 'outfit_vest', helmet: 'helmet_white', accessory: 'acc_none' } },
      { x: 2.6, z: 7.4, yaw: -2.4, cust: { ...DEFAULT_CUSTOMIZATION, color: 'color_green', outfit: 'outfit_shirt', helmet: 'helmet_blue', accessory: 'acc_glasses' } },
      { x: -6.2, z: 3.2, yaw: 1.2, cust: { ...DEFAULT_CUSTOMIZATION, color: 'color_purple', outfit: 'outfit_overalls', helmet: 'helmet_none', accessory: 'acc_duck' } },
    ];
    for (const s of spots) {
      const ch = createCharacter(s.cust, { quality, shadows: !!shadows && quality !== 'low', isLocal: false });
      ch.group.position.set(s.x, 0, s.z);
      this.scene.add(ch.group);
      this.crowd.push({ ch, x: s.x, z: s.z, yaw: s.yaw, phase: Math.random() * 8 });
    }
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
    this._loop = this._loop.bind(this);
    this.raf = requestAnimationFrame(this._loop);
  }

  resize() {
    if (this.disposed) return;
    const w = this.canvas.clientWidth || window.innerWidth || 1280;
    const h = this.canvas.clientHeight || window.innerHeight || 720;
    this.renderer.setPixelRatio(Math.min(this.basePR, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  _loop(now) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this._loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.08) dt = 0.08;
    this.time += dt;
    const t = this.time;
    const a = t * 0.075 + 0.6;
    const r = 17.5;
    this.camera.position.set(Math.sin(a) * r, 5.6 + Math.sin(t * 0.21) * 0.7, Math.cos(a) * r * 0.72 + 2.5);
    this.camera.lookAt(0, 2.3, 2.5);
    this.world.update(dt, t, { elevatorY: 0, env: { powerOut: false, slippery: false, brokenBelts: [] } });
    for (const c of this.crowd) {
      const emote = Math.sin(t * 0.5 + c.phase) > 0.86 ? 'wave' : null;
      c.ch.update(dt, t, { x: c.x, y: 0, z: c.z, yaw: c.yaw, speed: 0, grounded: true, emote });
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._onResize);
    for (const c of this.crowd) c.ch.dispose();
    try { this.world.dispose(); } catch { /* egal */ }
    try { this.renderer.dispose(); } catch { /* egal */ }
  }
}

export class CharacterPreview {
  constructor(canvas, { quality = 'high', shadows = true, customization = DEFAULT_CUSTOMIZATION } = {}) {
    this.canvas = canvas;
    this.quality = quality;
    this.disposed = false;
    this.time = 0;
    this.last = performance.now();
    this.manualYaw = null;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    this.camera.position.set(0, 1.22, 3.65);
    this.camera.lookAt(0, 0.98, 0);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const hemi = new THREE.HemisphereLight('#dbeafe', '#1e293b', 1.25);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff4dd', 2.3);
    key.position.set(2.4, 4.2, 3.2);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#7dd3fc', 1.5);
    rim.position.set(-2.8, 2.6, -2.4);
    this.scene.add(rim);
    const glow = new THREE.PointLight('#ff8a1f', 6, 8, 2);
    glow.position.set(-1.2, 0.5, 1.4);
    this.scene.add(glow);
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.08, 40),
      new THREE.MeshStandardMaterial({ color: '#1c2940', roughness: 0.55, metalness: 0.35 }),
    );
    floor.position.y = -0.05;
    this.scene.add(floor);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.028, 12, 60),
      new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ff8a1f', emissiveIntensity: 0.8, roughness: 0.35, metalness: 0.4 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.0;
    this.scene.add(ring);
    this.ring = ring;
    this.character = createCharacter(customization, { quality, shadows: false, isLocal: true });
    this.scene.add(this.character.group);
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this._loop = this._loop.bind(this);
    this.raf = requestAnimationFrame(this._loop);
  }

  resize() {
    if (this.disposed) return;
    const w = this.canvas.clientWidth || 420;
    const h = this.canvas.clientHeight || 420;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  setCustomization(cust) {
    this.character.setCustomization(cust);
  }

  setYaw(yaw) { this.manualYaw = yaw; }

  _loop(now) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this._loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.08) dt = 0.08;
    this.time += dt;
    const yaw = this.manualYaw !== null ? this.manualYaw : this.time * 0.55;
    this.character.update(dt, this.time, { x: 0, y: 0, z: 0, yaw, speed: 0, grounded: true, emote: Math.sin(this.time * 0.45) > 0.93 ? 'wave' : null });
    this.ring.rotation.z = this.time * 0.2;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._onResize);
    try { this.character.dispose(); } catch { /* egal */ }
    try { this.renderer.dispose(); } catch { /* egal */ }
  }
}
