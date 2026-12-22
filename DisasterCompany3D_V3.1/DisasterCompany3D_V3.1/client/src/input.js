// Disaster Company 3D – Eingaben: Tastatur/Maus, Gamepad und Touch-Steuerung.
import { DEFAULT_CONTROLS, sanitizeControls } from '../../shared/catalog.js';

export function detectMobile() {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|Tablet/i.test(ua);
  const small = Math.min(window.innerWidth, window.innerHeight) <= 820 && touch;
  return (uaMobile && touch) || (small && matchMedia('(pointer: coarse)').matches);
}

const MOUSE_CODES = ['Mouse0', 'Mouse1', 'Mouse2'];
// Eingabetypen, die keine Textfelder sind: P/Esc/andere Tasten müssen danach weiter funktionieren.
const NON_TEXT_INPUT_TYPES = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file']);
// Die Touch-Buttons im HTML heißen historisch forkUp/forkDown/tilt; intern gelten die Aktionsnamen.
const TOUCH_ACTION_ALIASES = Object.freeze({ forkUp: 'vehicleUp', forkDown: 'vehicleDown', tilt: 'vehicleTilt' });

export class InputManager {
  constructor(canvas, controls = DEFAULT_CONTROLS) {
    this.canvas = canvas;
    this.controls = sanitizeControls(controls);
    this.enabled = false;
    this.keysDown = new Set();
    this.mouseDown = new Set();
    this.prevDown = {};
    this.pressedQueue = new Set();
    // Tastendrücke werden beim Keydown gepuffert, damit auch sehr kurze Tipps zwischen zwei Frames ankommen.
    this.pendingKeys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.yaw = 0;
    this.pitch = 0.12;
    this.lastLookAt = 0;
    this.sensitivity = this.controls.sensitivity;
    this.invertY = !!this.controls.invertY;
    this.invertX = !!this.controls.invertX;
    this.gamepadDeadzone = Number.isFinite(this.controls.gamepadDeadzone) ? this.controls.gamepadDeadzone : 0.16;
    this.gamepadActive = false;
    this.gamepadName = '';
    this.touchHeld = new Set();
    this.touchPrev = new Set();
    this.touchPressed = new Set();
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchLookDX = 0;
    this.touchLookDY = 0;
    this.sprintToggle = false;
    this.joystickPointer = null;
    this.cameraPointer = null;
    this.cameraLast = { x: 0, y: 0 };
    this._bindKeyboard();
    this._bindMouse();
    this._bindTouch();
  }

  setControls(controls) {
    this.controls = sanitizeControls(controls);
    this.sensitivity = this.controls.sensitivity;
    this.invertY = !!this.controls.invertY;
    this.invertX = !!this.controls.invertX;
    this.gamepadDeadzone = Number.isFinite(this.controls.gamepadDeadzone) ? this.controls.gamepadDeadzone : 0.16;
  }

  setEnabled(on) {
    this.enabled = !!on;
    this.pressedQueue.clear();
    this.pendingKeys.clear();
    if (!on) {
      this.keysDown.clear(); this.mouseDown.clear(); this.touchHeld.clear(); this.touchMoveX = 0; this.touchMoveZ = 0;
      this.touchPressed.clear();
      this.sprintToggle = false;
      this.releasePointerLock();
      document.querySelectorAll('[data-touch-action].toggled').forEach((b) => b.classList.remove('toggled'));
    } else {
      this.prevDown = {};
    }
  }

  /** Regler und Auswahlfelder, die Pfeiltasten selbst auswerten (Foto-Regler, Filter-Auswahl). */
  isFormNavigation() {
    const el = document.activeElement;
    if (!el) return false;
    if (el.tagName === 'SELECT') return true;
    return el.tagName === 'INPUT' && String(el.type || 'text').toLowerCase() === 'range';
  }

