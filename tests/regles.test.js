// Règles de calcul : valeurs de référence issues de l'accord PNC, du Code de la sécurité sociale et de relevés réels.
const test = require("node:test");
const assert = require("node:assert/strict");
const VP = require("../js/calc.js");

const proche = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test("coefficient PV/HC selon le régime et le mois d'activité", () => {
  proche(VP.coefPVHC("MC", "2026-09"), 1.08);
  proche(VP.coefPVHC("LC", "2026-09"), 1.07);
  proche(VP.coefPVHC("MC", "2026-10"), 1.115);
  proche(VP.coefPVHC("LC", "2026-10"), 1.10);
});

test("coefficient de majoration des étapes courtes (Cmt)", () => {
  proche(VP.cmt(1), 70 / 51);
  proche(VP.cmt(0.5), 70 / 51);           // temps moyen plancher : 1 h
  assert.equal(VP.cmt(2), 1);
});

test("plafond des IJ maladie selon la date de début de l'arrêt (1,4 Smic)", () => {
  assert.equal(VP.plafondIJ("2024-06-01"), null);
  assert.equal(VP.plafondIJ("2025-04-01"), 41.47);
  assert.equal(VP.plafondIJ("2026-01-31"), 41.47);
  assert.equal(VP.plafondIJ("2026-02-01"), 41.95);
  assert.equal(VP.plafondIJ("2026-07-01"), 42.97);
});

test("IJ nette : CSG 6,2 % et CRDS 0,5 % arrondies par jour (relevé ameli réel : 35,60 → 33,21)", () => {
  assert.equal(VP.ijNetJour(35.60), 33.21);
  assert.equal(VP.ijNetJour(42.97), 40.10);
});

test("arrêt maladie : carence, jours indemnisés, IJ au plafond", () => {
  const A = VP.analyseArrets({ ymActivite: "2026-10", arrets: [{ du: "2026-10-05", au: "2026-10-20", type: "maladie" }], ij: [] });
  assert.equal(A.joursArret, 16);
  assert.equal(A.joursCarence, 3);
  assert.equal(A.joursIndemnisables, 13);
  assert.equal(A.ijJour, 42.97);
  assert.equal(A.ijEstime, true);
});

test("arrêt maladie : IJ calculée sur le brut des 3 mois", () => {
  const A = VP.analyseArrets({ ymActivite: "2026-10", arrets: [{ du: "2026-10-05", au: "2026-10-20", type: "maladie" }], brut3: 6000 });
  assert.equal(A.ijJour, 32.88);   // 50 % × 6 000 ÷ 91,25
});

test("prolongation : pas de nouvelle carence, cumul sur l'année civile", () => {
  const A = VP.analyseArrets({ ymActivite: "2026-10", arrets: [
    { du: "2026-01-05", au: "2026-01-09", type: "maladie" },
    { du: "2026-09-28", au: "2026-10-02", type: "maladie" },
    { du: "2026-10-03", au: "2026-10-10", type: "maladie" }] });
  assert.equal(A.joursArret, 10);
  assert.equal(A.joursCarence, 0);       // carence du 28 au 30 septembre
  assert.equal(A.cumul, 5 + 3 + 10);
});

test("accident du travail : pas de carence", () => {
  const A = VP.analyseArrets({ ymActivite: "2026-10", arrets: [{ du: "2026-10-05", au: "2026-10-08", type: "at" }] });
  assert.equal(A.joursCarence, 0);
  assert.equal(A.parType.at, 4);
});

test("absence « maladie sans certificat » lue sur le bulletin : pas d'arrêt", () => {
  const A = VP.analyseArrets({ ymActivite: "2026-02", arrets: [{ du: "2026-02-08", au: "2026-02-08", type: "maladie", source: "bulletin" }],
    observations: [{ du: "2026-02-08", au: "2026-02-08", libelle: "MAL.S/CERTIF.SS" }] });
  assert.equal(A, null);
});

test("outils de format", () => {
  assert.equal(VP.parseNombre("1 234,56"), 1234.56);
  assert.equal(VP.ymAjoute("2026-01", -1), "2025-12");
  assert.equal(VP.ymLong("2026-11"), "novembre 2026");
  assert.equal(VP.fmtD("2026-11-30"), "30/11/2026");
});

