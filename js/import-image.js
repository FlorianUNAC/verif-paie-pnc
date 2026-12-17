/* Captures d'écran et PDF scannés : reconnaissance du texte (Tesseract.js, dans le navigateur, rien n'est envoyé),
 * puis conversion en fragments au format pdf.js pour réutiliser les lecteurs du bulletin, de l'EP4 et des relevés d'IJ. */
(function (root) {
  "use strict";
  const ENTETES = ["Éléments de revenu brut", "Quantité", "Valeur unitaire", "Montant", "Base", "Taux salarial", "Part salarié", "Part employeur",
    "EMPLOI / SPECIALITE", "NIVEAU", "ECH. (PN)", "CONTRAT", "AFFECTATION", "MATRICULE", "NET IMPOSABLE", "BRUT SECURITE SOCIALE",
    "IMPOT PRELEVE A LA SOURCE", "S.A GERANT", "D'ACTIVITE", "OBSERVATIONS :", "COMMENTAIRES :", "TOTAL BRUT", "BULLETIN DE PAIE"];
  const cle = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const CANON = Object.fromEntries(ENTETES.map(e => [cle(e), e]));
  const SEUIL_DOUTE = 80;

  /* ---------- Moteur de reconnaissance (chargé à la demande) ---------- */
  let moteur = null;
  function charger(src) { return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error("Chargement impossible : " + src)); document.head.appendChild(s); }); }
  async function worker(progres) {
    if (!moteur) moteur = (async () => {
      if (!root.Tesseract) await charger("vendor/tesseract/tesseract.min.js");
      const w = await root.Tesseract.createWorker("fra", 1, {
        workerPath: "vendor/tesseract/worker.min.js", corePath: "vendor/tesseract", langPath: "vendor/tesseract", gzip: true,
        logger: m => { if (moteur && moteur.progres && m.status === "recognizing text") moteur.progres(m.progress); }
      });
      await w.setParameters({ preserve_interword_spaces: "1", tessedit_pageseg_mode: "6" });
      return w;
    })();
    const w = await moteur; moteur.progres = progres; return w;
  }

  /* ---------- Image → lignes de mots ---------- */
  async function reconnaitre(source, progres) {
    const w = await worker(progres);
    const r = await w.recognize(source, {}, { blocks: true });
    const lignes = [];
    for (const b of r.data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines)
      lignes.push({ bbox: l.bbox, words: l.words.map(x => ({ text: x.text, bbox: x.bbox, conf: x.confidence })) });
    return lignes;
  }
  // Capture d'écran : on isole la page (zone claire) du fond de la visionneuse, puis on l'agrandit pour que les virgules restent lisibles
  async function preparer(fichier) {
    const bmp = await createImageBitmap(fichier);
    const sw = 400, sh = Math.max(1, Math.round(bmp.height * sw / bmp.width)), a = document.createElement("canvas");
    a.width = sw; a.height = sh; const ca = a.getContext("2d", { willReadFrequently: true }); ca.drawImage(bmp, 0, 0, sw, sh);
    const px = ca.getImageData(0, 0, sw, sh).data, clair = (x, y) => { const i = (y * sw + x) * 4; return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] > 228; };
    const colonne = x => { let n = 0; for (let y = 0; y < sh; y += 2) n += clair(x, y); return n / Math.ceil(sh / 2); };
    let x0 = 0, x1 = sw - 1; while (x0 < sw && colonne(x0) < 0.5) x0++; while (x1 > x0 && colonne(x1) < 0.5) x1--;
    const ligne = y => { let n = 0; for (let x = x0; x <= x1; x += 2) n += clair(x, y); return n / Math.ceil((x1 - x0 + 1) / 2); };
    let y0 = 0, y1 = sh - 1; while (y0 < sh && ligne(y0) < 0.5) y0++; while (y1 > y0 && ligne(y1) < 0.5) y1--;
    if (x1 - x0 < sw * 0.3 || y1 - y0 < sh * 0.1) { x0 = 0; x1 = sw - 1; y0 = 0; y1 = sh - 1; }
    const r = bmp.width / sw, cx = Math.max(0, Math.floor(x0 * r) - 4), cy = Math.max(0, Math.floor(y0 * r) - 4);
    const cw = Math.min(bmp.width - cx, Math.ceil((x1 - x0 + 1) * r) + 8), ch = Math.min(bmp.height - cy, Math.ceil((y1 - y0 + 1) * r) + 8);
    const f = Math.max(1, Math.min(3, 2400 / cw)), cv = document.createElement("canvas");
    cv.width = Math.round(cw * f); cv.height = Math.round(ch * f);
    const cc = cv.getContext("2d"); cc.imageSmoothingQuality = "high"; cc.drawImage(bmp, cx, cy, cw, ch, 0, 0, cv.width, cv.height);
    bmp.close && bmp.close();
    return { canvas: cv, w: cv.width, h: cv.height, largeur: cw };
  }

  /* ---------- Lignes → fragments pdf.js ---------- */
  const nettoie = s => s.replace(/^[|\[\]_{}()!¦‘’]+(?=\S)/, "").replace(/(?<=\S)[|\[\]_{}!¦]+$/, "");
  function nombreFR(s) {                     // bulletins : virgule décimale, espace pour les milliers
    if (!/^-?[\d.,\s]+(€)?$/.test(s) || !/\d/.test(s)) return s;
    let t = s.replace(/\s*€$/, "").replace(/\s+/g, " ");
    if (/,\d+$/.test(t)) t = t.replace(/\./g, " ");
    else if (/\.\d{2,4}$/.test(t)) t = t.replace(/\.(\d{2,4})$/, ",$1");
    return t + (/€$/.test(s) ? " €" : "");
  }
  // Une page en fragments : mots proches regroupés en cellules, coordonnées ramenées à une page A4 (595 × 842 pt)
  function versItems(lignes, imgW, imgH) {
    const paysage = imgW > imgH, k = (paysage ? 841.89 : 595.28) / imgW, H = imgH * k, items = [];
    for (const l of lignes) {
      const ws = l.words.map(w => Object.assign({}, w, { text: nettoie(String(w.text || "").trim()) })).filter(w => w.text && !/^[|_—–\[\]{}!¦.:‘’]+$/.test(w.text));
      if (!ws.length) continue;
      const h = Math.max(4, (l.bbox.y1 - l.bbox.y0) * k * 0.8), y = H - l.bbox.y1 * k;
      let cur = null; const rang = [];
      for (const w of ws) {
        const x0 = w.bbox.x0 * k, x1 = w.bbox.x1 * k, ecart = cur ? x0 - cur.x1 : 1e9;
        const milliers = cur && /^-?\d{1,3}$/.test(cur.str.split(" ").pop()) && /^\d{3}([.,]\d+)?€?$/.test(w.text) && ecart < h * 1.6;
        if (cur && (ecart < h * 0.75 || milliers)) { cur.str += " " + w.text; cur.x1 = x1; cur.conf = Math.min(cur.conf, w.conf); }
        else { if (cur) rang.push(cur); cur = { str: w.text, x0, x1, conf: w.conf }; }
      }
      rang.push(cur);
      // En-têtes coupés en deux par la reconnaissance (« Eléments de revenu » + « brut ») : recollés, ou rattachés à l'en-tête dont ils sont le début
      for (let i = 0; i < rang.length; i++) for (let j = Math.min(rang.length - 1, i + 2); j > i; j--) {
        const k2 = cle(rang.slice(i, j + 1).map(c => c.str).join(""));
        if (CANON[k2]) { rang.splice(i, j - i + 1, { str: CANON[k2], x0: rang[i].x0, x1: rang[j].x1, conf: Math.min(...rang.slice(i, j + 1).map(c => c.conf)) }); break; }
      }
      rang.forEach(c => { const k1 = cle(c.str); if (!CANON[k1] && k1.length >= 8) { const e = Object.keys(CANON).find(x => x.startsWith(k1) && k1.length >= x.length * 0.6); if (e) c.str = CANON[e]; } });
      for (const c of rang) {
        const s = CANON[cle(c.str)] || c.str;
        // Page paysage (EP4) : fragments pivotés comme dans le PDF d'origine
        items.push({ str: s, transform: paysage ? [0, h, -h, 0, l.bbox.y1 * k, c.x0] : [h, 0, 0, h, c.x0, y], width: c.x1 - c.x0, conf: c.conf });
      }
    }
    return items;
  }
  // Bulletin : nombres au format français et recalage horizontal sur deux repères de la page (capture avec marges ou zoom)
  function ajusterBulletin(items) {
    items.forEach(i => { if (/^-?[\d\s.,]+(\s?€)?$/.test(i.str)) i.str = nombreFR(i.str); });
    const g = items.find(i => i.str === "Éléments de revenu brut"), d = items.find(i => i.str === "Montant" && g && Math.abs(i.transform[5] - g.transform[5]) < 4);
    if (g && d) {
      const a = (495 - 158) / (d.transform[4] + d.width - g.transform[4]), b = 158 - a * g.transform[4];
      if (a > 0.6 && a < 1.6) items.forEach(i => { i.transform = i.transform.slice(); i.transform[4] = a * i.transform[4] + b; i.width *= a; });
    }
    // Montants dont la virgule a sauté (« 391482 » pour 3 914,82) : dans les colonnes de montants, tout montant a des décimales
    // (seulement sous le premier tableau de la page : l'en-tête contient le matricule)
    const tete = items.filter(i => /Éléments de revenu brut|cotisations et contributions sociales/i.test(i.str)).map(i => i.transform[5]);
    const sous = tete.length ? Math.max(...tete) : Infinity;
    items.forEach(i => { if (i.transform[4] >= 340 && i.transform[5] < sous && /^-?\d{4,8}( €)?$/.test(i.str)) { i.str = i.str.replace(/(\d{2})( €)?$/, ",$1$2"); i.conf = Math.min(i.conf ?? 0, SEUIL_DOUTE - 1); } });
    return items;
  }
  // Montants lus avec un doute (jamais les numéros d'identification : sécurité sociale, SIRET, codes de mois)
  const doutes = items => items.filter(i => i.conf < SEUIL_DOUTE && /^-?\d{1,3}( ?\d{3})*,\d{2,4}( €)?$/.test(i.str)).map(i => i.str);

  /* ---------- Lecture d'un lot de captures ---------- */
  // Les captures d'un même document (pages, ou parties d'une page) sont regroupées ; les lignes déjà vues sur une capture précédente
  // (captures qui se chevauchent) sont retirées pour ne pas compter deux fois un montant.
  async function lireCaptures(fichiers, progres) {
    const AF = root.ImportAF, lues = [];
    for (let i = 0; i < fichiers.length; i++) {
      const f = fichiers[i];
      if (/heic|heif/i.test(f.type) || /\.hei[cf]$/i.test(f.name)) { lues.push({ f, erreur: "format HEIC : refaites la capture en PNG ou JPEG (ou partagez-la en « Plus compatible »)" }); continue; }
      try {
        const im = await preparer(f);
        const lignes = await reconnaitre(im.canvas, p => progres && progres(i, fichiers.length, p));
        lues.push({ f, dim: { w: im.w, h: im.h }, lignes, largeur: im.largeur });
      } catch (e) { lues.push({ f, erreur: e.message || String(e) }); }
    }
    return assembler(lues, AF);
  }
  // PDF sans texte (scan ou photo enregistrée en PDF) : rendu de chaque page puis reconnaissance
  async function lireScanPDF(fichier, progres) {
    const lib = root.pdfjsLib, AF = root.ImportAF;
    lib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    const doc = await lib.getDocument({ data: await fichier.arrayBuffer(), isEvalSupported: false }).promise, lues = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), vue = page.getViewport({ scale: 2.2 }), cv = document.createElement("canvas");
      cv.width = vue.width; cv.height = vue.height;
      await page.render({ canvasContext: cv.getContext("2d"), viewport: vue }).promise;
      lues.push({ f: fichier, dim: { w: cv.width, h: cv.height }, lignes: await reconnaitre(cv, p => progres && progres(n - 1, doc.numPages, p)) });
    }
    return assembler(lues, AF);
  }
  function assembler(lues, AF) {
    const groupes = [], erreurs = [], vues = new Set();
    const texteLigne = l => l.words.map(w => w.text).join(" ").replace(/\s+/g, " ").trim();
    for (const x of lues) {
      if (x.erreur) { erreurs.push({ nom: x.f.name, erreur: x.erreur }); continue; }
      const neuves = x.lignes.filter(l => { const t = texteLigne(l); if (t.length < 6) return true; if (vues.has(t)) return false; vues.add(t); return true; });
      let items = versItems(neuves, x.dim.w, x.dim.h);
      const genre = AF.detecter([items]);
      const prec = groupes[groupes.length - 1];
      // Image non reconnue juste après un document reconnu : suite de ce document (bas de page, page 2) ; sinon, image à part
      if (genre === "autre" && prec && prec.genre !== "autre") { prec.pages.push(items); prec.noms.push(x.f.name); prec.largeur = Math.min(prec.largeur, x.largeur || 9999); continue; }
      groupes.push({ genre, pages: [items], noms: [x.f.name], largeur: x.largeur || 9999 });
    }
    const docs = groupes.map(g => {
      const pages = g.genre === "bulletin-af" || g.genre === "autre" ? g.pages.map(ajusterBulletin) : g.pages;
      let r;
      if (g.genre === "ep4") r = AF.lireEP4(pages);
      else if (g.genre === "bulletin-af") r = AF.lireBulletinAF(pages);
      else if (g.genre === "ij") r = AF.lireReleveIJ(pages);
      else r = { type: "inconnu" };
      r.capture = { noms: g.noms, doutes: pages.flatMap(doutes), largeur: g.largeur, texte: g.pages.flat().length };
      return r;
    });
    return { docs, erreurs };
  }

  const API = { lireCaptures, lireScanPDF, assembler, versItems, ajusterBulletin, nombreFR };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.ImportImage = API;
})(typeof window !== "undefined" ? window : globalThis);
