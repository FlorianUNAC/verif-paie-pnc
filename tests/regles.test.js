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
