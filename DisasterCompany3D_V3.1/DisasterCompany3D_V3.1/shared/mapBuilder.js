// Kleine Helfer zum Bau der V2-Kartenlayouts (Logistikzentrum Süd + Hafen).
// Erzeugen Kollisionsflächen und automatische Tore aus kompakten Gebäudebeschreibungen.

export function rect(x1, x2, z1, z2) {
  return { x1, x2, z1, z2 };
}

/** Zaun / Mauer als Kollisionsfläche. */
export function addFence(colliders, x1, x2, z1, z2, h = 2.2, tag = 'fence') {
  colliders.push({ x1, x2, z1, z2, y0: 0, y1: h, tag });
}

/**
 * Erzeugt vier Außenwände mit Türöffnungen + automatische Tore.
 * b: { x1, x2, z1, z2, h, y0?, thick? }
 * specs: [{ id, side: 'n'|'s'|'w'|'e', at, width, height?, y0?, label?, kind? }]
 * 'at' ist die Koordinate entlang der Wand (x bei n/s, z bei w/e).
 */
export function buildBuilding(colliders, doors, b, specs = []) {
  const t = b.thick ?? 0.35;
  const y0 = b.y0 ?? 0;
  const top = b.h;
  const sides = {
    n: { x1: b.x1, x2: b.x2, z1: b.z1, z2: b.z1 + t, axis: 'x' },
    s: { x1: b.x1, x2: b.x2, z1: b.z2 - t, z2: b.z2, axis: 'x' },
    w: { x1: b.x1, x2: b.x1 + t, z1: b.z1, z2: b.z2, axis: 'z' },
    e: { x1: b.x2 - t, x2: b.x2, z1: b.z1, z2: b.z2, axis: 'z' },
  };
  for (const key of Object.keys(sides)) {
    const s = sides[key];
    const gaps = specs.filter((d) => d.side === key).map((d) => {
      const a = s.axis === 'x' ? d.at - d.width / 2 : d.at - d.width / 2;
      const e = d.at + d.width / 2;
      return { ...d, start: a, end: e };
    }).sort((p, q) => p.start - q.start);
    const min = s.axis === 'x' ? s.x1 : s.z1;
    const max = s.axis === 'x' ? s.x2 : s.z2;
    let cur = min;
    const pushSeg = (a, c, ya, yb) => {
      if (c - a < 0.01 || yb - ya < 0.01) return;
      if (s.axis === 'x') colliders.push({ x1: a, x2: c, z1: s.z1, z2: s.z2, y0: ya, y1: yb, tag: 'wall' });
      else colliders.push({ x1: s.x1, x2: s.x2, z1: a, z2: c, y0: ya, y1: yb, tag: 'wall' });
    };
    for (const g of gaps) {
      pushSeg(cur, g.start, y0, top);
      const dh = g.height ?? 3.2;
      const dy = y0 + (g.y0 ?? 0);
      pushSeg(g.start, g.end, dy + dh, top);
      const pad = 0.12;
      let dr;
      if (key === 'n') dr = { x1: g.start, x2: g.end, z1: b.z1 - pad, z2: b.z1 + t + pad };
      else if (key === 's') dr = { x1: g.start, x2: g.end, z1: b.z2 - t - pad, z2: b.z2 + pad };
      else if (key === 'w') dr = { x1: b.x1 - pad, x2: b.x1 + t + pad, z1: g.start, z2: g.end };
      else dr = { x1: b.x2 - t - pad, x2: b.x2 + pad, z1: g.start, z2: g.end };
      doors.push({
        id: g.id,
        label: g.label || g.id,
        kind: g.kind || 'auto',
        side: key,
        x1: dr.x1, x2: dr.x2, z1: dr.z1, z2: dr.z2,
        y0: dy, y1: dy + dh,
        open: false,
        broken: false,
        building: b.id || null,
      });
      cur = g.end;
    }
    pushSeg(cur, max, y0, top);
  }
}

/** Rechteckige Plattform (z. B. bewegliche Schiffsplattform) als Bodenregister. */
export function deck(x1, x2, z1, z2, y = 0, extra = {}) {
  return { x1, x2, z1, z2, y, ...extra };
}

/** Umlaufende Mauer unter/über Grund für Gruben und Rampen. */
export function addPitWalls(colliders, x1, x2, z1, z2, yBottom, yTop, tag = 'pit-wall') {
  const t = 0.35;
  colliders.push({ x1: x1 - t, x2: x1, z1: z1 - t, z2: z2 + t, y0: yBottom, y1: yTop, tag });
  colliders.push({ x1: x2, x2: x2 + t, z1: z1 - t, z2: z2 + t, y0: yBottom, y1: yTop, tag });
  colliders.push({ x1, x2, z1: z2, z2: z2 + t, y0: yBottom, y1: yTop, tag });
}
