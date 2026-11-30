/* Vérif'Paie PNC · documents PDF dans la charte UNAC (visuels de Yanis) :
 * fond gris, bandeaux framboise en aplat, titres Novotype convertis en contours, textes SFR, pastilles de statut.
 * Rapport de contrôle, demande de régularisation ou de précisions, bilan sur plusieurs mois.
 * Générés dans le navigateur avec jsPDF : rien n'est envoyé. */
(function (root) {
  "use strict";
  const M = 16, L = 210, H = 297;
  const FR = [179, 56, 103], FR_PALE = [236, 214, 223], FOND = [235, 235, 235], ENCRE = [58, 56, 60], GRIS = [118, 113, 116], BLANC = [255, 255, 255],
    VERT = [36, 150, 62], ROUGE = [192, 32, 46], JAUNE = [255, 237, 0], FILET = [220, 214, 217], ROSE_TXT = [255, 226, 236], GRIS_CLAIR = [168, 162, 165];
  const LIBELLE = { ok: "Conforme", ecart: "Écart", verif: "À vérifier", info: "Information" };
  const ORDRE = ["Primes de vol", "Heures supplémentaires", "Concordance EP4 ↔ bulletin", "Immobilisations sol et délégation", "Contrôle de l'EP4", "Éléments fixes", "Absences", "Arrêt maladie", "Calcul des lignes", "Totaux", "À savoir"];
  // Le document est lui-même la demande adressée à la gestion : on retire les conseils « Demandez… » destinés à l'adhérent
  const courrier = t => String(t || "").replace(/\s*Demandez[^.]*\./g, "").trim();

  /* ---------- Chargements ---------- */
  let charge = null, polices = null;
  function charger(src) { return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error("Chargement impossible : " + src)); document.head.appendChild(s); }); }
  async function bibliotheque() {
    if (!charge) charge = (async () => {
      if (!(root.jspdf && root.jspdf.jsPDF)) await charger("vendor/jspdf.umd.min.js");
      if (!root.jspdf.jsPDF.API.autoTable) await charger("vendor/jspdf.plugin.autotable.min.js");
      if (!root.TitresPDF) await charger("js/titres-pdf.js");
    })();
    await charge; return root.jspdf.jsPDF;
  }
  async function image(url) {
    const b = await (await fetch(url)).blob();
    return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
  }
  // Polices de la charte (sous-ensembles SFR) intégrées au PDF
  async function policesCharte(doc) {
    if (!polices) polices = (async () => {
      const b64 = async u => { const o = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ""; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000)); return btoa(s); };
      return Promise.all([b64("polices/pdf-r.ttf"), b64("polices/pdf-b.ttf")]);
    })();
    const [r, b] = await polices;
    doc.addFileToVFS("vpt1-r.ttf", r); doc.addFont("vpt1-r.ttf", "VPT1", "normal");
    doc.addFileToVFS("vpt1-b.ttf", b); doc.addFont("vpt1-b.ttf", "VPT1", "bold");
  }
  // Titre Novotype pré-tracé : (x, y) = début de la ligne de base ; renvoie la largeur en mm
  function titre(doc, cle, x, y, taillePt, coul, align) {
    const T = root.TitresPDF, e = T && T.t[cle];
    if (!e) return 0;
    const s = taillePt * 25.4 / 72 / T.upm, w = e.w * s;
    const x0 = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    const t = e.d.split(" "), ops = [];
    for (let i = 0; i < t.length;) {
      const c = t[i++];
      if (c === "Z") { ops.push({ op: "h", c: [] }); continue; }
      const n = c === "C" ? 6 : 2, v = [];
      for (let k = 0; k < n; k += 2) v.push(x0 + Number(t[i + k]) * s, y - Number(t[i + k + 1]) * s);
      i += n;
      ops.push({ op: c === "M" ? "m" : c === "L" ? "l" : "c", c: v });
    }
    doc.setFillColor(...coul); doc.path(ops); doc.fill();
    return w;
  }

  /* ---------- Boîte à outils de mise en page (charte) ---------- */
  function outils(doc, sousTitre) {
    const c = { doc, y: 0 };
    c.P = s => String(s ?? "").replace(/'/g, "’").replace(/ /g, " ").replace(/−/g, "-").replace(/↔/g, "/").replace(/→/g, "-").replace(/≠/g, "différent de").replace(/[✓≤≥]/g, "");
    c.police = (t, g) => { doc.setFont("VPT1", g ? "bold" : "normal"); doc.setFontSize(t); };
    c.coul = k => doc.setTextColor(k[0], k[1], k[2]);
    c.T = (t, x, y, o) => doc.text(c.P(t), x, y, o);
    c.fond = () => { doc.setFillColor(...FOND); doc.rect(0, 0, L, H, "F"); };
    c.entete = () => { titre(doc, "logotype", M, 13, 8.5, FR); c.police(8); c.coul(GRIS); c.T(sousTitre, L - M, 13, { align: "right" }); };
    c.page = () => { doc.addPage(); c.fond(); c.entete(); c.y = 22; };
    c.place = b => { if (c.y + b > H - 18) c.page(); };
    c.pastille = (x, yc, statut, petit, libelle) => {
      const lib = libelle || LIBELLE[statut] || statut;
      const [f, t] = statut === "ecart" ? [ROUGE, BLANC] : statut === "verif" ? [JAUNE, ENCRE] : statut === "ok" ? [VERT, BLANC] : [[201, 196, 199], ENCRE];
      c.police(petit ? 7.5 : 8, true);
      const w = doc.getTextWidth(c.P(lib)) + 5, h = petit ? 4.6 : 5.2;
      doc.setFillColor(...f); doc.roundedRect(x, yc - h / 2, w, h, h / 2, h / 2, "F");
      c.coul(t); doc.text(c.P(lib), x + 2.5, yc + (petit ? 1.05 : 1.15));
      return w;
    };
    c.bandeau = (cle, etiquette, besoin = 30) => {
      c.place(besoin);
      doc.setFillColor(...FR); doc.rect(0, c.y, L, 12, "F");
      titre(doc, cle, M, c.y + 8.2, 10.5, BLANC);
      if (etiquette) { c.police(8.5); c.coul(ROSE_TXT); c.T(etiquette, L - M, c.y + 7.8, { align: "right" }); }
      c.y += 18;
    };
    c.paragraphe = (txt, taille = 10, gras = false, k = ENCRE, largeur = L - 2 * M) => {
      c.police(taille, gras);
      const l = doc.splitTextToSize(c.P(txt), largeur), h = taille * 0.43;
      c.place(l.length * h + 2);
      c.coul(k); doc.text(l, M, c.y);
      c.y += l.length * h + 2.4;
    };
    // Prénom en gras, nom en normal (règle de la charte)
    c.nom = (x, y, id, taille = 11, k = ENCRE) => {
      c.coul(k);
      let w = 0;
      if (id.prenom) { c.police(taille, true); c.T(id.prenom, x, y); w += doc.getTextWidth(c.P(id.prenom)) + 1.6; }
      c.police(taille); c.T(id.nom || (id.prenom ? "" : "Nom à compléter"), x + w, y); w += doc.getTextWidth(c.P(id.nom || (id.prenom ? "" : "Nom à compléter")));
      return w;
    };
    c.couverture = (cle1, cle2, sous, logo, hauteur = 64) => {
      c.fond();
      doc.setFillColor(...FR); doc.rect(0, 0, L, hauteur, "F");
      titre(doc, "logotype", M, 16, 9.5, BLANC);
      if (logo) doc.addImage(logo, "PNG", L - M - 18, 8, 18, 19.8);
      const t = hauteur >= 66 ? 32 : 28;
      titre(doc, cle1, M, hauteur - 28, t, BLANC);
      titre(doc, cle2, M, hauteur - 16.5, t, BLANC);
      c.police(10.5); c.coul(BLANC); c.T(sous, M, hauteur - 7);
      c.y = hauteur + 11;
    };
    // Encadré blanc avec pastille ronde framboise (« ! » ou coche)
    c.message = (txt, sous, alerte, kTxt) => {
      c.police(10.5, true);
      const lt = doc.splitTextToSize(c.P(txt), L - 2 * M - 24);
      c.police(8.5); const ls = sous ? doc.splitTextToSize(c.P(sous), L - 2 * M - 24) : [];
      const hBloc = lt.length * 4.7 + ls.length * 3.8, h = Math.max(16, hBloc + 9);
      c.place(h + 4);
      doc.setFillColor(...BLANC); doc.roundedRect(M, c.y, L - 2 * M, h, 4, 4, "F");
      const cy = c.y + h / 2;
      doc.setFillColor(...FR); doc.circle(M + 9, cy, 4.6, "F");
      doc.setDrawColor(...BLANC); doc.setFillColor(...BLANC); doc.setLineWidth(0.9); doc.setLineCap("round"); doc.setLineJoin("round");
      if (alerte) { doc.line(M + 9, cy - 2.3, M + 9, cy + 0.6); doc.circle(M + 9, cy + 2.2, 0.5, "F"); }
      else doc.lines([[1.6, 1.6], [3, -3.4]], M + 6.9, cy + 0.1, [1, 1], "S");
      let yy = cy - hBloc / 2 + 3.4;
      c.police(10.5, true); c.coul(kTxt || ENCRE); doc.text(lt, M + 18, yy); yy += lt.length * 4.7;
      if (ls.length) { c.police(8.5); c.coul(GRIS); doc.text(ls, M + 18, yy - 0.4); }
      c.y += h + 7;
    };
    // Encadré d'un point (pastille, titre, lignes d'information, référence)
    c.point = (r, infos) => {
      const largeur = L - 2 * M - 34;
      c.police(10, true); const lt = doc.splitTextToSize(c.P(r.titre), largeur);
      c.police(8.5); const li = infos ? doc.splitTextToSize(c.P(infos), largeur) : [];
      c.police(7.5); const lr = r.ref ? doc.splitTextToSize(c.P(`Réf. : ${r.ref}`), largeur) : [];
      const h = 6 + lt.length * 4.4 + li.length * 3.8 + lr.length * 3.3 + 2;
      c.place(h + 3);
      doc.setFillColor(...BLANC); doc.roundedRect(M, c.y, L - 2 * M, h, 3, 3, "F");
      c.pastille(M + 4, c.y + 6, r.statut);
      let yy = c.y + 7.3;
      c.police(10, true); c.coul(ENCRE); doc.text(lt, M + 30, yy); yy += lt.length * 4.4;
      if (li.length) { c.police(8.5); c.coul(ENCRE); doc.text(li, M + 30, yy); yy += li.length * 3.8; }
      if (lr.length) { c.police(7.5); c.coul(GRIS); doc.text(lr, M + 30, yy); }
      c.y += h + 3;
    };
    c.tableau = opts => {
      const surDessin = opts.didDrawCell;
      doc.autoTable(Object.assign({
        startY: c.y, margin: { left: M, right: M, top: 22, bottom: 18 }, theme: "plain", rowPageBreak: "avoid",
        styles: { font: "VPT1", fontSize: 8.5, textColor: ENCRE, cellPadding: { top: 2, bottom: 2, left: 2.6, right: 2.6 }, valign: "middle", overflow: "linebreak" },
        headStyles: { font: "VPT1", fontStyle: "bold", textColor: FR, fontSize: 8.2 },
        bodyStyles: { fillColor: BLANC },
        footStyles: { font: "VPT1", fontStyle: "bold", textColor: FR, fillColor: FR_PALE },
        willDrawPage: d => { if (d.pageNumber > 1) { c.fond(); c.entete(); } }
      }, opts, {
        didDrawCell: d => {
          if (d.section === "body") { doc.setDrawColor(...FILET); doc.setLineWidth(0.2); doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height); }
          if (surDessin) surDessin(d);
        }
      }));
      c.y = doc.lastAutoTable.finalY + 8;
    };
    // Cellule « titre en gras + référence en gris » dessinée à la main (le texte calculé par le tableau est masqué)
    c.celluleTitre = (d, titreTxt, ref, taille = 8.5) => {
      const x = d.cell.x + d.cell.padding("left"), w = d.cell.width - d.cell.padding("left") - d.cell.padding("right");
      c.police(taille, true); const lt = doc.splitTextToSize(c.P(titreTxt), w);
      c.police(taille - 1); const lr = ref ? doc.splitTextToSize(c.P(`Réf. : ${ref}`), w) : [];
      const hTot = lt.length * taille * 0.42 + lr.length * (taille - 1) * 0.42;
      let yy = d.cell.y + d.cell.height / 2 - hTot / 2 + taille * 0.32;
      c.police(taille, true); c.coul(ENCRE); doc.text(lt, x, yy); yy += lt.length * taille * 0.42;
      if (lr.length) { c.police(taille - 1); c.coul(GRIS); doc.text(lr, x, yy); }
    };
    c.questions = (texte) => {
      c.place(26);
      c.y = Math.max(c.y + 2, H - 18 - 26);
      doc.setFillColor(...FR); doc.rect(0, c.y, L, 22, "F");
      c.police(12); c.coul(BLANC); c.T("Une question ? ", M, c.y + 9);
      const w = doc.getTextWidth(c.P("Une question ? "));
      c.police(12, true); c.T("Contactez vos délégués UNAC.", M + w, c.y + 9);
      if (texte) { c.police(8.5); c.coul(ROSE_TXT); doc.text(doc.splitTextToSize(c.P(texte), L - 2 * M), M, c.y + 15); }
      c.y += 22;
    };
    c.pieds = () => {
      const n = doc.getNumberOfPages();
      for (let i = 1; i <= n; i++) {
        doc.setPage(i);
        c.police(7.5); c.coul(GRIS);
        c.T("Contrôle réalisé avec Vérif'Paie PNC (UNAC) · outil d'aide sans valeur contractuelle : seul le bulletin de paie fait foi.", M, H - 8);
        c.T(`${i} / ${n}`, L - M, H - 8, { align: "right" });
      }
    };
    return c;
  }

  /* ---------- Contrôle d'un mois : rapport, demande de régularisation ou de précisions ---------- */
  async function generer(o) {
    const jsPDF = await bibliotheque();
    const VP = root.VP, v = o.verification, s = v.synthese, A = v.attendu, id = o.identite || {};
    const ecarts = v.resultats.filter(r => r.statut === "ecart"), verifs = v.resultats.filter(r => r.statut === "verif");
    const genre = ecarts.length ? "regul" : (verifs.length ? "precisions" : "conforme");
    const nomDoc = { regul: "Demande de régularisation", precisions: "Demande de précisions", conforme: "Rapport de contrôle" }[genre];
    const mPaie = VP.ymLong(o.ymPaie), mAct = VP.ymLong(o.ymActivite), auj = new Date().toLocaleDateString("fr-FR");
    const logo = await image("img/logo-unac-blanc.png").catch(() => null);
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    await policesCharte(doc);
    doc.setProperties({ title: `${nomDoc} - bulletin de ${mPaie}`, subject: "Contrôle du bulletin de paie PNC", creator: "Vérif'Paie PNC (UNAC)" });
    const c = outils(doc, `${nomDoc} · bulletin de ${mPaie}`), P = c.P;

    c.couverture(genre === "conforme" ? "rapport" : "demande", genre === "regul" ? "de-regularisation" : genre === "precisions" ? "de-precisions" : "de-controle",
      `Bulletin de ${mPaie} · activité de ${mAct} · contrôle du ${auj}`, logo);

    // Salarié et période
    const w2 = (L - 2 * M - 6) / 2, yB = c.y, hB = 31;
    doc.setFillColor(...BLANC); doc.roundedRect(M, yB, w2, hB, 3, 3, "F"); doc.roundedRect(M + w2 + 6, yB, w2, hB, 3, 3, "F");
    titre(doc, "salarie", M + 5, yB + 7, 7, FR);
    c.nom(M + 5, yB + 14, id, 11);
    c.police(8.5); c.coul(GRIS);
    c.T(`Matricule ${id.matricule || "à compléter"} · base ${id.base || "-"}`, M + 5, yB + 20);
    c.T(`${o.emploi || "PNC"}${o.echelon ? ` · échelon ${o.echelon}` : ""} · ${A.regime === "LC" ? "long-courrier" : "moyen-courrier"}`, M + 5, yB + 25);
    const xP = M + w2 + 11;
    titre(doc, "periode-et", xP, yB + 7, 7, FR);
    c.police(11, true); c.coul(ENCRE); c.T(`Bulletin de ${mPaie}`, xP, yB + 14);
    c.police(8.5); c.coul(GRIS);
    c.T(`${o.payeLe ? `Payé le ${o.payeLe} · ` : ""}activité de ${mAct}${o.avecEP4 ? " (EP4)" : ""}`, xP, yB + 20);
    if (A.pvei) c.T(`Valeur de la prime de vol : ${VP.fmtE(A.pvei)}`, xP, yB + 25);
    c.y = yB + hB + 7;

    // Synthèse
    const sous = `${v.resultats.filter(r => r.statut !== "info").length} contrôles : ${s.ok} conforme${s.ok > 1 ? "s" : ""}, ${s.ecarts} écart${s.ecarts > 1 ? "s" : ""}, ${s.verif} à vérifier.`;
    if (genre === "regul") c.message(`${ecarts.length} écart${ecarts.length > 1 ? "s" : ""} · ${VP.fmtE(s.enDefaveur)} en ma défaveur${s.enFaveur ? ` (${VP.fmtE(s.enFaveur)} en ma faveur)` : ""}`, sous, true, FR);
    else if (genre === "precisions") c.message(`${verifs.length} point${verifs.length > 1 ? "s" : ""} à faire confirmer par la gestion PNC`, sous, true);
    else c.message("Bulletin conforme", sous, false);

    if (genre !== "conforme") {
      c.police(8.5); c.coul(GRIS); c.T("À l'attention du service gestion PNC · Air France (EasyRH › Je contacte mon service gestion)", M, c.y); c.y += 7;
      c.paragraphe("Madame, Monsieur,");
      c.paragraphe(`Après contrôle de mon bulletin de paie de ${mPaie}${o.avecEP4 ? ` au regard de mon EP4 de ${mAct}` : ` (activité de ${mAct})`} et des règles de rémunération de l'accord collectif PNC 2023-2028, ${genre === "regul" ? "je constate les écarts suivants." : "je vous remercie de me confirmer les points suivants."}`);
      c.y += 3;
      if (ecarts.length) {
        c.bandeau("ecarts");
        c.tableau({
          head: [["Élément contrôlé", "Attendu", "Payé", "Écart"]],
          body: ecarts.map(r => [P(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), P(r.attendu || "-"), P(r.paye || "-"), P(r.impact ? `${r.impact > 0 ? "" : "-"}${VP.fmtE(Math.abs(r.impact))}${r.estime ? "\n(estimation)" : ""}` : "-")]),
          foot: s.enDefaveur || s.enFaveur ? [[P(s.enFaveur && !s.enDefaveur ? "Total en ma faveur" : "Total en ma défaveur"), "", "", P(VP.fmtE(s.enDefaveur || s.enFaveur))]] : undefined,
          columnStyles: { 0: { cellWidth: 78, fontStyle: "bold" }, 1: { cellWidth: 38 }, 2: { cellWidth: 38 }, 3: { halign: "right", fontStyle: "bold", textColor: FR } },
          didParseCell: d => { if (d.column.index === 3) d.cell.styles.halign = "right"; if (d.section === "body" && d.column.index === 0) d.cell.styles.textColor = BLANC; },
          didDrawCell: d => { if (d.section === "body" && d.column.index === 0) { const r = ecarts[d.row.index]; c.celluleTitre(d, r.titre, r.ref); } }
        });
      }
      if (verifs.length) {
        c.bandeau("points");
        if (ecarts.length) c.paragraphe("Je vous remercie également de me confirmer les points suivants :", 9.5, false, GRIS);
        verifs.forEach(r => c.point(r, courrier(r.detail)));
        c.y += 4;
      }
      c.place(24);
      c.paragraphe(`Je vous remercie de bien vouloir ${ecarts.length ? "procéder à la régularisation de ces éléments sur ma prochaine paie ou, à défaut, " : ""}m'indiquer le détail de votre calcul. Pour mémoire, l'action en paiement du salaire se prescrit par trois ans (article L3245-1 du Code du travail).`);
      c.paragraphe(`Pièces jointes : bulletin de paie de ${mPaie}${o.avecEP4 ? ` ; EP4 de ${mAct}` : ""}${o.avecIJ ? " ; relevé(s) d'indemnités journalières de l'Assurance Maladie" : ""} ; détail des contrôles en annexe.`, 9.5, false, GRIS);
      c.place(31);   // formule de politesse, date, nom et signature restent ensemble
      c.paragraphe("Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.");
      c.y += 3;
      c.police(10); c.coul(ENCRE); c.T(`Fait le ${auj}`, M, c.y + 6);
      const xs = L - M - 74;
      c.nom(xs, c.y, id, 10.5);
      doc.setFillColor(...BLANC); doc.roundedRect(xs, c.y + 3, 74, 18, 3, 3, "F");
      c.police(7.5); c.coul(GRIS); c.T("Signature", xs + 4, c.y + 8);
      c.y += 24;
      c.page();
    } else {
      c.paragraphe(`Le bulletin de paie de ${mPaie}${o.avecEP4 ? ` a été rapproché de l'EP4 de ${mAct}` : ` (activité de ${mAct}) a été contrôlé`} et des règles de rémunération de l'accord collectif PNC 2023-2028. Les contrôles effectués sont détaillés ci-dessous.`);
      c.y += 3;
    }

    // Détail des contrôles
    c.bandeau("controles", genre === "conforme" ? "" : "Annexe 1");
    const lignes = [], refs = [];
    ORDRE.forEach(g => {
      const rs = v.resultats.filter(r => r.groupe === g);
      if (!rs.length) return;
      lignes.push([{ content: P(g), colSpan: 3, styles: { fillColor: FR_PALE, textColor: FR, fontStyle: "bold", fontSize: 8.5 } }]); refs.push(null);
      rs.forEach(r => { lignes.push([P(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), P(LIBELLE[r.statut] || ""), P(courrier(r.detail))]); refs.push(r); });
    });
    c.tableau({
      head: [["Contrôle", "Résultat", "Détail"]], body: lignes,
      columnStyles: { 0: { cellWidth: 66, fontSize: 8, fontStyle: "bold" }, 1: { cellWidth: 24 }, 2: { fontSize: 7.5, textColor: GRIS } },
      didParseCell: d => { if (d.section === "body" && refs[d.row.index] && d.column.index <= 1) d.cell.styles.textColor = BLANC; },
      didDrawCell: d => {
        const r = refs[d.row.index];
        if (d.section !== "body" || !r) return;
        if (d.column.index === 0) c.celluleTitre(d, r.titre, r.ref, 8);
        if (d.column.index === 1) c.pastille(d.cell.x + 2.2, d.cell.y + d.cell.height / 2, r.statut, true);
      }
    });

    // Recalcul de l'EP4
    const R = A.recalcul;
    if (o.avecEP4 && R && R.lignes.length) {
      c.bandeau("recalcul", genre === "conforme" ? "" : "Annexe 2", 50);
      c.paragraphe(`Chaque vol de l'EP4 de ${mAct} est recalculé selon l'accord (temps de vol de référence + forfait d'étape, TSV, temps d'absence, nuit à 50 %, vols de plus de 10 h) et comparé aux valeurs de l'EP4.`, 8.5, false, GRIS);
      c.y += 1;
      const H2 = x => x === null || x === undefined ? "" : VP.fmtH(x);
      const corps = [];
      R.rotations.forEach((r, k) => {
        R.lignes.filter(x => x.rot === k).forEach(x => {
          if (x.autreMois) corps.push([x.date, x.vol, P(`${x.dep}-${x.arr}`.replace(/XXX/g, "minuit")), { content: P("compté sur l'autre EP4 ou vol entier coupé à minuit"), colSpan: 8, styles: { textColor: GRIS_CLAIR } }]);
          else corps.push([x.date, x.vol, P(`${x.dep}-${x.arr}`.replace(/XXX/g, "minuit")), x.avion || "", H2(x.reel), H2(x.vref), x.tsv ? H2(x.tsv) : "", x.nuit ? H2(x.nuit) : "", H2(x.hv100r), x.pvNuit ? VP.fmtPV(x.pvNuit) : "", x.ecarts.length ? "Écart" : "OK"]);
        });
        const st = { fillColor: FR_PALE, textColor: FR, fontStyle: "bold" };
        corps.push([{ content: P(`Rotation ${r.trajet}${r.cheval ? " · à cheval sur deux mois" : (r.hca ? ` · temps d'absence ${H2(r.hca)} HC` : "")}`), colSpan: 8, styles: st },
          { content: r.cheval ? "" : H2(r.h2r), styles: st }, { content: `EP4 ${r.h2rEP4 !== null && r.h2rEP4 !== undefined ? H2(r.h2rEP4) : "-"}`, styles: { fillColor: FR_PALE, textColor: FR } },
          { content: r.ok ? "OK" : "Écart", styles: { fillColor: FR_PALE, textColor: r.ok ? VERT : ROUGE, fontStyle: "bold" } }]);
      });
      c.tableau({
        head: [["Date", "Vol", "Trajet", "Avion", "TV réal.", "TV réf.", "TSV", "Nuit", "HC (r)", "PV nuit", ""]], body: corps,
        styles: { font: "VPT1", fontSize: 7.5, cellPadding: { top: 1.4, bottom: 1.4, left: 1.6, right: 1.6 }, textColor: ENCRE, halign: "right", valign: "middle" },
        headStyles: { font: "VPT1", fontStyle: "bold", textColor: FR, fontSize: 7.5 },
        columnStyles: { 0: { halign: "left" }, 1: { halign: "left" }, 2: { halign: "left", cellWidth: 28 }, 3: { halign: "left" }, 10: { halign: "center", fontStyle: "bold" } },
        didParseCell: d => {
          if (d.section === "head") d.cell.styles.halign = d.column.index <= 3 ? "left" : (d.column.index === 10 ? "center" : "right");
          if (d.section === "body" && d.column.index === 10 && typeof d.cell.raw === "string") d.cell.styles.textColor = d.cell.raw === "OK" ? VERT : ROUGE;
        }
      });
      const t = (o.ep4 && o.ep4.totaux) || {}, tot = t.total || {};
      c.place(20);
      c.tableau({
        head: [["HC rémunérées", "PV vol et sol", "PV nuit", "PV VLD", "Total PV", "30es de présence", "HC décomptées", "Seuil HS", "Heures sup"]],
        body: [[H2(tot.hcr), VP.fmtPV(tot.pv || 0), VP.fmtPV(tot.pvNuit || 0), VP.fmtPV(tot.pvVld || 0), VP.fmtPV(t.totalPV || 0), String(t.nb30 ?? "-"), H2(t.calculHS), H2(t.seuilHS), H2(t.hsNb || 0)]],
        styles: { font: "VPT1", fontSize: 8, cellPadding: 1.8, halign: "center", textColor: ENCRE },
        headStyles: { font: "VPT1", fontStyle: "bold", textColor: BLANC, fillColor: FR, fontSize: 7.2, halign: "center" }
      });
    }

    if (genre === "conforme") c.questions("Gardez ce rapport avec votre bulletin et votre EP4. Un salaire se réclame dans un délai de 3 ans (art. L3245-1 du Code du travail).");
    c.pieds();
    const nom = `Verif-Paie_${o.ymPaie}_${genre === "conforme" ? "rapport-conforme" : genre === "regul" ? "demande-regularisation" : "demande-precisions"}.pdf`;
    if (o.retourBlob) return { blob: doc.output("blob"), nom, genre };
    doc.save(nom);
    return { nom, genre };
  }

  /* ---------- Bilan de contrôle sur plusieurs mois ---------- */
  async function genererBilan(o) {
    const jsPDF = await bibliotheque();
    const VP = root.VP, R = o.resume, id = o.identite || {}, nm = o.nomMois;
    const C = o.lignes.filter(l => l.bulletins.length);
    const premier = C[0], dernier = C[C.length - 1];
    const periode = premier ? (premier === dernier ? nm(premier.ymP) : `${nm(premier.ymP)} à ${nm(dernier.ymP)}`) : "";
    const auj = new Date().toLocaleDateString("fr-FR");
    const logo = await image("img/logo-unac-blanc.png").catch(() => null);
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    await policesCharte(doc);
    doc.setProperties({ title: `Bilan de contrôle de paie - ${periode}`, subject: "Contrôle des bulletins de paie PNC", creator: "Vérif'Paie PNC (UNAC)" });
    const c = outils(doc, `Bilan de la période · ${periode}`), P = c.P;

    c.couverture("bilan", "periode", `Bulletins de ${periode} · contrôle du ${auj}`, logo, 66);

    // Salarié
    titre(doc, "salarie", M, c.y, 7.5, FR);
    const w = c.nom(M + 20, c.y, id, 11);
    c.police(9.5); c.coul(GRIS); c.T(`·  Matricule ${id.matricule || "à compléter"}  ·  Base ${id.base || "-"}`, M + 22 + w, c.y);
    c.y += 8;

    // Chiffres clés sur bandeau framboise pâle
    doc.setFillColor(...FR_PALE); doc.rect(0, c.y, L, 26, "F");
    const cles = [[String(R.mois), "mois contrôlés"], [String(R.conformes), "mois conformes"], [String(R.ecarts), R.ecarts > 1 ? "écarts" : "écart"],
      [String(R.verif), "à vérifier"], [R.defaveur ? VP.fmtE(R.defaveur) : "0 €", "en ma défaveur"]];
    const col = (L - 2 * M) / cles.length;
    cles.forEach(([val, lib], i) => {
      const cx = M + col * i + col / 2;
      c.police(val.length > 6 ? 17 : 21, true); c.coul(FR); c.T(val, cx, c.y + 13, { align: "center" });
      c.police(9); c.coul(ENCRE); c.T(lib, cx, c.y + 20, { align: "center" });
    });
    c.y += 33;

    c.message(R.ecarts ? `${R.ecarts} écart${R.ecarts > 1 ? "s" : ""} pour ${VP.fmtE(R.defaveur)} estimés en ma défaveur${R.faveur ? ` (et ${VP.fmtE(R.faveur)} en ma faveur)` : ""}. Chaque mois concerné fait l'objet d'une demande de régularisation détaillée.`
      : R.verif ? `Aucun écart chiffré sur la période. ${R.verif} point${R.verif > 1 ? "s" : ""} ${R.verif > 1 ? "sont" : "est"} à faire confirmer par la gestion PNC.` : "Bulletins conformes sur toute la période contrôlée.",
      "", R.ecarts || R.verif, R.ecarts ? FR : ENCRE);

    // Synthèse par mois
    c.bandeau("synthese");
    const resultat = l => {
      if (!l.bulletins.length) return ["", "Bulletin manquant", ""];
      if (!l.v) return ["", `EP4 de ${nm(l.ymA)} manquante`, ""];
      const nE = l.v.resultats.filter(r => r.statut === "ecart").length, nV = l.v.resultats.filter(r => r.statut === "verif").length;
      return nE ? ["ecart", `${nE} écart${nE > 1 ? "s" : ""}`, nV ? `+ ${nV} à vérifier` : ""] : nV ? ["verif", `${nV} à vérifier`, ""] : ["ok", "Conforme", ""];
    };
    const corps = o.lignes.map(l => { const [st, txt, extra] = resultat(l); return { st, extra, cells: [P(nm(l.ymP)), P(l.ep4 ? nm(l.ymA) : "-"), P(txt),
      P(l.v && l.v.synthese.enDefaveur ? VP.fmtE(l.v.synthese.enDefaveur) : "-"), P(l.rappels && l.rappels.n ? (Math.abs(l.rappels.total) >= 0.01 ? VP.fmtE(l.rappels.total) : "solde nul") : "-")] }; });
    c.tableau({
      head: [["Bulletin", "Activité (EP4)", "Résultat", "En ma défaveur", "Rappels d'anciens mois"]],
      body: corps.map(x => x.cells),
      foot: [["Total", `${R.mois} mois contrôlés`, "", P(R.defaveur ? VP.fmtE(R.defaveur) : "-"), P(R.rappels ? VP.fmtE(R.rappels) : "-")]],
      styles: { font: "VPT1", fontSize: 9, textColor: ENCRE, cellPadding: { top: 2.1, bottom: 2.1, left: 3, right: 3 }, valign: "middle" },
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 34 }, 1: { cellWidth: 34 }, 2: { cellWidth: 44 }, 3: { halign: "right", cellWidth: 30 }, 4: { halign: "right" } },
      didParseCell: d => {
        if (d.column.index >= 3) d.cell.styles.halign = "right";
        if (d.section === "body" && d.column.index === 2 && corps[d.row.index].st) d.cell.styles.textColor = BLANC;
      },
      didDrawCell: d => {
        if (d.section === "body" && d.column.index === 2 && corps[d.row.index].st) {
          const x = corps[d.row.index], wp = c.pastille(d.cell.x + 3, d.cell.y + d.cell.height / 2, x.st, true, x.cells[2]);
          if (x.extra) { c.police(8); c.coul(GRIS); doc.text(P(x.extra), d.cell.x + 3 + wp + 1.6, d.cell.y + d.cell.height / 2 + 1.1); }
        }
      }
    });
    c.y += 4;

    // Détail par mois
    const aDetailler = o.lignes.filter(l => l.v && l.v.resultats.some(r => r.statut === "ecart" || r.statut === "verif"));
    if (aDetailler.length) {
      c.bandeau("detail");
      c.y += 4;
      for (const l of aDetailler) {
        c.place(32);
        doc.setFillColor(...FR); doc.circle(M + 5, c.y - 1.4, 5, "F");
        c.police(8.5, true); c.coul(BLANC); doc.text(l.ymP.slice(5), M + 5, c.y + 0.3, { align: "center" });
        c.police(12, true); c.coul(FR); c.T(`Bulletin de ${nm(l.ymP)}`, M + 13, c.y);
        const wT = doc.getTextWidth(P(`Bulletin de ${nm(l.ymP)}`));
        c.police(9.5); c.coul(GRIS); c.T(`· activité de ${nm(l.ymA)}`, M + 13 + wT + 2, c.y);
        c.y += 7;
        for (const r of l.v.resultats.filter(x => x.statut === "ecart" || x.statut === "verif"))
          c.point(r, [r.attendu ? `Attendu : ${r.attendu}` : "", r.paye ? `Payé : ${r.paye}` : "", r.statut === "ecart" && r.impact ? `Écart : ${VP.fmtE(Math.abs(r.impact))}${r.estime ? " (estimation)" : ""}` : ""].filter(Boolean).join("   ·   "));
        c.y += 6;
      }
    }

    c.questions("Chaque mois peut faire l'objet d'une demande de régularisation détaillée, à télécharger depuis l'outil. Un salaire se réclame dans un délai de 3 ans (art. L3245-1 du Code du travail).");
    c.pieds();
    const nom = `Verif-Paie_bilan_${premier ? premier.ymP : ""}_${dernier ? dernier.ymP : ""}.pdf`;
    if (o.retourBlob) return { blob: doc.output("blob"), nom };
    doc.save(nom);
    return { nom };
  }

  root.RapportPDF = { generer, genererBilan };
})(window);
