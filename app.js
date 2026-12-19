// Routeur + barre d'état + rafraîchissement automatique
import { $, h, ICONS, timeAgo, toast } from './util.js';
import { fetchJSON, clearMem } from './data.js';
import { deckCount } from './deckstore.js';

const ROUTES = [
  ['deals', 'Bonnes affaires', () => import('./deals.js')],
  ['booster', 'Booster', () => import('./booster.js')],
  ['deck', 'Mon deck', () => import('./deck.js')],
  ['scanner', 'Scanner', () => import('./scanner.js')],
  ['shops', 'Boutiques', () => import('./shops.js')],
];

const AUTO_REFRESH_MS = 20 * 60 * 1000;
const app = $('#app');
let cleanup = null;
let token = 0;
let lastMeta = null;
let lastUpdated = null;
let lastSource = null;

const statusEl = $('#status');
const navEl = $('#nav');

function drawNav(current) {
  navEl.replaceChildren(...ROUTES.map(([id, label]) => {
    const n = id === 'deck' ? deckCount() : 0;
    return h('a', { href: `#/${id}`, class: id === current ? 'on' : '', 'aria-current': id === current ? 'page' : null },
      h('span', { html: ICONS[id === 'booster' ? 'booster' : id] }), h('em', {}, label), n ? h('b', { class: 'count' }, String(n)) : null);
  }));
}

function drawStatus() {
  if (!lastUpdated) {
    statusEl.replaceChildren(h('span', { class: 'dot off' }), h('span', {}, 'Pas encore de données'));
    return;
  }
  const hours = (Date.now() - new Date(lastUpdated).getTime()) / 36e5;
  const cls = hours < 12 ? 'ok' : hours < 36 ? 'mid' : 'old';
  statusEl.replaceChildren(
    h('span', { class: `dot ${cls}` }),
    h('span', { title: new Date(lastUpdated).toLocaleString('fr-BE') }, `Prix ${timeAgo(lastUpdated)}${lastSource === 'live' ? ' · direct' : ''}`),
    h('button', { class: 'icon-btn', type: 'button', title: 'Recharger les données', 'aria-label': 'Recharger les données', html: ICONS.refresh, onClick: () => reload(true) }));
}

const ctx = {
  setStatus(data) {
    if (data && data.updated) {
      lastUpdated = data.updated;
      lastSource = data.source;
    }
    drawStatus();
  },
};

async function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'deals';
  const entry = ROUTES.find((r) => r[0] === id) || ROUTES[0];
  const my = ++token;
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  drawNav(entry[0]);
  app.classList.add('swap');
  document.body.dataset.route = entry[0];
  try {
    const mod = await entry[2]();
    if (my !== token) return;
    const ret = await mod.render(app, ctx);
    if (my !== token) { if (typeof ret === 'function') ret(); return; }
    if (typeof ret === 'function') cleanup = ret;
  } catch (e) {
    console.error(e);
    app.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, 'Oups, la page n’a pas pu se charger'), h('p', { class: 'muted' }, String(e.message || e))));
  }
  app.classList.remove('swap');
  window.scrollTo({ top: 0 });
}

async function reload(manual) {
  try {
    const meta = await fetchJSON('data/meta.json', { retries: 0, bust: true });
    const changed = !lastMeta || meta.updated !== lastMeta.updated;
    lastMeta = meta;
    if (changed || manual) {
      clearMem();
      if (changed && !manual) toast('Nouveaux prix disponibles');
      else if (manual) toast(changed ? 'Données rechargées' : 'Déjà à jour');
      if ((location.hash || '#/deals').startsWith('#/deals') || !location.hash) route();
    }
  } catch {
    if (manual) { clearMem(); route(); toast('Données rechargées'); }
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('storage', () => drawNav(document.body.dataset.route));
window.addEventListener('hf:deck', () => drawNav(document.body.dataset.route));
setInterval(drawStatus, 30000);
setInterval(() => reload(false), AUTO_REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(false); });

fetchJSON('data/meta.json', { retries: 0 }).then((m) => { lastMeta = m; }).catch(() => {});
drawStatus();
route();
