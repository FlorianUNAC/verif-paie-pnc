/* Vérif'Paie PNC · document PDF pour la gestion paie (rapport de conformité ou demande de régularisation)
 * Généré dans le navigateur avec jsPDF : rien n'est envoyé. */
(function (root) {
  "use strict";
  const PRUNE = [79, 21, 48], ROSE = [179, 56, 102], FRAMBOISE = [122, 42, 78], ROSE_CLAIR = [247, 235, 240], TEXTE = [43, 43, 48],
    MUET = [110, 95, 103], VERT = [46, 125, 91], VERT_CLAIR = [230, 244, 236], ROUGE = [192, 57, 43], ROUGE_CLAIR = [252, 235, 233],
    ORANGE = [183, 121, 31], ORANGE_CLAIR = [253, 243, 225], BORD = [227, 211, 219];
  const M = 16, L = 210, H = 297;

  // Polices standard du PDF : jeu de caractères WinAnsi
  const propre = s => String(s ?? "").replace(/[  ]/g, " ").replace(/[−–—]/g, "-").replace(/↔/g, "/").replace(/≠/g, "différent de").replace(/→/g, "->").replace(/✓/g, "").replace(/[“”]/g, '"').replace(/[^\x00-\xff€’‘…œŒ•]/g, "");
  // Le document est lui-même la demande adressée à la gestion : on retire les conseils « Demandez… » destinés à l'adhérent
  const courrier = t => String(t || "").replace(/\s*Demandez[^.]*\./g, "").trim();

  let charge = null;
  function charger(src) { return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error("Chargement impossible : " + src)); document.head.appendChild(s); }); }
  async function bibliotheque() {
    if (!charge) charge = (async () => { if (!(root.jspdf && root.jspdf.jsPDF)) await charger("vendor/jspdf.umd.min.js"); if (!root.jspdf.jsPDF.API.autoTable) await charger("vendor/jspdf.plugin.autotable.min.js"); })();
    await charge; return root.jspdf.jsPDF;
  }
  async function image(url) {
    const b = await (await fetch(url)).blob();
    return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
  }

  const STATUT = { ok: ["Conforme", VERT], ecart: ["Écart", ROUGE], verif: ["À vérifier", ORANGE], info: ["Information", FRAMBOISE] };

  async function generer(o) {
    const jsPDF = await bibliotheque();
    const VP = root.VP, v = o.verification, s = v.synthese, A = v.attendu, id = o.identite || {};
    const ecarts = v.resultats.filter(r => r.statut === "ecart"), verifs = v.resultats.filter(r => r.statut === "verif");
    const genre = ecarts.length ? "regul" : (verifs.length ? "precisions" : "conforme");
    const titreDoc = { regul: "DEMANDE DE RÉGULARISATION DE PAIE", precisions: "DEMANDE DE PRÉCISIONS SUR MA PAIE", conforme: "RAPPORT DE CONTRÔLE DU BULLETIN DE PAIE" }[genre];
    const mPaie = VP.ymLong(o.ymPaie), mAct = VP.ymLong(o.ymActivite);
    const auj = new Date().toLocaleDateString("fr-FR");
    const nomComplet = [id.prenom, id.nom].filter(Boolean).join(" ").trim();
    const logo = await image("img/logo-unac-blanc.png").catch(() => null);
    const logotype = await image("img/verifpaie-pdf.png").catch(() => null);

    const doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.setProperties({ title: propre(`${titreDoc} - ${mPaie}`), subject: "Contrôle du bulletin de paie PNC", creator: "Vérif'Paie PNC (UNAC)" });
    const T = (txt, x, y, opt) => doc.text(propre(txt), x, y, opt);
    const couleur = c => doc.setTextColor(c[0], c[1], c[2]);
    const police = (taille, gras) => { doc.setFont("helvetica", gras ? "bold" : "normal"); doc.setFontSize(taille); };
    const paragraphe = (txt, y, taille = 10, larg = L - 2 * M) => { police(taille); couleur(TEXTE); const lignes = doc.splitTextToSize(propre(txt), larg); doc.text(lignes, M, y); return y + lignes.length * taille * 0.42 + 2.5; };
    const place = (y, besoin) => { if (y + besoin > H - 22) { doc.addPage(); return 22; } return y; };

    // En-tête
    doc.setFillColor(...PRUNE); doc.rect(0, 0, L, 34, "F");
    doc.setFillColor(...ROSE); doc.rect(0, 34, L, 1.2, "F");
    if (logo) doc.addImage(logo, "PNG", M, 7, 18.2, 20);
    if (logotype) doc.addImage(logotype, "PNG", 40, 11.2, 6.2 * 1565 / 140, 6.2);   // « VÉRIF’ » Novotype Medium, « PAIE PNC » Novotype Regular, en contours
    else { couleur([255, 255, 255]); police(19, true); T("Vérif'Paie PNC", 40, 17); }
    police(9.5); doc.setTextColor(255, 214, 228); T("Contrôle du bulletin de paie · accord collectif PNC Air France", 40, 24);
    police(9); doc.setTextColor(255, 255, 255); T(`Contrôle du ${auj}`, L - M, 17, { align: "right" });
    T(`Bulletin de ${mPaie}`, L - M, 23, { align: "right" });

    let y = 47;
    couleur(ROSE); police(15, true); T(titreDoc, M, y); y += 7;

    // Blocs salarié / période
    const bloc = (x, w, titre, lignes) => {
      doc.setFillColor(...ROSE_CLAIR); doc.roundedRect(x, y, w, 30, 2.5, 2.5, "F");
      couleur(FRAMBOISE); police(8, true); T(titre.toUpperCase(), x + 4, y + 6);
      lignes.forEach((l, i) => { couleur(i === 0 ? TEXTE : MUET); police(i === 0 ? 10.5 : 9, i === 0); T(l, x + 4, y + 12.5 + i * 5.2); });
    };
    const w2 = (L - 2 * M - 6) / 2;
    bloc(M, w2, "Salarié", [nomComplet || "Nom Prénom : à compléter", `Matricule : ${id.matricule || "à compléter"}`,
      `${o.emploi || "PNC"}${o.echelon ? ` · échelon ${o.echelon}` : ""} · ${A.regime === "LC" ? "long-courrier" : "moyen-courrier"}`, `Base : ${id.base || "-"}`]);
    bloc(M + w2 + 6, w2, "Période contrôlée", [`Bulletin de paie de ${mPaie}`, o.payeLe ? `Payé le ${o.payeLe}` : "Éléments fixes du mois",
      `Activité de ${mAct}${o.avecEP4 ? " (EP4)" : ""}`, A.pvei ? `Valeur de la PV : ${VP.fmtE(A.pvei)}` : ""]);
    y += 36;

    // Synthèse
    const [fond, trait] = genre === "conforme" ? [VERT_CLAIR, VERT] : genre === "regul" ? [ROUGE_CLAIR, ROUGE] : [ORANGE_CLAIR, ORANGE];
    doc.setFillColor(...fond); doc.setDrawColor(...trait); doc.setLineWidth(0.6); doc.roundedRect(M, y, L - 2 * M, 17, 2.5, 2.5, "FD");
    doc.setFillColor(...trait); doc.circle(M + 9, y + 8.5, 4.2, "F");
    couleur([255, 255, 255]); police(11, true); T(genre === "conforme" ? "OK" : "!", M + 9, y + 10.2, { align: "center" });
    couleur(trait); police(13, true);
    T(genre === "conforme" ? "Bulletin conforme" : genre === "regul" ? `${ecarts.length} écart${ecarts.length > 1 ? "s" : ""} · ${VP.fmtE(s.enDefaveur)} en ma défaveur${s.enFaveur ? ` (${VP.fmtE(s.enFaveur)} en ma faveur)` : ""}` : `${verifs.length} point${verifs.length > 1 ? "s" : ""} à vérifier`, M + 17, y + 7.5);
    couleur(TEXTE); police(9);
    T(`${v.resultats.filter(r => r.statut !== "info").length} contrôles effectués : ${s.ok} conforme${s.ok > 1 ? "s" : ""}, ${s.ecarts} écart${s.ecarts > 1 ? "s" : ""}, ${s.verif} à vérifier.`, M + 17, y + 13.2);
    y += 25;

    const tableau = (opts) => {
      doc.autoTable(Object.assign({
        startY: y, margin: { left: M, right: M, bottom: 22, top: 22 }, theme: "grid", rowPageBreak: "avoid",
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.8, textColor: TEXTE, lineColor: BORD, lineWidth: 0.15, valign: "middle" },
        headStyles: { fillColor: PRUNE, textColor: 255, fontStyle: "bold", fontSize: 8.5 },
        alternateRowStyles: { fillColor: [252, 248, 250] }
      }, opts));
      y = doc.lastAutoTable.finalY + 6;
    };

    if (genre !== "conforme") {
      couleur(MUET); police(9); T("À l'attention du service gestion PNC · Air France (EasyRH > Je contacte mon service gestion)", M, y); y += 7;
      y = paragraphe("Madame, Monsieur,", y);
      y = paragraphe(`Après contrôle de mon bulletin de paie de ${mPaie}${o.avecEP4 ? ` au regard de mon EP4 de ${mAct}` : ` (activité de ${mAct})`} et des règles de rémunération de l'accord collectif PNC 2023-2028, ${genre === "regul" ? "je constate les écarts suivants :" : "je vous remercie de me confirmer les points suivants :"}`, y);
      if (ecarts.length) {
        tableau({
          head: [["Élément contrôlé", "Attendu", "Payé", "Écart"]],
          body: ecarts.map(r => [propre(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), propre(r.attendu || "-"), propre(r.paye || "-"), propre(r.impact ? `${r.impact > 0 ? "" : "-"}${VP.fmtE(Math.abs(r.impact))}${r.estime ? "\n(estimation)" : ""}` : "-")]),
          foot: s.enDefaveur || s.enFaveur ? [[propre(s.enFaveur && !s.enDefaveur ? "Total en ma faveur" : "Total en ma défaveur"), "", "", propre(VP.fmtE(s.enDefaveur || s.enFaveur))]] : undefined,
          footStyles: { fillColor: ROSE_CLAIR, textColor: PRUNE, fontStyle: "bold" },
          columnStyles: { 0: { cellWidth: 74 }, 1: { cellWidth: 40 }, 2: { cellWidth: 40 }, 3: { cellWidth: 24, halign: "right", fontStyle: "bold", textColor: ROUGE } },
          didParseCell: d => { if (d.section === "body" && d.column.index === 0) d.cell.styles.fontSize = 8.5; }
        });
      }
      if (verifs.length) {
        y = place(y, 20);
        if (ecarts.length) y = paragraphe("Je vous remercie également de me confirmer les points suivants :", y);
        tableau({
          head: [["Point à confirmer", "Constat"]],
          body: verifs.map(r => [propre(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), propre(courrier(r.detail))]),
          headStyles: { fillColor: ORANGE, textColor: 255, fontStyle: "bold" },
          columnStyles: { 0: { cellWidth: 70 }, 1: { cellWidth: 108, fontSize: 8 } }
        });
      }
      y = place(y, 46);
      y = paragraphe(`Je vous remercie de bien vouloir ${ecarts.length ? "procéder à la régularisation de ces éléments sur ma prochaine paie ou, à défaut, " : ""}m'indiquer le détail de votre calcul. Pour mémoire, l'action en paiement du salaire se prescrit par trois ans (article L3245-1 du Code du travail).`, y);
      y = paragraphe(`Pièces jointes : bulletin de paie de ${mPaie}${o.avecEP4 ? ` ; EP4 de ${mAct}` : ""}${o.avecIJ ? " ; relevé(s) d'indemnités journalières de l'Assurance Maladie" : ""} ; détail des contrôles en annexe.`, y);
      y = paragraphe("Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.", y + 1);
      y += 2; couleur(TEXTE); police(10); T(`Fait le ${auj}`, M, y);
      const xs = L - M - 70; police(10, true); T(nomComplet || "Nom Prénom", xs, y); police(8.5); couleur(MUET); T("Signature", xs, y + 5);
      doc.setDrawColor(...BORD); doc.setLineWidth(0.3); doc.roundedRect(xs, y + 7, 70, 20, 2, 2, "S");
      doc.addPage(); y = 22;
      couleur(ROSE); police(12, true); T("ANNEXE 1 · DÉTAIL DES CONTRÔLES", M, y); y += 6;
    } else {
      y = paragraphe(`Le bulletin de paie de ${mPaie}${o.avecEP4 ? ` a été rapproché de l'EP4 de ${mAct}` : ` (activité de ${mAct}) a été contrôlé`} et des règles de rémunération de l'accord collectif PNC 2023-2028. Les contrôles effectués sont les suivants.`, y);
    }

    // Détail des contrôles
    const ordre = ["Primes de vol", "Heures supplémentaires", "Concordance EP4 ↔ bulletin", "Immobilisations sol et délégation", "Contrôle de l'EP4", "Éléments fixes", "Absences", "Arrêt maladie", "Calcul des lignes", "Totaux", "À savoir"];
    const lignesCtrl = [];
    ordre.forEach(g => {
      const rs = v.resultats.filter(r => r.groupe === g); if (!rs.length) return;
      lignesCtrl.push([{ content: propre(g.toUpperCase()), colSpan: 3, styles: { fillColor: ROSE_CLAIR, textColor: FRAMBOISE, fontStyle: "bold", fontSize: 7.5 } }]);
      rs.forEach(r => lignesCtrl.push([propre(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), STATUT[r.statut][0], propre(courrier(r.detail))]));
    });
    tableau({
      head: [["Contrôle", "Résultat", "Détail"]], body: lignesCtrl,
      columnStyles: { 0: { cellWidth: 64, fontSize: 8 }, 1: { cellWidth: 22, halign: "center", fontStyle: "bold" }, 2: { cellWidth: 92, fontSize: 7.5, textColor: MUET } },
      didParseCell: d => { if (d.section === "body" && d.column.index === 1) { const e = Object.values(STATUT).find(x => x[0] === d.cell.raw); if (e) d.cell.styles.textColor = e[1]; } }
    });

    // Recalcul de l'EP4
    const R = A.recalcul;
    if (o.avecEP4 && R && R.lignes.length) {
      y = place(y, 40);
      couleur(ROSE); police(12, true); T(genre === "conforme" ? "ANNEXE · RECALCUL DE L'EP4" : "ANNEXE 2 · RECALCUL DE L'EP4", M, y); y += 2;
      y = paragraphe(`Chaque vol de l'EP4 de ${mAct} est recalculé selon l'accord (temps de vol de référence + forfait d'étape, TSV, temps d'absence, nuit à 50 %, vols de plus de 10 h) et comparé aux valeurs de l'EP4.`, y + 4, 8.5);
      const H2 = x => x === null || x === undefined ? "" : VP.fmtH(x);
      const corps = [];
      R.rotations.forEach((r, k) => {
        R.lignes.filter(x => x.rot === k).forEach(x => {
          if (x.autreMois) corps.push([x.date, x.vol, propre(`${x.dep}-${x.arr}`.replace(/XXX/g, "minuit")), { content: "compté sur l'autre EP4 ou vol entier coupé à minuit", colSpan: 8, styles: { textColor: [169, 154, 162], fontStyle: "italic" } }]);
          else corps.push([x.date, x.vol, propre(`${x.dep}-${x.arr}`.replace(/XXX/g, "minuit")), x.avion || "", H2(x.reel), H2(x.vref), x.tsv ? H2(x.tsv) : "", x.nuit ? H2(x.nuit) : "", H2(x.hv100r), x.pvNuit ? VP.fmtPV(x.pvNuit) : "", x.ecarts.length ? "Écart" : "OK"]);
        });
        corps.push([{ content: propre(`Rotation ${r.trajet}${r.cheval ? " · à cheval sur deux mois" : (r.hca ? ` · temps d'absence ${H2(r.hca)} HC` : "")}`), colSpan: 8, styles: { fillColor: ROSE_CLAIR, textColor: PRUNE, fontStyle: "bold" } },
          { content: r.cheval ? "" : H2(r.h2r), styles: { fillColor: ROSE_CLAIR, textColor: PRUNE, fontStyle: "bold" } },
          { content: `EP4 ${r.h2rEP4 !== null && r.h2rEP4 !== undefined ? H2(r.h2rEP4) : "-"}`, styles: { fillColor: ROSE_CLAIR, textColor: PRUNE } },
          { content: r.ok ? "OK" : "Écart", styles: { fillColor: ROSE_CLAIR, textColor: r.ok ? VERT : ROUGE, fontStyle: "bold" } }]);
      });
      tableau({
        head: [["Date", "Vol", "Trajet", "Avion", "TV réal.", "TV réf.", "TSV", "Nuit", "HC (r)", "PV nuit", ""]], body: corps,
        styles: { font: "helvetica", fontSize: 7.5, cellPadding: 1.3, textColor: TEXTE, lineColor: BORD, lineWidth: 0.15, halign: "right" },
        columnStyles: { 0: { halign: "left" }, 1: { halign: "left" }, 2: { halign: "left", cellWidth: 28 }, 3: { halign: "left" }, 10: { halign: "center", fontStyle: "bold" } },
        didParseCell: d => {
          if (d.section === "head") d.cell.styles.halign = d.column.index <= 3 ? "left" : (d.column.index === 10 ? "center" : "right");
          if (d.section === "body" && d.column.index === 10 && typeof d.cell.raw === "string") d.cell.styles.textColor = d.cell.raw === "OK" ? VERT : ROUGE;
        }
      });
      const t = (o.ep4 && o.ep4.totaux) || {}, tot = t.total || {};
      y = place(y, 18);
      tableau({
        head: [["HC rémunérées", "PV vol et sol", "PV nuit", "PV VLD", "Total PV", "30es de présence", "HC décomptées", "Seuil HS", "Heures sup"]],
        body: [[H2(tot.hcr), VP.fmtPV(tot.pv || 0), VP.fmtPV(tot.pvNuit || 0), VP.fmtPV(tot.pvVld || 0), VP.fmtPV(t.totalPV || 0), String(t.nb30 ?? "-"), H2(t.calculHS), H2(t.seuilHS), H2(t.hsNb || 0)]],
        styles: { font: "helvetica", fontSize: 8, cellPadding: 1.6, halign: "center", textColor: TEXTE, lineColor: BORD, lineWidth: 0.15 },
        headStyles: { fillColor: FRAMBOISE, textColor: 255, fontSize: 7.2 }
      });
    }

    // Pied de page
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setDrawColor(...BORD); doc.setLineWidth(0.3); doc.line(M, H - 14, L - M, H - 14);
      couleur(MUET); police(7.5);
      T("Contrôle réalisé avec Vérif'Paie PNC (UNAC) · outil d'aide sans valeur contractuelle : seul le bulletin de paie fait foi.", M, H - 9.5);
      T(`${i} / ${n}`, L - M, H - 9.5, { align: "right" });
    }
    const nom = `Verif-Paie_${o.ymPaie}_${genre === "conforme" ? "rapport-conforme" : genre === "regul" ? "demande-regularisation" : "demande-precisions"}.pdf`;
    if (o.retourBlob) return { blob: doc.output("blob"), nom, genre };
    doc.save(nom);
    return { nom, genre };
  }


  /* Bilan de contrôle sur plusieurs mois */
  async function genererBilan(o) {
    const jsPDF = await bibliotheque();
    const VP = root.VP, R = o.resume, id = o.identite || {}, nm = o.nomMois;
    const C = o.lignes.filter(l => l.bulletins.length);
    const premier = C[0], dernier = C[C.length - 1];
    const periode = premier ? (premier === dernier ? nm(premier.ymP) : `${nm(premier.ymP)} à ${nm(dernier.ymP)}`) : "";
    const auj = new Date().toLocaleDateString("fr-FR");
    const nomComplet = [id.prenom, id.nom].filter(Boolean).join(" ").trim();
    const logo = await image("img/logo-unac-blanc.png").catch(() => null);
    const logotype = await image("img/verifpaie-pdf.png").catch(() => null);
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.setProperties({ title: propre(`Bilan de contrôle de paie - ${periode}`), subject: "Contrôle des bulletins de paie PNC", creator: "Vérif'Paie PNC (UNAC)" });
    const T = (txt, x, y, opt) => doc.text(propre(txt), x, y, opt);
    const couleur = c => doc.setTextColor(c[0], c[1], c[2]);
    const police = (taille, gras) => { doc.setFont("helvetica", gras ? "bold" : "normal"); doc.setFontSize(taille); };
    const place = (y, besoin) => { if (y + besoin > H - 22) { doc.addPage(); return 22; } return y; };

    doc.setFillColor(...PRUNE); doc.rect(0, 0, L, 34, "F");
    doc.setFillColor(...ROSE); doc.rect(0, 34, L, 1.2, "F");
    if (logo) doc.addImage(logo, "PNG", M, 7, 18.2, 20);
    if (logotype) doc.addImage(logotype, "PNG", 40, 11.2, 6.2 * 1565 / 140, 6.2);
    else { couleur([255, 255, 255]); police(19, true); T("Vérif'Paie PNC", 40, 17); }
    police(9.5); doc.setTextColor(255, 214, 228); T("Contrôle des bulletins de paie · accord collectif PNC Air France", 40, 24);
    police(9); doc.setTextColor(255, 255, 255); T(`Contrôle du ${auj}`, L - M, 17, { align: "right" }); T(`${R.mois} mois contrôlé${R.mois > 1 ? "s" : ""}`, L - M, 23, { align: "right" });

    let y = 47;
    couleur(ROSE); police(15, true); T("BILAN DE CONTRÔLE SUR PLUSIEURS MOIS", M, y); y += 7;
    const bloc = (x, w, titre, lignes) => {
      doc.setFillColor(...ROSE_CLAIR); doc.roundedRect(x, y, w, 25, 2.5, 2.5, "F");
      couleur(FRAMBOISE); police(8, true); T(titre.toUpperCase(), x + 4, y + 6);
      lignes.forEach((l, i) => { couleur(i === 0 ? TEXTE : MUET); police(i === 0 ? 10.5 : 9, i === 0); T(l, x + 4, y + 12.5 + i * 5.2); });
    };
    const w2 = (L - 2 * M - 6) / 2;
    bloc(M, w2, "Salarié", [nomComplet || "Nom Prénom : à compléter", `Matricule : ${id.matricule || "à compléter"}`, `Base : ${id.base || "-"}`]);
    bloc(M + w2 + 6, w2, "Période contrôlée", [`Bulletins de ${periode}`, `${R.mois} mois contrôlé${R.mois > 1 ? "s" : ""} avec l'EP4`, `${R.conformes} mois conforme${R.conformes > 1 ? "s" : ""}`]);
    y += 31;

    const [fond, trait] = R.ecarts ? [ROUGE_CLAIR, ROUGE] : R.verif ? [ORANGE_CLAIR, ORANGE] : [VERT_CLAIR, VERT];
    doc.setFillColor(...fond); doc.setDrawColor(...trait); doc.setLineWidth(0.6); doc.roundedRect(M, y, L - 2 * M, 17, 2.5, 2.5, "FD");
    doc.setFillColor(...trait); doc.circle(M + 9, y + 8.5, 4.2, "F");
    couleur([255, 255, 255]); police(11, true); T(R.ecarts || R.verif ? "!" : "OK", M + 9, y + 10.2, { align: "center" });
    couleur(trait); police(13, true);
    T(R.ecarts ? `${R.ecarts} écart${R.ecarts > 1 ? "s" : ""} · ${VP.fmtE(R.defaveur)} en ma défaveur${R.faveur ? ` (${VP.fmtE(R.faveur)} en ma faveur)` : ""}` : R.verif ? `Aucun écart · ${R.verif} point${R.verif > 1 ? "s" : ""} à vérifier` : "Bulletins conformes sur la période", M + 17, y + 7.5);
    couleur(TEXTE); police(9);
    T(`${R.mois} mois contrôlés : ${R.conformes} conforme${R.conformes > 1 ? "s" : ""}, ${R.ecarts} écart${R.ecarts > 1 ? "s" : ""}, ${R.verif} point${R.verif > 1 ? "s" : ""} à vérifier.${R.rappels ? ` Rappels d'anciens mois reçus : ${VP.fmtE(R.rappels)}.` : ""}`, M + 17, y + 13.2);
    y += 25;

    const tableau = opts => {
      doc.autoTable(Object.assign({
        startY: y, margin: { left: M, right: M, bottom: 22, top: 22 }, theme: "grid", rowPageBreak: "avoid",
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.8, textColor: TEXTE, lineColor: BORD, lineWidth: 0.15, valign: "middle" },
        headStyles: { fillColor: PRUNE, textColor: 255, fontStyle: "bold", fontSize: 8.5 },
        alternateRowStyles: { fillColor: [252, 248, 250] }
      }, opts));
      y = doc.lastAutoTable.finalY + 6;
    };
    const resultat = l => {
      if (!l.bulletins.length) return "Bulletin manquant";
      if (!l.v) return `EP4 de ${nm(l.ymA)} manquante`;
      const nE = l.v.resultats.filter(r => r.statut === "ecart").length, nV = l.v.resultats.filter(r => r.statut === "verif").length;
      return nE ? `${nE} écart${nE > 1 ? "s" : ""}${nV ? `, ${nV} à vérifier` : ""}` : nV ? `${nV} à vérifier` : "Conforme";
    };
    couleur(PRUNE); police(11, true); T("Synthèse par mois", M, y); y += 3;
    tableau({
      head: [["Bulletin", "Activité (EP4)", "Résultat", "En ma défaveur", "Rappels d'anciens mois"]],
      body: o.lignes.map(l => [propre(nm(l.ymP)), propre(l.ep4 ? nm(l.ymA) : "-"), propre(resultat(l)),
        propre(l.v && l.v.synthese.enDefaveur ? VP.fmtE(l.v.synthese.enDefaveur) : "-"), propre(l.rappels && l.rappels.n ? (Math.abs(l.rappels.total) >= 0.01 ? VP.fmtE(l.rappels.total) : "solde nul") : "-")]),
      foot: [[propre(`Total (${R.mois} mois)`), "", "", propre(R.defaveur ? VP.fmtE(R.defaveur) : "-"), propre(R.rappels ? VP.fmtE(R.rappels) : "-")]],
      footStyles: { fillColor: ROSE_CLAIR, textColor: PRUNE, fontStyle: "bold" },
      columnStyles: { 3: { halign: "right" }, 4: { halign: "right" } },
      didParseCell: d => { if (d.section === "body" && d.column.index === 2) { const t = String(d.cell.raw); d.cell.styles.textColor = /écart/.test(t) ? ROUGE : /vérifier/.test(t) ? ORANGE : /Conforme/.test(t) ? VERT : MUET; d.cell.styles.fontStyle = "bold"; } }
    });

    const aDetailler = o.lignes.filter(l => l.v && l.v.resultats.some(r => r.statut === "ecart" || r.statut === "verif"));
    if (aDetailler.length) {
      y = place(y, 20);
      couleur(PRUNE); police(11, true); T("Détail des écarts et des points à vérifier", M, y); y += 3;
      for (const l of aDetailler) {
        const rs = l.v.resultats.filter(r => r.statut === "ecart" || r.statut === "verif");
        y = place(y, Math.min(70, 22 + rs.length * 17));   // titre du mois, en-tête et au moins une ligne sur la même page
        couleur(FRAMBOISE); police(9.5, true); T(`Bulletin de ${nm(l.ymP)} (activité de ${nm(l.ymA)})`, M, y + 3); y += 5;
        tableau({
          head: [["", "Élément contrôlé", "Attendu", "Payé", "Écart"]],
          body: rs.map(r => [propre(STATUT[r.statut][0]), propre(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), propre(r.attendu || "-"), propre(r.paye || "-"),
            propre(r.statut === "ecart" && r.impact ? `${r.impact > 0 ? "" : "-"}${VP.fmtE(Math.abs(r.impact))}${r.estime ? "\n(estimation)" : ""}` : "-")]),
          columnStyles: { 0: { cellWidth: 20, fontStyle: "bold" }, 1: { cellWidth: 72 }, 2: { cellWidth: 32 }, 3: { cellWidth: 34 }, 4: { halign: "right", cellWidth: 20 } },
          didParseCell: d => { if (d.section === "body" && d.column.index === 0) d.cell.styles.textColor = rs[d.row.index].statut === "ecart" ? ROUGE : ORANGE; }
        });
      }
    }
    y = place(y, 20);
    police(8.5); couleur(MUET);
    doc.text(doc.splitTextToSize(propre("Chaque mois peut faire l'objet d'une demande de régularisation détaillée, à télécharger depuis l'outil (bouton « Voir le détail »). Un salaire se réclame dans un délai de 3 ans (art. L3245-1 du Code du travail)."), L - 2 * M), M, y);

    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setDrawColor(...BORD); doc.setLineWidth(0.3); doc.line(M, H - 14, L - M, H - 14);
      couleur(MUET); police(7.5);
      T("Contrôle réalisé avec Vérif'Paie PNC (UNAC) · outil d'aide sans valeur contractuelle : seul le bulletin de paie fait foi.", M, H - 9.5);
      T(`${i} / ${n}`, L - M, H - 9.5, { align: "right" });
    }
    const nom = `Verif-Paie_bilan_${premier ? premier.ymP : ""}_${dernier ? dernier.ymP : ""}.pdf`;
    if (o.retourBlob) return { blob: doc.output("blob"), nom };
    doc.save(nom);
    return { nom };
  }

  root.RapportPDF = { generer, genererBilan };
})(window);
