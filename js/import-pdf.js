/* Vérif'Paie PNC · lecture d'un bulletin PDF dans le navigateur (pdf.js), sans aucun envoi. */
(function (root) {
  "use strict";

  const sansAccent = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

  /* Type d'une ligne d'après son libellé */
  function classer(libelle, nbNombres) {
    const L = " " + sansAccent(libelle).replace(/[^A-Z0-9%]+/g, " ") + " ";
    const t = re => re.test(L);
    if (t(/ (AJUSTEMENT NET|AJUST ECART|AJUST NET|AJUST) /)) return "regul";
    if (t(/ (PRESTATIONS?|PREST) (SECURITE SOCIALE|S S|SS|SECU|JOURN\w*) /)) return "ij";
    if (t(/ (CSG|CRDS|COTIS|CRPN|PREVOY|MUTUEL|COMPLEMENTAIRE SANTE|FRAIS DE SANTE|CHOMAGE|VIEILLESSE|AGIRC|ARRCO|URSSAF|SECURITE SOCIALE|ASSURANCE|PLAFONNE|DEPLAFONNE|TRANCHE|REDUCTION GENERALE|EXONERATION|FAMILLE )/)) return "cotisation";
    if (t(/ (PRELEVEMENT A LA SOURCE|IMPOT SUR LE REVENU|PAS) /)) return "pas";
    if (t(/ (IJSS|I J S S|IJ|I J|INDEMNITES? JOURNALIERES?|IND JOURNALIERES?) /)) return "ij";
    if (t(/ PRIME /) && t(/ (FRP|MRP) /)) return "delegation";
    if (t(/1ER MAI|1 ER MAI|PREMIER MAI/)) return "prime";
    if (t(/FORMATION SYNDICALE|CFESS|DELEGATION|MANDAT/)) return "autre";
    if (t(/ (H S|HRES SUPP?|HEURES? SUP\w*) /)) return "hs";
    if (t(/ (AV FORFAIT|AVANCE FORFAIT)/)) return "regul";
    if (t(/ (GARANTI|MINI GARA)/)) return "garantie";
    if (t(/ (REGUL|REGULARISATION|RAPPEL|AVANCE|ACOMPTE|TROP PERCU|RETENUE)/)) return "regul";
    if (t(/ (FONCTION|PRIME CC|PRIME CCP|CHEF DE CABINE)/)) return "fonction";
    if (t(/ (PV |PVEI|P VOL|PRIMES? DE VOL|PRIME VOL|HEURES? CREDIT|MAJ\w* NUIT|NUIT|LONG\w* ETAPE|VLD|10 ?H)/)) return "pv";
    if (t(/ (TRAITEMENT|TRT FIXE|SALAIRE DE BASE|FIXE)/)) return "fixe";
    if (t(/ (CONGE|SGMM|CP |INDEMNITE CP)/)) return "conges";
    if (t(/ (MALADIE|IJSS|IJ |ARRET|SUBROG|CARENCE|MATERNITE|ACCIDENT)/)) return "maladie";
    if (t(/ (REPAS|IR |INDEMN\w* REPAS)/)) return "ir";
    if (t(/ (IKV|IKS|TRANSPORT|TRANSP|NAVIGO|KILOMETR|MOBILITE|VOITURE)/)) return "transport";
    if (t(/ (PUA|PFA|PRIME|NOEL|GRATIFICATION|INTERESSEMENT|PARTICIPATION|REPOS ADD)/)) return "prime";
    if (nbNombres >= 4) return "cotisation";
    return "autre";
  }

  function totalDe(libelle) {
    const L = sansAccent(libelle);
    if (/NET\s*A\s*PAYER\s*AVANT|NET\s*AVANT\s*IMPOT|NET\s*AVANT\s*PRELEVEMENT/.test(L)) return "netAvantImpot";
    if (/NET\s*(A\s*)?PAYE|NET\s*A\s*PAYER|NET\s*VERSE|NET\s*PERCU/.test(L)) return "netPaye";
    if (/NET\s*IMPOSABLE|NET\s*SOCIAL|CUMUL|PLAFOND|HEURES\s*TRAVAILLEES/.test(L)) return "ignorer";
    if (/(SALAIRE|REMUNERATION|TOTAL)\s*BRUT|^\s*BRUT\b/.test(L)) return "brut";
    if (/TOTAL\s*(DES\s*)?(COTISATIONS|RETENUES)/.test(L)) return "ignorer";
    return null;
  }

  const RE_NB = /^[-+]?(?:\d{1,3}(?:[\s  .]\d{3})+|\d+)(?:,\d+)?-?$|^[-+]?\d+(?:\.\d+)?$/;
  const estNombre = s => RE_NB.test(String(s).replace(/[€%]/g, "").trim());

  /* Regroupe les fragments de texte d'une page en lignes, puis en cellules */
  function lignesDePage(items) {
    const frag = items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width || 0, s: i.str }));
    frag.sort((a, b) => b.y - a.y || a.x - b.x);
    const lignes = [];
    for (const f of frag) {
      const l = lignes.find(l => Math.abs(l.y - f.y) <= 2.5);
      if (l) l.f.push(f); else lignes.push({ y: f.y, f: [f] });
    }
    return lignes.map(l => {
      l.f.sort((a, b) => a.x - b.x);
      const cellules = [];
      for (const f of l.f) {
        const der = cellules[cellules.length - 1];
        const ecart = der ? f.x - (der.x + der.w) : 99;
        const collable = der && (ecart < 3 || (ecart < 7 && /\d$/.test(der.s) && /^\d{3}(,\d+)?-?$/.test(f.s.trim())));
        if (collable) { der.s += (ecart > 1.2 ? " " : "") + f.s; der.w = f.x + f.w - der.x; }
        else cellules.push({ x: f.x, w: f.w, s: f.s });
      }
      cellules.forEach(c => c.s = c.s.replace(/\s+/g, " ").trim());
      return { y: l.y, cellules: cellules.filter(c => c.s) };
    });
  }

  /* Colonnes repérées sur une ligne d'en-tête (Nombre/Base, Taux, Gains/À payer, Retenues/À déduire) */
  function colonnesEntete(lignes) {
    for (const l of lignes) {
      const cols = [];
      for (const c of l.cellules) {
        const s = sansAccent(c.s), cx = c.x + c.w / 2;
        if (/^(NOMBRE|NB|QUANTITE|BASE)\b/.test(s)) cols.push({ cle: "nombre", cx });
        else if (/^TAUX\b/.test(s) && !cols.some(k => k.cle === "taux")) cols.push({ cle: "taux", cx });
        else if (/^(GAINS?|A PAYER|MONTANT A PAYER|PART SALARIALE|MONTANT)\b/.test(s) && !cols.some(k => k.cle === "gain")) cols.push({ cle: "gain", cx });
        else if (/^(RETENUES?|A DEDUIRE|MONTANT A DEDUIRE)\b/.test(s)) cols.push({ cle: "retenue", cx });
      }
      if (cols.some(k => k.cle === "taux") && cols.some(k => k.cle === "gain" || k.cle === "retenue")) return cols;
    }
    return null;
  }

  function analyser(pages) {
    const lignes = [], totaux = {};
    for (const items of pages) {
      const ls = lignesDePage(items);
      const cols = colonnesEntete(ls);
      for (const l of ls) {
        const cel = l.cellules.slice();
        while (cel.length > 1 && estNombre(cel[0].s) && cel[0].s.replace(/\D/g, "").length <= 6 && !estNombre(cel[1].s)) cel.shift(); // code rubrique
        const iNb = cel.findIndex(c => estNombre(c.s));
        if (iNb <= 0) continue;
        const libelle = cel.slice(0, iNb).map(c => c.s).join(" ").replace(/\s+/g, " ").trim();
        if (!/[A-Za-zÀ-ÿ]{3}/.test(libelle)) continue;
        const nombres = cel.slice(iNb).filter(c => estNombre(c.s));
        if (!nombres.length) continue;
        const tot = totalDe(libelle);
        if (tot === "ignorer") continue;
        if (tot) { totaux[tot] = nombres[nombres.length - 1].s.replace(/[€%]/g, "").trim(); continue; }
        const type = classer(libelle, nombres.length);
        const ligne = { libelle, type, nombre: "", taux: "", montant: "", garder: true };
        if (cols) {
          for (const c of nombres) {
            const cx = c.x + c.w / 2;
            const k = cols.reduce((a, b) => Math.abs(b.cx - cx) < Math.abs(a.cx - cx) ? b : a);
            const v = c.s.replace(/[€%]/g, "").trim();
            if (k.cle === "gain" || k.cle === "retenue") { if (!ligne.montant) ligne.montant = (k.cle === "retenue" && !/^-/.test(v) && !["cotisation", "pas"].includes(type) ? "-" : "") + v; }
            else if (!ligne[k.cle]) ligne[k.cle] = v;
          }
        } else {
          const v = nombres.map(c => c.s.replace(/[€%]/g, "").trim());
          if (v.length === 1) ligne.montant = v[0];
          else if (v.length === 2) { ligne.nombre = v[0]; ligne.montant = v[1]; }
          else { ligne.nombre = v[0]; ligne.taux = v[1]; ligne.montant = v[2]; }
        }
        if (!ligne.montant) continue;
        lignes.push(ligne);
      }
    }
    return { lignes, totaux };
  }

  async function lirePDF(fichier) {
    const lib = root.pdfjsLib;
    if (!lib) throw new Error("Lecteur PDF indisponible");
    lib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    const doc = await lib.getDocument({ data: await fichier.arrayBuffer(), isEvalSupported: false }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) pages.push((await (await doc.getPage(i)).getTextContent()).items);
    const nbFragments = pages.reduce((s, p) => s + p.length, 0);
    const r = analyser(pages);
    r.scanne = nbFragments < 5;
    return r;
  }

  const API = { classer, totalDe, analyser, lirePDF, lignesDePage };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.ImportPDF = API;
})(typeof window !== "undefined" ? window : globalThis);
