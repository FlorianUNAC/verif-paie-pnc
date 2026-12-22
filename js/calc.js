/* Vérif'Paie PNC · moteur de calcul
 * Règles : Accord collectif PNC Air France 2023-2028, chapitre B (rémunération du PNC non-cadre)
 * et Accord PNC « conditions de travail et produit » du 14 août 2026 (mesures au 1er octobre 2026).
 * Aucune donnée ne sort de l'appareil : ce fichier ne fait que des calculs.
 */
(function (root) {
  "use strict";

  const NOUVEAU_COEF = "2026-10";           // mois d'activité à partir duquel 1,115 / 1,10 s'appliquent
  const NOUVELLES_PRIMES_FONCTION = "2026-10"; // mois de paie à partir duquel les primes CC/CCP révisées s'appliquent

  const REGLES = {
    maj: { verifiees: "2026-11-30", bulletinsJusqua: "2026-12" },   // relecture des barèmes ; au-delà, l'outil prévient
    coef: { MC: { avant: 1.08, apres: 1.115 }, LC: { avant: 1.07, apres: 1.10 } },
    forfaitEtape: { MC: 10 / 60, LC: 30 / 60 },          // art. 4.3 : temps de référence + 10 min (MC) / + 30 min (LC)
    tsvMin: { MC: 5.74, LC: 7 },                         // art. 4.2 : TSV minimum retenu
    tsvDiviseur: { MC: 1.64, LC: 1.75 },                 // art. 4.2 : Hct = TSV / 1,64 (MC) ou / 1,75 (LC)
    hcJourSol: 4, hcDemiJourSol: 2, hcReserve: 3, elearning: 0.7,
    mgPV: 85, mgCoefLC: 1.127, pvMaladieMois: 80,
    seuilHS: 75, abattementHSJour: 2.5, seuilHSPlancher: 16,
    seuilHSTempsAlterne: { "26": 65, "23": 57.5, "20": 50 },
    maj10: [[10, 11, 0.25], [11, 12, 0.5], [12, 13, 1], [13, 99, 2]],
    maj10PV: 0.7,
    primeHoraireCCdeclenche: 20,
    delegation: {                                        // accord local droit syndical Exploitation aérienne 2023-2027 (13/06/2023)
      hcJour: 4, hcDemiJour: 2, seuilGarantie: 3,          // 4 HC rémunérées par jour de déprogrammation ; garantie à partir de 3 jours
      primeJour: [["2023-03", 43.07], ["2026-03", 44.59], ["2026-04", 45.04]]  // prime uniforme par jour (moitié par demi-journée), revalorisée avec les AG
    },
    tauxKm: [["2000-01", 0.3837], ["2026-12", 0.4221], ["2027-06", 0.3837]],   // €/km domicile - base par mois d'activité ; +10 % du 1er décembre 2026 au 31 mai 2027 (mesure transitoire)
    ij: {                                                // indemnités journalières maladie (CSS art. R323-1, R323-4, R323-5)
      taux: 0.5, diviseur: 91.25, carence: 3, csg: 0.062, crds: 0.005, csgCrds: 0.067,
      plafonds: [["2025-04-01", 41.47], ["2026-02-01", 41.95], ["2026-07-01", 42.97]],   // 1,4 Smic, selon la date de début de l'arrêt
      maintienJours: 180, effectifsJours: 90           // Air France : maintien du salaire 180 jours par année civile
    },                                      // barème kilométrique domicile - base appliqué par Air France
    // Déduction forfaitaire spécifique (DFS) du personnel navigant de l'aviation civile : taux réduit d'un point par an depuis 2023, nul en 2033
    dfs: { plafond: 7600, taux: [["2022", 30], ["2023", 29], ["2024", 28], ["2025", 27], ["2026", 26], ["2027", 25], ["2028", 24], ["2029", 23], ["2030", 22], ["2031", 21], ["2032", 20], ["2033", 0]] },
    pass: [["2025", 3925], ["2026", 4005]],             // plafond mensuel de la Sécurité sociale
    // Prélèvement à la source : grille des taux par défaut, métropole (CGI art. 204 H, III ; BOI-BAREME-000037), base mensuelle < borne → taux %
    pasGrille: [
      ["2025-05", [[1620, 0], [1683, 0.5], [1791, 1.3], [1911, 2.1], [2042, 2.9], [2151, 3.5], [2294, 4.1], [2714, 5.3], [3107, 7.5], [3539, 9.9], [3983, 11.9], [4648, 13.8], [5574, 15.8], [6974, 17.9], [8711, 20], [12091, 24], [16376, 28], [25706, 33], [55062, 38], [Infinity, 43]]],
      ["2026-05", [[1635, 0], [1698, 0.5], [1807, 1.3], [1928, 2.1], [2060, 2.9], [2170, 3.5], [2315, 4.1], [2738, 5.3], [3135, 7.5], [3571, 9.9], [4019, 11.9], [4690, 13.8], [5624, 15.8], [7037, 17.9], [8789, 20], [12200, 24], [16523, 28], [25937, 33], [55558, 38], [Infinity, 43]]]
    ],
    primesFonction: {                                    // montants mensuels bruts au 1er octobre 2026
      CC: { MC: { HC: 262.26, C1: 242.26, C2: 222.26 }, LC: { HC: 161.14, C1: 141.14, C2: 121.14 } },
      CCP: { HC: 597.32, C1: 491.13, C2: 345.11 }
    }
  };

  const n = v => (typeof v === "number" && isFinite(v)) ? v : (parseNombre(v) || 0);
  const arr = (x, d = 2) => Math.round(x * Math.pow(10, d)) / Math.pow(10, d);

  /* "1 234,56" · "1234.56" · "-12,5" · "7:45" · "7h45" → nombre */
  function parseNombre(v) {
    if (v === null || v === undefined) return NaN;
    if (typeof v === "number") return v;
    let s = String(v).trim().replace(/[\s  €]/g, "");
    if (!s) return NaN;
    const hm = s.match(/^(-?\d+)\s*[:hH]\s*(\d{1,2})?$/);
    if (hm) return Number(hm[1]) + (hm[2] ? Number(hm[2]) / 60 : 0) * (hm[1].startsWith("-") ? -1 : 1);
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (s.endsWith("-")) { neg = true; s = s.slice(0, -1); }
    if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
    else if (s.includes(",")) s = s.replace(",", ".");
    const x = Number(s);
    return isFinite(x) ? (neg ? -x : x) : NaN;
  }

  function ymAjoute(ym, delta) {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
  }

  function coefPVHC(regime, ymActivite) {
    const c = REGLES.coef[regime] || REGLES.coef.MC;
    return ymActivite >= NOUVEAU_COEF ? c.apres : c.avant;
  }
  function ancienCoef(regime) { return (REGLES.coef[regime] || REGLES.coef.MC).avant; }
  function tauxDFS(ymPaie) { const t = REGLES.dfs.taux.filter(([a]) => a <= String(ymPaie || "").slice(0, 4)).pop(); return t ? t[1] : null; }
  function passMensuel(ymPaie) { const t = REGLES.pass.filter(([a]) => a <= String(ymPaie || "").slice(0, 4)).pop(); return t ? t[1] : null; }
  // Frais professionnels exonérés de cotisations (libellés Air France détaillés ou abrégés)
  const nonSoumis = lib => { const L = String(lib || "").toUpperCase(); return /N\.?\s?SOUMIS|NON SOUMIS/.test(L) || (/EXO/.test(L) && !/NON EXO/.test(L)); };
  // Taux par défaut du prélèvement à la source pour une base mensuelle, selon le mois de versement (null avant mai 2025)
  function tauxParDefaut(base, ymPaie) {
    const g = REGLES.pasGrille.filter(([d]) => d <= (ymPaie || "")).pop();
    if (!g || !(base >= 0)) return null;
    return g[1].find(([borne]) => base < borne)[1];
  }

  function primeFonctionReference(fonction, regime, classe, ymPaie) {
    if (ymPaie < NOUVELLES_PRIMES_FONCTION) return null;
    if (fonction === "CC") return (REGLES.primesFonction.CC[regime] || {})[classe] ?? null;
    if (fonction === "CCP") return REGLES.primesFonction.CCP[classe] ?? null;
    return null;
  }

  /* Coefficient de majoration des étapes courtes : Cmt = SUP(70 / (21 Tme + 30) ; 1), Tme ≥ 1 h */
  function cmt(tme) { return Math.max(70 / (21 * Math.max(tme, 1) + 30), 1); }

  /* Majoration des périodes de vol de plus de 10 h (art. 4.6), en « unités » à multiplier par 0,7 PVEI */
  function majoration10h(t) {
    let u = 0;
    for (const [a, b, taux] of REGLES.maj10) if (t > a) u += (Math.min(t, b) - a) * taux;
    return u;
  }

  /* Heures créditées d'une rotation (art. 4.2 et 4.3)
   * rot = { jours, ta, services:[{ tsv, etapes:[{ tref, treel, nuit, mep }] }] } (durées en heures décimales) */
  function calculRotation(rot, regime, coef) {
    const forfait = REGLES.forfaitEtape[regime], tsvMin = REGLES.tsvMin[regime], div = REGLES.tsvDiviseur[regime];
    let sH1r = 0, sH1d = 0, pvNuit = 0, unites10 = 0, hNuit = 0;
    const services = [];
    for (const sv of (rot.services || [])) {
      const etapes = (sv.etapes || []).filter(e => n(e.tref) > 0 || n(e.treel) > 0);
      const vols = etapes.filter(e => !e.mep), meps = etapes.filter(e => e.mep);
      if (!vols.length && !meps.length) continue;
      const tme = vols.length ? vols.reduce((s, e) => s + n(e.tref || e.treel), 0) / vols.length : 0;
      const c = vols.length ? cmt(tme) : 1;
      const mep = meps.reduce((s, e) => s + Math.max(n(e.tref), n(e.treel)), 0);
      const hvR = vols.reduce((s, e) => s + n(e.tref || e.treel) + forfait, 0);
      const hvD = vols.reduce((s, e) => s + Math.max(n(e.tref), n(e.treel)), 0);
      const hcvR = hvR * c + mep / 2, hcvD = hvD * c + mep / 2;
      const hct = Math.max(n(sv.tsv), tsvMin) / div;
      const h1r = Math.max(hcvR, hct), h1d = Math.max(hcvD, hct);
      const nuit = vols.reduce((s, e) => s + n(e.nuit), 0);
      const u10 = vols.reduce((s, e) => s + majoration10h(Math.max(n(e.tref), n(e.treel))), 0);
      sH1r += h1r; sH1d += h1d; hNuit += nuit; pvNuit += 0.5 * c * nuit * coef; unites10 += u10;
      services.push({ cmt: c, hcvR, hcvD, hct, h1r, h1d, nuit, retenu: h1r === hct ? "TSV" : "temps de vol" });
    }
    const hca = regime === "MC" ? REGLES.hcJourSol * n(rot.jours) : n(rot.ta) * 5 / 24;
    const h2r = Math.max(hca, sH1r), h2d = Math.max(hca, sH1d);
    return {
      services, hca, sH1r, sH1d, h2r, h2d, hNuit, pvNuit, unites10, pv10: unites10 * REGLES.maj10PV,
      critere: hca > sH1r ? "temps d'absence" : (services.length && services.every(s => s.retenu === "TSV") ? "temps de service de vol" : (services.some(s => s.retenu === "TSV") ? "TSV et temps de vol" : "temps de vol"))
    };
  }

  /* ---------- EP4 : recalcul indépendant, vol par vol (art. 4.2 à 4.6) ----------
   * Sur l'EP4, les valeurs d'un service de vol (HCV, HCT, H1) figurent sur sa dernière étape et celles d'une
   * rotation (HCA, H2, PV) sont répétées sur chaque étape ; le temps d'absence (T.A) figure sur la dernière étape.
   * Un vol à cheval sur deux mois est coupé en deux pseudo-étapes (escale « XXX »), chacune comptée dans son mois. */
  function dateEP4(s) { const m = String(s || "").match(/^(\d\d)\/(\d\d)\/(\d\d)$/); return m ? Date.UTC(2000 + Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null; }
  function moisEP4(s) { const m = String(s || "").match(/^(\d\d)\/(\d\d)\/(\d\d)$/); return m ? `20${m[3]}-${m[2]}` : null; }

  function recalculEP4(ep4, regime, coef) {
    const forfait = REGLES.forfaitEtape[regime], tsvMin = REGLES.tsvMin[regime], div = REGLES.tsvDiviseur[regime];
    const ym = ep4.entete && ep4.entete.ym;
    const vols = ep4.vols || [], pris = new Set();
    const volDe = (no, dep, arr) => {
      let i = vols.findIndex((v, k) => !pris.has(k) && v.ligne === no && v.dep === dep && v.arr === arr);
      if (i < 0) i = vols.findIndex((v, k) => !pris.has(k) && v.ligne === no);
      if (i < 0) return {}; pris.add(i); return vols[i];
    };
    const proche = (a, b) => b === null || b === undefined || a === null || a === undefined ? null : Math.abs(a - b) <= 0.0151;
    const coupe = r => r.dep === "XXX" || r.arr === "XXX";
    const rows = (ep4.decompte || []).filter(r => !r.sol);
    const volsCoupes = new Set(rows.filter(r => r.arr === "XXX").map(r => `${r.vol}|${r.date}`));
    const lignes = rows.map(r => {
      const v = volDe(r.vol, r.dep, r.arr);
      return { date: r.date, vol: r.vol, dep: r.dep, arr: r.arr, avion: r.type, mep: /MEP|PAX|DH/.test(r.sab || ""),
        coupe: coupe(r), autreMois: (ym && moisEP4(r.date) !== ym) || (volsCoupes.has(`${r.vol}|${r.date}`) && !coupe(r)),
        vref: v.vref ?? null, reel: v.tvReel ?? r.hvReel ?? null, nuit: v.nuit || 0, tsv: v.tsv ?? null, ta: v.ta ?? null, ep: r, ecarts: [] };
    });
    // CMT du service de vol : porté par la dernière étape, appliqué aux étapes qui la précèdent
    for (let i = lignes.length - 1, c = 1; i >= 0; i--) { if (lignes[i].ep.cmt !== null) c = lignes[i].ep.cmt; lignes[i].cmt = lignes[i].ep.cmt ?? c; }
    const verif = (L, k, e, lib) => { if (proche(L[k], L.ep[e]) === false) L.ecarts.push({ champ: lib, calcule: L[k], ep4: L.ep[e] }); };
    // Contrôles par étape
    for (const L of lignes) {
      if (L.vref !== null && !L.coupe) { L.hv100r = L.vref + forfait; L.hv100 = Math.max(L.vref, L.reel ?? L.vref); }
      const complet = L.coupe ? lignes.find(x => x.vol === L.vol && !x.coupe && x.autreMois) : null;
      const reelVLD = L.coupe ? (L.dep === "XXX" && complet ? complet.reel : 0) : L.reel;
      L.pvNuit = 0.5 * L.cmt * L.nuit * coef;
      L.pvVld = REGLES.maj10PV * majoration10h(reelVLD || 0);
      if (L.autreMois) continue;
      if (L.hv100r !== undefined) { verif(L, "hv100r", "hv100r", "HV 100 % (r)"); verif(L, "hv100", "hv100", "HV 100 %"); }
      verif(L, "pvNuit", "pvNuit", "PV nuit"); verif(L, "pvVld", "pvVld", "PV VLD");
    }
    // Services de vol (H1) et rotations (H2)
    const avecTA = lignes.some(x => x.ta);
    const rotations = [];
    let sv = [], h1s = [], rot = [], cle = null;
    const fermerRotation = () => {
      if (!rot.length) return;
      const der = rot[rot.length - 1], cheval = rot.some(x => x.autreMois || x.coupe);
      let hca = null, h2r = null, h2 = null;
      if (!cheval) {
        if (regime === "LC") hca = (der.ta || 0) * 5 / 24;
        else { const d0 = dateEP4(rot[0].date), d1 = dateEP4(der.date); hca = d0 !== null && d1 !== null ? REGLES.hcJourSol * (Math.round((d1 - d0) / 864e5) + 1) : 0; }
        h2r = Math.max(hca, h1s.reduce((s, x) => s + x.h1r, 0)); h2 = Math.max(hca, h1s.reduce((s, x) => s + x.h1, 0));
        Object.assign(der, { hca, h2r, h2, pvRot: h2r * coef });
        verif(der, "hca", "hca", "HCA"); verif(der, "h2r", "h2r", "H2 (r)"); verif(der, "h2", "h2", "H2"); verif(der, "pvRot", "pvVol", "PV de la rotation");
      }
      const idx = rotations.length; rot.forEach(x => x.rot = idx);
      rotations.push({ debut: rot[0].date, fin: der.date, trajet: [rot[0].dep, ...rot.map(x => x.arr)].filter(x => x !== "XXX").join("-"),
        cheval, hca, h2r, h2rEP4: der.ep.h2r, ok: rot.every(x => !x.ecarts.length) });
      rot = []; h1s = []; sv = [];
    };
    lignes.forEach((L, i) => {
      // MC sans temps d'absence : une rotation = suite d'étapes portant les mêmes HCA/H2
      const k = L.ep.h2r !== null ? `${L.ep.hca}|${L.ep.h2r}` : null;
      if (!avecTA && k && cle && k !== cle && rot.length && rot[rot.length - 1].ep.h2r !== null) fermerRotation();
      if (k) cle = k;
      rot.push(L); if (!L.autreMois && !L.coupe) sv.push(L);
      if (L.ep.hcv !== null && !L.coupe && !L.autreMois && sv.length) {
        const vs = sv.filter(x => !x.mep && x.hv100r !== undefined), meps = sv.filter(x => x.mep), c = L.cmt;
        const mepH = meps.reduce((s, x) => s + Math.max(x.vref || 0, x.reel || 0), 0);
        L.hcvR = vs.reduce((s, x) => s + x.hv100r, 0) * c + mepH / 2;
        L.hcv = vs.reduce((s, x) => s + x.hv100, 0) * c + mepH / 2;
        L.hct = Math.max(Math.max(0, ...sv.map(x => x.tsv || 0)), tsvMin) / div;
        L.h1r = Math.max(L.hcvR, L.hct); L.h1 = Math.max(L.hcv, L.hct);
        verif(L, "hcvR", "hcvr", "HCV (r)"); verif(L, "hcv", "hcv", "HCV"); verif(L, "hct", "hct", "HCT"); verif(L, "h1r", "h1r", "H1 (r)"); verif(L, "h1", "h1", "H1");
        h1s.push({ h1r: L.h1r, h1: L.h1 }); sv = [];
      } else if (L.ep.hcv !== null) sv = [];
      if (avecTA ? L.ta : (i === lignes.length - 1)) fermerRotation();
    });
    fermerRotation();
    const comptees = lignes.filter(x => !x.autreMois);
    return { lignes, rotations,
      hcrVol: rotations.reduce((s, x) => s + (x.h2r || 0), 0),
      pvNuit: comptees.reduce((s, x) => s + x.pvNuit, 0), pvVld: comptees.reduce((s, x) => s + x.pvVld, 0),
      hNuit: comptees.reduce((s, x) => s + x.nuit, 0), nbEcarts: lignes.reduce((s, x) => s + x.ecarts.length, 0) };
  }

  /* Coefficient effectivement appliqué sur l'EP4 (PV ÷ HC rémunérées) */
  function coefEP4(ep4) {
    const t = (ep4 && ep4.totaux) || {}, src = t.total && t.total.hcr ? t.total : t.vol;
    return src && src.hcr ? src.pv / src.hcr : null;
  }

  /* ---------- Ce qui est dû pour un mois d'activité ---------- */
  /* Arrêts de travail : jours du mois, carence, cumul de l'année civile, IJ du relevé */
  const numJ = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  function ijNetJour(j) { return arr(j - arr(j * REGLES.ij.csg, 2) - arr(j * REGLES.ij.crds, 2), 2); }   // CSG et CRDS arrondies par jour, comme la CPAM
  function plafondIJ(du) { let v = null; for (const [d, x] of REGLES.ij.plafonds) if (du >= d) v = x; return v; }
  function analyseArrets(p) {
    const ym = p.ymActivite;
    if (!ym) return null;
    const sansCertif = (p.observations || []).filter(o => o && o.du && o.au && /S\/?\s?CERTIF|SANS CERTIF/i.test(o.libelle || ""));
    const arrets = (p.arrets || []).filter(a => a && a.du && a.au && a.au >= a.du && !(a.source === "bulletin" && sansCertif.some(o => a.du >= o.du && a.au <= o.au))).map(a => ({ ...a, type: a.type === "at" ? "at" : "maladie" })).sort((x, y) => x.du < y.du ? -1 : x.du > y.du ? 1 : (x.type === "at" ? -1 : 0) - (y.type === "at" ? -1 : 0));
    const ij = (p.ij || []).filter(x => x && x.du && x.au && x.journalier > 0);
    if (!arrets.length && !ij.length) return null;
    const debM = numJ(ym + "-01"), finM = numJ(ymAjoute(ym, 1) + "-01") - 1, debAn = numJ(ym.slice(0, 4) + "-01-01");
    let prec = null;
    for (const a of arrets) {
      a.d0 = numJ(a.du); a.d1 = numJ(a.au);
      a.prolongation = !!(prec && a.d0 <= prec.d1 + 1 && prec.type === a.type);
      a.debutInitial = a.prolongation ? prec.debutInitial : a.du;
      a.carence = [];
      // IJ versées dès le 1er jour sur le relevé : prolongation d'un arrêt antérieur (pas de nouvelle carence)
      if (!a.prolongation && a.type === "maladie" && ij.some(x => x.du <= a.du && x.au >= a.du)) { a.prolongation = true; a.ijDesJ1 = true; }
      if (a.type === "maladie" && !a.prolongation) for (let d = a.d0; d < a.d0 + REGLES.ij.carence && d <= a.d1; d++) a.carence.push(d);
      prec = a;
    }
    const jours = new Set(), carence = new Set(), parType = { maladie: 0, at: 0 }, cumul = new Set();
    for (const a of arrets) {
      for (let d = Math.max(a.d0, debM); d <= Math.min(a.d1, finM); d++) { if (!jours.has(d)) parType[a.type]++; jours.add(d); if (a.carence.includes(d)) carence.add(d); }
      for (let d = Math.max(a.d0, debAn); d <= Math.min(a.d1, finM); d++) cumul.add(d);
    }
    const aM = arrets.filter(a => a.d1 >= debM && a.d0 <= finM);
    const ref = aM.find(a => a.type === "maladie") || null;
    const plafond = ref ? plafondIJ(ref.debutInitial) : null, brut3 = n(p.brut3);
    const ijJour = plafond ? (brut3 > 0 ? Math.min(arr(brut3 * REGLES.ij.taux / REGLES.ij.diviseur, 2), plafond) : plafond) : null;
    const jIJ = new Set(), parJour = {}, lignes = [];
    let brut = 0, net = 0;
    for (const x of ij) {
      const a0 = numJ(x.du), a1 = numJ(x.au), k = Math.max(0, Math.min(a1, finM) - Math.max(a0, debM) + 1);
      if (!k) continue;
      for (let d = Math.max(a0, debM); d <= Math.min(a1, finM); d++) { jIJ.add(d); parJour[d] = arr((parJour[d] || 0) + x.journalier, 2); }
      const nbJ = x.jours || (a1 - a0 + 1);
      brut += x.journalier * k; net += (x.net ?? x.brut) * k / nbJ;
      lignes.push(`${fmtD(x.du)}–${fmtD(x.au)} : ${x.jours} j × ${fmtE(x.journalier)} = ${fmtE(x.brut)}${k < nbJ ? ` (dont ${k} j en ${ymLong(ym)})` : ""}${x.ref ? ` (réf. ${x.ref})` : ""}`);
    }
    const vals = Object.values(parJour), journalier = vals.length ? vals.sort((a, b) => vals.filter(v => v === b).length - vals.filter(v => v === a).length)[0] : 0;
    return {
      arrets, aM, joursArret: jours.size, joursCarence: carence.size, joursIndemnisables: jours.size - carence.size, parType,
      cumul: cumul.size, longueurMax: Math.max(0, ...aM.map(a => a.d1 - a.d0 + 1)), plafond, ijJour, ijEstime: !(brut3 > 0), brut3,
      releve: { jours: jIJ.size, brut: arr(brut, 2), net: arr(net, 2), journalier, lignes }
    };
  }

  function calculAttendu(p) {
    // Le coefficient appliqué par Air France sur l'EP4 désigne sans ambiguïté le régime (LC 1,07 puis 1,10 ; MC 1,08 puis 1,115) :
    // il prime sur le profil, qui a pu rester sur la valeur par défaut ou celle d'un autre adhérent
    const regimeProfil = p.regime === "LC" ? "LC" : "MC", kE = p.ep4 ? coefEP4(p.ep4) : null;
    const regimeEP4 = kE === null ? null : ["LC", "MC"].find(r => Math.abs(kE - coefPVHC(r, p.ymActivite)) < 0.0015 || Math.abs(kE - ancienCoef(r)) < 0.0015) || null;
    const regime = regimeEP4 || regimeProfil, regimeCorrige = !!regimeEP4 && regimeEP4 !== regimeProfil;
    const coef = coefPVHC(regime, p.ymActivite);
    const coefAncien = ancienCoef(regime);
    const tf = n(p.tf), pvei = n(p.pvei);
    const a = p.absences || {};
    const AR = analyseArrets(p);
    const jMaladie0 = n(a.maladie), jConges = n(a.conges), jAT = n(a.at) || (AR ? trentiemes(AR.parType.at, p.ymActivite) : 0), jInapt = n(a.inaptitude), jSansSolde = n(a.sansSolde);
    const maladieLongue = !!a.maladieLongue || !!(AR && AR.longueurMax > 10);
    const taux = p.tempsAlterne && REGLES.seuilHSTempsAlterne[p.tempsAlterne] ? p.tempsAlterne : null;
    let jMaladie = jMaladie0;
    const seuilBase = taux ? REGLES.seuilHSTempsAlterne[taux] : REGLES.seuilHS;
    const ep4 = p.mode === "ep4" && p.ep4 ? p.ep4 : null;
    const obs = (p.observations || []).filter(o => o && o.du && o.au && p.ymActivite);
    const joursObs = re => obs.filter(o => re.test(String(o.libelle || "").toUpperCase())).reduce((s, o) => s + joursDansMois(o.du, o.au, p.ymActivite), 0);
    const jSansCertif = joursObs(/MAL\.?\s?S\/?\s?CERTIF|SANS CERTIF/);
    if (!jMaladie && ep4) jMaladie = joursObs(/^MAL(ADIE)?\b(?!\.?\s?S\/?\s?CERTIF)/);
    if (!jMaladie0 && AR) jMaladie = AR.parType.maladie;   // arrêts de tous les bulletins et relevés importés (un arrêt requalifié en accident du travail ne compte plus en maladie)
    // Jours calendaires convertis en trentièmes, comme la paie Air France : arrondi de jours × 30 ÷ nombre de jours du mois
    // (30 jours d'arrêt en mars = 29/30 ; 20 jours en février = 21/30 ; un mois entier = 30/30)
    if (!jMaladie0) jMaladie = trentiemes(jMaladie, p.ymActivite); else jMaladie = Math.min(30, jMaladie);

    let hcVolR, hcVolD, hcSolR, hcSolD, pvNuit, pvNuitAncien, unites10, hNuit, rotations = [], recalcul = null, kEP4 = null;
    let presence, joursAbattement;
    if (ep4) {
      const t = ep4.totaux || {}, tot = t.total || {}, vol = t.vol || {};
      kEP4 = coefEP4(ep4);
      recalcul = recalculEP4(ep4, regime, coef);
      hcVolR = vol.hcr ?? recalcul.hcrVol; hcVolD = vol.hc ?? recalcul.hcVol;
      hcSolR = (tot.hcr ?? hcVolR) - hcVolR; hcSolD = (t.calculHS ?? tot.hc ?? hcVolD) - hcVolD;
      const nuitEP4 = tot.pvNuit ?? recalcul.pvNuit;
      pvNuit = kEP4 ? nuitEP4 * coef / kEP4 : recalcul.pvNuit;
      pvNuitAncien = kEP4 ? nuitEP4 * coefAncien / kEP4 : recalcul.pvNuit * coefAncien / coef;
      unites10 = (tot.pvVld ?? recalcul.pvVld) / REGLES.maj10PV;
      hNuit = recalcul.hNuit;
      presence = Math.max(0, (t.nb30 ?? Math.max(0, 30 - (jMaladie + jConges + jAT + jInapt + jSansSolde))) - jSansCertif);
      joursAbattement = 30 - (t.nb30 ?? presence);
    } else {
      if (p.mode === "detail") {
        rotations = (p.rotations || []).map(r => calculRotation(r, regime, coef));
        hcVolR = rotations.reduce((s, r) => s + r.h2r, 0);
        hcVolD = rotations.reduce((s, r) => s + r.h2d, 0);
        pvNuit = rotations.reduce((s, r) => s + r.pvNuit, 0);
        pvNuitAncien = pvNuit * coefAncien / coef;
        unites10 = rotations.reduce((s, r) => s + r.unites10, 0);
        hNuit = rotations.reduce((s, r) => s + r.hNuit, 0);
      } else {
        hcVolR = n(p.hcVolR);
        hcVolD = p.hcVolD === "" || p.hcVolD === undefined || p.hcVolD === null ? hcVolR : n(p.hcVolD);
        hNuit = n(p.nuit);
        pvNuit = 0.5 * hNuit * coef; pvNuitAncien = 0.5 * hNuit * coefAncien;
        unites10 = (p.vols10 || []).reduce((s, t) => s + majoration10h(n(t)), 0);
      }
      hcSolD = REGLES.hcJourSol * n(p.joursSol) + REGLES.hcDemiJourSol * n(p.demiJoursSol) + REGLES.hcReserve * n(p.reserves);
      hcSolR = hcSolD + REGLES.elearning * n(p.elearning);
      presence = Math.max(0, 30 - (jMaladie + jConges + jAT + jInapt + jSansSolde));
      joursAbattement = jConges + jAT + jInapt + (taux ? 0 : jSansSolde) + (maladieLongue ? jMaladie : 0);
    }
    const hcR = hcVolR + hcSolR, hcD = hcVolD + hcSolD;

    const pv10 = unites10 * REGLES.maj10PV;
    const pvHC = hcR * coef, pvHCAncien = hcR * coefAncien;
    const pvMaladie = ep4 ? 0 : REGLES.pvMaladieMois * jMaladie / 30;
    const pvActivite = pvHC + pvNuit + pv10 + pvMaladie;
    const pvActiviteAncien = pvHCAncien + pvNuitAncien + pv10 + pvMaladie;
    const regimeAutre = regime === "LC" ? "MC" : "LC", coefAutre = coefPVHC(regimeAutre, p.ymActivite);
    const pvActiviteAutre = hcR * coefAutre + pvNuit * coefAutre / coef + pv10 + pvMaladie;

    const mg = regime === "MC" ? (presence + jMaladie) * REGLES.mgPV / 30 : (REGLES.mgCoefLC * presence + jMaladie) * REGLES.mgPV / 30;
    const pvDues = Math.max(pvActivite, mg), pvDuesAncien = Math.max(pvActiviteAncien, mg);
    const garantieAppliquee = mg > pvActivite + 1e-9;

    const seuil = Math.max(REGLES.seuilHSPlancher, seuilBase - REGLES.abattementHSJour * joursAbattement);
    const hs = Math.max(0, hcD - seuil);
    const tauxMoyenPVHC = ep4 && ep4.totaux && ep4.totaux.totalPV && ep4.totaux.calculHS ? ep4.totaux.totalPV / ep4.totaux.calculHS : (hcD ? pvActivite / hcD : coef);
    const hsTaux = 1.25 * (tf + (p.fonction === "CC" || p.fonction === "CCP" ? n(p.primeFonction) : 0)) / 75 + 0.25 * tauxMoyenPVHC * pvei;
    const hsMontantEstime = hs * hsTaux;

    const joursNonPayes = n(p.joursNonPayesFixe);
    const tfAttendu = tf * Math.max(0, 30 - joursNonPayes) / 30;
    const primeFonctionRef = primeFonctionReference(p.fonction, regime, p.classe, p.ymPaie);
    const primeFonction = p.fonction === "CC" || p.fonction === "CCP" ? n(p.primeFonction) || primeFonctionRef || 0 : 0;
    const primeCCdeclenche = REGLES.primeHoraireCCdeclenche * n(p.hcvCC);
    const joursSGMM = jConges + jAT;
    const sgmmJour = (tf + primeFonction + n(p.moyennePV12)) / 30;

    return {
      regime, regimeProfil, regimeCorrige, regimeEP4, coef, coefAncien, nouveauCoef: p.ymActivite >= NOUVEAU_COEF, ep4: !!ep4, coefEP4: kEP4, recalcul,
      rotations, hcVolR, hcVolD, hcSolR, hcSolD, hcR, hcD, hNuit,
      pvHC, pvNuit, pv10, unites10, pvMaladie, pvActivite, pvActiviteAncien, regimeAutre, coefAutre, pvActiviteAutre,
      arrets: AR, jMaladie, jAT,
      presence, nb30EP4: ep4 ? ((ep4.totaux || {}).nb30 ?? null) : null, mg, pvDues, pvDuesAncien, garantieAppliquee,
      seuilBase, seuil, joursAbattement, hs, hsMontantEstime, hsTaux, jSansCertif, jSansSolde,
      tf, pvei, tfAttendu, joursNonPayes, primeFonction, primeFonctionRef, primeCCdeclenche,
      joursSGMM, sgmmJour, jMaladie, jConges
    };
  }

  /* ---------- Comparaison avec le bulletin ---------- */
  function tolerance(m) { return Math.max(0.05, Math.abs(m) * 0.002); }
  const sansAcc = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

  function joursDuMois(ym) { const [y, m] = String(ym || "").split("-").map(Number); return y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30; }
  function trentiemes(jours, ym) { return jours > 0 ? Math.min(30, Math.round(jours * 30 / joursDuMois(ym))) : 0; }
  function joursDansMois(du, au, ym) {
    const [y, m] = ym.split("-").map(Number);
    const d0 = Math.max(Date.parse(du), Date.UTC(y, m - 1, 1)), d1 = Math.min(Date.parse(au), Date.UTC(y, m, 0));
    return d1 >= d0 ? Math.round((d1 - d0) / 864e5) + 1 : 0;
  }

  function verifier(p, lignes, totaux, docs) {
    const A = calculAttendu(p);
    const res = [];
    const add = (o) => res.push(o);
    const L = (lignes || []).filter(l => l && l.garder !== false);
    const deType = t => L.filter(l => l.type === t);
    const val = (l, k) => { const x = parseNombre(l[k]); return isFinite(x) ? x : null; };
    const somme = (ls, k) => ls.reduce((s, l) => s + (val(l, k) ?? 0), 0);
    const eur = x => arr(x, 2);
    const d = docs || {};
    const ep4 = A.ep4 ? p.ep4 : null, T4 = ep4 ? (ep4.totaux || {}) : {};
    const infos = d.infos || {};
    const sansAccL = l => sansAcc(l && l.libelle);
    const repEP4 = (T4.rep || {}), repHC = repEP4.hcr || repEP4.hc || 0;
    const jDeleg = repHC ? arr(repHC / REGLES.delegation.hcJour, 2) : 0;

    /* 1. Calcul de chaque ligne */
    const lignesCalc = [];
    for (const l of L) {
      if (l.type === "surnet") continue;
      const nb = val(l, "nombre"), tx = val(l, "taux"), mt = val(l, "montant");
      if (nb === null || tx === null || mt === null || nb === 0 || tx === 0) continue;
      const formes = l.type === "cotisation" ? [nb * tx / 100] : [nb * tx, nb * tx / 100, nb * tx / 30, nb * tx / 360, nb - tx].flatMap(f => mt < 0 ? [f, -f] : [f]);
      const att = formes.reduce((b, f) => Math.abs(f - mt) < Math.abs(b - mt) ? f : b, formes[0]);
      lignesCalc.push({ lib: l.libelle, ok: Math.abs(att - mt) <= tolerance(mt), attendu: att, montant: mt, retenue: ["cotisation", "pas"].includes(l.type) });
    }
    const fausses = lignesCalc.filter(x => !x.ok);
    if (lignesCalc.length) {
      const impact = fausses.reduce((s, f) => s + (f.retenue ? (Math.abs(f.montant) - Math.abs(f.attendu)) : (f.attendu - f.montant)), 0);
      add({ id: "arith", groupe: "Calcul des lignes", statut: fausses.length ? "ecart" : "ok",
        titre: fausses.length ? `${fausses.length} ligne(s) où le calcul ne tombe pas juste` : `Calcul juste sur les ${lignesCalc.length} lignes avec quantité et taux`,
        detail: fausses.length ? fausses.map(f => `${f.lib || "Ligne"} : ${fmtE(f.attendu)} calculés, ${fmtE(f.montant)} sur le bulletin`).join(" · ") : "Quantité × valeur unitaire = montant (traitement fixe en trentièmes, garantie et avance forfaitaire en différence, PUA au 1/360e).",
        impact: fausses.length ? eur(impact) : 0 });
    }

    /* 2. Primes de vol et minimum garanti */
    // Lignes du mois d'activité : sans code, ou rappel « RAP AAAAMM » du mois d'activité (les éléments variables sont payés le mois suivant)
    const moisCode = l => { const m = String(l.code || "").match(/(\d{4})(\d\d)/); return m ? `${m[1]}-${m[2]}` : null; };
    const duMois = l => { const c = moisCode(l); return !c || c === p.ymActivite; };
    const lpv = deType("pv"), lgar = deType("garantie").filter(duMois);
    const avanceF = L.some(l => /AVANCE FORFAIT/i.test(l.libelle));
    const deMoisL = ym => { const t = ymLong(ym); return (/^[aeiouyàâéèêîôûh]/i.test(t) ? "d'" : "de ") + t; };
    // Salaire mensuel minimum garanti (SMMG) : 85 PV par mois, proratisé par trentièmes.
    // Jours de présence × 1,127 en long-courrier (× 1 en moyen-courrier) + jours d'arrêt × 1 ; les congés (jours SGMM) n'entrent pas dans le calcul.
    const jSGMMbul = L.filter(l => /SGMM/i.test(l.libelle) && duMois(l)).reduce((x, l) => x + (val(l, "nombre") || 0), 0);
    const jMal = A.jMaladie || 0, jATm = A.jAT || 0, kMG = A.regime === "LC" ? REGLES.mgCoefLC : 1;
    // Trentièmes de présence retenus par Air France : 30 − jours payés en SGMM (congés, accident du travail) − jours de maladie − absences non payées.
    // Sans ligne SGMM ni arrêt, ce sont les trentièmes de l'EP4 (« Nb 30ème »).
    const presMG = jSGMMbul || jMal ? Math.max(0, 30 - jSGMMbul - jMal - (jSGMMbul ? 0 : jATm) - (A.jSansCertif || 0) - (A.jSansSolde || 0)) : A.presence;
    const mgPVm = (kMG * presMG + jMal) * REGLES.mgPV / 30;
    A.mg = mgPVm; A.presenceMG = presMG; A.pvDues = Math.max(A.pvActivite, mgPVm);
    if (A.pvei > 0 && (A.hcR > 0 || A.mg > 0)) {
      const qte = lpv.reduce((s, l) => s + (val(l, "nombre") ?? (val(l, "montant") || 0) / A.pvei), 0);
      const payeE = somme(lpv, "montant"), garE = somme(lgar, "montant");
      const dueE = A.pvDues * A.pvei, totalPaye = payeE + garE, ecartTotal = dueE - totalPaye;
      const detail = [
        A.ep4 ? `EP4 : ${fmtH(A.hcR)} HC rémunérées` : `Heures créditées rémunérées : ${fmtH(A.hcR)} HC`,
        `× ${fmtC(A.coef)} = ${fmtPV(A.pvHC)} PV`,
        A.pvNuit ? `nuit : ${fmtPV(A.pvNuit)} PV` : "", A.pv10 ? `vols de plus de 10 h : ${fmtPV(A.pv10)} PV` : "",
        A.pvMaladie ? `forfait maladie : ${fmtPV(A.pvMaladie)} PV` : "",
        `soit ${fmtPV(A.pvActivite)} PV d'activité ; payées : ${fmtPV(qte)} PV`
      ].filter(Boolean).join(" · ");
      if (!lpv.length && A.hcR <= 0) {
        // Mois sans heure créditée (arrêt, congés) : seules les garanties s'appliquent, contrôlées ci-dessous
        if (A.jMaladie && !avanceF && !lgar.some(l => /MALADIE|80 ?PV/i.test(l.libelle))) add({ id: "pv", groupe: "Primes de vol", statut: "verif", titre: "Aucun minimum garanti maladie sur le bulletin",
          detail: `Pendant l'arrêt : ${REGLES.pvMaladieMois} PV par mois au prorata des jours, soit ${fmtPV(REGLES.pvMaladieMois * A.jMaladie / 30)} PV (${fmtE(REGLES.pvMaladieMois * A.jMaladie / 30 * A.pvei)}) pour ${A.jMaladie} jours. Ils peuvent être payés sur un prochain bulletin.` });
      } else if (!lpv.length) {
        add({ id: "pv", groupe: "Primes de vol", statut: "verif", titre: "Aucune ligne de primes de vol sur le bulletin", detail: `Attendu : ${fmtPV(A.pvActivite)} PV d'activité (${fmtE(A.pvActivite * A.pvei)}).` });
      } else if (Math.abs(qte - A.pvActivite) <= 0.05) {
        add({ id: "pv", groupe: "Primes de vol", statut: "ok", titre: `Primes de vol d'activité conformes (${fmtPV(qte)} PV)`, detail, attendu: `${fmtPV(A.pvActivite)} PV`, paye: `${fmtPV(qte)} PV` });
      } else if (Math.abs(qte - A.pvActiviteAutre) <= 0.05) {
        // PV payées exactement au coefficient de l'autre régime : c'est le profil (MC/LC) qui est à corriger
        add({ id: "pv", groupe: "Primes de vol", statut: "verif", impact: 0, attendu: `${fmtPV(A.pvActivite)} PV (${A.regime})`, paye: `${fmtPV(qte)} PV`,
          titre: `PV payées au coefficient ${A.regimeAutre === "LC" ? "long" : "moyen"}-courrier (1 HC = ${fmtC(A.coefAutre)} PV) : vérifiez le régime de l'adhérent`,
          detail: detail + ` · Le bulletin correspond exactement au coefficient ${A.regimeAutre} (${fmtC(A.coefAutre)}), alors que le profil indique ${A.regime} (${fmtC(A.coef)}). Si l'adhérent est ${A.regimeAutre === "LC" ? "long" : "moyen"}-courrier, corrigez le régime dans le profil${A.ep4 ? "" : " ; l'import de l'EP4 le détecte automatiquement"}.` });
      } else {
        const ancien = A.nouveauCoef && Math.abs(qte - A.pvActiviteAncien) <= 0.05;
        const couvert = Math.abs(ecartTotal) <= Math.max(0.5, dueE * 0.002) || ecartTotal < 0;
        add({ id: "pv", groupe: "Primes de vol", statut: couvert ? "verif" : "ecart", impact: couvert ? 0 : eur(ecartTotal),
          attendu: `${fmtPV(A.pvActivite)} PV × ${fmtE(A.pvei)} = ${fmtE(A.pvActivite * A.pvei)}`, paye: `${fmtPV(qte)} PV = ${fmtE(payeE)}`,
          titre: ancien ? `Ancien coefficient appliqué : ${fmtC(A.coefAncien)} au lieu de ${fmtC(A.coef)} PV par heure créditée`
            : (qte < A.pvActivite ? `Il manque ${fmtPV(A.pvActivite - qte)} PV d'activité` : `${fmtPV(qte - A.pvActivite)} PV d'activité payées en plus`),
          detail: detail + (couvert && qte < A.pvActivite ? " · Sans effet sur la paie ce mois : le minimum garanti couvre l'écart." : "") +
            (ancien ? ` · Depuis l'activité d'octobre 2026, 1 HC rémunérée = ${fmtC(A.coef)} PV (${A.regime}).` : "") });
      }
      // Salaire mensuel minimum garanti (SMMG)
      const mgE = mgPVm * A.pvei;
      const calcMG = `(${kMG !== 1 ? `${String(kMG).replace(".", ",")} × ` : ""}${presMG} j de présence${jMal ? ` + ${jMal} j d'arrêt` : ""}) × ${REGLES.mgPV} PV ÷ 30 = ${fmtPV(mgPVm)} PV × ${fmtE(A.pvei)} = ${fmtE(mgE)}` +
        (jSGMMbul ? ` (${fmtN(jSGMMbul)} j de congés payés en SGMM, hors calcul)` : "");
      const lSMMG = lgar.filter(l => /SALAIRE MENSUEL|SAL\.? ?MINI|SMMG|MINI(MUM)?\.? ?GARA/i.test(l.libelle) && !/MALADIE|80 ?PV/i.test(l.libelle));
      const lGMR = lgar.filter(l => /GARANTIE MENSUELLE/i.test(l.libelle));
      const lMal = lgar.filter(l => /MALADIE|80 ?PV/i.test(l.libelle));
      const malE = somme(lMal, "montant");
      // Minimum garanti maladie : 80 PV par mois, au prorata des jours d'arrêt
      if (lMal.length) {
        const jL = lMal.reduce((x, l) => x + (val(l, "nombre") || 0), 0), tauxAtt = REGLES.pvMaladieMois * A.pvei / 30, attE = jMal * tauxAtt, d = attE - malE;
        add({ id: "mgmal", groupe: "Primes de vol", statut: Math.abs(d) <= 0.5 ? "ok" : d > 0 && jMal ? "ecart" : "verif", impact: d > 0.5 && jMal ? eur(d) : 0,
          attendu: `${jMal} j × ${fmtE(tauxAtt)} = ${fmtE(attE)}`, paye: `${fmtN(jL)} j = ${fmtE(malE)}`,
          titre: Math.abs(d) <= 0.5 ? `Minimum garanti maladie conforme (${fmtN(jL)} j × ${fmtE(tauxAtt)})` : `Minimum garanti maladie : ${fmtE(malE)} au lieu de ${fmtE(attE)}`,
          detail: `Pendant l'arrêt : ${REGLES.pvMaladieMois} PV par mois au prorata des jours, soit ${REGLES.pvMaladieMois} × ${fmtE(A.pvei)} ÷ 30 = ${fmtE(tauxAtt)} par jour · jours d'arrêt en ${ymLong(p.ymActivite)} : ${jMal}.` });
      }
      // Garantie mensuelle de rémunération : garantie individuelle sur les jours de présence, comparée aux PV payées
      let pvGaranties = payeE;
      if (lGMR.length) {
        const base = lGMR.reduce((x, l) => x + (val(l, "nombre") || 0), 0), compl = somme(lGMR, "montant"), dGMR = Math.max(0, base - payeE) - compl;
        pvGaranties = Math.max(payeE, base);
        const plein = presMG > 0 ? base / presMG * 30 : 0;
        add({ id: "gmr", groupe: "Primes de vol", statut: Math.abs(dGMR) <= 0.05 ? "ok" : "verif", impact: 0, attendu: fmtE(Math.max(0, base - payeE)), paye: fmtE(compl),
          titre: Math.abs(dGMR) <= 0.05 ? `Garantie mensuelle de rémunération : ${fmtE(base)} garantis, complément de ${fmtE(compl)}` : `Garantie mensuelle de rémunération : complément de ${fmtE(compl)} au lieu de ${fmtE(Math.max(0, base - payeE))}`,
          detail: `Montant garanti ${fmtE(base)} − primes de vol payées ${fmtE(payeE)} = ${fmtE(Math.max(0, base - payeE))}.` +
            (plein ? ` Pour ${presMG} trentièmes de présence, soit ${fmtE(plein)} (${fmtPV(plein / A.pvei)} PV) pour un mois complet. La référence (rémunération moyenne de PNC de même emploi, unité de vol et base) ne figure pas sur le bulletin.` : "") + (jDeleg >= REGLES.delegation.seuilGarantie ? ` Garantie des représentants : ${fmtN(jDeleg)} jours de déprogrammation ce mois.` : "") });
      }
      const valeur = pvGaranties + malE;
      if (lSMMG.length) {
        const baseAF = lSMMG.reduce((x, l) => x + (val(l, "nombre") || 0), 0), valAF = lSMMG.reduce((x, l) => x + (val(l, "taux") || 0), 0), compl = somme(lSMMG, "montant");
        const diff = mgE - baseAF, attCompl = Math.max(0, mgE - valeur), dCompl = attCompl - compl;
        const statut = diff > 1 || dCompl > 1 ? "ecart" : Math.abs(dCompl) > 1 || Math.abs(valAF - valeur) > 1 ? "verif" : "ok";
        add({ id: "mg", groupe: "Primes de vol", statut, impact: statut === "ecart" ? eur(Math.max(diff, dCompl)) : 0, attendu: `${fmtE(mgE)} (complément ${fmtE(attCompl)})`, paye: `${fmtE(baseAF)} (complément ${fmtE(compl)})`,
          titre: statut === "ok" ? `SMMG conforme : ${fmtE(baseAF)}, complément de ${fmtE(compl)}` : diff > 1 ? `SMMG retenu par Air France inférieur de ${fmtE(diff)} au calcul` : `Complément SMMG : ${fmtE(compl)} au lieu de ${fmtE(attCompl)}`,
          detail: `SMMG : ${calcMG}. Air France : ${fmtE(baseAF)} − ${fmtE(valAF)} déjà versés = ${fmtE(compl)}. ` +
            `Déjà versé selon le calcul : primes de vol ${lGMR.length ? "garanties" : "payées"} ${fmtE(pvGaranties)}${malE ? ` + minimum garanti maladie ${fmtE(malE)}` : ""} = ${fmtE(valeur)}.` +
            (baseAF > mgE + 1 ? " Air France retient un SMMG supérieur au calcul : rien à réclamer." : "") +
            (diff > 1 ? " Demandez à la gestion PNC le nombre de trentièmes de présence et d'arrêt retenus." : "") });
      } else if (avanceF && !lpv.length && !lgar.length) {
        const la = L.filter(l => /AVANCE FORFAIT/i.test(l.libelle));
        add({ id: "mg", groupe: "Primes de vol", statut: "info", impact: 0, titre: `Primes de vol ${deMoisL(p.ymActivite)} versées en avance forfaitaire`,
          detail: `Bulletin : ${la.map(l => `${l.libelle} ${fmtE(val(l, "montant") || 0)}${val(l, "nombre") ? ` (base ${fmtE(val(l, "nombre"))})` : ""}`).join(" · ")}. L'activité du mois n'a pas encore été décomptée : primes de vol, minimum garanti maladie et SMMG seront régularisés (SMMG attendu : ${calcMG}) sur un prochain bulletin, à contrôler à sa réception.` });
      } else if (valeur + 0.5 < mgE) {
        add({ id: "mg", groupe: "Primes de vol", statut: "ecart", impact: eur(mgE - valeur), titre: `SMMG non appliqué : il manque ${fmtE(mgE - valeur)}`, attendu: fmtE(mgE), paye: fmtE(valeur),
          detail: `SMMG : ${calcMG}. Versé : primes de vol ${fmtE(pvGaranties)}${malE ? ` + minimum garanti maladie ${fmtE(malE)}` : ""} = ${fmtE(valeur)}. Aucune ligne « Complément salaire mensuel minimum garanti » sur le bulletin.` });
      } else if (lgar.length || presMG < 30) {
        add({ id: "mg", groupe: "Primes de vol", statut: "ok", impact: 0, attendu: `au moins ${fmtE(mgE)}`, paye: fmtE(valeur),
          titre: `SMMG couvert : ${fmtE(valeur)} versés pour un minimum de ${fmtE(mgE)}`, detail: `SMMG : ${calcMG}. Aucun complément dû.` });
      }
      const tauxLus = [...new Set(lpv.map(l => val(l, "taux")).filter(x => x > 0).map(x => arr(x, 4)))];
      const autres = tauxLus.filter(t => Math.abs(t - A.pvei) > 0.011 && Math.abs(t - A.pvei * A.coef) > 0.011 && Math.abs(t - A.pvei * A.coefAncien) > 0.011);
      if (autres.length) add({ id: "pvtaux", groupe: "Primes de vol", statut: "verif", titre: "Taux des primes de vol différent de votre valeur de PV",
        detail: `Taux lus : ${autres.map(fmtE).join(", ")} ; valeur de PV : ${fmtE(A.pvei)}. Vérifiez la classe, l'échelon et la date d'effet des augmentations.` });
    }

    /* 3. Heures supplémentaires */
    const lhs = deType("hs");
    if (A.hcD > 0) {
      const hsPayees = lhs.reduce((m, l) => Math.max(m, val(l, "nombre") || 0), 0);
      const det = `Heures créditées décomptées : ${fmtH(A.hcD)} HC · seuil : ${fmtH(A.seuil)} HC` +
        (A.joursAbattement ? ` (${fmtH(A.seuilBase)} − 2,5 h × ${A.joursAbattement} j)` : "") +
        ` · heures sup dues : ${fmtH(A.hs)} · payées : ${lhs.length ? fmtH(hsPayees) : "aucune"}`;
      if (A.hs < 0.05 && !lhs.length) add({ id: "hs", groupe: "Heures supplémentaires", statut: "ok", titre: "Pas d'heures supplémentaires dues ce mois", detail: det });
      else if (lhs.length && Math.abs(A.hs - hsPayees) <= 0.05) add({ id: "hs", groupe: "Heures supplémentaires", statut: "ok", titre: `Heures supplémentaires conformes (${fmtH(A.hs)} h)`, detail: det, attendu: `${fmtH(A.hs)} h`, paye: `${fmtH(hsPayees)} h` });
      else if (A.hs > hsPayees) add({ id: "hs", groupe: "Heures supplémentaires", statut: "ecart", impact: eur((A.hs - hsPayees) * A.hsTaux), estime: true, attendu: `${fmtH(A.hs)} h`, paye: `${fmtH(hsPayees)} h`,
        titre: `Il manque ${fmtH(A.hs - hsPayees)} heure(s) supplémentaire(s)`, detail: det + ` · Montant : 1/75e du fixe (et de la prime de fonction) majoré de 25 % + 25 % du taux moyen de PV par heure créditée, soit ${fmtE(A.hsTaux)} par heure.` });
      else add({ id: "hs", groupe: "Heures supplémentaires", statut: "verif", titre: `${fmtH(hsPayees - A.hs)} heure(s) sup payée(s) au-delà du calcul`, detail: det, attendu: `${fmtH(A.hs)} h`, paye: `${fmtH(hsPayees)} h` });
    }

    /* 4. EP4 : contrôle interne et concordance avec le bulletin */
    if (ep4 && A.regimeCorrige) add({ id: "regime", groupe: "À savoir", statut: "info",
      titre: `Régime retenu d'après l'EP4 : ${A.regime === "LC" ? "long" : "moyen"}-courrier`,
      detail: `Le profil indiquait ${A.regimeProfil === "LC" ? "long" : "moyen"}-courrier, mais l'EP4 applique 1 HC = ${fmtC(arr(A.coefEP4, 3))} PV, coefficient ${A.regime} de la période. Le contrôle est fait en ${A.regime}.` });
    if (ep4) {
      const G = "Contrôle de l'EP4", C = "Concordance EP4 ↔ bulletin";
      const k = A.coefEP4;
      if (k) {
        const okK = Math.abs(k - A.coef) < 0.0015;
        // Coefficient de l'autre régime (MC/LC) : c'est le profil qui est mal renseigné, pas la paie
        const autreK = !okK && Math.abs(k - A.coefAutre) < 0.0015;
        add({ id: "coef", groupe: G, statut: okK ? "ok" : autreK ? "verif" : "ecart", impact: 0, attendu: `1 HC = ${fmtC(A.coef)} PV`, paye: `1 HC = ${fmtC(arr(k, 3))} PV`,
          titre: okK ? `Coefficient appliqué sur l'EP4 : 1 HC = ${fmtC(A.coef)} PV`
            : autreK ? `L'EP4 applique le coefficient ${A.regimeAutre === "LC" ? "long" : "moyen"}-courrier (1 HC = ${fmtC(A.coefAutre)} PV) : vérifiez le régime dans le profil`
            : `L'EP4 applique 1 HC = ${fmtC(arr(k, 3))} PV au lieu de ${fmtC(A.coef)}`,
          detail: `PV vol et sol ÷ HC rémunérées = ${fmtPV((T4.total || T4.vol).pv)} ÷ ${fmtH((T4.total || T4.vol).hcr)}.` +
            (okK ? "" : autreK ? ` C'est le coefficient ${A.regimeAutre} de la période, alors que le profil indique ${A.regime} : corrigez le régime de l'adhérent dans le profil.` : " Le manque à gagner est chiffré dans « Primes de vol ».") });
      }
      const R = A.recalcul;
      if (R && R.lignes.length) {
        const ecarts = R.lignes.filter(x => x.ecarts.length);
        add({ id: "recalc", groupe: G, statut: ecarts.length ? "verif" : "ok",
          titre: ecarts.length ? `Recalcul : écart sur ${ecarts.length} vol(s) sur ${R.lignes.length}` : `Heures créditées recalculées : identiques sur les ${R.lignes.length} vols`,
          detail: ecarts.length ? ecarts.map(x => `${x.date} ${x.vol} : ` + x.ecarts.map(e => `${e.champ} ${fmtH(e.calcule)} (EP4 ${fmtH(e.ep4)})`).join(", ")).join(" · ")
            : `Temps de vol, TSV, temps d'absence, nuit et vols de plus de 10 h recalculés selon l'accord.` + (R.rotations.some(x => x.cheval) ? ` ${R.rotations.filter(x => x.cheval).length} rotation(s) à cheval sur deux mois : heures réparties entre les deux EP4, contrôlées vol par vol.` : "") });
      }
      if (T4.totalPV !== null && T4.totalPV !== undefined && T4.total) {
        const somme4 = (T4.total.pv || 0) + (T4.total.pvNuit || 0) + (T4.total.pvVld || 0);
        add({ id: "tot4", groupe: G, statut: Math.abs(somme4 - T4.totalPV) <= 0.02 ? "ok" : "verif", impact: 0,
          titre: Math.abs(somme4 - T4.totalPV) <= 0.02 ? `Total PV de l'EP4 juste (${fmtPV(T4.totalPV)} PV)` : "Total PV de l'EP4 incohérent",
          detail: `${fmtPV(T4.total.pv)} PV vol et sol + ${fmtPV(T4.total.pvNuit || 0)} nuit + ${fmtPV(T4.total.pvVld || 0)} VLD = ${fmtPV(somme4)}.` });
      }
      if (T4.seuilHS !== null && T4.seuilHS !== undefined) {
        const okS = Math.abs(T4.seuilHS - A.seuil) <= 0.01, okH = Math.abs((T4.hsNb || 0) - A.hs) <= 0.05;
        add({ id: "seuil4", groupe: G, statut: okS && okH ? "ok" : "verif",
          titre: okS && okH ? `Seuil d'heures sup juste (${fmtH(T4.seuilHS)} HC pour ${T4.nb30 ?? A.presence} trentièmes)` : "Seuil ou nombre d'heures sup de l'EP4 à vérifier",
          detail: `EP4 : seuil ${fmtH(T4.seuilHS)}, calcul HS ${fmtH(T4.calculHS)}, HS ${fmtH(T4.hsNb || 0)} · recalcul : seuil ${fmtH(A.seuil)}, HS ${fmtH(A.hs)}.` });
      }
      // Concordance
      const ymEP4 = ep4.entete && ep4.entete.ym;
      if (ymEP4 && p.ymPaie) {
        const okM = ymAjoute(ymEP4, 1) === p.ymPaie;
        add({ id: "mois", groupe: C, statut: okM ? "ok" : "verif", titre: okM ? `EP4 de ${ymLong(ymEP4)} ↔ bulletin de ${ymLong(p.ymPaie)}` : "L'EP4 ne correspond pas au mois d'activité du bulletin",
          detail: okM ? "Les éléments variables de l'activité du mois sont payés le mois suivant." : `EP4 : ${ymLong(ymEP4)} ; le bulletin de ${ymLong(p.ymPaie)} paie l'activité de ${ymLong(ymAjoute(p.ymPaie, -1))}.` });
      }
      if (lpv.length && T4.totalPV !== null && T4.totalPV !== undefined) {
        const qte = somme(lpv, "nombre"), ok = Math.abs(qte - T4.totalPV) <= 0.02;
        add({ id: "pv4", groupe: C, statut: ok ? "ok" : "verif", impact: 0, attendu: `${fmtPV(T4.totalPV)} PV`, paye: `${fmtPV(qte)} PV`,
          titre: ok ? `PV de l'EP4 reportées sur le bulletin (${fmtPV(qte)} PV)` : `PV de l'EP4 (${fmtPV(T4.totalPV)}) ≠ PV payées (${fmtPV(qte)})`, detail: "" });
      }
      if (infos.hcM1 !== undefined && infos.hcM1 !== null && T4.calculHS !== null && T4.calculHS !== undefined) {
        const ok = Math.abs(infos.hcM1 - T4.calculHS) <= 0.02;
        add({ id: "hcm1", groupe: C, statut: ok ? "ok" : "verif", titre: ok ? `Heures créditées de M-1 identiques (${fmtH(infos.hcM1)})` : "Heures créditées de M-1 différentes de l'EP4",
          detail: `Bulletin : ${fmtH(infos.hcM1)} · EP4 (calcul HS) : ${fmtH(T4.calculHS)}.` });
      }
      const F = (ep4.frais && ep4.frais.totaux) || {};
      const codeYM = l => { const m = String(l.code || "").match(/RAP\s*(\d{4})(\d\d)/); return m ? `${m[1]}-${m[2]}` : null; };
      const duMois = l => !ymEP4 || !codeYM(l) || codeYM(l) === ymEP4;
      const lirTout = deType("ir").filter(duMois), doubles = lirTout.filter(l => /DOUBL/.test(sansAcc(l.libelle))), lir = lirTout.filter(l => !doubles.includes(l));
      if (lir.length || F.exo || F.nonExo) {
        const estExo = l => { const x = sansAcc(l.libelle); return /N\.?\s?SOUMIS|NON SOUMIS/.test(x) || (/EXONER/.test(x) && !/NON EXONER/.test(x)); };
        const exo = lir.filter(estExo), non = lir.filter(l => !estExo(l));
        const se = somme(exo, "montant"), sn = somme(non, "montant"), ae = F.exo || 0, an = F.nonExo || 0;
        const okTotal = Math.abs(se + sn - ae - an) <= 0.11, ok = okTotal && Math.abs(se - ae) <= 0.11;
        add({ id: "ir", groupe: C, statut: ok ? "ok" : (okTotal ? "verif" : "ecart"), impact: okTotal ? 0 : eur(ae + an - se - sn), attendu: fmtE(ae + an), paye: fmtE(se + sn),
          titre: ok ? `Indemnités repas conformes (${fmtE(ae + an)})` : (okTotal ? "Indemnités repas : bon total, répartition exonéré / non exonéré différente" : `Indemnités repas : ${fmtE(ae + an - se - sn)} d'écart avec l'EP4`),
          detail: `EP4 : ${fmtE(ae)} exonérés + ${fmtE(an)} non exonérés · bulletin : ${fmtE(se)} + ${fmtE(sn)}.` + (doubles.length ? ` Indemnités doublées de fin d'année en plus : ${fmtE(somme(doubles, "montant"))}.` : "") });
      }
      // Indemnité transport exonérée : trajets liés aux vols (journées sol et délégation contrôlées plus bas)
      const ltr = deType("transport").filter(l => /TRANSPORT/.test(sansAcc(l.libelle)) && /EXO/.test(sansAcc(l.libelle)) && duMois(l));
      const fl = (ep4.frais && ep4.frais.lignes) || [];
      const kmVols = fl.filter(x => /^\d{3,5}$/.test(x.ligne)).reduce((s, x) => s + (x.km || 0), 0), kmSol = fl.filter(x => !/^\d{3,5}$/.test(x.ligne)).reduce((s, x) => s + (x.km || 0), 0);
      if (kmVols || ltr.length) {
        const km = somme(ltr, "nombre"), ok = Math.abs(km - kmVols) <= 0.01;
        const tx = ltr.length ? val(ltr[0], "taux") || 0 : 0;
        add({ id: "km", groupe: C, statut: ok ? "ok" : "ecart", impact: ok ? 0 : eur((kmVols - km) * tx), attendu: `${fmtH(kmVols)} km`, paye: `${fmtH(km)} km`,
          titre: ok ? `Indemnité transport : ${fmtH(km)} km retrouvés` : `Indemnité transport : ${fmtH(km)} km payés pour ${fmtH(kmVols)} km de trajets liés aux vols`,
          detail: `Trajets liés aux vols sur l'EP4 : ${fmtH(kmVols)} km` + (kmSol ? ` (les ${fmtN(kmSol)} km des journées sol sont contrôlés dans « Immobilisations sol et délégation »)` : "") + "." });
      }
      const decB = infos.decouchersParMois && ymEP4 && infos.decouchersParMois[ymEP4] !== undefined ? infos.decouchersParMois[ymEP4] : (infos.decouchers || 0);
      if (F.mtDec || decB) {
        const ok = Math.abs((F.mtDec || 0) - decB) <= 0.02;
        add({ id: "dec", groupe: C, statut: ok ? "ok" : "verif", attendu: fmtE(F.mtDec || 0), paye: fmtE(decB), titre: ok ? `Découchers identiques (${fmtE(F.mtDec || 0)})` : "Montant des découchers différent",
          detail: `EP4 : ${fmtE(F.mtDec || 0)} · bulletin : ${fmtE(decB)}.` });
      }

      /* Immobilisations sol et délégation */
      const D = "Immobilisations sol et délégation", RD = REGLES.delegation;
      const heure = x => { const m = String(x || "").match(/(\d\d)\s*\|\s*(\d\d):(\d\d)/); return m ? { j: m[1], h: +m[2] + m[3] / 60 } : null; };
      const jj = dt => String(dt || "").slice(0, 5);
      // Journées sol de l'EP4 : 4 HC par journée, 2 par demi-journée, × coefficient
      const rowsSol = (ep4.decompte || []).filter(r => r.sol && r.vol === "Tsol");
      if (rowsSol.length) {
        const acts = ep4.activites || [];
        const pbs = [], desc = [];
        let hcSol = 0;
        for (const r of rowsSol) {
          const a = acts.find(x => x.type === r.type && x.code === r.sab && heure(x.debut) && heure(x.debut).j === String(r.date).slice(0, 2));
          const d0 = a && heure(a.debut), d1 = a && heure(a.fin);
          const duree = d0 && d1 && d0.j === d1.j ? d1.h - d0.h : null;
          const plage = d0 && d1 ? ` ${String(a.debut).split("|")[1].trim()}–${String(a.fin).split("|")[1].trim()}` : "";
          const hc = r.h2r ?? r.h2;
          if (hc === null || hc === undefined) { desc.push(`${jj(r.date)} ${r.type} ${r.sab}${plage} : sans HC`); continue; }
          hcSol += hc;
          const att = duree === null ? null : (duree > 5 ? REGLES.hcJourSol : REGLES.hcDemiJourSol);
          const pvAtt = arr(hc * A.coef, 2);
          if (att !== null && Math.abs(hc - att) > 0.01) pbs.push(`${jj(r.date)} ${r.type} ${r.sab} : ${fmtN(hc)} HC pour ${fmtN(duree)} h d'activité (attendu ${fmtN(att)} HC)`);
          if (r.pvVol !== null && r.pvVol !== undefined && Math.abs(r.pvVol - pvAtt) > 0.02) pbs.push(`${jj(r.date)} ${r.type} ${r.sab} : ${fmtPV(r.pvVol)} PV pour ${fmtN(hc)} HC (attendu ${fmtPV(pvAtt)})`);
          desc.push(`${jj(r.date)} ${r.type} ${r.sab}${plage} : ${fmtN(hc)} HC (${fmtPV(r.pvVol ?? pvAtt)} PV)`);
        }
        const T = T4.sol || {};
        if (T.hcr !== undefined && T.hcr !== null && Math.abs(T.hcr - hcSol) > 0.01) pbs.push(`total sol de l'EP4 : ${fmtN(T.hcr)} HC pour ${fmtN(hcSol)} HC détaillées`);
        const sans = desc.filter(x => / sans HC$/.test(x)).length;
        const cred = rowsSol.length - sans;
        add({ id: "sol", groupe: D, statut: pbs.length ? "verif" : (cred ? "ok" : "info"), impact: 0,
          titre: pbs.length ? `Immobilisations sol : ${pbs.length} point(s) à vérifier` : (cred ? `${cred} immobilisation(s) sol créditée(s) : ${fmtN(hcSol)} HC` : `${sans} activité(s) sol sans heures créditées`),
          detail: (pbs.length ? pbs.join(" · ") + " — " : "") + desc.join(" · ") + `. Règle : 4 HC par journée, 2 par demi-journée, × ${fmtC(A.coef)} PV.` +
            (sans ? " Les activités sans heures créditées sont signalées pour mémoire : si l'une d'elles devait l'être, rapprochez-la de votre planning." : "") });
      }
      // Jours de délégation (déprogrammation) : ligne « Rep » de l'EP4
      const lfrp = deType("delegation").filter(duMois);
      const qFrp = somme(lfrp, "nombre");
      if (repHC) {
        const pvAtt = arr(repHC * A.coef, 2), okPV = Math.abs((repEP4.pv || 0) - pvAtt) <= 0.02, okDemi = Math.abs(repHC / RD.hcDemiJour - Math.round(repHC / RD.hcDemiJour)) < 0.01;
        add({ id: "deleg", groupe: D, statut: okPV && okDemi ? "ok" : "ecart", impact: 0,
          attendu: `${fmtN(repHC)} HC × ${fmtC(A.coef)} = ${fmtPV(pvAtt)} PV`, paye: `${fmtPV(repEP4.pv || 0)} PV`,
          titre: okPV ? `${fmtN(jDeleg)} jour(s) de délégation : ${fmtN(repHC)} HC, ${fmtPV(repEP4.pv || 0)} PV` : `Jours de délégation : ${fmtPV(repEP4.pv || 0)} PV sur l'EP4 au lieu de ${fmtPV(pvAtt)}`,
          detail: `Chaque jour de déprogrammation est valorisé à 4 HC rémunérées (2 par demi-journée), soit ${fmtPV(RD.hcJour * A.coef)} PV par jour au coefficient ${fmtC(A.coef)}. EP4 (ligne « Rep ») : ${fmtN(repHC)} HC, ${fmtPV(repEP4.pv || 0)} PV.` +
            (okDemi ? "" : " Le nombre d'heures ne correspond pas à un nombre entier de demi-journées.") + (okPV ? "" : " Le manque à gagner éventuel est chiffré dans « Primes de vol ».") });
      }
      // Prime journée (FRP / MRP)
      if (repHC || lfrp.length) {
        const tx = lfrp.length ? val(lfrp[0], "taux") : null;
        const ymA = ymEP4 || p.ymActivite || "";
        const txRef = RD.primeJour.filter(([d]) => d <= ymA).pop();
        const txE = tx || (txRef ? txRef[1] : 0);
        const detail = `Prime uniforme par jour de déprogrammation (moitié pour une demi-journée) : 43,07 € au 1er mars 2023, revalorisée avec les augmentations générales` +
          (tx ? ` ; appliquée : ${fmtE(tx)} par jour` : "") + `. Jours d'après l'EP4 : ${fmtN(jDeleg)} (${fmtN(repHC)} HC ÷ 4).`;
        if (!lfrp.length) add({ id: "frp", groupe: D, statut: "ecart", impact: eur(jDeleg * txE), estime: true, attendu: `${fmtN(jDeleg)} j × ${fmtE(txE)}`, paye: "aucune ligne",
          titre: "Prime journée de délégation absente du bulletin", detail });
        else if (Math.abs(qFrp - jDeleg) <= 0.01) add({ id: "frp", groupe: D, statut: "ok", attendu: `${fmtN(jDeleg)} j`, paye: `${fmtN(qFrp)} j`,
          titre: `Prime journée de délégation : ${fmtN(qFrp)} j × ${fmtE(tx || 0)}`, detail });
        else if (qFrp < jDeleg) add({ id: "frp", groupe: D, statut: "ecart", impact: eur((jDeleg - qFrp) * txE), attendu: `${fmtN(jDeleg)} j`, paye: `${fmtN(qFrp)} j`,
          titre: `Prime journée de délégation : ${fmtN(qFrp)} j payé(s) pour ${fmtN(jDeleg)} j sur l'EP4`, detail });
        else add({ id: "frp", groupe: D, statut: "verif", attendu: `${fmtN(jDeleg)} j`, paye: `${fmtN(qFrp)} j`,
          titre: `Prime journée de délégation : ${fmtN(qFrp - jDeleg)} j payé(s) au-delà de l'EP4`, detail });
      }
      // Indemnité kilométrique des journées sol et de délégation (hors trajets liés aux vols)
      const ltrSol = deType("transport").filter(l => duMois(l) && !/EXO/.test(sansAccL(l)));
      const kmLignesSol = fl.filter(x => !/^\d{3,5}$/.test(x.ligne) && x.km > 0);
      const mode = arr0 => { const c = {}; arr0.forEach(x => { c[x] = (c[x] || 0) + 1; }); const e = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return e ? +e[0] : null; };
      const kmVol = mode(fl.filter(x => /^\d{3,5}$/.test(x.ligne) && x.km > 0).map(x => x.km));
      const kmJour = mode(kmLignesSol.map(x => x.km)) || (kmVol ? 2 * kmVol : null);
      if (kmSol || jDeleg || ltrSol.length) {
        const nbTrajets = Math.ceil(jDeleg - 1e-9), kmDeleg = jDeleg && kmJour ? nbTrajets * kmJour : 0;
        const attKm = kmSol + kmDeleg, km = somme(ltrSol, "nombre");
        const tx = (ltrSol.length && val(ltrSol[0], "taux")) || (ltr.length && val(ltr[0], "taux")) || REGLES.tauxKm.filter(([d]) => d <= (ymEP4 || p.ymActivite || "")).pop()[1];
        const incertain = (jDeleg && !kmJour) || Math.abs(jDeleg - nbTrajets) > 0.01;
        const part = [];
        if (kmLignesSol.length) part.push(`Journées sol avec trajet sur l'EP4 : ${kmLignesSol.map(x => `${x.ligne} ${fmtN(x.km)} km`).join(", ")}`);
        if (jDeleg) part.push(kmJour ? `${part.length ? "délégation" : "Délégation"} : ${fmtN(nbTrajets)} aller-retour × ${fmtN(kmJour)} km` : `${part.length ? "délégation" : "Délégation"} : ${fmtN(jDeleg)} j (distance domicile–base inconnue)`);
        const detail = (part.length ? part.join(" · ") + " · " : "") + `Bulletin : ${ltrSol.length ? ltrSol.map(l => `${l.libelle} ${fmtN(val(l, "nombre") || 0)} km`).join(", ") : "aucune ligne"} (× ${String(tx).replace(".", ",")} €/km).` +
          (jDeleg ? " Les trajets en véhicule personnel des journées de déprogrammation sont indemnisés au barème domicile–lieu de travail." : "");
        const diff = arr(km - attKm, 2);
        if (Math.abs(diff) <= 0.01) add({ id: "kmsol", groupe: D, statut: "ok", attendu: `${fmtN(attKm)} km`, paye: `${fmtN(km)} km`,
          titre: `Indemnité kilométrique sol et délégation : ${fmtN(km)} km retrouvés`, detail });
        else if (diff < 0) add({ id: "kmsol", groupe: D, statut: incertain ? "verif" : "ecart", impact: incertain ? 0 : eur(-diff * tx), attendu: `${fmtN(attKm)} km`, paye: `${fmtN(km)} km`,
          titre: `Indemnité kilométrique sol et délégation : ${fmtN(-diff)} km non payés`, detail });
        else add({ id: "kmsol", groupe: D, statut: "info", impact: 0, attendu: `${fmtN(attKm)} km`, paye: `${fmtN(km)} km`,   // en faveur de l'adhérent : rien à demander
          titre: `Indemnité kilométrique sol et délégation : ${fmtN(diff)} km payés en plus de l'EP4 (en votre faveur)`,
          detail: detail + " Écart en votre faveur : il peut correspondre à un trajet non détaillé sur l'EP4 (réunion, demi-journée)." });
      }
      // Garantie de rémunération des représentants (à partir de 3 jours de déprogrammation)
      if (jDeleg >= RD.seuilGarantie) {
        const lgm = lgar.filter(l => duMois(l) && /GARANTIE MENSUELLE/i.test(l.libelle));
        const pvE = somme(lpv.filter(duMois), "montant");
        if (lgm.length) {
          const g = lgm[0], q = val(g, "nombre") || 0, cpl = somme(lgm, "montant");
          add({ id: "garrep", groupe: D, statut: "ok", paye: fmtE(cpl),
            titre: `Garantie de rémunération des représentants appliquée : complément de ${fmtE(cpl)}`,
            detail: `${fmtN(jDeleg)} jours de déprogrammation (garantie à partir de 3 par mois en cas de sous-activité vol liée au mandat) : Air France garantit ${fmtE(q)} (primes de vol payées ${fmtE(pvE)} + complément ${fmtE(cpl)}). La référence est la rémunération moyenne des PNC à 100 % de même emploi, unité de vol et base ; elle ne figure pas sur le bulletin.` });
        } else add({ id: "garrep", groupe: D, statut: "verif", impact: 0, attendu: "garantie ou PV au-dessus de la moyenne de référence", paye: `PV ${fmtE(pvE)}, aucune garantie`,
          titre: `${fmtN(jDeleg)} jours de délégation sans garantie de rémunération`,
          detail: `À partir de 3 jours de déprogrammation dans le mois, une garantie mensuelle de rémunération s'applique en cas de sous-activité vol liée au mandat, en référence à la rémunération moyenne des PNC à 100 % de même emploi, unité de vol et base. Aucune ligne de garantie ce mois : c'est normal si vos primes de vol (${fmtE(pvE)}) dépassent cette moyenne. Demandez-la à la gestion PNC pour le confirmer.` });
      }
      // Congé de formation économique, sociale et syndicale
      const lcf = L.filter(l => /FORMATION SYNDICALE|CFESS/.test(sansAccL(l)));
      if (lcf.length) {
        const net = somme(lcf, "montant"), neutralise = Math.abs(net) <= 0.01 && lcf.some(l => (val(l, "montant") || 0) < 0);
        const sys = (ep4.activites || []).filter(a => a.code === "SYS");
        add({ id: "cfess", groupe: D, statut: neutralise ? "verif" : "ok", impact: 0, paye: fmtE(net),
          titre: neutralise ? "Congé de formation syndicale : maintien de salaire annulé par une retenue du même montant" : `Congé de formation syndicale : ${fmtE(net)} versés`,
          detail: `Le congé de formation économique, sociale et syndicale ouvre droit au maintien total de la rémunération par l'employeur. Bulletin : ${lcf.map(l => `${l.libelle} ${fmtE(val(l, "montant") || 0)}`).join(" · ")}.` +
            (sys.length ? ` EP4 : ${sys.length} jour(s) MIM SYS (${sys.map(a => String(a.debut).slice(0, 2)).join(", ")}) sans heures créditées.` : "") +
            (neutralise ? " Demandez à la gestion PNC comment ces jours sont rémunérés (traitement fixe, primes de vol, garantie)." : "") });
      }
    }

    /* Arrêt maladie et indemnités journalières */
    const AR = A.arrets;
    if (AR && (AR.joursArret || AR.releve.jours)) {
      const G = "Arrêt maladie", RI = REGLES.ij, ymA = p.ymActivite;
      const per = AR.aM.map(a => `du ${fmtD(a.du)} au ${fmtD(a.au)}${a.type === "at" ? " (accident du travail)" : ""}${a.ijDesJ1 ? " (prolongation d'un arrêt antérieur : IJ versées dès le 1er jour)" : a.prolongation ? " (prolongation)" : ""}`).join(", ");
      if (AR.joursArret) {
        const depasse = AR.cumul > RI.maintienJours, effectifs = AR.cumul > RI.effectifsJours;
        add({ id: "arret", groupe: G, statut: depasse ? "verif" : "ok",
          titre: `${AR.joursArret} jour(s) d'arrêt en ${ymLong(ymA)}${AR.joursCarence ? `, dont ${AR.joursCarence} de carence` : ""} · ${AR.cumul} jour(s) depuis le 1er janvier`,
          detail: `Arrêt ${per}. Jours indemnisables par la Sécurité sociale ce mois : ${AR.joursIndemnisables} (3 jours de carence au début d'un arrêt maladie, sauf prolongation et accident du travail ; Air France les paie). ` +
            `Air France maintient le salaire pendant l'arrêt, dans la limite de ${RI.maintienJours} jours par année civile${p.tempsAlterne ? " (moins en temps alterné)" : ""}, et déduit les IJ versées par la Sécurité sociale.` +
            (effectifs ? " Au-delà du 90e jour : sortie des effectifs PNC, suivi par la gestion paie." : "") +
            (depasse ? " Au-delà du 180e jour : fin du maintien, cessation provisoire de service et complément de la prévoyance (AXA, gestion Vivinter) : contrôlez ses versements." : "") });
      }
      // IJ versées par la Sécurité sociale (relevé importé)
      const R = AR.releve;
      if (R.jours) {
        const pbs = [];
        if (R.jours < AR.joursIndemnisables) pbs.push(`${AR.joursIndemnisables - R.jours} jour(s) indemnisable(s) absent(s) du relevé : paiement à venir ou relevé incomplet.`);
        if (AR.ijJour && R.journalier + 0.02 < AR.ijJour) pbs.push(AR.ijEstime
          ? `IJ de ${fmtE(R.journalier)} par jour, sous le maximum de ${fmtE(AR.ijJour)} : normal si votre salaire brut des 3 mois avant l'arrêt était inférieur à 1,4 Smic ; sinon, faites vérifier l'attestation de salaire transmise par Air France à la CPAM.`
          : `IJ attendue : 50 % × ${fmtE(AR.brut3)} ÷ 91,25 = ${fmtE(AR.ijJour)} par jour (plafond ${fmtE(AR.plafond)}) ; versée : ${fmtE(R.journalier)}.`);
        add({ id: "ijcpam", groupe: G, statut: pbs.length ? "verif" : "ok", impact: 0,
          attendu: AR.ijJour ? `${AR.joursIndemnisables} j × ${fmtE(AR.ijJour)}` : `${AR.joursIndemnisables} j`, paye: `${R.jours} j × ${fmtE(R.journalier)}`,
          titre: `IJ de la Sécurité sociale : ${R.jours} jour(s), ${fmtE(R.brut)} brut, ${fmtE(R.net)} net`,
          detail: (pbs.length ? pbs.join(" ") + " — " : "") + `Relevé : ${R.lignes.join(" · ")}. IJ = 50 % du salaire brut des 3 mois précédant l'arrêt ÷ 91,25, plafonné à 1,4 Smic` + (AR.plafond ? ` (${fmtE(AR.plafond)} par jour pour cet arrêt)` : "") + " ; CSG 6,2 % et CRDS 0,5 % prélevées par la CPAM." });
      }
      // Retenue des IJ sur le bulletin
      const estIJ = l => l.type === "ij" || (l.type === "surnet" && /(^| )(IJ|IJSS|I J S S|I J)( |$)|JOURNALIERE/.test(" " + sansAccL(l).replace(/[^A-Z0-9]+/g, " ") + " "));
      const codeL = l => { const m = String(l.code || "").match(/RAP\s*(\d{4})(\d\d)/); return m ? `${m[1]}-${m[2]}` : null; };
      const lij = L.filter(estIJ), lijM = lij.filter(l => !codeL(l) || codeL(l) === ymA), lijAutres = lij.filter(l => !lijM.includes(l));
      const manque = Math.max(0, AR.joursIndemnisables - R.jours), jx = R.journalier || AR.ijJour;
      const attBrut = R.jours || AR.ijJour ? arr(R.brut + manque * (jx || 0), 2) : null;
      const attNet = attBrut === null ? null : arr(R.net + manque * ijNetJour(jx || 0), 2);
      const estime = manque > 0 || !R.jours;
      const autres = lijAutres.length ? ` Autres retenues d'IJ sur ce bulletin (autres mois) : ${lijAutres.map(l => `${l.libelle} ${fmtE(val(l, "montant") || 0)}`).join(" · ")}.` : "";
      if (!lijM.length) {
        if (attBrut) add({ id: "ijretenue", groupe: G, statut: "info", attendu: `${fmtE(attBrut)} brut${estime ? " (estimation)" : ""}`, paye: "aucune retenue",
          titre: "Pas encore de retenue d'IJ sur ce bulletin",
          detail: `Air France maintient votre salaire et déduit ensuite les IJ versées par la Sécurité sociale : environ ${fmtE(attBrut)} brut pour ${ymLong(ymA)}. La retenue apparaîtra sur un prochain bulletin ; gardez cette somme de côté.` + autres });
      } else {
        const deduit = arr(-somme(lijM, "montant"), 2);
        const tol = 0.05 + 0.01 * Math.max(R.jours, AR.joursIndemnisables);
        const detLignes = lijM.map(l => `${l.libelle}${val(l, "nombre") ? ` ${fmtN(val(l, "nombre"))} × ${fmtN(val(l, "taux") || 0)}` : ""} = ${fmtE(val(l, "montant") || 0)}`).join(" · ");
        const base = `Bulletin : ${detLignes}. Relevé de la Sécurité sociale pour ${ymLong(ymA)} : ${R.jours ? `${fmtE(R.brut)} brut, ${fmtE(R.net)} net` : "non importé"}` + (manque && attBrut ? ` ; ${manque} jour(s) estimé(s) à ${fmtE(jx)}` : "") + "." + autres;
        if (attBrut === null) add({ id: "ijretenue", groupe: G, statut: "verif", paye: fmtE(deduit), titre: `Retenue d'IJ de ${fmtE(deduit)} : importez le relevé ameli pour la contrôler`, detail: base });
        else if (Math.abs(deduit - attBrut) <= tol || Math.abs(deduit - attNet) <= tol) add({ id: "ijretenue", groupe: G, statut: "ok", attendu: fmtE(Math.abs(deduit - attBrut) <= tol ? attBrut : attNet), paye: fmtE(deduit),
          titre: `Retenue d'IJ conforme : ${fmtE(deduit)} (${Math.abs(deduit - attBrut) <= tol ? "IJ brutes" : "IJ nettes"})`, detail: base });
        else if (estime && !R.jours && AR.joursCarence && Math.abs(lijM.reduce((x, l) => x + Math.abs(val(l, "nombre") || 0), 0) - AR.joursArret) < 0.01 && Math.abs(deduit - AR.joursArret * (jx || 0)) <= tol)
          add({ id: "ijretenue", groupe: G, statut: "verif", impact: 0, attendu: `${AR.joursIndemnisables} à ${AR.joursArret} j × ${fmtE(jx)}`, paye: fmtE(deduit),
            titre: `Retenue d'IJ sur ${AR.joursArret} jours : arrêt probablement prolongé, sans carence`,
            detail: base + ` Air France retient les IJ de tous les jours d'arrêt, sans les 3 jours de carence : c'est normal si l'arrêt prolonge un arrêt du mois précédent. Importez l'attestation de paiement des IJ (ameli) pour le confirmer.` });
        else if (deduit > attBrut) add({ id: "ijretenue", groupe: G, statut: estime ? "verif" : "ecart", impact: estime ? 0 : eur(deduit - attBrut), estime, attendu: `${fmtE(attBrut)} au plus`, paye: fmtE(deduit),
          titre: `Retenue d'IJ supérieure de ${fmtE(deduit - attBrut)} aux IJ versées par la Sécurité sociale`, detail: base + " Air France ne peut déduire que les IJ réellement versées pour la période." });
        else add({ id: "ijretenue", groupe: G, statut: "info", impact: 0, attendu: fmtE(attBrut), paye: fmtE(deduit),   // en faveur de l'adhérent
          titre: `Retenue d'IJ inférieure de ${fmtE(attBrut - deduit)} au relevé (en votre faveur pour l'instant)`, detail: base + " Une régularisation peut suivre sur un prochain bulletin." });
      }
    }

    /* 5. Traitement fixe */
    const lfixe = deType("fixe");
    if (A.tf > 0) {
      if (!lfixe.length) add({ id: "tf", groupe: "Éléments fixes", statut: "verif", titre: "Ligne de traitement fixe non saisie", detail: `Attendu : ${fmtE(A.tfAttendu)}.` });
      else {
        const paye = somme(lfixe, "montant"), e = A.tfAttendu - paye, ok = Math.abs(e) <= tolerance(A.tfAttendu);
        add({ id: "tf", groupe: "Éléments fixes", statut: ok ? "ok" : "ecart", impact: ok ? 0 : eur(e), attendu: fmtE(A.tfAttendu), paye: fmtE(paye),
          titre: ok ? `Traitement fixe conforme (${fmtE(paye)})` : `Traitement fixe : écart de ${fmtE(e)}`,
          detail: `Attendu : ${fmtE(A.tf)}` + (A.joursNonPayes ? ` × (30 − ${A.joursNonPayes}) / 30 = ${fmtE(A.tfAttendu)}` : "") + ` · payé : ${fmtE(paye)}` });
      }
    }
    if (p.fonction === "CC" || p.fonction === "CCP") {
      const lf = deType("fonction"), paye = somme(lf, "montant"), att = A.primeFonction;
      const ref = A.primeFonctionRef !== null ? ` (barème au 1er octobre 2026 : ${fmtE(A.primeFonctionRef)})` : "";
      if (!lf.length) add({ id: "fonction", groupe: "Éléments fixes", statut: att ? "ecart" : "verif", impact: eur(att), attendu: fmtE(att), paye: fmtE(0), titre: `Prime de fonction ${p.fonction} absente du bulletin`, detail: `Attendu : ${fmtE(att)}${ref}.` });
      else {
        const e = att - paye, ok = Math.abs(e) <= tolerance(att);
        add({ id: "fonction", groupe: "Éléments fixes", statut: ok ? "ok" : "ecart", impact: ok ? 0 : eur(e), attendu: fmtE(att), paye: fmtE(paye),
          titre: ok ? `Prime de fonction ${p.fonction} conforme` : `Prime de fonction ${p.fonction} : écart de ${fmtE(e)}`, detail: `Attendu : ${fmtE(att)}${ref} · payé : ${fmtE(paye)}` });
      }
    }
    if (A.primeCCdeclenche > 0) {
      const trouve = L.some(l => Math.abs((val(l, "montant") || 0) - A.primeCCdeclenche) <= 0.05);
      add({ id: "ccdecl", groupe: "Éléments fixes", statut: trouve ? "ok" : "verif", titre: trouve ? "Prime HST/STW déclenché CC retrouvée" : `Prime HST/STW déclenché CC : ${fmtE(A.primeCCdeclenche)} attendus`,
        detail: `${fmtH(n(p.hcvCC))} HCV effectuées en CC × 20 € brut.` });
    }

    /* 6. Congés (SGMM) */
    const lc = deType("conges").filter(duMois), nbC = somme(lc, "nombre");
    const obsConges = (d.observations || []).filter(o => /CONGE/.test(sansAcc(o.libelle)) && !/SYNDIC|FORMATION/.test(sansAcc(o.libelle)));
    const joursObs = p.ymActivite ? obsConges.reduce((s, o) => s + joursDansMois(o.du, o.au, p.ymActivite), 0) : 0;
    // Les jours d'accident du travail sont aussi payés en SGMM
    const jATc = A.arrets ? A.arrets.parType.at : (A.jAT || 0);
    const joursC = joursObs ? trentiemes(joursObs + jATc, p.ymActivite) : A.joursSGMM;   // en trentièmes
    if (joursC > 0) {
      const det = `${joursObs || joursC} jour(s) de congés` + (joursObs ? ` (observations du bulletin : ${obsConges.map(o => `${o.du.slice(8)}/${o.du.slice(5, 7)} au ${o.au.slice(8)}/${o.au.slice(5, 7)}`).join(", ")})` : "") +
        (joursObs && jATc ? ` + ${jATc} jour(s) d'accident du travail` : "") +
        ` indemnisé(s) au 1/30e du salaire global mensuel moyen` + (lc.length ? ` · bulletin : ${nbC ? fmtH(nbC) + " j, " : ""}${fmtE(somme(lc, "montant"))}` : "");
      const d1 = Math.abs(nbC - joursC), ok = lc.length && (!nbC || d1 < 0.01), proche = lc.length && jATc && d1 <= 1.01;
      add({ id: "conges", groupe: "Absences", statut: ok ? "ok" : proche ? "info" : "verif", attendu: `${joursC} j`, paye: lc.length ? `${fmtH(nbC)} j` : "aucune ligne",
        titre: lc.length ? (ok ? `SGMM : ${joursC} jour(s) indemnisé(s)` : `SGMM : ${fmtH(nbC)} jour(s) payé(s) pour ${joursC}`) : "Aucune ligne de congés sur le bulletin",
        detail: det + (proche && !ok ? " Écart d'un jour : le jour de l'accident est souvent payé à part (salaire du jour) ; à confirmer avec la gestion PNC si besoin." : "") });
    }
    if (A.jMaladie > 0 && !res.some(r => r.id === "mgmal") && !L.some(l => /AVANCE FORFAIT/i.test(l.libelle))) add({ id: "maladie", groupe: "Absences", statut: "verif", titre: `${A.jMaladie} jour(s) de maladie : maintien à contrôler`,
      detail: `Dans la limite de 180 jours : traitement fixe maintenu + forfait de 80 PV par mois au prorata (${fmtPV(REGLES.pvMaladieMois * A.jMaladie / 30)} PV). Les IJSS et la carence apparaissent sur des lignes séparées.` });

    /* 7. Totaux */
    const t = totaux || {};
    const brut = parseNombre(t.brut);
    if (isFinite(brut) && brut > 0) {
      const gains = L.filter(l => !["cotisation", "pas", "surnet"].includes(l.type));
      const sg = somme(gains, "montant"), e = brut - sg;
      add({ id: "brut", groupe: "Totaux", statut: Math.abs(e) <= 0.05 ? "ok" : "verif",
        titre: Math.abs(e) <= 0.05 ? `Total brut juste (${fmtE(brut)})` : `Le brut (${fmtE(brut)}) ne correspond pas aux lignes (${fmtE(sg)})`,
        detail: Math.abs(e) <= 0.05 ? "Somme des éléments de revenu brut." : "Écart souvent dû à une ligne non saisie ou supprimée." });
      const net = parseNombre(t.netAvantImpot);
      const cot = isFinite(parseNombre(t.cotisations)) ? Math.abs(parseNombre(t.cotisations)) : (deType("cotisation").length ? Math.abs(somme(deType("cotisation"), "montant")) : NaN);
      if (isFinite(net) && isFinite(cot)) {
        const sur = deType("surnet"), ss = somme(sur, "montant");
        const calc = brut - cot + ss, dn = net - calc;
        add({ id: "net", groupe: "Totaux", statut: Math.abs(dn) <= 0.05 ? "ok" : "verif",
          titre: Math.abs(dn) <= 0.05 ? `Net avant impôt juste (${fmtE(net)})` : `Net avant impôt : ${fmtE(dn)} d'écart avec le calcul`,
          detail: `Brut ${fmtE(brut)} − cotisations salariales ${fmtE(cot)}` + (sur.length ? ` ${ss < 0 ? "−" : "+"} ${fmtE(Math.abs(ss))} (${sur.map(l => l.libelle).join(", ")})` : "") + ` = ${fmtE(calc)}.` });
      }
    }

    /* 7 bis. Assiette des cotisations, DFS et montant des cotisations */
    const GC = "Cotisations et DFS", cots = (docs && docs.cotisations) || [];
    const brutT = parseNombre(t.brut);
    let brutSS = parseNombre(t.brutSS);
    // Totaux mensuels qui englobent un autre bulletin du mois (complémentaire non importé) : les bases des cotisations Urssaf, toutes identiques, font foi
    const basesU = d.fusion ? [] : [...new Set(cots.filter(c => !c.code && c.base !== null && /Maladie|ACCIDENT DU TRAVAIL|d[ée]plafonn|FAMILLE|Ch[ôo]mage/i.test(c.libelle) && !/Compl[ée]mentaire|CRPN|Pr[ée]voyance|Suppl[ée]mentaire/i.test(c.libelle)).map(c => arr(c.base)))];
    const complManquant = basesU.length === 1 && isFinite(brutSS) && Math.abs(basesU[0] - brutSS) > 1 && !(d.meta && d.meta.complementaire);
    if (complManquant) {
      add({ id: "complementaire", groupe: "Totaux", statut: "info", impact: 0, attendu: fmtE(basesU[0]), paye: fmtE(brutSS),
        titre: "Un bulletin complémentaire de ce mois semble manquer",
        detail: `Les totaux mensuels du bulletin (brut Sécurité sociale ${fmtE(brutSS)}${isFinite(parseNombre(t.netImposable)) ? `, net imposable ${fmtE(parseNombre(t.netImposable))}` : ""}) dépassent ceux de ses propres lignes (base des cotisations ${fmtE(basesU[0])}) : Air France a émis un autre bulletin pour ce mois. Importez-le pour contrôler le mois en entier ; en attendant, les cotisations sont vérifiées sur les lignes de ce bulletin.` });
      brutSS = basesU[0];
    }
    let soumis = NaN, abatt = NaN;
    if (isFinite(brutT) && brutT > 0 && isFinite(brutSS) && brutSS > 0) {
      const gains = L.filter(l => !["cotisation", "pas", "surnet"].includes(l.type));
      const ns = gains.filter(l => nonSoumis(l.libelle)).reduce((x, l) => x + (val(l, "montant") || 0), 0);
      // Refus de la DFS : les frais professionnels réels non exonérés (« FRAIS PROFESSIONNELS A DEDUIRE - REFUS DFS », « FRAIS PRO A DEDUIR ») sortent aussi de la base
      const autresI = ((docs && docs.infos) || {}).autres || [];
      const fraisReels = -autresI.filter(a => /FRAIS PRO\w*\.? ?(A|À) DEDUI|REFUS DFS/i.test(a.libelle || "") && (a.valeur || 0) < 0).reduce((x, a) => x + a.valeur, 0);
      soumis = brutT - ns - fraisReels; abatt = soumis - brutSS;
      const tx = tauxDFS(p.ymPaie), attendu = tx ? soumis * tx / 100 : 0, tol = Math.max(15, soumis * 0.005);
      const pleine = tx && Math.abs(abatt - attendu) <= tol, aucune = Math.abs(abatt) <= tol, partielle = tx && !pleine && !aucune && abatt > 0 && abatt < attendu;
      const ytd = parseNombre(t.brutSSAnnuel), plafondImpossible = tx && isFinite(ytd) && ytd + REGLES.dfs.plafond < REGLES.dfs.plafond * 100 / tx;
      const choix = p.dfs || (fraisReels > 0 ? "refusee" : ""), base = `Salaire soumis ${fmtE(soumis)} (brut ${fmtE(brutT)} − frais exonérés ${fmtE(ns)}${fraisReels ? ` − frais professionnels réels déduits ${fmtE(fraisReels)}` : ""}) ; base des cotisations (brut Sécurité sociale) : ${fmtE(brutSS)}`;
      const retraite = " Refuser la DFS augmente les cotisations, mais aussi le salaire retenu pour la retraite du régime général.";
      let statut = "ok", titre, detail;
      if (pleine) {
        titre = `DFS appliquée : abattement de ${fmtN(tx)} % (${fmtE(abatt)})`;
        detail = `${base}, soit ${fmtE(soumis)} − ${fmtN(tx)} %. L'abattement est plafonné à ${fmtE(REGLES.dfs.plafond)} par an.`;
        if (choix === "refusee") { statut = "verif"; titre = `DFS appliquée (${fmtE(abatt)} d'abattement) alors que l'adhérent l'a refusée`; detail += " Le refus doit être enregistré par la gestion PNC : sans lui, la base des cotisations (et des droits retraite du régime général) est réduite." + retraite; }
      } else if (partielle) {
        titre = `DFS : plafond annuel atteint ce mois-ci (abattement de ${fmtE(abatt)})`;
        detail = `${base}. L'abattement de ${fmtN(tx)} % aurait été de ${fmtE(attendu)} : il est limité au reliquat du plafond de ${fmtE(REGLES.dfs.plafond)} par an.`;
        if (choix === "refusee") { statut = "verif"; titre = `DFS appliquée (${fmtE(abatt)}) alors que l'adhérent l'a refusée`; detail += retraite; }
      } else if (aucune) {
        if (choix === "appliquee" && plafondImpossible) { statut = "verif"; titre = "DFS acceptée mais aucun abattement appliqué"; detail = `${base}. Le plafond de ${fmtE(REGLES.dfs.plafond)} ne peut pas encore être atteint à ce stade de l'année (brut Sécurité sociale cumulé : ${fmtE(ytd)}) : l'abattement de ${fmtN(tx)} % (${fmtE(attendu)}) manque, ce qui augmente les cotisations du mois.`; }
        else {
          titre = choix === "refusee" ? "DFS refusée : cotisations sur tout le salaire soumis" : choix === "appliquee" ? "DFS : plafond annuel déjà atteint, pas d'abattement ce mois-ci" : (plafondImpossible ? "Pas de DFS : l'adhérent l'a refusée" : "Pas d'abattement DFS ce mois-ci");
          detail = `${base} : aucun abattement.` + (choix || plafondImpossible ? "" : ` Soit l'adhérent a refusé la DFS, soit le plafond de ${fmtE(REGLES.dfs.plafond)} par an est déjà atteint : précisez-le dans le profil.`);
          if (!choix && !plafondImpossible) statut = "info";
        }
      } else {
        statut = "verif"; titre = `Base des cotisations inexpliquée (${fmtE(brutSS)})`;
        detail = `${base}. L'écart (${fmtE(abatt)}) ne correspond ni à l'absence de DFS ni à un abattement de ${fmtN(tx || 0)} %. Demandez le détail du calcul de l'assiette à la gestion PNC.`;
      }
      add({ id: "dfs", groupe: GC, statut, impact: 0, titre, detail, dfsMode: pleine ? "pleine" : partielle ? "partielle" : aucune ? "aucune" : "inexpliquee", attendu: pleine || partielle ? fmtE(soumis - abatt) : fmtE(soumis), paye: fmtE(brutSS) });
    }
    if (cots.length && isFinite(brutSS)) {
      // Bulletin principal + complémentaire du même mois : bases additionnées par cotisation quand les lignes REG du complémentaire
      // régularisent ce mois-ci ; sinon (régularisation d'anciens mois) le bulletin principal seul. La lecture la plus cohérente est retenue.
      const agreges = Object.values(cots.reduce((acc, c) => { const k = String(c.libelle).toLowerCase().replace(/\s+/g, " ").trim();
        if (!acc[k]) acc[k] = { ...c, code: "", base: null };
        if (c.base !== null) acc[k].base = arr((acc[k].base || 0) + c.base); return acc; }, {}));
      const controlesBases = (princ, fusionne) => {
        const R = [];
        // Cotisations Urssaf : base = brut Sécurité sociale
        const urssaf = princ.filter(c => /Maladie|ACCIDENT DU TRAVAIL|d[ée]plafonn|FAMILLE|Ch[ôo]mage/i.test(c.libelle) && !/Compl[ée]mentaire|CRPN|Pr[ée]voyance|Suppl[ée]mentaire/i.test(c.libelle) && c.base !== null);
        if (urssaf.length) {
          const faux = urssaf.filter(c => Math.abs(c.base - brutSS) > 0.05);
          R.push({ id: "assiette", groupe: GC, statut: faux.length ? "verif" : "ok", impact: 0,
            titre: faux.length ? `Base de ${faux.length} cotisation(s) différente du brut Sécurité sociale` : `Cotisations Urssaf calculées sur ${fmtE(brutSS)}`,
            detail: faux.length ? faux.map(c => `${c.libelle} : base ${fmtE(c.base)}`).join(" · ") + ` (attendu ${fmtE(brutSS)}).` : `Maladie, accidents du travail, vieillesse déplafonnée, famille et chômage : base = brut Sécurité sociale (${fmtE(brutSS)}).` });
        }
        // Vieillesse plafonnée : base = brut SS dans la limite du plafond mensuel
        const pl = princ.find(c => /plafonn[ée]e$/i.test(c.libelle) && !/d[ée]plafonn/i.test(c.libelle)), PASS = passMensuel(p.ymPaie);
        if (pl && PASS && (fusionne || !cots.some(c => c.code && /plafonn[ée]e$/i.test(c.libelle) && !/d[ée]plafonn/i.test(c.libelle)))) {
          const att = Math.min(brutSS, PASS), ok = Math.abs(pl.base - att) <= 0.05;
          R.push({ id: "plafond", groupe: GC, statut: ok ? "ok" : "verif", impact: 0, titre: ok ? `Vieillesse plafonnée sur ${fmtE(att)}` : `Vieillesse plafonnée : base ${fmtE(pl.base)} au lieu de ${fmtE(att)}`,
            detail: `Base = brut Sécurité sociale dans la limite du plafond mensuel (${fmtE(PASS)}).` });
        }
        // CRPN : base = brut hors frais professionnels (soumis ou non), sans abattement DFS
        const crpn = princ.find(c => /Fond de retraite/i.test(c.libelle) && c.base !== null);
        if (crpn && isFinite(brutT)) {
          const frais = L.filter(l => ["ir", "transport"].includes(l.type)).reduce((x, l) => x + (val(l, "montant") || 0), 0), att = arr(brutT - frais), ok = Math.abs(crpn.base - att) <= 0.05;
          R.push({ id: "crpn", groupe: GC, statut: ok ? "ok" : "verif", impact: 0, titre: ok ? `Retraite CRPN calculée sur ${fmtE(att)}` : `Base de la retraite CRPN : ${fmtE(crpn.base)} au lieu de ${fmtE(att)}`,
            detail: `Brut ${fmtE(brutT)} − frais professionnels ${fmtE(frais)} (repas, transport, véhicule) = ${fmtE(att)} ; la DFS ne s'applique pas à cette base.` });
        }
        return R;
      };
      const essais = d.fusion ? [controlesBases(agreges, true), controlesBases(cots.filter(c => !c.code), false)] : [controlesBases(cots.filter(c => !c.code), false)];
      essais.sort((x, y) => x.filter(r => r.statut !== "ok").length - y.filter(r => r.statut !== "ok").length)[0].forEach(add);
      // Montant de chaque cotisation = base × taux salarial
      const avecTaux = cots.filter(c => c.base !== null && c.taux !== null && c.salarie !== null);
      if (avecTaux.length) {
        const faux = avecTaux.filter(c => Math.abs(Math.abs(c.base * c.taux / 100) - Math.abs(c.salarie)) > 0.025);
        add({ id: "cotcalc", groupe: GC, statut: faux.length ? "verif" : "ok", impact: 0,
          titre: faux.length ? `${faux.length} cotisation(s) mal calculée(s)` : `Calcul juste sur les ${avecTaux.length} cotisations avec taux`,
          detail: faux.length ? faux.map(c => `${c.libelle} : ${fmtE(c.base)} × ${fmtN(c.taux)} % = ${fmtE(Math.abs(c.base * c.taux / 100))}, retenu ${fmtE(Math.abs(c.salarie))}`).join(" · ") : "Base × taux salarial = part salarié, ligne par ligne." });
      }
      const tc = parseNombre(t.cotisations);
      if (isFinite(tc)) {
        const sm = -cots.reduce((x, c) => x + (c.salarie || 0), 0), ok = Math.abs(sm - Math.abs(tc)) <= 0.05;
        add({ id: "cottotal", groupe: GC, statut: ok ? "ok" : "verif", impact: 0, titre: ok ? `Total des cotisations salariales juste (${fmtE(Math.abs(tc))})` : `Total des cotisations : ${fmtE(Math.abs(tc))} au lieu de ${fmtE(sm)}`,
          detail: "Somme des parts salariales des lignes de cotisations." });
      }
    }

    /* 7 ter. Prélèvement à la source de l'impôt sur le revenu */
    const GP = "Prélèvement à la source";
    const pasM = Math.abs(parseNombre(t.pas)), pasB = parseNombre(t.pasBase), pasT = parseNombre(t.pasTaux), netImp = parseNombre(t.netImposable);
    const navi = parseNombre(t.netAvantImpot), npaye = parseNombre(t.netPaye), mention = String(t.pasMention || "");
    if (isFinite(pasB) || isFinite(pasM)) {
      if (isFinite(pasB) && isFinite(pasT) && isFinite(pasM)) {
        const att = arr(pasB * pasT / 100), ok = Math.abs(att - pasM) <= 0.011;
        add({ id: "pascalc", groupe: GP, statut: ok ? "ok" : "verif", impact: 0, attendu: fmtE(att), paye: fmtE(pasM),
          titre: ok ? `Impôt prélevé juste : ${fmtE(pasM)} (taux ${fmtN(pasT)} %)` : `Impôt prélevé : ${fmtE(pasM)} au lieu de ${fmtE(att)}`,
          detail: `Base ${fmtE(pasB)} × taux ${fmtN(pasT)} % = ${fmtE(att)}${mention ? ` · taux ${mention}` : ""}.` +
            (ok ? "" : " Un prélèvement erroné n'est pas une perte définitive (il est régularisé avec l'impôt de l'année), mais il modifie le net payé du mois.") });
      }
      if (isFinite(pasB) && isFinite(netImp) && netImp > 0 && !complManquant) {
        const ok = Math.abs(pasB - netImp) <= 0.05;
        add({ id: "pasbase", groupe: GP, statut: ok ? "ok" : "verif", impact: 0, attendu: fmtE(netImp), paye: fmtE(pasB),
          titre: ok ? `Base du prélèvement = net imposable du mois (${fmtE(netImp)})` : `Base du prélèvement (${fmtE(pasB)}) différente du net imposable (${fmtE(netImp)})`,
          detail: ok ? "Le prélèvement s'applique au net imposable : salaire soumis, moins les cotisations déductibles, plus la CSG non déductible et la CRDS ; les frais non fiscalisés en sont exclus."
            : "Si un bulletin complémentaire a été émis ce mois-ci, importez-le aussi : sa base s'ajoute à celle du bulletin principal." });
      }
      if (isFinite(navi) && isFinite(npaye) && isFinite(pasM)) {
        const att = arr(navi - pasM), ok = Math.abs(att - npaye) <= 0.05;
        add({ id: "pasnet", groupe: GP, statut: ok ? "ok" : "verif", impact: 0, attendu: fmtE(att), paye: fmtE(npaye),
          titre: ok ? `Net payé juste après impôt (${fmtE(npaye)})` : `Net payé : ${fmtE(npaye)} au lieu de ${fmtE(att)}`,
          detail: `Net à payer avant impôt ${fmtE(navi)} − impôt prélevé à la source ${fmtE(pasM)} = ${fmtE(att)}.` });
      }
      if (isFinite(pasT) && isFinite(pasB)) {
        const g = tauxParDefaut(pasB, p.ymPaie), perso = /^(personnalis|individualis)/.test(mention);
        if (/non personnalis|neutre|par d/.test(mention) || (!perso && g !== null && pasT > 0 && Math.abs(pasT - g) < 0.001))
          add({ id: "pastaux", groupe: GP, statut: "info", titre: `Taux non personnalisé appliqué (${fmtN(pasT)} %)`,
            detail: `${g !== null ? `C'est le taux de la grille par défaut pour une base de ${fmtE(pasB)}. ` : ""}Soit l'adhérent a choisi le taux non personnalisé, soit Air France n'a pas reçu son taux : à vérifier sur impots.gouv.fr (Gérer mon prélèvement à la source). Si ce taux dépasse son taux réel, l'excédent lui est rendu l'été suivant.` });
      }
    }

    /* 8. À savoir */
    const lsur = deType("surnet");
    if (lsur.length) add({ id: "surnet", groupe: "À savoir", statut: "info", titre: `${lsur.length} retenue(s) ou remboursement(s) sur le net`,
      detail: lsur.map(l => `${l.libelle} : ${fmtE(val(l, "montant") || 0)}`).join(" · ") + ". Ces montants modifient le net payé, pas le salaire." });
    const lreg = deType("regul");
    if (lreg.length) add({ id: "regul", groupe: "À savoir", statut: "info", titre: `${lreg.length} ligne(s) de régularisation, rappel ou retenue`,
      detail: lreg.map(l => `${l.libelle || "Régularisation"} : ${fmtE(val(l, "montant") || 0)}`).join(" · ") + ". Demandez le détail à la gestion si le motif n'est pas clair." });
    const mp = (p.ymPaie || "").slice(5);
    if (p.ymActivite === "2026-10") add({ id: "coefinfo", groupe: "À savoir", statut: "info", titre: "Premier bulletin au nouveau coefficient",
      detail: `L'activité d'octobre 2026, payée fin novembre, est la première à 1 HC = ${fmtC(A.coef)} PV (${A.regime}). Les primes de fonction CC/CCP révisées s'appliquent dès la paie d'octobre.` });
    if (mp === "06") add({ id: "1mai", groupe: "À savoir", statut: "info", titre: "Bulletin de juin : 1er mai", detail: "Activité le 1er mai (même une minute, heure de Paris) : vous devez trouver « 1/30ème fixe 1er mai » et « PV 1er mai »." });
    if (p.ymPaie && p.ymPaie > REGLES.maj.bulletinsJusqua) add({ id: "regles", groupe: "À savoir", statut: "info", titre: "Barèmes à confirmer pour ce bulletin",
      detail: `Les barèmes appliqués ont été vérifiés le ${fmtD(REGLES.maj.verifiees)} pour les bulletins jusqu'à ${ymLong(REGLES.maj.bulletinsJusqua)}. Un barème a pu changer depuis (Smic et plafond des IJ, primes CC/CCP, prime de délégation, barème kilométrique) : un écart sur ces éléments est à confirmer.` });
    if (mp === "12") add({ id: "pfa", groupe: "À savoir", statut: "info", titre: "Bulletin de décembre : prime de fin d'année", detail: "PFA = 100 % du traitement fixe (prime CC/CCP comprise) + moyenne des PV du 1er décembre au 30 novembre, hors majorations d'heures sup." });

    const REFS = { arith: "Bulletin de paie", pv: "AC PNC 2023-2028, chap. B, art. 4.3, 4.5 et 4.6 ; accord PNC du 14/08/2026", mg: "AC PNC 2023-2028, chap. B, art. 4.8",
      pvtaux: "AC PNC 2023-2028, chap. B, art. 3 et annexe 2", hs: "AC PNC 2023-2028, chap. B, art. 4.7", coef: "AC PNC, chap. B, art. 4.3, révisé par l'accord du 14/08/2026",
      recalc: "AC PNC 2023-2028, chap. B, art. 4.2 à 4.6", tot4: "EP4 : feuille de décompte", seuil4: "AC PNC 2023-2028, chap. B, art. 4.7", mois: "AC PNC 2023-2028, chap. B, art. 1.2",
      pv4: "EP4 : feuille de décompte", hcm1: "EP4 : feuille de décompte", ir: "EP4 : frais de déplacement", km: "EP4 : frais de déplacement", dec: "EP4 : frais de déplacement",
      tf: "AC PNC 2023-2028, chap. B, art. 2", fonction: "AC PNC, chap. B, art. 5.2.3 et 5.2.5 (accord du 14/08/2026)", ccdecl: "AC PNC 2023-2028, chap. B, art. 5.2",
      sol: "AC PNC 2023-2028, chap. B : activités sol ; EP4 : feuille de décompte", deleg: "Accord droit syndical Exploitation aérienne 2023-2027 : 1 jour de déprogrammation = 4 HC rémunérées",
      frp: "Accord droit syndical Exploitation aérienne 2023-2027 : prime uniforme par jour de déprogrammation", kmsol: "Accord droit syndical Exploitation aérienne 2023-2027 (trajets en véhicule personnel) ; EP4 : frais de déplacement",
      arret: "Code de la sécurité sociale, art. R323-1 (carence) ; Air France : maintien du salaire 180 jours par année civile", ijcpam: "Code de la sécurité sociale, art. R323-4 et R323-5 (plafond 1,4 Smic)",
      ijretenue: "Relevé d'indemnités journalières de l'Assurance Maladie ; maintien du salaire Air France",
      garrep: "Accord droit syndical Exploitation aérienne 2023-2027 : garantie mensuelle de rémunération", cfess: "Code du travail, art. L2145-6",
      dfs: "Arrêté du 20/12/2002 (frais professionnels) ; CGI, annexe IV, art. 5 ; BOSS, frais professionnels : DFS de l'aviation civile (26 % en 2026, plafond 7 600 €)", assiette: "Code de la sécurité sociale, art. L242-1",
      plafond: "Code de la sécurité sociale, art. L241-3 (plafond de la Sécurité sociale)", crpn: "CRPN : assiette des cotisations du personnel navigant", cotcalc: "Bulletin de paie", cottotal: "Bulletin de paie",
      conges: "AC PNC 2023-2028, chap. B, art. 5.7", maladie: "AC PNC 2023-2028, chap. C, art. 2.1", brut: "Bulletin de paie", net: "Bulletin de paie",
      pascalc: "CGI, art. 204 A et 204 H (taux transmis par l'administration fiscale)", pasbase: "CGI, art. 204 F (assiette : net imposable)", pasnet: "Bulletin de paie",
      pastaux: "CGI, art. 204 H, III ; BOI-BAREME-000037 (grille des taux par défaut)" };
    res.forEach(r => { if (!r.ref && REFS[r.id]) r.ref = REFS[r.id]; });
    const ecarts = res.filter(r => r.statut === "ecart");
    const enDefaveur = ecarts.filter(r => (r.impact || 0) > 0).reduce((s, r) => s + r.impact, 0);
    const enFaveur = ecarts.filter(r => (r.impact || 0) < 0).reduce((s, r) => s - r.impact, 0);
    // Ce que l'écart représente en net : cotisations salariales et prélèvement à la source aux taux de ce bulletin (estimation)
    const cotT = Math.abs(parseNombre(t.cotisations)), baseCot = isFinite(soumis) && soumis > 0 ? soumis : brutSS;
    let net = null;
    if (enDefaveur > 0 && isFinite(baseCot) && baseCot > 0 && isFinite(cotT) && cotT < baseCot) {
      const tauxCotis = cotT / baseCot, partImposable = isFinite(netImp) && netImp > 0 ? Math.min(1, netImp / baseCot) : 1 - tauxCotis, tx = isFinite(pasT) ? pasT / 100 : 0;
      net = { montant: arr(enDefaveur * (1 - tauxCotis - partImposable * tx)), tauxCotis: arr(tauxCotis * 100, 1), tauxPAS: isFinite(pasT) ? pasT : null };
    }
    // Contrôle partiel (bulletin sans l'EP4 du mois d'activité) : seuls les contrôles qui ne dépendent pas de l'activité sont gardés
    if (docs && docs.partiel) {
      const horsEP4 = new Set(["Heures supplémentaires", "Concordance EP4 ↔ bulletin", "Contrôle de l'EP4", "Immobilisations sol et délégation"]);
      for (let i = res.length - 1; i >= 0; i--) if (horsEP4.has(res[i].groupe) || ["pv", "pvtaux"].includes(res[i].id)) res.splice(i, 1);
    }
    return { attendu: A, resultats: res, synthese: {
      ok: res.filter(r => r.statut === "ok").length, ecarts: ecarts.length,
      verif: res.filter(r => r.statut === "verif").length, enDefaveur: arr(enDefaveur), enFaveur: arr(enFaveur), net } };
  }

  function ymLong(ym) {
    const M = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
    const [y, m] = String(ym).split("-"); return `${M[Number(m) - 1] || "?"} ${y}`;
  }

  /* Formats */
  const nf2 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nfN = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
  const nfC = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  function fmtE(x) { return nf2.format(arr(x, 2)).replace(/ /g, " ") + " €"; }
  function fmtD(d) { const m = String(d || "").match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d || ""); }
  function fmtN(x) { return nfN.format(arr(x, 2)).replace(/ /g, " "); }
  function fmtPV(x) { return nf2.format(arr(x, 2)); }
  function fmtC(x) { return nfC.format(x); }
  function fmtH(x) { return nf2.format(arr(x, 2)); }
  function fmtHM(x) { const m = Math.round(n(x) * 60); return Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0"); }

  const VP = { REGLES, NOUVEAU_COEF, tauxParDefaut, tauxDFS, passMensuel, parseNombre, ymAjoute, ymLong, coefPVHC, cmt, majoration10h, calculRotation, calculAttendu, verifier, recalculEP4, coefEP4, analyseArrets, plafondIJ, ijNetJour, fmtD,
    primeFonctionReference, fmtE, fmtPV, fmtC, fmtH, fmtHM, fmtN };
  if (typeof module !== "undefined" && module.exports) module.exports = VP; else root.VP = VP;
})(typeof window !== "undefined" ? window : globalThis);
