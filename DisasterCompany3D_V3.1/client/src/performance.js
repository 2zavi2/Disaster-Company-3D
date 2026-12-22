// Disaster Company 3D – V3.0 Performance-Kern: Geräteerkennung, Grafikprofile,
// automatische Qualitätsanpassung mit Hysterese und echte Live-Messwerte.
import {
  DEFAULT_GRAPHICS, FPS_LIMITS, GRAPHICS_PRESETS, sanitizeGraphics,
} from '../../shared/catalog.js';

export const DEVICE_CLASSES = Object.freeze({
  weak_phone: { id: 'weak_phone', label: 'Schwaches Smartphone', preset: 'ultra_performance', targetFps: 30 },
  strong_phone: { id: 'strong_phone', label: 'Leistungsstarkes Smartphone', preset: 'low', targetFps: 60 },
  tablet: { id: 'tablet', label: 'Tablet / iPad', preset: 'medium', targetFps: 60 },
  weak_laptop: { id: 'weak_laptop', label: 'Schwacher Laptop', preset: 'low', targetFps: 60 },
  gaming_pc: { id: 'gaming_pc', label: 'Normaler Gaming-PC', preset: 'high', targetFps: 60 },
  high_end_pc: { id: 'high_end_pc', label: 'Leistungsstarker Gaming-PC', preset: 'ultra', targetFps: 144 },
});

function getGpuInfo() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { renderer: '', vendor: '', webgl2: false, maxTexture: 0 };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    const vendor = String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR) || '');
    return { renderer, vendor, webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext, maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0 };
  } catch {
    return { renderer: '', vendor: '', webgl2: false, maxTexture: 0 };
  }
}

/**
 * Erkennt die Geräteklasse aus UA-Hinweisen, Hardwarewerten, Bildschirmgröße und GPU-Name.
 * Die tatsächlich gemessene Leistung wird später von QualityController berücksichtigt.
 */
export function detectDevice() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const ua = nav.userAgent || '';
  const touch = (nav.maxTouchPoints || 0) > 0 || (typeof window !== 'undefined' && 'ontouchstart' in window);
  const uaPhone = /iPhone|iPod|Android.*Mobile|Windows Phone|Mobile/i.test(ua);
  const uaTablet = /iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Macintosh/i.test(ua) && (nav.maxTouchPoints || 0) > 1);
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|Tablet/i.test(ua);
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const minSide = typeof window !== 'undefined' ? Math.min(window.innerWidth || 1280, window.innerHeight || 720) : 720;
  const maxSide = typeof window !== 'undefined' ? Math.max(window.innerWidth || 1280, window.innerHeight || 720) : 1280;
  const cores = Math.max(1, Number(nav.hardwareConcurrency) || (touch ? 4 : 4));
  const mem = Number(nav.deviceMemory) || (touch ? 3 : 8);
  const gpu = getGpuInfo();
  const g = `${gpu.renderer} ${gpu.vendor}`.toLowerCase();
  const software = /swiftshader|llvmpipe|software|basic render|microsoft basic|mesa offscreen/.test(g);
  // Integrierte Intel-Grafik (HD/UHD/Iris, aber nicht Arc) zählt als schwaches Laptop-Gerät.
  const integratedGpu = !software && /intel.*(hd|uhd|iris)/.test(g) && !/arc\s*a\d/.test(g);
  const highGpu = /rtx\s*(30|40|50)|radeon rx\s*(6|7|9)|apple m[2-9]|arc a[57]/.test(g);
  const midGpu = /gtx\s*(10|16|20|30)|radeon rx\s*(5|6)|iris xe|apple m1|adreno\s*(7|8)|mali-g[7-9]/.test(g);
  const lowGpu = /intel.*(hd|uhd)\s*(5|6)|mali-[gt][1-6]|adreno\s*[1-5]|powervr|geforce 9|gtx\s*(4|5|6|7)/.test(g);
  const mobile = touch && (uaMobile || coarse) && !(uaTablet && maxSide >= 1024);
  const tablet = touch && (uaTablet || (!uaMobile && coarse && maxSide >= 900) || (coarse && minSide >= 600 && maxSide >= 900));
  let id;
  if (mobile) {
    id = (cores >= 8 && mem >= 6 && !lowGpu) || (cores >= 6 && mem >= 4 && midGpu && minSide >= 360) ? 'strong_phone' : 'weak_phone';
  } else if (tablet) {
    id = cores >= 6 && mem >= 4 && !lowGpu ? 'tablet' : 'weak_laptop';
  } else if (cores >= 12 && mem >= 8 && highGpu) {
    id = 'high_end_pc';
  } else if (integratedGpu) {
    id = 'weak_laptop';
  } else if (cores >= 8 && mem >= 8 && !lowGpu) {
    id = 'gaming_pc';
  } else if (cores >= 6 && mem >= 4 && (highGpu || midGpu) && !software) {
    id = 'gaming_pc';
  } else {
    id = 'weak_laptop';
  }
  const info = DEVICE_CLASSES[id];
  return {
    id, label: info.label, preset: software ? 'ultra_performance' : info.preset, targetFps: info.targetFps,
    cores, memoryGb: mem, touch, mobile, tablet, gpu: gpu.renderer || 'unbekannt', vendor: gpu.vendor || '', webgl2: !!gpu.webgl2,
    softwareRenderer: software, highGpu, midGpu, lowGpu, screen: { w: maxSide, h: minSide, dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1 },
    uaHint: uaMobile ? 'mobil' : 'desktop',
  };
}

