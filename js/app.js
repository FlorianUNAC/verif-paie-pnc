/* Vérif'Paie PNC · interface */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const VP = window.VP, P = VP.parseNombre;
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const TYPES = {
    fixe: "Traitement fixe", fonction: "Prime de fonction CC/CCP", pv: "Primes de vol (PV, nuit, garantie…)",
    hs: "Heures supplémentaires", conges: "Congés (SGMM)", maladie: "Maladie / IJSS", ir: "Indemnités repas",
    prime: "Autre prime (PUA, PFA, 1er mai…)", regul: "Régularisation / rappel / avance", autre: "Autre gain",
    nonsoumis: "Indemnité non soumise (hors brut)", cotisation: "Cotisation salariale", pas: "Impôt à la source"
  };
  const LIB_DEFAUT = { fixe: "Traitement fixe", pv: "Primes de vol", hs: "Heures supplémentaires", fonction: "Prime de fonction", autre: "" };
  const CLE_PROFIL = "verifpaie:profil", CLE_MOIS = "verifpaie:mois";
  const ICONES = { ok: "✓", ecart: "!", verif: "?", info: "i" };
  const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  const CHAMPS_PROFIL = ["moisPaie", "anneePaie", "classe", "tempsAlterne", "tf", "pvei", "primeFonction", "moyennePV12"];
  const CHAMPS_ACTIVITE = ["hcVolR", "hcVolD", "nuit", "vols10", "joursSol", "demiJoursSol", "reserves", "elearning", "conges", "maladie", "at", "inaptitude", "sansSolde", "joursNonPayesFixe", "hcvCC"];

  const auj = new Date();
  const etat = {
    profil: { moisPaie: String(auj.getMonth() + 1).padStart(2, "0"), anneePaie: String(auj.getFullYear()), regime: "MC", fonction: "HST", classe: "C2", tempsAlterne: "", tf: "", pvei: "", primeFonction: "", moyennePV12: "", primeManuelle: false },
    activite: { mode: "rapide", maladieLongue: false, rotations: [] },
    bulletin: { lignes: [], totaux: {} },
    memo: true
  };

  /* ---------- Mémorisation ---------- */
  function charger() {
    try {
      const p = JSON.parse(localStorage.getItem(CLE_PROFIL) || "null");
      if (p) { Object.assign(etat.profil, p.profil || {}); etat.memo = p.memo !== false; }
      const m = JSON.parse(localStorage.getItem(CLE_MOIS) || "null");
      if (m) { Object.assign(etat.activite, m.activite || {}); Object.assign(etat.bulletin, m.bulletin || {}); }
    } catch (e) { }
  }
  let minuteur = null;
  function sauver() {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      try {
        if (!etat.memo) { localStorage.removeItem(CLE_PROFIL); localStorage.removeItem(CLE_MOIS); return; }
        localStorage.setItem(CLE_PROFIL, JSON.stringify({ profil: etat.profil, memo: true }));
        localStorage.setItem(CLE_MOIS, JSON.stringify({ activite: etat.activite, bulletin: etat.bulletin }));
      } catch (e) { }
    }, 250);
  }

  /* ---------- Dates ---------- */
  const ymPaie = () => `${etat.profil.anneePaie}-${etat.profil.moisPaie}`;
  const ymActivite = () => VP.ymAjoute(ymPaie(), -1);
  const nomMois = ym => { const [y, m] = ym.split("-"); return `${MOIS[Number(m) - 1]} ${y}`; };

  function entrees() {
    const pr = etat.profil, ac = etat.activite;
    return {
      regime: pr.regime, fonction: pr.fonction, classe: pr.classe, tempsAlterne: pr.tempsAlterne,
      ymPaie: ymPaie(), ymActivite: ymActivite(),
      tf: P(pr.tf) || 0, pvei: P(pr.pvei) || 0, primeFonction: pr.primeFonction, moyennePV12: P(pr.moyennePV12) || 0,
      mode: ac.mode, hcVolR: ac.hcVolR, hcVolD: ac.hcVolD, nuit: ac.nuit,
      vols10: String(ac.vols10 || "").split(/[;\n]+/).map(s => s.trim()).filter(Boolean),
      joursSol: ac.joursSol, demiJoursSol: ac.demiJoursSol, reserves: ac.reserves, elearning: ac.elearning,
      absences: { conges: ac.conges, maladie: ac.maladie, maladieLongue: ac.maladieLongue, at: ac.at, inaptitude: ac.inaptitude, sansSolde: ac.sansSolde },
      joursNonPayesFixe: ac.joursNonPayesFixe, hcvCC: pr.fonction === "HST" ? ac.hcvCC : 0,
      rotations: ac.rotations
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
    $("#aide-prime").textContent = ref !== null ? `Barème au 1er octobre 2026 : ${VP.fmtE(ref)}.` : "Montant de la ligne prime de fonction de votre bulletin.";
    const coef = VP.coefPVHC(pr.regime, ymActivite());
    $("#note-mois").innerHTML = `Vous contrôlez les éléments fixes de <b>${nomMois(ymPaie())}</b> et les primes de vol et heures sup de l'activité de <b>${nomMois(ymActivite())}</b>. Coefficient applicable : <b>1 HC = ${VP.fmtC(coef)} PV</b> (${pr.regime === "MC" ? "moyen" : "long"}-courrier).`;
    $("#titre-activite").textContent = "activité de " + nomMois(ymActivite());
    $("#titre-paie").textContent = "paie de " + nomMois(ymPaie());
    $("#aide-nuit").textContent = pr.regime === "MC" ? "MC : de 21 h à 9 h (heure de base). Majorées de 50 %." : "LC : de 18 h à 6 h (heure de l'escale de départ). Majorées de 50 %.";
    $("#mode-rapide").hidden = etat.activite.mode !== "rapide";
    $("#mode-detail").hidden = etat.activite.mode !== "detail";
  }

  function lierChamps() {
    CHAMPS_PROFIL.forEach(id => {
      const el = $("#" + id); el.value = etat.profil[id] ?? "";
      el.addEventListener("input", () => {
        etat.profil[id] = el.value;
        if (id === "primeFonction") etat.profil.primeManuelle = el.value !== "";
        if (["moisPaie", "anneePaie", "classe"].includes(id)) { if (id !== "primeFonction") etat.profil.primeManuelle = false; majProfilUI(); }
        sauver(); majRecap();
      });
    });
    CHAMPS_ACTIVITE.forEach(id => {
      const el = $("#" + id); el.value = etat.activite[id] ?? "";
      el.addEventListener("input", () => { etat.activite[id] = el.value; sauver(); majRecap(); });
    });
    const ml = $("#maladieLongue"); ml.checked = !!etat.activite.maladieLongue;
    ml.addEventListener("change", () => { etat.activite.maladieLongue = ml.checked; sauver(); majRecap(); });
    ["brut", "netAvantImpot", "netPaye"].forEach(k => {
      const el = $("#t-" + k); el.value = etat.bulletin.totaux[k] ?? "";
      el.addEventListener("input", () => { etat.bulletin.totaux[k] = el.value; sauver(); });
    });
    $$(".seg[data-champ]").forEach(seg => seg.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      const k = seg.dataset.champ;
      if (k === "mode") { etat.activite.mode = b.dataset.v; if (b.dataset.v === "detail" && !etat.activite.rotations.length) ajouterRotation(); }
      else { etat.profil[k] = b.dataset.v; if (k !== "mode") etat.profil.primeManuelle = false; }
      majProfilUI(); rendreRotations(); sauver(); majRecap();
    }));
    const memo = $("#memo"); memo.checked = etat.memo;
    memo.addEventListener("change", () => { etat.memo = memo.checked; sauver(); });
    $("#effacer").addEventListener("click", () => {
      if (!confirm("Effacer le profil et les saisies enregistrés sur cet appareil ?")) return;
      try { localStorage.removeItem(CLE_PROFIL); localStorage.removeItem(CLE_MOIS); } catch (e) { }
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
    const A = VP.calculAttendu(entrees());
    const pv = A.pvei > 0;
    $("#recap").innerHTML = `
      <h3>Ce qui est dû</h3><div class="sous">Activité de ${nomMois(ymActivite())} · ${A.regime}</div>
      <dl>
        <dt>HC rémunérées</dt><dd>${VP.fmtH(A.hcR)}</dd>
        <dt>× coefficient</dt><dd>${VP.fmtC(A.coef)}</dd>
        <dt>PV heures créditées</dt><dd>${VP.fmtPV(A.pvHC)}</dd>
        ${A.pvNuit ? `<dt>PV de nuit</dt><dd>${VP.fmtPV(A.pvNuit)}</dd>` : ""}
        ${A.pv10 ? `<dt>PV vols &gt; 10 h</dt><dd>${VP.fmtPV(A.pv10)}</dd>` : ""}
        ${A.pvMaladie ? `<dt>PV maladie</dt><dd>${VP.fmtPV(A.pvMaladie)}</dd>` : ""}
        <dt>Minimum garanti</dt><dd>${VP.fmtPV(A.mg)} PV</dd>
        <div class="gros"><span>PV dues</span><b>${VP.fmtPV(A.pvDues)}</b></div>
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
    if (!etat.bulletin.lignes.length) { tb.innerHTML = `<tr><td colspan="6"><div class="vide">Aucune ligne. Importez votre PDF ou ajoutez les lignes avec les boutons ci-dessous.</div></td></tr>`; return; }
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
    $("#vider").addEventListener("click", () => { if (etat.bulletin.lignes.length && !confirm("Supprimer toutes les lignes du tableau ?")) return; etat.bulletin.lignes = []; rendreLignes(); sauver(); });

    const depot = $("#depot"), fichier = $("#fichier");
    ["dragenter", "dragover"].forEach(ev => depot.addEventListener(ev, e => { e.preventDefault(); depot.classList.add("survol"); }));
    ["dragleave", "drop"].forEach(ev => depot.addEventListener(ev, e => { e.preventDefault(); depot.classList.remove("survol"); }));
    depot.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) importer(f); });
    fichier.addEventListener("change", () => { if (fichier.files[0]) importer(fichier.files[0]); fichier.value = ""; });
  }

  async function importer(f) {
    const msg = $("#msg-import");
    msg.innerHTML = "Lecture du bulletin…";
    try {
      const r = await window.ImportPDF.lirePDF(f);
      if (r.scanne || !r.lignes.length) {
        msg.innerHTML = `<span style="color:var(--verif)">Aucune ligne lisible : ce PDF est sans doute une image (scan ou photo). Saisissez les lignes à la main.</span>`;
        return;
      }
      etat.bulletin.lignes = r.lignes.map(({ libelle, type, nombre, taux, montant }) => ({ libelle, type, nombre, taux, montant }));
      Object.entries(r.totaux).forEach(([k, v]) => { etat.bulletin.totaux[k] = v; const el = $("#t-" + k); if (el) el.value = v; });
      rendreLignes(); sauver();
      const pv = r.lignes.filter(l => l.type === "pv").length;
      msg.innerHTML = `<span style="color:var(--ok)"><b>${r.lignes.length} lignes importées</b>${pv ? `, dont ${pv} de primes de vol` : ""}.</span> Contrôlez la <b>nature</b> de chaque ligne et supprimez celles qui ne concernent pas ce mois.`;
    } catch (e) {
      msg.innerHTML = `<span style="color:var(--ecart)">Lecture impossible (${esc(e.message || e)}). Saisissez les lignes à la main.</span>`;
    }
  }

  /* ---------- Résultats ---------- */
  function majResultats() {
    const v = VP.verifier(entrees(), etat.bulletin.lignes, etat.bulletin.totaux);
    const s = v.synthese, A = v.attendu;
    const manque = s.enDefaveur > 0;
    $("#synthese").innerHTML = `
      <div class="tuile principale"><img src="img/${manque ? "reclamation" : "pieces"}.png" alt=""><div>
        <span>${manque ? "Écart estimé en votre défaveur" : (s.enFaveur ? "Écart estimé en votre faveur" : (s.ecarts ? "Points à signaler" : "Résultat du contrôle"))}</span>
        <b>${manque ? VP.fmtE(s.enDefaveur) : (s.enFaveur ? VP.fmtE(s.enFaveur) : (s.ecarts ? s.ecarts + " écart(s)" : "Aucun écart"))}</b>
        ${manque && s.enFaveur ? `<span>et ${VP.fmtE(s.enFaveur)} en votre faveur</span>` : ""}</div></div>
      <div class="tuile ok"><b>${s.ok}</b><span>point(s) conforme(s)</span></div>
      <div class="tuile ecart"><b>${s.ecarts}</b><span>écart(s)</span></div>
      <div class="tuile verif"><b>${s.verif}</b><span>à vérifier</span></div>`;

    const ordre = ["Primes de vol", "Heures supplémentaires", "Éléments fixes", "Absences", "Calcul des lignes", "Totaux", "À savoir"];
    const groupes = ordre.map(g => [g, v.resultats.filter(r => r.groupe === g)]).filter(([, l]) => l.length);
    $("#resultats").innerHTML = groupes.length ? groupes.map(([g, l]) => `<div class="groupe-res">${g}</div>` + l.map(r => `
      <div class="res ${r.statut}"><span class="ic">${ICONES[r.statut]}</span>
        <div><h4>${esc(r.titre)}</h4>${r.detail ? `<p>${esc(r.detail)}</p>` : ""}</div>
        ${r.statut === "ecart" && r.impact ? `<span class="imp">${r.impact > 0 ? "+" : "−"}${VP.fmtE(Math.abs(r.impact))}${r.estime ? `<span class="est">estimation</span>` : ""}</span>` : ""}
      </div>`).join("")).join("")
      : `<div class="carte vide">Renseignez votre profil, votre activité et votre bulletin pour lancer le contrôle.</div>`;

    $("#reclam").value = messageReclamation(v);
    $("#imp-sous").textContent = `Bulletin de ${nomMois(ymPaie())} · activité de ${nomMois(ymActivite())} · ${A.regime} · ${etat.profil.fonction === "HST" ? "HST/STW" : etat.profil.fonction} · contrôle du ${new Date().toLocaleDateString("fr-FR")}`;
    $("#bloc-reclam").hidden = !v.resultats.some(r => r.statut === "ecart" || r.statut === "verif");
  }

  function messageReclamation(v) {
    const pts = v.resultats.filter(r => r.statut === "ecart" || r.statut === "verif");
    if (!pts.length) return "";
    const lignes = pts.map(r => `- ${r.titre}${r.statut === "ecart" && r.impact ? ` (écart ${r.estime ? "estimé " : ""}: ${VP.fmtE(Math.abs(r.impact))}${r.impact < 0 ? " en ma faveur" : ""})` : ""}.\n  ${r.detail}`).join("\n");
    return `Objet : Contrôle de mon bulletin de paie de ${nomMois(ymPaie())}

Bonjour,

Après vérification de mon bulletin de paie de ${nomMois(ymPaie())} (éléments variables de l'activité de ${nomMois(ymActivite())}), je relève les points suivants :

${lignes}

Je vous remercie de bien vouloir vérifier ces éléments au regard de l'accord collectif PNC 2023-2028 (chapitre B) et de l'accord PNC du 14 août 2026, et de procéder le cas échéant à la régularisation sur ma prochaine paie. Vous trouverez en pièces jointes mon bulletin et mon relevé d'activité.

Matricule :
Régime : ${etat.profil.regime === "MC" ? "moyen-courrier" : "long-courrier"} · Fonction : ${etat.profil.fonction === "HST" ? "HST/STW" : etat.profil.fonction}

Cordialement,
`;
  }

  /* ---------- Exemple ---------- */
  function exemple() {
    if ((etat.bulletin.lignes.length || etat.profil.tf) && !confirm("Remplacer vos saisies par un exemple fictif ?")) return;
    Object.assign(etat.profil, { moisPaie: "11", anneePaie: "2026", regime: "MC", fonction: "HST", classe: "C2", tempsAlterne: "", tf: "2 150,00", pvei: "18,42", primeFonction: "", moyennePV12: "1 650,00", primeManuelle: false });
    etat.activite = { mode: "rapide", hcVolR: "68,40", hcVolD: "69,90", nuit: "6h30", vols10: "", joursSol: "1", demiJoursSol: "", reserves: "1", elearning: "", conges: "2", maladie: "", maladieLongue: false, at: "", inaptitude: "", sansSolde: "", joursNonPayesFixe: "", hcvCC: "", rotations: [] };
    etat.bulletin = { lignes: [
      { libelle: "TRAITEMENT FIXE", type: "fixe", nombre: "", taux: "", montant: "2 150,00" },
      { libelle: "PRIMES DE VOL", type: "pv", nombre: "81,43", taux: "18,42", montant: "1 499,94" },
      { libelle: "MAJORATION NUIT", type: "pv", nombre: "3,51", taux: "18,42", montant: "64,65" },
      { libelle: "HEURES SUPPLEMENTAIRES", type: "hs", nombre: "6,90", taux: "40,97", montant: "282,69" },
      { libelle: "INDEMNITE CONGES SGMM", type: "conges", nombre: "2", taux: "126,67", montant: "253,34" },
      { libelle: "INDEMNITES REPAS", type: "ir", nombre: "6", taux: "21,40", montant: "128,40" }
    ], totaux: {} };
    initialiserValeurs(); aller(4);
    $("#msg-import").innerHTML = `<span style="color:var(--framboise)">Exemple fictif chargé : bulletin de novembre 2026 où les PV d'octobre ont été calculées avec l'ancien coefficient.</span>`;
  }

  /* ---------- Divers ---------- */
  function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  function initialiserValeurs() {
    CHAMPS_PROFIL.forEach(id => $("#" + id).value = etat.profil[id] ?? "");
    CHAMPS_ACTIVITE.forEach(id => $("#" + id).value = etat.activite[id] ?? "");
    $("#maladieLongue").checked = !!etat.activite.maladieLongue;
    ["brut", "netAvantImpot", "netPaye"].forEach(k => $("#t-" + k).value = etat.bulletin.totaux[k] ?? "");
    majProfilUI(); rendreRotations(); rendreLignes(); majRecap(); sauver();
  }

  $("#exemple").addEventListener("click", exemple);
  $("#imprimer").addEventListener("click", () => window.print());
  $("#copier").addEventListener("click", async () => {
    const t = $("#reclam"); try { await navigator.clipboard.writeText(t.value); } catch (e) { t.select(); document.execCommand("copy"); }
    const b = $("#copier"); b.textContent = "Message copié"; setTimeout(() => b.textContent = "Copier le message", 1800);
  });
  $("#nouveau").addEventListener("click", () => {
    if (!confirm("Effacer l'activité et le bulletin saisis pour contrôler un autre mois ? Votre profil est conservé.")) return;
    etat.activite = { mode: etat.activite.mode, maladieLongue: false, rotations: [] };
    etat.bulletin = { lignes: [], totaux: {} };
    $("#msg-import").innerHTML = "";
    initialiserValeurs(); aller(1);
  });

  remplirSelects(); charger(); lierChamps(); lierRotations(); lierBulletin(); initialiserValeurs();
})();
