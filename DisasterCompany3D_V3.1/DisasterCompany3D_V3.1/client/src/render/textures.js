// Disaster Company 3D – prozedurale Texturen (100 % original, keine externen Assets).
// Alle Texturen werden einmalig erzeugt und als Singleton geteilt.

import * as THREE from 'three';

let cachedTextures = null;

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h, draw) {
  let canvas;
  if (typeof document !== 'undefined' && document.createElement) {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
  } else if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(w, h);
  } else {
    // Minimaler Fallback für Tests ohne DOM (Texturen werden im Browser gerendert).
    return null;
  }
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  return canvas;
}

function canvasTexture(canvas, { repeatX = 1, repeatY = 1, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function speckle(ctx, w, h, rng, count, colors, minR = 0.5, maxR = 2.2) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    const r = minR + rng() * (maxR - minR);
    const x = rng() * w;
    const y = rng() * h;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + rng() * 0.8), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCardboard(ctx, w, h) {
  const rng = makeRng(101);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#c2915c');
  g.addColorStop(0.5, '#b88650');
  g.addColorStop(1, '#a97845');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Wellpappe-Fasern
  for (let i = 0; i < 420; i++) {
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(90,58,28,0.10)' : 'rgba(245,214,164,0.10)';
    ctx.lineWidth = 1;
    const x = rng() * w, y = rng() * h, l = 4 + rng() * 16;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + l, y + (rng() - 0.5) * 3);
    ctx.stroke();
  }
  // Feine Wellenlinien
  ctx.strokeStyle = 'rgba(80,50,22,0.05)';
  for (let y = 0; y < h; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  // Kanten abgedunkelt
  const edge = ctx.createLinearGradient(0, 0, 0, 40);
  edge.addColorStop(0, 'rgba(60,35,15,0.28)');
  edge.addColorStop(1, 'rgba(60,35,15,0)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, 40);
  ctx.save();
  ctx.translate(0, h);
  ctx.scale(1, -1);
  ctx.fillRect(0, 0, w, 34);
  ctx.restore();
  // Packband in der Mitte (längs)
  ctx.fillStyle = 'rgba(214,188,132,0.92)';
  ctx.fillRect(w * 0.44, 0, w * 0.12, h);
  ctx.fillStyle = 'rgba(255,238,190,0.35)';
  ctx.fillRect(w * 0.455, 0, w * 0.025, h);
  ctx.fillStyle = 'rgba(95,65,30,0.25)';
  ctx.fillRect(w * 0.44, 0, 2, h);
  ctx.fillRect(w * 0.56 - 2, 0, 2, h);
  // Versandetikett
  const lx = w * 0.62, ly = h * 0.58, lw = w * 0.27, lh = h * 0.26;
  ctx.save();
  ctx.translate(lx + lw / 2, ly + lh / 2);
  ctx.rotate(-0.06);
  ctx.fillStyle = '#f6f3ea';
  ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
  ctx.strokeStyle = 'rgba(30,35,45,0.65)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-lw / 2, -lh / 2, lw, lh);
  ctx.fillStyle = '#27303c';
  ctx.fillRect(-lw / 2 + 5, -lh / 2 + 6, lw * 0.45, 5);
  ctx.fillStyle = '#d6493d';
  ctx.fillRect(-lw / 2 + 5, -lh / 2 + 15, lw * 0.3, 4);
  // Barcode
  ctx.fillStyle = '#1f2933';
  let bx = -lw / 2 + 5;
  for (let i = 0; i < 16; i++) {
    const bw = 1 + Math.floor(rng() * 2.4);
    ctx.fillRect(bx, 2, bw, lh * 0.36);
    bx += bw + 2;
    if (bx > lw / 2 - 6) break;
  }
  ctx.strokeStyle = 'rgba(40,48,60,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-lw / 2 + 5, h * 0.0 + 12);
  ctx.lineTo(lw / 2 - 5, h * 0.0 + 12);
  ctx.stroke();
  ctx.restore();
  // Kleine Stanzmarkierung / Pfeile
  ctx.fillStyle = 'rgba(70,45,22,0.45)';
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.2);
  ctx.lineTo(w * 0.14, h * 0.34);
  ctx.lineTo(w * 0.10, h * 0.34);
  ctx.lineTo(w * 0.17, h * 0.43);
  ctx.lineTo(w * 0.24, h * 0.34);
  ctx.lineTo(w * 0.20, h * 0.34);
  ctx.lineTo(w * 0.20, h * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,45,22,0.35)';
  ctx.strokeRect(w * 0.24, h * 0.18, w * 0.12, h * 0.1);
}

function drawWood(ctx, w, h) {
  const rng = makeRng(202);
  ctx.fillStyle = '#c49a63';
  ctx.fillRect(0, 0, w, h);
  const planks = 4;
  const ph = h / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const base = 178 + Math.floor(rng() * 26);
    ctx.fillStyle = `rgb(${base + 18}, ${base - 24}, ${base - 78})`;
    ctx.fillRect(0, y0, w, ph);
    // Holzmaserung
    for (let i = 0; i < 34; i++) {
      const y = y0 + 3 + rng() * (ph - 6);
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(100,65,30,0.22)' : 'rgba(245,215,165,0.2)';
      ctx.lineWidth = 0.8 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 24) {
        ctx.lineTo(x, y + Math.sin((x + i * 13) * 0.045) * (1.2 + rng() * 1.6));
      }
      ctx.stroke();
    }
    // Astlöcher
    if (rng() > 0.3) {
      const kx = 30 + rng() * (w - 60), ky = y0 + ph * (0.3 + rng() * 0.4);
      const kg = ctx.createRadialGradient(kx, ky, 1, kx, ky, 9);
      kg.addColorStop(0, 'rgba(70,42,18,0.75)');
      kg.addColorStop(0.5, 'rgba(110,72,35,0.4)');
      kg.addColorStop(1, 'rgba(110,72,35,0)');
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 11, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fuge
    ctx.fillStyle = 'rgba(55,32,12,0.55)';
    ctx.fillRect(0, y0 + ph - 2, w, 2.5);
    ctx.fillStyle = 'rgba(255,230,185,0.18)';
    ctx.fillRect(0, y0, w, 1.5);
    // Nagelköpfe
    ctx.fillStyle = 'rgba(55,55,60,0.75)';
    for (const nx of [18, w - 18]) {
      ctx.beginPath();
      ctx.arc(nx, y0 + ph * 0.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawConcrete(ctx, w, h) {
  const rng = makeRng(303);
  ctx.fillStyle = '#8e959c';
  ctx.fillRect(0, 0, w, h);
  // Große weiche Flecken
  for (let i = 0; i < 26; i++) {
    const x = rng() * w, y = rng() * h, r = 30 + rng() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rng() > 0.5;
    g.addColorStop(0, dark ? 'rgba(70,76,84,0.20)' : 'rgba(205,212,218,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(ctx, w, h, rng, 2400, ['rgba(60,66,74,0.22)', 'rgba(210,216,222,0.20)', 'rgba(120,128,136,0.28)'], 0.5, 2.0);
  // Reifenspuren / Kratzer
  for (let i = 0; i < 14; i++) {
    ctx.strokeStyle = `rgba(45,50,56,${0.05 + rng() * 0.08})`;
    ctx.lineWidth = 2 + rng() * 5;
    ctx.beginPath();
    const x = rng() * w, y = rng() * h, l = 40 + rng() * 120, a = rng() * Math.PI;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a + 0.3) * l * 0.5, y + Math.sin(a + 0.3) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  // Fugenraster (kachelbar an den Rändern)
  ctx.strokeStyle = 'rgba(45,50,58,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  ctx.strokeStyle = 'rgba(210,215,220,0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(4.5, 4.5, w - 9, h - 9);
  // Mittige Dehnungsfuge
  ctx.strokeStyle = 'rgba(50,55,62,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 2, h);
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();
}

function drawAsphalt(ctx, w, h) {
  const rng = makeRng(404);
  ctx.fillStyle = '#3c424a';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 38; i++) {
    const x = rng() * w, y = rng() * h, r = 20 + rng() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(20,24,30,0.22)' : 'rgba(130,140,150,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  speckle(ctx, w, h, rng, 3600, ['rgba(20,23,28,0.35)', 'rgba(150,158,166,0.25)', 'rgba(90,98,106,0.35)'], 0.6, 2.4);
  // Risse
  ctx.strokeStyle = 'rgba(15,18,22,0.35)';
  for (let i = 0; i < 6; i++) {
    ctx.lineWidth = 0.8 + rng() * 1.2;
    let x = rng() * w, y = rng() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rng() - 0.5) * 45;
      y += (rng() - 0.5) * 45;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawMetal(ctx, w, h) {
  const rng = makeRng(505);
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#6f7e8e');
  g.addColorStop(0.5, '#8796a6');
  g.addColorStop(1, '#6f7e8e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Geriffelte horizontale Rippen
  for (let y = 0; y < h; y += 16) {
    ctx.fillStyle = 'rgba(225,236,246,0.30)';
    ctx.fillRect(0, y + 2, w, 3);
    ctx.fillStyle = 'rgba(22,30,40,0.34)';
    ctx.fillRect(0, y + 9, w, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(0, y + 13, w, 2);
  }
  // Plattenstöße
  ctx.fillStyle = 'rgba(20,28,38,0.35)';
  ctx.fillRect(0, 0, 2, h);
  ctx.fillRect(w - 2, 0, 2, h);
  // Nieten
  for (let y = 12; y < h; y += 48) {
    for (let x = 14; x < w; x += 60) {
      ctx.fillStyle = 'rgba(30,38,48,0.55)';
      ctx.beginPath();
      ctx.arc(x + 1, y + 1, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(225,235,245,0.5)';
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Kratzer & leichte Verschmutzung
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(230,238,246,${0.06 + rng() * 0.12})`;
    ctx.lineWidth = 0.7;
    const x = rng() * w, y = rng() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 50, y + (rng() - 0.5) * 8);
    ctx.stroke();
  }
}

function drawHazard(ctx, w, h) {
  const rng = makeRng(606);
  ctx.fillStyle = '#f2bf2a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#20242a';
  const stripe = 32;
  for (let x = -h; x < w + h; x += stripe * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripe, 0);
    ctx.lineTo(x + stripe + h, h);
    ctx.lineTo(x + h, h);
    ctx.closePath();
    ctx.fill();
  }
  // Abnutzung
  speckle(ctx, w, h, rng, 500, ['rgba(40,40,45,0.25)', 'rgba(230,225,210,0.18)'], 0.5, 2.2);
  for (let i = 0; i < 16; i++) {
    ctx.strokeStyle = 'rgba(35,35,40,0.25)';
    ctx.lineWidth = 1 + rng() * 2;
    const x = rng() * w, y = rng() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 40, y + (rng() - 0.5) * 20);
    ctx.stroke();
  }
  // Kachelbare Kanten
  ctx.strokeStyle = 'rgba(20,20,24,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, w, h);
}

function drawCorrugated(ctx, w, h) {
  const rng = makeRng(707);
  for (let x = 0; x < w; x++) {
    const t = (Math.sin((x / w) * Math.PI * 16) + 1) / 2;
    const v = 112 + Math.round(t * 62);
    ctx.fillStyle = `rgb(${v - 8}, ${v + 2}, ${v + 16})`;
    ctx.fillRect(x, 0, 1, h);
  }
  // Horizontale Plattenstöße
  for (const y of [0, h / 2, h]) {
    ctx.fillStyle = 'rgba(25,34,45,0.32)';
    ctx.fillRect(0, y - 1, w, 2);
  }
  // Bolzen
  for (let y = 8; y < h; y += 32) {
    for (let x = 10; x < w; x += 32) {
      ctx.fillStyle = 'rgba(25,35,48,0.45)';
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(240,248,255,0.35)';
      ctx.beginPath();
      ctx.arc(x - 0.6, y - 0.6, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Wetterflecken
  for (let i = 0; i < 14; i++) {
    const x = rng() * w, y = rng() * h, l = 20 + rng() * 80;
    const g = ctx.createLinearGradient(0, y, 0, y + l);
    g.addColorStop(0, 'rgba(60,45,35,0.10)');
    g.addColorStop(1, 'rgba(60,45,35,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 3 + rng() * 5, l);
  }
}

function drawBelt(ctx, w, h) {
  const rng = makeRng(808);
  ctx.fillStyle = '#24292f';
  ctx.fillRect(0, 0, w, h);
  // Gummistruktur
  speckle(ctx, w, h, rng, 900, ['rgba(70,78,86,0.35)', 'rgba(10,12,15,0.5)', 'rgba(120,130,140,0.12)'], 0.5, 1.8);
  // Randstreifen
  ctx.fillStyle = '#3b424b';
  ctx.fillRect(0, 0, w, 12);
  ctx.fillRect(0, h - 12, w, 12);
  ctx.fillStyle = '#f2bf2a';
  ctx.fillRect(0, 12, w, 3);
  ctx.fillRect(0, h - 15, w, 3);
  // Pfeilmarkierungen in Laufrichtung (+u)
  const marks = 2;
  for (let m = 0; m < marks; m++) {
    const cx = ((m + 0.5) / marks) * w;
    ctx.strokeStyle = 'rgba(214,222,230,0.72)';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      const x0 = cx + k * 30 - 16;
      ctx.beginPath();
      ctx.moveTo(x0, h * 0.3);
      ctx.lineTo(x0 + 26, h * 0.5);
      ctx.lineTo(x0, h * 0.7);
      ctx.stroke();
    }
  }
  // Querprofil / Grip
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2;
  for (let x = 0; x < w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 16);
    ctx.lineTo(x, h - 16);
    ctx.stroke();
  }
}

function drawFabric(ctx, w, h) {
  const rng = makeRng(909);
  ctx.fillStyle = '#4b6b8f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(rng() * w, rng() * h, 1.5, 1.5);
  }
}

export function createTextures() {
  if (cachedTextures) return cachedTextures;

  const cardboardCanvas = makeCanvas(256, 256, drawCardboard);
  const woodCanvas = makeCanvas(256, 256, drawWood);
  const concreteCanvas = makeCanvas(512, 512, drawConcrete);
  const asphaltCanvas = makeCanvas(512, 512, drawAsphalt);
  const metalCanvas = makeCanvas(256, 256, drawMetal);
  const hazardCanvas = makeCanvas(256, 256, drawHazard);
  const corrugatedCanvas = makeCanvas(256, 256, drawCorrugated);
  const beltCanvas = makeCanvas(256, 256, drawBelt);
  const fabricCanvas = makeCanvas(128, 128, drawFabric);

  const tex = {
    cardboard: canvasTexture(cardboardCanvas, { anisotropy: 4 }),
    wood: canvasTexture(woodCanvas, { anisotropy: 4 }),
    concrete: canvasTexture(concreteCanvas, { anisotropy: 8 }),
    asphalt: canvasTexture(asphaltCanvas, { anisotropy: 8 }),
    metal: canvasTexture(metalCanvas, { anisotropy: 4 }),
    hazard: canvasTexture(hazardCanvas, { anisotropy: 4 }),
    corrugated: canvasTexture(corrugatedCanvas, { anisotropy: 4 }),
    belt: canvasTexture(beltCanvas, { anisotropy: 4 }),
    fabric: canvasTexture(fabricCanvas, { anisotropy: 2 }),
  };

  cachedTextures = tex;
  return tex;
} 