let _device = null;
export function getDevice() {
  if (!_device) _device = detectDevice();
  return _device;
}

/** Löst Profil + individuelle Einstellungen in konkrete Renderwerte auf. */
export function resolveGraphicsSettings(rawGraphics, device = getDevice(), measured = null) {
  const raw = sanitizeGraphics(rawGraphics || {});
  const presetId = GRAPHICS_PRESETS[raw.preset] ? raw.preset : 'auto';
  const preset = GRAPHICS_PRESETS[presetId] || GRAPHICS_PRESETS.auto;
  const autoPreset = presetId === 'auto';
  const fallbackPreset = GRAPHICS_PRESETS[measured?.preset || device.preset] || GRAPHICS_PRESETS.medium;
  const base = autoPreset ? fallbackPreset : preset;
  const pickAuto = (val, fallback) => (val === 'auto' || val === undefined || val === null ? fallback : val);
  const quality = autoPreset && raw.quality === 'auto' ? (measured?.quality || base.quality || 'medium') : (raw.quality === 'auto' ? base.quality : raw.quality);
  const q = ['low', 'medium', 'high'].includes(quality) ? quality : 'medium';
  const touch = !!device.touch;
  const shadowQuality = pickAuto(raw.shadowQuality, base.shadowQuality === 'auto' ? (q === 'high' ? 'high' : q === 'medium' ? 'medium' : 'low') : base.shadowQuality);
  const effectiveShadowQuality = raw.shadows === false ? 'off' : (q === 'low' && raw.shadowQuality === 'auto' ? 'off' : shadowQuality);
  const particles = pickAuto(raw.particles, base.particles || 'medium');
  const textureQuality = pickAuto(raw.textureQuality, base.textureQuality === 'auto' ? (q === 'high' ? 'high' : q) : base.textureQuality);
  const lighting = pickAuto(raw.lighting, base.lighting === 'auto' ? (q === 'high' ? 'high' : q === 'medium' ? 'medium' : 'low') : base.lighting);
  const reflections = raw.reflections === 'auto' ? !!base.reflections && q !== 'low' : !!raw.reflections;
  const antialiasing = raw.antialiasing === 'auto' ? !!base.antialiasing && q !== 'low' : !!raw.antialiasing;
  const modelDetail = raw.modelDetail === 'auto' || raw.modelDetail === undefined ? (base.modelDetail === 'auto' ? (q === 'high' ? 3 : q === 'medium' ? 2 : 1) : base.modelDetail) : Number(raw.modelDetail);
  let renderScale;
  if (raw.resolutionScale !== 'auto' && raw.resolutionScale !== undefined) renderScale = Number(raw.resolutionScale);
  else if (autoPreset) renderScale = (measured?.renderScale ?? Number(base.renderScale)) || 1;
  else renderScale = Number(base.renderScale) || 1;
  if (autoPreset) renderScale = Math.min(renderScale, raw.autoOptimize === false ? renderScale : (quality === 'low' ? (touch ? 0.6 : 0.8) : quality === 'medium' ? 0.85 : 1));
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const basePR = Math.min(dpr, quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2);
  const fpsLimit = FPS_LIMITS.includes(Number(raw.fpsLimit)) ? Number(raw.fpsLimit) : 60;
  return {
    preset: presetId,
    autoPreset,
    quality: q,
    // Konkrete Renderauflösung: Pixelverhältnis * Skalierung
    renderScale: Math.min(1, Math.max(0.5, renderScale)),
    resolutionScale: raw.resolutionScale,
    basePR,
    shadows: effectiveShadowQuality !== 'off' && raw.shadows !== false,
    shadowQuality: effectiveShadowQuality,
    particles: raw.particles === 'low' && autoPreset === false ? 'low' : (particles || 'medium'),
    // „Weniger Bewegung“ (Barrierefreiheit) halbiert zusätzlich das Partikelbudget.
    particleCount: raw.reducedMotion === true
      ? Math.max(60, Math.round((particles === 'high' ? 520 : particles === 'medium' ? 320 : 150) * 0.45))
      : (particles === 'high' ? 520 : particles === 'medium' ? 320 : 150),
    viewDistance: Math.max(35, Math.min(240, Number(raw.viewDistance) || 110)),
    textureQuality: textureQuality || 'medium',
    lighting: lighting || 'medium',
    reflections,
    antialiasing,
    modelDetail: Math.min(3, Math.max(0, Math.round(modelDetail))),
    fpsLimit,
    autoOptimize: raw.autoOptimize !== false,
    networkRate: [10, 15, 20].includes(Number(raw.networkRate)) ? Number(raw.networkRate) : 15,
    showFps: raw.showFps !== false,
    fov: Number.isFinite(raw.fov) ? raw.fov : 72,
    hudScale: raw.hudScale ?? 1,
    showMinimap: raw.showMinimap !== false,
    showDebug: raw.showDebug === true,
    // V3.1: Barrierefreiheit
    colorBlind: ['off', 'deuteranopia', 'protanopia', 'tritanopia'].includes(raw.colorBlind) ? raw.colorBlind : 'off',
    reducedMotion: raw.reducedMotion === true,
    largeText: raw.largeText === true,
    device,
    raw,
  };
}

