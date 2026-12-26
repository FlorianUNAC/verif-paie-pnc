/* Vérif'Paie PNC · interface */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const VP = window.VP, P = VP.parseNombre;
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const TYPES = {
    fixe: "Traitement fixe", fonction: "Prime de fonction CC/CCP", pv: "Primes de vol (PV, nuit, garantie…)",
    garantie: "Garantie mensuelle (complément)", hs: "Heures supplémentaires", conges: "Congés (SGMM)", maladie: "Maladie (maintien)", ij: "Indemnités journalières (retenue IJSS)",
    ir: "Indemnités repas", transport: "Transport / voiture", delegation: "Délégation (prime journée FRP/MRP)",
    prime: "Autre prime (PUA, PFA, 1er mai…)", regul: "Régularisation / rappel / avance", autre: "Autre gain",
    nonsoumis: "Indemnité non soumise (hors brut)", cotisation: "Cotisation salariale", pas: "Impôt à la source",
    surnet: "Retenue ou remboursement sur le net"
  };
  const LIB_DEFAUT = { fixe: "Traitement fixe", pv: "Primes de vol", hs: "Heures supplémentaires", fonction: "Prime de fonction", autre: "" };
  const CLE_PROFIL = "verifpaie:profil", CLE_MOIS = "verifpaie:mois", CLE_ARRETS = "verifpaie:arrets";
  const ICONES = { ok: "✓", ecart: "!", verif: "?", info: "i" };
  const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  const CHAMPS_PROFIL = ["moisPaie", "anneePaie", "classe", "tempsAlterne", "dfs", "tf", "pvei", "primeFonction", "moyennePV12"];
  const CHAMPS_ACTIVITE = ["hcVolR", "hcVolD", "nuit", "vols10", "joursSol", "demiJoursSol", "reserves", "elearning", "conges", "maladie", "at", "inaptitude", "sansSolde", "joursNonPayesFixe", "hcvCC"];

  const auj = new Date();
  const etat = {
    profil: { moisPaie: String(auj.getMonth() + 1).padStart(2, "0"), anneePaie: String(auj.getFullYear()), regime: "MC", fonction: "HST", classe: "C2", tempsAlterne: "", tf: "", pvei: "", primeFonction: "", moyennePV12: "", primeManuelle: false, identite: {} },
    activite: { mode: "rapide", maladieLongue: false, rotations: [] },
    bulletin: { lignes: [], totaux: {}, infos: {}, observations: [], meta: {} },
    arrets: { liste: [], ij: [], brut3: "" },
    memo: true
  };

  /* ---------- Mémorisation ---------- */
  function charger() {
    try {
      const p = JSON.parse(localStorage.getItem(CLE_PROFIL) || "null");
      if (p) { Object.assign(etat.profil, p.profil || {}); etat.memo = p.memo !== false; }
      const m = JSON.parse(localStorage.getItem(CLE_MOIS) || "null");
      if (m) { Object.assign(etat.activite, m.activite || {}); Object.assign(etat.bulletin, m.bulletin || {}); }
      const a = JSON.parse(localStorage.getItem(CLE_ARRETS) || "null");
      if (a) etat.arrets = { liste: a.liste || [], ij: a.ij || [], brut3: a.brut3 || "" };
    } catch (e) { }
  }
  let minuteur = null;
  function sauver() {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      try {
        if (!etat.memo) { localStorage.removeItem(CLE_PROFIL); localStorage.removeItem(CLE_MOIS); localStorage.removeItem(CLE_ARRETS); return; }
        localStorage.setItem(CLE_PROFIL, JSON.stringify({ profil: etat.profil, memo: true }));
        localStorage.setItem(CLE_MOIS, JSON.stringify({ activite: etat.activite, bulletin: etat.bulletin }));
        localStorage.setItem(CLE_ARRETS, JSON.stringify(etat.arrets));
      } catch (e) { }
    }, 250);
  }

  /* ---------- Dates ---------- */
  const ymPaie = () => `${etat.profil.anneePaie}-${etat.profil.moisPaie}`;
  const ymActivite = () => VP.ymAjoute(ymPaie(), -1);
  const nomMois = ym => { const [y, m] = ym.split("-"); return `${MOIS[Number(m) - 1]} ${y}`; };
  const deMois = m => (/^[aeiouyàâéèêîôûh]/i.test(String(m)) ? "d'" : "de ") + m;

  function entrees() {
    const pr = etat.profil, ac = etat.activite;
    return {
      regime: pr.regime, fonction: pr.fonction, classe: pr.classe, tempsAlterne: pr.tempsAlterne, dfs: pr.dfs || "",
      ymPaie: ymPaie(), ymActivite: ymActivite(),
      tf: P(pr.tf) || 0, pvei: P(pr.pvei) || 0, primeFonction: pr.primeFonction, moyennePV12: P(pr.moyennePV12) || 0,
      mode: ac.mode, hcVolR: ac.hcVolR, hcVolD: ac.hcVolD, nuit: ac.nuit,
      vols10: String(ac.vols10 || "").split(/[;\n]+/).map(s => s.trim()).filter(Boolean),
      joursSol: ac.joursSol, demiJoursSol: ac.demiJoursSol, reserves: ac.reserves, elearning: ac.elearning,
      absences: { conges: ac.conges, maladie: ac.maladie, maladieLongue: ac.maladieLongue, at: ac.at, inaptitude: ac.inaptitude, sansSolde: ac.sansSolde },
      joursNonPayesFixe: ac.joursNonPayesFixe, hcvCC: pr.fonction === "HST" ? ac.hcvCC : 0,
      rotations: ac.rotations, ep4: ac.mode === "ep4" ? ac.ep4 : null,
      observations: etat.bulletin.observations || [],
      arrets: etat.arrets.liste, ij: etat.arrets.ij, brut3: etat.arrets.brut3
    };
  }

  /* ---------- Navigation ---------- */
  let etapeCourante = 1;
  function aller(n) {
    etapeCourante = n;
    $$(".etape").forEach(s => s.classList.toggle("on", s.id === "etape-" + n));
    $$(".etapes button").forEach(b => {
      const k = Number(b.dataset.aller);
      b.classList.toggle("on", k === n); b.classList.toggle("fait", k < n);
    });
    if (n === 2) majRecap();
    if (n === 4) majResultats();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-aller]"); if (b) { e.preventDefault(); aller(Number(b.dataset.aller)); }
  });

  /* ---------- Profil ---------- */
  function remplirSelects() {
    $("#moisPaie").innerHTML = MOIS.map((m, i) => `<option value="${String(i + 1).padStart(2, "0")}">${m}</option>`).join("");
    const y = auj.getFullYear();
    $("#anneePaie").innerHTML = [y - 3, y - 2, y - 1, y, y + 1].map(a => `<option>${a}</option>`).join("");
  }

  // Classe (et régime pour les CC) d'après la prime de fonction, au barème du 1er octobre 2026 (prorata du temps alterné toléré)
  function deduirePrime(montant, fonction, ta) {
    if (!(montant > 0)) return null;
    const T = VP.REGLES.primesFonction, cands = [];
    if (fonction === "CC") for (const rg of ["MC", "LC"]) for (const [cl, v] of Object.entries(T.CC[rg])) cands.push({ regime: rg, classe: cl, v });
    if (fonction === "CCP") for (const [cl, v] of Object.entries(T.CCP)) cands.push({ regime: null, classe: cl, v });
    const ok = cands.filter(c => Math.abs(montant - c.v) < 0.6 || (ta < 1 && Math.abs(montant - c.v * ta) < 0.6));
    return ok.length === 1 ? ok[0] : null;
  }
  // Codes d'affectation vus avec une EP4 (qui fait foi) : code complet, puis préfixe, retenus seulement s'ils désignent un seul régime
  const CLE_AFFECT = "verifpaie:affectations";
  function apprendreAffectation(code, regime, matricule) {
    if (!code || !regime || !matricule) return;
    let M = {}; try { M = JSON.parse(localStorage.getItem(CLE_AFFECT) || "{}"); } catch (e) { }
    const mat = String(matricule).replace(/\D/g, ""); let modif = false;
    for (const k of [code, code.split(" ")[0]]) {
      const e = M[k] = M[k] || { LC: [], MC: [] };
      if (!e[regime].includes(mat)) { e[regime].push(mat); modif = true; }
    }
    if (modif) try { localStorage.setItem(CLE_AFFECT, JSON.stringify(M)); } catch (e) { }
  }
  function regimeAffectation(code) {
    if (!code) return null;
    let M = {}; try { M = JSON.parse(localStorage.getItem(CLE_AFFECT) || "{}"); } catch (e) { }
    for (const k of [code, code.split(" ")[0]]) {
      const e = M[k]; if (!e) continue;
      if (e.LC.length && !e.MC.length) return "LC";
      if (e.MC.length && !e.LC.length) return "MC";
      return null;   // code partagé par les deux régimes : on ne déduit rien
    }
    return null;
  }
  const SOURCES = { EP4: "lu sur l'EP4", bulletin: "lu sur le bulletin", mention: "mention du bulletin", "prime de fonction": "déduit de la prime de fonction", affectation: "déduit du code d'affectation", saisi: "saisi" };
  function majProfilDetecte() {
    const pr = etat.profil, box = $("#profil-detecte"), det = pr.detecte || {}, po = pr.poste || {};
    if (!box) return;
    const vu = Object.keys(det).length || po.emploi;
    box.hidden = !vu;
    const rs = $("#profil-resume"); if (rs) rs.textContent = vu ? (det.regime ? "Lu sur le bulletin et l'EP4. Ouvrez pour corriger." : "Régime à confirmer : importez l'EP4 ou choisissez-le.") : "À saisir sans document : mois contrôlé, contrat et taux de paie.";
    if (vu && !det.regime && po.emploi) { const pp = $("#panneau-profil"); if (pp) pp.open = true; }
    if (!vu) return;
    const cap = x => String(x || "").toLowerCase().replace(/^\S/, c => c.toUpperCase());
    const puce = (txt, src) => `<span class="puce${src && src !== "bulletin" ? "" : " vide"}">${esc(txt)}${src && src !== "bulletin" ? `<i>${esc(SOURCES[src] || src)}</i>` : ""}</span>`;
    const regimeTxt = pr.regime === "LC" ? "Long-courrier" : "Moyen-courrier";
    const items = [];
    if (po.emploi) items.push(puce(cap(po.emploi), "bulletin"));
    if (po.niveau) items.push(puce(`Niveau ${po.niveau}`, "bulletin"));
    if (po.echelon) items.push(puce(`Échelon ${po.echelon}`, "bulletin"));
    if (pr.fonction !== "HST") items.push(puce(`${{ HC: "Hors classe", C1: "1re classe", C2: "2e classe" }[pr.classe] || pr.classe}`, det.classe || ""));
    if (po.contrat) items.push(puce(`${po.contrat}, ${Number(po.tauxActivite) >= 99 ? "temps plein" : `temps alterné ${po.tauxActivite} %`}`, "bulletin"));
    if (po.affectation) items.push(puce(`Affectation ${po.affectation}`, "bulletin"));
    if (pr.dfs) items.push(puce(pr.dfs === "refusee" ? "DFS refusée" : "DFS acceptée", det.dfsSaisi ? "saisi" : (det.dfs || "")));
    items.push(det.regime ? puce(regimeTxt, det.regime) : `<span class="puce a-confirmer">${esc(regimeTxt)} ?<i>régime à confirmer</i></span>`);
    box.innerHTML = items.join("") + (det.regime ? "" : `<small>Le bulletin n'indique pas le régime : importez l'EP4 (il fait foi) ou choisissez-le ci-dessous.</small>`);
    const sr = $('.seg[data-champ="regime"]'); if (sr) sr.classList.toggle("a-confirmer", !det.regime && !!po.emploi);
  }
  function majProfilUI() {
    const pr = etat.profil;
    $$(".seg[data-champ]").forEach(seg => {
      const k = seg.dataset.champ, v = k === "mode" ? etat.activite.mode : pr[k];
      seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
    });
    const cadre = pr.fonction === "CC" || pr.fonction === "CCP";
    $("#bloc-classe").hidden = !cadre; $("#bloc-prime").hidden = !cadre; $("#ajout-fonction").hidden = !cadre;
    $("#bloc-ccdecl").hidden = pr.fonction !== "HST";
    const ref = VP.primeFonctionReference(pr.fonction, pr.regime, pr.classe, ymPaie());
    if (cadre && ref !== null && !pr.primeManuelle) { pr.primeFonction = String(ref).replace(".", ","); $("#primeFonction").value = pr.primeFonction; }
    $("#aide-prime").textContent = ref !== null ? `Barème au 1er octobre 2026 : ${VP.fmtE(ref)}.` : "Montant de la ligne prime de fonction du bulletin.";
    const coef = VP.coefPVHC(pr.regime, ymActivite());
    $("#note-mois").innerHTML = `Vous contrôlez les éléments fixes de <b>${nomMois(ymPaie())}</b> et les primes de vol et heures sup de l'activité de <b>${nomMois(ymActivite())}</b>. Coefficient applicable : <b>1 HC = ${VP.fmtC(coef)} PV</b> (${pr.regime === "MC" ? "moyen" : "long"}-courrier).`;
    $("#titre-activite").textContent = "activité de " + nomMois(ymActivite());
    $("#titre-paie").textContent = "paie de " + nomMois(ymPaie());
    $("#aide-nuit").textContent = pr.regime === "MC" ? "MC : de 21 h à 9 h (heure de base). Majorées de 50 %." : "LC : de 18 h à 6 h (heure de l'escale de départ). Majorées de 50 %.";
    $("#mode-rapide").hidden = etat.activite.mode !== "rapide";
    $("#mode-detail").hidden = etat.activite.mode !== "detail";
    $("#mode-ep4").hidden = etat.activite.mode !== "ep4";
    document.body.classList.toggle("mode-ep4", etat.activite.mode === "ep4" && !!etat.activite.ep4);
    majProfilDetecte();
    majDocs();
  }

  function lierChamps() {
    CHAMPS_PROFIL.forEach(id => {
      const el = $("#" + id); el.value = etat.profil[id] ?? "";
      el.addEventListener("input", () => {
        etat.profil[id] = el.value;
        if (id === "primeFonction") etat.profil.primeManuelle = el.value !== "";
        if (id === "dfs") (etat.profil.detecte = etat.profil.detecte || {}).dfsSaisi = true;
        if (id === "classe" || id === "tempsAlterne") (etat.profil.detecte = etat.profil.detecte || {})[id === "classe" ? "classe" : "temps"] = "saisi";
        if (["moisPaie", "anneePaie", "classe", "tempsAlterne"].includes(id)) { if (id !== "primeFonction") etat.profil.primeManuelle = false; majProfilUI(); }
        sauver(); majRecap();
      });
    });
    CHAMPS_ACTIVITE.forEach(id => {
      const el = $("#" + id); el.value = etat.activite[id] ?? "";
      el.addEventListener("input", () => { etat.activite[id] = el.value; sauver(); majRecap(); });
    });
    const ml = $("#maladieLongue"); ml.checked = !!etat.activite.maladieLongue;
    ml.addEventListener("change", () => { etat.activite.maladieLongue = ml.checked; sauver(); majRecap(); });
    ["brut", "cotisations", "netAvantImpot", "netPaye"].forEach(k => {
      const el = $("#t-" + k); el.value = fr(etat.bulletin.totaux[k]);
      el.addEventListener("input", () => { etat.bulletin.totaux[k] = el.value; sauver(); });
    });
    $$(".seg[data-champ]").forEach(seg => seg.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      const k = seg.dataset.champ;
      if (["regime", "fonction"].includes(k)) (etat.profil.detecte = etat.profil.detecte || {})[k] = "saisi";
      if (k === "mode") { etat.activite.mode = b.dataset.v; if (b.dataset.v === "detail" && !etat.activite.rotations.length) ajouterRotation(); }
      else { etat.profil[k] = b.dataset.v; if (k !== "mode") etat.profil.primeManuelle = false; }
      majProfilUI(); rendreRotations(); rendreEP4(); sauver(); majRecap();
    }));
    const memo = $("#memo"); memo.checked = etat.memo;
    memo.addEventListener("change", () => { etat.memo = memo.checked; sauver(); });
    $("#effacer").addEventListener("click", () => {
      if (!confirm("Effacer le profil et les saisies enregistrés sur cet appareil ?")) return;
      try { localStorage.removeItem(CLE_PROFIL); localStorage.removeItem(CLE_MOIS); localStorage.removeItem(CLE_ARRETS); } catch (e) { }
      location.reload();
    });
  }

  /* ---------- Rotations ---------- */
  const etapeVide = () => ({ tref: "", treel: "", nuit: "", mep: false });
  const svVide = () => ({ tsv: "", etapes: [etapeVide(), etapeVide()] });
  function ajouterRotation() { etat.activite.rotations.push({ nom: "", jours: "", ta: "", services: [svVide()] }); }

  function rendreRotations() {
    const lc = etat.profil.regime === "LC";
    const box = $("#rotations");
    box.innerHTML = etat.activite.rotations.map((r, i) => `
      <div class="rotation" data-r="${i}">
        <div class="tete">
          <label class="champ"><span>Rotation ${i + 1}</span><input data-k="nom" value="${esc(r.nom)}" placeholder="${lc ? "ex. CDG-YUL-CDG" : "ex. CDG-NCE-CDG-TLS-CDG"}"></label>
          ${lc ? `<label class="champ court"><span>Temps d'absence</span><input data-k="ta" value="${esc(r.ta)}" placeholder="ex. 74h30"></label>`
            : `<label class="champ court"><span>Jours d'engagement</span><input data-k="jours" inputmode="decimal" value="${esc(r.jours)}" placeholder="ex. 3"></label>`}
          <button class="x" data-suppr-rot title="Supprimer la rotation">${X}</button>
        </div>
        ${r.services.map((s, j) => `
          <div class="sv" data-s="${j}">
            <div class="svt">Service de vol ${j + 1}
              <label class="champ"><span>TSV&nbsp;</span><input data-k="tsv" value="${esc(s.tsv)}" placeholder="ex. 9h15"></label>
              ${r.services.length > 1 ? `<button class="x" data-suppr-sv title="Supprimer le service de vol">${X}</button>` : ""}
            </div>
            <table class="tab tab-etapes"><thead><tr><th>Réf.</th><th>Réalisé</th><th>Nuit</th><th class="c">MEP</th><th></th></tr></thead><tbody>
              ${s.etapes.map((e, k) => `<tr data-e="${k}">
                <td><input data-k="tref" value="${esc(e.tref)}" placeholder="1h25"></td>
                <td><input data-k="treel" value="${esc(e.treel)}" placeholder="1h30"></td>
                <td><input data-k="nuit" value="${esc(e.nuit)}" placeholder="0h00"></td>
                <td class="c"><input type="checkbox" data-k="mep" ${e.mep ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--rose)"></td>
                <td><button class="x" data-suppr-etape title="Supprimer l'étape">${X}</button></td></tr>`).join("")}
            </tbody></table>
            <div class="ajout"><button class="btn sec" data-ajout-etape type="button">+ Étape</button></div>
          </div>`).join("")}
        <div class="ajout"><button class="btn sec" data-ajout-sv type="button">+ Service de vol</button></div>
        <div class="res-rot" data-res></div>
      </div>`).join("");
    majResRotations();
  }

  function majResRotations() {
    const regime = etat.profil.regime, coef = VP.coefPVHC(regime, ymActivite());
    $$("#rotations .rotation").forEach(el => {
      const r = VP.calculRotation(etat.activite.rotations[Number(el.dataset.r)], regime, coef);
      el.querySelector("[data-res]").innerHTML =
        `<b>${VP.fmtH(r.h2r)} HC rémunérées</b> (${VP.fmtH(r.h2d)} décomptées) · retenu : ${r.critere}` +
        (r.hNuit ? ` · nuit ${VP.fmtHM(r.hNuit)} → ${VP.fmtPV(r.pvNuit)} PV` : "") + (r.pv10 ? ` · + de 10 h : ${VP.fmtPV(r.pv10)} PV` : "");
    });
  }

  function lierRotations() {
    const box = $("#rotations");
    box.addEventListener("input", e => {
      const el = e.target, k = el.dataset.k; if (!k) return;
      const rEl = el.closest("[data-r]"), sEl = el.closest("[data-s]"), eEl = el.closest("[data-e]");
      const r = etat.activite.rotations[Number(rEl.dataset.r)];
      const v = el.type === "checkbox" ? el.checked : el.value;
      if (eEl) r.services[Number(sEl.dataset.s)].etapes[Number(eEl.dataset.e)][k] = v;
      else if (sEl) r.services[Number(sEl.dataset.s)][k] = v;
      else r[k] = v;
      majResRotations(); majRecap(); sauver();
    });
    box.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      const rEl = b.closest("[data-r]"), sEl = b.closest("[data-s]"), eEl = b.closest("[data-e]");
      const rots = etat.activite.rotations, r = rots[Number(rEl.dataset.r)];
      if (b.hasAttribute("data-suppr-rot")) rots.splice(Number(rEl.dataset.r), 1);
      else if (b.hasAttribute("data-suppr-sv")) r.services.splice(Number(sEl.dataset.s), 1);
      else if (b.hasAttribute("data-suppr-etape")) { const s = r.services[Number(sEl.dataset.s)]; s.etapes.splice(Number(eEl.dataset.e), 1); if (!s.etapes.length) s.etapes.push(etapeVide()); }
      else if (b.hasAttribute("data-ajout-etape")) r.services[Number(sEl.dataset.s)].etapes.push(etapeVide());
      else if (b.hasAttribute("data-ajout-sv")) r.services.push(svVide());
      else return;
      rendreRotations(); majRecap(); sauver();
    });
    $("#ajout-rotation").addEventListener("click", () => { ajouterRotation(); rendreRotations(); sauver(); });
  }

  /* ---------- Récapitulatif ---------- */
  function majRecap() {
    rendreCalculArret();
    const A = VP.calculAttendu(entrees());
    // Même SMMG que la vérification : proratisé selon les jours SGMM et d'arrêt lus sur le bulletin
    if (etat.bulletin && etat.bulletin.lignes && etat.bulletin.lignes.length) {
      try { const v = VP.verifier(entrees(), etat.bulletin.lignes, etat.bulletin.totaux, { infos: etat.bulletin.infos, observations: etat.bulletin.observations, cotisations: etat.bulletin.cotisations, fusion: (etat.bulletin.sources || []).length > 1 });
        if (v.attendu) { A.mg = v.attendu.mg; A.pvDues = v.attendu.pvDues; A.presenceMG = v.attendu.presenceMG; } } catch (e) {}
    }
    const pv = A.pvei > 0;
    $("#recap").innerHTML = `
      <h3>Ce qui est dû</h3><div class="sous">Activité ${deMois(nomMois(ymActivite()))} · ${A.regime}</div>
      <dl>
        <dt>HC rémunérées</dt><dd>${VP.fmtH(A.hcR)}</dd>
        <dt>× coefficient</dt><dd>${VP.fmtC(A.coef)}</dd>
        <dt>PV heures créditées</dt><dd>${VP.fmtPV(A.pvHC)}</dd>
        ${A.pvNuit ? `<dt>PV de nuit</dt><dd>${VP.fmtPV(A.pvNuit)}</dd>` : ""}
        ${A.pv10 ? `<dt>PV vols &gt; 10 h</dt><dd>${VP.fmtPV(A.pv10)}</dd>` : ""}
        ${A.pvMaladie ? `<dt>PV maladie</dt><dd>${VP.fmtPV(A.pvMaladie)}</dd>` : ""}
        <dt>SMMG${A.presenceMG !== undefined && A.presenceMG < 30 ? ` (${A.presenceMG}/30)` : ""}</dt><dd>${VP.fmtPV(A.mg)} PV</dd>
        <div class="gros"><span>PV dues au minimum</span><b>${VP.fmtPV(A.pvDues)}</b></div>
        ${pv ? `<dt>Soit</dt><dd>${VP.fmtE(A.pvDues * A.pvei)}</dd>` : ""}
        <dt>HC décomptées / seuil</dt><dd>${VP.fmtH(A.hcD)} / ${VP.fmtH(A.seuil)}</dd>
        <dt>Heures sup dues</dt><dd>${VP.fmtH(A.hs)}</dd>
      </dl>
      ${A.garantieAppliquee ? `<span class="tag">Minimum garanti appliqué</span>` : ""}
      ${A.nouveauCoef ? `<span class="tag">Nouveau coefficient (activité dès oct. 2026)</span>` : ""}
      ${!pv ? `<span class="tag">Indiquez la valeur de la PV (étape 1) pour les montants</span>` : ""}`;
  }

  /* ---------- Bulletin ---------- */
  function rendreLignes() {
    const tb = $("#lignes");
    if (!etat.bulletin.lignes.length) { tb.innerHTML = `<tr><td colspan="6"><div class="vide">Aucune ligne. Importez le PDF ou ajoutez les lignes avec les boutons ci-dessous.</div></td></tr>`; return; }
    tb.innerHTML = etat.bulletin.lignes.map((l, i) => `<tr data-l="${i}">
      <td><input data-k="libelle" value="${esc(l.libelle)}" placeholder="Libellé"></td>
      <td><select data-k="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === l.type ? "selected" : ""}>${v}</option>`).join("")}</select></td>
      <td><input class="nb" data-k="nombre" inputmode="decimal" value="${esc(l.nombre)}" placeholder="Nombre"></td>
      <td><input class="nb" data-k="taux" inputmode="decimal" value="${esc(l.taux)}" placeholder="Taux"></td>
      <td><input class="nb" data-k="montant" inputmode="decimal" value="${esc(l.montant)}" placeholder="Montant"></td>
      <td><button class="x" data-suppr-ligne title="Supprimer">${X}</button></td></tr>`).join("");
  }
  function lierBulletin() {
    const tb = $("#lignes");
    const maj = e => { const el = e.target, k = el.dataset.k; if (!k) return; etat.bulletin.lignes[Number(el.closest("[data-l]").dataset.l)][k] = el.value; sauver(); };
    tb.addEventListener("input", maj); tb.addEventListener("change", maj);
    tb.addEventListener("click", e => { if (e.target.closest("[data-suppr-ligne]")) { etat.bulletin.lignes.splice(Number(e.target.closest("[data-l]").dataset.l), 1); rendreLignes(); sauver(); } });
    $$("[data-ajout]").forEach(b => b.addEventListener("click", () => {
      const t = b.dataset.ajout;
      etat.bulletin.lignes.push({ libelle: LIB_DEFAUT[t] ?? "", type: t, nombre: "", taux: t === "pv" ? (etat.profil.pvei || "") : "", montant: "" });
      rendreLignes(); sauver();
      const champs = $$("#lignes tr:last-child input"); (t === "autre" ? champs[0] : (t === "fixe" || t === "fonction" ? champs[3] : champs[1]))?.focus();
    }));
    $("#vider").addEventListener("click", () => { if (etat.bulletin.lignes.length && !confirm("Supprimer toutes les lignes du tableau ?")) return; etat.bulletin.lignes = []; etat.bulletin.infos = {}; etat.bulletin.observations = []; etat.bulletin.meta = {}; etat.bulletin.sources = []; rendreLignes(); sauver(); });

    const depot = $("#depot"), fichier = $("#fichier");
    ["dragenter", "dragover"].forEach(ev => depot.addEventListener(ev, e => { e.preventDefault(); depot.classList.add("survol"); }));
    ["dragleave", "drop"].forEach(ev => depot.addEventListener(ev, e => { e.preventDefault(); depot.classList.remove("survol"); }));
    depot.addEventListener("drop", e => { if (e.dataTransfer.files.length) lireFichiers([...e.dataTransfer.files], "#msg-import"); });
    fichier.addEventListener("change", async () => { if (fichier.files.length) await lireFichiers([...fichier.files], "#msg-import"); fichier.value = ""; });
    const da = $("#depot-auto"), fa = $("#fichiers-auto");
    const auto = async fs => { const r = await lireFichiers(fs, "#msg-auto"); if (r.lot) $("#bloc-lot").scrollIntoView({ behavior: "smooth", block: "start" }); else if (r.ep4 && r.bulletin) aller(4);
      else if (r.bulletin && !r.ep4 && etat.activite.mode !== "ep4" && moisSansActivite()) {
        // Mois entier d'absence (arrêt, congés…) : Air France n'édite pas d'EP4, le contrôle se fait sur le bulletin seul
        const ac = etat.activite; ac.mode = "rapide";
        ["hcVolR", "hcVolD", "nuit", "vols10", "joursSol", "demiJoursSol", "reserves", "elearning"].forEach(k => { ac[k] = ""; });
        initialiserValeurs(); sauver();
        $("#msg-auto").insertAdjacentHTML("beforeend", `<br>Aucune activité en ${nomMois(ymActivite())} (absence sur tout le mois) : pas d'EP4, le contrôle porte sur le bulletin seul.`);
        aller(4);
      } };
    ["dragenter", "dragover"].forEach(ev => da.addEventListener(ev, e => { e.preventDefault(); da.classList.add("survol"); }));
    ["dragleave", "drop"].forEach(ev => da.addEventListener(ev, e => { e.preventDefault(); da.classList.remove("survol"); }));
    da.addEventListener("drop", e => { if (e.dataTransfer.files.length) auto([...e.dataTransfer.files]); });
    fa.addEventListener("change", async () => { if (fa.files.length) await auto([...fa.files]); fa.value = ""; });
  }

  /* ---------- Import des documents Air France ---------- */
  function fr(x) { return x === null || x === undefined || x === "" ? "" : (typeof x === "number" ? String(Math.round(x * 10000) / 10000).replace(".", ",") : String(x)); }

  function appliquerBulletin(b) {
    const C = window.ImportPDF.classer, B = etat.bulletin, m = b.meta || {}, t = b.totaux || {};
    const nouvelles = b.lignes.map(l => ({ code: l.code || "", libelle: l.libelle, type: l.section === "autres" ? "surnet" : (l.type || C(l.libelle, [l.nombre, l.taux, l.montant].filter(Boolean).length)), nombre: l.nombre || "", taux: l.taux || "", montant: l.montant || "" }));
    const signature = `${m.payeLe || ""}|${t.brut ?? ""}|${t.netAvantImpot ?? t.netBulletin ?? ""}`;
    const sources = B.sources || [];
    if (sources.some(x => x.signature === signature)) return "doublon";
    const fusion = B.lignes.length && B.meta && B.meta.ymPaie && m.ymPaie === B.meta.ymPaie;
    const add = (x, y) => (x === undefined || x === null || x === "") ? (y ?? "") : ((y === undefined || y === null || y === "") ? x : P(x) + P(y));
    if (fusion) {
      B.lignes = B.lignes.concat(nouvelles);
      const tb = B.totaux || {};
      B.totaux = { brut: add(tb.brut, t.brut), cotisations: add(tb.cotisations, t.cotisations), netAvantImpot: add(tb.netAvantImpot, t.netAvantImpot ?? t.netBulletin), netPaye: add(tb.netPaye, t.netPaye),
        brutSS: Math.max(P(tb.brutSS) || 0, P(t.brutSS) || 0) || "", brutSSAnnuel: t.brutSSAnnuel ?? tb.brutSSAnnuel, pas: add(tb.pas, t.pas), pasBase: add(tb.pasBase, t.pasBase), pasTaux: tb.pasTaux ?? t.pasTaux, pasMention: tb.pasMention || t.pasMention,
        // le cartouche « Mensuel » du dernier bulletin du mois reprend le net imposable de tout le mois
        netImposable: Math.max(P(tb.netImposable) || 0, P(t.netImposable) || 0) || "", netImposableAnnuel: t.netImposableAnnuel ?? tb.netImposableAnnuel };
      const inf = B.infos || {};
      for (const [k, v] of Object.entries(b.infos || {})) {
        if (k === "decouchersParMois") { inf[k] = inf[k] || {}; for (const [mm, x] of Object.entries(v)) inf[k][mm] = (inf[k][mm] || 0) + x; }
        else if (k === "decouchers") inf[k] = (inf[k] || 0) + v;
        else if (inf[k] === undefined) inf[k] = v;
      }
      B.infos = inf;
      B.observations = (B.observations || []).concat((b.observations || []).filter(o => !(B.observations || []).some(x => x.du === o.du && x.libelle === o.libelle)));
      B.cotisations = (B.cotisations || []).concat(b.cotisations || []);
      if (!m.complementaire) B.meta = { ...B.meta, ...m };
      B.sources = sources.concat([{ signature, complementaire: !!m.complementaire }]);
    } else {
      B.lignes = nouvelles;
      B.totaux = { brut: t.brut, cotisations: t.cotisations, netAvantImpot: t.netAvantImpot ?? t.netBulletin, netPaye: t.netPaye,
        brutSS: t.brutSS, brutSSAnnuel: t.brutSSAnnuel, pas: t.pas, pasBase: t.pasBase, pasTaux: t.pasTaux, pasMention: t.pasMention, netImposable: t.netImposable, netImposableAnnuel: t.netImposableAnnuel };
      B.infos = b.infos || {}; B.observations = b.observations || []; B.meta = m; B.cotisations = b.cotisations || [];
      B.sources = [{ signature, complementaire: !!m.complementaire }];
    }
    arretsDesObservations(b.observations || []);
    const pr = etat.profil;
    // Bulletin d'un autre adhérent que celui en cours : on repart de son identité et de son profil
    const id0 = pr.identite || {}, mat = x => String(x || "").replace(/\D/g, "");
    const autre = m.matricule && mat(id0.matricule) ? mat(m.matricule) !== mat(id0.matricule) : (m.nom && id0.nom && norm(m.nom) !== norm(id0.nom));
    if (autre) { pr.identite = {}; pr.detecte = {}; pr.classe = "C2"; pr.dfs = ""; $("#dfs").value = ""; }
    const id = pr.identite = pr.identite || {}, cap = x => String(x || "").toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase());
    if (!id.nom && m.nom) id.nom = String(m.nom).toUpperCase();
    if (!id.prenom && m.prenom) id.prenom = cap(m.prenom);
    if (!id.matricule && m.matricule) id.matricule = m.matricule;
    const det = pr.detecte = pr.detecte || {};
    pr.poste = { emploi: m.emploi || "", niveau: m.niveau || "", echelon: m.echelon || "", contrat: m.contrat || "", affectation: m.affectation || "", tauxActivite: m.tauxActivite || 100 };
    if (m.ymPaie) { pr.anneePaie = m.ymPaie.slice(0, 4); pr.moisPaie = m.ymPaie.slice(5); }
    // DFS : la mention imprimée en bas du bulletin fait foi (sauf choix saisi à la main)
    if (m.dfs && !det.dfsSaisi) { pr.dfs = m.dfs; det.dfs = "mention"; det.dfsMention = m.dfsMention || ""; const sel = $("#dfs"); if (sel) sel.value = m.dfs; }
    // Bulletin sans mention alors que le choix venait de la mention d'un autre bulletin : le refus a pu être enregistré plus tard, choix remis à « inconnu »
    else if (!m.dfs && !det.dfsSaisi && det.dfs === "mention" && (etat.bulletin.sources || []).length <= 1) { pr.dfs = ""; det.dfs = ""; det.dfsMention = ""; const sel = $("#dfs"); if (sel) sel.value = ""; }
    const fixe = etat.bulletin.lignes.find(l => l.type === "fixe");
    if (fixe) { const tx = P(fixe.taux); pr.tf = Math.abs(tx - 30) < 0.001 && P(fixe.nombre) ? fixe.nombre : fixe.montant; }
    const pv = etat.bulletin.lignes.find(l => l.type === "pv");
    if (b.infos && b.infos.pvei) pr.pvei = fr(b.infos.pvei); else if (pv && P(pv.taux)) pr.pvei = pv.taux;
    const E = String(m.emploi || "").toUpperCase();
    if (E) { pr.fonction = /PRINCIPAL|CCP/.test(E) ? "CCP" : /CHEF DE CABINE|^CC\b/.test(E) ? "CC" : "HST"; det.fonction = "bulletin"; }
    const pf = etat.bulletin.lignes.find(l => l.type === "fonction");
    if (pf) { pr.primeFonction = pf.montant; pr.primeManuelle = true; } else pr.primeManuelle = false;
    if (m.tauxActivite) { const ta = Number(m.tauxActivite); pr.tempsAlterne = ta >= 99 ? "" : ta > 82 ? "26" : ta > 72 ? "23" : "20"; det.temps = "bulletin"; }
    // Classe CC/CCP (et régime pour les CC) d'après le montant de la prime de fonction
    if (pf && (pr.fonction === "CC" || pr.fonction === "CCP")) {
      const r = deduirePrime(P(pf.montant), pr.fonction, (Number(m.tauxActivite) || 100) / 100);
      if (r) { pr.classe = r.classe; det.classe = "prime de fonction"; if (r.regime && det.regime !== "EP4") { pr.regime = r.regime; det.regime = "prime de fonction"; } }
    }
    // Régime : l'EP4 fait foi ; à défaut, code d'affectation déjà rencontré avec une EP4 sur cet appareil
    if (det.regime !== "EP4" && det.regime !== "prime de fonction") {
      const ra = regimeAffectation(m.affectation);
      if (ra) { pr.regime = ra; det.regime = "affectation"; } else if (det.regime !== "saisi") det.regime = "";
    }
    return fusion ? "fusion" : "ok";
  }

  function appliquerEP4(e) {
    etat.activite.ep4 = e; etat.activite.mode = "ep4";
    const h = e.entete || {}, id0 = etat.profil.identite || {};
    // EP4 d'un autre adhérent que celui en cours : on repart de l'identité de l'EP4
    const autre = h.matricule && id0.matricule ? String(h.matricule).replace(/\D/g, "") !== String(id0.matricule).replace(/\D/g, "")
      : (h.nom && id0.nom && norm(h.nom) !== norm(id0.nom));
    const id = etat.profil.identite = autre ? {} : id0;
    const cap = x => String(x || "").toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase());
    if (!id.nom && h.nom) id.nom = String(h.nom).toUpperCase();
    if (!id.prenom && h.prenom) id.prenom = cap(h.prenom);
    if (!id.matricule && h.matricule) id.matricule = h.matricule;
    if (!id.base && h.base) id.base = h.base;
    if (e.regime) { etat.profil.regime = e.regime; (etat.profil.detecte = etat.profil.detecte || {}).regime = "EP4"; }
    const ymB = etat.bulletin.meta && etat.bulletin.meta.ymPaie;
    if (e.entete && e.entete.ym && !ymB) { const y = VP.ymAjoute(e.entete.ym, 1); etat.profil.anneePaie = y.slice(0, 4); etat.profil.moisPaie = y.slice(5); }
  }

  async function lireFichiers(fichiers, zoneMsg) {
    quitterExemple();
    const msg = $(zoneMsg), bilan = [], lus = [];
    msg.innerHTML = "Lecture des documents…";
    const estImage = f => /^image\//.test(f.type) || /\.(png|jpe?g|webp|heic|heif|gif|bmp)$/i.test(f.name);
    const images = fichiers.filter(estImage), scans = [];
    const avance = (quoi, i, n, p) => { msg.innerHTML = `Lecture ${quoi} ${n > 1 ? `${i + 1}/${n} ` : ""}: reconnaissance du texte… ${Math.round((p || 0) * 100)} %`; };
    for (const f of fichiers.filter(f => !estImage(f))) {
      try {
        const docs = await window.ImportAF.lireDocuments(f);
        if (docs.length > 1) bilan.push(`<span style="color:var(--muet)">${esc(f.name)} : ${docs.length} documents regroupés dans le même PDF, lus séparément.</span>`);
        for (const d of docs) { if (d.r.type === "scan") scans.push(f); else lus.push({ f: docs.length > 1 ? { name: `${f.name} (${d.pages})` } : f, r: d.r }); }
      }
      catch (e) { bilan.push(`<span style="color:var(--ecart)">${esc(f.name)} : lecture impossible (${esc(e.message || e)}).</span>`); }
    }
    // Captures d'écran et PDF scannés : texte reconnu sur l'appareil, puis mêmes lecteurs que pour les PDF d'origine
    const capture = res => {
      res.erreurs.forEach(x => bilan.push(`<span style="color:var(--ecart)">${esc(x.nom)} : ${esc(x.erreur)}.</span>`));
      for (const r of res.docs) {
        const nom = r.capture.noms.join(", ");
        if (r.type === "ep4" && !(r.entete && r.entete.ym && r.totaux && r.totaux.totalPV)) { bilan.push(`<span style="color:var(--verif)">${esc(nom)} : EP4 en capture d'écran, tableau des vols illisible. Demandez à l'adhérent le PDF de son EP4 (MyPeopleDoc ou CrewWeb).</span>`); continue; }
        const petite = r.capture.largeur < 900;
        if (r.type === "inconnu") {
          bilan.push(`<span style="color:var(--verif)">${esc(nom)} : ${petite ? `image trop petite (${r.capture.largeur} pixels de large) : elle a sans doute été réduite par la messagerie. Demandez à l'adhérent le PDF du document (MyPeopleDoc › Partager › Enregistrer dans Fichiers) ou, à défaut, la capture d'origine envoyée comme fichier` : "ce n'est pas un bulletin, une EP4 ou un relevé d'IJ (planning, autre écran ?). Pour un bulletin, la capture doit montrer le haut de la page (« Bulletin de paie » et « Éléments de revenu brut »), nette et sans zoom"}.</span>`);
          continue;
        }
        if (petite) bilan.push(`<span style="color:var(--verif)">${esc(nom)} : image de petite taille (${r.capture.largeur} pixels de large), lecture peu fiable : préférez le PDF.</span>`);
        lus.push({ f: { name: nom }, r });
      }
    };
    try {
      for (const f of scans) capture(await window.ImportImage.lireScanPDF(f, (i, n, p) => avance(`du PDF scanné ${f.name}, page`, i, n, p)));
      if (images.length) capture(await window.ImportImage.lireCaptures(images, (i, n, p) => avance("de la capture", i, n, p)));
    } catch (e) { bilan.push(`<span style="color:var(--ecart)">Reconnaissance du texte impossible (${esc(e.message || e)}).</span>`); }
    return traiterDepot(ajouterAuDepot(lus), msg, bilan);
  }

  /* ---------- Documents importés (dépôt) : liste, suppression, remplacement ---------- */
  // Chaque document lu est conservé tel quel ; l'état (profil détecté, EP4, bulletin, arrêts, lot) est recalculé à partir de la liste
  const CLE_DEPOT = "verifpaie:depot";
  let depot = (() => { try { return JSON.parse(localStorage.getItem(CLE_DEPOT) || "[]"); } catch (e) { return []; } })();
  const sauverDepot = () => { try { localStorage.setItem(CLE_DEPOT, JSON.stringify(depot)); } catch (e) { /* stockage plein : liste gardée pour la session */ } };
  const matDoc = r => String((r.meta && r.meta.matricule) || (r.entete && r.entete.matricule) || "").replace(/\D/g, "");
  const moisDoc = r => r.type === "ep4" ? (r.entete && r.entete.ym) || "" : r.type === "bulletin" ? (r.meta && r.meta.ymPaie) || "" : r.type === "ij" ? ((r.ij || []).map(x => x.du).sort()[0] || (r.meta && r.meta.periode && r.meta.periode.du) || "").slice(0, 7) : "";
  // Empreinte d'un document : le même bulletin, EP4 ou relevé reçu deux fois (dans deux PDF différents) n'est gardé qu'une fois
  function empreinte(r) {
    const t = r.totaux || {}, m = r.meta || {};
    if (r.type === "bulletin" && m.ymPaie && isFinite(t.brut)) return ["bulletin", m.ymPaie, m.payeLe || "", m.complementaire ? "C" : "", t.brut, t.netAvantImpot ?? t.netBulletin ?? ""].join(":");
    if (r.type === "ep4" && r.entete && r.entete.ym) return ["ep4", r.entete.ym, t.totalPV ?? "", t.nb30 ?? "", (r.decompte || []).length].join(":");
    if (r.type === "ij" && (r.ij || []).length) return ["ij", ...r.ij.map(x => [x.du, x.au, x.jours, x.journalier].join("/"))].join(":");
    const s = JSON.stringify(r); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return r.type + ":" + moisDoc(r) + ":" + h;
  }
  function ajouterAuDepot(lus) {
    // Document d'un autre adhérent (autre matricule) : on repart d'un dépôt vide
    const mats = new Set(depot.map(d => matDoc(d.r)).filter(Boolean)), nv = lus.map(x => matDoc(x.r)).filter(Boolean);
    if (nv.length && mats.size && !nv.some(m => mats.has(m))) depot = [];
    const vus = new Set(depot.map(d => d.id));
    for (const { f, r } of lus) {
      const id = empreinte(r);
      if (vus.has(id)) continue;
      vus.add(id); depot.push({ id, nom: f.name, type: r.type, mois: moisDoc(r), r });
    }
    sauverDepot();
    return depot.map(d => ({ f: { name: d.nom }, r: d.r }));
  }
  function traiterDepot(lus, msg, bilan) {
    // Repart d'un état vierge (hors saisies manuelles d'arrêts) et réapplique tous les documents du dépôt
    etat.activite = { mode: etat.activite.mode === "ep4" ? "ep4" : etat.activite.mode, maladieLongue: false, rotations: etat.activite.rotations || [], ep4: null };
    etat.bulletin = { lignes: [], totaux: {}, infos: {}, observations: [], meta: {}, sources: [] };
    etat.arrets.liste = etat.arrets.liste.filter(a => a.source && a.source !== "bulletin" && !/relev/.test(a.source)); etat.arrets.ij = [];
    lot = null; rendreLot();
    // Plusieurs mois dans le dépôt : contrôle mois par mois et tableau récapitulatif
    const moisB = new Set(lus.filter(x => x.r.type === "bulletin" && x.r.meta && x.r.meta.ymPaie).map(x => x.r.meta.ymPaie));
    const moisE = new Set(lus.filter(x => x.r.type === "ep4" && x.r.entete && x.r.entete.ym).map(x => x.r.entete.ym));
    if (moisB.size >= 2 || moisE.size >= 2) { controlerLot(lus, msg, bilan); return { lot: true, ep4: !!etat.activite.ep4, bulletin: etat.bulletin.lignes.length > 0 }; }
    for (const { f, r } of lus) {
      try {
        if (r.type === "ep4") {
          appliquerEP4(r);
          bilan.push(`<span style="color:var(--ok)"><b>EP4 de ${VP.ymLong(r.entete.ym || "")}</b> : ${r.decompte.filter(x => !x.sol).length} vol(s), ${r.activites.length} activité(s) sol, ${VP.fmtPV(r.totaux.totalPV || 0)} PV.</span>`);
        } else if (r.type === "bulletin") {
          if (!r.lignes.length) { bilan.push(`<span style="color:var(--verif)">${esc(f.name)} : aucune ligne de paie reconnue.</span>`); continue; }
          const etatB = appliquerBulletin(r);
          if (etatB === "doublon") { bilan.push(`<span style="color:var(--muet)">${esc(f.name)} : bulletin déjà importé.</span>`); continue; }
          const genre = r.meta.complementaire ? "Bulletin complémentaire" : "Bulletin";
          if (r.capture) { etat.bulletin.meta.capture = { noms: r.capture.noms, doutes: r.capture.doutes.slice(0, 12), nbDoutes: r.capture.doutes.length }; sauver(); }
          bilan.push(`<span style="color:var(--ok)"><b>${genre}${r.meta.ymPaie ? " de " + VP.ymLong(r.meta.ymPaie) : ""}</b> : ${r.lignes.length} lignes${r.infos.pvei ? `, PV à ${VP.fmtE(r.infos.pvei)}` : ""}${etatB === "fusion" ? ", ajouté au bulletin du même mois" : ""}.</span>` + (r.format !== "af" ? " Format non Air France : vérifiez la nature de chaque ligne." : "") +
            (r.meta.emploi && etatB !== "fusion" ? ` <span style="color:var(--muet)">Profil : ${esc(String(r.meta.emploi).toLowerCase())}${r.meta.niveau ? `, niveau ${esc(r.meta.niveau)}` : ""}${r.meta.echelon ? `, échelon ${esc(r.meta.echelon)}` : ""}${r.meta.contrat ? `, ${esc(r.meta.contrat)}` : ""}${Number(r.meta.tauxActivite) < 99 ? `, temps alterné ${r.meta.tauxActivite} %` : ""}.</span>` : ""));
        } else if (r.type === "ij") {
          if (r.vide || !r.ij.length) { bilan.push(`<span style="color:var(--muet)">${esc(f.name)} : relevé de l'Assurance Maladie sans indemnité journalière${r.meta.periode ? ` du ${VP.fmtD(r.meta.periode.du)} au ${VP.fmtD(r.meta.periode.au)}` : ""}.</span>`); continue; }
          const nv = ajouterIJ(r), tot = r.ij.reduce((s, x) => s + x.brut, 0);
          const du = r.ij.map(x => x.du).sort()[0], au = r.ij.map(x => x.au).sort().pop();
          bilan.push(`<span style="color:var(--ok)"><b>Relevé d'IJ</b> : ${r.ij.length} versement(s) du ${VP.fmtD(du)} au ${VP.fmtD(au)}, ${VP.fmtE(tot)} brut${nv < r.ij.length ? ` (${r.ij.length - nv} déjà importé(s))` : ""}.</span>`);
        }
        if (r.capture) bilan.push(`<span style="color:var(--verif)">Lu sur ${r.capture.noms.length > 1 ? "des captures" : "une capture"} : ${r.capture.doutes.length ? `${r.capture.doutes.length} montant(s) lu(s) avec un doute, ` : ""}relisez les lignes à l'étape « Bulletin » avant de remettre un document.</span>`);
      } catch (e) { bilan.push(`<span style="color:var(--ecart)">${esc(f.name)} : lecture impossible (${esc(e.message || e)}).</span>`); }
    }
    msg.innerHTML = bilan.join("<br>");
    initialiserValeurs();
    return { ep4: !!etat.activite.ep4, bulletin: etat.bulletin.lignes.length > 0 };
  }
  const ICO = {
    modifier: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
    remplacer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>',
    supprimer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>'
  };
  function rendreDepot() {
    const box = $("#docs-importes"); if (!box) return;
    box.hidden = !depot.length;
    if (!depot.length) return;
    const ordre = { bulletin: 0, ep4: 1, ij: 2 };
    const L = [...depot].sort((a, b) => (b.mois || "").localeCompare(a.mois || "") || (ordre[a.type] ?? 3) - (ordre[b.type] ?? 3));
    const type = d => d.type === "ep4" ? "EP4" : d.type === "bulletin" ? (d.r.meta && d.r.meta.complementaire ? "Complém." : "Bulletin") : d.type === "ij" ? "IJ ameli" : "Document";
    const titre = d => d.type === "ep4" ? `EP4 ${deMois(nomMois(d.mois || "0000-01"))}` : d.type === "bulletin" ? `${d.r.meta && d.r.meta.complementaire ? "Bulletin complémentaire" : "Bulletin"} ${deMois(nomMois(d.mois || "0000-01"))}` : d.type === "ij" ? `Attestation d'IJ${d.mois ? " " + deMois(nomMois(d.mois)) : ""}` : "Document";
    const detail = d => d.type === "bulletin" ? `${(d.r.lignes || []).length} lignes` : d.type === "ep4" ? `${VP.fmtPV(((d.r.totaux || {}).totalPV) || 0)} PV` : d.type === "ij" ? `${(d.r.ij || []).filter(x => x.journalier > 0).length} versement(s)` : "";
    const groupes = [];
    for (const d of L) { const k = d.mois || ""; let g = groupes.find(x => x.k === k); if (!g) groupes.push(g = { k, docs: [] }); g.docs.push(d); }
    $("#depot-corps").innerHTML = groupes.map(g => `<div class="depot-mois"><h3>${g.k ? esc(nomMois(g.k).replace(/^./, c => c.toUpperCase())) : "Sans date"}</h3><div class="depot-docs">` +
      g.docs.map(d => `<div class="doc-ligne" data-doc="${esc(d.id)}"><span class="dt">${esc(type(d))}</span>
        <span class="dn"><b>${esc(titre(d))}</b><small>${esc(d.nom)}${detail(d) ? ", " + esc(detail(d)) : ""}</small></span>
        <span class="da">${d.type === "ep4" || d.type === "bulletin" ? `<button class="ico" type="button" data-doc-modifier="${esc(d.id)}" title="Ouvrir pour corriger" aria-label="Ouvrir ${esc(titre(d))} pour corriger">${ICO.modifier}</button>` : ""}<button class="ico" type="button" data-doc-remplacer="${esc(d.id)}" title="Remplacer par un autre fichier" aria-label="Remplacer ${esc(titre(d))}">${ICO.remplacer}</button><button class="ico danger" type="button" data-doc-supprimer="${esc(d.id)}" title="Retirer ce document" aria-label="Retirer ${esc(titre(d))}">${ICO.supprimer}</button></span></div>`).join("") + `</div></div>`).join("");
    const nb = { bulletin: 0, ep4: 0, ij: 0 }; depot.forEach(d => { nb[d.type] = (nb[d.type] || 0) + 1; });
    $("#depot-nb").textContent = [nb.bulletin ? `${nb.bulletin} bulletin${nb.bulletin > 1 ? "s" : ""}` : "", nb.ep4 ? `${nb.ep4} EP4` : "", nb.ij ? `${nb.ij} attestation${nb.ij > 1 ? "s" : ""} d'IJ` : ""].filter(Boolean).join(", ");
  }
  /* Menu de la barre d'application (téléphone) */
  function lierMenu() {
    const bt = $("#menu-app"), box = $("#outils-app"); if (!bt || !box) return;
    const fermer = () => { box.classList.remove("ouvert"); bt.setAttribute("aria-expanded", "false"); };
    bt.addEventListener("click", e => { e.stopPropagation(); const o = box.classList.toggle("ouvert"); bt.setAttribute("aria-expanded", String(o)); });
    box.addEventListener("click", e => { if (e.target.closest("button")) fermer(); });
    document.addEventListener("click", e => { if (!e.target.closest("#outils-app") && !e.target.closest("#menu-app")) fermer(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") fermer(); });
  }
  let aRemplacer = null;
  function lierDepot() {
    const box = $("#docs-importes"); if (!box) return;
    box.addEventListener("click", async e => {
      const sup = e.target.closest("[data-doc-supprimer]"), rem = e.target.closest("[data-doc-remplacer]"), mod = e.target.closest("[data-doc-modifier]");
      if (e.target.closest("#depot-vider")) {
        if (!confirm("Retirer tous les documents importés ? Le profil et le suivi sont conservés.")) return;
        depot = []; sauverDepot(); traiterDepot([], $("#msg-auto"), []); $("#msg-auto").innerHTML = "Documents retirés."; return;
      }
      if (sup) {
        const d = depot.find(x => x.id === sup.dataset.docSupprimer); if (!d) return;
        depot = depot.filter(x => x !== d); sauverDepot();
        const bilan = [`<span style="color:var(--muet)">${esc(d.nom)} retiré ; contrôle recalculé avec les documents restants.</span>`];
        traiterDepot(depot.map(x => ({ f: { name: x.nom }, r: x.r })), $("#msg-auto"), bilan);
        $("#msg-auto").innerHTML = bilan[0] + ($("#msg-auto").innerHTML ? "<br>" + $("#msg-auto").innerHTML.replace(bilan[0], "").replace(/^<br>/, "") : "");
        return;
      }
      if (rem) { aRemplacer = rem.dataset.docRemplacer; $("#depot-remplacer").click(); return; }
      if (mod) {
        const d = depot.find(x => x.id === mod.dataset.docModifier); if (!d) return;
        const ymP = d.type === "ep4" ? VP.ymAjoute(d.mois, 1) : d.mois;
        if (lot) { const l = lot.lignes.find(x => x.ymP === ymP); if (l) { chargerMois(l.ep4, l.bulletins, l.ymP); initialiserValeurs(); } }
        aller(d.type === "ep4" ? 2 : 3);
      }
    });
    $("#depot-remplacer").addEventListener("change", async e => {
      const fs = [...e.target.files]; e.target.value = "";
      if (!fs.length || !aRemplacer) return;
      depot = depot.filter(x => x.id !== aRemplacer); aRemplacer = null; sauverDepot();
      await lireFichiers(fs, "#msg-auto");
    });
  }

  function majDossier() {
    const box = $("#dossier-id"); if (!box) return;
    const pr = etat.profil, id = pr.identite || {}, po = pr.poste || {}, b = etat.bulletin;
    const nom = [id.prenom, (id.nom || "").toUpperCase()].filter(Boolean).join(" ");
    const cap = x => String(x || "").toLowerCase().replace(/^\S/, c => c.toUpperCase());
    const attrs = [];
    if (pr.exemple) attrs.push("Exemple fictif");
    if (id.matricule) attrs.push(`Matricule ${id.matricule}`);
    if (po.emploi) attrs.push(cap(po.emploi) + (po.echelon ? `, échelon ${po.echelon}` : ""));
    if (po.emploi || (pr.detecte || {}).regime) attrs.push(pr.regime === "LC" ? "Long-courrier" : "Moyen-courrier");
    if (lot && lot.lignes.length) { const ms = lot.lignes.map(l => l.ymP).sort(); attrs.push(`Bulletins de ${nomMois(ms[0])} à ${nomMois(ms[ms.length - 1])}`); }
    else if (b.meta && b.meta.ymPaie) attrs.push(`Bulletin ${deMois(nomMois(b.meta.ymPaie))}`);
    box.classList.toggle("vide", !nom);
    box.innerHTML = `<b>${esc(nom || (b.lignes.length || etat.activite.ep4 ? "Adhérent sans nom" : "Nouveau dossier"))}</b><span class="attributs">${(attrs.length ? attrs : ["Déposez les documents de l'adhérent pour commencer"]).map(x => `<span>${esc(x)}</span>`).join("")}</span>`;
  }
  function majDocs() {
    rendreDepot(); majDossier();
    const e = etat.activite.ep4, b = etat.bulletin, el = $("#docs-etat");
    const puce = (on, txt) => `<span class="doc ${on ? "ok" : ""}"><i>${on ? "✓" : "○"}</i>${txt}</span>`;
    if (el) el.innerHTML = puce(!!e, e ? `EP4 ${VP.ymLong(e.entete.ym || "")}` : "EP4") +
      puce(b.lignes.length > 0, b.meta && b.meta.ymPaie ? `Bulletin ${VP.ymLong(b.meta.ymPaie)}${(b.sources || []).length > 1 ? " + complémentaire" : ""}` : (b.lignes.length ? "Bulletin" : "Bulletin de paie")) +
      (etat.arrets.ij.length ? puce(true, `Relevés d'IJ (${etat.arrets.ij.length})`) : "");
  }

  /* ---------- Vue EP4 ---------- */
  function brancherDepot(dep, inp, msgSel) {
    inp.addEventListener("change", async () => { if (inp.files.length) await lireFichiers([...inp.files], msgSel); inp.value = ""; });
    ["dragenter", "dragover"].forEach(ev => dep.addEventListener(ev, x => { x.preventDefault(); dep.classList.add("survol"); }));
    ["dragleave", "drop"].forEach(ev => dep.addEventListener(ev, x => { x.preventDefault(); dep.classList.remove("survol"); }));
    dep.addEventListener("drop", async x => { if (x.dataTransfer.files.length) await lireFichiers([...x.dataTransfer.files], msgSel); });
  }

  function rendreEP4() {
    const box = $("#mode-ep4"), e = etat.activite.ep4;
    if (etat.activite.mode !== "ep4") { box.innerHTML = ""; return; }
    if (!e) {
      box.innerHTML = `<label class="depot" id="depot-ep4"><img src="img/calendrier.svg" alt=""><span><b>Déposer l'EP4</b><small>PDF « EP4/EP5 » du mois d'activité · lu sur cet appareil</small></span><input type="file" id="fichier-ep4" accept="application/pdf,.pdf" hidden></label><div class="msg-import" id="msg-ep4"></div>`;
      brancherDepot($("#depot-ep4"), $("#fichier-ep4"), "#msg-ep4");
      return;
    }
    const A = VP.calculAttendu(entrees()), R = A.recalcul, t = e.totaux || {}, F = (e.frais && e.frais.totaux) || {};
    const H = VP.fmtH, PV = VP.fmtPV;
    const ligne = x => {
      const ko = x.ecarts.length, titre = ko ? x.ecarts.map(k => `${k.champ} : ${H(k.calcule)} recalculé, ${H(k.ep4)} sur l'EP4`).join(" ; ") : "Identique à l'EP4";
      const val = v => v === null || v === undefined ? "" : H(v);
      if (x.autreMois) {
        const memeMois = (e.entete.ym || "") === `20${String(x.date).slice(6, 8)}-${String(x.date).slice(3, 5)}`;
        return `<tr class="autre"><td>${esc(x.date)}</td><td>${esc(x.vol)}</td><td>${esc((x.dep || "").replace("XXX", "minuit"))}-${esc((x.arr || "").replace("XXX", "minuit"))}</td><td colspan="9">${memeMois ? "vol entier, compté en deux parties" : "compté sur l'autre EP4"}</td></tr>`;
      }
      return `<tr><td>${esc(x.date)}</td><td>${esc(x.vol)}${x.mep ? " (MEP)" : ""}</td><td>${esc((x.dep || "").replace("XXX", "minuit"))}-${esc((x.arr || "").replace("XXX", "minuit"))}</td><td>${esc(x.avion || "")}</td>
        <td>${val(x.reel)}</td><td>${val(x.vref)}</td><td>${x.tsv ? H(x.tsv) : ""}</td><td>${x.nuit ? H(x.nuit) : ""}</td><td>${val(x.hv100r)}</td>
        <td>${x.pvNuit ? PV(x.pvNuit) : ""}</td><td>${x.pvVld ? PV(x.pvVld) : ""}</td><td class="${ko ? "ko" : "ok"}" title="${esc(titre)}">${ko ? "⚠" : "✓"}</td></tr>`;
    };
    let corps = "";
    (R ? R.rotations : []).forEach((r, k) => {
      R.lignes.filter(x => x.rot === k).forEach(x => corps += ligne(x));
      corps += r.cheval
        ? `<tr class="rot"><td colspan="8">Rotation ${esc(r.trajet)} · à cheval sur deux mois</td><td></td><td colspan="2">EP4 : ${r.h2rEP4 !== null && r.h2rEP4 !== undefined ? H(r.h2rEP4) : "—"} pour ce mois</td><td class="${r.ok ? "ok" : "ko"}">${r.ok ? "✓" : "⚠"}</td></tr>`
        : `<tr class="rot"><td colspan="8">Rotation ${esc(r.trajet)}${r.hca ? ` · temps d'absence ${H(r.hca)} HC` : ""}</td><td>${H(r.h2r)}</td><td colspan="2">EP4 : ${r.h2rEP4 !== null && r.h2rEP4 !== undefined ? H(r.h2rEP4) : "—"}</td><td class="${r.ok ? "ok" : "ko"}">${r.ok ? "✓" : "⚠"}</td></tr>`;
    });
    const act = (e.activites || []).map(a => `${esc(a.debut.split("|")[0].trim())}/${(e.entete.ym || "").slice(5)} ${esc(a.type)} ${esc(a.code)}`).join(" · ");
    const c = (lib, v) => `<div class="chiffre"><span>${lib}</span><b>${v}</b></div>`;
    const tot = t.total || {}, vol = t.vol || {};
    box.innerHTML = `
      <div class="ep4-tete"><b>EP4 · ${VP.ymLong(e.entete.ym || "")}</b>
        <span class="tag2">Base ${esc(e.entete.base || "?")}</span><span class="tag2">${A.regime === "LC" ? "Long-courrier" : "Moyen-courrier"}</span>
        ${A.coefEP4 ? `<span class="tag2">1 HC = ${VP.fmtC(Math.round(A.coefEP4 * 1000) / 1000)} PV appliqué</span>` : ""}
        <button class="btn fin" id="retirer-ep4" type="button" style="margin-left:auto">Retirer l'EP4</button></div>
      <div class="defile"><table class="tab-ep4"><thead><tr><th>Date</th><th>Vol</th><th>Trajet</th><th>Avion</th><th>TV réal.</th><th>TV réf.</th><th>TSV</th><th>Nuit</th><th>HC (r)</th><th>PV nuit</th><th>PV VLD</th><th></th></tr></thead>
      <tbody>${corps || `<tr><td colspan="12">Aucun vol ce mois.</td></tr>`}</tbody></table></div>
      ${act ? `<div class="ep4-act">Activités sol : ${act}</div>` : ""}
      <div class="chiffres">
        ${c("HC rémunérées vol", H(vol.hcr || 0))}${(t.sol || {}).hcr ? c("HC sol", H(t.sol.hcr)) : ""}${(t.rep || {}).hcr ? c("HC « Rep »", H(t.rep.hcr)) : ""}${(t.elearning || {}).hcr ? c("HC e-learning", H(t.elearning.hcr)) : ""}
        ${c("HC rémunérées total", H(tot.hcr || 0))}${c("PV vol et sol", PV(tot.pv || 0))}${c("PV nuit", PV(tot.pvNuit || 0))}${c("PV VLD", PV(tot.pvVld || 0))}
        ${c("Total PV", PV(t.totalPV || 0))}${c("Trentièmes de présence", t.nb30 ?? "—")}${c("HC décomptées / seuil", `${H(t.calculHS || 0)} / ${H(t.seuilHS || 0)}`)}${c("Heures sup", H(t.hsNb || 0))}
        ${F.total ? c("Indemnités repas", VP.fmtE(F.total)) : ""}${F.km ? c("Transport", H(F.km) + " km") : ""}${F.mtDec ? c("Découchers", VP.fmtE(F.mtDec)) : ""}
      </div>`;
    $("#retirer-ep4").addEventListener("click", () => { etat.activite.ep4 = null; initialiserValeurs(); });
  }

  /* ---------- Résultats ---------- */
  function majResultats() {
    const partielM = etat.activite.mode === "ep4" && !etat.activite.ep4 && etat.bulletin.lignes.length > 0;   // bulletin sans son EP4
    const v = VP.verifier(entrees(), etat.bulletin.lignes, etat.bulletin.totaux, { infos: etat.bulletin.infos, observations: etat.bulletin.observations, cotisations: etat.bulletin.cotisations, fusion: (etat.bulletin.sources || []).length > 1, partiel: partielM });
    if (v.attendu.regimeCorrige && etat.profil.regime !== v.attendu.regime) { etat.profil.regime = v.attendu.regime; (etat.profil.detecte = etat.profil.detecte || {}).regime = "EP4"; majProfilUI(); sauver(); }   // régime lu sur l'EP4
    // DFS : un abattement constaté sur le bulletin indique que l'adhérent l'a acceptée (sauf choix saisi dans le profil)
    const rd = v.resultats.find(r => r.id === "dfs"), dt = etat.profil.detecte = etat.profil.detecte || {};
    if (rd && ["pleine", "partielle"].includes(rd.dfsMode) && !dt.dfsSaisi && dt.dfs !== "mention" && etat.profil.dfs !== "appliquee") { etat.profil.dfs = "appliquee"; dt.dfs = "bulletin"; $("#dfs").value = "appliquee"; sauver(); return majResultats(); }
    if (v.attendu.regimeEP4) apprendreAffectation((etat.bulletin.meta || {}).affectation, v.attendu.regimeEP4, (etat.profil.identite || {}).matricule);
    const s = v.synthese, A = v.attendu;
    // Régime non confirmé (bulletin seul, code d'affectation inconnu) : le contrôle suppose le régime du profil
    const cap = (etat.bulletin.meta || {}).capture, ac = $("#alerte-capture");
    ac.hidden = !cap;
    if (cap) ac.innerHTML = `<b>Bulletin lu sur ${cap.noms.length > 1 ? "des captures d'écran" : "une capture d'écran"}</b> : la reconnaissance du texte peut se tromper sur un chiffre ou une virgule.${cap.nbDoutes ? ` ${cap.nbDoutes} montant(s) lu(s) avec un doute (${cap.doutes.map(esc).join(", ")}${cap.nbDoutes > cap.doutes.length ? "…" : ""}).` : ""} Comparez les lignes avec la capture avant de remettre un document. <button class="btn fin" type="button" data-aller="3">Relire les lignes</button>`;
    const ar = $("#alerte-regime"), det = etat.profil.detecte || {};
    ar.hidden = !(etat.bulletin.meta && etat.bulletin.meta.emploi && !det.regime && !A.ep4);
    if (!ar.hidden) ar.innerHTML = `<b>Régime à confirmer</b> : le bulletin n'indique pas si l'adhérent est moyen ou long-courrier. Le contrôle est fait en <b>${A.regime === "LC" ? "long" : "moyen"}-courrier</b> (1 HC = ${VP.fmtC(A.coef)} PV). Importez son EP4, qui fait foi, ou corrigez le régime dans le profil avant de remettre un document. <button class="btn fin" type="button" data-aller="1">Vérifier le profil</button>`;
    const manque = s.enDefaveur > 0, cls = s.ecarts ? "ecart" : s.verif ? "verif" : "ok";
    const plu = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
    const titreV = manque ? `${VP.fmtE(s.enDefaveur)} en défaveur de l'adhérent` : s.ecarts ? plu(s.ecarts, "écart relevé", "écarts relevés") : s.verif ? plu(s.verif, "point à vérifier", "points à vérifier") : "Bulletin conforme";
    const sousV = [
      manque && s.net ? `Soit environ ${VP.fmtE(s.net.montant)} net après cotisations${s.net.tauxPAS ? ` et impôt (${VP.fmtN(s.net.tauxPAS)} %)` : ""}.` : "",
      manque && s.enFaveur ? `Et ${VP.fmtE(s.enFaveur)} en sa faveur.` : (!manque && s.enFaveur ? `Écart de ${VP.fmtE(s.enFaveur)} en faveur de l'adhérent.` : ""),
      s.ecarts && s.verif ? `${plu(s.verif, "autre point", "autres points")} à vérifier.` : "",
      !s.ecarts && !s.verif ? `${plu(s.ok, "point contrôlé", "points contrôlés")} sans écart.` : "",
      `Bulletin ${deMois(nomMois(ymPaie()))}, activité ${deMois(nomMois(ymActivite()))}.`
    ].filter(Boolean).join(" ");
    const aVoir = v.resultats.map((r, i) => [r, i]).filter(([r]) => r.statut === "ecart" || r.statut === "verif").sort((a, b) => (a[0].statut === "ecart" ? 0 : 1) - (b[0].statut === "ecart" ? 0 : 1));
    const pointsV = aVoir.length ? `<span class="v-points">${aVoir.slice(0, 4).map(([r, i]) => `<button type="button" data-voir-point="${i}">${esc(r.titre.length > 60 ? r.titre.slice(0, 58) + "…" : r.titre)}</button>`).join("")}${aVoir.length > 4 ? `<button type="button" data-filtre="${s.ecarts ? "ecart" : "verif"}">+ ${aVoir.length - 4} autres</button>` : ""}</span>` : "";
    $("#synthese").innerHTML = v.resultats.length ? `<div class="verdict ${cls}"><span class="v-ic" aria-hidden="true">${ICONES[cls]}</span><div class="v-texte"><span class="v-titre">${titreV}</span><span class="v-sous">${esc(sousV)}</span>${pointsV}</div></div>` : "";

    const ordre = ["Primes de vol", "Heures supplémentaires", "Concordance EP4 ↔ bulletin", "Immobilisations sol et délégation", "Contrôle de l'EP4", "Éléments fixes", "Absences", "Arrêt maladie", "Calcul des lignes", "Totaux", "Cotisations et DFS", "Prélèvement à la source", "Autres"];
    const autres = [...new Set(v.resultats.map(r => r.groupe))].filter(g => !ordre.includes(g));
    const poids = l => l.some(r => r.statut === "ecart") ? 0 : l.some(r => r.statut === "verif") ? 1 : 2;
    const groupes = ordre.concat(autres).map(g => [g, v.resultats.map((r, i) => ({ ...r, _i: i })).filter(r => r.groupe === g).sort((a, b) => ({ ecart: 0, verif: 1 }[a.statut] ?? 2) - ({ ecart: 0, verif: 1 }[b.statut] ?? 2))]).filter(([, l]) => l.length)
      .map((x, k) => [...x, k]).sort((a, b) => poids(a[1]) - poids(b[1]) || a[2] - b[2]);
    const LIB = { ecart: ["écart", "écarts"], verif: ["à vérifier", "à vérifier"], ok: ["conforme", "conformes"], info: ["info", "infos"] };
    const etiqs = l => ["ecart", "verif", "ok", "info"].map(k => { const n = l.filter(r => r.statut === k).length; return n ? `<span class="etiq ${k}">${n} ${LIB[k][n > 1 ? 1 : 0]}</span>` : ""; }).join("");
    $("#resultats").innerHTML = groupes.length ? groupes.map(([g, l]) => `<details class="groupe" data-statuts="${[...new Set(l.map(r => r.statut))].join(" ")}"${l.some(r => r.statut === "ecart" || r.statut === "verif") ? " open" : ""}>
      <summary><h3>${esc(g)}</h3><span class="compte">${etiqs(l)}</span></summary><div class="liste">` + l.map(r => `
      <div class="res ${r.statut}" id="point-${r._i}"><span class="ic">${ICONES[r.statut]}</span>
        <div><h4>${esc(r.titre)}</h4>${r.detail ? `<p>${esc(r.detail)}</p>` : ""}</div>
        ${r.statut === "ecart" && r.impact ? `<span class="imp">${r.impact > 0 ? "+" : "−"}${VP.fmtE(Math.abs(r.impact))}${r.estime ? `<span class="est">estimation</span>` : ""}</span>` : ""}
      </div>`).join("") + `</div></details>`).join("")
      : `<div class="panneau vide">Déposez les documents de l'adhérent, ou saisissez son profil, son activité et son bulletin pour lancer le contrôle.</div>`;
    const nbT = v.resultats.length, cpt = k => v.resultats.filter(r => r.statut === k).length;
    $("#filtres").innerHTML = nbT ? [["", "Tous les points", nbT], ["ecart", "Écarts", cpt("ecart")], ["verif", "À vérifier", cpt("verif")], ["ok", "Conformes", cpt("ok")], ["info", "Informations", cpt("info")]]
      .filter(([k, , n]) => !k || n).map(([k, lib, n]) => `<button type="button" class="filtre ${k}${k === filtreRes || (!k && !filtreRes) ? " on" : ""}" data-filtre="${k}" aria-pressed="${k === filtreRes || (!k && !filtreRes)}">${k ? `<span class="pt"></span>` : ""}${lib} <b>${n}</b></button>`).join("") : "";
    if (filtreRes && !cpt(filtreRes)) filtreRes = "";
    appliquerFiltre();

    $("#reclam").value = messageReclamation(v);
    $("#imp-sous").textContent = `Bulletin ${deMois(nomMois(ymPaie()))} · activité ${deMois(nomMois(ymActivite()))} · ${A.regime} · ${etat.profil.fonction === "HST" ? "HST/STW" : etat.profil.fonction} · contrôle du ${new Date().toLocaleDateString("fr-FR")}`;
    derniere = v;
    const nbE = v.resultats.filter(r => r.statut === "ecart").length, nbV = v.resultats.filter(r => r.statut === "verif").length;
    const genre = nbE ? "regul" : (nbV ? "precisions" : "conforme");
    const bd = $("#bloc-doc"); bd.classList.toggle("conforme", genre === "conforme"); bd.classList.toggle("ecart", genre !== "conforme");
    $("#doc-picto").src = genre === "conforme" ? "img/pieces.svg" : "img/reclamation.svg";
    $("#doc-titre").textContent = "Documents pour l'adhérent";
    const demande = genre === "regul" ? "demande de régularisation" : "demande de précisions";
    $("#doc-aide").innerHTML = genre === "conforme"
      ? "Bulletin conforme. Téléchargez l'analyse à remettre à l'adhérent : rédigée à votre nom, elle présente le travail de vérification (vols rapprochés, lignes recalculées, points de l'accord contrôlés) et le détail de chaque point en annexe."
      : `Téléchargez l'<b>analyse</b> à remettre à l'adhérent (rédigée à votre nom, avec les écarts et la suite à donner), puis la <b>${demande}</b> adressée à la gestion PNC${genre === "regul" ? " : tableau des écarts (attendu, payé, montant)" : ""}, références de l'accord et détail des vérifications en annexe.`;
    $("#pdf-libelle").textContent = "Analyse pour l'adhérent (PDF)";
    $("#courrier-libelle").textContent = genre === "regul" ? "Demande de régularisation (PDF)" : "Demande de précisions (PDF)";
    $("#telecharger-courrier").hidden = genre === "conforme";
    $("#choix-signataire").hidden = genre === "conforme";
    $("#bloc-reclam").hidden = genre === "conforme";
    majSignataire();
    const pl = String((etat.bulletin.meta || {}).payeLe || "").match(/(\d\d)\/(\d\d)\/(\d{4})/);
    $("#delai-reclam").textContent = pl ? ` : pour ce bulletin payé le ${pl[0]}, jusqu'au ${pl[1]}/${pl[2]}/${+pl[3] + 3}` : ` : pour ce bulletin, jusqu'à fin ${nomMois(VP.ymAjoute(ymPaie(), 36))}`;
    $("#msg-pdf").textContent = "";
  }

  let filtreRes = "";
  function appliquerFiltre() {
    const box = $("#resultats"); if (!box) return;
    box.className = filtreRes ? "filtre-" + filtreRes : "";
    $$("#resultats .groupe").forEach(g => {
      const a = (g.dataset.statuts || "").split(" ");
      g.classList.toggle("sans-filtre", !!filtreRes && !a.includes(filtreRes));
      if (filtreRes && a.includes(filtreRes)) g.open = true;
    });
    $$("#filtres .filtre").forEach(b => { const on = (b.dataset.filtre || "") === filtreRes; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  }
  document.addEventListener("click", e => {
    const f = e.target.closest("[data-filtre]"); if (f) { filtreRes = f.dataset.filtre || ""; appliquerFiltre(); }
    const pt = e.target.closest("[data-voir-point]"); if (!pt) return;
    const el = document.getElementById("point-" + pt.dataset.voirPoint); if (!el) return;
    if (filtreRes && !el.classList.contains(filtreRes)) { filtreRes = ""; appliquerFiltre(); }
    const g = el.closest("details"); if (g) g.open = true;
    el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    el.classList.remove("cible"); void el.offsetWidth; el.classList.add("cible");
  });
  window.addEventListener("beforeprint", () => { $$("#resultats details").forEach(d => { d.dataset.avantImpression = d.open ? "1" : ""; d.open = true; }); });
  window.addEventListener("afterprint", () => { $$("#resultats details").forEach(d => { d.open = d.dataset.avantImpression === "1"; }); });

  function messageReclamation(v) {
    const ec = v.resultats.filter(r => r.statut === "ecart"), ve = v.resultats.filter(r => r.statut === "verif");
    if (!ec.length && !ve.length) return "";
    const id = etat.profil.identite || {}, nom = [id.prenom, id.nom].filter(Boolean).join(" ");
    const s = v.synthese, objet = ec.length ? "Demande de régularisation" : "Demande de précisions", ep4 = !!etat.activite.ep4;
    const liste = ec.concat(ve).map(r => `- ${r.titre}${r.impact ? ` (${VP.fmtE(Math.abs(r.impact))})` : ""}`).join("\n");
    const del = delegueCourant();
    if (signataire === "delegue" && del) {
      const resume = ec.length
        ? `${ec.length} écart${ec.length > 1 ? "s" : ""} pour un total de ${VP.fmtE(s.enDefaveur)} en sa défaveur${ve.length ? `, et ${ve.length} point${ve.length > 1 ? "s" : ""} à confirmer` : ""}`
        : `${ve.length} point${ve.length > 1 ? "s" : ""} pour lesquels je vous demande confirmation`;
      const mandat = (del.mandat || "Délégué UNAC").replace(/^./, x => x.toLowerCase());
      return `Objet : ${objet} · bulletin de paie ${deMois(nomMois(ymPaie()))} de ${nom || "l'adhérent"}${id.matricule ? ` (matricule ${id.matricule})` : ""}

Bonjour,

En ma qualité de ${mandat}, j'accompagne ${nom || "l'adhérent"}${id.matricule ? ` (matricule ${id.matricule})` : ""} dans la vérification de son bulletin de paie ${deMois(nomMois(ymPaie()))}. Après rapprochement${ep4 ? ` avec son EP4 ${deMois(nomMois(ymActivite()))}` : ""} et recalcul selon l'accord collectif PNC 2023-2028, je relève ${resume} :
${liste}

Le détail des écarts, les références de l'accord et le détail des vérifications figurent dans le courrier joint, avec son bulletin${ep4 ? " et son EP4" : ""}. Je vous remercie de bien vouloir ${ec.length ? "procéder à la régularisation sur sa prochaine paie" : "me confirmer ces points"}.

Cordialement,
${[del.prenom, del.nom].filter(Boolean).join(" ")}
${[del.mandat || "Délégué UNAC", del.tel].filter(Boolean).join(" · ")}
`;
    }
    const resume = ec.length
      ? `${ec.length} écart${ec.length > 1 ? "s" : ""} pour un total de ${VP.fmtE(s.enDefaveur)} en ma défaveur${ve.length ? `, et ${ve.length} point${ve.length > 1 ? "s" : ""} à confirmer` : ""}`
      : `${ve.length} point${ve.length > 1 ? "s" : ""} pour lesquels je vous demande confirmation`;
    return `Objet : ${objet} · bulletin de paie ${deMois(nomMois(ymPaie()))}

Bonjour,

Après vérification de mon bulletin de paie ${deMois(nomMois(ymPaie()))}${ep4 ? ` au regard de mon EP4 ${deMois(nomMois(ymActivite()))}` : ""}, je relève ${resume} :
${liste}

Le détail des écarts, les références de l'accord collectif PNC 2023-2028 et le détail des vérifications figurent dans le courrier joint, avec mon bulletin${ep4 ? " et mon EP4" : ""}. Je vous remercie de bien vouloir ${ec.length ? "procéder à la régularisation sur ma prochaine paie" : "me confirmer ces points"}.

Cordialement,
${nom}${id.matricule ? `\nMatricule ${id.matricule}` : ""}
`;
  }

  /* ---------- Exemple ---------- */
  function exemple() {
    if ((etat.bulletin.lignes.length || etat.profil.tf) && !confirm("Remplacer la saisie en cours par un exemple fictif ?")) return;
    Object.assign(etat.profil, { moisPaie: "11", anneePaie: "2026", regime: "MC", fonction: "HST", classe: "C2", tempsAlterne: "", tf: "2 150,00", pvei: "18,42", primeFonction: "", moyennePV12: "1 650,00", primeManuelle: false,
      exemple: true, identite: { prenom: "Camille", nom: "MARTIN", matricule: "00000000", base: "CDG" } });
    etat.activite = { mode: "rapide", ep4: null, hcVolR: "68,40", hcVolD: "69,90", nuit: "6h30", vols10: "", joursSol: "1", demiJoursSol: "", reserves: "1", elearning: "", conges: "2", maladie: "", maladieLongue: false, at: "", inaptitude: "", sansSolde: "", joursNonPayesFixe: "", hcvCC: "", rotations: [] };
    etat.bulletin = { lignes: [
      { libelle: "TRAITEMENT FIXE", type: "fixe", nombre: "", taux: "", montant: "2 150,00" },
      { libelle: "PRIMES DE VOL", type: "pv", nombre: "81,43", taux: "18,42", montant: "1 499,94" },
      { libelle: "MAJORATION NUIT", type: "pv", nombre: "3,51", taux: "18,42", montant: "64,65" },
      { libelle: "HEURES SUPPLEMENTAIRES", type: "hs", nombre: "6,90", taux: "40,97", montant: "282,69" },
      { libelle: "INDEMNITE CONGES SGMM", type: "conges", nombre: "2", taux: "126,67", montant: "253,34" },
      { libelle: "INDEMNITES REPAS", type: "ir", nombre: "6", taux: "21,40", montant: "128,40" }
    ], totaux: {}, infos: {}, observations: [], meta: {} };
    initialiserValeurs(); aller(4);
    depot = []; sauverDepot();
    $("#msg-auto").innerHTML = $("#msg-import").innerHTML = `<span style="color:var(--framboise)">Exemple fictif chargé : bulletin de novembre 2026 où les PV d'octobre ont été calculées avec l'ancien coefficient.</span>`;
    majExemple();
  }
  // Bandeau « exemple fictif » ; toute importation réelle quitte l'exemple
  function majExemple() {
    const b = $("#bandeau-exemple"); if (b) b.hidden = !etat.profil.exemple;
  }
  function quitterExemple() {
    if (!etat.profil.exemple) return;
    etat.profil.exemple = false;
    const id = etat.profil.identite || {};
    if (String(id.matricule) === "00000000") etat.profil.identite = {};
    majExemple();
  }


  /* ---------- Contrôle de plusieurs mois ---------- */
  let lot = null;
  // Absence couvrant tout le mois d'activité d'après les observations du bulletin
  function moisSansActivite() {
    const ym = ymActivite(), [y, m] = ym.split("-").map(Number), nbJ = new Date(Date.UTC(y, m, 0)).getUTCDate(), jours = new Set();
    for (const o of etat.bulletin.observations || []) {
      if (!o || !o.du || !o.au || !/MAL|CONG|\bCP\b|ACCIDENT|\bA\.?T\b|INAPT|SANS SOLDE|MATERNIT|PATERNIT|PARENTAL|DISPO|SUSPENSION/i.test(o.libelle || "")) continue;
      for (let d = new Date(o.du + "T00:00:00Z"), f = new Date(o.au + "T00:00:00Z"); d <= f; d.setUTCDate(d.getUTCDate() + 1)) { const j = d.toISOString().slice(0, 10); if (j.startsWith(ym)) jours.add(j); }
    }
    return jours.size >= nbJ;
  }
  function chargerMois(ep, bs, ymP) {
    etat.activite = { mode: "ep4", maladieLongue: false, rotations: [], ep4: null };
    etat.bulletin = { lignes: [], totaux: {}, infos: {}, observations: [], meta: {}, sources: [] };
    if (ep) appliquerEP4(ep);
    [...bs].sort((a, b) => !!(a.meta || {}).complementaire - !!(b.meta || {}).complementaire).forEach(b => appliquerBulletin(b));
    if (!bs.length && ymP) { etat.profil.anneePaie = ymP.slice(0, 4); etat.profil.moisPaie = ymP.slice(5); }
    if (!ep && bs.length && moisSansActivite()) etat.activite.mode = "rapide";   // mois entier d'absence : pas d'EP4
  }
  function rappelsAnciens(L, ymA) {
    const r = { n: 0, total: 0, mois: [] };
    for (const l of L) {
      const m = String(l.code || "").match(/RAP\s*(\d{4})(\d\d)/);
      if (!m || ["cotisation", "pas", "surnet"].includes(l.type)) continue;
      const ym = `${m[1]}-${m[2]}`;
      if (ym >= ymA) continue;
      r.n++; r.total += P(l.montant) || 0; if (!r.mois.includes(ym)) r.mois.push(ym);
    }
    r.total = Math.round(r.total * 100) / 100; r.mois.sort();
    return r;
  }
  function controlerLot(lus, msg, bilan) {
    for (const { r } of lus) if (r.type === "ij" && !r.vide && r.ij.length) ajouterIJ(r);
    const E = {}, B = {};
    for (const { f, r } of lus) {
      if (r.type === "ep4" && r.entete && r.entete.ym) {
        if (E[r.entete.ym]) bilan.push(`<span style="color:var(--muet)">${esc(f.name)} : deuxième EP4 de ${VP.ymLong(r.entete.ym)}, seule la dernière déposée est utilisée.</span>`);
        E[r.entete.ym] = r;
      } else if (r.type === "bulletin") {
        if (!r.lignes.length) { bilan.push(`<span style="color:var(--verif)">${esc(f.name)} : aucune ligne de paie reconnue.</span>`); continue; }
        if (!r.meta || !r.meta.ymPaie) { bilan.push(`<span style="color:var(--verif)">${esc(f.name)} : mois de paie introuvable, bulletin ignoré.</span>`); continue; }
        (B[r.meta.ymPaie] = B[r.meta.ymPaie] || []).push(r);
      } else if (r.type === "scan") bilan.push(`<span style="color:var(--verif)">${esc(f.name)} : PDF image (scan ou photo), illisible. Utilisez le PDF d'origine.</span>`);
    }
    const mois = [...new Set([...Object.keys(B), ...Object.keys(E).map(k => VP.ymAjoute(k, 1))])].sort();
    // Régime (MC/LC) lu sur les EP4 du dépôt : il sert aussi aux mois dont l'EP4 manque
    const regE = Object.keys(E).sort().reverse().map(k => E[k].regime).find(Boolean);
    if (regE) { etat.profil.regime = regE; (etat.profil.detecte = etat.profil.detecte || {}).regime = "EP4"; }
    const sauve = JSON.stringify({ activite: etat.activite, bulletin: etat.bulletin });
    const lignes = [];
    for (const ymP of mois) {
      const ymA = VP.ymAjoute(ymP, -1), ep = E[ymA] || null, bs = B[ymP] || [];
      let v = null, rappels = null, jeu = null, sansActivite = false, partiel = false;
      if (bs.length) {
        chargerMois(ep, bs, ymP);
        rappels = rappelsAnciens(etat.bulletin.lignes, ymA);
        sansActivite = !ep && moisSansActivite();
        if (sansActivite) etat.activite.mode = "rapide";
        if (ep || sansActivite) {
          v = VP.verifier(entrees(), etat.bulletin.lignes, etat.bulletin.totaux, { infos: etat.bulletin.infos, observations: etat.bulletin.observations, cotisations: etat.bulletin.cotisations, fusion: (etat.bulletin.sources || []).length > 1 });
          jeu = jeuDeTest(v);
        } else {
          // EP4 absente : contrôle partiel du bulletin (garanties, arrêts et IJ, fixe, totaux, cotisations, impôt)
          partiel = true;
          v = VP.verifier(entrees(), etat.bulletin.lignes, etat.bulletin.totaux, { infos: etat.bulletin.infos, observations: etat.bulletin.observations, cotisations: etat.bulletin.cotisations, fusion: (etat.bulletin.sources || []).length > 1, partiel: true });
        }
      }
      lignes.push({ ymP, ymA, ep4: ep, bulletins: bs, v, rappels, jeu, sansActivite, partiel });
    }
    const s0 = JSON.parse(sauve); etat.activite = s0.activite; etat.bulletin = s0.bulletin;
    lot = { lignes, le: new Date() };
    const dernier = [...lignes].reverse().find(l => l.v) || [...lignes].reverse().find(l => l.bulletins.length);
    if (dernier) chargerMois(dernier.ep4, dernier.bulletins, dernier.ymP);
    const nbC = lignes.filter(l => l.v).length;
    bilan.unshift(`<span style="color:var(--ok)"><b>${lus.length} documents lus</b> : ${Object.values(B).reduce((n, x) => n + x.length, 0)} bulletin(s) et ${Object.keys(E).length} EP4, soit <b>${nbC} mois contrôlé(s)</b>. Le récapitulatif est juste en dessous${dernier ? ` ; ${nomMois(dernier.ymP)} est chargé dans les étapes suivantes` : ""}.</span>`);
    msg.innerHTML = bilan.join("<br>");
    initialiserValeurs();
    rendreLot();
  }
  function resumeLot() {
    const L = lot ? lot.lignes : [], C = L.filter(l => l.v);
    const s = { mois: C.length, conformes: 0, ecarts: 0, verif: 0, defaveur: 0, faveur: 0, rappels: 0 };
    for (const l of C) {
      const y = l.v.synthese, nE = l.v.resultats.filter(r => r.statut === "ecart").length, nV = l.v.resultats.filter(r => r.statut === "verif").length;
      if (!nE && !nV) s.conformes++;
      s.ecarts += nE; s.verif += nV; s.defaveur += y.enDefaveur || 0; s.faveur += y.enFaveur || 0;
    }
    for (const l of L) if (l.rappels) s.rappels += l.rappels.total;
    return s;
  }
  function rendreLot() {
    majDossier();
    const bloc = $("#bloc-lot");
    if (!lot || !lot.lignes.length) { bloc.hidden = true; return; }
    bloc.hidden = false;
    const s = resumeLot();
    const clsP = s.defaveur > 0 || s.ecarts ? "ecart" : s.verif ? "verif" : "ok";
    const manquants = lot.lignes.filter(l => !l.bulletins.length || (!l.ep4 && !l.sansActivite)).length;
    $("#lot-synthese").innerHTML = `<div class="verdict ${clsP}"><span class="v-ic" aria-hidden="true">${ICONES[clsP]}</span><div class="v-texte">
      <span class="v-titre">${s.defaveur > 0 ? `${VP.fmtE(s.defaveur)} en défaveur de l'adhérent` : s.ecarts ? `${s.ecarts} écart${s.ecarts > 1 ? "s" : ""} sur la période` : s.verif ? `${s.verif} point${s.verif > 1 ? "s" : ""} à vérifier` : "Aucun écart sur la période"}</span>
      <span class="v-sous">${s.conformes} mois conforme${s.conformes > 1 ? "s" : ""} sur ${s.mois} contrôlé${s.mois > 1 ? "s" : ""}${s.ecarts && s.defaveur ? `, ${s.ecarts} écart${s.ecarts > 1 ? "s" : ""}` : ""}${s.verif && (s.ecarts || s.defaveur) ? `, ${s.verif} point${s.verif > 1 ? "s" : ""} à vérifier` : ""}.${manquants ? ` ${manquants} mois incomplet${manquants > 1 ? "s" : ""} : EP4 ou bulletin manquant.` : ""}</span></div></div>`;
    const ijMois = ym => (etat.arrets.ij || []).some(x => x.journalier > 0 && String(x.du).slice(0, 7) <= ym && String(x.au).slice(0, 7) >= ym);
    const tuile = l => {
      const nE = l.v ? l.v.resultats.filter(r => r.statut === "ecart").length : 0, nV = l.v ? l.v.resultats.filter(r => r.statut === "verif").length : 0;
      const [cls, statut] = !l.bulletins.length ? ["muet", "Bulletin manquant"] : !l.v ? ["muet", "EP4 manquante"] : nE ? ["ecart", `${nE} écart${nE > 1 ? "s" : ""}${nV ? `, ${nV} à vérifier` : ""}`] : nV ? ["verif", `${nV} à vérifier`] : ["ok", "Conforme"];
      const act = l.ep4 ? `Activité ${deMois(nomMois(l.ymA))}` : l.sansActivite ? "Aucune activité ce mois-là" : `Sans l'EP4 ${deMois(nomMois(l.ymA))}`;
      const rap = l.rappels && l.rappels.n ? `Rappels ${l.rappels.mois.map(m => nomMois(m)).join(", ")}${Math.abs(l.rappels.total) >= 0.01 ? ` : ${VP.fmtE(l.rappels.total)}` : ", solde nul"}` : "";
      return `<button type="button" class="mois ${cls}" ${l.bulletins.length ? `data-voir="${l.ymP}" aria-label="Ouvrir le contrôle du bulletin ${esc(deMois(nomMois(l.ymP)))}"` : "disabled"}>
        <span class="m-nom">${esc(nomMois(l.ymP).replace(/^./, c => c.toUpperCase()))}<small>${esc(act)}</small></span>
        <span class="m-statut">${esc(statut)}</span>
        ${l.v && l.v.synthese.enDefaveur ? `<span class="m-montant">${VP.fmtE(l.v.synthese.enDefaveur)} en sa défaveur</span>` : ""}
        ${l.partiel ? `<span class="m-note">Bulletin vérifié sans l'EP4</span>` : ""}${rap ? `<span class="m-note">${esc(rap)}</span>` : ""}
        <span class="m-docs"><span class="${l.bulletins.length ? "" : "manque"}">Bulletin${l.bulletins.length > 1 ? " + compl." : ""}</span><span class="${l.ep4 || l.sansActivite ? "" : "manque"}">EP4</span>${ijMois(l.ymA) ? "<span>IJ</span>" : ""}</span>
      </button>`;
    };
    $("#lot-corps").innerHTML = lot.lignes.map(tuile).join("");
    $("#lot-pied").innerHTML = (s.defaveur ? `<span>Total en défaveur de l'adhérent : <b>${VP.fmtE(s.defaveur)}</b></span>` : "") + (s.rappels ? `<span>Rappels d'anciens mois : <b>${VP.fmtE(s.rappels)}</b></span>` : "") +
      `<span class="legende"><span><i style="background:var(--ok)"></i>Conforme</span><span><i style="background:var(--verif)"></i>À vérifier</span><span><i style="background:var(--ecart)"></i>Écart</span><span><i style="background:var(--ligne-forte)"></i>Incomplet</span></span>`;
    const premier = lot.lignes.find(l => l.bulletins.length);
    if (premier) {
      const lim = new Date(Date.UTC(+premier.ymP.slice(0, 4) + 3, +premier.ymP.slice(5) - 1, 1));
      $("#lot-note").innerHTML = `Rappels d'anciens mois : sommes versées sur le bulletin pour une activité antérieure au mois contrôlé (régularisations). Un salaire se réclame pendant <b>3 ans</b> : les éléments du bulletin de ${esc(nomMois(premier.ymP))} restent réclamables jusqu'à fin ${esc(nomMois(lim.toISOString().slice(0, 7)))} environ.`;
    }
  }
  function lierLot() {
    $("#bloc-lot").addEventListener("click", e => {
      const b = e.target.closest("[data-voir]");
      if (b && lot) {
        const l = lot.lignes.find(x => x.ymP === b.dataset.voir);
        if (!l) return;
        chargerMois(l.ep4, l.bulletins, l.ymP);
        initialiserValeurs(); aller(4); return;
      }
      if (e.target.closest("#lot-pdf")) telechargerBilanLot();
      if (e.target.closest("#lot-fermer")) { lot = null; rendreLot(); }
    });
  }
  async function telechargerBilanLot() {
    if (!lot) return;
    const msg = $("#msg-lot");
    msg.textContent = "Préparation du document…";
    try {
      const C = lot.lignes.filter(l => l.bulletins.length), S = resumeLot();
      const periode = C.length ? (C.length > 1 ? `${C[0].ymP}:${C[C.length - 1].ymP}` : C[0].ymP) : ymPaie();
      const ref = refPour(periode);
      const r = await window.RapportPDF.genererBilan({ lignes: lot.lignes, resume: S, identite: etat.profil.identite || {}, nomMois, delegue: delegueCourant(), signataire, ref: suiviPossible() ? ref : "" });
      const ins = noterDossier({ ref, periode, resultat: S.ecarts ? "regul" : S.verif ? "precisions" : "conforme", ecarts: S.ecarts, verif: S.verif, montant: S.defaveur, doc: "bilan" });
      msg.innerHTML = `<span style="color:var(--ok)">${esc(r.nom)} téléchargé.</span>${avertissementSuivi(ins)}`;
    } catch (e) { msg.innerHTML = `<span style="color:var(--ecart)">Création du PDF impossible (${esc(e.message || e)}).</span>`; }
  }


  /* ---------- Données de test anonymisées ---------- */
  // Entrées du contrôle + lignes du bulletin + résultat : de quoi rejouer le contrôle, sans nom ni matricule
  function jeuDeTest(v) {
    const B = etat.bulletin;
    return JSON.parse(JSON.stringify({
      ymPaie: ymPaie(), p: entrees(),
      bulletin: { lignes: B.lignes, totaux: B.totaux, infos: B.infos, observations: B.observations, meta: B.meta },
      resultats: v ? v.resultats.map(r => ({ id: r.id, groupe: r.groupe, statut: r.statut, impact: r.impact || 0, titre: r.titre })) : null
    }));
  }
  function exporterTest() {
    const id = etat.profil.identite || {}, secrets = new Set();
    const ajoute = x => { x = String(x || "").trim(); if (x.length >= 3) [x, x.toUpperCase(), x.toLowerCase(), x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()].forEach(y => secrets.add(y)); };
    [id.nom, id.prenom, id.matricule].forEach(ajoute);
    const mois = lot ? lot.lignes.filter(l => l.jeu).map(l => l.jeu) : (derniere ? [jeuDeTest(derniere)] : []);
    if (!mois.length) return null;
    for (const m of mois) {
      const e = m.p && m.p.ep4;
      if (e && e.entete) { [e.entete.nom, e.entete.prenom, e.entete.matricule].forEach(ajoute); delete e.entete.nom; delete e.entete.prenom; delete e.entete.matricule; }
      if (m.p) delete m.p.identite;
      (m.p && m.p.ij || []).forEach(x => delete x.ref);
    }
    let txt = JSON.stringify({ outil: "Vérif'Paie PNC", regles: VP.REGLES.maj.verifiees, exporte: new Date().toISOString().slice(0, 10), mois }, null, 1);
    for (const x of [...secrets].sort((a, b) => b.length - a.length)) txt = txt.split(x).join("XXX");
    const nom = `verifpaie-test-${mois[0].ymPaie}${mois.length > 1 ? "_" + mois[mois.length - 1].ymPaie : ""}.json`;
    const url = URL.createObjectURL(new Blob([txt], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return nom;
  }

  /* ---------- Arrêts maladie et relevés d'IJ ---------- */
  const NATURES_ARRET = { maladie: "Maladie", at: "Accident du travail / maladie pro." };
  const decale = (iso, j) => { const d = new Date(Date.parse(iso) + j * 864e5); return d.toISOString().slice(0, 10); };
  const nbJours = (du, au) => Math.round((Date.parse(au) - Date.parse(du)) / 864e5) + 1;
  function arretsDesObservations(obs) {
    const A = etat.arrets;
    for (const o of obs) {
      if (!o || !o.du || !o.au) continue;
      const lib = String(o.libelle || "").toUpperCase();
      if (/S\/?\s?CERTIF|SANS CERTIF/.test(lib)) { A.liste = A.liste.filter(a => !(a.source === "bulletin" && a.du >= o.du && a.au <= o.au)); continue; }
      const type = /ACCIDENT|ACC\.? ?TRAV|MALADIE PRO|\bA\.?T\.?\b/.test(lib) ? "at" : /^MAL\.? ?IMP|IMPUTABLE AU SERV/.test(lib) && !/NON IMP/.test(lib) ? "at" : /^MAL(ADIE)?\b/.test(lib) ? "maladie" : null;
      if (!type) continue;
      // Les observations du bulletin priment sur les arrêts déduits d'un relevé d'IJ (dates de début estimées, nature incertaine)
      A.liste = A.liste.filter(a => !(/relev/.test(a.source || "") && a.du <= o.au && a.au >= o.du));
      if (A.liste.some(a => a.du <= o.du && a.au >= o.au && a.type === type)) continue;
      const ex = A.liste.find(a => a.source === "bulletin" && a.du === o.du);
      if (ex) { if (o.au > ex.au) ex.au = o.au; ex.type = type; continue; }   // même début : le bulletin le plus récent fixe la nature (arrêt requalifié en accident du travail)
      A.liste.push({ du: o.du, au: o.au, type, source: "bulletin" });
    }
    A.liste.sort((x, y) => x.du < y.du ? -1 : 1);
  }
  function ajouterIJ(r) {
    const A = etat.arrets, cle = x => [x.du, x.au, x.journalier, x.brut, x.ref || ""].join("|");
    const vus = new Set(A.ij.map(cle));
    let nv = 0;
    for (const x of r.ij) if (!vus.has(cle(x))) { A.ij.push(x); vus.add(cle(x)); nv++; }
    A.ij.sort((x, y) => x.du < y.du ? -1 : 1);
    for (const x of r.ij.filter(x => x.journalier > 0)) {
      const type = x.risque === "at" ? "at" : "maladie";
      if (A.liste.some(a => a.du <= x.du && a.au >= x.au)) continue;
      const proche = A.liste.find(a => a.type === type && a.du <= x.au && decale(a.au, 1) >= x.du);
      if (proche) { if (x.au > proche.au) proche.au = x.au; continue; }
      A.liste.push({ du: type === "at" ? x.du : decale(x.du, -3), au: x.au, type, source: "relevé d'IJ, début estimé" });
    }
    A.liste.sort((x, y) => x.du < y.du ? -1 : 1);
    sauver();
    return nv;
  }
  function rendreArrets() {
    const A = etat.arrets;
    $("#liste-arrets").innerHTML = A.liste.length ? A.liste.map((a, i) => `<tr data-a="${i}">
      <td><input type="date" data-k="du" value="${esc(a.du)}"></td>
      <td><input type="date" data-k="au" value="${esc(a.au)}"></td>
      <td><select data-k="type">${Object.entries(NATURES_ARRET).map(([k, v]) => `<option value="${k}" ${k === a.type ? "selected" : ""}>${v}</option>`).join("")}</select>${a.source ? `<div class="src">${esc(a.source === "bulletin" ? "lu sur le bulletin" : a.source)}</div>` : ""}</td>
      <td class="c">${a.du && a.au && a.au >= a.du ? nbJours(a.du, a.au) : "–"}</td>
      <td><button class="x" data-suppr-arret title="Supprimer l'arrêt">${X}</button></td></tr>`).join("")
      : `<tr><td colspan="5"><div class="vide-arrets">Aucun arrêt saisi pour l'instant.</div></td></tr>`;
    $("#tab-ij").innerHTML = A.ij.length ? `<div class="defile tab-ij-releve"><table class="tab-ep4"><thead><tr><th>Période</th><th>Nature</th><th>Payé le</th><th>Jours</th><th>IJ / jour</th><th>Brut</th><th>CSG + CRDS</th><th>Net</th></tr></thead><tbody>` +
      A.ij.map(x => `<tr><td>${VP.fmtD(x.du)} – ${VP.fmtD(x.au)}</td><td>${esc((x.risque === "at" ? "AT · " : "") + (x.nature || "IJ"))}</td><td>${x.paiement ? VP.fmtD(x.paiement) : "–"}</td><td>${x.jours}</td><td>${VP.fmtE(x.journalier)}</td><td>${VP.fmtE(x.brut)}</td><td>${VP.fmtE((x.csg || 0) + (x.crds || 0))}</td><td>${VP.fmtE(x.net ?? x.brut)}</td></tr>`).join("") +
      `</tbody></table></div><button class="btn fin" id="vider-ij" type="button">Retirer les relevés importés</button>` : "";
    rendreCalculArret();
  }
  function rendreCalculArret() {
    const box = $("#calcul-arret");
    if (!box) return;
    const AR = VP.analyseArrets(entrees());
    if (!AR || !AR.joursArret) { box.innerHTML = etat.arrets.liste.length ? `<p class="aide" style="margin:12px 0 0">Aucun jour d'arrêt en ${nomMois(ymActivite())}, mois d'activité contrôlé.</p>` : ""; return; }
    const R = AR.releve, manque = Math.max(0, AR.joursIndemnisables - R.jours), ijJ = R.jours ? R.journalier : AR.ijJour;
    const brut = ijJ ? R.brut + manque * ijJ : null, net = ijJ ? R.net + manque * VP.ijNetJour(ijJ) : null;
    const sourceIJ = R.jours ? (manque ? "relevé et estimation" : "relevé ameli") : (AR.ijEstime ? "plafond 1,4 Smic" : "50 % du brut ÷ 91,25");
    box.innerHTML = `<div class="calc-arret"><h3>Calcul pour ${nomMois(ymActivite())}</h3><dl>
      <dt>Jours d'arrêt dans le mois</dt><dd>${AR.joursArret}</dd>
      <dt>dont jours de carence (payés par Air France)</dt><dd>${AR.joursCarence}</dd>
      <dt>Jours indemnisés par la Sécurité sociale</dt><dd>${AR.joursIndemnisables}</dd>
      ${ijJ ? `<dt>IJ par jour (${sourceIJ})</dt><dd>${VP.fmtE(ijJ)}</dd><dt>IJ brutes du mois</dt><dd>${VP.fmtE(brut)}</dd><dt>IJ nettes (après CSG 6,2 % et CRDS 0,5 %)</dt><dd>${VP.fmtE(net)}</dd>` : `<dt>IJ par jour</dt><dd>relevé nécessaire</dd>`}
      <dt>Cumul d'arrêt depuis le 1er janvier</dt><dd>${AR.cumul} / ${VP.REGLES.ij.maintienJours} j</dd></dl>
      <p class="note">Air France maintient le salaire pendant l'arrêt (dans la limite de ${VP.REGLES.ij.maintienJours} jours par année civile) et déduit ensuite, en général sur le bulletin suivant, les IJ versées par la Sécurité sociale${brut ? ` : prévoyez une retenue d'environ ${VP.fmtE(brut)}` : ""}.${AR.cumul > VP.REGLES.ij.maintienJours ? " Au-delà de 180 jours, la prévoyance (AXA, gestion Vivinter) prend le relais." : ""}</p></div>`;
  }
  function lierArrets() {
    $("#ajout-arret").addEventListener("click", () => {
      const ym = ymActivite();
      etat.arrets.liste.push({ du: ym + "-01", au: ym + "-01", type: "maladie" });
      rendreArrets(); sauver(); majRecap();
    });
    $("#liste-arrets").addEventListener("change", e => {
      const tr = e.target.closest("tr[data-a]"), k = e.target.dataset.k;
      if (!tr || !k) return;
      const a = etat.arrets.liste[Number(tr.dataset.a)];
      a[k] = e.target.value;
      if (k !== "type" && a.source && a.source !== "bulletin") delete a.source;
      if (a.du && a.au && a.au < a.du) a.au = a.du;
      rendreArrets(); sauver(); majRecap();
    });
    $("#liste-arrets").addEventListener("click", e => {
      const b = e.target.closest("[data-suppr-arret]");
      if (!b) return;
      etat.arrets.liste.splice(Number(b.closest("tr").dataset.a), 1);
      rendreArrets(); sauver(); majRecap();
    });
    $("#brut3").addEventListener("input", e => { etat.arrets.brut3 = e.target.value; sauver(); majRecap(); });
    $("#tab-ij").addEventListener("click", e => {
      if (e.target.id !== "vider-ij") return;
      etat.arrets.ij = [];
      etat.arrets.liste = etat.arrets.liste.filter(a => !/relevé/.test(a.source || ""));
      rendreArrets(); majDocs(); sauver(); majRecap();
    });
    brancherDepot($("#depot-ij"), $("#fichiers-ij"), "#msg-ij");
  }

  /* ---------- Délégués et suivi des dossiers (enregistrés sur cet appareil) ---------- */
  const CLE_DELEGUES = "verifpaie:delegues", CLE_DELEGUE = "verifpaie:delegue", CLE_DOSSIERS = "verifpaie:dossiers", CLE_SIGNATAIRE = "verifpaie:signataire";
  const STATUTS = ["Analyse remise", "Réclamation à envoyer", "Réclamation transmise", "Relance faite", "Régularisé", "Clos"];
  const RESULTATS = { conforme: ["ok", "Conforme"], regul: ["ecart", "Écarts"], precisions: ["verif", "À confirmer"] };
  const lireJSON = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? def; } catch (e) { return def; } };
  const ecrireJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const norm = x => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
  let delegues = lireJSON(CLE_DELEGUES, []), delegueId = lireJSON(CLE_DELEGUE, ""), dossiers = lireJSON(CLE_DOSSIERS, []), signataire = lireJSON(CLE_SIGNATAIRE, "adherent");
  const refsEnAttente = {};
  const idDelegue = d => norm(d.prenom) + "|" + norm(d.nom);
  const nomDe = p => [p && p.prenom, p && p.nom].filter(Boolean).join(" ");
  function delegueCourant() { return delegues.find(d => idDelegue(d) === delegueId) || null; }

  // Tableau collé ou CSV (séparateur tabulation, point-virgule ou virgule ; guillemets gérés)
  function lireTableau(txt) {
    const lignes = String(txt || "").replace(/^﻿/, "").split(/\r?\n/).filter(l => l.trim());
    if (!lignes.length) return [];
    const l0 = lignes[0], n = c => (l0.match(new RegExp(c === "\t" ? "\\t" : c, "g")) || []).length;
    const sep = n("\t") ? "\t" : (n(";") >= n(",") ? ";" : ",");
    return lignes.map(l => {
      const out = []; let cur = "", q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true; else if (ch === sep) { out.push(cur.trim()); cur = ""; } else cur += ch;
      }
      out.push(cur.trim()); return out;
    });
  }
  const csv = lignes => "﻿" + lignes.map(l => l.map(x => { const t = String(x ?? "").replace(/\r?\n/g, " / "); return /[;"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(";")).join("\r\n");
  function telecharger(nom, contenu) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([contenu], { type: "text/csv;charset=utf-8" })); a.download = nom;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* Délégués */
  function separerNom(t) {
    const m = String(t || "").trim().split(/\s+/), maj = m.filter(x => x.length > 1 && x === x.toUpperCase() && /[A-Z]/.test(x));
    if (maj.length && maj.length < m.length) return { prenom: m.filter(x => !maj.includes(x)).join(" "), nom: maj.join(" ") };
    return { prenom: m[0] || "", nom: m.slice(1).join(" ") };
  }
  function importerDelegues(txt) {
    const T = lireTableau(txt);
    if (!T.length) return 0;
    const h = T[0].map(norm), col = re => h.findIndex(x => re.test(x));
    const iP = col(/^pre?nom|^first/), iN = h.findIndex((x, i) => i !== iP && /^nom|^name|^last/.test(x)), iM = col(/mandat|fonction|role|qualite/), iT = col(/tel|portable|mobile|phone/), iE = col(/mail|courriel/);
    const entete = iP >= 0 || iN >= 0 || iT >= 0 || iE >= 0;
    let n = 0;
    for (const r of T.slice(entete ? 1 : 0)) {
      let d;
      if (entete) {
        d = { prenom: iP >= 0 ? r[iP] : "", nom: iN >= 0 ? r[iN] : "", mandat: iM >= 0 ? r[iM] : "", tel: iT >= 0 ? r[iT] : "", email: iE >= 0 ? r[iE] : "" };
        if (!d.prenom && d.nom && /\s/.test(d.nom)) Object.assign(d, separerNom(d.nom));
      } else {
        const reste = r.filter(Boolean);
        d = { email: reste.find(x => /@/.test(x)) || "", tel: reste.find(x => /^[+\d][\d .-]{7,}$/.test(x)) || "" };
        const txts = reste.filter(x => x !== d.email && x !== d.tel);
        const estMandat = x => /d[ée]l[ée]gu|repr[ée]sentant|[ée]lue?\b|secr[ée]taire|tr[ée]sori|pr[ée]sident|unac|\bcse\b|\bds\b|\brs\b/i.test(x);
        const noms = txts.filter(x => !estMandat(x));
        if (noms.length === 1) Object.assign(d, separerNom(noms[0])); else Object.assign(d, { prenom: noms[0] || "", nom: noms.slice(1).join(" ") });
        d.mandat = txts.filter(estMandat).join(" · ");
      }
      if (!d.prenom && !d.nom) continue;
      d.nom = String(d.nom || "").toUpperCase();
      const k = idDelegue(d), ex = delegues.find(x => idDelegue(x) === k);
      if (ex) Object.keys(d).forEach(c => { if (d[c]) ex[c] = d[c]; }); else delegues.push(d);
      n++;
    }
    delegues.sort((a, b) => norm(a.nom + " " + a.prenom).localeCompare(norm(b.nom + " " + b.prenom)));
    ecrireJSON(CLE_DELEGUES, delegues);
    rendreDelegues();
    return n;
  }
  function rendreDelegues() {
    const sel = $("#delegue-choix"), d = delegueCourant();
    sel.innerHTML = delegues.length
      ? `<option value="">Choisir le délégué qui suit le dossier</option>` + delegues.map(x => `<option value="${esc(idDelegue(x))}"${d && idDelegue(d) === idDelegue(x) ? " selected" : ""}>${esc(nomDe(x))}${x.mandat ? ` · ${esc(x.mandat)}` : ""}</option>`).join("")
      : `<option value="">Ajoutez la liste des délégués</option>`;
    sel.classList.toggle("vide", !d);
    $("#del-corps").innerHTML = delegues.length ? delegues.map((x, i) => `<tr><td><b>${esc(x.prenom)}</b> ${esc(x.nom)}</td><td>${esc(x.mandat || "Délégué UNAC")}</td><td>${esc(x.tel || "")}</td><td>${esc(x.email || "")}</td><td><button class="btn fin" type="button" data-suppr-del="${i}">Retirer</button></td></tr>`).join("")
      : `<tr><td colspan="5" style="color:var(--muet)">Aucun délégué pour l'instant : importez la liste de la section ou ajoutez-les un par un.</td></tr>`;
    if (derniere) $("#reclam").value = messageReclamation(derniere);
  }
  function majSignataire() {
    $$("#seg-signataire button").forEach(b => b.classList.toggle("on", b.dataset.v === signataire));
    const d = delegueCourant();
    $("#aide-signataire").textContent = signataire === "delegue"
      ? (d ? `Courrier rédigé et signé par ${nomDe(d)}, pour le compte de l'adhérent.` : "Choisissez d'abord le délégué qui suit le dossier, en haut de l'écran.")
      : `Courrier rédigé au nom de l'adhérent, qui le signe et l'envoie depuis EasyRH${d ? ` ; il mentionne que le dossier est suivi par ${nomDe(d)}` : ""}.`;
    const a = $("#aide-reclam");
    if (a) a.innerHTML = signataire === "delegue" ? "À envoyer à la gestion PNC avec le courrier, le bulletin et l'EP4 de l'adhérent." : "À envoyer par l'adhérent depuis <b>EasyRH › Je contacte mon service gestion</b>, avec le courrier, le bulletin et l'EP4.";
  }

  /* Dossiers */
  const cleAdherent = a => a && String(a.matricule || "").replace(/\D/g, "") ? "m:" + String(a.matricule).replace(/\D/g, "") : "n:" + norm(a && a.prenom) + "|" + norm(a && a.nom);
  const suiviPossible = () => { const a = etat.profil.identite || {}; return !!(String(a.nom || "").trim() || String(a.matricule || "").trim()); };
  function nouvelleRef(ym) {
    const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; let r;
    do r = `UNAC-${ym.slice(2, 4)}${ym.slice(5, 7)}-` + Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join("");
    while (dossiers.some(d => d.ref === r));
    return r;
  }
  function dossierPour(periode, a) { const k = cleAdherent(a); return dossiers.find(d => d.periode === periode && cleAdherent(d.adherent) === k) || null; }
  function refPour(periode) {
    const a = etat.profil.identite || {}, d = dossierPour(periode, a);
    if (d) return d.ref;
    const k = periode + "|" + cleAdherent(a);
    return refsEnAttente[k] || (refsEnAttente[k] = nouvelleRef(periode.slice(-7)));
  }
  function noterDossier({ ref, periode, resultat, ecarts, verif, montant, doc }) {
    if (etat.profil.exemple) return "exemple";
    if (!suiviPossible()) return null;
    const a = etat.profil.identite || {}, del = delegueCourant(), par = nomDe(del), maintenant = new Date().toISOString();
    let d = dossierPour(periode, a);
    if (!d) { d = { ref, cree: maintenant, statut: resultat === "conforme" ? "Analyse remise" : "Réclamation à envoyer", note: "", docs: [], historique: [] }; dossiers.unshift(d); }
    Object.assign(d, { maj: maintenant, delegue: par || d.delegue || "", adherent: { prenom: a.prenom || "", nom: a.nom || "", matricule: a.matricule || "", base: a.base || "" }, periode, resultat, ecarts, verif, montant: Math.round((montant || 0) * 100) / 100 });
    if (!d.docs.includes(doc)) d.docs.push(doc);
    d.historique.push({ le: maintenant, par, quoi: doc });
    ecrireJSON(CLE_DOSSIERS, dossiers);
    rendreSuivi(); majDejaSuivi();
    return d;
  }
  function avertissementSuivi(d) {
    if (d === "exemple") return ` <span style="color:var(--framboise)">Exemple fictif : document marqué comme tel et non inscrit au suivi.</span>`;
    const sansDel = !delegueCourant();
    if (!d) return ` <span style="color:var(--verif)">Non inscrit au suivi : renseignez le nom ou le matricule de l'adhérent.</span>`;
    return ` <span style="color:var(--muet)">Dossier ${esc(d.ref)} mis à jour dans le suivi.</span>${sansDel ? ` <span style="color:var(--verif)">Aucun délégué choisi : le document est signé « Vos délégués UNAC ».</span>` : ""}`;
  }
  const dateFr = iso => iso ? new Date(iso).toLocaleDateString("fr-FR") : "";
  const libPeriode = p => { const [a, b] = String(p || "").split(":"); return b ? `${nomMois(a)} à ${nomMois(b)}` : (a ? nomMois(a) : ""); };
  function rendreSuivi() {
    $("#nb-dossiers").textContent = dossiers.length;
    const q = norm($("#suivi-cherche").value), f = $("#suivi-filtre").value, k = suiviPossible() ? cleAdherent(etat.profil.identite) : null;
    const liste = dossiers.filter(d => (!f || d.statut === f) && (!q || norm([d.ref, d.adherent.prenom, d.adherent.nom, d.adherent.matricule, d.delegue, d.note].join(" ")).includes(q)));
    $("#suivi-corps").innerHTML = liste.length ? liste.map(d => {
      const [cl, lib] = RESULTATS[d.resultat] || ["muet", d.resultat || "-"];
      const i = dossiers.indexOf(d);
      return `<tr class="${k && cleAdherent(d.adherent) === k ? "actif" : ""}">
        <td><span class="ref">${esc(d.ref)}</span><div class="src">créé le ${esc(dateFr(d.cree))}${d.maj && d.maj !== d.cree ? `<br>mis à jour le ${esc(dateFr(d.maj))}` : ""}</div></td>
        <td><b>${esc(d.adherent.prenom)}</b> ${esc(d.adherent.nom)}<div class="src">${d.adherent.matricule ? `Matricule ${esc(d.adherent.matricule)}` : ""}${d.adherent.base ? ` · ${esc(d.adherent.base)}` : ""}</div></td>
        <td>${esc(libPeriode(d.periode))}<div class="src">${esc((d.docs || []).join(", "))}</div></td>
        <td><span class="etiq ${cl}">${esc(lib)}</span>${d.montant ? `<div class="src">${esc(VP.fmtE(d.montant))} en sa défaveur</div>` : ""}</td>
        <td>${esc(d.delegue || "-")}</td>
        <td><select data-statut="${i}">${STATUTS.concat(STATUTS.includes(d.statut) ? [] : [d.statut]).map(s2 => `<option${s2 === d.statut ? " selected" : ""}>${esc(s2)}</option>`).join("")}</select></td>
        <td><input data-note="${i}" value="${esc(d.note || "")}" placeholder="Note de suivi"></td>
        <td><button class="btn fin" type="button" data-suppr-dossier="${i}">Supprimer</button></td></tr>`;
    }).join("") : `<tr><td colspan="8" style="color:var(--muet)">${dossiers.length ? "Aucun dossier ne correspond à la recherche." : "Aucun dossier pour l'instant : chaque analyse, courrier ou bilan téléchargé est inscrit ici."}</td></tr>`;
  }
  function majDejaSuivi() {
    const box = $("#deja-suivi");
    if (!box) return;
    if (!suiviPossible()) { box.hidden = true; return; }
    const k = cleAdherent(etat.profil.identite), L = dossiers.filter(d => cleAdherent(d.adherent) === k).sort((a, b) => String(b.maj).localeCompare(String(a.maj)));
    if (!L.length) { box.hidden = true; return; }
    const d = L[0];
    box.hidden = false;
    box.innerHTML = `<b>Adhérent déjà suivi</b> : ${L.length} dossier${L.length > 1 ? "s" : ""}. Dernier : ${esc(d.ref)}, bulletin${String(d.periode).includes(":") ? "s" : ""} de ${esc(libPeriode(d.periode))}, ${esc(dateFr(d.maj))}${d.delegue ? ` par ${esc(d.delegue)}` : ""} · <b>${esc(d.statut)}</b>${d.note ? ` · ${esc(d.note)}` : ""} <button class="btn fin" type="button" data-voir-suivi>Voir le suivi</button>`;
  }
  function exporterSuivi() {
    const t = [["Référence", "Créé le", "Mis à jour le", "Suivi par", "Prénom", "Nom", "Matricule", "Base", "Période", "Code période", "Résultat", "Écarts", "À confirmer", "Montant en sa défaveur", "Statut", "Note", "Documents"]];
    const dt = iso => iso ? iso.slice(0, 16).replace("T", " ") : "";
    dossiers.forEach(d => t.push([d.ref, dt(d.cree), dt(d.maj), d.delegue, d.adherent.prenom, d.adherent.nom, d.adherent.matricule, d.adherent.base, libPeriode(d.periode), d.periode,
      (RESULTATS[d.resultat] || [, d.resultat])[1], d.ecarts || 0, d.verif || 0, d.montant ? String(d.montant.toFixed(2)).replace(".", ",") : "0", d.statut, d.note || "", (d.docs || []).join(", ")]));
    telecharger(`Suivi-dossiers-paie_${new Date().toISOString().slice(0, 10)}.csv`, csv(t));
  }
  const MOIS_N = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
  function periodeDepuis(code, libelle) {
    const c = String(code || "").match(/\d{4}-\d{2}/g);
    if (c && c.length) return c.slice(0, 2).join(":");
    const m = [...norm(libelle).matchAll(/([a-z]+)\.? (\d{4})/g)].map(x => { const i = MOIS_N.findIndex(n => n.startsWith(x[1].slice(0, 3))); return i >= 0 ? `${x[2]}-${String(i + 1).padStart(2, "0")}` : null; }).filter(Boolean);
    return m.slice(0, 2).join(":");
  }
  function importerSuivi(txt) {
    const T = lireTableau(txt);
    if (T.length < 2) return [0, 0];
    const h = T[0].map(norm), ix = n => h.indexOf(norm(n));
    const g = (r, n) => { const i = ix(n); return i >= 0 ? (r[i] || "") : ""; };
    const iso = x => { const m = String(x || "").match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/) || String(x || "").match(/(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2}))?/); if (!m) return ""; return m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00.000Z` : `${m[3]}-${m[2]}-${m[1]}T${m[4] || "00"}:${m[5] || "00"}:00.000Z`; };
    const resultat = x => { const n = norm(x); return n.startsWith("ecart") ? "regul" : n.startsWith("a confirmer") ? "precisions" : n.startsWith("conforme") ? "conforme" : x; };
    let ajout = 0, maj = 0;
    for (const r of T.slice(1)) {
      const ref = g(r, "Référence").trim();
      if (!/^UNAC-/.test(ref)) continue;
      const d = { ref, cree: iso(g(r, "Créé le")), maj: iso(g(r, "Mis à jour le")), delegue: g(r, "Suivi par"),
        adherent: { prenom: g(r, "Prénom"), nom: g(r, "Nom"), matricule: g(r, "Matricule"), base: g(r, "Base") },
        periode: periodeDepuis(g(r, "Code période"), g(r, "Période")), resultat: resultat(g(r, "Résultat")), ecarts: +g(r, "Écarts") || 0, verif: +g(r, "À confirmer") || 0,
        montant: parseFloat(String(g(r, "Montant en sa défaveur")).replace(/\s/g, "").replace(",", ".")) || 0,
        statut: g(r, "Statut") || "Analyse remise", note: g(r, "Note"), docs: g(r, "Documents").split(/,\s*/).filter(Boolean), historique: [] };
      const ex = dossiers.find(x => x.ref === ref);
      if (!ex) { dossiers.push(d); ajout++; }
      else if (String(d.maj) > String(ex.maj)) { Object.assign(ex, d, { historique: ex.historique || [] }); maj++; }
    }
    dossiers.sort((a, b) => String(b.maj).localeCompare(String(a.maj)));
    ecrireJSON(CLE_DOSSIERS, dossiers);
    rendreSuivi(); majDejaSuivi();
    return [ajout, maj];
  }

  function lierDelegues() {
    if (!["adherent", "delegue"].includes(signataire)) signataire = "adherent";
    $("#suivi-filtre").innerHTML = `<option value="">Tous les statuts</option>` + STATUTS.map(s2 => `<option>${esc(s2)}</option>`).join("");
    rendreDelegues(); rendreSuivi(); majSignataire();
    $("#delegue-choix").addEventListener("change", e => { delegueId = e.target.value; ecrireJSON(CLE_DELEGUE, delegueId); rendreDelegues(); majSignataire(); });
    $("#ouvrir-delegues").addEventListener("click", () => { $("#msg-del").innerHTML = ""; ouvrir($("#fen-delegues")); });
    $("#ouvrir-suivi").addEventListener("click", () => { $("#msg-suivi").innerHTML = ""; rendreSuivi(); ouvrir($("#fen-suivi")); });
    document.addEventListener("click", e => {
      if (!e.target.closest("[data-voir-suivi]")) return;
      const a = etat.profil.identite || {}; $("#suivi-cherche").value = a.matricule || a.nom || ""; rendreSuivi(); ouvrir($("#fen-suivi"));
    });
    $("#seg-signataire").addEventListener("click", e => {
      const b = e.target.closest("button[data-v]"); if (!b) return;
      signataire = b.dataset.v; ecrireJSON(CLE_SIGNATAIRE, signataire); majSignataire();
      if (derniere) $("#reclam").value = messageReclamation(derniere);
    });
    const msgDel = (n, quoi) => { $("#msg-del").innerHTML = n ? `<span style="color:var(--ok)">${n} délégué${n > 1 ? "s" : ""} ${quoi}.</span>` : `<span style="color:var(--verif)">Aucun délégué reconnu : vérifiez les colonnes (prénom, nom, mandat, téléphone, e-mail).</span>`; };
    $("#del-fichier").addEventListener("change", async e => { const f = e.target.files[0]; if (f) msgDel(importerDelegues(await f.text()), "importé(s)"); e.target.value = ""; });
    $("#del-coller-ok").addEventListener("click", () => { msgDel(importerDelegues($("#del-texte").value), "ajouté(s)"); $("#del-texte").value = ""; });
    $("#del-ajouter").addEventListener("click", () => {
      const v = k => $("#del-" + k).value.trim(), d = { prenom: v("prenom"), nom: v("nom").toUpperCase(), mandat: v("mandat"), tel: v("tel"), email: v("email") };
      if (!d.prenom && !d.nom) { $("#msg-del").innerHTML = `<span style="color:var(--ecart)">Indiquez au moins le prénom et le nom.</span>`; return; }
      const ex = delegues.find(x => idDelegue(x) === idDelegue(d));
      if (ex) Object.assign(ex, d); else delegues.push(d);
      delegues.sort((a, b) => norm(a.nom + " " + a.prenom).localeCompare(norm(b.nom + " " + b.prenom)));
      if (!delegueCourant()) { delegueId = idDelegue(d); ecrireJSON(CLE_DELEGUE, delegueId); }
      ecrireJSON(CLE_DELEGUES, delegues); rendreDelegues(); majSignataire();
      ["prenom", "nom", "mandat", "tel", "email"].forEach(k => $("#del-" + k).value = "");
      $("#msg-del").innerHTML = `<span style="color:var(--ok)">${esc(nomDe(d))} ajouté(e).</span>`;
    });
    $("#del-corps").addEventListener("click", e => {
      const b = e.target.closest("[data-suppr-del]"); if (!b) return;
      const d = delegues[+b.dataset.supprDel]; if (!d || !confirm(`Retirer ${nomDe(d)} de la liste ?`)) return;
      delegues.splice(+b.dataset.supprDel, 1); ecrireJSON(CLE_DELEGUES, delegues); rendreDelegues(); majSignataire();
    });
    $("#del-modele").addEventListener("click", () => telecharger("Modele-liste-delegues.csv", csv([["Prénom", "Nom", "Mandat", "Téléphone", "E-mail"], ["Camille", "MARTIN", "Délégué UNAC", "06 00 00 00 00", "camille.martin@exemple.fr"]])));
    $("#suivi-cherche").addEventListener("input", rendreSuivi);
    $("#suivi-filtre").addEventListener("change", rendreSuivi);
    $("#suivi-export").addEventListener("click", () => { if (!dossiers.length) { $("#msg-suivi").innerHTML = `<span style="color:var(--verif)">Aucun dossier à exporter.</span>`; return; } exporterSuivi(); $("#msg-suivi").innerHTML = `<span style="color:var(--ok)">Registre exporté (${dossiers.length} dossier${dossiers.length > 1 ? "s" : ""}).</span>`; });
    $("#suivi-fichier").addEventListener("change", async e => {
      const f = e.target.files[0]; if (!f) return;
      const [a, m] = importerSuivi(await f.text());
      $("#msg-suivi").innerHTML = a || m ? `<span style="color:var(--ok)">${a} dossier(s) ajouté(s), ${m} mis à jour.</span>` : `<span style="color:var(--verif)">Aucun dossier nouveau ou plus récent dans ce fichier.</span>`;
      e.target.value = "";
    });
    $("#suivi-corps").addEventListener("change", e => {
      const s1 = e.target.closest("[data-statut]"), n1 = e.target.closest("[data-note]");
      const d = dossiers[+(s1 ? s1.dataset.statut : n1 ? n1.dataset.note : -1)]; if (!d) return;
      const quand = new Date().toISOString(), par = nomDe(delegueCourant());
      if (s1) { d.statut = s1.value; (d.historique = d.historique || []).push({ le: quand, par, quoi: "statut : " + s1.value }); }
      if (n1) d.note = n1.value;
      d.maj = quand; if (par) d.delegue = d.delegue || par;
      ecrireJSON(CLE_DOSSIERS, dossiers); majDejaSuivi();
    });
    $("#suivi-corps").addEventListener("click", e => {
      const b = e.target.closest("[data-suppr-dossier]"); if (!b) return;
      const d = dossiers[+b.dataset.supprDossier]; if (!d || !confirm(`Supprimer le dossier ${d.ref} (${nomDe(d.adherent)}) du suivi ?`)) return;
      dossiers.splice(+b.dataset.supprDossier, 1); ecrireJSON(CLE_DOSSIERS, dossiers); rendreSuivi(); majDejaSuivi();
    });
  }

  /* ---------- Divers ---------- */
  function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  function initialiserValeurs() {
    CHAMPS_PROFIL.forEach(id => $("#" + id).value = etat.profil[id] ?? "");
    CHAMPS_ACTIVITE.forEach(id => $("#" + id).value = etat.activite[id] ?? "");
    $("#maladieLongue").checked = !!etat.activite.maladieLongue;
    ["brut", "cotisations", "netAvantImpot", "netPaye"].forEach(k => $("#t-" + k).value = fr(etat.bulletin.totaux[k]));
    ["prenom", "nom", "matricule", "base"].forEach(k => $("#id-" + k).value = (etat.profil.identite || {})[k] || "");
    $("#brut3").value = etat.arrets.brut3 || "";
    majProfilUI(); rendreRotations(); rendreEP4(); rendreLignes(); rendreArrets(); majRecap(); sauver(); majDejaSuivi(); majExemple();
  }

  let derniere = null;
  ["prenom", "nom", "matricule", "base"].forEach(k => {
    const el = $("#id-" + k);
    el.addEventListener("input", () => { (etat.profil.identite = etat.profil.identite || {})[k] = el.value; sauver(); if (derniere) $("#reclam").value = messageReclamation(derniere); majDejaSuivi(); });
  });
  async function telechargerDocument(type) {
    if (!derniere) return;
    const b = $(type === "courrier" ? "#telecharger-courrier" : "#telecharger-pdf"), msg = $("#msg-pdf");
    b.disabled = true; msg.textContent = "Préparation du document…";
    try {
      const m = etat.bulletin.meta || {}, avecEP4 = etat.activite.mode === "ep4" && !!etat.activite.ep4, v = derniere, S = v.synthese;
      const nE = v.resultats.filter(r => r.statut === "ecart").length, nV = v.resultats.filter(r => r.statut === "verif").length;
      const ref = refPour(ymPaie());
      const r = await window.RapportPDF.generer({ type, verification: v, ymPaie: ymPaie(), ymActivite: ymActivite(), identite: etat.profil.identite || {},
        emploi: m.emploi || (etat.profil.fonction === "HST" ? "Hôtesse / steward" : etat.profil.fonction), echelon: m.echelon, payeLe: m.payeLe, avecEP4, ep4: etat.activite.ep4,
        avecIJ: etat.arrets.ij.length > 0 && v.resultats.some(x => x.groupe === "Arrêt maladie"), nbLignes: etat.bulletin.lignes.length,
        delegue: delegueCourant(), signataire, ref: suiviPossible() && !etat.profil.exemple ? ref : "", exemple: !!etat.profil.exemple });
      const ins = noterDossier({ ref, periode: ymPaie(), resultat: nE ? "regul" : nV ? "precisions" : "conforme", ecarts: nE, verif: nV, montant: S.enDefaveur || 0, doc: r.type === "courrier" ? "courrier" : "analyse" });
      msg.innerHTML = `<span style="color:var(--ok)">${esc(r.nom)} téléchargé.</span>${avertissementSuivi(ins)}`;
    } catch (e) { msg.innerHTML = `<span style="color:var(--ecart)">Création du PDF impossible (${esc(e.message || e)}).</span>`; }
    b.disabled = false;
  }
  $("#telecharger-pdf").addEventListener("click", () => telechargerDocument("analyse"));
  $("#telecharger-courrier").addEventListener("click", () => telechargerDocument("courrier"));
  $("#exemple").addEventListener("click", exemple);
  $("#imprimer").addEventListener("click", () => window.print());
  $("#copier").addEventListener("click", async () => {
    const t = $("#reclam"); try { await navigator.clipboard.writeText(t.value); } catch (e) { t.select(); document.execCommand("copy"); }
    const b = $("#copier"); b.textContent = "Message copié"; setTimeout(() => b.textContent = "Copier le message", 1800);
  });
  $("#nouvel-adherent").addEventListener("click", () => {
    if (!confirm("Commencer le dossier d'un autre adhérent ? La saisie en cours (identité, profil, activité, bulletin, arrêts) est effacée. La liste des délégués et le suivi des dossiers sont conservés.")) return;
    reinitialiser();
  });
  $("#quitter-exemple").addEventListener("click", reinitialiser);
  function reinitialiser() {
    const garde = { moisPaie: etat.profil.moisPaie, anneePaie: etat.profil.anneePaie };
    etat.profil = Object.assign({ regime: "MC", fonction: "HST", classe: "C2", tempsAlterne: "", tf: "", pvei: "", primeFonction: "", moyennePV12: "", primeManuelle: false, identite: {} }, garde);
    etat.activite = { mode: "rapide", maladieLongue: false, rotations: [], ep4: null };
    etat.bulletin = { lignes: [], totaux: {}, infos: {}, observations: [], meta: {}, sources: [] };
    etat.arrets = { liste: [], ij: [], brut3: "" };
    depot = []; sauverDepot();
    lot = null; derniere = null; rendreLot();
    ["#msg-import", "#msg-auto", "#msg-pdf", "#msg-lot"].forEach(k => { const el = $(k); if (el) el.innerHTML = ""; });
    initialiserValeurs(); majDocs(); majExemple(); aller(1);
  }
  $("#nouveau").addEventListener("click", () => {
    if (!confirm("Effacer l'activité et le bulletin saisis pour contrôler un autre mois ? Le profil est conservé.")) return;
    depot = []; sauverDepot(); lot = null; rendreLot();
    etat.activite = { mode: etat.activite.mode, maladieLongue: false, rotations: [], ep4: null };
    etat.bulletin = { lignes: [], totaux: {}, infos: {}, observations: [], meta: {}, sources: [] };
    $("#msg-import").innerHTML = ""; $("#msg-auto").innerHTML = "";
    initialiserValeurs(); aller(1);
  });

  /* ---------- Phase de test : fenêtre d'accueil et retour d'expérience ---------- */
  // Destination des retours : un formulaire en ligne (prioritaire) ou une adresse e-mail. Vides : texte copié ou partagé.
  const RETOUR = { formulaire: "", email: "" };
  const ouvrir = d => { if (d && !d.open) { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); } };
  function texteAvis() {
    const f = $("#form-avis"), v = k => String((f.elements[k] && f.elements[k].value) || "").trim();
    const S = derniere ? derniere.synthese || {} : null;
    const nav = navigator.userAgent || "", appareil = /iPhone|iPad|Android|Mobile/i.test(nav) ? "mobile" : "ordinateur";
    const navig = /Edg\//.test(nav) ? "Edge" : /Chrome\//.test(nav) ? "Chrome" : /Safari\//.test(nav) ? "Safari" : /Firefox\//.test(nav) ? "Firefox" : "autre";
    const lignes = [
      "Retour d'expérience Vérif'Paie PNC (version de test)", "",
      `Utilité : ${v("utile") || "non précisé"}`,
      `Contrôle juste : ${v("juste") || "non précisé"}`,
      `Prise en main : ${v("facile") || "non précisé"}`, "",
      "Ce qui m'a gêné ou semblé faux :", v("probleme") || "(rien à signaler)", "",
      "Ce que j'aimerais trouver dans l'outil :", v("idee") || "(rien à signaler)"
    ];
    if (v("contact")) lignes.push("", `Me recontacter : ${v("contact")}`);
    lignes.push("", "Contexte (ajouté automatiquement)");
    if (derniere) {
      lignes.push(`Bulletin contrôlé : ${nomMois(ymPaie())} (activité ${nomMois(ymActivite())})`);
      lignes.push(`Profil : ${etat.profil.regime || "?"} · ${etat.profil.fonction || "?"} · saisie ${etat.activite.mode === "ep4" && etat.activite.ep4 ? "par import de l'EP4" : etat.activite.mode === "detail" ? "détaillée" : "rapide"}`);
      lignes.push(`Bilan : ${S.ok || 0} conforme(s), ${S.ecart || 0} écart(s), ${S.verif || 0} à vérifier`);
      const pb = derniere.resultats.filter(r => r.statut === "ecart" || r.statut === "verif").map(r => `- ${r.statut === "ecart" ? "Écart" : "À vérifier"} : ${r.titre}`);
      if (pb.length) lignes.push(...pb.slice(0, 12));
    } else lignes.push("Aucun contrôle terminé sur cet appareil.");
    lignes.push(`Appareil : ${appareil}, ${navig}`);
    return lignes.join("\n").replace(/\d[\d\s  ]*,\d\d\s*€/g, "… €");   // aucun montant transmis
  }
  function avisRempli() {
    const f = $("#form-avis");
    return ["utile", "juste", "facile"].some(k => f.elements[k] && f.elements[k].value) || ["probleme", "idee"].some(k => String(f.elements[k].value || "").trim());
  }
  async function copierTexte(t) {
    try { await navigator.clipboard.writeText(t); return true; }
    catch (e) { const z = document.createElement("textarea"); z.value = t; document.body.appendChild(z); z.select(); const ok = document.execCommand("copy"); z.remove(); return ok; }
  }
  function lierRetour() {
    const fTest = $("#fen-test"), fAvis = $("#fen-avis"), msg = $("#msg-avis");
    $("#test-ok").addEventListener("click", () => fTest.close());
    document.addEventListener("click", e => { if (!e.target.closest("[data-lexique]")) return; e.preventDefault(); ouvrir($("#fen-lexique")); });
    const mr = $("#maj-regles"); if (mr) mr.textContent = `Règles vérifiées le ${VP.fmtD(VP.REGLES.maj.verifiees)}`;
    document.addEventListener("click", e => {
      if (!e.target.closest("[data-avis]")) return;
      if (fTest.open) fTest.close();
      msg.innerHTML = ""; ouvrir(fAvis);
    });
    const partage = !!navigator.share;
    $("#avis-partager").hidden = !partage;
    $("#avis-envoyer").textContent = RETOUR.formulaire ? "Ouvrir le formulaire" : RETOUR.email ? "Envoyer par e-mail" : (partage ? "Envoyer mon retour" : "Copier mon retour");
    $("#avis-copier").hidden = !RETOUR.formulaire && !RETOUR.email && !partage;   // évite deux boutons « Copier »
    $("#avis-donnees").addEventListener("click", () => {
      const nom = exporterTest();
      $("#msg-donnees").innerHTML = nom ? `<span style="color:var(--ok)">${esc(nom)} téléchargé : joignez-le à votre retour.</span>` : `<span style="color:var(--verif)">Lancez d'abord un contrôle (EP4 et bulletin).</span>`;
    });
    $("#avis-copier").addEventListener("click", async () => {
      if (!avisRempli()) { msg.innerHTML = `<span style="color:var(--ecart)">Répondez au moins à une question.</span>`; return; }
      msg.innerHTML = (await copierTexte(texteAvis())) ? `<span style="color:var(--ok)">Retour copié : collez-le dans un message au référent de l'outil.</span>` : `<span style="color:var(--ecart)">Copie impossible sur cet appareil.</span>`;
    });
    $("#avis-partager").addEventListener("click", async () => {
      if (!avisRempli()) { msg.innerHTML = `<span style="color:var(--ecart)">Répondez au moins à une question.</span>`; return; }
      try { await navigator.share({ title: "Retour d'expérience Vérif'Paie PNC", text: texteAvis() }); msg.innerHTML = `<span style="color:var(--ok)">Merci pour votre retour !</span>`; } catch (e) { }
    });
    $("#avis-envoyer").addEventListener("click", async () => {
      if (!avisRempli()) { msg.innerHTML = `<span style="color:var(--ecart)">Répondez au moins à une question.</span>`; return; }
      const t = texteAvis();
      if (RETOUR.formulaire) { await copierTexte(t); window.open(RETOUR.formulaire, "_blank", "noopener"); msg.innerHTML = `<span style="color:var(--ok)">Votre retour est copié : collez-le dans le formulaire.</span>`; return; }
      if (RETOUR.email) { location.href = `mailto:${RETOUR.email}?subject=${encodeURIComponent("Retour d'expérience Vérif'Paie PNC")}&body=${encodeURIComponent(t)}`; msg.innerHTML = `<span style="color:var(--ok)">Merci pour votre retour !</span>`; return; }
      if (navigator.share) { try { await navigator.share({ title: "Retour d'expérience Vérif'Paie PNC", text: t }); msg.innerHTML = `<span style="color:var(--ok)">Merci pour votre retour !</span>`; } catch (e) { } return; }
      msg.innerHTML = (await copierTexte(t)) ? `<span style="color:var(--ok)">Retour copié : collez-le dans un message au référent de l'outil.</span>` : `<span style="color:var(--ecart)">Copie impossible sur cet appareil.</span>`;
    });
  }

  remplirSelects(); charger(); lierDelegues(); lierChamps(); lierRotations(); lierBulletin(); lierArrets(); lierRetour(); lierLot(); lierDepot(); lierMenu(); initialiserValeurs();
  { const pp = $("#panneau-profil"); if (pp && !depot.length && !etat.bulletin.lignes.length && !etat.activite.ep4) pp.open = true; }
  ouvrir($("#fen-test"));
})();
