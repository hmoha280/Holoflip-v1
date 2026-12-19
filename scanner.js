// Page "Scanner" : caméra / photo → OCR (Tesseract.js) → identification + prix
import { h, eur, ICONS, toast } from './util.js';
import { loadCards, tcgdexSearch } from './data.js';
import { parseName, parseNumber, findLocal } from './match.js';
import { pcard, openCardModal, badge } from './ui.js';
import { derive } from './util.js';

const TESS_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
let tessPromise = null, workerPromise = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return (tessPromise ||= new Promise((res, rej) => {
    const s = h('script', { src: TESS_SRC });
    s.onload = () => res(window.Tesseract);
    s.onerror = () => { tessPromise = null; rej(new Error('Tesseract.js non chargé (connexion ?)')); };
    document.head.append(s);
  }));
}
function getWorker() {
  return (workerPromise ||= loadTesseract().then((T) => T.createWorker('eng+fra+nld')).catch((e) => { workerPromise = null; throw e; }));
}

// Recadre une bande de la carte, agrandit, passe en niveaux de gris et étire le contraste
function strip(src, box, f0, f1) {
  const sy = box.y + box.h * f0, sh = box.h * (f1 - f0);
  const scale = Math.max(1, 1100 / box.w);
  const cv = document.createElement('canvas');
  cv.width = Math.round(box.w * scale);
  cv.height = Math.round(sh * scale);
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, box.x, sy, box.w, sh, 0, 0, cv.width, cv.height);
  const im = g.getImageData(0, 0, cv.width, cv.height);
  const d = im.data;
  let lo = 255, hi = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = y;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, (d[i] - lo) * k));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(im, 0, 0);
  return cv;
}

