// Chargement des données : fichiers statiques (mis à jour par l'Action / le script)
// avec repli "en direct" dans le navigateur si les fichiers sont vides.
import { store } from './util.js';

const PK_SELECT = 'id,name,number,rarity,supertype,set,images,cardmarket';
const PK_API = 'https://api.pokemontcg.io/v2';
const RB_API = 'https://api.riftcodex.com';
const mem = {};

export async function fetchJSON(url, { retries = 2, timeout = 25000, bust = false } = {}) {
  let err;
  for (let i = 0; i <= retries; i++) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: bust ? 'no-store' : 'default' });
      clearTimeout(to);
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} ${url}`), { status: r.status });
      return await r.json();
    } catch (e) {
      clearTimeout(to);
      err = e;
      if (e.status === 404) break;
      if (i < retries) await new Promise((res) => setTimeout(res, 700 * (i + 1)));
    }
  }
  throw err;
}

// ---- Normalisation -------------------------------------------------------
export function pkCompact(c) {
  const cm = c.cardmarket || {};
  const p = cm.prices || {};
  const s = c.set || {};
  const im = c.images || {};
  return {
    g: 'pk', id: c.id, n: c.name, num: c.number, set: s.id, setName: s.name, tot: s.printedTotal,
    r: c.rarity || null, sp: c.supertype || null, img: im.small, imgL: im.large,
    t: p.trendPrice ?? null, a1: p.avg1 ?? null, a7: p.avg7 ?? null, a30: p.avg30 ?? null, lo: p.lowPrice ?? null,
    url: cm.url || null, upd: cm.updatedAt || null,
  };
}

export function rbCompact(c) {
  const cl = c.classification || {};
  const md = c.metadata || {};
  const set = c.set || {};
  const img = (c.media || {}).image_url;
  return {
    g: 'rb', id: c.riftbound_id, n: c.name, num: c.collector_number, set: (set.set_id || '').toLowerCase(), setName: set.label,
    r: cl.rarity || null, type: cl.type || null, sup: cl.supertype || null, dom: cl.domain || [],
    alt: !!(md.alternate_art || md.overnumbered || md.signature), img, imgL: img, tp: c.tcgplayer_id || null,
    t: null, a1: null, a7: null, a30: null, lo: null, url: null,
  };
}

async function rbFetchAll(path, params = {}) {
  let size = 100;
  const items = [];
  for (let page = 1; page < 60; page++) {
    const q = new URLSearchParams({ ...params, size, page });
    let d;
    try {
      d = await fetchJSON(`${RB_API}/${path}?${q}`);
    } catch (e) {
      if (size > 50) { size = 50; page--; continue; }
      throw e;
    }
    items.push(...(d.items || []));
    if (page >= (d.pages || 1)) break;
  }
  return items;
}

// ---- Cartes (page "Bonnes affaires") -------------------------------------
export async function loadCards(game, { force = false } = {}) {
  if (mem[game] && !force) return mem[game];
  let out = { cards: [], updated: null, source: 'none' };
  try {
    const d = await fetchJSON(game === 'pk' ? 'data/pokemon-cards.json' : 'data/riftbound-cards.json', { retries: 0, bust: force });
    if (d && d.cards && d.cards.length) out = { cards: d.cards, updated: d.updated, source: 'static' };
  } catch {}
  if (out.source === 'none') {
    const live = store.get('live.' + game);
    if (live && Date.now() - live.at < 30 * 60e3) out = { cards: live.cards, updated: new Date(live.at).toISOString(), source: 'live' };
  }
  mem[game] = out;
  return out;
}

/** Récupération directe depuis le navigateur (sans passer par l'Action). */
export async function liveBootstrap(game, onProgress = () => {}) {
  let cards = [];
  if (game === 'pk') {
    for (let p = 1; p <= 4; p++) {
      onProgress(`Pokémon — page ${p}/4…`);
      const q = new URLSearchParams({
        q: 'cardmarket.prices.trendPrice:[8 TO *]', orderBy: '-cardmarket.prices.avg30',
        pageSize: 250, page: p, select: PK_SELECT,
      });
      const d = await fetchJSON(`${PK_API}/cards?${q}`, { timeout: 60000, retries: 3 });
      cards.push(...d.data.map(pkCompact));
      if (d.data.length < 250) break;
    }
  } else {
    onProgress('Riftbound — chargement des cartes…');
    cards = (await rbFetchAll('cards')).map(rbCompact);
  }
  const at = Date.now();
  store.set('live.' + game, { at, cards });
  mem[game] = { cards, updated: new Date(at).toISOString(), source: 'live' };
  return mem[game];
}

export function clearMem() {
  for (const k of Object.keys(mem)) delete mem[k];
}

// ---- Sets (page "Booster") -----------------------------------------------
export async function loadSets() {
  if (mem.sets) return mem.sets;
  try {
    const d = await fetchJSON('data/sets/index.json', { retries: 0 });
    if (d.sets && d.sets.length) return (mem.sets = d.sets);
  } catch {}
  const sets = [];
  try {
    const d = await fetchJSON(`${PK_API}/sets?orderBy=-releaseDate&pageSize=24`, { timeout: 40000 });
    for (const s of d.data) {
      if (s.printedTotal >= 60 && !/promo|mcdonald|trick|pop series|trainer gallery/i.test(s.name)) {
        sets.push({ g: 'pk', id: s.id, name: s.name, series: s.series, date: s.releaseDate, logo: s.images && s.images.logo, total: s.printedTotal });
      }
      if (sets.length >= 8) break;
    }
  } catch {}
  try {
    const items = await rbFetchAll('sets');
    for (const s of items) {
      if (/promo|proving|organized|token/i.test(`${s.name} ${s.label}`) || (s.card_count || 0) < 80) continue;
      sets.push({ g: 'rb', id: (s.set_id || '').toLowerCase(), name: s.label || s.name, series: 'Riftbound', date: (s.publish_date || s.published_on || '').slice(0, 10), logo: null, total: s.card_count });
    }
  } catch {}
  return (mem.sets = sets);
}

export async function loadSetCards(set) {
  const key = `set:${set.g}:${set.id}`;
  if (mem[key]) return mem[key];
  let cards = null;
  if (set.file) {
    try {
      cards = (await fetchJSON('data/sets/' + set.file, { retries: 0 })).cards;
    } catch {}
  }
  if (!cards || !cards.length) {
    if (set.g === 'pk') {
      const all = [];
      for (let p = 1; p <= 4; p++) {
        const q = new URLSearchParams({ q: `set.id:${set.id}`, pageSize: 250, page: p, select: PK_SELECT });
        const d = await fetchJSON(`${PK_API}/cards?${q}`, { timeout: 60000, retries: 3 });
        all.push(...d.data);
        if (d.data.length < 250) break;
      }
      cards = all.map(pkCompact);
    } else {
      cards = (await rbFetchAll('cards', { set_id: set.id.toUpperCase() })).map(rbCompact);
    }
  }
  return (mem[key] = cards);
}

// ---- Recherche en direct (scanner) --------------------------------------
const TCGDEX = 'https://api.tcgdex.net/v2';
export async function tcgdexSearch(name, num, langs = ['fr', 'en', 'nl']) {
  const found = new Map();
  await Promise.all(
    langs.map(async (lang) => {
      try {
        const list = await fetchJSON(`${TCGDEX}/${lang}/cards?name=${encodeURIComponent(name)}`, { retries: 1, timeout: 12000 });
        for (const c of list.slice(0, 40)) {
          if (num != null && c.localId != null && parseInt(c.localId, 10) !== num) continue;
          if (!found.has(c.id)) found.set(c.id, { lang, brief: c });
        }
      } catch {}
    }),
  );
  const out = [];
  for (const [id, { lang }] of [...found].slice(0, 6)) {
    try {
      const c = await fetchJSON(`${TCGDEX}/${lang}/cards/${id}`, { retries: 1, timeout: 12000 });
      const cm = (c.pricing && c.pricing.cardmarket) || {};
      out.push({
        g: 'pk', id: c.id, n: c.name, num: c.localId, set: c.set && c.set.id, setName: c.set && c.set.name,
        tot: c.set && c.set.cardCount && c.set.cardCount.official, r: c.rarity || null,
        img: c.image ? c.image + '/low.webp' : null, imgL: c.image ? c.image + '/high.webp' : null,
        t: cm.trend ?? null, a1: cm.avg1 ?? null, a7: cm.avg7 ?? null, a30: cm.avg30 ?? null, lo: cm.low ?? null, url: null, upd: cm.updated || null, lang,
      });
    } catch {}
  }
  return out;
}
