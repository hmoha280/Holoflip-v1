#!/usr/bin/env python3
"""
Met à jour data/*.json pour HoloFlip (Python 3.9+, aucune dépendance externe).

  python3 scripts/update_data.py            # tout
  python3 scripts/update_data.py pk         # Pokémon seulement
  python3 scripts/update_data.py rb         # Riftbound seulement

Sources
  - Pokémon   : API pokemontcg.io (images + prix Cardmarket EUR : trend, avg1, avg7, avg30)
  - Riftbound : API Riftcodex (cartes + images) + fichiers « price guide » publics de Cardmarket

Variables d'environnement optionnelles
  POKEMONTCG_API_KEY        clé gratuite (dev.pokemontcg.io) : moins de timeouts
  CARDMARKET_RIFTBOUND_ID   idGame Cardmarket de Riftbound (sinon détecté automatiquement)
  PK_MIN_TREND              prix tendance minimum des cartes Pokémon gardées (défaut 3 €)
  PK_SET_COUNT              nombre d'extensions Pokémon pour le simulateur (défaut 8)
"""
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
FLAT = os.path.exists(os.path.join(HERE, "index.html"))  # tous les fichiers à la racine
ROOT = HERE if FLAT else os.path.dirname(HERE)
DATA = ROOT if FLAT else os.path.join(ROOT, "data")
SETS_DIR = DATA if FLAT else os.path.join(DATA, "sets")

PK_API = "https://api.pokemontcg.io/v2"
RB_API = "https://api.riftcodex.com"
CM_BASE = "https://downloads.s3.cardmarket.com/productCatalog"
PK_CM_GAME_ID = 6  # Pokémon sur Cardmarket

PK_SELECT = "id,name,number,rarity,supertype,set,images,cardmarket"
PK_MIN_TREND = float(os.environ.get("PK_MIN_TREND", "3"))
PK_SET_COUNT = int(os.environ.get("PK_SET_COUNT", "8"))
UA = {"User-Agent": "HoloFlip/1.0 (+private price radar)", "Accept": "application/json"}


def log(*a):
    print(*a, flush=True)


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch(url, headers=None, retries=4, timeout=90):
    h = dict(UA)
    if headers:
        h.update(headers)
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (400, 401, 403, 404):
                break
        except Exception as e:  # timeout, reset...
            last = e
        time.sleep(2 + i * 3)
    raise RuntimeError(f"{url} -> {last}")


def pk_headers():
    k = os.environ.get("POKEMONTCG_API_KEY")
    return {"X-Api-Key": k} if k else {}


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def base_name(s):
    """Nom sans les mentions entre parenthèses/crochets, ex. « Jinx (V.2) » -> « jinx »."""
    return norm(re.sub(r"[\(\[].*?[\)\]]", " ", s or ""))


def num(v):
    return round(float(v), 2) if isinstance(v, (int, float)) else None


# --------------------------------------------------------------------------
# Pokémon
# --------------------------------------------------------------------------
def pk_compact(c):
    cm = c.get("cardmarket") or {}
    p = cm.get("prices") or {}
    s = c.get("set") or {}
    im = c.get("images") or {}
    return {
        "g": "pk", "id": c["id"], "n": c["name"], "num": c.get("number"), "set": s.get("id"), "setName": s.get("name"),
        "tot": s.get("printedTotal"), "r": c.get("rarity"), "sp": c.get("supertype"),
        "img": im.get("small"), "imgL": im.get("large"),
        "t": num(p.get("trendPrice")), "a1": num(p.get("avg1")), "a7": num(p.get("avg7")), "a30": num(p.get("avg30")),
        "lo": num(p.get("lowPrice")), "url": cm.get("url"), "upd": cm.get("updatedAt"),
    }


def pk_query(q, order=None):
    out, page = [], 1
    while True:
        params = {"q": q, "pageSize": 250, "page": page, "select": PK_SELECT}
        if order:
            params["orderBy"] = order
        d = fetch(f"{PK_API}/cards?{urllib.parse.urlencode(params)}", pk_headers(), timeout=120)
        rows = d.get("data", [])
        out.extend(rows)
        log(f"   page {page}: +{len(rows)} (total {len(out)})")
        if len(rows) < 250 or page >= 60:
            break
        page += 1
    return out


