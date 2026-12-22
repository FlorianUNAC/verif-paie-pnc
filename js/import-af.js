/* Vérif'Paie PNC · lecture des documents Air France (EP4/EP5 et bulletin de paie)
 * Tout se passe dans le navigateur (pdf.js) : aucun envoi.
 * Les colonnes sont repérées par la position des en-têtes, ce qui tolère les cases vides. */
(function (root) {
  "use strict";

  const MOIS = ["JANVIER", "FEVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOUT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DECEMBRE"];
  const sansAccent = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

  /* Nombres : EP4 au format « 1,234.56 », bulletin au format « 1 234,56 » */
  function nbEN(s) {
    if (s === undefined || s === null) return null;
    const t = String(s).replace(/,/g, "").replace(/\s/g, "");
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    return Number(t);
  }
  function nbFR(s) {
    if (s === undefined || s === null) return null;
    let t = String(s).replace(/[€\s  ]/g, "");
    if (!/^-?\d+(,\d+)?-?$/.test(t)) return null;
    const neg = t.endsWith("-"); t = t.replace(/-$/, "").replace(",", ".");
    const x = Number(t); return neg ? -x : x;
  }

  /* Fragments pdf.js → cellules {u: position dans le sens de lecture, v: position de ligne, w, s} (pages pivotées comprises) */
  function cellules(items) {
    return items.filter(i => i.str && i.str.trim()).map(i => {
      const [a, b, , , e, f] = i.transform;
      let u, v;
      if (Math.abs(b) > Math.abs(a)) { if (b > 0) { u = f; v = e; } else { u = -f; v = -e; } }
      else { u = e; v = -f; }
      return { u, v, w: i.width || 0, s: i.str.replace(/\s+/g, " ").trim() };
    });
  }
  function enLignes(cells, tol = 2.5) {
    const tri = [...cells].sort((p, q) => p.v - q.v || p.u - q.u), lignes = [];
    for (const c of tri) {
      const der = lignes[lignes.length - 1];
      if (der && Math.abs(der.v - c.v) <= tol) der.c.push(c); else lignes.push({ v: c.v, c: [c] });
    }
    lignes.forEach(l => { l.c.sort((p, q) => p.u - q.u); l.texte = l.c.map(c => c.s).join(" "); });
    return lignes;
  }
  const centre = c => c.u + c.w / 2;

  /* En-têtes → colonnes. `cles` : libellé → clé, ou liste de clés pour les libellés répétés (dans l'ordre de lecture). */
  function colonnes(lignesEntete, cles) {
    const vus = {}, cols = [];
    const toutes = lignesEntete.flatMap(l => l.c).sort((p, q) => p.u - q.u);
    for (const c of toutes) {
      const k = cles[c.s];
      if (k === undefined) continue;
      const n = vus[c.s] = (vus[c.s] || 0) + 1;
      const cle = Array.isArray(k) ? k[n - 1] : (n === 1 ? k : null);
      if (cle) cols.push({ cle, u: c.u });
    }
    return cols.sort((p, q) => p.u - q.u);
  }
  function affecter(cols, cells) {
    const o = {};
    for (const c of cells) {
      const x = centre(c);
      let col = null;
      for (const k of cols) if (k.u <= x + 1) col = k;
      if (col && o[col.cle] === undefined) o[col.cle] = c.s;
    }
    return o;
  }

  /* ---------------- EP4 / EP5 ---------------- */
  const CLES_HORAIRE = { "Nat": "nat", "N°": "ligne", "Type": "type", "Immat": "immat", "SAB": "sab", "Esc.": ["escDep", "escArr"],
    "Réal": ["reelDep", "reelArr", "tvReel"], "Prog": ["progDep", "progArr", "tvProg"], "V.ref": "vref", "TSV": "tsv", "T.A": "ta", "Tps": "nuit" };
  const CLES_DECOMPTE = { "Date": "date", "N°": "vol", "Type": "type", "Sit. à": "sab", "Départ": "dep", "Arrivée": "arr", "HV real": "hvReel",
    "Tme": "tme", "CMT": "cmt", "HV": ["hv100", "hv100r"], "HCV": "hcv", "HCT": "hct", "HCA": "hca", "H1": "h1", "H2/HC": "h2",
    "HCV(r)": "hcvr", "H1(r)": "h1r", "H2(r) /": "h2r", "PV Sol /": "pvVol", "PV Nuit": "pvNuit", "PV VLD": "pvVld" };
  const CLES_TOTAUX = { "H2/HC": "hc", "H2(r) / HC(r)": "hcr", "PV Sol / Vol": "pv", "PV Nuit": "pvNuit", "PV VLD": "pvVld" };
  const CLES_FRAIS = { "N°": "ligne", "SAB": "sab", "Esc": ["escDep", "escArr"], "Horaires locaux": ["hDep", "hArr"], "Dec": ["decDep", "decArr"],
    "Pdéj": ["pdjDep", "pdjArr"], "IR": ["irDep", "irArr"], "MF": ["mfDep", "mfArr"], "Total Indem": "total", "Type": "transport",
    "km": "km", "Mt Dec": "mtDec", "Exonéré": ["exo", "nonExo"] };
  const NUM_DEC = ["hvReel", "tme", "cmt", "hv100", "hcv", "hct", "hca", "h1", "h2", "hv100r", "hcvr", "h1r", "h2r", "pvVol", "pvNuit", "pvVld"];

  function entete(lignes) {
    const iH = lignes.findIndex(l => l.c.some(c => c.s === "Matricule") && l.c.some(c => c.s === "Mois"));
    if (iH < 0) return {};
    const h = lignes[iH], val = lignes[iH + 1] || { c: [] }, o = {};
    const hs = h.c.map(c => ({ cle: sansAccent(c.s).toLowerCase(), u: c.u }));
    for (const c of val.c) {
      let k = null; for (const x of hs) if (x.u <= centre(c) + 15) k = x;
      if (k) o[k.cle] = o[k.cle] ? o[k.cle] + " " + c.s : c.s;
    }
    const m = sansAccent(val.texte).match(new RegExp("(" + MOIS.join("|") + ")\\s+(\\d{4})"));
    return { nom: o.nom, prenom: o.prenom, matricule: o.matricule, base: o.base, specialite: o.specialite, libelle: o.libelle,
      ym: m ? `${m[2]}-${String(MOIS.indexOf(m[1]) + 1).padStart(2, "0")}` : null };
  }

  function horaire(lignes, res) {
    const estVol = l => l.c.some(c => /^\d{1,2} \| \d{1,2}[.:]\d{2}$/.test(c.s)) && !/^Activit/.test(l.c[0].s);
    const i0 = lignes.findIndex(l => estVol(l) || /^Activit/.test(l.c[0].s));
    if (i0 < 0) return;
    const iTitre = lignes.findIndex(l => /FEUILLE HORAIRE/.test(l.texte));
    const cols = colonnes(lignes.slice(iTitre + 1, i0).filter(l => !l.c.some(c => c.s === "Matricule")), CLES_HORAIRE);
    for (const l of lignes.slice(i0)) {
      if (/^Activit/.test(l.c[0].s)) {
        const t = l.c.map(c => c.s), heures = t.filter(s => /\|/.test(s));
        const typ = (t.find(s => /^Type /.test(s)) || "").replace(/^Type /, "");
        const iCode = t.indexOf("Code");
        res.activites.push({ type: typ, code: iCode >= 0 ? t[iCode + 1] : "", debut: heures[0] || "", fin: heures[1] || "" });
      } else if (estVol(l)) {
        const o = affecter(cols, l.c);
        const v = { ligne: o.ligne, type: o.type, sab: o.sab, dep: o.escDep, arr: o.escArr, reelDep: o.reelDep, reelArr: o.reelArr };
        for (const k of ["tvReel", "tvProg", "vref", "tsv", "ta", "nuit"]) v[k] = nbEN(o[k]);
        res.vols.push(v);
      }
    }
  }

  function decompte(lignes, res) {
    const estLigne = l => /^\d\d\/\d\d\/\d\d$/.test(l.c[0].s);
    const i0 = lignes.findIndex(estLigne);
    if (i0 >= 0) {
      const iTitre = lignes.findIndex(l => /FEUILLE DE DECOMPTE/.test(l.texte));
      const cols = colonnes(lignes.slice(iTitre + 1, i0).filter(l => !l.c.some(c => c.s === "Matricule")), CLES_DECOMPTE);
      for (const l of lignes.slice(i0)) {
        if (!estLigne(l)) continue;
        const o = affecter(cols, l.c);
        const r = { date: o.date, vol: o.vol, type: o.type, sab: o.sab, dep: o.dep, arr: o.arr };
        for (const k of NUM_DEC) r[k] = nbEN(o[k]);
        r.sol = /^T?SOL$/i.test(r.vol || "") || (r.hvReel === null && r.hv100r === null && r.hcv === null && r.hct === null);
        res.decompte.push(r);
      }
    }
    // Totaux
    const tout = lignes.map(l => l.texte).join(" ");
    const lire = re => { const m = tout.match(re); return m ? nbEN(m[1]) : null; };
    Object.assign(res.totaux, {
      hsNb: lire(/HS nb : (-?[\d.,]+)/), nb30: lire(/Nb 30 ème : (-?[\d.,]+)/), totalPV: lire(/Total PV : (-?[\d.,]+)/),
      seuilHS: lire(/Seuil HS : (-?[\d.,]+)/), hsCAC: lire(/HS CAC : (-?[\d.,]+)/), calculHS: lire(/Calcul HS : (-?[\d.,]+)/)
    });
    const iT = lignes.findIndex(l => l.c.some(c => c.s === "H2(r) / HC(r)"));
    if (iT >= 0) {
      const colsT = colonnes([lignes[iT]], CLES_TOTAUX);
      const LIB = { "Vol": "vol", "Sol": "sol", "Rep": "rep", "E-learning": "elearning", "Total": "total" };
      for (const l of lignes.slice(iT + 1)) {
        const lab = l.c.find(c => LIB[c.s]);
        if (!lab) continue;
        const cle = LIB[lab.s];
        const o = affecter(colsT, l.c.filter(c => c.u > lab.u && nbEN(c.s) !== null)), t = {};
        for (const k in o) t[k] = nbEN(o[k]);
        res.totaux[cle] = t;
      }
    }
  }

  function frais(lignes, res) {
    const estLigne = l => /^\d{3,5}$/.test(l.c[0].s) || l.c[0].s === "Totaux" || /^[A-Z]{2,4}$/.test(l.c[0].s) && l.c.some(c => /\|/.test(c.s));
    const i0 = lignes.findIndex(estLigne);
    if (i0 < 0) return;
    const iTitre = lignes.findIndex(l => /FRAIS DE DEPLACEMENT/.test(l.texte));
    const cols = colonnes(lignes.slice(iTitre + 1, i0).filter(l => !l.c.some(c => c.s === "Matricule")), CLES_FRAIS);
    const num = ["decDep", "pdjDep", "irDep", "mfDep", "decArr", "pdjArr", "irArr", "mfArr", "total", "km", "mtDec", "exo", "nonExo"];
    for (const l of lignes.slice(i0)) {
      if (!estLigne(l)) continue;
      const o = affecter(cols, l.c), r = { ligne: l.c[0].s, transport: o.transport || "" };
      for (const k of num) r[k] = nbEN(o[k]);
      if (l.c[0].s === "Totaux") res.frais.totaux = r; else res.frais.lignes.push(r);
    }
  }

  function ep5(lignes, res) {
    const l = lignes.find(x => /Total Mensuel/.test(x.texte));
    if (!l) return;
    const n = l.c.map(c => nbEN(c.s)).filter(x => x !== null);
    res.ep5 = { total: n[0] ?? null, jour: n[1] ?? null, nuit: n[2] ?? null };
  }

  function lireEP4(pages) {
    const res = { type: "ep4", entete: {}, vols: [], activites: [], decompte: [], totaux: {}, frais: { lignes: [], totaux: {} }, ep5: null };
    for (const items of pages) {
      const lignes = enLignes(cellules(items), 2);
      const t = lignes.map(l => l.texte).join("\n");
      if (!res.entete.ym) res.entete = entete(lignes);
      if (/FEUILLE HORAIRE/.test(t)) horaire(lignes, res);
      else if (/FEUILLE DE DECOMPTE/.test(t)) decompte(lignes, res);
      else if (/FRAIS DE DEPLACEMENT/.test(t)) frais(lignes, res);
      else if (/CARNET DE VOL/.test(t)) ep5(lignes, res);
    }
    // Régime : d'abord le coefficient PV/HC appliqué par Air France sur l'EP4 (vol et sol : LC 1,07 puis 1,10 ; MC 1,08 puis 1,115),
    // sinon le forfait d'étape (référence + 30 min en LC, + 10 min en MC)
    const src = res.totaux.total && res.totaux.total.hcr ? res.totaux.total : res.totaux.vol;
    const k = src && src.hcr > 0.5 && src.pv ? src.pv / src.hcr : null, pres = c => k !== null && Math.abs(k - c) < 0.004;
    if (pres(1.07) || pres(1.10)) res.regime = "LC";
    else if (pres(1.08) || pres(1.115)) res.regime = "MC";
    else {
      const ecarts = res.decompte.filter(r => r.hv100r !== null).map(r => {
        const v = res.vols.filter(x => x.ligne === r.vol)[0]; return v && v.vref !== null ? r.hv100r - v.vref : null;
      }).filter(x => x !== null);
      if (ecarts.length) res.regime = ecarts.reduce((s, x) => s + x, 0) / ecarts.length > 0.33 ? "LC" : "MC";
    }
    return res;
  }

  /* ---------------- Bulletin Air France ---------------- */
  function lireBulletinAF(pages) {
    const res = { type: "bulletin", format: "af", lignes: [], totaux: {}, infos: {}, observations: [], meta: {} };
    let section = null, cols = null;
    const colsDe = (l, noms) => noms.map(([lib, cle]) => { const c = l.c.find(x => x.s === lib); return c ? { cle, fin: c.u + c.w } : null; }).filter(Boolean);
    const rangerFin = (cs, cells) => {
      const o = {};
      for (const c of cells) {
        const fin = c.u + c.w; let best = null;
        for (const k of cs) if (!best || Math.abs(k.fin - fin) < Math.abs(best.fin - fin)) best = k;
        if (best && o[best.cle] === undefined) o[best.cle] = c.s;
      }
      return o;
    };
    const info = (lib, code, v) => {
      const L = sansAccent(lib);
      if (/TAUX INDIVIDUEL PRIME DE VOL|TX PR\.?\s?VOL/.test(L)) res.infos.pvei = v;
      else if (/HEURES CREDITEES|H\.?\s?CREDITEES/.test(L)) res.infos.hcM1 = v;
      else if (/DECOUCHER/.test(L)) { res.infos.decouchers = (res.infos.decouchers || 0) + v; const m = String(code).match(/RAP (\d{4})(\d\d)/); if (m) { const k = `${m[1]}-${m[2]}`; (res.infos.decouchersParMois = res.infos.decouchersParMois || {})[k] = ((res.infos.decouchersParMois || {})[k] || 0) + v; } }
      else if (/BRUT FISCAL/.test(L)) res.infos.brutFiscal = v;
      else (res.infos.autres = res.infos.autres || []).push({ libelle: lib, code, valeur: v });
    };
    const estInfo = lib => /TAUX INDIVIDUEL|TX PR\.?\s?VOL|HEURES CREDITEES|H\.?\s?CREDITEES|DECOUCHER|BRUT FISCAL|RETRAITE SUP|CUMUL RETRAITE|FRAIS PRO/.test(sansAccent(lib));
    pages.forEach((items, ip) => {
      const lignes = enLignes(cellules(items), 2.5);
      const tout = lignes.map(l => l.texte).join("\n");
      section = null; cols = null;
      if (/BULLETIN DE PAIE COMPLEMENTAIRE/.test(tout)) res.meta.complementaire = true;
      // Mention de la DFS (déduction forfaitaire spécifique) imprimée sur le bulletin : refus ou application
      for (const l of lignes) {
        const T = sansAccent(l.texte);
        if (!/\bDFS\b|DEDUCTION FORFAITAIRE|ABATTEMENT (POUR )?FRAIS|ABATTEMENT DE \d|FRAIS PROFESSIONNELS DE \d/.test(T)) continue;
        if (/REFUS|RENON|SANS (APPLICATION|ABATTEMENT|DFS)|NON APPLIQU|PAS D.ABATTEMENT/.test(T)) { res.meta.dfs = "refusee"; res.meta.dfsMention = l.texte.trim(); }
        else if (!res.meta.dfs && /APPLIQU|ACCEPT|OPTION|\d{2} ?%/.test(T)) { res.meta.dfs = "appliquee"; res.meta.dfsMention = l.texte.trim(); }
      }
      const paye = tout.match(/PAYE LE : (\d\d)\/(\d\d)\/(\d{4})/); if (paye) res.meta.payeLe = `${paye[1]}/${paye[2]}/${paye[3]}`;
      const per = tout.match(/PERIODE DU (\d\d)\/(\d\d)\/(\d{4})/);
      if (!res.meta.ymPaie) {
        if (per && per[2] !== "00") res.meta.ymPaie = `${per[3]}-${per[2]}`;
        else if (paye) res.meta.ymPaie = `${paye[3]}-${paye[2]}`;
      }
      if (ip === 0) {
        // Emploi, niveau, échelon, contrat, taux d'activité
        const lh = lignes.find(l => l.c.some(c => c.s === "EMPLOI / SPECIALITE"));
        if (lh) {
          const repere = lab => (lignes.flatMap(l => l.c).find(c => c.s === lab) || {}).u;
          const lv = lignes.find(l => l.v > lh.v && l.v - lh.v < 30 && l.c.some(c => /^[A-Z][A-Z /'-]{3,}$/.test(c.s) && Math.abs(c.u - repere("EMPLOI / SPECIALITE")) < 40));
          if (lv) {
            const pres = u => (lv.c.find(c => u !== undefined && Math.abs(centre(c) - u) < 25) || {}).s;
            const cEmploi = lv.c.find(c => Math.abs(c.u - repere("EMPLOI / SPECIALITE")) < 40);
            res.meta.emploi = cEmploi ? cEmploi.s : "";
            const ccl = lignes.flatMap(l => l.c).find(c => c.s === "NIVEAU"), cech = lignes.flatMap(l => l.c).find(c => c.s === "ECH. (PN)"), cct = lignes.flatMap(l => l.c).find(c => c.s === "CONTRAT");
            res.meta.niveau = ccl ? pres(centre(ccl)) : ""; res.meta.echelon = cech ? pres(centre(cech)) : ""; res.meta.contrat = cct ? pres(centre(cct)) : "";
          }
          const lt = lignes.find(l => l.c.some(c => c.s === "D'ACTIVITE"));
          const ct = lt && lt.c.find(c => /^\d{2,3}$/.test(c.s)); res.meta.tauxActivite = ct ? Number(ct.s) : 100;
        }
        // Identité (ligne d'en-tête « matricule / … / AAAAMM / NOM / PRÉNOM / ») ; le n° de sécurité sociale n'est jamais lu
        const lid = lignes.find(l => /^\d{7,8} \/ .*\/ \d{6} \/ [^/]+ \/ [^/]+ \/?$/.test(l.texte));
        if (lid) { const m = lid.texte.match(/^(\d{7,8}) \/ .*\/ \d{6} \/ ([^/]+?) \/ ([^/]+?) \/?$/); if (m) { res.meta.matricule = m[1]; res.meta.nom = m[2].trim(); res.meta.prenom = m[3].trim(); } }
        // Affectation et matricule (cartouche « S.A GERANT / AFFECTATION / MATRICULE »)
        const tous = lignes.flatMap(l => l.c), hA = tous.find(c => c.s === "AFFECTATION"), hM = tous.find(c => c.s === "MATRICULE");
        if (hA) {
          const lhA = lignes.find(l => l.c.includes(hA));
          const lv2 = lignes.find(l => l.v > lhA.v && l.v - lhA.v < 25 && l.c.some(c => Math.abs(centre(c) - centre(hA)) < 25));
          if (lv2) {
            const a = lv2.c.find(c => Math.abs(centre(c) - centre(hA)) < 25);
            if (a && /^[A-Z0-9][A-Z0-9 .-]{1,11}$/.test(a.s)) res.meta.affectation = a.s.trim();
            const mm = hM && lv2.c.find(c => Math.abs(centre(c) - centre(hM)) < 25 && /^\d{7,8}$/.test(c.s));
            if (mm && !res.meta.matricule) res.meta.matricule = mm.s;
          }
        }
        // Observations (congés et absences)
        const io = lignes.findIndex(l => l.c.some(c => c.s === "OBSERVATIONS :"));
        if (io >= 0) for (const l of lignes.slice(io, io + 8)) for (const c of l.c) {
          const m = c.s.match(/^(\d\d)-(\d\d)-(\d{4}) (\d\d)-(\d\d)-(\d{4}) (.+)$/);
          if (m) res.observations.push({ du: `${m[3]}-${m[2]}-${m[1]}`, au: `${m[6]}-${m[5]}-${m[4]}`, libelle: m[7] });
        }
      }
      for (const l of lignes) {
        const t = l.texte, T = sansAccent(t);
        if (l.c.some(c => c.s === "Éléments de revenu brut")) { section = "brut"; cols = colsDe(l, [["Quantité", "nombre"], ["Valeur unitaire", "taux"], ["Montant", "montant"]]); continue; }
        if (/cotisations\s?et\s?contributions\s?sociales/i.test(t.replace(/\s+/g, " "))) {
          // Colonnes repérées sur l'en-tête ; à défaut (capture d'écran mal lue), positions habituelles du bulletin Air France
          section = "cotis"; cols = colsDe(l, [["Base", "base"], ["Taux salarial", "taux"], ["Part salarié", "salarie"], ["Part employeur", "employeur"]]);
          if (cols.length < 3) cols = [{ cle: "base", fin: 387 }, { cle: "taux", fin: 449 }, { cle: "salarie", fin: 500 }, { cle: "employeur", fin: 562 }];
          continue;
        }
        if (/^Autres éléments de paie/.test(t)) { section = "autres"; cols = colsDe(l, [["Quantité", "nombre"], ["Valeur unitaire", "taux"], ["Montant", "montant"]]); continue; }
        if (/^COMMENTAIRES/.test(T)) { section = "comment"; continue; }
        const nums = l.c.map(c => nbFR(c.s)).filter(x => x !== null);
        if (/^TOTAL BRUT/.test(T)) { res.totaux.brut = nums[nums.length - 1]; section = null; continue; }
        if (/^TOTAL DES COTISATIONS/.test(T)) { res.totaux.cotisations = nums[0]; res.totaux.cotisationsEmployeur = nums[1]; section = null; continue; }
        if (/MONTANT NET SOCIAL/.test(T)) { res.totaux.netSocial = nums[0]; continue; }
        if (/NET BULLETIN/.test(T)) { res.totaux.netBulletin = nums[nums.length - 1]; section = section === "autres" ? "autres" : section; continue; }
        if (/NET A PAYER AVANT IMPOT/.test(T)) { res.totaux.netAvantImpot = nums[nums.length - 1]; section = null; continue; }
        if (/IMPOT SUR LE REVENU PRELEVE A LA SOURCE/.test(T) && !/TOTAUX/.test(T)) {
          // Ligne du prélèvement à la source : base, taux (%) et montant retenu ; mention du type de taux s'il est imprimé
          res.totaux.pas = Math.abs(nums[nums.length - 1] || 0);
          if (nums.length >= 3) { res.totaux.pasBase = nums[0]; res.totaux.pasTaux = nums[nums.length - 2]; }
          else if (nums.length === 2) res.totaux.pasBase = nums[0];
          const mt = T.match(/TAUX (NON PERSONNALISE|PERSONNALISE|INDIVIDUALISE|NEUTRE|PAR DEFAUT)/);
          if (mt) res.totaux.pasMention = mt[1].toLowerCase().replace("personnalise", "personnalisé").replace("individualise", "individualisé").replace("par defaut", "par défaut");
          continue;
        }
        if (/^MENSUEL|^ANNUEL/.test(T)) {
          // Colonnes « NET IMPOSABLE » et « IMPOT PRELEVE A LA SOURCE » du cartouche des totaux (valeurs alignées à droite sous l'en-tête)
          const hT = lignes.find(x => x.c.some(c => c.s === "NET IMPOSABLE"));
          const col = re => {
            const h = hT && hT.c.find(c => re.test(c.s)); if (!h) return null;
            const d = l.c.filter(c => nbFR(c.s) !== null).map(c => [c, Math.abs(c.u + c.w - (h.u + h.w))]).sort((a, b) => a[1] - b[1])[0];
            return d && d[1] < 25 ? nbFR(d[0].s) : null;
          };
          const ni = col(/^NET IMPOSABLE$/), pm = col(/^IMPOT PRELEVE/);
          if (/^ANNUEL/.test(T)) { if (ni !== null) res.totaux.netImposableAnnuel = ni; if (pm !== null) res.totaux.pasAnnuel = Math.abs(pm); const bs = col(/^BRUT SECURITE SOCIALE$/); if (bs !== null) res.totaux.brutSSAnnuel = bs; continue; }
          if (ni !== null) res.totaux.netImposable = ni;
          if (pm !== null) res.totaux.pasMois = Math.abs(pm);
          const hdr = lignes.find(x => x.c.some(c => /^Net (à payer|payé)/.test(c.s)));
          const hNet = hdr && hdr.c.find(c => /^Net (à payer|payé)/.test(c.s));
          const cNet = hNet && l.c.filter(c => nbFR(c.s) !== null).sort((p, q) => Math.abs(centre(p) - centre(hNet)) - Math.abs(centre(q) - centre(hNet)))[0];
          if (cNet) res.totaux.netPaye = nbFR(cNet.s);
          // Brut Sécurité sociale : colonne de l'en-tête (vide sur un bulletin complémentaire, dont la ligne ne porte que le net payé)
          const bs = col(/^BRUT SECURITE SOCIALE$/);
          if (bs !== null) res.totaux.brutSS = bs;
          else if (!hT) { const vals = l.c.filter(c => nbFR(c.s) !== null && c !== cNet); if (vals[0]) res.totaux.brutSS = nbFR(vals[0].s); }
          continue;
        }
        if (section === "cotis") {
          // Lignes de cotisations : base, taux salarial, part salarié, part employeur (pour contrôler l'assiette et les montants)
          const code = l.c.filter(c => c.u < 65).map(c => c.s).join(" ");
          const lib = l.c.filter(c => c.u >= 65 && nbFR(c.s) === null && /[A-Za-zÀ-ÿ]/.test(c.s)).map(c => c.s).join(" ");
          const valeurs = l.c.filter(c => c.u >= 65 && nbFR(c.s) !== null);
          if (!lib || !valeurs.length || /^TOTAL|^ALLEGEMENT/.test(sansAccent(lib))) continue;
          const o = cols && cols.length ? rangerFin(cols, valeurs) : {};
          (res.cotisations = res.cotisations || []).push({ code, libelle: lib, base: nbFR(o.base ?? ""), taux: nbFR(o.taux ?? ""), salarie: nbFR(o.salarie ?? ""), employeur: nbFR(o.employeur ?? "") });
          continue;
        }
        if (section === "brut" || section === "autres" || section === "comment") {
          const code = l.c.filter(c => c.u < 65).map(c => c.s).join(" ");
          const lib = l.c.filter(c => c.u >= 65 && nbFR(c.s) === null && /[A-Za-zÀ-ÿ]/.test(c.s)).map(c => c.s).join(" ");
          const valeurs = l.c.filter(c => c.u >= 65 && nbFR(c.s) !== null);
          if (!lib || !valeurs.length) continue;
          if (section === "comment" || (section === "autres" && estInfo(lib))) { info(lib, code, nbFR(valeurs[valeurs.length - 1].s)); continue; }
          const o = cols && cols.length ? rangerFin(cols, valeurs) : {};
          if (section === "autres") { o.nombre = ""; o.taux = ""; }
          if (!cols || !cols.length) { const v = valeurs.map(c => c.s); o.montant = v[v.length - 1]; if (v.length === 3) { o.nombre = v[0]; o.taux = v[1]; } }
          res.lignes.push({ code, libelle: lib, nombre: o.nombre || "", taux: o.taux || "", montant: o.montant || "", section });
        }
      }
    });
    return res;
  }


  /* Relevé ou attestation de paiement des indemnités journalières (Assurance Maladie / ameli) */
  function lireReleveIJ(pages) {
    const res = { type: "ij", ij: [], meta: {}, vide: false };
    const iso = d => { const m = String(d).match(/(\d\d)\/(\d\d)\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
    const num = x => { const t = String(x).replace(/[\s  €]/g, ""); return /^-?\d+(,\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null; };
    const dernierNombre = l => { for (let i = l.c.length - 1; i >= 0; i--) { const x = num(l.c[i].s); if (x !== null) return x; } const m = l.texte.match(/(-?\d[\d\s]*,\d\d)\s*€?\s*\)?\s*$/); return m ? num(m[1]) : null; };
    let risque = "maladie", ref = "", paiement = null, der = null, horsSalarie = false;
    const RISQUES = /^(maladie professionnelle|maladie|accident du travail|accident de trajet|maternit[ée]|paternit[ée]|temps partiel th[ée]rapeutique)\b/i;
    for (const items of pages) {
      for (const l of enLignes(cellules(items))) {
        const t = l.texte.trim();
        let m;
        // Arrêts liés à une activité de travailleur indépendant : hors Air France, ignorés
        if (/activit[ée] travailleur ind[ée]pendant\s*:/i.test(t)) { horsSalarie = true; continue; }
        if (/activit[ée] salari[ée]e\s*:/i.test(t)) { horsSalarie = false; continue; }
        if (horsSalarie) continue;
        if ((m = t.match(/paiement du (\d\d\/\d\d\/\d{4})/i))) paiement = iso(m[1]);
        if (/aucune indemnit[ée] journali[èe]re n'est vers[ée]e/i.test(t)) res.vide = true;
        if ((m = t.match(/p[ée]riode du (\d\d\/\d\d\/\d{4}) au (\d\d\/\d\d\/\d{4})/i)) && !res.meta.periode) res.meta.periode = { du: iso(m[1]), au: iso(m[2]) };
        if (/CPAM|CAISSE PRIMAIRE|ASSURANCE MALADIE DE/i.test(t) && !res.meta.caisse) { const c = l.c.find(x => /CPAM|CAISSE|ASSURANCE MALADIE/i.test(x.s)); if (c) res.meta.caisse = c.s; }
        if (t.replace(/\s+\d{9,}\s*$/, "").length < 45 && (m = t.match(RISQUES))) {
          // le SIRET de l'employeur peut suivre sur la même ligne
          risque = /accident|professionnelle/i.test(m[1]) ? "at" : /maternit|paternit/i.test(m[1]) ? "maternite" : /th[ée]rapeutique/i.test(m[1]) ? "mtt" : "maladie"; continue; }
        if ((m = t.match(/^r[ée]f\.?\s+(.+)$/i))) { ref = m[1].replace(/\s+/g, " "); continue; }
        if ((m = t.match(/^le (\d\d\/\d\d\/\d{4})\s*:\s*(-?[\d\s]+,\d\d)\s*euro/i))) { const dp = iso(m[1]); res.ij.forEach(x => { if (!x.paiement) x.paiement = dp; }); continue; }
        // Attestation de paiement : « Maladie du 01/06/2026 au 24/06/2026 : 24 jours à 41,95 euros, soit 1 006,80 euros. »
        if ((m = t.match(/(maladie professionnelle|maladie|accident du travail|accident de trajet|maternit[ée]|paternit[ée]|temps partiel th[ée]rapeutique)?\s*du (\d\d\/\d\d\/\d{4}) au (\d\d\/\d\d\/\d{4})\s*:\s*(\d+)\s*jours?\s*[àa]\s*(\d[\d\s]*,\d+)\s*euros?,?\s*soit\s*(-?\d[\d\s]*,\d\d)\s*euros?/i))) {
          const rq = /accident du travail|accident de trajet|maladie professionnelle/i.test(t) ? "at" : m[1] ? (/accident|professionnelle/i.test(m[1]) ? "at" : /maternit|paternit/i.test(m[1]) ? "maternite" : /th[ée]rapeutique/i.test(m[1]) ? "mtt" : "maladie") : risque;
          der = { du: iso(m[2]), au: iso(m[3]), jours: +m[4], journalier: num(m[5]), brut: num(m[6]), csg: null, crds: null, pas: null, risque: rq, nature: m[1] || "", ref, paiement };
          res.ij.push(der); continue;
        }
        const dates = [...t.matchAll(/\d\d\/\d\d\/\d{4}/g)].map(x => iso(x[0]));
        if (dates.length >= 2) {
          const nums = l.c.filter(c => !/\d\d\/\d\d\/\d{4}/.test(c.s)).map(c => num(c.s)).filter(x => x !== null);
          let trouve = null;
          for (let i = 0; i < nums.length && !trouve; i++) {
            if (!Number.isInteger(nums[i]) || nums[i] < 1 || nums[i] > 400) continue;
            for (let j = i + 1; j < nums.length - 1 && !trouve; j++)
              for (let k = j + 1; k < nums.length && !trouve; k++)
                if (nums[j] > 0 && Math.abs(nums[i] * nums[j] - nums[k]) <= 0.06) trouve = { jours: nums[i], journalier: nums[j], brut: nums[k], reste: nums.slice(k + 1) };
          }
          if (trouve) {
            const [du, au] = dates.length >= 3 ? dates.slice(-2) : dates.slice(0, 2);
            const nature = l.c.filter(c => !/\d\d\/\d\d\/\d{4}/.test(c.s) && num(c.s) === null).map(c => c.s).join(" ").replace(/\s+/g, " ").trim();
            der = { du, au, jours: trouve.jours, journalier: trouve.journalier, brut: trouve.brut, csg: null, crds: null, pas: null, risque, nature, ref, paiement: dates.length >= 3 ? dates[0] : paiement };
            // Attestation annuelle : colonnes CSG, CRDS, net éventuellement à la suite
            const r = trouve.reste.map(Math.abs);
            if (r.length >= 3 && Math.abs(der.brut - r[0] - r[1] - r[2]) <= 0.06) { der.csg = r[0]; der.crds = r[1]; }
            res.ij.push(der);
            continue;
          }
        }
        if (!der) continue;
        if (/R\.?\s?D\.?\s?S\b|CRDS/i.test(t) && der.crds === null) { const x = dernierNombre(l); if (x !== null) der.crds = Math.abs(x); }
        else if (/C\.?\s?S\.?\s?G\b/i.test(t) && der.csg === null) { const x = dernierNombre(l); if (x !== null) der.csg = Math.abs(x); }
        else if (/IMPOT SUR LE REVENU|PR[ÉE]L[ÈE]VEMENT [ÀA] LA SOURCE/i.test(t) && der.pas === null) { const x = dernierNombre(l); if (x !== null) der.pas = Math.abs(x); }
      }
    }
    res.ij.forEach(x => { x.net = Math.round((x.brut - (x.csg || 0) - (x.crds || 0)) * 100) / 100; });
    if (res.ij.length) res.vide = false;
    return res;
  }

  function detecter(pages) {
    // Texte des pages, avec et sans espaces entre fragments (certains PDF découpent les mots : « É » « l » « é » « ments »)
    const t = pages.map(items => items.map(i => i.str).join(" ")).join(" ") + " " + pages.map(items => items.map(i => i.str).join("")).join(" ");
    if (/FEUILLE (HORAIRE|DE DECOMPTE) D'ACTIVITE|CARNET DE VOL - EP5|NAVIGANT EP4/.test(t)) return "ep4";
    if (/BULLETIN DE PAIE/i.test(t) && /[ÉE]l[ée]ments de revenu brut/i.test(t)) return "bulletin-af";
    if (/indemnit[ée]s journali[èe]res/i.test(t) && /(Assurance Maladie|ameli|CPAM|Caisse Primaire)/i.test(t) && !/BULLETIN DE PAIE/.test(t)) return "ij";
    return "autre";
  }

  // Fragments d'un même mot écrits bout à bout (« É » « l » « é » « ments ») : recollés en un seul élément
  function recoller(items) {
    const out = [];
    const colle = (a, b) => a && b && a.transform && b.transform && Math.abs(a.transform[5] - b.transform[5]) < 0.5 && Math.abs(a.transform[0] - b.transform[0]) < 0.01 && Math.abs(a.transform[4] + (a.width || 0) - b.transform[4]) < 0.6;
    for (const it of items) {
      const p = out[out.length - 1], pp = out[out.length - 2];
      // Fragment collé à un espace lui-même collé au fragment précédent (« Net » « » « à » « payer ») : une seule chaîne
      if (p && pp && it.str && /^[a-zà-ÿ]/.test(it.str) && /[A-Za-zÀ-ÿ]$/.test(pp.str || "") && p.str !== undefined && !p.str.trim() && p.str.length && pp.str && pp.str.trim() && colle(pp, p) && Math.abs(p.transform[5] - it.transform[5]) < 0.5 && it.transform[4] - (p.transform[4] + (p.width || 0)) > -0.6 && it.transform[4] - (p.transform[4] + (p.width || 0)) < 3.5) {
        out.splice(-2, 2, { ...pp, str: pp.str + " " + it.str, width: it.transform[4] + (it.width || 0) - pp.transform[4] }); continue;
      }
      if (p && it.str && p.str && p.str.trim() && it.str.trim() && p.transform && it.transform && Math.abs(p.transform[5] - it.transform[5]) < 0.5 &&
          Math.abs(p.transform[0] - it.transform[0]) < 0.01 && Math.abs(p.transform[4] + (p.width || 0) - it.transform[4]) < 0.6) {
        out[out.length - 1] = { ...p, str: p.str + it.str, width: it.transform[4] + (it.width || 0) - p.transform[4] };
      } else if (it.str && /^\d{3}(,\d+)?$/.test(it.str.trim()) && it.transform) {
        // Milliers séparés en deux éléments (« -1 » « 035,32 ») : nombre recollé
        let k = out.length - 1; if (k >= 0 && out[k].str !== undefined && !out[k].str.trim()) k--;
        const q = out[k];
        if (q && q.transform && /^-?\d{1,3}$/.test((q.str || "").trim()) && Math.abs(q.transform[5] - it.transform[5]) < 0.5 && it.transform[4] - (q.transform[4] + (q.width || 0)) < 4.5 && it.transform[4] > q.transform[4]) {
          out.splice(k, out.length - k, { ...q, str: q.str.trim() + " " + it.str.trim(), width: it.transform[4] + (it.width || 0) - q.transform[4] });
        } else out.push(it);
      } else out.push(it);
    }
    return out;
  }
  async function pagesPDF(fichier) {
    const lib = root.pdfjsLib;
    if (!lib) throw new Error("Lecteur PDF indisponible");
    lib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    const doc = await lib.getDocument({ data: await fichier.arrayBuffer(), isEvalSupported: false }).promise;
    const pages = [];
    // Texte normalisé (NFC) : certains PDF regroupés codent les accents en caractères combinants (« E´le´ments »)
    for (let i = 1; i <= doc.numPages; i++) pages.push(recoller((await (await doc.getPage(i)).getTextContent()).items.map(it => (it.str && it.str.normalize ? { ...it, str: it.str.normalize("NFC") } : it))));
    return pages;
  }

  /* Point d'entrée : lit un PDF et renvoie { type: "ep4" | "bulletin", ... } */
  async function lireDocument(fichier) {
    const pages = await pagesPDF(fichier);
    if (pages.reduce((s, p) => s + p.length, 0) < 5) return { type: "scan" };
    const genre = detecter(pages);
    if (genre === "ep4") return lireEP4(pages);
    if (genre === "bulletin-af") return lireBulletinAF(pages);
    if (genre === "ij") return lireReleveIJ(pages);
    const g = root.ImportPDF ? root.ImportPDF.analyser(pages) : { lignes: [], totaux: {} };
    return { type: "bulletin", format: "autre", lignes: g.lignes, totaux: g.totaux, infos: {}, observations: [], meta: {} };
  }

  /* PDF regroupant plusieurs documents (bulletins, EP4, attestations IJ à la suite) : découpage page par page */
  function clePage(items) {
    const t = items.map(i => i.str).join(" ");
    let m;
    if (/FEUILLE (HORAIRE|DE DECOMPTE) D'ACTIVITE|NAVIGANT EP4|CARNET DE VOL - EP5|DECOMPTE DES NUITEES|ATTESTATION DELIVREE AUX PERSONNELS NAVIGANTS/.test(t))
      return { type: "ep4", cle: (m = t.match(/<(\d{6})\d{8,}>/)) ? m[1] : (t.match(/(JANVIER|FEVRIER|FÉVRIER|MARS|AVRIL|MAI|JUIN|JUILLET|AOUT|AOÛT|SEPTEMBRE|OCTOBRE|NOVEMBRE|DECEMBRE|DÉCEMBRE) (\d{4})/) || [""]).join("") };
    if (/BULLETIN DE PAIE/.test(t) && (m = t.match(/PERIODE DU [\d/]+ AU [\d/]+/))) return { type: "bulletin", cle: m[0] + ((t.match(/PAYE LE : [\d/]+/) || [""])[0]) + (/COMPLEMENTAIRE/.test(t) ? "C" : "") };
    if (/indemnit[ée]s journali[èe]res/i.test(t) && /(Assurance Maladie|ameli|CPAM|Caisse Primaire)/i.test(t) && (m = t.match(/P[ée]riode du [\d/]+ au [\d/]+/i))) return { type: "ij", cle: m[0] };
    return { type: "suite", cle: "" };
  }
  function decouper(pages) {
    const groupes = [];
    pages.forEach((items, i) => {
      const k = clePage(items), der = groupes[groupes.length - 1];
      if (der && (k.type === "suite" || (k.type === der.type && k.cle === der.cle))) { der.pages.push(items); der.fin = i + 1; }
      else groupes.push({ type: k.type, cle: k.cle, pages: [items], debut: i + 1, fin: i + 1 });
    });
    return groupes;
  }
  function lirePages(pages) {
    const genre = detecter(pages);
    if (genre === "ep4") return lireEP4(pages);
    if (genre === "bulletin-af") return lireBulletinAF(pages);
    if (genre === "ij") return lireReleveIJ(pages);
    const g = root.ImportPDF ? root.ImportPDF.analyser(pages) : { lignes: [], totaux: {} };
    return { type: "bulletin", format: "autre", lignes: g.lignes, totaux: g.totaux, infos: {}, observations: [], meta: {} };
  }
  /* Lit un PDF qui peut contenir plusieurs documents : renvoie une liste [{ r, pages: "3-4" }] */
  async function lireDocuments(fichier) {
    const pages = await pagesPDF(fichier);
    if (pages.reduce((s, p) => s + p.length, 0) < 5) return [{ r: { type: "scan" }, pages: "" }];
    const groupes = decouper(pages).filter(g => g.type !== "suite");
    if (groupes.length <= 1) return [{ r: lirePages(pages), pages: "" }];
    return groupes.map(g => ({ r: lirePages(g.pages), pages: g.debut === g.fin ? `p. ${g.debut}` : `p. ${g.debut}-${g.fin}` }));
  }

  const API = { lireDocument, lireDocuments, decouper, lireEP4, lireBulletinAF, lireReleveIJ, detecter, cellules, enLignes, nbEN, nbFR };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.ImportAF = API;
})(typeof window !== "undefined" ? window : globalThis);
