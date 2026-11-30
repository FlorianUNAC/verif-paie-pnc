// Non-régression sur des contrôles réels : fichiers « données de test » exportés depuis l'outil (bouton du retour d'expérience).
// Ces fichiers contiennent des montants de paie : ils ne sont jamais versionnés (dossier tests/corpus/ ignoré par git).
// Lancer : npm test, ou VERIFPAIE_CORPUS=/chemin/vers/dossier npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const VP = require("../js/calc.js");

const dossier = process.env.VERIFPAIE_CORPUS || path.join(__dirname, "corpus");
const fichiers = fs.existsSync(dossier) ? fs.readdirSync(dossier).filter(f => f.endsWith(".json")) : [];

if (!fichiers.length) test("corpus de non-régression", { skip: `aucun fichier dans ${dossier}` }, () => { });

for (const f of fichiers) {
  const jeu = JSON.parse(fs.readFileSync(path.join(dossier, f), "utf8"));
  for (const m of jeu.mois || []) {
    if (!m.resultats) continue;
    test(`${f} · bulletin ${m.ymPaie}`, () => {
      const B = m.bulletin;
      const v = VP.verifier(m.p, B.lignes, B.totaux, { infos: B.infos, observations: B.observations });
      const avant = new Map(m.resultats.map(r => [r.id, r])), apres = new Map(v.resultats.map(r => [r.id, r]));
      const diffs = [];
      for (const [id, r] of avant) {
        const n = apres.get(id);
        if (!n) diffs.push(`${id} : disparu (${r.statut})`);
        else if (n.statut !== r.statut || Math.abs((n.impact || 0) - (r.impact || 0)) > 0.01) diffs.push(`${id} : ${r.statut} ${r.impact || 0} → ${n.statut} ${n.impact || 0}`);
      }
      for (const [id, n] of apres) if (!avant.has(id) && n.statut !== "ok" && n.statut !== "info") diffs.push(`${id} : nouveau (${n.statut}) ${n.titre}`);
      assert.deepEqual(diffs, [], diffs.join("\n"));
    });
  }
}
