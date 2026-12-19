// Utilitaires partagés (aucune dépendance navigateur au chargement du module)

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k.nodeType ? k : document.createTextNode(k));
  }
  return el;
}

const fmtEUR = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
export const eur = (n) => (n == null || Number.isNaN(n) ? '—' : fmtEUR.format(n));
export const pct = (n, d = 0) =>
  n == null || Number.isNaN(n) ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n * 100).toFixed(d) + ' %';

export const norm = (s) =>
  (s || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function timeAgo(iso) {
  if (!iso) return '—';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return `il y a ${Math.round(s / 86400)} j`;
}

export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('hf.' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('hf.' + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
  del(k) {
    try {
      localStorage.removeItem('hf.' + k);
    } catch {}
  },
};

export const GAMES = {
  pk: { id: 'pk', label: 'Pokémon', cm: 'Pokemon' },
  rb: { id: 'rb', label: 'Riftbound (LoL)', cm: 'Riftbound' },
};

// ---- Raretés -------------------------------------------------------------
export const TIER_RANK = {
  common: 0, uncommon: 1, rare: 2, holo: 3, double: 4, ace: 4, epic: 4, ultra: 5, illus: 5, sir: 6, hyper: 7, showcase: 7, promo: 2,
};
export const TIER_LABEL = {
  common: 'Commune', uncommon: 'Peu commune', rare: 'Rare', holo: 'Rare Holo', double: 'Double Rare', ace: 'ACE SPEC',
  epic: 'Épique', ultra: 'Ultra Rare', illus: 'Illustration Rare', sir: 'Illustration Spéciale', hyper: 'Hyper Rare',
  showcase: 'Showcase', promo: 'Promo',
};

export function tierOf(c) {
  const r = (c.r || '').toLowerCase();
  if (c.g === 'rb') {
    if (c.alt) return 'showcase';
    if (r.includes('showcase') || r.includes('overnumbered') || r.includes('legendary')) return 'showcase';
    if (r.includes('epic')) return 'epic';
    if (r.includes('uncommon')) return 'uncommon';
    if (r.includes('common')) return 'common';
    if (r.includes('rare')) return 'rare';
    return 'common';
  }
  if (!r) return 'common';
  if (r.includes('uncommon')) return 'uncommon';
  if (r.includes('promo')) return 'promo';
  if (r === 'common') return 'common';
  if (r.includes('special illustration')) return 'sir';
  if (r.includes('illustration')) return 'illus';
  if (/hyper|secret|rainbow|mega hyper|black white/.test(r)) return 'hyper';
  if (r.includes('double')) return 'double';
  if (r.includes('ace spec')) return 'ace';
  if (/ultra|vmax|vstar|\bgx\b|\bex\b|amazing|radiant|legend|prism|shiny|\bv\b|break|lv\.x/.test(r)) return 'ultra';
  if (r.includes('holo')) return 'holo';
  if (r.includes('common')) return 'common';
  return 'rare';
}

// ---- Prix ----------------------------------------------------------------
export function derive(c) {
  if (c._d) return c._d;
  const t = c.t, a30 = c.a30, a7 = c.a7, a1 = c.a1;
  const d30 = t != null && a30 ? t / a30 - 1 : null;
  const d7 = a7 != null && a30 ? a7 / a30 - 1 : null;
  const gap = t != null && a30 != null ? a30 - t : null;
  c._d = {
    d30, d7, gap,
    score: d30 != null && gap != null ? Math.abs(gap) * Math.abs(d30) : 0,
    rebound: t != null && a1 != null && a1 > t * 1.05,
  };
  return c._d;
}

export function cmUrl(c) {
  if (c.url) return c.url;
  const q = encodeURIComponent(c.n || '');
  return `https://www.cardmarket.com/fr/${GAMES[c.g].cm}/Products/Search?searchString=${q}`;
}

// ---- Icônes (SVG en ligne) ----------------------------------------------
const svg = (d) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  deals: svg('<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>'),
  booster: svg('<path d="M5 3h14l-1 4H6z"/><path d="M6 7h12v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/><path d="M10 12l2 2 2-2"/>'),
  deck: svg('<rect x="7" y="3" width="13" height="17" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h9"/>'),
  scanner: svg('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/>'),
  shops: svg('<path d="M4 10l1.5-5h13L20 10"/><path d="M4 10a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0"/><path d="M5 12v8h14v-8"/>'),
  star: svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.500l6.100-.9z"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  ext: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
  spark: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.500 15.500L18 18M18 6l-2.500 2.500M8.500 15.500L6 18"/>'),
};

// ---- Toast ---------------------------------------------------------------
export function toast(msg, ms = 3200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const t = h('div', { class: 'toast' }, msg);
  root.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, ms);
}
