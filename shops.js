// Page "Boutiques" : annuaire belge + liens utiles
import { h, store, ICONS } from './util.js';
import { loadShops } from './ui.js';

const KIND = { boutique: 'Boutique physique', 'en ligne': 'Boutique en ligne', chaine: 'Chaîne belge', marche: 'Marketplace', outil: 'Outil de suivi' };

export async function render(root) {
  const S = { game: 'all', region: 'all', ...store.get('shopview', {}) };
  const page = h('section', { class: 'page shops' });
  root.replaceChildren(page);
  const shops = await loadShops();
  draw();

  function draw() {
    store.set('shopview', S);
    const national = (s) => !s.region || /^(toute|livre)/i.test(s.region);
    const regions = [...new Set(shops.filter((s) => !national(s)).map((s) => s.region))];
    let list = shops.filter((s) => (S.game === 'all' || !s.games || s.games.includes(S.game)) && (S.region === 'all' || s.region === S.region || national(s)));
    const sel = (opts, v, set, label) => h('label', { class: 'field' }, h('small', {}, label),
      h('select', { onChange: (e) => { set(e.target.value); draw(); } }, opts.map(([k, l]) => h('option', { value: k, selected: k === v }, l))));

    page.replaceChildren(
      h('header', { class: 'page-head' }, h('div', {},
        h('h1', {}, 'Où acheter en Belgique'),
        h('p', { class: 'lead' }, 'Boutiques et places de marché belges (ou livrant en Belgique) repérées pour Pokémon et Riftbound. Le site ne peut pas lire leurs stocks : chaque fiche renvoie vers le magasin ou une recherche ciblée.'))),
      h('div', { class: 'controls' },
        sel([['all', 'Tous les jeux'], ['pk', 'Pokémon'], ['rb', 'Riftbound']], S.game, (v) => (S.game = v), 'Jeu'),
        sel([['all', 'Toute la Belgique'], ...regions.map((r) => [r, r])], S.region, (v) => (S.region = v), 'Région')),
      h('div', { class: 'shop-grid' }, list.map(card)),
      h('p', { class: 'muted small foot-note' }, 'Liste à compléter selon tes habitudes : édite data/shops.json (nom, ville, domaine, jeux). Les mentions « à vérifier » signalent une gamme que je n’ai pas pu confirmer sur le site du magasin.'));
  }

  function card(s) {
    const href = s.url || `https://www.google.com/search?q=${encodeURIComponent([s.name, s.city, 'cartes TCG'].filter(Boolean).join(' '))}`;
    return h('article', { class: `shop kind-${(s.kind || '').replace(' ', '-')}` },
      h('div', { class: 'shop-top' }, h('span', { class: 'chip' }, KIND[s.kind] || s.kind), s.verify ? h('span', { class: 'chip warn' }, 'à vérifier') : null),
      h('h3', {}, s.name),
      h('p', { class: 'muted small' }, [s.city, s.region].filter(Boolean).join(' · ') || 'Livraison en Belgique'),
      h('p', {}, s.note),
      h('div', { class: 'chips' }, (s.games || []).map((g) => h('span', { class: `chip game-${g}` }, g === 'pk' ? 'Pokémon' : 'Riftbound'))),
      h('a', { class: 'btn ghost', href, target: '_blank', rel: 'noopener' }, s.url ? 'Ouvrir le site ' : 'Rechercher ', h('span', { html: ICONS.ext })));
  }
}
