# HoloFlip BE — radar de prix TCG (Pokémon + Riftbound)

Site statique privé (HTML/CSS/JS, aucune installation) :

- **Bonnes affaires** : cartes dont le prix Cardmarket (€) est sous leur moyenne 30 jours, triées par « meilleure opportunité » ; mode Hausses, suivi ★, calculateur de marge (commission + port) et liens vers des boutiques belges.
- **Booster** : ouverture animée avec les vraies images, effet holo, bilan valeur/coût ; ouverture rapide ×6 à ×100 ; ajout au **deck**.
- **Mon deck** : classeur local avec valeur estimée, export CSV.
- **Scanner** : caméra ou photo → OCR (nom + numéro) → carte et prix.
- **Boutiques** : annuaire belge modifiable dans `data/shops.json`.

## Mise en ligne (GitHub Pages)

1. Décompresse le zip, crée un dépôt GitHub (privé ou public) et pousse le contenu.
2. `Settings → Pages` : source = branche `main`, dossier `/ (root)`.
   *Un dépôt privé avec Pages demande un plan GitHub payant ; sinon utilise un dépôt public (le site contient `noindex`, mais l'URL reste accessible à qui la connaît).*
3. `Settings → Actions → General → Workflow permissions` : « Read and write ».
4. Onglet **Actions → Mise à jour des prix → Run workflow** pour remplir les données la première fois. Ensuite : automatique toutes les 6 h.
5. Optionnel : clé gratuite https://dev.pokemontcg.io à mettre dans `Settings → Secrets → POKEMONTCG_API_KEY` (moins de timeouts).

En local : `python3 -m http.server` dans le dossier, puis http://localhost:8000. Le scanner caméra exige HTTPS ou localhost.

Tant que les données ne sont pas générées, le bouton « Charger en direct » de la page Bonnes affaires récupère les données depuis ton navigateur.

## Rafraîchissement

- `scripts/update_data.py` (GitHub Action toutes les 6 h) écrit `data/*.json`.
- Le site vérifie `data/meta.json` toutes les 20 min et au retour sur l'onglet, puis recharge les prix s'ils ont changé.
- Cardmarket ne publie ses prix qu'une fois par jour environ : lancer plus souvent n'apporte pas de données plus fraîches.

## Ce qui est vérifié et ce qui ne l'est pas

- **Testé** : tout le front (navigation, filtres, fiche carte, booster, deck, scanner en saisie manuelle, mobile) dans un vrai navigateur, **avec des données factices**.
- **Non testé** : le script de mise à jour contre les vraies API (le sandbox de création n'avait pas d'accès réseau). Pokémon utilise l'API pokemontcg.io (prix Cardmarket intégrés). Si l'Action échoue, ouvre son journal et envoie-moi l'erreur.
- **Riftbound** : cartes et images via Riftcodex ; les prix viennent des fichiers publics de Cardmarket, avec détection automatique de la catégorie et association par nom. C'est la partie la plus fragile : l'association est volontairement prudente, donc certaines versions alternatives peuvent rester sans prix. Si la détection échoue, renseigne la variable `CARDMARKET_RIFTBOUND_ID` (`Settings → Variables`).
- **Scanner** : l'OCR (Tesseract.js, chargé depuis un CDN au premier scan) dépend de la lumière et des reflets ; la saisie manuelle sert de secours. Non testé sur une vraie carte physique.
- **Boutiques** : liste de départ tirée de pages publiques ; les entrées marquées « à vérifier » sont à confirmer. Le site ne lit pas les stocks des magasins.
- Les taux d'ouverture des boosters sont des approximations.

## Acheter bas / revendre

Une chute de prix n'est pas une garantie de rebond (réimpression, fin de hype). Regarde la moyenne 7 j, le badge « rebond » et la marge nette du calculateur avant d'acheter. Les prix sont indicatifs, pas des conseils financiers.
