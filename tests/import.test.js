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