def update_pokemon():
    log(f"== Pokémon : cartes avec prix tendance ≥ {PK_MIN_TREND} €")
    rows = pk_query(f"cardmarket.prices.trendPrice:[{PK_MIN_TREND} TO *]", order="-cardmarket.prices.trendPrice")
    cards = [pk_compact(c) for c in rows]
    cards = [c for c in cards if c["t"] is not None]
    if not cards:
        raise RuntimeError("aucune carte Pokémon reçue")
    write_json(os.path.join(DATA, "pokemon-cards.json"), {"updated": now_iso(), "cards": cards})
    log(f"   -> {len(cards)} cartes écrites")

    # Extensions récentes pour le simulateur (toutes les cartes, même peu chères)
    log("== Pokémon : extensions pour le simulateur")
    sets_resp = fetch(f"{PK_API}/sets?orderBy=-releaseDate&pageSize=40", pk_headers())
    sets = []
    for s in sets_resp.get("data", []):
        if (s.get("printedTotal") or 0) < 60 or re.search(r"promo|mcdonald|trick|pop series|trainer gallery", s.get("name", ""), re.I):
            continue
        sets.append(s)
        if len(sets) >= PK_SET_COUNT:
            break
    entries = []
    for s in sets:
        try:
            rows = pk_query(f"set.id:{s['id']}")
        except Exception as e:
            log(f"   ! {s['id']} ignoré : {e}")
            continue
        fn = f"pk-{s['id']}.json"
        write_json(os.path.join(SETS_DIR, fn), {"updated": now_iso(), "cards": [pk_compact(c) for c in rows]})
        entries.append({"g": "pk", "id": s["id"], "name": s["name"], "series": s.get("series"), "date": s.get("releaseDate"),
                        "logo": (s.get("images") or {}).get("logo"), "total": s.get("printedTotal"), "file": fn})
    return entries


# --------------------------------------------------------------------------
# Riftbound
# --------------------------------------------------------------------------
def rb_fetch_all(path, params=None):
    items, page, size = [], 1, 100
    while page < 80:
        q = urllib.parse.urlencode({**(params or {}), "size": size, "page": page})
        try:
            d = fetch(f"{RB_API}/{path}?{q}")
        except RuntimeError:
            if size > 50:
                size = 50
                continue
            raise
        items.extend(d.get("items", []))
        if page >= (d.get("pages") or 1):
            break
        page += 1
    return items


def rb_compact(c):
    cl, md, st = c.get("classification") or {}, c.get("metadata") or {}, c.get("set") or {}
    img = (c.get("media") or {}).get("image_url")
    return {
        "g": "rb", "id": c.get("riftbound_id"), "n": c.get("name"), "num": c.get("collector_number"),
        "set": (st.get("set_id") or "").lower(), "setName": st.get("label"), "r": cl.get("rarity"), "type": cl.get("type"),
        "sup": cl.get("supertype"), "dom": cl.get("domain") or [],
        "alt": bool(md.get("alternate_art") or md.get("overnumbered") or md.get("signature")),
        "img": img, "imgL": img, "tp": c.get("tcgplayer_id"),
        "t": None, "a1": None, "a7": None, "a30": None, "lo": None, "url": None,
    }


def cm_list(kind, game_id, key):
    """kind = 'productList/products_singles' ou 'priceGuide/price_guide'."""
    d = fetch(f"{CM_BASE}/{kind}_{game_id}.json", timeout=180, retries=2)
    if isinstance(d, list):
        return d
    return d.get(key) or d.get("products") or d.get("priceGuides") or []


def detect_riftbound_game(rb_names, meta):
    forced = os.environ.get("CARDMARKET_RIFTBOUND_ID") or meta.get("cmRiftboundGameId")
    if forced:
        return int(forced)
    log("   détection de l'idGame Riftbound sur Cardmarket (une seule fois)…")
    for gid in range(40, 0, -1):  # le jeu le plus récent a l'identifiant le plus élevé
        try:
            prods = cm_list("productList/products_singles", gid, "products")
        except Exception:
            continue
        names = {base_name(p.get("name")) for p in prods if p.get("name")}
        if not names:
            continue
        overlap = len(names & rb_names) / max(1, len(rb_names))
        log(f"   idGame {gid}: {len(prods)} produits, recouvrement {overlap:.0%}")
        if overlap >= 0.35:
            return gid
    return None


