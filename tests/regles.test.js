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
