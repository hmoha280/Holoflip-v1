// Moteur d'ouverture de boosters (approximation — pas les taux officiels)
import { tierOf, TIER_RANK } from './util.js';

const rnd = (n) => Math.floor(Math.random() * n);

function pickN(pool, n) {
  if (!pool.length) return [];
  const res = [];
  const used = new Set();
  let guard = 0;
  while (res.length < n && guard++ < 400) {
    const c = pool[rnd(pool.length)];
    if (used.has(c.id) && used.size < pool.length) continue;
    used.add(c.id);
    res.push({ ...c });
  }
  return res;
}

function groupByTier(cards) {
  const by = {};
  for (const c of cards) (by[tierOf(c)] ||= []).push(c);
  return by;
}

function pickTier(by, table) {
  const avail = table.filter(([t]) => by[t] && by[t].length);
  if (!avail.length) return null;
  const sum = avail.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * sum;
  for (const [t, w] of avail) if ((r -= w) <= 0) return t;
  return avail[avail.length - 1][0];
}

const rank = (c) => TIER_RANK[tierOf(c)] ?? 0;
const byRank = (a, b) => rank(a) - rank(b);

/** Pack Pokémon : 4 communes, 3 peu communes, 1 reverse, 1 rare+, 1 emplacement bonus = 10 cartes */
export function pkPack(cards) {
  const pool = cards.filter((c) => !(c.sp === 'Energy' && /basic/i.test(c.n)));
  const by = groupByTier(pool);
  const commons = by.common || [];
  const unc = by.uncommon || [];
  const rareLike = [...(by.rare || []), ...(by.holo || [])];
  const out = [];

  out.push(...pickN(commons.length ? commons : pool, 4));
  out.push(...pickN(unc.length ? unc : commons, 3));

  const rev = pickN([...commons, ...unc, ...rareLike], 1)[0];
  if (rev) out.push({ ...rev, foil: true, rev: true });

  const tRare = pickTier(by, [['rare', 62], ['holo', 26], ['double', 14], ['ultra', 8], ['ace', 2], ['hyper', 1.2]]);
  if (tRare) out.push(...pickN(by[tRare], 1));

  const r = Math.random();
  let bonus = null;
  if (r < 0.14 && by.illus) bonus = pickN(by.illus, 1)[0];
  else if (r < 0.172 && by.sir) bonus = pickN(by.sir, 1)[0];
  else if (r < 0.184 && by.hyper) bonus = pickN(by.hyper, 1)[0];
  else bonus = pickN(commons.length ? commons : pool, 1)[0];
  if (bonus) out.push(bonus);

  return out.sort(byRank);
}

/** Pack Riftbound : 1 rune, 7 communes, 3 peu communes, 2 rares+, 1 foil = 14 cartes */
export function rbPack(cards) {
  const isRune = (c) => (c.type || '').toLowerCase() === 'rune';
  const isToken = (c) => /token/i.test(c.type || '') || /token/i.test(c.sup || '');
  const regular = cards.filter((c) => !c.alt && !isRune(c) && !isToken(c));
  const alts = cards.filter((c) => c.alt && !isRune(c) && !isToken(c));
  const runes = cards.filter(isRune);
  const by = groupByTier(regular);
  const out = [];

  if (runes.length) out.push(...pickN(runes, 1));
  out.push(...pickN(by.common || regular, runes.length ? 7 : 8));
  out.push(...pickN(by.uncommon || regular, 3));

  for (let i = 0; i < 2; i++) {
    if (i === 1 && alts.length && Math.random() < 0.04) {
      out.push(...pickN(alts, 1));
      continue;
    }
    const t = pickTier(by, [['rare', 78], ['epic', 22]]);
    out.push(...pickN(t ? by[t] : regular, 1));
  }

  const tf = pickTier(by, [['common', 55], ['uncommon', 25], ['rare', 14], ['epic', 4]]);
  const foilPool = Math.random() < 0.02 && alts.length ? alts : tf ? by[tf] : regular;
  const f = pickN(foilPool, 1)[0];
  if (f) out.push({ ...f, foil: true });

  return out.sort(byRank);
}

export const openPack = (game, cards) => (game === 'rb' ? rbPack(cards) : pkPack(cards));
export const packValue = (cards) => cards.reduce((s, c) => s + (c.t || 0), 0);
