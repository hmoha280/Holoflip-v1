// Stockage du deck / classeur (localStorage)
import { store } from './util.js';

const ping = () => typeof window !== 'undefined' && window.dispatchEvent(new Event('hf:deck'));

export const deckKey = (c) => `${c.g}:${c.id}`;
export const getDeck = () => store.get('deck', {});

const slim = (c) => ({
  g: c.g, id: c.id, n: c.n, num: c.num, set: c.set, setName: c.setName, r: c.r, type: c.type, sup: c.sup, alt: c.alt,
  img: c.img, imgL: c.imgL, t: c.t, a1: c.a1, a7: c.a7, a30: c.a30, lo: c.lo, url: c.url,
});

export function addToDeck(cards) {
  const d = getDeck();
  for (const c of cards) {
    const k = deckKey(c);
    if (d[k]) d[k].q++;
    else d[k] = { c: slim(c), q: 1, at: Date.now() };
  }
  store.set('deck', d);
  ping();
  return Object.keys(d).length;
}

export function setQty(key, q) {
  const d = getDeck();
  if (!d[key]) return;
  if (q <= 0) delete d[key];
  else d[key].q = q;
  store.set('deck', d);
  ping();
}

export const clearDeck = () => { store.set('deck', {}); ping(); };

export const deckCount = () => Object.values(getDeck()).reduce((s, e) => s + e.q, 0);

// Suivi (watchlist)
export const watchKey = (c) => `${c.g}:${c.id}`;
export const getWatch = () => new Set(store.get('watch', []));
export const isWatched = (c) => getWatch().has(watchKey(c));
export function toggleWatch(c) {
  const w = getWatch();
  const k = watchKey(c);
  if (w.has(k)) w.delete(k);
  else w.add(k);
  store.set('watch', [...w]);
  return w.has(k);
}