  isTyping() {
    const el = document.activeElement;
    if (!el) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      // Regler, Schalter und Buttons sind keine Textfelder (z. B. Foto-Modus: P/Esc nach Reglerbedienung).
      const type = String(el.type || 'text').toLowerCase();
      return !NON_TEXT_INPUT_TYPES.has(type);
    }
    return false;
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (this.isTyping()) return;
      // Auf Reglern/Auswahlfeldern (z. B. Foto-Modus) bedienen Pfeiltasten das Bedienelement, nicht die Kamera.
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.enabled && !this.isFormNavigation()) e.preventDefault();
      if (e.repeat) return;
      this.keysDown.add(e.code);
      this.pendingKeys.add(e.code);
      if (e.code === 'Escape' && this.enabled) {
        // Escape wird immer als Pause erkannt, auch wenn es nicht mehr auf "pause" liegt.
        this.pressedQueue.add('pause');
      }
    });
    window.addEventListener('keyup', (e) => { this.keysDown.delete(e.code); });
    window.addEventListener('blur', () => {
      this.keysDown.clear(); this.mouseDown.clear(); this.touchHeld.clear(); this.touchMoveX = 0; this.touchMoveZ = 0;
      this.pendingKeys.clear();
    });
  }

  _bindMouse() {
    window.addEventListener('mousedown', (e) => {
      if (this.isTyping()) return;
      if (this.enabled && (e.target === this.canvas || document.pointerLockElement === this.canvas || this.canvas.contains(e.target))) {
        this.mouseDown.add(`Mouse${e.button}`);
        if (e.button === 1) e.preventDefault();
      }
    });
    window.addEventListener('mouseup', (e) => { this.mouseDown.delete(`Mouse${e.button}`); });
    window.addEventListener('contextmenu', (e) => { if (this.enabled && (e.target === this.canvas || document.pointerLockElement === this.canvas)) e.preventDefault(); });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.canvas) {
        this.lookDX += e.movementX || 0;
        this.lookDY += e.movementY || 0;
      }
    });
    this.canvas.addEventListener('mousedown', () => {
      if (!this.enabled) return;
      if (!document.pointerLockElement && this.canvas.requestPointerLock) {
        try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* egal */ }
      }
    });
  }

  requestPointerLock() {
    if (this.isTouchDevice()) return;
    if (this.canvas.requestPointerLock && document.pointerLockElement !== this.canvas) {
      try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* egal */ }
    }
  }

  releasePointerLock() {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch { /* egal */ }
    }
  }

  isTouchDevice() {
    return document.body.classList.contains('is-mobile') || detectMobile();
  }

  // ------------------------------------------------------------ Touch-Bedienung

  _bindTouch() {
    // Joystick (rechter Steuerknüppel)
    const stick = document.getElementById('joystick-move');
    const knob = document.getElementById('joystick-knob');
    if (stick && knob) {
      const R = 52;
      const updateStick = (e) => {
        const rect = stick.getBoundingClientRect();
        const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
        let dx = e.clientX - cx, dy = e.clientY - cy;
        const len = Math.hypot(dx, dy);
        if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.touchMoveX = dx / R;
        this.touchMoveZ = -dy / R;
      };
      stick.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.joystickPointer = e.pointerId;
        try { stick.setPointerCapture(e.pointerId); } catch { /* egal */ }
        updateStick(e);
      });
      stick.addEventListener('pointermove', (e) => {
        if (this.joystickPointer !== e.pointerId) return;
        e.preventDefault(); e.stopPropagation();
        updateStick(e);
      });
      const endStick = (e) => {
        if (this.joystickPointer !== e.pointerId) return;
        this.joystickPointer = null;
        this.touchMoveX = 0; this.touchMoveZ = 0;
        knob.style.transform = 'translate(0px, 0px)';
      };
      stick.addEventListener('pointerup', endStick);
      stick.addEventListener('pointercancel', endStick);
    }

    // Kontextbuttons & Aktionsknöpfe
    document.querySelectorAll('[data-touch-action]').forEach((btn) => {
      const action = TOUCH_ACTION_ALIASES[btn.dataset.touchAction] || btn.dataset.touchAction;
      const down = (e) => {
        e.preventDefault(); e.stopPropagation();
        btn.classList.add('active');
        if (action === 'sprint') {
          this.sprintToggle = !this.sprintToggle;
          if (this.sprintToggle) this.touchHeld.add('sprint'); else this.touchHeld.delete('sprint');
          btn.classList.toggle('toggled', this.sprintToggle);
          return;
        }
        if (!this.touchHeld.has(action)) this.touchPressed.add(action);
        this.touchHeld.add(action);
        try { btn.setPointerCapture(e.pointerId); } catch { /* egal */ }
      };
      const up = (e) => {
        e.preventDefault(); e.stopPropagation();
        btn.classList.remove('active');
        if (action !== 'sprint') this.touchHeld.delete(action);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // Kamera per Fingerziehen auf der Spielfläche
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || !this.enabled) return;
      if (e.target !== this.canvas) return;
      this.cameraPointer = e.pointerId;
      this.cameraLast = { x: e.clientX, y: e.clientY };
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch' || this.cameraPointer !== e.pointerId) return;
      const dx = e.clientX - this.cameraLast.x, dy = e.clientY - this.cameraLast.y;
      this.cameraLast = { x: e.clientX, y: e.clientY };
      this.touchLookDX += dx * 2.2;
      this.touchLookDY += dy * 2.2;
    });
    const endCam = (e) => { if (this.cameraPointer === e.pointerId) this.cameraPointer = null; };
    this.canvas.addEventListener('pointerup', endCam);
    this.canvas.addEventListener('pointercancel', endCam);
  }

  // ------------------------------------------------------------ Gamepad

  _pollGamepad() {
    this.gamepadActive = false;
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) return null;
    this.gamepadActive = true;
    this.gamepadName = gp.id || 'Gamepad';
    return gp;
  }

  // ------------------------------------------------------------ Frame-Auswertung

  _down(action) {
    const code = this.controls[action];
    const key = code ? this.keysDown.has(code) : false;
    const mouse = code && MOUSE_CODES.includes(code) ? this.mouseDown.has(code) : false;
    const touch = this.touchHeld.has(action);
    const gp = this.gpState?.[action] || false;
    return key || mouse || touch || gp;
  }

  /**
   * Einmal pro Frame aufrufen. Liefert den Eingabezustand und aktualisiert die Kamera.
   * Rückgabe: { moveX, moveZ, sprint, jump, throttle, steer, brake, forkUp, forkDown, tilt, ... }
   */
  update(dt) {
    const pad = this._pollGamepad();
    const gpState = {
      forward: false, back: false, left: false, right: false, jump: false, sprint: false, grab: false, throw: false,
      interact: false, drop: false, vehicle: false, shove: false, rotate: false, vehicleUp: false, vehicleDown: false,
      vehicleTilt: false, brake: false,
    };
    let gpMoveX = 0, gpMoveZ = 0, gpLookX = 0, gpLookY = 0;
    const dead = Math.min(0.35, Math.max(0.04, this.gamepadDeadzone || 0.16));
    const dz = (v) => (Math.abs(v) < dead ? 0 : (v - Math.sign(v) * dead) / (1 - dead));
    if (pad && this.enabled && !this.isTyping()) {
      gpMoveX = dz(pad.axes[0] || 0);
      gpMoveZ = -dz(pad.axes[1] || 0);
      gpLookX = dz(pad.axes[2] || 0);
      gpLookY = dz(pad.axes[3] || 0);
      const b = (i) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.4));
      // Standardbelegung (Xbox-Namen): A=0, B=1, X=2, Y=3, LB=4, RB=5, LT=6, RT=7, Back=8, Start=9, LS=10, D-Pad hoch=12, runter=13
      gpState.jump = b(0); gpState.sprint = b(1); gpState.interact = b(2); gpState.vehicle = b(3);
      gpState.rotate = b(4); gpState.vehicleTilt = b(5); gpState.throw = b(6); gpState.grab = b(7);
      gpState.drop = b(8); gpState.shove = b(10);
      gpState.vehicleUp = b(12); gpState.vehicleDown = b(13);
      gpState.brake = b(0);
    }
    this.gpState = gpState;

    // Kamera: Maus, Touch, Gamepad und Pfeiltasten
    let dx = this.lookDX + this.touchLookDX;
    let dy = this.lookDY + this.touchLookDY;
    this.lookDX = 0; this.lookDY = 0; this.touchLookDX = 0; this.touchLookDY = 0;
    const sens = 0.0022 * (this.sensitivity || 1);
    const invX = this.invertX ? -1 : 1;
    let yawDelta = (dx * sens + gpLookX * 2.6 * dt) * invX;
    let pitchDelta = dy * sens * (this.invertY ? -1 : 1) + gpLookY * 1.8 * dt * (this.invertY ? -1 : 1);
    if (!this.isTyping() && !this.isFormNavigation()) {
      if (this.keysDown.has('ArrowLeft')) yawDelta += 1.9 * dt;
      if (this.keysDown.has('ArrowRight')) yawDelta -= 1.9 * dt;
      if (this.keysDown.has('ArrowUp')) pitchDelta -= 1.4 * dt;
      if (this.keysDown.has('ArrowDown')) pitchDelta += 1.4 * dt;
    }
    if (this.enabled) {
      if (Math.abs(yawDelta) + Math.abs(pitchDelta) > 0.0002) this.lastLookAt = performance.now();
      this.yaw -= yawDelta;
      this.pitch = Math.max(-1.15, Math.min(1.25, this.pitch + pitchDelta));
    }

    // Aktionen mit Flankenerkennung
    const actions = ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'interact', 'grab', 'throw', 'rotate', 'drop',
      'vehicle', 'shove', 'chat', 'scoreboard', 'pause', 'vehicleUp', 'vehicleDown', 'vehicleTilt', 'cameraView', 'sabotageMenu', 'fotoMode'];
    // Nur echte Tastendrücke (Flanken) landen in der Warteschlange – nicht gehaltene Bewegungs-/Fahrzeugtasten.
    const pressActions = ['jump', 'interact', 'grab', 'throw', 'rotate', 'drop', 'vehicle', 'shove', 'chat', 'scoreboard', 'pause', 'cameraView', 'sabotageMenu', 'fotoMode'];
    const nowDown = {};
    for (const a of actions) nowDown[a] = this.enabled && this._down(a);
    for (const a of pressActions) {
      if (nowDown[a] && !this.prevDown[a]) this.pressedQueue.add(a);
      const code = this.controls[a];
      // Gepufferte Tastendrücke (auch wenn die Taste vor dem nächsten Frame wieder losgelassen wurde).
      if (code && this.enabled && this.pendingKeys.has(code)) this.pressedQueue.add(a);
    }
    this.pendingKeys.clear();
    for (const a of this.touchPressed) this.pressedQueue.add(a);
    this.touchPressed.clear();
    // Gamepad-Shortcuts: Start = Pause, Back + Start = Scoreboard (Back allein legt ab)
    if (pad && this.enabled) {
      const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
      if (b(9) && b(8)) { if (!this.prevPadStart) this.pressedQueue.add('scoreboard'); }
      else if (b(9) && !this.prevPadStart) this.pressedQueue.add('pause');
      this.prevPadStart = b(9);
    }
    this.prevDown = nowDown;

    const kx = (nowDown.right ? 1 : 0) - (nowDown.left ? 1 : 0);
    const kz = (nowDown.forward ? 1 : 0) - (nowDown.back ? 1 : 0);
    const moveX = Math.max(-1, Math.min(1, kx + gpMoveX + this.touchMoveX));
    const moveZ = Math.max(-1, Math.min(1, kz + gpMoveZ + this.touchMoveZ));
    const len = Math.hypot(moveX, moveZ);
    const nx = len > 1 ? moveX / len : moveX;
    const nz = len > 1 ? moveZ / len : moveZ;

    return {
      moveX: nx, moveZ: nz,
      jump: nowDown.jump, sprint: nowDown.sprint, forward: nowDown.forward, back: nowDown.back,
      left: nowDown.left, right: nowDown.right,
      throttle: kz + gpMoveZ, steer: kx + gpMoveX, brake: nowDown.jump,
      forkUp: nowDown.vehicleUp, forkDown: nowDown.vehicleDown, tilt: nowDown.vehicleTilt,
      pointerLocked: document.pointerLockElement === this.canvas,
      gamepad: this.gamepadActive,
    };
  }

  wasPressed(action) {
    if (!this.pressedQueue.has(action)) return false;
    this.pressedQueue.delete(action);
    return true;
  }

  peekPressed(action) {
    return this.pressedQueue.has(action);
  }

  clearPressed() { this.pressedQueue.clear(); }
}
