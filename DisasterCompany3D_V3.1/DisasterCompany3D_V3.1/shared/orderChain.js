// Disaster Company 3D – V3.1 Auftrags-Editor: eigene Auftragspläne (Reihenfolge der Auftragstypen).
// Ein Plan ist eine kurze, teilbare Zeichenkette wie „DCK1-sort_packages.load_van“ (max. 5 Aufträge).

import { ORDER_TYPES, ORDER_TYPE_INFO } from './catalog.js';

export const MAX_ORDER_CHAIN = 5;
export const ORDER_CHAIN_PREFIX = 'DCK1-';

/** Bereinigt eine Auftragsliste: nur bekannte Typen, keine Doppelten, maximal 5 Einträge. */
export function sanitizeOrderChain(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const value of raw) {
    const id = String(value ?? '').trim();
    if (!ORDER_TYPES.includes(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= MAX_ORDER_CHAIN) break;
  }
  return out;
}

/** Erstellt einen teilbaren Plan-Code (leere Kette = leerer Code = Zufall). */
export function encodeOrderChain(ids) {
  const chain = sanitizeOrderChain(ids);
  return chain.length ? `${ORDER_CHAIN_PREFIX}${chain.join('.')}` : '';
}

/** Liest einen Plan-Code ein und validiert alle Auftragstypen. */
export function decodeOrderChain(code) {
  const text = String(code ?? '').trim();
  if (!text) return { ok: false, error: 'Bitte gib einen Plan-Code ein.' };
  if (text.length > 200) return { ok: false, error: 'Der Plan-Code ist zu lang (maximal 200 Zeichen).' };
  if (!text.startsWith(ORDER_CHAIN_PREFIX)) {
    return { ok: false, error: `Unbekanntes Format. Ein Plan-Code beginnt mit „${ORDER_CHAIN_PREFIX}“.` };
  }
  const parts = text.slice(ORDER_CHAIN_PREFIX.length).split('.').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { ok: false, error: 'Der Plan-Code enthält keine Aufträge.' };
  const unknown = parts.find((p) => !ORDER_TYPES.includes(p));
  if (unknown) return { ok: false, error: `Unbekannter Auftragstyp: „${unknown}“.` };
  if (new Set(parts).size !== parts.length) return { ok: false, error: 'Jeder Auftragstyp darf im Plan nur einmal vorkommen.' };
  if (parts.length > MAX_ORDER_CHAIN) return { ok: false, error: `Ein Plan darf höchstens ${MAX_ORDER_CHAIN} Aufträge enthalten.` };
  return { ok: true, chain: parts };
}

/** Liefert die Anzeigedaten (Titel, Icon) für eine Auftragskette. */
export function describeOrderChain(ids) {
  return sanitizeOrderChain(ids).map((id) => ({
    id,
    title: ORDER_TYPE_INFO[id]?.title || id,
    icon: ORDER_TYPE_INFO[id]?.icon || '📦',
  }));
}

/** Begrenzt eine Kette auf Auftragstypen, die auf der aktiven Karte verfügbar sind. */
export function chainForPool(ids, pool) {
  const chain = sanitizeOrderChain(ids);
  if (!Array.isArray(pool) || pool.length === 0) return chain;
  return chain.filter((id) => pool.includes(id));
}