/**
 * Automatische Qualitätssteuerung mit Hysterese:
 * - senkt erst nach 3,5 s anhaltend niedriger FPS,
 * - erhöht erst nach 10 s stabiler Leistung,
 * - hält mindestens 6 s Abstand zwischen Änderungen (kein Hin-und-Her).
 */
export class QualityController {
  constructor(resolved, { onChange = null } = {}) {
    this.device = resolved.device || getDevice();
    this.raw = { ...(resolved.raw || {}) };
    this.cfg = resolved;
    this.onChange = onChange;
    this.userLocked = !resolved.autoOptimize;
    this.frameTimes = [];
    this.lowSince = 0;
    this.highSince = 0;
    this.lastChangeAt = -1e9;
    this.changes = [];
    this.level = this._levelFromCfg(resolved);
    this.enabled = resolved.autoOptimize;
  }

  _levelFromCfg(c) {
    // Abstrakte Stufe 0 (niedrigste) .. 6 (höchste), gemischt aus Auflösung, Schatten, Partikeln, Detail.
    let lvl = 0;
    if (c.quality === 'low') lvl += 0; else if (c.quality === 'medium') lvl += 2; else lvl += 4;
    if (c.shadows) lvl += 1;
    if ((c.particles || 'medium') === 'high') lvl += 1;
    else if (c.particles === 'low') lvl -= 0.4;
    if (c.renderScale >= 0.95) lvl += 1;
    else if (c.renderScale <= 0.6) lvl -= 0.6;
    if ((c.basePR || 1) < 0.99) lvl -= 1;
    return Math.max(0, Math.min(7, Math.round(lvl)));
  }

