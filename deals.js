// Page "Bonnes affaires" : cartes dont le prix chute (ou monte) par rapport à leur moyenne 30 jours
import { h, eur, pct, store, tierOf, TIER_LABEL, TIER_RANK, derive, timeAgo, GAMES, toast } from './util.js';
import { loadCards, liveBootstrap } from './data.js';
import { tile, openCardModal } from './ui.js';
import { getWatch, watchKey } from './deckstore.js';

const PAGE = 48;

export async function render(root, ctx) {
  const S = { game: 'pk', mode: 'drop', minPrice: 5, minPct: 10, sort: 'score', q: '', rarity: '', watch: false, ...store.get('deals', {}) };
  const save = () => store.set('deals', S);
  let shown = PAGE;

  const page = h('section', { class: 'page deals' });
  root.replaceChildren(page);

  const data = await loadCards(S.game);
  ctx.setStatus(data);
  draw(data);

  function seg(options, value, onPick, cls = '') {
    return h('div', { class: `seg ${cls}`, role: 'group' },
      options.map(([v, label]) => h('button', { type: 'button', class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onClick: () => onPick(v) }, label)));
  }
  function select(opts, value, onPick, label) {
    const s = h('select', { 'aria-label': label, onChange: (e) => onPick(e.target.value) },
      opts.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
    return h('label', { class: 'field' }, h('small', {}, label), s);
  }

  async function changeGame(g) {
    S.game = g; shown = PAGE; save();
    page.classList.add('loading');
    const d = await loadCards(g);
    ctx.setStatus(d);
    draw(d);
  }

  function filtered(cards) {
    const watch = getWatch();
    const q = S.q.trim().toLowerCase();
    let list = cards.filter((c) => c.t != null && c.a30 != null);
    if (S.watch) list = list.filter((c) => watch.has(watchKey(c)));
    else list = list.filter((c) => c.a30 >= S.minPrice);
    if (q) list = list.filter((c) => (c.n + ' ' + (c.setName || '')).toLowerCase().includes(q));
    if (S.rarity) list = list.filter((c) => tierOf(c) === S.rarity);
    if (!S.watch) {
      const thr = S.minPct / 100;
      list = list.filter((c) => {
        const d30 = derive(c).d30;
        return d30 != null && (S.mode === 'drop' ? d30 <= -thr : d30 >= thr);
      });
    }
    const dir = S.mode === 'drop' ? 1 : -1;
    const by = {
      score: (a, b) => derive(b).score - derive(a).score,
      pct: (a, b) => (derive(a).d30 - derive(b).d30) * dir,
      gap: (a, b) => Math.abs(derive(b).gap) - Math.abs(derive(a).gap),
      price: (a, b) => b.t - a.t,
    }[S.sort];
    return list.sort(by);
  }

  function draw(d) {
    page.classList.remove('loading');
    const cards = d.cards;
    const hasPrices = cards.some((c) => c.t != null);

    const head = h('header', { class: 'page-head' },
      h('div', {},
        h('h1', {}, S.mode === 'drop' ? 'Cartes en chute de prix' : 'Cartes en hausse'),
        h('p', { class: 'lead' }, S.mode === 'drop'
          ? 'Prix Cardmarket (€) sous leur moyenne des 30 derniers jours : les candidats à acheter avant le rebond.'
          : 'Cartes qui montent : à vendre ou à surveiller. Compare toujours à la moyenne 7 j avant d’acheter.')),
      h('div', { class: 'head-ctrl' },
        seg([['pk', 'Pokémon'], ['rb', 'Riftbound']], S.game, changeGame, 'big'),
        seg([['drop', '↘ Chutes'], ['rise', '↗ Hausses']], S.mode, (v) => { S.mode = v; shown = PAGE; save(); draw(d); }, 'big')));

    if (!cards.length) { page.replaceChildren(head, emptyState(d)); return; }
    if (!hasPrices) { page.replaceChildren(head, noPriceState()); return; }

    const list = filtered(cards);
    const tiers = [...new Set(cards.map(tierOf))].sort((a, b) => (TIER_RANK[a] ?? 0) - (TIER_RANK[b] ?? 0));

    const top = list.slice(0, 10);
    const potential = top.reduce((s, c) => s + (derive(c).gap || 0), 0);
    const best = list[0];
    const kpis = h('div', { class: 'kpis' },
      kpi('Résultats', String(list.length), S.watch ? 'cartes suivies' : `filtre ${S.mode === 'drop' ? '≤ −' : '≥ +'}${S.minPct} %`),
      kpi('Meilleure opportunité', best ? best.n : '—', best ? `${pct(derive(best).d30)} · écart ${eur(Math.abs(derive(best).gap))}` : ''),
      kpi('Écart cumulé du top 10', eur(Math.abs(potential)), 'vs moyenne 30 j'),
      kpi('Données', d.updated ? timeAgo(d.updated) : '—', d.source === 'live' ? 'mode direct (navigateur)' : 'mise à jour auto'));

    const controls = h('div', { class: 'controls' },
      h('label', { class: 'field grow' }, h('small', {}, 'Recherche'),
        h('input', { type: 'search', placeholder: 'Nom de carte ou d’extension…', value: S.q, onInput: (e) => { S.q = e.target.value; shown = PAGE; save(); redrawGrid(); } })),
      select([[1, '≥ 1 €'], [2, '≥ 2 €'], [5, '≥ 5 €'], [10, '≥ 10 €'], [20, '≥ 20 €'], [50, '≥ 50 €'], [100, '≥ 100 €']], S.minPrice, (v) => { S.minPrice = +v; shown = PAGE; save(); draw(d); }, 'Valeur min. (moy. 30 j)'),
      select([[5, '5 %'], [10, '10 %'], [15, '15 %'], [20, '20 %'], [30, '30 %'], [40, '40 %']], S.minPct, (v) => { S.minPct = +v; shown = PAGE; save(); draw(d); }, S.mode === 'drop' ? 'Chute min.' : 'Hausse min.'),
      select([['score', 'Meilleure opportunité'], ['pct', 'Variation %'], ['gap', 'Écart en €'], ['price', 'Prix']], S.sort, (v) => { S.sort = v; save(); draw(d); }, 'Trier par'),
      select([['', 'Toutes'], ...tiers.map((t) => [t, TIER_LABEL[t] || t])], S.rarity, (v) => { S.rarity = v; shown = PAGE; save(); draw(d); }, 'Rareté'),
      h('button', { class: 'btn ghost' + (S.watch ? ' on' : ''), type: 'button', onClick: () => { S.watch = !S.watch; save(); draw(d); } }, '★ Suivi'));

    const gridHost = h('div', { class: 'grid-host' });
    page.replaceChildren(head, kpis, controls, gridHost);
    redrawGrid();

    function redrawGrid() {
      const l = filtered(cards);
      const grid = h('div', { class: 'grid' }, l.slice(0, shown).map((c) => tile(c, (card) => openCardModal(card), () => S.watch && draw(d))));
      const more = l.length > shown ? h('button', { class: 'btn ghost more', type: 'button', onClick: () => { shown += PAGE; redrawGrid(); } }, `Voir plus (${l.length - shown})`) : null;
      gridHost.replaceChildren(...[l.length ? grid : h('div', { class: 'empty small' }, h('p', {}, S.watch ? 'Aucune carte suivie pour l’instant — clique sur ★ dans une tuile.' : 'Aucune carte ne correspond à ces filtres. Baisse le seuil de chute ou la valeur minimale.')), more].filter(Boolean));
    }
  }

  function kpi(label, value, sub) {
    return h('div', { class: 'kpi' }, h('small', {}, label), h('b', { title: value }, value), h('span', { class: 'muted small' }, sub));
  }

  function noPriceState() {
    return h('div', { class: 'empty' },
      h('h2', {}, 'Pas encore de prix pour Riftbound'),
      h('p', {}, 'Les cartes sont chargées, mais aucun prix Cardmarket n’a pu être associé. Lance la mise à jour (Action GitHub ou scripts/update_data.py) : le script détecte tout seul la catégorie Riftbound de Cardmarket.'),
      h('p', { class: 'muted small' }, 'Voir le README, section « Riftbound ».'));
  }

  function emptyState(d) {
    const btn = h('button', { class: 'btn primary', type: 'button' }, `Charger les ${GAMES[S.game].label} en direct`);
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const nd = await liveBootstrap(S.game, (m) => (btn.textContent = m));
        ctx.setStatus(nd);
        draw(nd);
        toast('Données chargées en direct');
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'Échec — réessayer';
        toast('Impossible de joindre l’API : ' + (e.message || e));
      }
    });
    return h('div', { class: 'empty' },
      h('h2', {}, 'Aucune donnée pour le moment'),
      h('p', {}, 'Les fichiers data/*.json sont vides : ils sont remplis par le script de mise à jour (toutes les 6 h via GitHub Actions, ou à la main).'),
      h('div', { class: 'actions center' }, btn),
      h('p', { class: 'muted small' }, S.game === 'pk'
        ? 'Le mode direct récupère les ~1000 cartes Pokémon les plus chères depuis ton navigateur. Pratique pour tester avant la première mise à jour.'
        : 'Le mode direct charge les cartes Riftbound (sans prix : les prix viennent du script de mise à jour).'));
  }
}