def attach_riftbound_prices(cards, sets_raw, meta):
    rb_names = {base_name(c["n"]) for c in cards}
    gid = detect_riftbound_game(rb_names, meta)
    if gid is None:
        log("   ! catégorie Riftbound introuvable sur Cardmarket : cartes sans prix")
        return 0
    meta["cmRiftboundGameId"] = gid
    prods = cm_list("productList/products_singles", gid, "products")
    guides = {g.get("idProduct"): g for g in cm_list("priceGuide/price_guide", gid, "priceGuides")}
    log(f"   Cardmarket idGame {gid}: {len(prods)} produits, {len(guides)} prix")

    set_exp = {}
    for s in sets_raw:
        ids = s.get("cardmarket_id")
        ids = ids if isinstance(ids, list) else ([ids] if ids else [])
        set_exp[(s.get("set_id") or "").lower()] = {int(i) for i in ids if str(i).isdigit()}

    by_exp, by_name = {}, {}
    for p in prods:
        b = base_name(p.get("name"))
        by_exp.setdefault((p.get("idExpansion"), b), []).append(p)
        by_name.setdefault(b, []).append(p)
    for lst in list(by_exp.values()) + list(by_name.values()):
        lst.sort(key=lambda p: p.get("idProduct") or 0)

    by_set = {}
    for c in cards:
        by_set.setdefault((c["set"], base_name(c["n"])), []).append(c)

    priced = 0
    for (set_id, b), group in by_set.items():
        group.sort(key=lambda c: (c["alt"], c["num"] or 0))
        cands = []
        for e in set_exp.get(set_id, ()):
            cands += by_exp.get((e, b), [])
        if not cands and len(by_name.get(b, [])) == 1:
            cands = by_name[b]  # nom unique dans tout le jeu
        for i, c in enumerate(group):
            # on n'attribue de prix que si l'association est sûre : 1 pour 1, ou la 1re version pour la carte normale
            if len(cands) == len(group):
                p = cands[i]
            elif i == 0 and not c["alt"] and cands:
                p = cands[0]
            else:
                continue
            g = guides.get(p.get("idProduct"))
            if not g:
                continue
            c["t"], c["a1"], c["a7"], c["a30"], c["lo"] = (num(g.get("trend")), num(g.get("avg1")), num(g.get("avg7")),
                                                           num(g.get("avg30")), num(g.get("low")))
            c["url"] = f"https://www.cardmarket.com/fr/Riftbound/Products/Singles?idProduct={p.get('idProduct')}"
            if c["t"] is not None:
                priced += 1
    return priced


def update_riftbound(meta):
    log("== Riftbound : cartes (Riftcodex)")
    raw = rb_fetch_all("cards")
    cards = [rb_compact(c) for c in raw if c.get("riftbound_id")]
    if not cards:
        raise RuntimeError("aucune carte Riftbound reçue")
    log(f"   {len(cards)} cartes")
    sets_raw = rb_fetch_all("sets")
    try:
        priced = attach_riftbound_prices(cards, sets_raw, meta)
        log(f"   -> {priced} cartes avec prix Cardmarket")
    except Exception as e:
        log(f"   ! prix Riftbound indisponibles : {e}")
    write_json(os.path.join(DATA, "riftbound-cards.json"), {"updated": now_iso(), "cards": cards})

    entries = []
    for s in sets_raw:
        sid = (s.get("set_id") or "").lower()
        label = s.get("label") or s.get("name")
        if not sid or re.search(r"promo|proving|organized|token", f"{s.get('name', '')} {label}", re.I) or (s.get("card_count") or 0) < 80:
            continue
        sub = [c for c in cards if c["set"] == sid]
        if not sub:
            continue
        fn = f"rb-{sid}.json"
        write_json(os.path.join(SETS_DIR, fn), {"updated": now_iso(), "cards": sub})
        entries.append({"g": "rb", "id": sid, "name": label, "series": "Riftbound",
                        "date": (s.get("publish_date") or s.get("published_on") or "")[:10], "logo": None, "total": len(sub), "file": fn})
    return entries


# --------------------------------------------------------------------------
def main():
    want = set(sys.argv[1:]) or {"pk", "rb"}
    meta = read_json(os.path.join(DATA, "meta.json"), {})
    old_idx = read_json(os.path.join(SETS_DIR, "index.json"), {}).get("sets", [])
    sets = {g: [s for s in old_idx if s.get("g") == g] for g in ("pk", "rb")}
    errors = []

    for game, fn in (("pk", update_pokemon), ("rb", lambda: update_riftbound(meta))):
        if game not in want:
            continue
        try:
            new_sets = fn()
            if new_sets:
                sets[game] = new_sets
            meta[f"{game}Updated"] = now_iso()
        except Exception as e:
            errors.append(f"{game}: {e}")
            log(f"!! {game} a échoué, anciennes données conservées : {e}")

    write_json(os.path.join(SETS_DIR, "index.json"), {"updated": now_iso(), "sets": sets["pk"] + sets["rb"]})
    meta["updated"] = now_iso()
    write_json(os.path.join(DATA, "meta.json"), meta)
    if errors:
        log("Terminé avec erreurs :", "; ".join(errors))
        sys.exit(1 if len(errors) == len(want) else 0)
    log("Terminé.")


if __name__ == "__main__":
    main()
