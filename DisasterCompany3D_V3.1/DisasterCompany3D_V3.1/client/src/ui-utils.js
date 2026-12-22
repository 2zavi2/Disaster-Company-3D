// Disaster Company 3D – kleine UI-Hilfsfunktionen.
import { getDevice, resolveGraphicsSettings } from './performance.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function fmtMoney(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  return `${v.toLocaleString('de-DE')} €`;
}

export function fmtNumber(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('de-DE');
}

export function fmtTime(totalSeconds) {
  const s = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m >= 60) { const h = Math.floor(m / 60); return `${h}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}`; }
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function fmtDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (s < 60) return `${s} Sek.`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} Min.`;
  const h = Math.floor(m / 60);
  return `${h} Std. ${m % 60} Min.`;
}

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function keyLabel(code) {
  const map = {
    Mouse0: 'Linke Maus', Mouse1: 'Mittlere Maus', Mouse2: 'Rechte Maus',
    Space: 'Leertaste', ShiftLeft: 'Linke Umschalt', ShiftRight: 'Rechte Umschalt',
    ControlLeft: 'Linke Strg', ControlRight: 'Rechte Strg', AltLeft: 'Linke Alt', AltRight: 'Rechte Alt',
    Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', Backspace: 'Rücktaste', CapsLock: 'Feststelltaste',
    ArrowUp: 'Pfeil ↑', ArrowDown: 'Pfeil ↓', ArrowLeft: 'Pfeil ←', ArrowRight: 'Pfeil →',
  };
  if (!code) return '—';
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function isMobileDevice() {
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|Tablet/i.test(ua);
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return touch && (uaMobile || (coarse && Math.min(window.innerWidth, window.innerHeight) <= 900));
}

/** Löst die Qualitätseinstellung (auto|low|medium|high) in eine Stufe auf. */
export function resolveQuality(graphics) {
  const q = graphics?.quality || 'auto';
  if (q === 'low' || q === 'medium' || q === 'high') return q;
  const mobile = isMobileDevice();
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (mobile) return cores >= 6 && mem >= 4 ? 'medium' : 'low';
  if (cores <= 2 || mem <= 2) return 'medium';
  const touchMac = /Macintosh/.test(navigator.userAgent || '') && (navigator.maxTouchPoints || 0) > 1;
  if (touchMac && window.innerWidth < 1200) return 'medium';
  return 'high';
}

/** Löst Grafikprofil + Geräteerkennung in konkrete Renderwerte auf (V3.0). */
export function graphicsFor(profile, measured = null) {
  const g = profile?.graphics || {};
  return resolveGraphicsSettings(g, getDevice(), measured);
}

let toastId = 0;
export function toast(text, level = 'info', ms = 3400) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${level}`;
  el.dataset.id = String(++toastId);
  el.setAttribute('role', 'status');
  el.textContent = String(text);
  root.appendChild(el);
  while (root.children.length > 5) root.removeChild(root.firstElementChild);
  setTimeout(() => {
    el.classList.add('toast-out');
    setTimeout(() => el.remove(), 320);
  }, Math.max(1200, ms));
}

export function setBusy(btn, busy, text = null) {
  if (!btn) return;
  if (busy) {
    btn.dataset.oldText = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (text) btn.textContent = text;
  } else {
    btn.disabled = false;
    btn.classList.remove('is-busy');
    if (btn.dataset.oldText !== undefined) { btn.innerHTML = btn.dataset.oldText; delete btn.dataset.oldText; }
  }
}

export function inviteLink(code) {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  url.hash = '';
  return url.toString();
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* Fallback */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    return true;
  } catch { return false; }
}
