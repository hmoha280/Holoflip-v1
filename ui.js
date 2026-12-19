// Composants partagés : carte 3D holo, tuile, mini-graphique, fenêtre détail + calculateur
import { h, eur, pct, tierOf, TIER_RANK, TIER_LABEL, derive, cmUrl, ICONS, store, toast, GAMES } from './util.js';
import { fetchJSON } from './data.js';
import { addToDeck, isWatched, toggleWatch } from './deckstore.js';

const esc = (s) => String(s ?? '').replace(/[<>&"']/g, (m) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[m]));

export const placeholder = (c) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 880"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a2358"/><stop offset="1" stop-color="#0d0b1f"/></linearGradient></defs><rect width="630" height="880" rx="36" fill="url(#g)" stroke="#6a5cff" stroke-width="6"/><text x="315" y="430" text-anchor="middle" fill="#d8d3ff" font-family="sans-serif" font-size="46">${esc(c.n)}</text><text x="315" y="490" text-anchor="middle" fill="#8f87d8" font-family="sans-serif" font-size="30">${esc(c.setName || '')}</text></svg>`,
  );

// ---- Inclinaison 3D + reflet holo ---------------------------------------
export function tilt(el, max = 14) {
  const reset = () => {
    el.classList.remove('tilting');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', ((0.5 - y) * max).toFixed(2) + 'deg');
    el.style.setProperty('--ry', ((x - 0.5) * max).toFixed(2) + 'deg');
    el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    el.classList.add('tilting');
  });
  el.addEventListener('pointerleave', reset);
  el.addEventListener('pointercancel', reset);
}

export function pcard(c, { large = false, foil = c.foil, interactive = true } = {}) {
  const tier = tierOf(c);
  const rank = TIER_RANK[tier] ?? 0;
  const img = h('img', { src: (large ? c.imgL : c.img) || c.imgL || c.img || placeholder(c), alt: c.n, loading: 'lazy', draggable: 'false' });
  img.addEventListener('error', () => {
    if (!img.dataset.fb) {
      img.dataset.fb = '1';
      img.src = placeholder(c);
    }
  });
  const el = h('div', { class: `pcard t-${tier}${foil || rank >= 3 ? ' holo' : ''}${foil ? ' foil' : ''}`, 'data-tier': tier }, img, h('i', { class: 'shine' }), h('i', { class: 'glare' }));
  if (interactive) tilt(el);
  return el;
}

// ---- Mini-graphique ------------------------------------------------------
export function spark(c) {
  const vals = [c.a30, c.a7, c.a1, c.t].filter((v) => v != null);
  if (vals.length < 2) return h('span');
  const min = Math.min(...vals), max = Math.max(...vals);
  const W = 64, H = 24, span = max - min || 1;
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * W).toFixed(1)},${(H - 3 - ((v - min) / span) * (H - 6)).toFixed(1)}`);
  const up = vals[vals.length - 1] >= vals[0];
  const last = pts[pts.length - 1].split(',');
  const s = h('span', { class: `spark ${up ? 'up' : 'down'}`, title: '30 j → 7 j → 1 j → tendance' });
  s.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="currentColor"/></svg>`;
  return s;
}

export function badge(d30) {
  if (d30 == null) return h('span', { class: 'badge flat' }, '—');
  const cls = d30 <= -0.03 ? 'down' : d30 >= 0.03 ? 'up' : 'flat';
  return h('span', { class: `badge ${cls}` }, `${pct(d30)} / 30 j`);
}

// ---- Tuile (liste) -------------------------------------------------------
export function tile(c, onOpen, onWatchChange) {
  const d = derive(c);
  const w = h('button', {
    class: 'star' + (isWatched(c) ? ' on' : ''), type: 'button', title: 'Suivre cette carte', 'aria-label': 'Suivre cette carte', html: ICONS.star,
    onClick: (e) => {
      e.stopPropagation();
      const on = toggleWatch(c);
      w.classList.toggle('on', on);
      toast(on ? `★ ${c.n} ajoutée au suivi` : `${c.n} retirée du suivi`);
      onWatchChange && onWatchChange();
    },
  });
  const el = h(
    'article', { class: 'tile', tabindex: '0', role: 'button', 'aria-label': `${c.n}, ${eur(c.t)}` },
    h('div', { class: 'tile-img' }, pcard(c, { interactive: true })),
    h('div', { class: 'tile-body' },
      h('h3', { title: c.n }, c.n),
      h('p', { class: 'muted small' }, [c.setName, c.num != null ? `#${c.num}` : null].filter(Boolean).join(' · ')),
      h('div', { class: 'tile-prices' }, h('b', {}, eur(c.t)), d.gap != null && c.a30 != null ? h('span', { class: 'was' }, `moy. 30 j ${eur(c.a30)}`) : null),
      h('div', { class: 'tile-foot' }, badge(d.d30), spark(c)),
      d.rebound ? h('span', { class: 'chip rebound', title: 'Les ventes du jour sont au-dessus de la tendance' }, 'rebond ↗') : null,
    ),
    w,
  );
  const open = () => onOpen(c);
  el.addEventListener('click', open);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  });
  return el;
}

