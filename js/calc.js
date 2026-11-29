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

  /* Calcul de ce qui est dû pour un mois d'activité */
  function calculAttendu(p) {
    const regime = p.regime === "LC" ? "LC" : "MC";
    const coef = coefPVHC(regime, p.ymActivite);
    const coefAncien = ancienCoef(regime);
    const tf = n(p.tf), pvei = n(p.pvei);

    // Heures créditées vol
    let hcVolR, hcVolD, pvNuit, pvNuitAncien, unites10, hNuit;
    let rotations = [];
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
      pvNuit = 0.5 * hNuit * coef;
      pvNuitAncien = 0.5 * hNuit * coefAncien;
      unites10 = (p.vols10 || []).reduce((s, t) => s + majoration10h(n(t)), 0);
    }

    // Activité sol (art. 4.2) : jour 4 HC, demi-journée 2 HC, réserve non déclenchée 3 HC, e-learning 70 % (rémunéré, non décompté)
    const hcSolD = REGLES.hcJourSol * n(p.joursSol) + REGLES.hcDemiJourSol * n(p.demiJoursSol) + REGLES.hcReserve * n(p.reserves);
    const hcSolR = hcSolD + REGLES.elearning * n(p.elearning);
    const hcR = hcVolR + hcSolR, hcD = hcVolD + hcSolD;

    // Primes de vol
    const pv10 = unites10 * REGLES.maj10PV;
    const pvHC = hcR * coef, pvHCAncien = hcR * coefAncien;
    const a = p.absences || {};
    const jMaladie = n(a.maladie), jConges = n(a.conges), jAT = n(a.at), jInapt = n(a.inaptitude), jSansSolde = n(a.sansSolde);
    const pvMaladie = REGLES.pvMaladieMois * jMaladie / 30;
    const pvActivite = pvHC + pvNuit + pv10 + pvMaladie;
    const pvActiviteAncien = pvHCAncien + pvNuitAncien + pv10 + pvMaladie;

    // Minimum garanti (art. 4.8) en trentièmes
    const absTotal = jMaladie + jConges + jAT + jInapt + jSansSolde;
    const presence = Math.max(0, 30 - absTotal);
    const mg = regime === "MC"
      ? (presence + jMaladie) * REGLES.mgPV / 30
      : (REGLES.mgCoefLC * presence + jMaladie) * REGLES.mgPV / 30;
    const pvDues = Math.max(pvActivite, mg);
    const pvDuesAncien = Math.max(pvActiviteAncien, mg);
    const garantieAppliquee = mg > pvActivite + 1e-9;

    // Heures supplémentaires (art. 4.7)
    const taux = p.tempsAlterne && REGLES.seuilHSTempsAlterne[p.tempsAlterne] ? p.tempsAlterne : null;
    const seuilBase = taux ? REGLES.seuilHSTempsAlterne[taux] : REGLES.seuilHS;
    const joursAbattement = jConges + jAT + jInapt + (taux ? 0 : jSansSolde) + (a.maladieLongue ? jMaladie : 0);
    const seuil = Math.max(REGLES.seuilHSPlancher, seuilBase - REGLES.abattementHSJour * joursAbattement);
    const hs = Math.max(0, hcD - seuil);
    const hsMontantEstime = hs * (1.25 * tf / 75 + 0.25 * coef * pvei);

    // Éléments fixes du mois de paie
    const joursNonPayes = n(p.joursNonPayesFixe);
    const tfAttendu = tf * Math.max(0, 30 - joursNonPayes) / 30;
    const primeFonctionRef = primeFonctionReference(p.fonction, regime, p.classe, p.ymPaie);
    const primeFonction = p.fonction === "CC" || p.fonction === "CCP" ? n(p.primeFonction) || primeFonctionRef || 0 : 0;
    const primeCCdeclenche = REGLES.primeHoraireCCdeclenche * n(p.hcvCC);

    // Congés (SGMM, art. 5.7) : 1/30e par jour
    const joursSGMM = jConges + jAT;
    const sgmmJour = (tf + primeFonction + n(p.moyennePV12)) / 30;

    return {
      regime, coef, coefAncien, nouveauCoef: p.ymActivite >= NOUVEAU_COEF,
      rotations, hcVolR, hcVolD, hcSolR, hcSolD, hcR, hcD, hNuit,
      pvHC, pvNuit, pv10, unites10, pvMaladie, pvActivite, pvActiviteAncien,
      presence, mg, pvDues, pvDuesAncien, garantieAppliquee,
      seuilBase, seuil, joursAbattement, hs, hsMontantEstime,
      tf, pvei, tfAttendu, joursNonPayes, primeFonction, primeFonctionRef, primeCCdeclenche,
      joursSGMM, sgmmJour, jMaladie, jConges
    };
  }

  /* Comparaison avec le bulletin */
  function tolerance(m) { return Math.max(0.05, Math.abs(m) * 0.002); }

  function verifier(p, lignes, totaux) {
    const A = calculAttendu(p);
    const res = [];
    const add = (o) => res.push(o);
    const L = (lignes || []).filter(l => l && l.garder !== false);
    const deType = t => L.filter(l => l.type === t);
    const somme = (ls, k) => ls.reduce((s, l) => s + (isFinite(parseNombre(l[k])) ? parseNombre(l[k]) : 0), 0);
    const eur = x => arr(x, 2);

    /* 1. Calcul de chaque ligne */
    const lignesCalc = [];
    for (const l of L) {
      const nb = parseNombre(l.nombre), tx = parseNombre(l.taux), mt = parseNombre(l.montant);
      if (!isFinite(nb) || !isFinite(tx) || !isFinite(mt) || nb === 0 || tx === 0) continue;
      const brut = nb * tx, pct = nb * tx / 100;
      const ok = Math.abs(Math.abs(brut) - Math.abs(mt)) <= tolerance(mt) || Math.abs(Math.abs(pct) - Math.abs(mt)) <= tolerance(mt);
      const att = l.type === "cotisation" || Math.abs(Math.abs(pct) - Math.abs(mt)) < Math.abs(Math.abs(brut) - Math.abs(mt)) ? pct : brut;
      lignesCalc.push({ lib: l.libelle, ok, attendu: att, montant: mt, retenue: ["cotisation", "pas"].includes(l.type) });
    }
    const fausses = lignesCalc.filter(x => !x.ok);
    if (lignesCalc.length) {
      // Impact : un gain sous-calculé est en défaveur du PNC ; une retenue sur-calculée aussi.
      const impact = fausses.reduce((s, f) => s + (f.retenue ? (Math.abs(f.montant) - Math.abs(f.attendu)) : (Math.abs(f.attendu) - Math.abs(f.montant))), 0);
      add({
        id: "arith", groupe: "Calcul des lignes", statut: fausses.length ? "ecart" : "ok",
        titre: fausses.length ? `${fausses.length} ligne(s) où nombre × taux ≠ montant` : `Nombre × taux = montant sur les ${lignesCalc.length} lignes contrôlables`,
        detail: fausses.length ? fausses.map(f => `${f.lib || "Ligne"} : ${fmtE(f.attendu)} calculés, ${fmtE(f.montant)} sur le bulletin`).join(" · ") : "Aucune erreur de multiplication sur le bulletin.",
        impact: fausses.length ? eur(impact) : 0
      });
    }

    /* 2. Primes de vol */
    const lpv = deType("pv");
    if (A.pvei > 0 && (A.hcR > 0 || A.mg > 0)) {
      if (!lpv.length) {
        add({ id: "pv", groupe: "Primes de vol", statut: "verif", titre: "Aucune ligne de primes de vol saisie",
          detail: `Attendu : ${fmtPV(A.pvDues)} PV, soit ${fmtE(A.pvDues * A.pvei)}. Ajoutez les lignes PV du bulletin (y compris nuit, garantie, longues étapes) pour comparer.` });
      } else {
        const payeE = somme(lpv, "montant");
        const dueE = A.pvDues * A.pvei, dueAncE = A.pvDuesAncien * A.pvei;
        const diffE = dueE - payeE, tol = Math.max(0.5, dueE * 0.002);
        const detail = [
          `Heures créditées rémunérées : ${fmtH(A.hcR)} HC × ${fmtC(A.coef)} = ${fmtPV(A.pvHC)} PV`,
          A.pvNuit ? `majoration de nuit : ${fmtPV(A.pvNuit)} PV` : "",
          A.pv10 ? `vols de plus de 10 h : ${fmtPV(A.pv10)} PV` : "",
          A.pvMaladie ? `forfait maladie : ${fmtPV(A.pvMaladie)} PV` : "",
          `minimum garanti : ${fmtPV(A.mg)} PV`,
          `PV dues : ${fmtPV(A.pvDues)} × ${fmtE(A.pvei)} = ${fmtE(dueE)} ; payées : ${fmtE(payeE)}`
        ].filter(Boolean).join(" · ");
        if (Math.abs(diffE) <= tol) {
          add({ id: "pv", groupe: "Primes de vol", statut: "ok", titre: `Primes de vol conformes (${fmtPV(A.pvDues)} PV${A.garantieAppliquee ? ", minimum garanti" : ""})`, detail });
        } else if (A.nouveauCoef && !A.garantieAppliquee && Math.abs(dueAncE - payeE) <= tol) {
          add({ id: "pv", groupe: "Primes de vol", statut: "ecart", impact: eur(diffE),
            titre: `Ancien coefficient appliqué : ${fmtC(A.coefAncien)} au lieu de ${fmtC(A.coef)} PV par heure créditée`,
            detail: detail + ` · Depuis l'activité d'octobre 2026, 1 HC rémunérée = ${fmtC(A.coef)} PV (${A.regime}).` });
        } else {
          add({ id: "pv", groupe: "Primes de vol", statut: "ecart", impact: eur(diffE),
            titre: diffE > 0 ? `Il manque ${fmtPV(diffE / A.pvei)} PV (${fmtE(diffE)})` : `${fmtPV(-diffE / A.pvei)} PV payées en plus (${fmtE(-diffE)})`,
            detail });
        }
        const taux = [...new Set(lpv.map(l => parseNombre(l.taux)).filter(x => isFinite(x) && x > 0).map(x => arr(x, 4)))];
        const tauxHorsPV = taux.filter(t => Math.abs(t - A.pvei) > 0.011 && Math.abs(t - A.pvei * A.coef) > 0.011 && Math.abs(t - A.pvei * A.coefAncien) > 0.011);
        if (tauxHorsPV.length) add({ id: "pvtaux", groupe: "Primes de vol", statut: "verif",
          titre: "Taux des lignes PV différent de votre valeur de PV",
          detail: `Taux lus : ${tauxHorsPV.map(fmtE).join(", ")} ; valeur de PV du profil : ${fmtE(A.pvei)}. Vérifiez votre classe, votre échelon et la date d'effet des augmentations.` });
      }
    }

    /* 3. Heures supplémentaires */
    const lhs = deType("hs");
    if (A.hcD > 0) {
      const hsPayees = somme(lhs, "nombre");
      const det = `Heures créditées décomptées : ${fmtH(A.hcD)} HC · seuil : ${fmtH(A.seuil)} HC` +
        (A.joursAbattement ? ` (${fmtH(A.seuilBase)} − 2,5 h × ${A.joursAbattement} j d'absence)` : "") +
        ` · heures sup dues : ${fmtH(A.hs)} · payées : ${lhs.length ? fmtH(hsPayees) : "aucune ligne"}`;
      if (A.hs < 0.05 && !lhs.length) add({ id: "hs", groupe: "Heures supplémentaires", statut: "ok", titre: "Pas d'heures supplémentaires dues ce mois", detail: det });
      else if (lhs.length && Math.abs(A.hs - hsPayees) <= 0.05) add({ id: "hs", groupe: "Heures supplémentaires", statut: "ok", titre: `Heures supplémentaires conformes (${fmtH(A.hs)} h)`, detail: det });
      else if (A.hs > hsPayees) add({ id: "hs", groupe: "Heures supplémentaires", statut: "ecart", impact: eur((A.hs - hsPayees) * (1.25 * A.tf / 75 + 0.25 * A.coef * A.pvei)), estime: true,
        titre: `Il manque ${fmtH(A.hs - hsPayees)} heure(s) supplémentaire(s)`, detail: det + " · Montant estimé : 1/75e du fixe majoré de 25 % + 25 % de la PV horaire." });
      else add({ id: "hs", groupe: "Heures supplémentaires", statut: "verif", titre: `${fmtH(hsPayees - A.hs)} heure(s) sup payée(s) au-delà du calcul`, detail: det + " · Vérifiez les heures décomptées sur le relevé d'activité." });
    }

    /* 4. Traitement fixe */
    const lfixe = deType("fixe");
    if (A.tf > 0) {
      if (!lfixe.length) add({ id: "tf", groupe: "Éléments fixes", statut: "verif", titre: "Ligne de traitement fixe non saisie", detail: `Attendu : ${fmtE(A.tfAttendu)}.` });
      else {
        const paye = somme(lfixe, "montant"), d = A.tfAttendu - paye;
        add({ id: "tf", groupe: "Éléments fixes", statut: Math.abs(d) <= tolerance(A.tfAttendu) ? "ok" : "ecart", impact: Math.abs(d) <= tolerance(A.tfAttendu) ? 0 : eur(d),
          titre: Math.abs(d) <= tolerance(A.tfAttendu) ? "Traitement fixe conforme" : `Traitement fixe : écart de ${fmtE(d)}`,
          detail: `Attendu : ${fmtE(A.tf)}` + (A.joursNonPayes ? ` × (30 − ${A.joursNonPayes}) / 30 = ${fmtE(A.tfAttendu)}` : "") + ` · payé : ${fmtE(paye)}` });
      }
    }

    /* 5. Prime de fonction CC / CCP */
    if (p.fonction === "CC" || p.fonction === "CCP") {
      const lf = deType("fonction"), paye = somme(lf, "montant"), att = A.primeFonction;
      const ref = A.primeFonctionRef !== null ? ` (barème au 1er octobre 2026 : ${fmtE(A.primeFonctionRef)})` : "";
      if (!lf.length) add({ id: "fonction", groupe: "Éléments fixes", statut: att ? "ecart" : "verif", impact: eur(att), titre: `Prime de fonction ${p.fonction} absente du bulletin`, detail: `Attendu : ${fmtE(att)}${ref}.` });
      else {
        const d = att - paye, ok = Math.abs(d) <= tolerance(att);
        add({ id: "fonction", groupe: "Éléments fixes", statut: ok ? "ok" : "ecart", impact: ok ? 0 : eur(d),
          titre: ok ? `Prime de fonction ${p.fonction} conforme` : `Prime de fonction ${p.fonction} : écart de ${fmtE(d)}`,
          detail: `Attendu : ${fmtE(att)}${ref} · payé : ${fmtE(paye)}` });
      }
    }
    if (A.primeCCdeclenche > 0) {
      const trouve = L.some(l => Math.abs(parseNombre(l.montant) - A.primeCCdeclenche) <= 0.05);
      add({ id: "ccdecl", groupe: "Éléments fixes", statut: trouve ? "ok" : "verif",
        titre: trouve ? "Prime HST/STW déclenché CC retrouvée" : `Prime HST/STW déclenché CC : ${fmtE(A.primeCCdeclenche)} attendus`,
        detail: `${fmtH(n(p.hcvCC))} HCV effectuées en CC × 20 € brut (accord collectif 2023-2028).` });
    }

    /* 6. Congés (SGMM) */
    if (A.joursSGMM > 0) {
      const lc = deType("conges"), nb = somme(lc, "nombre"), mt = somme(lc, "montant");
      const det = `${A.joursSGMM} jour(s) indemnisé(s) au 1/30e du salaire global mensuel moyen (fixe + moyenne des PV sur 12 mois)` +
        (n(p.moyennePV12) ? ` · estimation : ${fmtE(A.sgmmJour)} par jour, soit ${fmtE(A.sgmmJour * A.joursSGMM)}` : " · indiquez votre moyenne de PV sur 12 mois pour estimer le montant") +
        (lc.length ? ` · bulletin : ${nb ? nb + " j, " : ""}${fmtE(mt)}` : "");
      const okNb = lc.length && (!nb || Math.abs(nb - A.joursSGMM) < 0.01);
      add({ id: "conges", groupe: "Absences", statut: lc.length ? (okNb ? "ok" : "verif") : "verif",
        titre: lc.length ? (okNb ? "Jours de congés retrouvés sur le bulletin" : `Nombre de jours de congés différent (${nb} au lieu de ${A.joursSGMM})`) : "Ligne de congés non saisie", detail: det });
    }

    /* 7. Maladie */
    if (A.jMaladie > 0) {
      add({ id: "maladie", groupe: "Absences", statut: "verif", titre: `${A.jMaladie} jour(s) de maladie : maintien à contrôler`,
        detail: `Dans la limite de 180 jours : traitement fixe maintenu + forfait de 80 PV par mois au prorata, soit ${fmtPV(A.pvMaladie)} PV (${fmtE(A.pvMaladie * A.pvei)}), déjà inclus dans le calcul des PV. Les IJSS et la carence apparaissent sur des lignes séparées.` });
    }

    /* 8. Totaux */
    const t = totaux || {};
    const brut = parseNombre(t.brut);
    if (isFinite(brut) && brut > 0) {
      const gains = L.filter(l => !["cotisation", "pas", "nonsoumis"].includes(l.type));
      const sg = somme(gains, "montant"), d = brut - sg;
      add({ id: "brut", groupe: "Totaux", statut: Math.abs(d) <= 1 ? "ok" : "verif",
        titre: Math.abs(d) <= 1 ? "Le salaire brut correspond à la somme des lignes" : `Le brut (${fmtE(brut)}) ne correspond pas aux lignes saisies (${fmtE(sg)})`,
        detail: Math.abs(d) <= 1 ? "" : "Écart souvent dû à une ligne non saisie, ou à une indemnité non soumise (repas, transport) classée dans les gains." });
      const net = parseNombre(t.netAvantImpot);
      const lcot = deType("cotisation");
      if (isFinite(net) && lcot.length) {
        const sc = somme(lcot, "montant"), ns = somme(deType("nonsoumis"), "montant");
        const calc = brut - Math.abs(sc) + ns, dn = net - calc;
        add({ id: "net", groupe: "Totaux", statut: Math.abs(dn) <= 1 ? "ok" : "verif",
          titre: Math.abs(dn) <= 1 ? "Net avant impôt cohérent" : `Net avant impôt : ${fmtE(dn)} d'écart avec le calcul`,
          detail: `Brut ${fmtE(brut)} − cotisations ${fmtE(Math.abs(sc))}` + (ns ? ` + indemnités non soumises ${fmtE(ns)}` : "") + ` = ${fmtE(calc)} · bulletin : ${fmtE(net)}` });
      }
    }

    /* 9. Régularisations et rappels */
    const lreg = deType("regul");
    if (lreg.length) add({ id: "regul", groupe: "À savoir", statut: "info", titre: `${lreg.length} ligne(s) de régularisation ou de rappel`,
      detail: lreg.map(l => `${l.libelle || "Régularisation"} : ${fmtE(parseNombre(l.montant) || 0)}`).join(" · ") + ". Demandez le détail du mois concerné à la gestion si le motif n'est pas indiqué." });
    const mp = (p.ymPaie || "").slice(5);
    if (p.ymActivite === "2026-10") add({ id: "coefinfo", groupe: "À savoir", statut: "info", titre: "Premier bulletin au nouveau coefficient",
      detail: `L'activité d'octobre 2026, payée fin novembre, est la première à 1 HC = ${fmtC(A.coef)} PV (${A.regime}). Les primes de fonction CC/CCP révisées s'appliquent dès la paie d'octobre.` });
    if (mp === "06") add({ id: "1mai", groupe: "À savoir", statut: "info", titre: "Bulletin de juin : 1er mai", detail: "Si vous avez eu une activité le 1er mai (même une minute, heure de Paris), vous devez trouver « 1/30ème fixe 1er mai » et « PV 1er mai » (PV de la journée payées une seconde fois)." });
    if (mp === "12") add({ id: "pfa", groupe: "À savoir", statut: "info", titre: "Bulletin de décembre : prime de fin d'année", detail: "PFA = 100 % du traitement fixe (prime CC/CCP comprise) + moyenne des PV du 1er décembre au 30 novembre, hors majorations d'heures sup. Avance vers le 15 décembre, régularisée sur la paie de décembre." });

    const ecarts = res.filter(r => r.statut === "ecart");
    const enDefaveur = ecarts.filter(r => (r.impact || 0) > 0).reduce((s, r) => s + r.impact, 0);
    const enFaveur = ecarts.filter(r => (r.impact || 0) < 0).reduce((s, r) => s - r.impact, 0);
    return { attendu: A, resultats: res, synthese: {
      ok: res.filter(r => r.statut === "ok").length, ecarts: ecarts.length,
      verif: res.filter(r => r.statut === "verif").length, enDefaveur: arr(enDefaveur), enFaveur: arr(enFaveur) } };
  }

  /* Formats */
  const nf2 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nfC = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  function fmtE(x) { return nf2.format(arr(x, 2)).replace(/ /g, " ") + " €"; }
  function fmtPV(x) { return nf2.format(arr(x, 2)); }
  function fmtC(x) { return nfC.format(x); }
  function fmtH(x) { return nf2.format(arr(x, 2)); }
  function fmtHM(x) { const m = Math.round(n(x) * 60); return Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0"); }

  const VP = { REGLES, NOUVEAU_COEF, parseNombre, ymAjoute, coefPVHC, cmt, majoration10h, calculRotation, calculAttendu, verifier,
    primeFonctionReference, fmtE, fmtPV, fmtC, fmtH, fmtHM };
  if (typeof module !== "undefined" && module.exports) module.exports = VP; else root.VP = VP;
})(typeof window !== "undefined" ? window : globalThis);