// Profil saisi à la main (sans EP4), sur le modèle de l'exemple fictif de l'outil
function profilSansEP4(regime, hc) {
  return { regime, fonction: "HST", classe: "C2", tempsAlterne: "", ymPaie: "2026-11", ymActivite: "2026-10", tf: 2150, pvei: 18.42, primeFonction: "", moyennePV12: 1650,
    mode: "rapide", hcVolR: hc, hcVolD: hc, nuit: "", vols10: [], joursSol: "", demiJoursSol: "", reserves: "", elearning: "",
    absences: { conges: "", maladie: "", maladieLongue: false, at: "", inaptitude: "", sansSolde: "" }, joursNonPayesFixe: "", hcvCC: 0, rotations: [], ep4: null, observations: [], arrets: [], ij: [], brut3: "" };
}
const lignePV = pv => [{ libelle: "TRAITEMENT FIXE", type: "fixe", nombre: "", taux: "", montant: "2 150,00" },
  { libelle: "PRIMES DE VOL", type: "pv", nombre: pv.toFixed(2).replace(".", ","), taux: "18,42", montant: (pv * 18.42).toFixed(2).replace(".", ",") }];

test("PV payées au coefficient de l'autre régime : point à vérifier, pas d'écart chiffré", () => {
  // Adhérent long-courrier saisi par erreur en moyen-courrier : 80 HC × 1,10 = 88 PV payées
  const v = VP.verifier(profilSansEP4("MC", "80,00"), lignePV(88), {}, {});
  const r = v.resultats.find(x => x.id === "pv");
  assert.equal(r.statut, "verif");
  assert.equal(r.impact, 0);
  assert.match(r.titre, /long-courrier.*vérifiez le régime/);
});

test("PV payées à l'ancien coefficient du même régime : écart chiffré", () => {
  // Moyen-courrier : 80 HC × 1,08 = 86,40 PV payées au lieu de 89,20
  const v = VP.verifier(profilSansEP4("MC", "80,00"), lignePV(86.4), {}, {});
  const r = v.resultats.find(x => x.id === "pv");
  assert.equal(r.statut, "ecart");
  assert.match(r.titre, /Ancien coefficient appliqué : 1,08 au lieu de 1,115/);
});

test("régime lu sur le coefficient de l'EP4 quand le profil est resté sur l'autre régime", () => {
  const ep4 = (hcr, pv) => ({ entete: { ym: "2026-09" }, vols: [], decompte: [], sol: [], frais: {}, totaux: { vol: { hcr, pv }, total: { hcr, pv }, totalPV: pv, calculHS: hcr, seuilHS: 65, nb30: 26 } });
  const base = { fonction: "HST", classe: "C2", ymPaie: "2026-10", ymActivite: "2026-09", tf: 2150, pvei: 17.89, moyennePV12: 1500, mode: "ep4", absences: {}, rotations: [], observations: [], arrets: [], ij: [] };
  const lc = VP.calculAttendu(Object.assign({}, base, { regime: "MC", ep4: ep4(58, 62.06) }));       // 58 HC × 1,07 (LC)
  assert.equal(lc.regime, "LC"); assert.equal(lc.regimeCorrige, true); proche(lc.coef, 1.07);
  const mc = VP.calculAttendu(Object.assign({}, base, { regime: "LC", ep4: ep4(50, 54) }));          // 50 HC × 1,08 (MC)
  assert.equal(mc.regime, "MC"); proche(mc.coef, 1.08);
  const ok = VP.calculAttendu(Object.assign({}, base, { regime: "LC", ep4: ep4(58, 62.06) }));
  assert.equal(ok.regimeCorrige, false);
});

test("prélèvement à la source : grille des taux par défaut (métropole) selon le mois de versement", () => {
  assert.equal(VP.tauxParDefaut(1600, "2026-11"), 0);
  assert.equal(VP.tauxParDefaut(2500, "2026-11"), 5.3);        // exemple de la grille 2026
  assert.equal(VP.tauxParDefaut(1630, "2026-04"), 0.5);         // grille 2025 jusqu'en avril 2026
  assert.equal(VP.tauxParDefaut(1630, "2026-05"), 0);           // grille 2026 à partir de mai
  assert.equal(VP.tauxParDefaut(60000, "2026-11"), 43);
  assert.equal(VP.tauxParDefaut(2000, "2024-12"), null);
});