// ---- Boutiques belges (liens de recherche) -------------------------------
let shopsCache;
export async function loadShops() {
  if (shopsCache) return shopsCache;
  try {
    shopsCache = (await fetchJSON('data/shops.json', { retries: 0 })).shops || [];
  } catch {
    shopsCache = [];
  }
  return shopsCache;
}

export function shopSearchUrl(shop, c) {
  const name = c ? c.n : '';
  const set = c && c.setName ? c.setName : '';
  const q = shop.domain ? `"${name}" ${set} site:${shop.domain}` : `${shop.name} ${shop.city || ''} ${name} ${GAMES[c ? c.g : 'pk'].label}`;
  return `https://www.google.com/search?q=${encodeURIComponent(q.trim())}`;
}

// ---- Fenêtre détail ------------------------------------------------------
export function openCardModal(c, { onClose } = {}) {
  const root = document.getElementById('modal-root');
  const d = derive(c);
  const tier = tierOf(c);
  const num = (v, dflt = 0) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : dflt);

  const buy = h('input', { type: 'number', step: '0.01', min: '0', value: (c.lo ?? c.t ?? 0).toFixed(2), id: 'in-buy' });
  const sell = h('input', { type: 'number', step: '0.01', min: '0', value: (c.a30 ?? c.t ?? 0).toFixed(2), id: 'in-sell' });
  const fee = h('input', { type: 'number', step: '0.1', min: '0', value: store.get('fee', 5), id: 'in-fee' });
  const ship = h('input', { type: 'number', step: '0.05', min: '0', value: store.get('ship', 1.5), id: 'in-ship' });
  const out = h('div', { class: 'calc-out', 'aria-live': 'polite' });
  const recompute = () => {
    const b = num(buy.value), s = num(sell.value), f = num(fee.value) / 100, sh = num(ship.value);
    store.set('fee', num(fee.value));
    store.set('ship', sh);
    const net = s * (1 - f) - sh - b;
    const roi = b > 0 ? net / b : null;
    const maxBuy = Math.max(0, (s * (1 - f) - sh) / 1.2);
    out.replaceChildren(
      h('div', { class: net >= 0 ? 'pos' : 'neg' }, h('small', {}, 'Bénéfice net estimé'), h('b', {}, eur(net)), roi != null ? h('em', {}, pct(roi, 0)) : null),
      h('p', { class: 'muted small' }, `Pour viser +20 % net, achète à ${eur(maxBuy)} maximum (commission ${fee.value || 0} % et port ${eur(sh)} inclus).`),
    );
  };
  [buy, sell, fee, ship].forEach((i) => i.addEventListener('input', recompute));
  recompute();

  const shopBox = h('div', { class: 'shoplinks' }, h('p', { class: 'muted small' }, 'Chargement des boutiques…'));
  loadShops().then((shops) => {
    const list = shops.filter((s) => s.kind !== 'outil' && (!s.games || s.games.includes(c.g)));
    shopBox.replaceChildren(
      ...list.map((s) => h('a', { class: 'shoplink', href: shopSearchUrl(s, c), target: '_blank', rel: 'noopener' }, h('span', {}, s.name), h('small', {}, s.city || s.region || 'en ligne'), h('i', { html: ICONS.ext }))),
    );
    if (!list.length) shopBox.replaceChildren(h('p', { class: 'muted small' }, 'Aucune boutique configurée (data/shops.json).'));
  });

  const stat = (label, v, hi) => h('div', { class: 'stat' + (hi ? ' hi' : '') }, h('small', {}, label), h('b', {}, eur(v)));
  const star = h('button', {
    class: 'btn ghost' + (isWatched(c) ? ' on' : ''), type: 'button',
    onClick: () => {
      const on = toggleWatch(c);
      star.classList.toggle('on', on);
      star.lastChild.textContent = on ? ' Suivie' : ' Suivre';
    },
  }, h('span', { html: ICONS.star }), isWatched(c) ? ' Suivie' : ' Suivre');

  const dlg = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': c.n },
    h('button', { class: 'modal-x', type: 'button', 'aria-label': 'Fermer', html: ICONS.close, onClick: close }),
    h('div', { class: 'modal-card' }, pcard(c, { large: true })),
    h('div', { class: 'modal-main' },
      h('div', { class: 'modal-head' },
        h('h2', {}, c.n),
        h('p', { class: 'muted' }, [GAMES[c.g].label, c.setName, c.num != null ? `#${c.num}` : null].filter(Boolean).join(' · ')),
        h('div', { class: 'chips' }, h('span', { class: `chip tier-${tier}` }, c.r || TIER_LABEL[tier]), badge(d.d30), d.rebound ? h('span', { class: 'chip rebound' }, 'rebond ↗') : null),
      ),
      h('div', { class: 'stats' }, stat('Tendance', c.t, true), stat('Prix bas', c.lo), stat('Moy. 1 j', c.a1), stat('Moy. 7 j', c.a7), stat('Moy. 30 j', c.a30)),
      h('section', { class: 'calc' },
        h('h3', {}, 'Calculateur de marge'),
        h('div', { class: 'calc-grid' },
          h('label', {}, 'Prix d\'achat (€)', buy), h('label', {}, 'Revente visée (€)', sell),
          h('label', {}, 'Commission (%)', fee), h('label', {}, 'Port (€)', ship)),
        out),
      h('div', { class: 'actions' },
        h('a', { class: 'btn primary', href: cmUrl(c), target: '_blank', rel: 'noopener' }, 'Voir sur Cardmarket ', h('span', { html: ICONS.ext })),
        star,
        h('button', { class: 'btn ghost', type: 'button', onClick: () => { addToDeck([c]); toast('Ajoutée au deck'); } }, '+ Deck')),
      h('section', {}, h('h3', {}, 'Chercher en Belgique'), shopBox, h('p', { class: 'muted small' }, 'Liens de recherche vers les boutiques belges : vérifie le stock et le prix sur place.')),
    ),
  );
  const back = h('div', { class: 'modal-back', onClick: (e) => e.target === back && close() }, dlg);
  const onKey = (e) => e.key === 'Escape' && close();
  function close() {
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('lock');
    back.classList.remove('in');
    setTimeout(() => back.remove(), 200);
    onClose && onClose();
  }
  document.addEventListener('keydown', onKey);
  document.body.classList.add('lock');
  root.append(back);
  requestAnimationFrame(() => back.classList.add('in'));
  return close;
}

// ---- Confettis légers pour les belles cartes -----------------------------
export function burst(host, n = 26, colors = ['#7df9ff', '#b388ff', '#ff6bd6', '#ffd36b']) {
  for (let i = 0; i < n; i++) {
    const p = h('i', { class: 'confetti' });
    const a = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 160;
    p.style.setProperty('--dx', Math.cos(a) * dist + 'px');
    p.style.setProperty('--dy', Math.sin(a) * dist + 'px');
    p.style.setProperty('--rot', Math.random() * 720 - 360 + 'deg');
    p.style.background = colors[i % colors.length];
    host.append(p);
    setTimeout(() => p.remove(), 1100);
  }
}
