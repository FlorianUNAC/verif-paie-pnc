/* Documents PDF dans la charte UNAC (visuels de Yanis), rédigés au nom du délégué en charge du dossier :
 * analyse remise à l'adhérent, courrier à la gestion PNC (signé par l'adhérent ou par le délégué), bilan sur plusieurs mois.
 * Fond gris, bandeaux framboise en aplat, titres Novotype convertis en contours, textes SFR, pastilles de statut.
 * Générés dans le navigateur avec jsPDF : rien n'est envoyé. */
(function (root) {
  "use strict";
  const M = 16, L = 210, H = 297;
  const FR = [179, 56, 103], FR_PALE = [236, 214, 223], FOND = [235, 235, 235], ENCRE = [58, 56, 60], GRIS = [118, 113, 116], BLANC = [255, 255, 255],
    VERT = [36, 150, 62], ROUGE = [192, 32, 46], JAUNE = [255, 237, 0], FILET = [220, 214, 217], ROSE_TXT = [255, 226, 236], GRIS_CLAIR = [168, 162, 165];
  const LIBELLE = { ok: "Conforme", ecart: "Écart", verif: "À vérifier", info: "Information" };
  const ORDRE = ["Primes de vol", "Heures supplémentaires", "Concordance EP4 ↔ bulletin", "Immobilisations sol et délégation", "Contrôle de l'EP4", "Éléments fixes", "Absences", "Arrêt maladie", "Calcul des lignes", "Totaux", "Cotisations et DFS", "Prélèvement à la source", "À savoir"];
  const DOMAINES = { "Primes de vol": "primes de vol", "Heures supplémentaires": "heures supplémentaires", "Concordance EP4 ↔ bulletin": "concordance entre l'EP4 et le bulletin",
    "Immobilisations sol et délégation": "immobilisations sol et délégation", "Contrôle de l'EP4": "cohérence de l'EP4", "Éléments fixes": "éléments fixes", "Absences": "absences",
    "Arrêt maladie": "arrêt maladie et indemnités journalières", "Calcul des lignes": "calcul de chaque ligne (quantité × taux)", "Totaux": "totaux du bulletin", "Cotisations et DFS": "assiette et calcul des cotisations (DFS)", "Prélèvement à la source": "prélèvement à la source de l'impôt" };
  // Les conseils « Demandez… » s'adressent à l'adhérent : le délégué s'en charge, on les retire des documents
  const courrier = t => String(t || "").replace(/\s*Demandez[^.]*\./g, "").trim();
  const nomComplet = p => [p && p.prenom, p && p.nom].filter(Boolean).join(" ");
  const pluriel = (n, s, p) => `${n} ${n > 1 ? (p || s + "s") : s}`;
  // « de » ou « d' » devant un mois (d'avril, d'août, d'octobre)
  const de = m => (/^[aeiouyàâéèêîôûh]/i.test(String(m)) ? "d'" : "de ") + m;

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
  // Date limite de réclamation (3 ans) à partir de la date de paie
  function delaiReclamation(o) {
    const pl = String(o.payeLe || "").match(/(\d\d)\/(\d\d)\/(\d{4})/);
    if (pl) return `jusqu'au ${pl[1]}/${pl[2]}/${+pl[3] + 3}`;
    return `jusqu'à fin ${root.VP.ymLong(root.VP.ymAjoute(o.ymPaie, 36))}`;
  }
  function nomFichier(parties) { return parties.filter(Boolean).join("_").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9_.-]+/g, "-") + ".pdf"; }

  /* ---------- Boîte à outils de mise en page (charte) ---------- */
  function outils(doc, sousTitre, piedTxt) {
    const c = { doc, y: 0 };
    c.P = s => String(s ?? "").replace(/'/g, "’").replace(/ /g, " ").replace(/−/g, "-").replace(/↔/g, "/").replace(/→/g, "-").replace(/≠/g, "différent de").replace(/[✓≤≥]/g, "");
    c.police = (t, g) => { doc.setFont("VPT1", g ? "bold" : "normal"); doc.setFontSize(t); };
    c.coul = k => doc.setTextColor(k[0], k[1], k[2]);
    c.T = (t, x, y, o) => doc.text(c.P(t), x, y, o);
    c.fond = () => { doc.setFillColor(...FOND); doc.rect(0, 0, L, H, "F"); };
    c.entete = () => { titre(doc, "entete", M, 13, 8.5, FR); c.police(8); c.coul(GRIS); c.T(sousTitre, L - M, 13, { align: "right" }); };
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
      titre(doc, "entete", M, 16, 9.5, BLANC);
      if (logo) doc.addImage(logo, "PNG", L - M - 18, 8, 18, 19.8);
      const t = hauteur >= 66 ? 32 : 28;
      titre(doc, cle1, M, hauteur - 28, t, BLANC);
      titre(doc, cle2, M, hauteur - 16.5, t, BLANC);
      c.police(10.5); c.coul(BLANC); c.T(sous, M, hauteur - 7);
      c.y = hauteur + 11;
    };
    // Deux cartouches blancs côte à côte : [étiquette, (x, y) => dessin]
    c.cartouches = (gauche, droite, hB = 31) => {
      const w2 = (L - 2 * M - 6) / 2, yB = c.y;
      doc.setFillColor(...BLANC); doc.roundedRect(M, yB, w2, hB, 3, 3, "F"); doc.roundedRect(M + w2 + 6, yB, w2, hB, 3, 3, "F");
      [[gauche, M + 5], [droite, M + w2 + 11]].forEach(([[cle, dessin], x]) => { titre(doc, cle, x, yB + 7, 7, FR); dessin(x, yB); });
      c.y = yB + hB + 7;
    };
    // Cartouche de l'adhérent
    c.blocAdherent = (id, ligne3) => ["adherent", (x, y) => {
      c.nom(x, y + 14, id, 11);
      c.police(8.5); c.coul(GRIS);
      c.T(`Matricule ${id.matricule || "à compléter"} · base ${id.base || "-"}`, x, y + 20);
      if (ligne3) c.T(ligne3, x, y + 25);
    }];
    // Cartouche du délégué en charge
    c.blocDelegue = (d, ligne3) => ["suivi-par", (x, y) => {
      if (d && nomComplet(d)) c.nom(x, y + 14, d, 11); else { c.police(11, true); c.coul(ENCRE); c.T("Vos délégués UNAC", x, y + 14); }
      c.police(8.5); c.coul(GRIS);
      const contact = d ? [d.tel, d.email].filter(Boolean).join(" · ") : "";
      c.T(d && nomComplet(d) ? (d.mandat || "Délégué UNAC") : "Section Air France", x, y + 20);
      c.T(contact || ligne3 || "", x, y + 25);
    }];
    // Bandeau de chiffres clés (framboise pâle)
    c.chiffres = cles => {
      c.place(30);
      doc.setFillColor(...FR_PALE); doc.rect(0, c.y, L, 26, "F");
      const col = (L - 2 * M) / cles.length;
      cles.forEach(([val, lib], i) => {
        const cx = M + col * i + col / 2;
        c.police(val.length > 6 ? 17 : 21, true); c.coul(FR); c.T(val, cx, c.y + 13, { align: "center" });
        c.police(8.5); c.coul(ENCRE);
        doc.text(doc.splitTextToSize(c.P(lib), col - 4), cx, c.y + 19.5, { align: "center" });
      });
      c.y += 32;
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
    c.tableau = (opts, ecart = 8) => {
      const surDessin = opts.didDrawCell;
      doc.autoTable(Object.assign({
        startY: c.y, margin: { left: M, right: M, top: 22, bottom: 18 }, theme: "plain", rowPageBreak: "avoid", showFoot: "lastPage",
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
      c.y = doc.lastAutoTable.finalY + ecart;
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
    // Tableau des écarts (attendu, payé, montant)
    c.tableauEcarts = (ecarts, s, VP, qui) => {
      c.tableau({
        showHead: "everyPage", showFoot: "lastPage",
        head: [["Élément vérifié", "Attendu", "Payé", "Écart"]],
        body: ecarts.map(r => [c.P(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), c.P(r.attendu || "-"), c.P(r.paye || "-"), c.P(r.impact ? `${r.impact > 0 ? "" : "-"}${VP.fmtE(Math.abs(r.impact))}${r.estime ? "\n(estimation)" : ""}` : "-")]),
        foot: s.enDefaveur || s.enFaveur ? [[c.P(s.enFaveur && !s.enDefaveur ? `Total en ${qui} faveur` : `Total en ${qui} défaveur`), "", "", c.P(VP.fmtE(s.enDefaveur || s.enFaveur))]] : undefined,
        columnStyles: { 0: { cellWidth: 78, fontStyle: "bold" }, 1: { cellWidth: 38 }, 2: { cellWidth: 38 }, 3: { halign: "right", fontStyle: "bold", textColor: FR } },
        didParseCell: d => { if (d.column.index === 3) d.cell.styles.halign = "right"; if (d.section === "body" && d.column.index === 0) d.cell.styles.textColor = BLANC; },
        didDrawCell: d => { if (d.section === "body" && d.column.index === 0) { const r = ecarts[d.row.index]; c.celluleTitre(d, r.titre, r.ref); } }
      });
    };
    // Signature du délégué (prénom en gras, nom en normal, mandat et coordonnées)
    c.signatureDelegue = d => {
      c.place(18);
      if (d && nomComplet(d)) {
        c.nom(M, c.y + 2, d, 11);
        c.police(8.5); c.coul(GRIS);
        c.T([d.mandat || "Délégué UNAC", d.tel, d.email].filter(Boolean).join(" · "), M, c.y + 7.5);
      } else { c.police(11, true); c.coul(ENCRE); c.T("Vos délégués UNAC", M, c.y + 2); c.police(8.5); c.coul(GRIS); c.T("Section Air France", M, c.y + 7.5); }
      c.y += 14;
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
        c.T(piedTxt, M, H - 8);
        c.T(`${i} / ${n}`, L - M, H - 8, { align: "right" });
      }
    };
    return c;
  }

  // Annexes communes : détail des vérifications et recalcul de l'EP4
  function annexes(c, o, v, numeroter) {
    const doc = c.doc, P = c.P, VP = root.VP, A = v.attendu, mAct = VP.ymLong(o.ymActivite);
    c.bandeau("detail-verif", numeroter ? "Annexe 1" : "");
    // Un tableau par domaine : l'intitulé du domaine reste toujours avec ses premières lignes
    const groupes = ORDRE.map(g => [g, v.resultats.filter(r => r.groupe === g)]).filter(([, rs]) => rs.length);
    groupes.forEach(([g, rs], i) => {
      c.place(i ? 24 : 30);
      const lignes = [[{ content: P(g), colSpan: 3, styles: { fillColor: FR_PALE, textColor: FR, fontStyle: "bold", fontSize: 8.5 } }]], refs = [null];
      rs.forEach(r => { lignes.push([P(r.titre + (r.ref ? `\nRéf. : ${r.ref}` : "")), P(LIBELLE[r.statut] || ""), P(courrier(r.detail))]); refs.push(r); });
      c.tableau({
        head: i ? [] : [["Point vérifié", "Résultat", "Détail"]], body: lignes, showHead: "firstPage",
        columnStyles: { 0: { cellWidth: 66, fontSize: 8, fontStyle: "bold" }, 1: { cellWidth: 24 }, 2: { fontSize: 7.5, textColor: GRIS } },
        didParseCell: d => { if (d.section === "body" && refs[d.row.index] && d.column.index <= 1) d.cell.styles.textColor = BLANC; },
        didDrawCell: d => {
          const r = refs[d.row.index];
          if (d.section !== "body" || !r) return;
          if (d.column.index === 0) c.celluleTitre(d, r.titre, r.ref, 8);
          if (d.column.index === 1) c.pastille(d.cell.x + 2.2, d.cell.y + d.cell.height / 2, r.statut, true);
        }
      }, i === groupes.length - 1 ? 8 : 0);
    });

    const R = A.recalcul;
    if (!(o.avecEP4 && R && R.lignes.length)) return;
    c.bandeau("recalcul", numeroter ? "Annexe 2" : "", 50);
    c.paragraphe(`Chaque vol de l'EP4 ${de(mAct)} a été recalculé selon l'accord (temps de vol de référence + forfait d'étape, TSV, temps d'absence, nuit à 50 %, vols de plus de 10 h) et comparé aux valeurs de l'EP4.`, 8.5, false, GRIS);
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

  // Volume du travail de vérification d'un mois
  function travail(v, o) {
    const R = v.attendu && v.attendu.recalcul;
    const vols = R && o.avecEP4 !== false ? R.lignes.filter(x => !x.autreMois).length : 0;
    return { vols, rotations: vols && R ? R.rotations.length : 0, points: v.resultats.filter(r => r.statut !== "info").length,
      groupes: ORDRE.filter(g => DOMAINES[g] && v.resultats.some(r => r.groupe === g)) };
  }

  /* ---------- Un mois : analyse remise à l'adhérent ou courrier à la gestion PNC ---------- */
  async function generer(o) {
    const jsPDF = await bibliotheque();
    const VP = root.VP, v = o.verification, s = v.synthese, A = v.attendu, id = o.identite || {}, d = o.delegue && nomComplet(o.delegue) ? o.delegue : null;
    const ecarts = v.resultats.filter(r => r.statut === "ecart"), verifs = v.resultats.filter(r => r.statut === "verif");
    const genre = ecarts.length ? "regul" : (verifs.length ? "precisions" : "conforme");
    const type = o.type === "courrier" && genre !== "conforme" ? "courrier" : "analyse";
    const parDelegue = o.signataire === "delegue" && !!d;
    const mPaie = VP.ymLong(o.ymPaie), mAct = VP.ymLong(o.ymActivite), auj = new Date().toLocaleDateString("fr-FR");
    const nomDoc = type === "analyse" ? "Analyse du bulletin de paie" : genre === "regul" ? "Demande de régularisation" : "Demande de précisions";
    const logo = await image("img/logo-unac-blanc.png").catch(() => null);
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    await policesCharte(doc);
    doc.setProperties({ title: `${nomDoc} - ${nomComplet(id) || "adhérent"} - ${mPaie}`, subject: `Bulletin de paie ${de(mPaie)}`, author: d ? `${nomComplet(d)}, ${d.mandat || "Délégué UNAC"}` : "UNAC Section Air France", creator: "UNAC Section Air France" });
    const ref = o.exemple ? "Exemple fictif, données inventées" : (o.ref ? `Dossier n° ${o.ref}` : "");
    const pied = [ref, d ? `suivi par ${nomComplet(d)}, ${(d.mandat || "Délégué UNAC").replace(/^./, x => x.toLowerCase())}` : "UNAC Section Air France"].filter(Boolean).join(" · ");
    const exPrefixe = o.exemple ? "Exemple fictif · " : "";
    const c = outils(doc, `${nomDoc} · ${mPaie}`, pied), P = c.P;
    const T = travail(v, o), nPts = T.points;
    const bilanTxt = `${pluriel(nPts, "point vérifié", "points vérifiés")} : ${pluriel(s.ok, "conforme")}, ${pluriel(s.ecarts, "écart")}, ${s.verif} à faire confirmer.`;
    const lignePoste = `${o.emploi || "PNC"}${o.echelon ? ` · échelon ${o.echelon}` : ""} · ${A.regime === "LC" ? "long-courrier" : "moyen-courrier"}`;

    if (type === "analyse") {
      c.couverture("analyse", "de-bulletin", `${exPrefixe}Bulletin ${de(mPaie)} · activité ${de(mAct)}${o.ref ? ` · dossier n° ${o.ref}` : ""}`, logo);
      c.cartouches(c.blocAdherent(id, lignePoste), c.blocDelegue(d, `Analyse du ${auj}`));
      c.paragraphe(id.prenom ? `Bonjour ${id.prenom},` : "Bonjour,");
      c.paragraphe(o.avecEP4
        ? `À votre demande, j'ai examiné votre bulletin de paie ${de(mPaie)}. Je l'ai rapproché, vol par vol, de votre EP4 ${de(mAct)}, j'ai recalculé vos heures créditées, vos primes de vol et vos heures supplémentaires selon l'accord collectif PNC 2023-2028, puis j'ai vérifié une à une les lignes de votre bulletin. Voici mes conclusions.`
        : `À votre demande, j'ai examiné votre bulletin de paie ${de(mPaie)} (activité ${de(mAct)}). J'ai recalculé vos éléments de rémunération selon l'accord collectif PNC 2023-2028, puis j'ai vérifié une à une les lignes de votre bulletin. Voici mes conclusions.`);
      c.y += 2;
      if (genre === "regul") c.message(`J'ai relevé ${pluriel(ecarts.length, "écart")} : ${s.enDefaveur ? `${VP.fmtE(s.enDefaveur)} en votre défaveur` : `${VP.fmtE(s.enFaveur)} en votre faveur`}${s.enDefaveur && s.enFaveur ? ` (et ${VP.fmtE(s.enFaveur)} en votre faveur)` : ""}`, bilanTxt, true, FR);
      else if (genre === "precisions") c.message(`${pluriel(verifs.length, "point mérite", "points méritent")} une confirmation de la gestion PNC`, `Aucune erreur chiffrée. ${bilanTxt}`, true);
      else c.message("Votre bulletin est conforme", bilanTxt, false);

      // Travail effectué
      c.bandeau("verifications", "", 62);
      c.chiffres(T.vols ? [[String(T.vols), "vols rapprochés un par un"], [String(T.rotations), T.rotations > 1 ? "rotations recalculées" : "rotation recalculée"], [String(o.nbLignes || "-"), "lignes de paie vérifiées"], [String(nPts), "points de l'accord contrôlés"]]
        : [[String(o.nbLignes || "-"), "lignes de paie vérifiées"], [String(nPts), "points de l'accord contrôlés"], [String(T.groupes.length), "domaines de rémunération"]]);
      if (T.groupes.length) c.paragraphe(`Domaines vérifiés : ${T.groupes.map(g => DOMAINES[g]).join(", ")}.`, 9.5);
      if (T.vols) c.paragraphe("Pour chaque vol, j'ai recalculé le temps de vol de référence, le forfait d'étape, le temps de service et les heures de nuit, puis comparé le résultat aux heures créditées de l'EP4 et aux primes payées sur le bulletin. Le détail de chaque vérification figure en annexe.", 9.5, false, GRIS);
      else c.paragraphe("Le détail de chaque vérification figure en annexe.", 9.5, false, GRIS);
      c.y += 3;

      if (ecarts.length) {
        c.bandeau("ecarts", "", Math.min(120, 40 + ecarts.length * 17)); c.tableauEcarts(ecarts, s, VP, "votre");
        if (s.net && s.enDefaveur) c.paragraphe(`Ces montants sont bruts. Une fois régularisés, ils seront soumis aux cotisations salariales (environ ${VP.fmtN(s.net.tauxCotis)} % sur ce bulletin)${s.net.tauxPAS !== null ? ` et au prélèvement à la source au taux de ${VP.fmtN(s.net.tauxPAS)} %` : ""} : vous percevrez environ ${VP.fmtE(s.net.montant)} net.`, 9.5, false, GRIS);
      }
      if (verifs.length) { c.bandeau("points"); verifs.forEach(r => c.point(r, courrier(r.detail))); c.y += 4; }

      // Suite à donner
      c.bandeau("suite", "", 44);
      const demande = genre === "regul" ? "demande de régularisation" : "demande de précisions";
      const pieces = `votre bulletin ${de(mPaie)}${o.avecEP4 ? ` et votre EP4 ${de(mAct)}` : ""}`;
      if (genre === "conforme") c.paragraphe(`Votre bulletin ne nécessite aucune démarche. Je vous conseille de conserver cette analyse avec ${pieces} : un élément de salaire peut être réclamé pendant trois ans (article L3245-1 du Code du travail).`);
      else if (parDelegue) {
        c.paragraphe(`Je transmets moi-même la ${demande} à la gestion PNC, avec ${pieces}. Je vous tiendrai informé(e) de sa réponse et je relancerai si nécessaire.`);
        c.paragraphe(`Pour mémoire, ces éléments peuvent être réclamés ${delaiReclamation(o)} (article L3245-1 du Code du travail).`, 9.5, false, GRIS);
      } else {
        c.paragraphe(`Je vous ai préparé une ${demande} adressée à la gestion PNC, que je vous remets avec cette analyse. Il vous suffit de la signer et de la transmettre depuis EasyRH (Je contacte mon service gestion), avec ${pieces}.`);
        c.paragraphe(`Tenez-moi informé(e) de la réponse : je relancerai la gestion PNC si nécessaire. Ces éléments peuvent être réclamés ${delaiReclamation(o)} (article L3245-1 du Code du travail).`);
      }
      c.y += 2;
      c.place(30);
      c.paragraphe("Je reste à votre disposition pour en parler, à la permanence ou par téléphone.");
      c.paragraphe("Bien cordialement,");
      c.y += 3;
      c.signatureDelegue(d);
      if (c.y > 150) c.page(); else c.y += 10;   // les annexes suivent la lettre, sans page presque vide
      annexes(c, o, v, true);
      c.questions(`${o.ref ? `Dossier n° ${o.ref}` : "Votre dossier"}${d ? ` · suivi par ${nomComplet(d)}${d.tel ? `, ${d.tel}` : ""}` : ""}. Conservez cette analyse avec votre bulletin et votre EP4.`);
    } else {
      // Courrier à la gestion PNC, signé par l'adhérent (préparé par le délégué) ou par le délégué lui-même
      const qui = parDelegue ? "sa" : "ma";
      c.couverture("demande", genre === "regul" ? "de-regularisation" : "de-precisions", `${exPrefixe}Bulletin ${de(mPaie)} · activité ${de(mAct)} · ${auj}`, logo);
      c.cartouches(["salarie", (x, y) => {
        c.nom(x, y + 14, id, 11);
        c.police(8.5); c.coul(GRIS);
        c.T(`Matricule ${id.matricule || "à compléter"} · base ${id.base || "-"}`, x, y + 20);
        c.T(lignePoste, x, y + 25);
      }], ["periode-et", (x, y) => {
        c.police(11, true); c.coul(ENCRE); c.T(`Bulletin ${de(mPaie)}`, x, y + 14);
        c.police(8.5); c.coul(GRIS);
        c.T(`${o.payeLe ? `Payé le ${o.payeLe} · ` : ""}activité ${de(mAct)}${o.avecEP4 ? " (EP4)" : ""}`, x, y + 20);
        if (A.pvei) c.T(`Valeur de la prime de vol : ${VP.fmtE(A.pvei)}`, x, y + 25);
      }]);
      if (genre === "regul") c.message(`${pluriel(ecarts.length, "écart")} · ${s.enDefaveur ? `${VP.fmtE(s.enDefaveur)} en ${qui} défaveur` : `${VP.fmtE(s.enFaveur)} en ${qui} faveur`}${s.enDefaveur && s.enFaveur ? ` (${VP.fmtE(s.enFaveur)} en ${qui} faveur)` : ""}`, bilanTxt, true, FR);
      else c.message(`${pluriel(verifs.length, "point")} à confirmer par la gestion PNC`, bilanTxt, true);

      c.police(8.5); c.coul(GRIS); c.T(parDelegue ? "À l'attention du service gestion PNC · Air France" : "À l'attention du service gestion PNC · Air France (EasyRH › Je contacte mon service gestion)", M, c.y); c.y += 7;
      c.paragraphe("Madame, Monsieur,");
      if (parDelegue) {
        const mandat = (d.mandat || "Délégué UNAC").replace(/^./, x => x.toLowerCase());
        c.paragraphe(`En ma qualité de ${mandat}, j'accompagne ${nomComplet(id) || "l'adhérent"}${id.matricule ? ` (matricule ${id.matricule})` : ""} dans la vérification de son bulletin de paie ${de(mPaie)}. Après rapprochement de ce bulletin${o.avecEP4 ? ` avec son EP4 ${de(mAct)}` : ""} et recalcul selon les règles de l'accord collectif PNC 2023-2028, ${genre === "regul" ? "je constate les écarts suivants." : "je vous remercie de me confirmer les points suivants."}`);
      } else {
        c.paragraphe(`Après vérification de mon bulletin de paie ${de(mPaie)}${o.avecEP4 ? ` au regard de mon EP4 ${de(mAct)}` : ` (activité ${de(mAct)})`} et des règles de rémunération de l'accord collectif PNC 2023-2028, ${genre === "regul" ? "je constate les écarts suivants." : "je vous remercie de me confirmer les points suivants."}`);
      }
      c.y += 3;
      if (ecarts.length) { c.bandeau("ecarts", "", Math.min(120, 40 + ecarts.length * 17)); c.tableauEcarts(ecarts, s, VP, qui); }
      if (verifs.length) {
        c.bandeau("points");
        if (ecarts.length) c.paragraphe(`Je vous remercie également de me confirmer les points suivants :`, 9.5, false, GRIS);
        verifs.forEach(r => c.point(r, courrier(r.detail)));
        c.y += 4;
      }
      c.place(24);
      c.paragraphe(`Je vous remercie de bien vouloir ${ecarts.length ? `procéder à la régularisation de ces éléments sur ${parDelegue ? "sa" : "ma"} prochaine paie ou, à défaut, ` : ""}m'indiquer le détail de votre calcul. Pour mémoire, l'action en paiement du salaire se prescrit par trois ans (article L3245-1 du Code du travail).`);
      const poss = parDelegue ? "son" : "mon";
      c.paragraphe(`Pièces jointes : bulletin de paie ${de(mPaie)}${o.avecEP4 ? ` ; EP4 ${de(mAct)}` : ""}${o.avecIJ ? " ; relevé(s) d'indemnités journalières de l'Assurance Maladie" : ""} ; détail des vérifications en annexe.`.replace("bulletin de paie", `${poss} bulletin de paie`).replace("; EP4", `; ${poss} EP4`), 9.5, false, GRIS);
      if (!parDelegue && d) c.paragraphe(`Dossier suivi par ${nomComplet(d)}, ${(d.mandat || "Délégué UNAC").replace(/^./, x => x.toLowerCase())}${d.tel ? ` (${d.tel})` : ""}.`, 9.5, false, GRIS);
      if (c.y + (parDelegue ? 32.5 : 28) > H - 13) c.page();   // formule de politesse, date, nom et signature restent ensemble
      c.paragraphe("Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.");
      c.y += 2;
      c.police(10); c.coul(ENCRE); c.T(`Fait le ${auj}`, M, c.y + 6);
      const xs = L - M - 74, signe = parDelegue ? d : id;
      c.nom(xs, c.y, signe, 10.5);
      if (parDelegue) { c.police(8); c.coul(GRIS); c.T([d.mandat || "Délégué UNAC", d.tel].filter(Boolean).join(" · "), xs, c.y + 4.5); c.y += 4.5; }
      doc.setFillColor(...BLANC); doc.roundedRect(xs, c.y + 3, 74, 16, 3, 3, "F");
      c.police(7.5); c.coul(GRIS); c.T("Signature", xs + 4, c.y + 8);
      c.y += 22;
      c.page();
      annexes(c, o, v, true);
    }

    c.pieds();
    const nom = nomFichier(["UNAC", type === "analyse" ? "Analyse" : genre === "regul" ? "Demande-regularisation" : "Demande-precisions", o.ymPaie, (id.nom || "").toUpperCase(), id.prenom]);
    if (o.retourBlob) return { blob: doc.output("blob"), nom, genre, type };
    doc.save(nom);
    return { nom, genre, type };
  }

  /* ---------- Bilan sur plusieurs mois ---------- */
  async function genererBilan(o) {
    const jsPDF = await bibliotheque();
    const VP = root.VP, R = o.resume, id = o.identite || {}, nm = o.nomMois, d = o.delegue && nomComplet(o.delegue) ? o.delegue : null;
    const C = o.lignes.filter(l => l.bulletins.length);
    const premier = C[0], dernier = C[C.length - 1];
    const periode = premier ? (premier === dernier ? nm(premier.ymP) : `${nm(premier.ymP)} à ${nm(dernier.ymP)}`) : "";
    const auj = new Date().toLocaleDateString("fr-FR");
    const logo = await image("img/logo-unac-blanc.png").catch(() => null);
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    await policesCharte(doc);
    doc.setProperties({ title: `Bilan des bulletins de paie - ${nomComplet(id) || "adhérent"} - ${periode}`, subject: `Bulletins de paie ${de(periode)}`, author: d ? `${nomComplet(d)}, ${d.mandat || "Délégué UNAC"}` : "UNAC Section Air France", creator: "UNAC Section Air France" });
    const pied = [o.ref ? `Dossier n° ${o.ref}` : "", d ? `suivi par ${nomComplet(d)}, ${(d.mandat || "Délégué UNAC").replace(/^./, x => x.toLowerCase())}` : "UNAC Section Air France"].filter(Boolean).join(" · ");
    const c = outils(doc, `Bilan de la période · ${periode}`, pied), P = c.P;

    // Volume du travail sur la période
    const W = { vols: 0, points: 0 };
    o.lignes.forEach(l => { if (l.v) { const t = travail(l.v, { avecEP4: !!l.ep4 }); W.vols += t.vols; W.points += t.points; } });

    c.couverture("bilan", "periode", `Bulletins ${de(periode)}${o.ref ? ` · dossier n° ${o.ref}` : ""}`, logo, 66);
    c.cartouches(c.blocAdherent(id, `${pluriel(R.mois, "bulletin vérifié", "bulletins vérifiés")}`), c.blocDelegue(d, `Bilan du ${auj}`));
    c.paragraphe(id.prenom ? `Bonjour ${id.prenom},` : "Bonjour,");
    const nPartiel = o.lignes.filter(l => l.v && l.partiel).length, nSans = o.lignes.filter(l => l.v && l.sansActivite).length;
    const precis = [nSans ? `${nSans} mois sans activité, donc sans EP4` : "", nPartiel ? `${nPartiel} mois dont l'EP4 manque, vérifié${nPartiel > 1 ? "s" : ""} sur le bulletin seul` : ""].filter(Boolean).join(" ; ");
    c.paragraphe(R.mois > 1
      ? `À votre demande, j'ai examiné vos ${R.mois} bulletins de paie ${de(periode)}. J'ai rapproché chacun d'eux, vol par vol, de l'EP4 du mois précédent${precis ? ` (${precis})` : ""}, puis recalculé ses lignes selon l'accord collectif PNC 2023-2028. Voici le bilan de la période.`
      : `À votre demande, j'ai examiné votre bulletin de paie ${de(periode)}. Je l'ai rapproché, vol par vol, de l'EP4 du mois précédent, puis recalculé ses lignes selon l'accord collectif PNC 2023-2028.`);
    c.y += 2;

    c.chiffres([[String(R.mois), "mois vérifiés"], [String(W.vols || "-"), "vols rapprochés"], [String(W.points), "points contrôlés"],
      [String(R.ecarts), R.ecarts > 1 ? "écarts" : "écart"], [R.defaveur ? VP.fmtE(R.defaveur) : "0 €", "en votre défaveur"]]);

    c.message(R.ecarts ? `${pluriel(R.ecarts, "écart")} pour ${VP.fmtE(R.defaveur)} estimés en votre défaveur${R.faveur ? ` (et ${VP.fmtE(R.faveur)} en votre faveur)` : ""}`
      : R.verif ? `Aucun écart chiffré sur la période. ${R.verif} point${R.verif > 1 ? "s" : ""} ${R.verif > 1 ? "méritent" : "mérite"} une confirmation de la gestion PNC.` : "Bulletins conformes sur toute la période",
      R.verif && R.ecarts ? `${R.verif} point${R.verif > 1 ? "s" : ""} à faire confirmer par ailleurs.` : "", R.ecarts || R.verif, R.ecarts ? FR : ENCRE);

    // Synthèse par mois (tableau gardé d'un seul tenant s'il tient sur une page)
    c.bandeau("synthese", "", Math.min(200, 44 + o.lignes.length * 8.4));
    const resultat = l => {
      if (!l.bulletins.length) return ["", "Bulletin manquant", ""];
      if (!l.v) return ["", `EP4 ${de(nm(l.ymA))} manquante`, ""];
      const nE = l.v.resultats.filter(r => r.statut === "ecart").length, nV = l.v.resultats.filter(r => r.statut === "verif").length, pa = l.partiel ? "sans EP4" : "";
      return nE ? ["ecart", `${nE} écart${nE > 1 ? "s" : ""}`, [nV ? `+ ${nV} à vérifier` : "", pa].filter(Boolean).join(" · ")] : nV ? ["verif", `${nV} à vérifier`, pa] : ["ok", "Conforme", pa];
    };
    const corps = o.lignes.map(l => { const [st, txt, extra] = resultat(l); return { st, extra, cells: [P(nm(l.ymP)), P(l.ep4 ? nm(l.ymA) : l.sansActivite ? "aucune activité" : "EP4 manquante"), P(txt),
      P(l.v && l.v.synthese.enDefaveur ? VP.fmtE(l.v.synthese.enDefaveur) : "-"), P(l.rappels && l.rappels.n ? (Math.abs(l.rappels.total) >= 0.01 ? VP.fmtE(l.rappels.total) : "solde nul") : "-")] }; });
    c.tableau({
      head: [["Bulletin", "Activité (EP4)", "Résultat", "En votre défaveur", "Rappels d'anciens mois"]],
      body: corps.map(x => x.cells),
      foot: [["Total", `${R.mois} mois vérifiés`, "", P(R.defaveur ? VP.fmtE(R.defaveur) : "-"), P(R.rappels ? VP.fmtE(R.rappels) : "-")]],
      styles: { font: "VPT1", fontSize: 9, textColor: ENCRE, cellPadding: { top: 2.1, bottom: 2.1, left: 3, right: 3 }, valign: "middle" },
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 34 }, 1: { cellWidth: 34 }, 2: { cellWidth: 44 }, 3: { halign: "right", cellWidth: 30 }, 4: { halign: "right" } },
      didParseCell: d2 => {
        if (d2.column.index >= 3) d2.cell.styles.halign = "right";
        if (d2.section === "body" && d2.column.index === 2 && corps[d2.row.index].st) d2.cell.styles.textColor = BLANC;
      },
      didDrawCell: d2 => {
        if (d2.section === "body" && d2.column.index === 2 && corps[d2.row.index].st) {
          const x = corps[d2.row.index], wp = c.pastille(d2.cell.x + 3, d2.cell.y + d2.cell.height / 2, x.st, true, x.cells[2]);
          if (x.extra) { c.police(8); c.coul(GRIS); doc.text(P(x.extra), d2.cell.x + 3 + wp + 1.6, d2.cell.y + d2.cell.height / 2 + 1.1); }
        }
      }
    });
    c.y += 4;

    // Vérifications effectuées, domaine par domaine, sur toute la période
    const CONTENU = { "Primes de vol": "Primes de vol d'activité, salaire mensuel minimum garanti (SMMG), minimum garanti maladie, garantie mensuelle de rémunération",
      "Heures supplémentaires": "Seuil d'heures supplémentaires et heures sup dues", "Concordance EP4 ↔ bulletin": "Report des PV et des heures créditées de l'EP4 sur le bulletin",
      "Immobilisations sol et délégation": "Journées sol, jours de délégation, prime journée, indemnités kilométriques", "Contrôle de l'EP4": "Coefficient, total des PV et seuil d'heures sup recalculés",
      "Éléments fixes": "Traitement fixe et prime de fonction", "Absences": "Congés payés en SGMM, maintien pendant les absences",
      "Arrêt maladie": "Jours d'arrêt, carence, IJ versées par l'Assurance Maladie, retenue des IJ sur le bulletin", "Calcul des lignes": "Quantité × valeur unitaire = montant, ligne par ligne",
      "Totaux": "Total brut et net avant impôt", "Cotisations et DFS": "Assiette, déduction forfaitaire spécifique (DFS), plafond, retraite CRPN, montant des cotisations",
      "Prélèvement à la source": "Taux, base et montant de l'impôt, net payé" };
    const ctl = o.lignes.filter(l => l.v);
    const domaines = ORDRE.filter(g => CONTENU[g]).map(g => {
      const mois = ctl.filter(l => l.v.resultats.some(r => r.groupe === g));
      const rs = mois.flatMap(l => l.v.resultats.filter(r => r.groupe === g));
      const nE = rs.filter(r => r.statut === "ecart").length, nV = rs.filter(r => r.statut === "verif").length;
      return { g, n: mois.length, pts: rs.length, st: nE ? "ecart" : nV ? "verif" : "ok", txt: nE ? `${nE} écart${nE > 1 ? "s" : ""}` : nV ? `${nV} à vérifier` : "Conforme" };
    }).filter(x => x.n);
    if (domaines.length) {
      c.bandeau("verifications", "", Math.min(150, 40 + domaines.length * 11));
      c.tableau({
        head: [["Domaine", "Ce qui a été vérifié", "Mois", "Résultat"]],
        body: domaines.map(x => [P(x.g), P(CONTENU[x.g]), P(String(x.n)), P(x.txt)]),
        styles: { font: "VPT1", fontSize: 8.4, textColor: ENCRE, cellPadding: { top: 1.5, bottom: 1.5, left: 3, right: 3 }, valign: "middle" },
        columnStyles: { 0: { fontStyle: "bold", cellWidth: 40 }, 1: {}, 2: { halign: "center", cellWidth: 14 }, 3: { cellWidth: 30 } },
        didParseCell: d2 => { if (d2.column.index === 2) d2.cell.styles.halign = "center"; if (d2.section === "body" && d2.column.index === 3) d2.cell.styles.textColor = BLANC; },
        didDrawCell: d2 => { if (d2.section === "body" && d2.column.index === 3) { const x = domaines[d2.row.index]; c.pastille(d2.cell.x + 3, d2.cell.y + d2.cell.height / 2, x.st, true, P(x.txt)); } }
      });
      c.y += 4;
    }

    // Détail par mois
    const aDetailler = o.lignes.filter(l => l.v && l.v.resultats.some(r => r.statut === "ecart" || r.statut === "verif"));
    if (aDetailler.length) {
      c.bandeau("detail");
      c.y += 4;
      for (const l of aDetailler) {
        const n = l.v.resultats.filter(x => x.statut === "ecart" || x.statut === "verif").length;
        c.place(Math.min(70, 22 + n * 17));
        doc.setFillColor(...FR); doc.circle(M + 5, c.y - 1.4, 5, "F");
        c.police(8.5, true); c.coul(BLANC); doc.text(l.ymP.slice(5), M + 5, c.y + 0.3, { align: "center" });
        c.police(12, true); c.coul(FR); c.T(`Bulletin ${de(nm(l.ymP))}`, M + 13, c.y);
        const wT = doc.getTextWidth(P(`Bulletin ${de(nm(l.ymP))}`));
        c.police(9.5); c.coul(GRIS); c.T(`· activité ${de(nm(l.ymA))}`, M + 13 + wT + 2, c.y);
        c.y += 7;
        for (const r of l.v.resultats.filter(x => x.statut === "ecart" || x.statut === "verif"))
          c.point(r, [r.attendu ? `Attendu : ${r.attendu}` : "", r.paye ? `Payé : ${r.paye}` : "", r.statut === "ecart" && r.impact ? `Écart : ${VP.fmtE(Math.abs(r.impact))}${r.estime ? " (estimation)" : ""}` : ""].filter(Boolean).join("   ·   "));
        c.y += 6;
      }
    }

    // Suite à donner et signature
    c.bandeau("suite", "", 50);
    const limite = premier ? nm(VP.ymAjoute(premier.ymP, 36)) : "";
    if (R.ecarts || R.verif) {
      const quoi = R.ecarts ? "une demande de régularisation" : "une demande de précisions";
      c.paragraphe(o.signataire === "delegue" && d
        ? `Pour chaque mois concerné, je transmets moi-même ${quoi} détaillée à la gestion PNC. Je vous tiendrai informé(e) des réponses et je relancerai si nécessaire.`
        : `Pour chaque mois concerné, je vous ai préparé ${quoi} détaillée, adressée à la gestion PNC. Il vous suffit de la signer et de la transmettre depuis EasyRH (Je contacte mon service gestion), avec le bulletin et l'EP4 du mois. Tenez-moi informé(e) des réponses.`);
      if (limite) c.paragraphe(`Un élément de salaire se réclame pendant trois ans (article L3245-1 du Code du travail) : les éléments du bulletin ${de(nm(premier.ymP))} restent réclamables jusqu'à fin ${limite} environ.`, 9.5, false, GRIS);
    } else c.paragraphe("Vos bulletins ne nécessitent aucune démarche. Je vous conseille de conserver ce bilan avec vos bulletins et vos EP4 : un élément de salaire peut être réclamé pendant trois ans (article L3245-1 du Code du travail).");
    const manquantes = o.lignes.filter(l => l.bulletins.length && !l.ep4 && !l.sansActivite).map(l => nm(l.ymA));
    const sansBulletin = o.lignes.filter(l => !l.bulletins.length).map(l => nm(l.ymP));
    const enListe = a => a.length > 1 ? a.slice(0, -1).join(", ") + " et " + a[a.length - 1] : a[0] || "";
    const complM = o.lignes.filter(l => l.v && l.v.resultats.some(r => r.id === "complementaire")).map(l => nm(l.ymP));
    const besoins = [];
    if (manquantes.length) besoins.push(`${manquantes.length > 1 ? "les EP4 des mois de" : "l'EP4 du mois de"} ${enListe(manquantes)}`);
    if (complM.length) besoins.push(`${complM.length > 1 ? "les bulletins complémentaires" : "le bulletin complémentaire"} ${enListe(complM.map(m => de(m)))}`);
    if (sansBulletin.length) besoins.push(`${sansBulletin.length > 1 ? "les bulletins" : "le bulletin"} ${enListe(sansBulletin.map(m => de(m)))}`);
    if (besoins.length) c.paragraphe(`Pour compléter ce bilan, apportez-moi ${enListe(besoins)} (MyPeopleDoc).` +
      (manquantes.length ? ` Sans ${manquantes.length > 1 ? "ces EP4" : "cet EP4"}, je n'ai pu vérifier sur ${manquantes.length > 1 ? "ces mois" : "ce mois"} que le bulletin (garanties, arrêts, cotisations, impôt), pas les primes de vol ni les heures supplémentaires.` : "") +
      (complM.length ? ` Les totaux ${complM.length > 1 ? "des bulletins" : "du bulletin"} ${enListe(complM.map(m => de(m)))} montrent qu'un second bulletin a été émis pour ce mois.` : ""));
    c.y += 2;
    c.place(30);
    c.paragraphe("Je reste à votre disposition pour en parler, à la permanence ou par téléphone.");
    c.paragraphe("Bien cordialement,");
    c.y += 3;
    c.signatureDelegue(d);

    c.questions(`${o.ref ? `Dossier n° ${o.ref}` : "Votre dossier"}${d ? ` · suivi par ${nomComplet(d)}${d.tel ? `, ${d.tel}` : ""}` : ""}. Conservez ce bilan avec vos bulletins et vos EP4.`);
    c.pieds();
    const nom = nomFichier(["UNAC", "Bilan", premier ? premier.ymP : "", dernier ? dernier.ymP : "", (id.nom || "").toUpperCase(), id.prenom]);
    if (o.retourBlob) return { blob: doc.output("blob"), nom };
    doc.save(nom);
    return { nom };
  }

  root.RapportPDF = { generer, genererBilan };
})(window);