test("prélèvement à la source : montant, base, net payé et taux par défaut repéré", () => {
  const tot = { brut: "2 150,00", cotisations: "560,00", brutSS: "2 150,00", netAvantImpot: "1 590,00", netImposable: "2 500,00",
    pas: "132,50", pasBase: "2 500,00", pasTaux: "5,3", netPaye: "1 457,50" };
  const v = VP.verifier(profilSansEP4("MC", "80,00"), lignePV(89.2), tot, {});
  const r = id => v.resultats.find(x => x.id === id);
  assert.equal(r("pascalc").statut, "ok");
  assert.equal(r("pasbase").statut, "ok");
  assert.equal(r("pasnet").statut, "ok");
  assert.equal(r("pastaux").statut, "info");                   // 5,3 % = taux de la grille pour 2 500 €
  const faux = VP.verifier(profilSansEP4("MC", "80,00"), lignePV(89.2), Object.assign({}, tot, { pas: "150,00", netPaye: "1 440,00" }), {});
  assert.equal(faux.resultats.find(x => x.id === "pascalc").statut, "verif");
  const perso = VP.verifier(profilSansEP4("MC", "80,00"), lignePV(89.2), Object.assign({}, tot, { pasMention: "personnalisé" }), {});
  assert.equal(perso.resultats.find(x => x.id === "pastaux"), undefined);
});

test("écart en défaveur : estimation du net après cotisations et prélèvement à la source", () => {
  const tot = { brut: "4 000,00", cotisations: "1 000,00", brutSS: "4 000,00", netImposable: "3 100,00", pasTaux: "10", pasBase: "3 100,00", pas: "310,00" };
  const v = VP.verifier(profilSansEP4("MC", "80,00"), lignePV(86.4), tot, {});   // ancien coefficient : écart en défaveur
  const s = v.synthese;
  assert.ok(s.enDefaveur > 0);
  proche(s.net.montant, s.enDefaveur * (1 - 0.25 - 0.775 * 0.10), 0.011);
  assert.equal(s.net.tauxPAS, 10);
});

test("DFS du personnel navigant : taux par année et plafond mensuel de la Sécurité sociale", () => {
  assert.equal(VP.tauxDFS("2025-12"), 27); assert.equal(VP.tauxDFS("2026-11"), 26); assert.equal(VP.tauxDFS("2033-01"), 0);
  assert.equal(VP.passMensuel("2026-11"), 4005);
});

test("assiette des cotisations selon la DFS (acceptée, refusée, plafond atteint) et calcul des cotisations", () => {
  const lignes = [{ libelle: "TRAITEMENT FIXE", type: "fixe", nombre: "", taux: "", montant: "3 700,00" },
    { libelle: "IND. REPAS N.SOUMIS SS/N.FISC.", type: "ir", nombre: "", taux: "", montant: "300,00" }];
  const cot = base => [{ code: "", libelle: "Sécurité Sociale déplafonnée", base, taux: 0.4, salarie: -Math.round(base * 0.4) / 100, employeur: null },
    { code: "", libelle: "FAMILLE", base, taux: null, salarie: null, employeur: -100 },
    { code: "", libelle: "Complémentaire Fond de retraite", base: 3700, taux: 8.51, salarie: -314.87, employeur: null }];
  const ctrl = (brutSS, dfs) => {
    const c = cot(brutSS), tc = -c.reduce((x, y) => x + (y.salarie || 0), 0);
    return VP.verifier(Object.assign(profilSansEP4("MC", "80,00"), { dfs, ymPaie: "2026-03" }), lignes, { brut: 4000, brutSS, cotisations: tc.toFixed(2), brutSSAnnuel: brutSS * 3 }, { cotisations: c }).resultats;
  };
  const r = (rs, id) => rs.find(x => x.id === id);
  const avecDFS = ctrl(2738, "");                                   // 3 700 × (1 − 26 %)
  assert.equal(r(avecDFS, "dfs").dfsMode, "pleine"); assert.equal(r(avecDFS, "dfs").statut, "ok");
  assert.equal(r(avecDFS, "assiette").statut, "ok"); assert.equal(r(avecDFS, "crpn").statut, "ok");
  assert.equal(r(avecDFS, "cotcalc").statut, "ok"); assert.equal(r(avecDFS, "cottotal").statut, "ok");
  assert.equal(r(ctrl(2738, "refusee"), "dfs").statut, "verif");      // abattement alors que la DFS est refusée
  assert.equal(r(ctrl(3700, "refusee"), "dfs").statut, "ok");
  assert.equal(r(ctrl(3700, "appliquee"), "dfs").statut, "verif");    // mars : le plafond de 7 600 € ne peut pas être atteint
  assert.equal(r(ctrl(3300, ""), "dfs").dfsMode, "partielle");
});

