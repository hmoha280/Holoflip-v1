// Lecture OCR → identification de la carte (fonctions pures, testables sans navigateur)
import { norm } from './util.js';

const NOISE = new Set(['basic', 'base', 'stage', 'niveau', 'pokemon', 'pokémon', 'hp', 'pv', 'trainer', 'dresseur', 'energy', 'energie', 'item', 'supporter', 'stadium', 'evolves', 'from', 'de', 'phase', 'basis', 'unit', 'spell', 'gear', 'legend', 'champion']);

/** Découpe le texte OCR de la bande du haut en meilleur nom candidat. */
export function parseName(text) {
  const lines = (text || '')
    .split(/\n+/)
    .map((l) => l.replace(/[^\p{L}\s'’\-.]/gu, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 3);
  let best = '';
  for (const line of lines) {
    const words = line.split(' ').filter((w) => w.length > 1 && !NOISE.has(w.toLowerCase()) && !/^(hp|pv)$/i.test(w));
    const cand = words.join(' ').trim();
    if (cand.length > best.length) best = cand;
  }
  return best;
}

/** Numéro de collection : "125/197" (Pokémon) ou "OGN-179/298" (Riftbound). */
export function parseNumber(text) {
  const t = (text || '').replace(/[|Il]/g, '1').replace(/O(?=\d)/g, '0');
  const rb = t.match(/\b([A-Z]{3})\s*[-–]?\s*(\d{1,3})\s*\/\s*(\d{1,3})/);
  if (rb) return { set: rb[1].toLowerCase(), num: parseInt(rb[2], 10), total: parseInt(rb[3], 10), rb: true };
  const m = t.match(/(\d{1,3})\s*\/\s*(\d{1,3})/);
  if (m) return { num: parseInt(m[1], 10), total: parseInt(m[2], 10) };
  return null;
}

/** Similarité 0..1 entre deux noms (bigrammes de Dice). */
export function similarity(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.85;
  const grams = (s) => { const g = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); g.set(k, (g.get(k) || 0) + 1); } return g; };
  const ga = grams(a), gb = grams(b);
  let inter = 0;
  for (const [k, v] of ga) inter += Math.min(v, gb.get(k) || 0);
  return (2 * inter) / Math.max(1, a.length - 1 + b.length - 1);
}

/** Cherche dans la liste locale : numéro (+ total) puis nom. */
export function findLocal(cards, { name, number }, limit = 6) {
  const scored = [];
  for (const c of cards) {
    let s = 0;
    if (number) {
      if (number.rb) {
        if (c.g === 'rb' && c.set === number.set && Number(c.num) === number.num) s += 1.2;
      } else if (c.g === 'pk' && parseInt(c.num, 10) === number.num) {
        s += 0.6;
        if (number.total && c.tot === number.total) s += 0.6;
      }
    }
    if (name) s += similarity(c.n, name) * 1.0;
    if (s >= (number ? 1.0 : 0.6)) scored.push([s, c]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, c]) => c);
}
