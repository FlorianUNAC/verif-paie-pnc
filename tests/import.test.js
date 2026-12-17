// Lecture des documents : classement des lignes de bulletin et relevés d'IJ ameli (fragments pdf.js synthétiques).
const test = require("node:test");
const assert = require("node:assert/strict");
const AF = require("../js/import-af.js");
const I = require("../js/import-pdf.js");

test("classement des lignes de bulletin Air France", () => {
  const cas = {
    "TRAITEMENT FIXE": "fixe", "HEURES SUPP. 25%": "hs", "COTISATION VIEILLESSE": "cotisation",
    "PRIME JOURNEE FRP": "delegation", "PRIME JOUR.MRP": "delegation", "RETENUE IJSS": "ij",
    "INDEMNITE VOITURE LIEE AU COURRIER": "transport", "IND. TRANSPORT EXO N.SOUMIS SS/N.FISC.": "transport",
    "GARANTIE MENSUELLE REMUNERATION": "garantie"
  };
  for (const [lib, type] of Object.entries(cas)) assert.equal(I.classer(lib, 3), type, lib);
});

// Une page = liste de fragments {str, transform, width}, comme pdf.js
function page(lignes) {
  const items = []; let y = 800;
  for (const l of lignes) { let x = 40; for (const s of l) { items.push({ str: s, transform: [8, 0, 0, 8, x, y], width: s.length * 4.5 }); x += s.length * 4.5 + 25; } y -= 14; }
  return items;
}

test("relevé ameli « détail des versements »", () => {
  const pages = [page([
    ["l'Assurance Maladie"], ["Détail de vos indemnités journalières pour un paiement du 20/10/2026"],
    ["maladie"], ["réf 0000000"],
    ["01/10/2026 - 13/10/2026", "I.J.NORMALE", "( NOR )", "10", "42,97", "429,70"],
    ["RETENUE R.D.S.", "-2,10"], ["RETENUE C.S.G.", "-26,60"], ["IMPOT SUR LE REVENU", "0,00"],
    ["le 20/10/2026 : 401,00 euro(s)"]
  ])];
  assert.equal(AF.detecter(pages), "ij");
  const r = AF.lireReleveIJ(pages);
  assert.equal(r.ij.length, 1);
  const x = r.ij[0];
  assert.deepEqual([x.du, x.au, x.jours, x.journalier, x.brut, x.crds, x.csg, x.net, x.risque, x.paiement],
    ["2026-10-01", "2026-10-13", 10, 42.97, 429.7, 2.1, 26.6, 401, "maladie", "2026-10-20"]);
});

test("attestation sans indemnité versée", () => {
  const pages = [page([["Assurance Maladie"], ["Attestation de paiement des indemnités journalières"], ["Période du 01/01/2026 au 31/03/2026"], ["Aucune indemnité journalière n'est versée pour cette période."]])];
  const r = AF.lireReleveIJ(pages);
  assert.equal(r.vide, true);
  assert.equal(r.ij.length, 0);
  assert.deepEqual(r.meta.periode, { du: "2026-01-01", au: "2026-03-31" });
});

test("en-tête du bulletin : emploi, niveau, échelon, contrat, temps de travail, identité et affectation (sans n° de sécurité sociale)", () => {
  const it = (s, x, y, w) => ({ str: s, transform: [7, 0, 0, 7, x, y], width: w ?? s.length * 4 });
  const items = [
    it("12345678", 233, 805), it("/ 75013", 258, 805), it("/ C / XX-YY-C", 283, 805), it("/ 56", 322, 805), it("/ FR", 335, 805), it("/ 202611", 349, 805), it("/ MARTIN", 370, 805), it("/ CAMILLE", 439, 805), it("/", 482, 805),
    it("BULLETIN DE PAIE", 314, 779), it("PERIODE DU 01/11/2026 AU 30/11/2026", 314, 761), it("PAYE LE : 27/11/2026", 314, 749),
    it("CLASSEMENT", 359, 583), it("ECH. (PN)", 420, 583), it("TYPE", 472, 583), it("TAUX", 28, 579), it("EMPLOI / SPECIALITE", 269, 580, 70),
    it("NIVEAU", 368, 576), it("ANC. (PS)", 419, 576), it("CONTRAT", 465, 576), it("D'ACTIVITE", 20, 573), it("80", 76, 573),
    it("CHEF DE CABINE", 270, 565, 56), it("1", 377, 565), it("07", 429, 565), it("CDI", 474, 565),
    it("N° SECURITE SOCIALE", 267, 552, 70), it("S.A GERANT", 360, 552, 38), it("AFFECTATION", 435, 552, 44), it("MATRICULE", 517, 552, 38),
    it("199999999999999", 268, 537, 56), it("XX-YY-C", 364, 537, 26), it("IM AB", 447, 537, 20), it("12345678", 517, 537, 32),
    it("Éléments de revenu brut", 158, 520), it("Quantité", 350, 520), it("Valeur unitaire", 395, 520), it("Montant", 464, 520),
    it("TRAITEMENT FIXE", 70, 512), it("2 000,00", 360, 512), it("30,00", 432, 512), it("2 000,00", 473, 512)
  ];
  const m = AF.lireBulletinAF([items]).meta;
  assert.equal(m.emploi, "CHEF DE CABINE"); assert.equal(m.niveau, "1"); assert.equal(m.echelon, "07"); assert.equal(m.contrat, "CDI"); assert.equal(m.tauxActivite, 80);
  assert.equal(m.matricule, "12345678"); assert.equal(m.nom, "MARTIN"); assert.equal(m.prenom, "CAMILLE"); assert.equal(m.affectation, "IM AB");
  assert.ok(!JSON.stringify(m).includes("199999999999999"));
});

test("mention de la DFS en bas du bulletin : refus ou application", () => {
  const it = (s, y) => ({ str: s, transform: [7, 0, 0, 7, 70, y], width: s.length * 4 });
  const base = [it("BULLETIN DE PAIE", 779), it("PERIODE DU 01/11/2026 AU 30/11/2026", 761)];
  assert.equal(AF.lireBulletinAF([base.concat([it("REFUS DE LA DEDUCTION FORFAITAIRE SPECIFIQUE", 60)])]).meta.dfs, "refusee");
  assert.equal(AF.lireBulletinAF([base.concat([it("Salarié ayant renoncé à la DFS", 60)])]).meta.dfs, "refusee");
  assert.equal(AF.lireBulletinAF([base.concat([it("ABATTEMENT DE 26 % POUR FRAIS PROFESSIONNELS APPLIQUE", 60)])]).meta.dfs, "appliquee");
  assert.equal(AF.lireBulletinAF([base]).meta.dfs, undefined);
});
