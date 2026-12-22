// Disaster Company 3D – prozeduraler Web-Audio-Synthesizer.
// Alle Geräusche werden zur Laufzeit erzeugt (original, keine externen Dateien).
// Jede öffentliche Methode ist so abgesichert, dass sie vor init() oder ohne
// AudioContext niemals eine Exception wirft.

const MAX_VOICES = 24;

function clamp(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizePosition(p) {
  if (!p) return null;
  let x, y, z;
  if (Array.isArray(p)) {
    x = Number(p[0]); y = Number(p[1]); z = Number(p[2]);
  } else {
    x = Number(p.x); y = Number(p.y); z = Number(p.z);
  }
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (!Number.isFinite(y)) y = 0.8;
  return { x, y, z };
}

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this._disposed = false;

    this._volumes = { master: 0.8, sfx: 0.9, ambient: 0.55, muted: false };
    this._listener = { px: 0, py: 1.6, pz: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };

    this._noise = null;
    this._sfxGain = null;
    this._ambientGain = null;
    this._masterGain = null;

    this._voices = 0;
    this._voiceTimers = new Set();
    this._timers = new Set();

    this._engines = new Map();
    this._engineTimers = new Map();

    this._ambientState = { inGame: false, powerOut: false, nearBelt: false, nearMachine: false, outside: false };
    this._ambient = null;
    this._clocks = [];
    this._music = null;
  }

  // ------------------------------------------------------------------ Setup

  async init() {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          try { await this.ctx.resume(); } catch { /* Autoplay blockiert */ }
        }
        return;
      }
      const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return;

      const ctx = new AC({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this._disposed = false;

      // Rausch-Buffer (2 s) einmalig erzeugen und überall wiederverwenden.
      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this._noise = buffer;

      // Gain-Kette: SFX + Ambient -> Mix -> Kompressor -> Master -> Ausgang
      this._sfxGain = ctx.createGain();
      this._ambientGain = ctx.createGain();
      const mix = ctx.createGain();
      mix.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 8;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      this._masterGain = ctx.createGain();
      this._masterGain.gain.value = 0;

      this._sfxGain.connect(mix);
      this._ambientGain.connect(mix);
      mix.connect(comp);
      comp.connect(this._masterGain);
      this._masterGain.connect(ctx.destination);

      this.ready = true;
      this._applyVolumes(true);
      this._applyListener();
      this._initAmbient();
      this._applyAmbientNow(0.05);
      this._startAmbientClocks();

      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch { /* wird beim nächsten Gestus nachgeholt */ }
      }
    } catch {
      this.ready = false;
      try { if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {}); } catch { /* egal */ }
      this.ctx = null;
      this._ambient = null;
    }
  }

  async resume() {
    try {
      if (!this.ctx) await this.init();
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume();
    } catch { /* still */ }
  }

  dispose() {
    try {
      this._disposed = true;
      for (const t of this._timers) clearTimeout(t);
      this._timers.clear();
      for (const t of this._voiceTimers) clearTimeout(t);
      this._voiceTimers.clear();
      this._voices = 0;
      for (const c of this._clocks) clearInterval(c);
      this._clocks = [];
      for (const t of this._engineTimers.values()) clearTimeout(t);
      this._engineTimers.clear();
      for (const id of Array.from(this._engines.keys())) this._removeEngine(id);
      if (this._ambient) {
        const a = this._ambient;
        for (const s of a.sources) { try { s.stop(); } catch { /* schon gestoppt */ } }
        for (const n of a.nodes) { try { n.disconnect(); } catch { /* egal */ } }
        for (const s of a.sources) { try { s.disconnect(); } catch { /* egal */ } }
        this._ambient = null;
      }
      if (this.ctx) {
        const ctx = this.ctx;
        try { ctx.close().catch(() => {}); } catch { /* egal */ }
      }
      this.ctx = null;
      this.ready = false;
    } catch { /* still */ }
  }

  _canPlay() {
    return !!(this.ready && this.ctx && this.ctx.state !== 'closed');
  }

  _trackTimeout(fn, ms) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      try { fn(); } catch { /* still */ }
    }, ms);
    this._timers.add(id);
    return id;
  }

  _claimVoice(durationSec) {
    if (this._voices >= MAX_VOICES) return false;
    this._voices += 1;
    const id = setTimeout(() => {
      this._voiceTimers.delete(id);
      this._voices = Math.max(0, this._voices - 1);
    }, Math.max(60, durationSec * 1000));
    this._voiceTimers.add(id);
    return true;
  }

  // -------------------------------------------------------------- Lautstärke

  setVolumes(volumes = {}) {
    try {
      const v = volumes && typeof volumes === 'object' ? volumes : {};
      if (v.master !== undefined) this._volumes.master = clamp(v.master, 0, 1, this._volumes.master);
      if (v.sfx !== undefined) this._volumes.sfx = clamp(v.sfx, 0, 1, this._volumes.sfx);
      if (v.ambient !== undefined) this._volumes.ambient = clamp(v.ambient, 0, 1, this._volumes.ambient);
      if (typeof v.muted === 'boolean') this._volumes.muted = v.muted;
      if (this._canPlay()) this._applyVolumes(false);
    } catch { /* still */ }
  }

  _applyVolumes(immediate) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const v = this._volumes;
    const tau = immediate ? 0.01 : 0.035;
    this._masterGain.gain.setTargetAtTime(v.muted ? 0 : v.master, now, tau);
    this._sfxGain.gain.setTargetAtTime(v.sfx, now, tau);
    this._ambientGain.gain.setTargetAtTime(v.ambient, now, 0.06);
  }

  // ---------------------------------------------------------------- Listener

  setListenerFromCamera(camera) {
    try {
      if (!camera) return;
      let px = 0, py = 1.6, pz = 0;
      let fx = 0, fy = 0, fz = -1;
      let ux = 0, uy = 1, uz = 0;

      let m = null;
      try {
        if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld();
        m = camera.matrixWorld && camera.matrixWorld.elements ? camera.matrixWorld.elements : null;
      } catch { m = null; }

      if (m && m.length >= 16) {
        px = m[12]; py = m[13]; pz = m[14];
        fx = -m[8]; fy = -m[9]; fz = -m[10];
        ux = m[4]; uy = m[5]; uz = m[6];
      } else if (camera.position) {
        px = Number(camera.position.x) || 0;
        py = Number(camera.position.y) || 0;
        pz = Number(camera.position.z) || 0;
        if (typeof camera.getWorldDirection === 'function') {
          const dir = camera.getWorldDirection();
          if (dir) { fx = Number(dir.x) || 0; fy = Number(dir.y) || 0; fz = Number(dir.z) || 0; }
        }
      }
      let fl = Math.hypot(fx, fy, fz);
      if (fl < 1e-6) { fx = 0; fy = 0; fz = -1; fl = 1; }
      fx /= fl; fy /= fl; fz /= fl;
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-6) { ux = 0; uy = 1; uz = 0; ul = 1; }
      ux /= ul; uy /= ul; uz /= ul;

      this._listener = { px, py, pz, fx, fy, fz, ux, uy, uz };
      if (this._canPlay()) this._applyListener();
    } catch { /* still */ }
  }

  _applyListener() {
    if (!this.ctx || !this.ctx.listener) return;
    const L = this.ctx.listener;
    const l = this._listener;
    if (L.positionX) {
      L.positionX.value = l.px; L.positionY.value = l.py; L.positionZ.value = l.pz;
      L.forwardX.value = l.fx; L.forwardY.value = l.fy; L.forwardZ.value = l.fz;
      L.upX.value = l.ux; L.upY.value = l.uy; L.upZ.value = l.uz;
    } else {
      if (typeof L.setPosition === 'function') L.setPosition(l.px, l.py, l.pz);
      if (typeof L.setOrientation === 'function') L.setOrientation(l.fx, l.fy, l.fz, l.ux, l.uy, l.uz);
    }
  }

  // ------------------------------------------------------------- Ambient-Loops

  _initAmbient() {
    const ctx = this.ctx;
    const bus = this._ambientGain;
    const sources = [];
    const nodes = [];
    const makeGain = (value = 0) => { const g = ctx.createGain(); g.gain.value = value; nodes.push(g); return g; };
    const makeLoopNoise = () => {
      const s = ctx.createBufferSource();
      s.buffer = this._noise;
      s.loop = true;
      sources.push(s);
      return s;
    };
    const makeOsc = (type, freq) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      sources.push(o);
      return o;
    };

    // 1) Lagerhalle: gefiltertes Rauschen + tiefes Brummen
    const hallNoise = makeLoopNoise();
    const hallFilter = ctx.createBiquadFilter();
    hallFilter.type = 'lowpass';
    hallFilter.frequency.value = 330;
    hallFilter.Q.value = 0.55;
    nodes.push(hallFilter);
    const hallGain = makeGain(0);
    hallNoise.connect(hallFilter); hallFilter.connect(hallGain); hallGain.connect(bus);

    const humOsc1 = makeOsc('sine', 50);
    const humGainOsc1 = makeGain(0.5);
    const humOsc2 = makeOsc('triangle', 100);
    const humGainOsc2 = makeGain(0.14);
    const humGain = makeGain(0);
    humOsc1.connect(humGainOsc1); humGainOsc1.connect(humGain);
    humOsc2.connect(humGainOsc2); humGainOsc2.connect(humGain);
    humGain.connect(bus);

    // 2) Förderband-Summen
    const beltOsc = makeOsc('sawtooth', 57);
    const beltOsc2 = makeOsc('sine', 114);
    const beltOsc2Gain = makeGain(0.22);
    const beltFilter = ctx.createBiquadFilter();
    beltFilter.type = 'lowpass';
    beltFilter.frequency.value = 230;
    beltFilter.Q.value = 0.8;
    nodes.push(beltFilter);
    const beltGain = makeGain(0);
    beltOsc.connect(beltFilter);
    beltOsc2.connect(beltOsc2Gain); beltOsc2Gain.connect(beltFilter);
    beltFilter.connect(beltGain); beltGain.connect(bus);

    // 3) Maschinen-Summen
    const machOsc1 = makeOsc('sine', 88);
    const machOsc1Gain = makeGain(0.5);
    const machOsc2 = makeOsc('triangle', 176);
    const machOsc2Gain = makeGain(0.16);
    const machNoise = makeLoopNoise();
    const machNoiseFilter = ctx.createBiquadFilter();
    machNoiseFilter.type = 'bandpass';
    machNoiseFilter.frequency.value = 1100;
    machNoiseFilter.Q.value = 0.8;
    nodes.push(machNoiseFilter);
    const machNoiseGain = makeGain(0.055);
    const machineGain = makeGain(0);
    machOsc1.connect(machOsc1Gain); machOsc1Gain.connect(machineGain);
    machOsc2.connect(machOsc2Gain); machOsc2Gain.connect(machineGain);
    machNoise.connect(machNoiseFilter); machNoiseFilter.connect(machNoiseGain); machNoiseGain.connect(machineGain);
    machineGain.connect(bus);

    // 4) Außenbereich: Windrauschen mit langsamer Modulation
    const windNoise = makeLoopNoise();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 480;
    windFilter.Q.value = 0.45;
    nodes.push(windFilter);
    const windGain = makeGain(0);
    windNoise.connect(windFilter); windFilter.connect(windGain); windGain.connect(bus);

    const windLfo = makeOsc('sine', 0.11);
    const windDepth = makeGain(0);
    windLfo.connect(windDepth); windDepth.connect(windGain.gain);
    const windFilterLfo = makeOsc('sine', 0.07);
    const windFilterDepth = makeGain(170);
    windFilterLfo.connect(windFilterDepth); windFilterDepth.connect(windFilter.frequency);

    // 5) Luftigere Außenkomponente (leises Rauschen)
    const airNoise = makeLoopNoise();
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'highpass';
    airFilter.frequency.value = 1900;
    nodes.push(airFilter);
    const airGain = makeGain(0);
    airNoise.connect(airFilter); airFilter.connect(airGain); airGain.connect(windGain);

    const start = ctx.currentTime + 0.02;
    for (const s of sources) { try { s.start(start); } catch { /* egal */ } }

    this._ambient = {
      sources, nodes, bus,
      hallGain, humGain, beltGain, machineGain, windGain, windDepth,
    };
  }

  _applyAmbientNow(tau = 0.45) {
    if (!this._canPlay() || !this._ambient) return;
    const now = this.ctx.currentTime;
    const s = this._ambientState;
    const a = this._ambient;
    const ramp = (node, value) => { try { node.gain.setTargetAtTime(value, now, tau); } catch { /* egal */ } };
    const inside = s.inGame && !s.outside;
    ramp(a.hallGain, inside ? (s.powerOut ? 0.14 : 0.30) : 0);
    ramp(a.humGain, inside ? (s.powerOut ? 0.025 : 0.085) : 0);
    ramp(a.beltGain, s.inGame && s.nearBelt && !s.powerOut ? 0.08 : 0);
    ramp(a.machineGain, s.inGame && s.nearMachine && !s.powerOut ? 0.075 : 0);
    ramp(a.windGain, s.inGame && s.outside ? 0.50 : 0);
    ramp(a.windDepth, s.inGame && s.outside ? 0.14 : 0);
  }

  setAmbient(state = {}) {
    try {
      if (state && typeof state === 'object') {
        for (const k of ['inGame', 'powerOut', 'nearBelt', 'nearMachine', 'outside']) {
          if (typeof state[k] === 'boolean') this._ambientState[k] = state[k];
        }
      }
      this._applyAmbientNow(0.45);
    } catch { /* still */ }
  }

  _startAmbientClocks() {
    const tick = setInterval(() => {
      try {
        if (!this._canPlay() || this.ctx.state !== 'running') return;
        const s = this._ambientState;
        if (s.inGame && s.powerOut) this._emergencyTick();
      } catch { /* still */ }
    }, 1050);
    const birds = setInterval(() => {
      try {
        if (!this._canPlay() || this.ctx.state !== 'running') return;
        const s = this._ambientState;
        if (s.inGame && s.outside && Math.random() < 0.65) this._birdChirp();
      } catch { /* still */ }
    }, 3200);
    this._clocks.push(tick, birds);
  }

  _emergencyTick() {
    const now = this.ctx.currentTime;
    this._tone({ time: now, freq: 540, freqEnd: 505, type: 'sine', dur: 0.1, gain: 0.05, out: this._ambientGain });
    this._tone({ time: now + 0.16, freq: 430, type: 'triangle', dur: 0.08, gain: 0.022, out: this._ambientGain });
  }

  _birdChirp() {
    const now = this.ctx.currentTime;
    const n = 2 + Math.floor(Math.random() * 2);
    const pan = (Math.random() * 2 - 1) * 0.8;
    for (let i = 0; i < n; i++) {
      const f = 2250 + Math.random() * 800;
      this._tone({
        time: now + i * (0.085 + Math.random() * 0.06),
        freq: f, freqEnd: f + 650 + Math.random() * 300,
        type: 'sine', dur: 0.065, gain: 0.022, out: this._ambientGain, pan,
      });
    }
  }

  // --------------------------------------------------------- Primitive Bausteine

  _noiseBurst(o) {
    const ctx = this.ctx;
    const t = Math.max(ctx.currentTime, o.time ?? ctx.currentTime);
    const dur = Math.max(0.012, o.dur ?? 0.1);
    const src = ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    if (Number.isFinite(o.playbackRate)) src.playbackRate.value = clamp(o.playbackRate, 0.25, 4, 1);
    const filter = ctx.createBiquadFilter();
    filter.type = o.type || 'bandpass';
    const q = Number.isFinite(o.q) ? o.q : 1;
    filter.Q.value = q;
    const f0 = Math.max(20, o.freq ?? 800);
    filter.frequency.setValueAtTime(f0, t);
    if (Number.isFinite(o.freqEnd)) filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + dur);
    const g = ctx.createGain();
    const peak = Math.max(0.0002, o.gain ?? 0.1);
    const attack = Math.max(0.001, Math.min(dur * 0.5, o.attack ?? 0.005));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter); filter.connect(g); g.connect(o.out || this._sfxGain);
    src.start(t, Math.random() * 1.8);
    src.stop(t + dur + 0.04);
    src.onended = () => {
      try { src.disconnect(); filter.disconnect(); g.disconnect(); } catch { /* egal */ }
    };
  }

  _tone(o) {
    const ctx = this.ctx;
    const t = Math.max(ctx.currentTime, o.time ?? ctx.currentTime);
    const dur = Math.max(0.02, o.dur ?? 0.15);
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    const f0 = Math.max(20, o.freq ?? 440);
    osc.frequency.setValueAtTime(f0, t);
    if (Number.isFinite(o.freqEnd)) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + dur);
    if (Number.isFinite(o.detune)) osc.detune.value = o.detune;
    const g = ctx.createGain();
    const peak = Math.max(0.0002, o.gain ?? 0.08);
    const attack = Math.max(0.001, Math.min(dur * 0.5, o.attack ?? 0.006));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let tail = g;
    if (Number.isFinite(o.pan) && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(o.pan, -1, 1, 0);
      g.connect(p);
      tail = p;
    }
    osc.connect(g);
    tail.connect(o.out || this._sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.04);
    osc.onended = () => {
      try {
        osc.disconnect(); g.disconnect();
        if (tail !== g) tail.disconnect();
      } catch { /* egal */ }
    };
  }

  _setPannerPosition(panner, pos) {
    try {
      if (panner.positionX) {
        panner.positionX.value = pos.x;
        panner.positionY.value = pos.y;
        panner.positionZ.value = pos.z;
      } else if (typeof panner.setPosition === 'function') {
        panner.setPosition(pos.x, pos.y, pos.z);
      }
    } catch { /* egal */ }
  }

  _spatial(position, totalDur) {
    const pos = normalizePosition(position);
    if (!pos || !this.ctx.createPanner) return { out: this._sfxGain, cleanup: null, pos: null };
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3;
    panner.maxDistance = 45;
    panner.rolloffFactor = 1.2;
    this._setPannerPosition(panner, pos);
    panner.connect(this._sfxGain);
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      try { panner.disconnect(); } catch { /* egal */ }
    };
    this._trackTimeout(cleanup, Math.max(120, totalDur * 1000 + 250));
    return { out: panner, cleanup, pos };
  }

  // ------------------------------------------------------------------ UI-Sounds

  ui(kind = 'click') {
    try {
      if (!this._canPlay() || !this._claimVoice(0.9)) return;
      const t = this.ctx.currentTime;
      switch (kind) {
        case 'confirm':
          this._tone({ time: t, freq: 620, type: 'triangle', dur: 0.09, gain: 0.075 });
          this._tone({ time: t + 0.07, freq: 830, type: 'triangle', dur: 0.13, gain: 0.075 });
          break;
        case 'success':
          this._tone({ time: t, freq: 523.25, type: 'triangle', dur: 0.13, gain: 0.08 });
          this._tone({ time: t + 0.08, freq: 659.25, type: 'triangle', dur: 0.13, gain: 0.08 });
          this._tone({ time: t + 0.16, freq: 783.99, type: 'triangle', dur: 0.24, gain: 0.085 });
          break;
        case 'buy':
          this._tone({ time: t, freq: 987.77, type: 'sine', dur: 0.14, gain: 0.075 });
          this._tone({ time: t + 0.05, freq: 1318.51, type: 'sine', dur: 0.3, gain: 0.06 });
          this._tone({ time: t + 0.05, freq: 1975.5, type: 'sine', dur: 0.22, gain: 0.022 });
          break;
        case 'error':
          this._tone({ time: t, freq: 185, freqEnd: 118, type: 'triangle', dur: 0.2, gain: 0.075 });
          this._tone({ time: t + 0.06, freq: 165, freqEnd: 105, type: 'sine', dur: 0.18, gain: 0.05 });
          break;
        case 'open':
          this._tone({ time: t, freq: 400, freqEnd: 760, type: 'sine', dur: 0.14, gain: 0.065 });
          break;
        case 'close':
          this._tone({ time: t, freq: 680, freqEnd: 330, type: 'sine', dur: 0.13, gain: 0.06 });
          break;
        case 'click':
        default:
          this._tone({ time: t, freq: 1150, freqEnd: 860, type: 'triangle', dur: 0.05, gain: 0.065 });
          break;
      }
    } catch { /* still */ }
  }

  // ------------------------------------------------------------------- Schritte

  footstep(surface = 'concrete', volume = 1) {
    try {
      if (!this._canPlay() || !this._claimVoice(0.3)) return;
      const v = clamp(volume, 0, 2, 1);
      if (v <= 0) return;
      const t = this.ctx.currentTime;
      const r = 0.9 + Math.random() * 0.2;
      switch (surface) {
        case 'metal':
          this._noiseBurst({ time: t, dur: 0.055, type: 'bandpass', freq: 1900 * r, q: 1.2, gain: 0.07 * v });
          this._tone({ time: t, freq: 410 * r, freqEnd: 395, type: 'sine', dur: 0.15, gain: 0.035 * v });
          this._tone({ time: t, freq: 790 * r, type: 'sine', dur: 0.08, gain: 0.015 * v });
          break;
        case 'asphalt':
          this._noiseBurst({ time: t, dur: 0.085, type: 'lowpass', freq: 500 * r, q: 0.7, gain: 0.125 * v });
          this._tone({ time: t, freq: 82 * r, freqEnd: 46, type: 'sine', dur: 0.07, gain: 0.07 * v });
          break;
        case 'wood':
          this._noiseBurst({ time: t, dur: 0.06, type: 'bandpass', freq: 370 * r, q: 2, gain: 0.1 * v });
          this._tone({ time: t, freq: 155 * r, freqEnd: 112, type: 'triangle', dur: 0.075, gain: 0.065 * v });
          break;
        case 'grate':
          this._noiseBurst({ time: t, dur: 0.045, type: 'bandpass', freq: 1250 * r, q: 3, gain: 0.07 * v });
          this._noiseBurst({ time: t + 0.045, dur: 0.04, type: 'bandpass', freq: 1600 * r, q: 3, gain: 0.045 * v });
          this._tone({ time: t, freq: 860 * r, freqEnd: 840, type: 'sine', dur: 0.09, gain: 0.026 * v });
          break;
        case 'concrete':
        default:
          this._noiseBurst({ time: t, dur: 0.07, type: 'bandpass', freq: 740 * r, q: 0.9, gain: 0.115 * v });
          this._tone({ time: t, freq: 105 * r, freqEnd: 52, type: 'sine', dur: 0.06, gain: 0.08 * v });
          break;
      }
    } catch { /* still */ }
  }

  // -------------------------------------------------------------- Spieler-SFX

  jump() {
    try {
      if (!this._canPlay() || !this._claimVoice(0.3)) return;
      const t = this.ctx.currentTime;
      this._noiseBurst({ time: t, dur: 0.14, type: 'bandpass', freq: 420, freqEnd: 900, q: 0.8, gain: 0.06 });
      this._tone({ time: t, freq: 180, freqEnd: 280, type: 'sine', dur: 0.12, gain: 0.03 });
    } catch { /* still */ }
  }

  land(volume = 1) {
    try {
      if (!this._canPlay() || !this._claimVoice(0.35)) return;
      const v = clamp(volume, 0, 2, 1);
      if (v <= 0) return;
      const t = this.ctx.currentTime;
      this._noiseBurst({ time: t, dur: 0.11, type: 'lowpass', freq: 390, q: 0.7, gain: 0.14 * v });
      this._tone({ time: t, freq: 118, freqEnd: 44, type: 'sine', dur: 0.16, gain: 0.11 * v });
    } catch { /* still */ }
  }

  grab() {
    try {
      if (!this._canPlay() || !this._claimVoice(0.25)) return;
      const t = this.ctx.currentTime;
      this._noiseBurst({ time: t, dur: 0.07, type: 'bandpass', freq: 1450, freqEnd: 900, q: 1, gain: 0.06 });
      this._tone({ time: t, freq: 360, freqEnd: 520, type: 'triangle', dur: 0.06, gain: 0.04 });
    } catch { /* still */ }
  }

  drop(volume = 1) {
    try {
      if (!this._canPlay() || !this._claimVoice(0.35)) return;
      const v = clamp(volume, 0, 2, 1);
      if (v <= 0) return;
      const t = this.ctx.currentTime;
      this._noiseBurst({ time: t, dur: 0.085, type: 'lowpass', freq: 520, q: 0.7, gain: 0.1 * v });
      this._tone({ time: t, freq: 96, freqEnd: 50, type: 'sine', dur: 0.11, gain: 0.085 * v });
    } catch { /* still */ }
  }

  throwWhoosh(volume = 1) {
    try {
      if (!this._canPlay() || !this._claimVoice(0.45)) return;
      const v = clamp(volume, 0, 2, 1);
      if (v <= 0) return;
      const t = this.ctx.currentTime;
      this._noiseBurst({ time: t, dur: 0.13, type: 'bandpass', freq: 380, freqEnd: 1400, q: 1.1, gain: 0.085 * v });
      this._noiseBurst({ time: t + 0.1, dur: 0.14, type: 'bandpass', freq: 1400, freqEnd: 480, q: 1.1, gain: 0.065 * v });
    } catch { /* still */ }
  }

  shove(volume = 1) {
    try {
      if (!this._canPlay() || !this._claimVoice(0.4)) return;
      const v = clamp(volume, 0, 2, 1);
      if (v <= 0) return;
      const t = this.ctx.currentTime;
      this._noiseBurst({ time: t, dur: 0.12, type: 'bandpass', freq: 480, freqEnd: 1150, q: 0.9, gain: 0.08 * v });
      this._tone({ time: t + 0.04, freq: 130, freqEnd: 58, type: 'sine', dur: 0.14, gain: 0.085 * v });
    } catch { /* still */ }
  }

  ragdoll(impact = 1) {
    try {
      if (!this._canPlay() || !this._claimVoice(0.8)) return;
      const i = clamp(impact, 0.15, 1.6, 1);
      const t = this.ctx.currentTime;
      const r = 0.9 + Math.random() * 0.2;
      this._tone({ time: t, freq: 112 * r, freqEnd: 40, type: 'sine', dur: 0.24, gain: 0.13 * i });
      this._noiseBurst({ time: t, dur: 0.13, type: 'lowpass', freq: 580, q: 0.7, gain: 0.095 * i });
      this._tone({ time: t + 0.03, freq: 220 * r, freqEnd: 88, type: 'triangle', dur: 0.3, gain: 0.035 * i });
      this._tone({ time: t + 0.15, freq: 90 * r, freqEnd: 46, type: 'sine', dur: 0.13, gain: 0.065 * i });
    } catch { /* still */ }
  }

  elevatorDing() {
    try {
      if (!this._canPlay() || !this._claimVoice(2.6)) return;
      const t = this.ctx.currentTime;
      for (const [offset, freq] of [[0, 987.77], [0.2, 783.99]]) {
        this._tone({ time: t + offset, freq, type: 'sine', dur: 0.85, gain: 0.085, attack: 0.008 });
        this._tone({ time: t + offset, freq: freq * 2, type: 'sine', dur: 0.45, gain: 0.018, attack: 0.008 });
        this._tone({ time: t + offset, freq: freq * 0.5, type: 'sine', dur: 0.6, gain: 0.022, attack: 0.008 });
      }
    } catch { /* still */ }
  }

  chatPop() {
    try {
      if (!this._canPlay() || !this._claimVoice(0.2)) return;
      const t = this.ctx.currentTime;
      this._tone({ time: t, freq: 640, freqEnd: 920, type: 'sine', dur: 0.07, gain: 0.05 });
      this._noiseBurst({ time: t, dur: 0.035, type: 'bandpass', freq: 2100, q: 1.5, gain: 0.025 });
    } catch { /* still */ }
  }

  // ------------------------------------------------- Räumliche Kollisions-SFX

  impact(volume = 1, material = 'cardboard', position = null) {
    try {
      if (!this._canPlay() || !this._claimVoice(0.9)) return;
      const v = clamp(volume, 0, 1.4, 0.5);
      if (v <= 0.01) return;
      const spatial = this._spatial(position, 0.9);
      const out = spatial.out;
      const t = this.ctx.currentTime;
      const r = 0.88 + Math.random() * 0.24;
      switch (material) {
        case 'wood':
          this._noiseBurst({ time: t, dur: 0.085, type: 'bandpass', freq: 430 * r, q: 1.4, gain: 0.17 * v, out });
          this._tone({ time: t, freq: 168 * r, freqEnd: 96, type: 'triangle', dur: 0.1, gain: 0.1 * v, out });
          this._tone({ time: t, freq: 320 * r, freqEnd: 180, type: 'sine', dur: 0.065, gain: 0.038 * v, out });
          break;
        case 'metal':
          this._tone({ time: t, freq: 560 * r, type: 'sine', dur: 0.36, gain: 0.05 * v, out });
          this._tone({ time: t, freq: 928 * r, type: 'sine', dur: 0.28, gain: 0.03 * v, out });
          this._tone({ time: t, freq: 1420 * r, type: 'sine', dur: 0.2, gain: 0.017 * v, out });
          this._noiseBurst({ time: t, dur: 0.1, type: 'bandpass', freq: 2600 * r, q: 0.8, gain: 0.085 * v, out });
          break;
        case 'plastic':
          this._noiseBurst({ time: t, dur: 0.06, type: 'bandpass', freq: 1080 * r, q: 1.3, gain: 0.135 * v, out });
          this._tone({ time: t, freq: 265 * r, freqEnd: 160, type: 'triangle', dur: 0.075, gain: 0.048 * v, out });
          break;
        case 'glass':
          this._tone({ time: t, freq: 2180 * r, type: 'sine', dur: 0.28, gain: 0.032 * v, out });
          this._tone({ time: t, freq: 3280 * r, type: 'sine', dur: 0.2, gain: 0.018 * v, out });
          this._noiseBurst({ time: t, dur: 0.17, type: 'highpass', freq: 2900, q: 0.8, gain: 0.075 * v, out });
          this._tone({ time: t, freq: 150, freqEnd: 75, type: 'sine', dur: 0.09, gain: 0.05 * v, out });
          break;
        case 'cardboard':
        default:
          this._noiseBurst({ time: t, dur: 0.13, type: 'lowpass', freq: 540 * r, q: 0.8, gain: 0.2 * v, out });
          this._tone({ time: t, freq: 94 * r, freqEnd: 48, type: 'sine', dur: 0.12, gain: 0.12 * v, out });
          this._noiseBurst({ time: t, dur: 0.04, type: 'bandpass', freq: 1500 * r, q: 1.2, gain: 0.03 * v, out });
          break;
      }
    } catch { /* still */ }
  }

  breakPackage(position = null) {
    try {
      if (!this._canPlay() || !this._claimVoice(1.2)) return;
      const spatial = this._spatial(position, 1.2);
      const out = spatial.out;
      const t = this.ctx.currentTime;
      const r = 0.9 + Math.random() * 0.2;
      this._noiseBurst({ time: t, dur: 0.07, type: 'bandpass', freq: 1450 * r, freqEnd: 900, q: 1.1, gain: 0.14, out });
      this._noiseBurst({ time: t + 0.05, dur: 0.12, type: 'lowpass', freq: 720 * r, q: 0.7, gain: 0.14, out });
      this._noiseBurst({ time: t + 0.11, dur: 0.055, type: 'bandpass', freq: 1950 * r, q: 1.4, gain: 0.09, out });
      this._noiseBurst({ time: t + 0.16, dur: 0.17, type: 'lowpass', freq: 480 * r, q: 0.8, gain: 0.12, out });
      this._tone({ time: t + 0.06, freq: 100 * r, freqEnd: 48, type: 'sine', dur: 0.16, gain: 0.09, out });
      this._noiseBurst({ time: t + 0.24, dur: 0.045, type: 'bandpass', freq: 2400 * r, q: 2, gain: 0.05, out });
    } catch { /* still */ }
  }

  // -------------------------------------------------------------- Jingles / Events

  orderComplete() {
    try {
      if (!this._canPlay() || !this._claimVoice(2.4)) return;
      const t = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        this._tone({ time: t + i * 0.115, freq: f, type: 'triangle', dur: 0.34, gain: 0.095 });
        this._tone({ time: t + i * 0.115, freq: f * 0.5, type: 'sine', dur: 0.3, gain: 0.035 });
      });
      for (const f of [523.25, 659.25, 783.99, 1046.5, 1567.98]) {
        this._tone({ time: t + 0.48, freq: f, type: 'triangle', dur: 1.25, gain: f > 1200 ? 0.022 : 0.05, attack: 0.03 });
      }
    } catch { /* still */ }
  }

  orderFailed() {
    try {
      if (!this._canPlay() || !this._claimVoice(1.8)) return;
      const t = this.ctx.currentTime;
      const notes = [392, 329.63, 261.63];
      notes.forEach((f, i) => {
        this._tone({ time: t + i * 0.16, freq: f, type: 'triangle', dur: 0.4, gain: 0.075 });
        this._tone({ time: t + i * 0.16, freq: f * 0.5, type: 'sine', dur: 0.4, gain: 0.04 });
      });
      this._tone({ time: t + 0.48, freq: 130.81, type: 'sine', dur: 0.7, gain: 0.055 });
    } catch { /* still */ }
  }

  eventAlert(type = '') {
    try {
      if (!this._canPlay() || !this._claimVoice(1.7)) return;
      const bases = {
        power_outage: 294, conveyor_fault: 247, slippery_floor: 440, fallen_racks: 196,
        big_delivery: 523, elevator_outage: 330, misrouted_packages: 392,
      };
      const base = bases[type] || 420;
      const t = this.ctx.currentTime;
      const seq = [base, base * 0.75, base, base * 0.75];
      seq.forEach((f, i) => {
        const time = t + i * 0.17;
        this._tone({ time, freq: f, type: 'sine', dur: 0.16, gain: 0.07 });
        this._tone({ time, freq: f * 2, type: 'triangle', dur: 0.1, gain: 0.016 });
      });
      this._tone({ time: t, freq: 78, type: 'sine', dur: 0.35, gain: 0.065 });
    } catch { /* still */ }
  }

  // ------------------------------------------------------------------- Motoren

  setEngine(id, opts = {}) {
    try {
      if (!this._canPlay()) return;
      const key = String(id);
      const o = opts && typeof opts === 'object' ? opts : {};
      const active = o.active !== false;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      let e = this._engines.get(key);

      if (!active) {
        if (!e) return;
        if (!e.fading) {
          e.fading = true;
          try { e.mix.gain.setTargetAtTime(0, now, 0.18); } catch { /* egal */ }
          const pending = this._engineTimers.get(key);
          if (pending) clearTimeout(pending);
          const timer = setTimeout(() => {
            this._engineTimers.delete(key);
            this._removeEngine(key);
          }, 1600);
          this._engineTimers.set(key, timer);
        }
        return;
      }

      if (!e) {
        const typeMap = {
          palletjack: 'palletjack', sweeper: 'electric', evan: 'electric', forklift: 'forklift', reach_stacker: 'forklift',
          wheel_loader: 'forklift', excavator: 'forklift', van: 'van', truck: 'heavy', trailer: 'heavy',
          container_truck: 'heavy', tow_truck: 'heavy', mobile_crane: 'crane', harborcrane: 'crane',
        };
        const type = typeMap[o.type] || 'forklift';
        e = this._createEngine(key, type);
        this._engines.set(key, e);
      }
      // Geplante Entfernung abbrechen, falls das Fahrzeug wieder aktiv wird.
      const pending = this._engineTimers.get(key);
      if (pending) { clearTimeout(pending); this._engineTimers.delete(key); }
      e.fading = false;

      // Parameter nicht bei jedem Frame neu planen (18 Hz genügt).
      if (now - e.lastUpdate < 0.055) return;
      e.lastUpdate = now;

      const speed = clamp(o.speedNorm, 0, 1.5, 0);
      const throttle = clamp(o.throttle, -1, 1, 0);
      const pos = normalizePosition(o.position) || { x: this._listener.px, y: this._listener.py, z: this._listener.pz };
      const yaw = Number.isFinite(o.yaw) ? o.yaw : 0;
      this._updateEngineSpatial(e, pos, yaw);
      this._updateEngineTone(e, speed, throttle);
    } catch { /* still */ }
  }

  _createEngine(id, type) {
    const ctx = this.ctx;
    const mix = ctx.createGain();
    mix.gain.value = 0;

    const panner = ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3;
    panner.maxDistance = 45;
    panner.rolloffFactor = 1.15;
    mix.connect(panner);
    panner.connect(this._sfxGain);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = (type === 'palletjack' || type === 'electric') ? 1100 : (type === 'van' ? 400 : type === 'crane' ? 520 : type === 'heavy' ? 220 : 300);
    filter.Q.value = 0.7;

    const oscs = [];
    const addOsc = (wave, freq, gainValue, mult) => {
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = gainValue;
      osc.connect(gain); gain.connect(filter);
      try { osc.start(); } catch { /* egal */ }
      oscs.push({ osc, gain, mult, wave });
    };

    if (type === 'palletjack' || type === 'electric') {
      addOsc('sine', 200, 0.65, 1);
      addOsc('triangle', 401, 0.2, 2);
    } else if (type === 'van') {
      addOsc('sawtooth', 48, 0.5, 1);
      addOsc('sine', 96, 0.28, 2);
      addOsc('triangle', 144, 0.1, 3);
    } else if (type === 'heavy') {
      addOsc('sawtooth', 30, 0.6, 1);
      addOsc('triangle', 60, 0.3, 2);
      addOsc('sawtooth', 90, 0.12, 3);
    } else if (type === 'crane') {
      addOsc('sawtooth', 42, 0.4, 1);
      addOsc('sine', 126, 0.22, 3);
      addOsc('triangle', 84, 0.18, 2);
    } else {
      addOsc('sawtooth', 40, 0.55, 1);
      addOsc('triangle', 80, 0.24, 2);
    }
    filter.connect(mix);

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this._noise;
    noiseSrc.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = (type === 'palletjack' || type === 'electric') ? 950 : (type === 'van' ? 240 : type === 'heavy' ? 130 : type === 'crane' ? 320 : 180);
    noiseFilter.Q.value = 0.7;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;
    noiseSrc.connect(noiseFilter); noiseFilter.connect(noiseGain); noiseGain.connect(mix);
    try { noiseSrc.start(); } catch { /* egal */ }

    return {
      id, type, mix, panner, filter, oscs, noiseSrc, noiseFilter, noiseGain,
      lastUpdate: 0, fading: false,
    };
  }

  _updateEngineSpatial(e, pos, yaw) {
    this._setPannerPosition(e.panner, pos);
    try {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      if (e.panner.orientationX) {
        e.panner.orientationX.value = fx;
        e.panner.orientationY.value = 0;
        e.panner.orientationZ.value = fz;
      } else if (typeof e.panner.setOrientation === 'function') {
        e.panner.setOrientation(fx, 0, fz);
      }
    } catch { /* egal */ }
  }

  _updateEngineTone(e, speed, throttle) {
    const now = this.ctx.currentTime;
    const absT = Math.abs(throttle);
    const setFreq = (i, value) => {
      const o = e.oscs[i];
      if (o) { try { o.osc.frequency.setTargetAtTime(value, now, 0.07); } catch { /* egal */ } }
    };
    const eType = e.type === 'electric' ? 'palletjack' : e.type;
    let mixTarget;
    if (eType === 'palletjack') {
      const base = 190 + speed * (e.type === 'electric' ? 220 : 265) + absT * 70;
      setFreq(0, base); setFreq(1, base * 2.01);
      try { e.filter.frequency.setTargetAtTime(850 + speed * 950, now, 0.1); } catch { /* egal */ }
      mixTarget = 0.028 + speed * 0.075 + absT * 0.035;
      try { e.noiseGain.gain.setTargetAtTime(0.012 + speed * 0.022 + absT * 0.012, now, 0.08); } catch { /* egal */ }
    } else if (eType === 'van') {
      const base = 44 + speed * 68 + absT * 20;
      setFreq(0, base); setFreq(1, base * 2); setFreq(2, base * 3);
      try { e.filter.frequency.setTargetAtTime(310 + speed * 540 + absT * 140, now, 0.1); } catch { /* egal */ }
      mixTarget = 0.05 + speed * 0.07 + absT * 0.045;
      try { e.noiseGain.gain.setTargetAtTime(0.03 + absT * 0.03 + speed * 0.02, now, 0.08); } catch { /* egal */ }
    } else if (eType === 'heavy') {
      const base = 26 + speed * 46 + absT * 13;
      setFreq(0, base); setFreq(1, base * 2); setFreq(2, base * 3);
      try { e.filter.frequency.setTargetAtTime(190 + speed * 320 + absT * 90, now, 0.12); } catch { /* egal */ }
      mixTarget = 0.075 + speed * 0.09 + absT * 0.07;
      try { e.noiseGain.gain.setTargetAtTime(0.045 + absT * 0.045 + speed * 0.025, now, 0.08); } catch { /* egal */ }
    } else if (eType === 'crane') {
      const base = 40 + speed * 38 + absT * 34;
      setFreq(0, base); setFreq(1, base * 2); setFreq(2, base * 3);
      try { e.filter.frequency.setTargetAtTime(390 + speed * 420 + absT * 260, now, 0.1); } catch { /* egal */ }
      mixTarget = 0.05 + speed * 0.05 + absT * 0.085;
      try { e.noiseGain.gain.setTargetAtTime(0.03 + absT * 0.045 + speed * 0.015, now, 0.08); } catch { /* egal */ }
    } else {
      const base = 36 + speed * 52 + absT * 14;
      setFreq(0, base); setFreq(1, base * 2);
      try { e.filter.frequency.setTargetAtTime(230 + speed * 340 + absT * 85, now, 0.1); } catch { /* egal */ }
      mixTarget = 0.055 + speed * 0.08 + absT * 0.055;
      try { e.noiseGain.gain.setTargetAtTime(0.035 + absT * 0.035 + speed * 0.018, now, 0.08); } catch { /* egal */ }
    }
    try { e.mix.gain.setTargetAtTime(mixTarget, now, 0.08); } catch { /* egal */ }
  }

  _removeEngine(id) {
    const e = this._engines.get(id);
    if (!e) return;
    this._engines.delete(id);
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      try { e.mix.gain.cancelScheduledValues(now); } catch { /* egal */ }
      try { e.mix.gain.setTargetAtTime(0, now, 0.05); } catch { /* egal */ }
      for (const o of e.oscs) { try { o.osc.stop(now + 0.35); } catch { /* egal */ } }
      try { e.noiseSrc.stop(now + 0.35); } catch { /* egal */ }
    } catch { /* egal */ }
    const nodes = [e.mix, e.panner, e.filter, e.noiseSrc, e.noiseFilter, e.noiseGain];
    for (const o of e.oscs) nodes.push(o.osc, o.gain);
    this._trackTimeout(() => {
      for (const n of nodes) { try { n.disconnect(); } catch { /* egal */ } }
    }, 480);
  }

  _musicNote(freq, t, dur, wave, vol, dest) {
    const ctx = this.ctx; if (!ctx) return;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = wave; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(dest);
    try { o.start(t); o.stop(t + dur + 0.04); } catch { /* egal */ }
  }

  startMenuMusic() {
    if (!this._canPlay() || this._music) return;
    try {
      const ctx = this.ctx;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this._masterGain);
      try { g.gain.setTargetAtTime(0.17, ctx.currentTime, 0.5); } catch { /* egal */ }
      const chords = [[220, 277.18, 329.63], [196, 246.94, 293.66], [174.61, 220, 261.63], [164.81, 207.65, 246.94]];
      const bass = [110, 98, 87.31, 82.41];
      const m = { g, step: 0, timer: null };
      this._music = m;
      const playStep = () => {
        if (this._music !== m || !this.ctx) return;
        const t = ctx.currentTime + 0.06;
        const bar = Math.floor(m.step / 16) % 4;
        const ch = chords[bar];
        if (m.step % 4 === 0) this._musicNote(bass[bar], t, 0.55, 'triangle', 0.2, g);
        const arp = [0, 1, 2, 1, 0, 2, 1, 2];
        const n = ch[arp[m.step % 8]];
        this._musicNote(n, t, 0.26, 'sine', 0.12, g);
        if (m.step % 4 === 2) this._musicNote(n * 2, t + 0.04, 0.2, 'triangle', 0.05, g);
        if (m.step % 8 === 4) this._musicNote(ch[2] * 0.5, t, 0.5, 'sine', 0.08, g);
        m.step++;
      };
      playStep();
      m.timer = setInterval(playStep, 155);
      this._timers.add(m.timer);
    } catch { /* egal */ }
  }

  stopMenuMusic() {
    const m = this._music; if (!m) return;
    this._music = null;
    try { clearInterval(m.timer); } catch { /* egal */ }
    this._timers.delete(m.timer);
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      m.g.gain.setTargetAtTime(0, now, 0.25);
    } catch { /* egal */ }
    this._trackTimeout(() => { try { m.g.disconnect(); } catch { /* egal */ } }, 900);
  }

  stopAllEngines() {
    try {
      for (const t of this._engineTimers.values()) clearTimeout(t);
      this._engineTimers.clear();
      for (const id of Array.from(this._engines.keys())) this._removeEngine(id);
    } catch { /* still */ }
  }
}

// Jede öffentliche Methode zusätzlich absichern: Audio darf das Spiel nie stören.
const PUBLIC_METHODS = [
  'init', 'resume', 'dispose', 'setVolumes', 'setListenerFromCamera', 'setAmbient',
  'ui', 'footstep', 'jump', 'land', 'grab', 'drop', 'throwWhoosh', 'shove', 'ragdoll',
  'elevatorDing', 'chatPop', 'impact', 'breakPackage', 'orderComplete', 'orderFailed',
  'eventAlert', 'setEngine', 'stopAllEngines', 'startMenuMusic', 'stopMenuMusic',
];
for (const name of PUBLIC_METHODS) {
  const original = GameAudio.prototype[name];
  GameAudio.prototype[name] = function safeAudioCall(...args) {
    try { return original.apply(this, args); } catch { return undefined; }
  };
}