  setConfig(resolved, userLocked = null) {
    this.cfg = resolved;
    this.raw = { ...(resolved.raw || {}) };
    this.device = resolved.device || this.device;
    if (userLocked !== null) this.userLocked = !!userLocked;
    this.enabled = resolved.autoOptimize && !this.userLocked;
    this.level = this._levelFromCfg(resolved);
    this.lowSince = 0; this.highSince = 0;
  }

  /** Wird pro Frame mit der echten Framezeit (ms) aufgerufen. */
  sample(frameMs, nowMs, fpsLimit = 0) {
    if (!(frameMs > 0) || frameMs > 1000) return null;
    this.frameTimes.push(frameMs);
    if (this.frameTimes.length > 180) this.frameTimes.shift();
    if (!this.enabled) return null;
    const target = fpsLimit > 0 ? fpsLimit : (this.device.targetFps || 60);
    const targetMs = 1000 / Math.max(20, target);
    const lowThresholdMs = Math.max(targetMs * 1.28, targetMs + 4.2); // ~unter 78 % Ziel-FPS
    const highThresholdMs = targetMs * 1.04;
    // Nur echte Render-Frames zählen (nicht durch FPS-Limit künstlich gedehnte Frames).
    if (this.frameTimes.length >= 45) {
      const recent = this.frameTimes.slice(-45);
      const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
      if (avg > lowThresholdMs) {
        if (!this.lowSince) this.lowSince = nowMs;
        this.highSince = 0;
      } else if (avg < highThresholdMs) {
        if (!this.highSince) this.highSince = nowMs;
        this.lowSince = 0;
      } else {
        this.lowSince = 0; this.highSince = 0;
      }
    }
    const cooldownMs = 6500;
    if (nowMs - this.lastChangeAt < cooldownMs) return null;
    // Senken nach 3,5 s anhaltender Unterlast
    if (this.lowSince && nowMs - this.lowSince >= 3500) {
      this.lowSince = 0;
      const changed = this._stepDown();
      if (changed) { this.lastChangeAt = nowMs; this.onChange?.(this.cfg, { direction: 'down', reason: 'niedrige FPS' }); return this.cfg; }
    }
    // Anheben nach 10 s stabiler Leistung
    if (this.highSince && nowMs - this.highSince >= 10_000) {
      this.highSince = 0;
      const changed = this._stepUp();
      if (changed) { this.lastChangeAt = nowMs; this.onChange?.(this.cfg, { direction: 'up', reason: 'stabile Leistung' }); return this.cfg; }
    }
    return null;
  }

  _rebuild(mut) {
    const raw = { ...this.raw };
    const cfg = { ...this.cfg, ...mut };
    // Gerenderte Auflösung und Geräteklasse beibehalten
    cfg.raw = raw;
    cfg.device = this.device;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    cfg.basePR = Math.min(dpr, cfg.quality === 'low' ? 1 : cfg.quality === 'medium' ? 1.5 : 2);
    return cfg;
  }

