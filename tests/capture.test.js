// Captures d'écran : conversion des mots reconnus en fragments pdf.js (données synthétiques)
const test = require("node:test");
const assert = require("node:assert/strict");
const II = require("../js/import-image.js");
const AF = require("../js/import-af.js");

test("nombres lus sur une capture : format français", () => {
  assert.equal(II.nombreFR("1.610,04"), "1 610,04");
  assert.equal(II.nombreFR("3914.82"), "3914,82");
  assert.equal(II.nombreFR("-276,35"), "-276,35");
  assert.equal(II.nombreFR("TRAITEMENT"), "TRAITEMENT");
});

test("capture d'un bulletin : en-têtes recollés, milliers regroupés, virgule perdue rétablie, matricule intact", () => {
  // image de 1 240 × 1 754 px (page A4 entière) ; une ligne = mots avec leur cadre en pixels
  const k = 1240 / 595.28, mot = (text, x0, x1, conf = 95) => ({ text, conf, bbox: { x0: x0 * k, x1: x1 * k } });
  const ligne = (y, mots) => ({ bbox: { y0: (842 - y - 8) * k, y1: (842 - y) * k }, words: mots.map(m => Object.assign(m, { bbox: Object.assign(m.bbox, { y0: (842 - y - 8) * k, y1: (842 - y) * k }) })) });
  const lignes = [
    ligne(779, [mot("BULLETIN", 314, 345), mot("DE", 347, 355), mot("PAIE", 357, 375)]),
    ligne(537, [mot("12345678", 517, 549)]),
    ligne(520, [mot("Eléments", 158, 190), mot("de", 192, 200), mot("revenu", 202, 228), mot("brut", 236, 250), mot("Quantité", 350, 381), mot("Valeur", 395, 418), mot("unitaire", 420, 449), mot("Montant", 464, 494)]),
    ligne(512, [mot("[TRAITEMENT", 70, 110), mot("FIXE", 112, 131), mot("1", 360, 364), mot("610,04", 366, 387), mot("30,00", 432, 449), mot("161004", 473, 500, 60)]),
    ligne(365, [mot("TOTAL", 70, 92), mot("BRUT", 94, 112), mot("4", 473, 477), mot("345,82", 479, 500)])
  ];
  const items = II.ajusterBulletin(II.versItems(lignes, 1240, 1754));
  assert.equal(AF.detecter([items]), "bulletin-af");
  const r = AF.lireBulletinAF([items]);
  assert.equal(r.lignes[0].libelle, "TRAITEMENT FIXE");
  assert.equal(r.lignes[0].nombre, "1 610,04");
  assert.equal(r.lignes[0].montant, "1610,04");
  assert.equal(r.totaux.brut, 4345.82);
  assert.ok(items.some(i => i.str === "12345678"));
});
