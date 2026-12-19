// Page "Mon deck" : classeur des cartes tirées / ajoutées, avec valeur estimée
import { h, eur, store, tierOf, TIER_RANK, GAMES, toast } from './util.js';
import { loadCards } from './data.js';
import { pcard, openCardModal } from './ui.js';
import { getDeck, setQty, clearDeck } from './deckstore.js';

export async function render(root, ctx) {
  const S = { game: 'all', sort: 'value', ...store.get('deckview', {}) };
  const page = h('section', { class: 'page deck' });
  root.replaceChildren(page);

  // Re-cote avec les prix les plus récents quand la carte est dans les données
  const fresh = new Map();
  for (const g of ['pk', 'rb']) {
    const d = await loadCards(g);
    for (const c of d.cards) if (c.t != null) fresh.set(`${c.g}:${c.id}`, c);
  }
  draw();

  function entries() {
    const d = getDeck();
    return Object.entries(d).map(([k, e]) => {
      const f = fresh.get(k);
      const c = f ? { ...e.c, t: f.t, a1: f.a1, a7: f.a7, a30: f.a30, lo: f.lo, url: f.url || e.c.url } : e.c;
      return { k, c, q: e.q, at: e.at };
    });
  }

  function draw() {
    store.set('deckview', S);
    let list = entries();
    const totalCards = list.reduce((s, e) => s + e.q, 0);
    const totalValue = list.reduce((s, e) => s + (e.c.t || 0) * e.q, 0);
    if (S.game !== 'all') list = list.filter((e) => e.c.g === S.game);
    const sorters = {
      value: (a, b) => (b.c.t || 0) * b.q - (a.c.t || 0) * a.q,
      price: (a, b) => (b.c.t || 0) - (a.c.t || 0),
      rarity: (a, b) => (TIER_RANK[tierOf(b.c)] ?? 0) - (TIER_RANK[tierOf(a.c)] ?? 0) || (b.c.t || 0) - (a.c.t || 0),
      recent: (a, b) => b.at - a.at,
      name: (a, b) => a.c.n.localeCompare(b.c.n),
    };
    list.sort(sorters[S.sort]);

    const head = h('header', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Mon deck'), h('p', { class: 'lead' }, 'Les cartes tirées dans le simulateur ou ajoutées à la main. Stocké dans ce navigateur uniquement.')),
      h('div', { class: 'head-ctrl' },
        h('div', { class: 'seg big' }, [['all', 'Tout'], ['pk', 'Pokémon'], ['rb', 'Riftbound']].map(([v, l]) =>
          h('button', { type: 'button', class: S.game === v ? 'on' : '', onClick: () => { S.game = v; draw(); } }, l)))));

    if (!totalCards) {
      page.replaceChildren(head, h('div', { class: 'empty' }, h('h2', {}, 'Ton deck est vide'),
        h('p', {}, 'Ouvre un booster dans l’onglet Booster, ou ajoute une carte depuis sa fiche.'),
        h('a', { class: 'btn primary', href: '#/booster' }, 'Ouvrir un booster')));
      return;
    }

    const kpis = h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('small', {}, 'Cartes'), h('b', {}, String(totalCards)), h('span', { class: 'muted small' }, `${Object.keys(getDeck()).length} différentes`)),
      h('div', { class: 'kpi' }, h('small', {}, 'Valeur estimée'), h('b', {}, eur(totalValue)), h('span', { class: 'muted small' }, 'prix tendance Cardmarket')));

    const sortSel = h('select', { 'aria-label': 'Trier', onChange: (e) => { S.sort = e.target.value; draw(); } },
      [['value', 'Valeur totale'], ['price', 'Prix unitaire'], ['rarity', 'Rareté'], ['recent', 'Ajout récent'], ['name', 'Nom']].map(([v, l]) => h('option', { value: v, selected: S.sort === v }, l)));
    const tools = h('div', { class: 'controls' },
      h('label', { class: 'field' }, h('small', {}, 'Trier par'), sortSel),
      h('button', { class: 'btn ghost', type: 'button', onClick: exportCsv }, 'Exporter CSV'),
      h('button', { class: 'btn ghost danger', type: 'button', onClick: () => { if (confirm('Vider tout le deck ?')) { clearDeck(); draw(); } } }, 'Vider'));

    const grid = h('div', { class: 'grid deck-grid' }, list.map(({ k, c, q }) =>
      h('article', { class: 'tile deck-tile' },
        h('div', { class: 'tile-img', onClick: () => openCardModal(c), role: 'button', tabindex: '0' }, pcard(c)),
        h('div', { class: 'tile-body' },
          h('h3', { title: c.n }, c.n),
          h('p', { class: 'muted small' }, [c.setName, c.num != null ? `#${c.num}` : null].filter(Boolean).join(' · ')),
          h('div', { class: 'tile-prices' }, h('b', {}, eur(c.t)), q > 1 ? h('span', { class: 'was' }, `× ${q} = ${eur((c.t || 0) * q)}`) : null),
          h('div', { class: 'qty' },
            h('button', { type: 'button', 'aria-label': 'Retirer un exemplaire', onClick: () => { setQty(k, q - 1); draw(); } }, '−'),
            h('span', {}, String(q)),
            h('button', { type: 'button', 'aria-label': 'Ajouter un exemplaire', onClick: () => { setQty(k, q + 1); draw(); } }, '+'))))));
    page.replaceChildren(head, kpis, tools, list.length ? grid : h('div', { class: 'empty small' }, h('p', {}, 'Rien dans cette catégorie.')));
  }

  function exportCsv() {
    const rows = [['jeu', 'id', 'nom', 'extension', 'numero', 'rarete', 'quantite', 'prix_tendance_eur']];
    for (const { c, q } of entries()) rows.push([GAMES[c.g].label, c.id, c.n, c.setName || '', c.num ?? '', c.r || '', q, c.t ?? '']);
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: 'holoflip-deck.csv' });
    document.body.append(a); a.click(); a.remove();
    toast('CSV exporté');
  }
}