  _stepDown() {
    const c = { ...this.cfg };
    let changed = false;
    const record = (label) => { this.changes.push({ at: performance.now(), dir: 'down', label }); if (this.changes.length > 12) this.changes.shift(); };
    if (c.renderScale > 0.55) {
      const next = Math.max(0.5, Math.round((c.renderScale - 0.1) * 100) / 100);
      if (next < c.renderScale) { c.renderScale = next; changed = true; record(`Auflösung ${Math.round(next * 100)} %`); }
    } else if (c.shadows) {
      c.shadows = false; c.shadowQuality = 'off'; changed = true; record('Schatten aus');
    } else if (c.particles !== 'low') {
      c.particles = 'low'; c.particleCount = 150; changed = true; record('Partikel niedrig');
    } else if ((c.viewDistance || 110) > 60) {
      c.viewDistance = Math.max(45, Math.round(c.viewDistance * 0.82)); changed = true; record(`Sichtweite ${c.viewDistance}`);
    } else if (c.quality !== 'low') {
      c.quality = c.quality === 'high' ? 'medium' : 'low';
      c.reflections = false; c.modelDetail = Math.min(c.modelDetail, c.quality === 'low' ? 1 : 2);
      c.lighting = c.quality === 'low' ? 'low' : 'medium';
      changed = true; record(`Qualität ${c.quality}`);
    } else if (c.antialiasing) {
      c.antialiasing = false; changed = true; record('Kantenglättung aus');
    } else if (c.modelDetail > 0) {
      c.modelDetail = 0; changed = true; record('Detail minimal');
    } else if (c.lighting !== 'low') {
      c.lighting = 'low'; changed = true; record('Beleuchtung niedrig');
    } else if ((c.basePR || 1) > 0.76) {
      c.basePR = 0.75; changed = true; record('Pixelverhältnis 75 %');
    }
    if (changed) { this.cfg = c; this.level = this._levelFromCfg(c); }
    return changed;
  }

  _stepUp() {
    if (this.level >= 7) return false;
    const c = { ...this.cfg };
    let changed = false;
    const record = (label) => { this.changes.push({ at: performance.now(), dir: 'up', label }); if (this.changes.length > 12) this.changes.shift(); };
    // Erst das Pixelverhältnis wiederherstellen, dann schrittweise Auflösung, Qualität, Sicht, Partikel, Schatten.
    if ((c.basePR || 1) < 0.99 && c.quality !== 'low') {
      c.basePR = 1; changed = true; record('Pixelverhältnis 100 %');
    }
    if (!changed && c.quality === 'low' && c.renderScale >= 0.75) {
      c.quality = 'medium'; c.lighting = 'medium'; c.modelDetail = Math.max(c.modelDetail, 2); changed = true; record('Qualität mittel');
    }
    if (!changed && c.renderScale < 0.96) {
      const cap = c.quality === 'low' ? 0.85 : c.quality === 'medium' ? 0.95 : 1;
      const next = Math.min(cap, Math.round((c.renderScale + 0.06) * 100) / 100);
      if (next > c.renderScale) { c.renderScale = next; changed = true; record(`Auflösung ${Math.round(next * 100)} %`); }
    }
    if (!changed && c.viewDistance < 140) {
      c.viewDistance = Math.min(160, Math.round(c.viewDistance * 1.15)); changed = true; record(`Sichtweite ${c.viewDistance}`);
    }
    if (!changed && (c.particles || 'low') !== 'medium') {
      c.particles = 'medium'; c.particleCount = 320; changed = true; record('Partikel mittel');
    }
    if (!changed && !c.shadows && c.quality !== 'low') {
      c.shadows = true; c.shadowQuality = 'medium'; changed = true; record('Schatten an');
    }
    if (!changed && c.shadows && c.shadowQuality !== 'high' && c.quality === 'high') {
      c.shadowQuality = 'high'; changed = true; record('Schatten hoch');
    }
    if (changed) { this.cfg = c; this.level = this._levelFromCfg(c); }
    return changed;
  }
}

