// Page "Booster" : simulateur d'ouverture (Pokémon + Riftbound) avec deck
import { h, eur, pct, store, tierOf, TIER_RANK, TIER_LABEL, GAMES, toast } from './util.js';
import { loadSets, loadSetCards } from './data.js';
import { openPack, packValue } from './packs.js';
import { pcard, burst, openCardModal } from './ui.js';
import { addToDeck } from './deckstore.js';

const PACK_SIZE = { pk: 10, rb: 14 };

export async function render(root, ctx) {
  const B = { game: 'pk', setId: null, price: 5, ...store.get('boost', {}) };
  const save = () => store.set('boost', B);
  const cleanups = [];
  const page = h('section', { class: 'page booster' });
  root.replaceChildren(page);
  page.append(h('div', { class: 'empty small' }, h('p', {}, 'Chargement des extensions…')));

  const sets = await loadSets();
  let cards = null, curSet = null, busy = false;

  const picker = h('div', { class: 'set-picker' });
  const stage = h('div', { class: 'stage' });
  const ctrl = h('div', { class: 'stage-ctrl' });
  const stats = h('div', { class: 'session' });

  const head = h('header', { class: 'page-head' },
    h('div', {}, h('h1', {}, 'Ouverture de boosters'),
      h('p', { class: 'lead' }, 'Simulateur avec les vraies cartes et les prix Cardmarket du moment. Taux approximatifs, pas les taux officiels.')),
    h('div', { class: 'head-ctrl' }, seg()));
  const layout = h('div', { class: 'booster-layout' }, picker, h('div', { class: 'stage-wrap' }, stage, ctrl, stats));
  page.replaceChildren(head, layout);
  drawPicker();
  drawStats();
  const first = setsOf(B.game).find((s) => s.id === B.setId) || setsOf(B.game)[0];
  if (first) await pickSet(first); else idle();

  function setsOf(g) { return sets.filter((s) => s.g === g); }

  function seg() {
    const el = h('div', { class: 'seg big', role: 'group' });
    for (const [v, l] of [['pk', 'Pokémon'], ['rb', 'Riftbound']]) {
      el.append(h('button', { type: 'button', class: v === B.game ? 'on' : '', onClick: async () => {
        if (busy) return;
        B.game = v; save();
        [...el.children].forEach((b) => b.classList.toggle('on', b.textContent === l));
        drawPicker();
        const s = setsOf(v)[0];
        if (s) await pickSet(s); else { curSet = null; cards = null; idle(); }
      } }, l));
    }
    return el;
  }

  function drawPicker() {
    const list = setsOf(B.game);
    picker.replaceChildren(
      h('h3', {}, 'Extension'),
      ...(list.length ? list.map((s) => h('button', {
        type: 'button', class: 'set-btn' + (curSet && curSet.id === s.id && curSet.g === s.g ? ' on' : ''), 'data-set': s.id,
        onClick: () => !busy && pickSet(s),
      }, s.logo ? h('img', { src: s.logo, alt: '', loading: 'lazy' }) : h('span', { class: 'set-ico' }, s.id.toUpperCase()),
        h('span', {}, h('b', {}, s.name), h('small', {}, [s.date, s.total ? `${s.total} cartes` : null].filter(Boolean).join(' · '))))) : [h('p', { class: 'muted small' }, 'Aucune extension disponible. Lance la mise à jour des données (README).')]));
  }

  async function pickSet(s) {
    curSet = s; B.setId = s.id; save();
    drawPicker();
    cards = null;
    stage.replaceChildren(h('div', { class: 'loader' }, h('i'), h('p', {}, `Chargement de ${s.name}…`)));
    ctrl.replaceChildren();
    try {
      cards = await loadSetCards(s);
      if (!cards || !cards.length) throw new Error('liste vide');
      idle();
    } catch (e) {
      stage.replaceChildren(h('div', { class: 'empty small' }, h('p', {}, `Impossible de charger ${s.name} (${e.message || e}).`),
        h('button', { class: 'btn ghost', type: 'button', onClick: () => pickSet(s) }, 'Réessayer')));
    }
  }

  // ---- Écran d'attente : le booster -------------------------------------
  function idle() {
    if (!curSet || !cards) { stage.replaceChildren(h('div', { class: 'empty small' }, h('p', {}, 'Choisis une extension.'))); ctrl.replaceChildren(); return; }
    const pack = h('button', { class: 'pack', type: 'button', 'data-game': B.game, 'aria-label': `Ouvrir un booster ${curSet.name}`, onClick: () => openAnimated(pack) },
      h('span', { class: 'pack-top' }),
      h('span', { class: 'pack-body' },
        curSet.logo ? h('img', { src: curSet.logo, alt: curSet.name }) : h('b', { class: 'pack-title' }, curSet.name),
        h('small', {}, `${PACK_SIZE[B.game]} cartes`)),
      h('i', { class: 'pack-shine' }));
    stage.dataset.game = B.game;
    stage.replaceChildren(h('div', { class: 'pack-wrap' }, pack, h('p', { class: 'hint' }, 'Clique sur le booster pour le déchirer')));

    const price = h('input', { type: 'number', min: '0', step: '0.1', value: B.price, 'aria-label': 'Prix du booster', onInput: (e) => { B.price = parseFloat(e.target.value) || 0; save(); } });
    const nSel = h('select', { 'aria-label': 'Nombre de boosters' }, [6, 12, 24, 36, 100].map((n) => h('option', { value: n }, `×${n}`)));
    ctrl.replaceChildren(
      h('label', { class: 'field' }, h('small', {}, 'Prix d’un booster (€)'), price),
      h('button', { class: 'btn primary', type: 'button', onClick: () => openAnimated(stage.querySelector('.pack')) }, 'Ouvrir un booster'),
      h('div', { class: 'inline' }, nSel, h('button', { class: 'btn ghost', type: 'button', onClick: () => openQuick(+nSel.value) }, 'Ouverture rapide')),
      h('p', { class: 'muted small' }, `${cards.length} cartes dans l’extension · ${cards.filter((c) => c.t != null).length} avec un prix`));
  }

  // ---- Ouverture animée ---------------------------------------------------
  function openAnimated(packEl) {
    if (busy || !cards) return;
    busy = true;
    const pack = openPack(B.game, cards);
    packEl.classList.add('tear');
    setTimeout(() => { reveal(pack); }, 900);
  }

  function reveal(pack) {
    let i = 0, flipped = false, cur = null, locked = false;
    const count = h('div', { class: 'rv-count' });
    const host = h('div', { class: 'rv-card' });
    const info = h('div', { class: 'rv-info' });
    const dots = h('div', { class: 'rv-dots' }, pack.map(() => h('i')));
    const skip = h('button', { class: 'btn ghost', type: 'button', onClick: () => finish() }, 'Tout révéler');
    const wrap = h('div', { class: 'rv', tabindex: '0', onClick: advance }, count, host, info, dots);
    stage.replaceChildren(wrap);
    ctrl.replaceChildren(skip, h('p', { class: 'muted small' }, 'Clique, Espace ou → pour continuer'));
    const onKey = (e) => { if (['ArrowRight', ' ', 'Enter'].includes(e.key) && document.body.contains(wrap)) { e.preventDefault(); advance(); } };
    document.addEventListener('keydown', onKey);
    cleanups.push(() => document.removeEventListener('keydown', onKey));
    wrap.focus({ preventScroll: true });
    show();

    function show() {
      const c = pack[i];
      const front = pcard(c, { large: true, foil: c.foil });
      const back = h('div', { class: 'cardback' }, h('span', {}, 'HF'));
      cur = h('div', { class: 'flip' }, h('div', { class: 'flip-in' }, back, h('div', { class: 'flip-front' }, front)));
      host.replaceChildren(cur);
      cur.classList.add('deal');
      info.replaceChildren(h('p', { class: 'muted' }, 'Touche la carte pour la retourner'));
      count.textContent = `${i + 1} / ${pack.length}`;
      [...dots.children].forEach((d, k) => d.className = k < i ? 'done' : k === i ? 'now' : '');
      flipped = false;
    }
    function flip() {
      const c = pack[i];
      cur.classList.add('flipped');
      flipped = true;
      const rank = TIER_RANK[tierOf(c)] ?? 0;
      if (rank >= 4) { cur.classList.add('hit'); burst(host, 20 + rank * 6); }
      info.replaceChildren(h('b', {}, c.n), h('span', { class: `chip tier-${tierOf(c)}` }, c.r || TIER_LABEL[tierOf(c)]), h('span', { class: 'price' }, eur(c.t)));
    }
    function advance() {
      if (locked) return;
      locked = true; setTimeout(() => (locked = false), 380);
      if (!flipped) flip();
      else if (i < pack.length - 1) { i++; show(); }
      else finish();
    }
    function finish() {
      document.removeEventListener('keydown', onKey);
      summary([pack], true);
    }
  }

  // ---- Ouverture rapide ---------------------------------------------------
  function openQuick(n) {
    if (busy || !cards) return;
    busy = true;
    const packs = Array.from({ length: n }, () => openPack(B.game, cards));
    summary(packs, false);
  }

  // ---- Résumé ---------------------------------------------------------------
  function summary(packs, single) {
    const all = packs.flat();
    const total = packs.reduce((s, p) => s + packValue(p), 0);
    const cost = B.price * packs.length;
    const net = total - cost;
    const unpriced = all.filter((c) => c.t == null).length;
    const gs = store.get('bstats', { opened: 0, spent: 0, value: 0 });
    gs.opened += packs.length; gs.spent += cost; gs.value += total;
    store.set('bstats', gs);
    drawStats();

    const sorted = [...all].sort((a, b) => (b.t || 0) - (a.t || 0));
    const shownCards = single ? all : sorted.slice(0, 18);
    const best = sorted[0];

    const grid = h('div', { class: single ? 'pull-grid' : 'pull-grid quick' }, shownCards.map((c) => {
      const el = h('button', { class: 'pull', type: 'button', onClick: () => openCardModal(c), 'aria-label': `${c.n} ${eur(c.t)}` }, pcard(c, { foil: c.foil }), h('span', { class: 'pull-price' }, eur(c.t)));
      return el;
    }));
    stage.replaceChildren(
      h('div', { class: 'sum' },
        h('div', { class: 'sum-head' },
          h('div', {}, h('small', {}, single ? 'Valeur du booster' : `${packs.length} boosters · valeur totale`), h('b', { class: 'big-price' }, eur(total))),
          h('div', { class: net >= 0 ? 'pos' : 'neg' }, h('small', {}, `Bilan (coût ${eur(cost)})`), h('b', {}, (net >= 0 ? '+' : '') + eur(net)), h('em', {}, cost ? pct(net / cost) : '')),
          best ? h('div', {}, h('small', {}, 'Meilleure carte'), h('b', {}, best.n), h('em', {}, eur(best.t))) : null),
        single ? null : h('p', { class: 'muted small' }, `Les ${shownCards.length} cartes les plus chères sur ${all.length} tirées.`),
        unpriced > all.length * 0.3 ? h('p', { class: 'warn small' }, `${unpriced} cartes sans prix : le total est sous-estimé (voir README, mise à jour des données).`) : null,
        grid));
    ctrl.replaceChildren(
      h('button', { class: 'btn primary', type: 'button', onClick: () => { addToDeck(all); toast(`${all.length} cartes ajoutées au deck`); } }, `+ Tout ajouter au deck (${all.length})`),
      ...(single ? [] : [h('button', { class: 'btn ghost', type: 'button', onClick: () => { const hits = sorted.filter((c) => (TIER_RANK[tierOf(c)] ?? 0) >= 3); addToDeck(hits); toast(`${hits.length} belles cartes ajoutées`); } }, 'Ajouter seulement les hits')]),
      h('button', { class: 'btn ghost', type: 'button', onClick: () => { busy = false; idle(); } }, 'Nouveau booster'));
    busy = false;
  }

  function drawStats() {
    const g = store.get('bstats', { opened: 0, spent: 0, value: 0 });
    if (!g.opened) { stats.replaceChildren(); return; }
    const net = g.value - g.spent;
    stats.replaceChildren(
      h('small', {}, 'Bilan cumulé de tes ouvertures'),
      h('div', { class: 'session-row' },
        h('span', {}, `${g.opened} boosters`), h('span', {}, `dépensé ${eur(g.spent)}`), h('span', {}, `valeur ${eur(g.value)}`),
        h('b', { class: net >= 0 ? 'pos' : 'neg' }, (net >= 0 ? '+' : '') + eur(net))),
      h('button', { class: 'link', type: 'button', onClick: () => { store.del('bstats'); drawStats(); } }, 'remettre à zéro'));
  }

  return () => cleanups.forEach((f) => f());
}