const fr = x => x.toFixed(2).replace(".", ",");
test("SMMG proratisé : congés SGMM hors calcul, complément comparé à la ligne du bulletin", () => {
  // LC, 11 jours de congés payés en SGMM (5 + 6) : SMMG = 1,127 × 19 × 85 PV ÷ 30
  const p = { ...profilSansEP4("LC", "54,20"), pvei: 25.02 };
  const pv = 57.99, pvE = Math.round(pv * 25.02 * 100) / 100, smmg = Math.round(1.127 * 19 * 85 / 30 * 25.02 * 100) / 100;
  const lignes = [{ libelle: "TRAITEMENT FIXE", type: "fixe", nombre: "", taux: "", montant: "2 150,00" },
    { libelle: "PAIEMENT PV VOL + MAJO NUIT + V.L.D", type: "pv", nombre: "57,99", taux: "25,02", montant: fr(pvE) },
    { libelle: "COMPLEMENT SGMM", type: "conges", nombre: "5,00", taux: "88,76", montant: "443,80" },
    { libelle: "COMPLEMENT SGMM", type: "conges", nombre: "6,00", taux: "88,76", montant: "532,56" },
    { libelle: "COMPLEMENT SALAIRE MENSUEL MINIMUM GARANTI", type: "garantie", nombre: fr(smmg), taux: fr(pvE), montant: fr(smmg - pvE) }];
  let r = VP.verifier(p, lignes, {}, {}).resultats.find(x => x.id === "mg");
  assert.equal(r.statut, "ok");
  assert.match(r.detail, /1,127 × 19 j de présence\) × 85 PV/);
  assert.match(r.detail, /11 j de congés payés en SGMM/);
  lignes[4] = { ...lignes[4], nombre: fr(smmg - 100), montant: fr(smmg - 100 - pvE) };
  r = VP.verifier(p, lignes, {}, {}).resultats.find(x => x.id === "mg");
  assert.equal(r.statut, "ecart");
  assert.ok(Math.abs(r.impact - 100) < 0.02);
});

test("garantie mensuelle de rémunération au-dessus du SMMG : pas de complément SMMG", () => {
  const p = { ...profilSansEP4("LC", "54,20"), pvei: 25.02 };
  const lignes = [{ libelle: "TRAITEMENT FIXE", type: "fixe", nombre: "", taux: "", montant: "2 150,00" },
    { libelle: "PAIEMENT PV VOL + MAJO NUIT + V.L.D", type: "pv", nombre: "57,99", taux: "25,02", montant: "1 450,91" },
    { libelle: "GARANTIE MENSUELLE REMUNERATION", type: "garantie", nombre: "1 804,85", taux: "1450,91", montant: "353,94" },
    { libelle: "COMPLEMENT SGMM", type: "conges", nombre: "5,00", taux: "88,76", montant: "443,80" },
    { libelle: "COMPLEMENT SGMM", type: "conges", nombre: "6,00", taux: "88,76", montant: "532,56" }];
  const res = VP.verifier(p, lignes, {}, {}).resultats;
  assert.equal(res.find(x => x.id === "mg").statut, "ok");
  assert.match(res.find(x => x.id === "mg").titre, /SMMG couvert/);
  assert.equal(res.find(x => x.id === "gmr").statut, "ok");
});

test("reprise après arrêt maladie (LC, 6 trentièmes de présence, 24 j d'arrêt) : SMMG, minimum maladie et garantie mensuelle", () => {
  // Bulletin réel de juillet 2026 (activité de juin) : SMMG 2 180,72 = (1,127 × 6 + 24) × 85 ÷ 30 × 25,02
  const p = { ...profilSansEP4("LC", "14,00"), pvei: 25.02, ymPaie: "2026-07", ymActivite: "2026-06", tf: 2197.98,
    absences: { conges: "", maladie: "24", maladieLongue: true, at: "", inaptitude: "", sansSolde: "" } };
  const lignes = [{ libelle: "TRAITEMENT FIXE", type: "fixe", nombre: "2 197,98", taux: "30,00", montant: "2 197,98" },
    { code: "RAP 202606", libelle: "COMPLEMENT SALAIRE MENSUEL MINIMUM GARANTI", type: "garantie", nombre: "2 180,72", taux: "2114,29", montant: "66,43" },
    { code: "RAP 202606", libelle: "PAIEMENT PV VOL + MAJO NUIT + V.L.D", type: "pv", nombre: "14,98", taux: "25,02", montant: "374,80" },
    { code: "RAP 202606", libelle: "MINI GARANTI MALADIE 80 PV", type: "garantie", nombre: "24,00", taux: "66,7200", montant: "1 601,28" },
    { code: "RAP 202606", libelle: "GARANTIE MENSUELLE REMUNERATION", type: "garantie", nombre: "513,01", taux: "374,80", montant: "138,21" }];
  const res = VP.verifier(p, lignes, {}, {}).resultats, get = id => res.find(x => x.id === id);
  assert.equal(get("mg").statut, "ok", get("mg").titre + " · " + get("mg").detail);
  assert.equal(get("mgmal").statut, "ok");
  assert.equal(get("gmr").statut, "ok");
});