/** Ringpuffer für FPS, Durchschnitt, 1%-Low und Framezeit-Jitter (alles echte Messwerte). */
export class FrameStats {
  constructor(max = 240) {
    this.frames = new Float32Array(max);
    this.idx = 0; this.count = 0; this.max = max;
    this.fps = 60; this.avgFps = 60; this.onePercentLow = 60; this.frameMs = 16.7; this.frameMsPeak = 16.7;
    this.lastFpsAt = 0; this.fpsFrames = 0; this.fpsAccum = 0;
  }

  push(dtMs, nowMs) {
    if (!(dtMs > 0)) return;
    const ms = Math.min(2000, dtMs);
    this.frames[this.idx] = ms;
    this.idx = (this.idx + 1) % this.max;
    this.count = Math.min(this.max, this.count + 1);
    this.fpsAccum += ms; this.fpsFrames++;
    if (this.fpsAccum >= 500) {
      this.fps = Math.round((this.fpsFrames * 1000) / this.fpsAccum);
      this.fpsAccum = 0; this.fpsFrames = 0;
    }
    if (nowMs - this.lastFpsAt >= 250) {
      this.lastFpsAt = nowMs;
      this.recompute();
    }
  }

  recompute() {
    const n = this.count;
    if (!n) return;
    const arr = [];
    for (let i = 0; i < n; i++) arr.push(this.frames[i]);
    arr.sort((a, b) => a - b);
    const avg = arr.reduce((a, b) => a + b, 0) / n;
    this.frameMs = avg;
    this.frameMsPeak = arr[n - 1];
    this.avgFps = Math.round(1000 / avg);
    // 1%-Low: Durchschnitt der langsamsten 1 % Frames (mindestens ein Frame).
    const k = Math.max(1, Math.floor(n * 0.01));
    const worst = arr.slice(n - k);
    const worstAvg = worst.reduce((a, b) => a + b, 0) / worst.length;
    this.onePercentLow = Math.round(1000 / worstAvg);
  }
}

export function qualityLabel(quality) {
  return quality === 'low' ? 'Niedrig' : quality === 'medium' ? 'Mittel' : 'Hoch';
}

/**
 * Empfiehlt anhand eines echten 3D-Messlaufs (Menü-Szene) ein Grafikprofil für den PC.
 * Die Menü-Szene ist leichter als die Spielwelt; deshalb wird die gemessene Bildrate vor
 * der Einordnung mit einem Sicherheitsfaktor (0,8) auf das Spiel umgerechnet.
 * Die automatische Optimierung bleibt danach aktiv und regelt im Spiel weiter nach.
 */
export function recommendGraphicsFromMeasurement(measurement = {}, device = getDevice()) {
  const gameFactor = 0.8;
  const avg = Math.max(0, Number(measurement.fpsAvg) || 0) * gameFactor;
  const low = Math.max(0, Number(measurement.onePercentLow) || 0) * gameFactor;
  let preset = 'ultra_performance';
  if (avg >= 100 && low >= 72) preset = 'ultra';
  else if (avg >= 70 && low >= 50) preset = 'high';
  else if (avg >= 45 && low >= 30) preset = 'medium';
  else if (avg >= 26 && low >= 16) preset = 'low';
  const reasons = {
    ultra: 'Sehr flüssig im Test – volle Details sind möglich.',
    high: 'Flüssig im Test – volle Szene mit Schatten.',
    medium: 'Solide Leistung im Test – ausgewogene Details.',
    low: 'Sparsames Profil für schwächere Hardware.',
    ultra_performance: 'Maximale Schonung – niedrige Auflösung, keine Schatten.',
  };
  const targetFps = Math.max(30, Math.min(60, Number(device?.targetFps) || 60));
  return {
    preset,
    label: GRAPHICS_PRESETS[preset]?.label || preset,
    reason: reasons[preset],
    fpsAvg: Math.round(Math.max(0, Number(measurement.fpsAvg) || 0)),
    onePercentLow: Math.round(Math.max(0, Number(measurement.onePercentLow) || 0)),
    estimatedFps: Math.round(avg),
    targetFps,
    smooth: avg >= targetFps * 0.85,
  };
}