export async function render(root, ctx) {
  let stream = null;
  const page = h('section', { class: 'page scanner' });
  root.replaceChildren(page);

  const [pk, rb] = await Promise.all([loadCards('pk'), loadCards('rb')]);
  const local = [...pk.cards, ...rb.cards];

  const video = h('video', { playsinline: '', muted: '', autoplay: '' });
  const frame = h('div', { class: 'scan-frame' }, h('i', { class: 'scan-line' }), h('span', { class: 'scan-hint' }, 'Cadre la carte entière, bien éclairée'));
  const viewport = h('div', { class: 'scan-view' }, video, frame, h('div', { class: 'scan-off' }, h('span', { html: ICONS.camera }), h('p', {}, 'Caméra éteinte')));
  const status = h('p', { class: 'muted small scan-status', 'aria-live': 'polite' }, 'Prêt.');
  const results = h('div', { class: 'scan-results' });
  const nameIn = h('input', { type: 'text', placeholder: 'Nom (ex. Dracaufeu ex)', 'aria-label': 'Nom de la carte' });
  const numIn = h('input', { type: 'text', placeholder: 'N° (ex. 125/197)', 'aria-label': 'Numéro', class: 'short' });
  const debug = h('details', { class: 'scan-debug' }, h('summary', {}, 'Texte lu par l’OCR'), h('pre', {}, '—'));

  const camBtn = h('button', { class: 'btn primary', type: 'button', onClick: toggleCamera }, 'Démarrer la caméra');
  const snapBtn = h('button', { class: 'btn', type: 'button', disabled: true, onClick: () => scan(video) }, 'Scanner');
  const file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onChange: onFile });
  const upBtn = h('button', { class: 'btn ghost', type: 'button', onClick: () => file.click() }, 'Prendre / importer une photo');

  page.replaceChildren(
    h('header', { class: 'page-head' }, h('div', {},
      h('h1', {}, 'Scanner de cartes'),
      h('p', { class: 'lead' }, 'Lit le nom et le numéro de la carte (FR, NL ou EN), puis affiche son prix Cardmarket. Tout se passe dans ton navigateur ; l’OCR se télécharge au premier scan.'))),
    h('div', { class: 'scan-layout' },
      h('div', { class: 'scan-left' }, viewport, h('div', { class: 'actions' }, camBtn, snapBtn, upBtn, file), status),
      h('div', { class: 'scan-right' },
        h('h3', {}, 'Recherche manuelle'),
        h('div', { class: 'scan-manual' }, nameIn, numIn,
          h('button', { class: 'btn ghost', type: 'button', onClick: () => identify({ name: nameIn.value.trim(), number: parseNumber(numIn.value) }) }, 'Chercher')),
        debug, results)));

  async function toggleCamera() {
    if (stream) return stopCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
      video.srcObject = stream;
      await video.play();
      viewport.classList.add('on');
      camBtn.textContent = 'Arrêter la caméra';
      snapBtn.disabled = false;
      status.textContent = 'Caméra active. Place la carte dans le cadre puis appuie sur « Scanner ».';
    } catch (e) {
      stream = null;
      status.textContent = 'Caméra indisponible (' + (e.name || 'erreur') + '). Utilise « Prendre / importer une photo ». La caméra exige HTTPS ou localhost.';
    }
  }
  function stopCamera() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    viewport.classList.remove('on');
    camBtn.textContent = 'Démarrer la caméra';
    snapBtn.disabled = true;
  }

  async function onFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const img = new Image();
    img.src = URL.createObjectURL(f);
    await img.decode().catch(() => {});
    scan(img, true);
    file.value = '';
  }

  // Zone de la carte dans l'image source (cadre centré pour la vidéo, image entière pour une photo)
  function cardBox(src, whole) {
    const w = src.videoWidth || src.naturalWidth, hh = src.videoHeight || src.naturalHeight;
    if (whole) return { x: 0, y: 0, w, h: hh };
    const ch = hh * 0.8, cw = ch * (63 / 88);
    return { x: (w - cw) / 2, y: (hh - ch) / 2, w: cw, h: ch };
  }

  async function scan(src, whole = false) {
    snapBtn.disabled = true;
    viewport.classList.add('busy');
    try {
      status.textContent = 'Chargement de l’OCR…';
      const worker = await getWorker();
      const box = cardBox(src, whole);
      status.textContent = 'Lecture du nom…';
      const top = (await worker.recognize(strip(src, box, 0.0, 0.16))).data.text;
      status.textContent = 'Lecture du numéro…';
      const bottom = (await worker.recognize(strip(src, box, 0.88, 1.0))).data.text;
      const name = parseName(top);
      const number = parseNumber(bottom) || parseNumber(top);
      debug.querySelector('pre').textContent = `HAUT :\n${top.trim()}\n\nBAS :\n${bottom.trim()}\n\n→ nom « ${name} » · n° ${number ? number.num + (number.total ? '/' + number.total : '') : '?'}`;
      nameIn.value = name;
      numIn.value = number ? `${number.rb ? number.set.toUpperCase() + '-' : ''}${number.num}/${number.total || ''}` : '';
      status.textContent = name || number ? 'Identification…' : 'Rien de lisible : rapproche la carte, évite les reflets, ou saisis le nom à droite.';
      if (name || number) await identify({ name, number });
    } catch (e) {
      status.textContent = 'Erreur : ' + (e.message || e);
    } finally {
      viewport.classList.remove('busy');
      snapBtn.disabled = !stream;
    }
  }

  async function identify({ name, number }) {
    if (!name && !number) { results.replaceChildren(h('p', { class: 'muted' }, 'Saisis au moins un nom.')); return; }
    results.replaceChildren(h('div', { class: 'loader small' }, h('i'), h('p', {}, 'Recherche…')));
    let found = findLocal(local, { name, number });
    if (!found.length && name) {
      status.textContent = 'Pas dans la liste locale, recherche en ligne (TCGdex)…';
      try { found = await tcgdexSearch(name, number && !number.rb ? number.num : null); } catch {}
    }
    status.textContent = found.length ? `${found.length} résultat(s).` : 'Aucune carte trouvée.';
    if (!found.length) {
      results.replaceChildren(h('div', { class: 'empty small' }, h('p', {}, 'Aucune carte trouvée. Corrige le nom (sans accent superflu) ou ajoute le numéro, puis relance « Chercher ».')));
      return;
    }
    results.replaceChildren(...found.map((c) => {
      const d = derive(c);
      return h('button', { class: 'scan-hit', type: 'button', onClick: () => openCardModal(c) },
        h('div', { class: 'mini' }, pcard(c, { interactive: false })),
        h('div', {}, h('b', {}, c.n), h('p', { class: 'muted small' }, [c.setName, c.num != null ? `#${c.num}${c.tot ? '/' + c.tot : ''}` : null].filter(Boolean).join(' · ')),
          h('div', { class: 'tile-prices' }, h('b', {}, eur(c.t)), c.a30 != null ? h('span', { class: 'was' }, `30 j ${eur(c.a30)}`) : null), badge(d.d30)));
    }));
  }

  return stopCamera;
}
