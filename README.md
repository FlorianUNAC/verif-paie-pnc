# Vérif'Paie PNC · UNAC

Outil interne des **délégués UNAC** pour vérifier le bulletin de paie des PNC Air France qu'ils accompagnent, en ligne sur **florianunac.github.io/verif-paie-pnc/**. Il n'est pas destiné aux adhérents : les documents remis sont rédigés au nom du délégué qui suit le dossier et ne mentionnent pas l'outil.

Le délégué dépose l'EP4 et le bulletin de l'adhérent (ou saisit profil, activité et lignes). L'outil recalcule ce qui est dû selon l'accord collectif, signale les écarts et prépare l'analyse remise à l'adhérent et le courrier à la gestion PNC.

**Confidentialité :** tout se passe dans le navigateur. Aucun serveur, aucun envoi ; le PDF est lu localement (pdf.js). Le profil peut être mémorisé sur l'appareil (localStorage) et effacé à tout moment.

## Import EP4 et bulletin

Déposer l'**EP4/EP5** du mois d'activité et le **bulletin de paie** du mois suivant (PDF Air France) remplit tout l'outil et lance le contrôle.

- **EP4** (`js/import-af.js`) : feuille horaire (vols, temps de vol réalisé et de référence, TSV, temps d'absence, heures de nuit), feuille de décompte (HV 100 %, HCV, HCT, HCA, H1, H2, PV nuit, PV VLD, totaux, trentièmes, seuil HS), frais de déplacement (repas exonérés / non exonérés, transport, découchers), carnet de vol EP5. Les pages pivotées et les cases vides sont gérées en repérant les colonnes par leurs en-têtes.
- **Bulletin** : période, emploi, observations (congés), éléments de revenu brut avec leur code (`RAP 202610`…), totaux (brut, cotisations, net), commentaires (taux individuel de PV, heures créditées de M-1, découchers).
- **Relevés d'indemnités journalières** (Assurance Maladie / ameli, « détail des versements » et « attestation de paiement des IJ ») : période, nombre de jours, IJ journalière, brut, CSG, CRDS, net, date de paiement, plusieurs versements par relevé. Les arrêts sont aussi repris des observations du bulletin (« MALADIE », hors « MAL.S/CERTIF »).
- **Régime** (moyen ou long-courrier) : déduit du coefficient PV/HC appliqué par Air France sur l'EP4 (LC 1,07 puis 1,10 ; MC 1,08 puis 1,115 à partir de l'activité d'octobre 2026), qui prime sur le profil. Sans EP4, des PV payées exactement au coefficient de l'autre régime sont signalées « à vérifier » plutôt qu'en écart.
- **Profil** : emploi (HST/STW, CC, CCP), niveau, échelon, contrat, temps de travail, matricule, nom, prénom et code d'affectation lus sur l'en-tête du bulletin (jamais le n° de sécurité sociale) ; classe CC/CCP, et régime des CC, déduits de la prime de fonction ; régime lu sur l'EP4, ou à défaut sur un code d'affectation déjà vu avec une EP4. Les champs détectés sont signalés dans le profil, et un régime non confirmé est signalé à l'étape Résultat.
- **Cotisations et DFS** : lignes de cotisations lues (base, taux, parts salarié et employeur). Assiette contrôlée selon la DFS (26 % en 2026 pour le personnel navigant, plafond 7 600 € par an) : acceptée, refusée ou plafond atteint, choix détecté sur le bulletin ou saisi dans le profil. Contrôles : base Urssaf = brut Sécurité sociale, vieillesse plafonnée, base CRPN = brut hors frais professionnels, base × taux = part salarié, total des cotisations.
- **Prélèvement à la source** : base, taux et montant de la ligne d'impôt, net imposable et net payé. Contrôles : montant = base × taux, base = net imposable du mois, net payé = net avant impôt − impôt ; taux non personnalisé repéré (grille des taux par défaut, métropole, 2025 et 2026). L'analyse indique ce qu'un écart représente en net après cotisations et impôt.
- **Concordance** : coefficient réellement appliqué sur l'EP4, recalcul de chaque vol selon l'accord, PV de l'EP4 = PV payées, garantie mensuelle, heures sup, heures créditées de M-1, indemnités repas, transport, découchers, jours de congés, immobilisations sol, jours de délégation, indemnités kilométriques, arrêts maladie et retenue des IJ.

**Captures d'écran et PDF scannés** (`js/import-image.js`) : le texte est reconnu dans le navigateur (Tesseract.js et modèle français, fournis dans `vendor/tesseract/`, chargés seulement au premier usage ; rien n'est envoyé). La page est isolée du fond de la visionneuse et agrandie, les mots sont regroupés en cellules au format pdf.js puis lus par les mêmes lecteurs que les PDF. Plusieurs captures d'un même bulletin sont assemblées, les lignes en double (captures qui se chevauchent) retirées. Les montants lus avec un doute sont listés et l'étape Résultat demande de relire les lignes. Les EP4 en capture ne sont pas fiables : l'outil demande alors le PDF.

Formats reconnus (validés sur douze mois de documents réels, décembre 2025 à novembre 2026) : bulletins à libellés abrégés (début 2026) et détaillés, bulletins complémentaires (fusionnés avec le bulletin du même mois), retenues et remboursements sous le net, rotations à cheval sur deux mois (vols coupés à minuit, escale « XXX »), heures sup sur deux lignes (part fixe et part PV), avance forfaitaire et garantie mensuelle en différence.

Les documents ne quittent jamais l'appareil et ne sont pas conservés dans le dépôt.

## Documents remis

À l'étape « Résultat », l'outil génère des PDF dans la charte UNAC des visuels de Yanis (jsPDF, dans le navigateur) : fond gris, bandeaux framboise en aplat, titres Novotype (Medium pour le mot principal, Regular pour le complément) convertis en contours, textes SFR, pastilles de statut, prénom en gras et nom en normal, sans italique. En-tête « UNAC Section Air France », pied de page avec la référence du dossier et le délégué qui le suit ; aucune mention de l'outil.

- **Analyse du bulletin** (pour l'adhérent, toujours disponible) : lettre du délégué (« À votre demande, j'ai examiné votre bulletin… »), résultat, vérifications effectuées (vols rapprochés un par un, rotations recalculées, lignes de paie vérifiées, points de l'accord contrôlés, domaines vérifiés), écarts constatés, points à confirmer, suite à donner, signature du délégué ; annexes : détail des vérifications et recalcul de l'EP4.
- **Demande de régularisation** (écart) ou **de précisions** (points à confirmer), adressée au service gestion PNC. Deux signataires possibles : l'adhérent (courrier à son nom, envoyé depuis EasyRH, mention « Dossier suivi par… ») ou le délégué (« En ma qualité de délégué UNAC, j'accompagne… »). Tableau des écarts (attendu, payé, montant, référence de l'accord), rappel de la prescription de 3 ans (art. L3245-1 du Code du travail), zone de signature, mêmes annexes.

Un message d'accompagnement court est proposé pour l'envoi, selon le signataire, avec la date limite de réclamation du bulletin (3 ans après la paie).

## Délégués et suivi des dossiers

- **Liste des délégués** : import d'un CSV (prénom, nom, mandat, téléphone, e-mail ; modèle téléchargeable) ou copier-coller depuis un tableur. Le délégué choisi en haut de l'écran signe les documents.
- **Suivi des dossiers** : chaque analyse, courrier ou bilan téléchargé crée ou met à jour le dossier de l'adhérent (référence `UNAC-AAMM-XXXX` imprimée sur les documents, délégué, période, résultat, montant, documents remis), avec un statut et une note modifiables. Quand l'identité de l'adhérent est connue (EP4 ou saisie), un bandeau signale s'il a déjà été suivi.
- **Partage** : la liste et le registre sont enregistrés sur l'appareil (localStorage). Le registre s'exporte en CSV pour l'espace commun de la section ; l'import fusionne par référence et garde la version la plus récente.
- L'exemple fictif utilise un adhérent inventé (Camille MARTIN) : ses documents portent la mention « Exemple fictif » et ne sont jamais inscrits au suivi ; toute importation de documents réels quitte l'exemple.
- « Nouvel adhérent » efface la saisie en cours (identité, profil, activité, bulletin, arrêts) sans toucher à la liste des délégués ni au suivi. Une EP4 d'un autre matricule remplace l'identité en cours.

## Contrôle sur plusieurs mois

Déposer d'un coup les EP4 et bulletins de plusieurs mois (une année entière, par exemple) : l'outil apparie chaque bulletin avec l'EP4 du mois précédent, fusionne les bulletins complémentaires et affiche un récapitulatif (résultat par mois, écarts en défaveur, rappels d'anciens mois reçus sur le bulletin). « Voir le détail » charge le mois dans les étapes habituelles ; « Bilan de la période » produit un PDF au nom du délégué : lettre, chiffres clés (mois vérifiés, vols rapprochés, points contrôlés, écarts), synthèse par mois, détail des écarts et points à vérifier, suite à donner.

## Phase de test

- Fenêtre d'information à l'ouverture, bouton « Donner mon avis » permanent et carte en fin de résultats.
- Retour d'expérience : formulaire court, contexte du contrôle ajouté sans montant, nom ni matricule. Destination à renseigner dans `RETOUR` (`js/app.js`) : lien de formulaire ou adresse e-mail ; à défaut, partage ou copie du texte.
- Données de test : bouton facultatif qui télécharge un fichier JSON permettant de rejouer le contrôle (entrées, lignes du bulletin, résultats). Nom, prénom et matricule sont retirés ; le fichier contient les montants de paie et les dates d'absence, il ne doit pas être publié.

## Tests

`npm test` (Node 20 ou plus, sans dépendance) :

- `tests/regles.test.js` : coefficients, Cmt, plafonds et calcul des IJ, carence, prolongations, cumul annuel.
- `tests/import.test.js` : classement des lignes de bulletin, lecture des relevés d'IJ ameli.
- `tests/corpus.test.js` : rejoue les fichiers « données de test » placés dans `tests/corpus/` (dossier ignoré par git) ou dans le dossier indiqué par `VERIFPAIE_CORPUS`, et signale tout contrôle dont le statut ou le montant change.

Les tests tournent à chaque envoi sur GitHub (Actions). Les barèmes sont datés dans `REGLES.maj` (`js/calc.js`) : au-delà du mois indiqué, l'outil signale que les barèmes sont à confirmer.

## Contrôles

| Contrôle | Règle |
|---|---|
| Primes de vol | HC rémunérées × coefficient PV/HC, + nuit (0,5 × Cmt × heures de nuit × coef.), + vols de plus de 10 h (0,7 PV par unité de majoration), + forfait maladie (80 PV / 30 par jour) ; au moins le minimum garanti. |
| SMMG | (1,127 en LC, 1 en MC × jours de présence + jours d'arrêt) × 85 PV ÷ 30 × valeur de la PV ; présence = 30 − jours payés en SGMM (congés, accident du travail) − jours de maladie − absences non payées. Comparé à la ligne « Complément salaire mensuel minimum garanti » (SMMG − primes de vol ou garantie mensuelle de rémunération − minimum garanti maladie). |
| Documents importés | Liste en étape 1 : retirer, remplacer ou ouvrir (EP4 → Activité, bulletin → Bulletin) chaque document ; le contrôle est recalculé. Un PDF qui regroupe plusieurs documents (bulletins, EP4, attestations ameli) est découpé automatiquement. |
| Mois sans EP4 | Contrôle partiel du bulletin (garanties, arrêts et IJ, fixe, totaux, cotisations, impôt) ; le bilan liste les EP4 et bulletins complémentaires à fournir. |
| Mois sans activité | Absence sur tout le mois d'après les observations du bulletin : pas d'EP4, contrôle sur le bulletin seul (garanties, IJ, fixe, cotisations). |
| Coefficient | 1,08 (MC) / 1,07 (LC) jusqu'à l'activité de septembre 2026 ; 1,115 (MC) / 1,10 (LC) à partir de l'activité d'octobre 2026 (payée fin novembre). Détecte un bulletin calculé avec l'ancien coefficient. |
| Minimum garanti | MC : (30es de présence + 30es de maladie) × 85 / 30 ; LC : (1,127 × 30es de présence + 30es de maladie) × 85 / 30. |
| Heures sup | HC décomptées au-delà de 75 (65 / 57,5 / 50 en temps alterné), seuil abaissé de 2,5 h par jour d'absence, plancher 16 h. Montant : 1/75e du fixe (et de la prime de fonction) majoré de 25 % + 25 % du taux moyen de PV (total PV ÷ HC décomptées) par heure. |
| Heures créditées (mode rotation) | Par service de vol H1 = sup(Hcv ; Hct), par rotation H2 = sup(Hca ; ΣH1). Hcv = Σ temps de vol × Cmt + MEP/2 (réf. + 10 min MC / + 30 min LC pour la rémunération) ; Hct = TSV / 1,64 (MC, TSV mini 5,74 h) ou / 1,75 (LC, TSV mini 7 h) ; Hca = 4 HC par jour (MC) ou TA × 5/24 (LC) ; Cmt = sup(70 / (21 Tme + 30) ; 1). Sol : 4 HC par jour, 2 par demi-journée, 3 par réserve non déclenchée, e-learning à 70 %. |
| Immobilisations sol | Chaque activité sol de l'EP4 (stage, visite médicale, immobilisation sur ordre…) : 4 HC par journée, 2 par demi-journée, × coefficient ; total « Sol » de l'EP4 cohérent ; activités sans heures créditées listées. |
| Délégation (représentants du personnel) | Ligne « Rep » de l'EP4 : 4 HC rémunérées par jour de déprogrammation (2 par demi-journée) × coefficient ; prime journée FRP/MRP = nombre de jours (43,07 € au 1er mars 2023, revalorisée avec les augmentations générales : 45,04 € en 2026) ; garantie mensuelle de rémunération à partir de 3 jours dans le mois (référence : moyenne des PNC à 100 % de même emploi et base, non publiée) ; congé de formation syndicale (CFESS) : maintien de la rémunération. |
| Indemnités kilométriques | Trajets liés aux vols (IND. TRANSPORT EXO) = km des étapes de l'EP4 ; journées sol et délégation (INDEMNITE VOITURE LIEE AU COURRIER, ex-IND. TRANSPORT) = km des journées sol de l'EP4 + un aller-retour domicile–base par jour de délégation, × 0,3837 €/km (0,4221 €/km du 1er décembre 2026 au 31 mai 2027, mesure transitoire). |
| Arrêt maladie | Jours d'arrêt du mois, carence de 3 jours (sauf prolongation et accident du travail), cumul de l'année civile (maintien du salaire Air France 180 jours, sortie des effectifs PNC au-delà de 90 jours). IJ = 50 % du brut des 3 mois ÷ 91,25, plafonnée à 1,4 Smic selon la date de début de l'arrêt (41,47 € jusqu'au 31/01/2026, 41,95 € à partir du 01/02/2026, 42,97 € à partir du 01/07/2026) ; CSG 6,2 % et CRDS 0,5 % arrondies par jour. Retenue d'IJ sur le bulletin = IJ du relevé pour le mois (brutes ou nettes) ; retenue supérieure aux IJ versées = écart. |
| Éléments fixes | Traitement fixe (réduit d'1/30e par jour non payé), prime de fonction CC/CCP (barème au 1er octobre 2026), prime HST/STW déclenché CC (20 € par HCV). |
| Congés, maladie | Nombre de jours SGMM, estimation au 1/30e (fixe + moyenne des PV sur 12 mois) ; rappel du maintien maladie. |
| Lignes et totaux | Nombre × taux = montant sur chaque ligne ; brut = somme des gains ; net avant impôt = brut − cotisations. |

Sources : Accord collectif PNC 2023-2028, chapitre B ; Accord PNC « conditions de travail et produit » du 14 août 2026 ; Accord local relatif à l'exercice du droit syndical, établissement Exploitation aérienne 2023-2027 (13 juin 2023) ; Code du travail, art. L2145-6 ; Code de la sécurité sociale, art. R323-1, R323-4 et R323-5. Les règles sont regroupées dans `js/calc.js` (objet `REGLES`) pour faciliter leur mise à jour.

## Fichiers

- `index.html`, `css/style.css` : interface (charte UNAC).
- `js/calc.js` : moteur de calcul et contrôles, sans dépendance (testable avec Node).
- `js/import-af.js` : lecture des EP4/EP5 et des bulletins Air France.
- `js/import-pdf.js` : classement des lignes par mot-clé et lecture générique des autres bulletins.
- `js/app.js` : interface, mémorisation locale, rapport et réclamation.
- `js/rapport-pdf.js` : génération des PDF au nom du délégué (analyse pour l'adhérent, demande de régularisation ou de précisions, bilan sur plusieurs mois).
- `img/` : pictos et logotype vectoriels (le logotype Novotype est converti en contours : aucun fichier de police publié).
- `vendor/` : pdf.js 3.11 (Mozilla, licence Apache 2.0), jsPDF 2.5 et jsPDF-AutoTable 3.8 (licence MIT).
- `polices/` : sous-ensembles des polices de la charte (`pdf-*.ttf` pour les PDF) ; `x-complement-*` : Inter (SIL OFL 1.1).
- `js/titres-pdf.js` : titres des PDF en Novotype convertis en contours (seules ces expressions, aucun fichier de police).

## À faire

- Phase de test : réunir un panel de PNC aux profils variés (moyen-courrier, CC/CCP, temps alterné, arrêt maladie) et verser leurs données de test dans le corpus de non-régression.
- Valider l'import sur un EP4 moyen-courrier (services de vol à plusieurs étapes, MEP).
- Garantie mensuelle des représentants : obtenir la moyenne de référence (PNC à 100 % de même emploi et base) pour la contrôler au centime.
- Arrêt maladie : valider le libellé et le mode de calcul (IJ brutes ou nettes) de la retenue d'IJ sur un bulletin Air France réel.
- Confirmer le traitement des journées de formation syndicale (CFESS) et des activités sol sans heures créditées (codes 3EL, MCP, SYS).
- Valider les règles de congés (SGMM) et de maladie avec la gestion PNC.

Outil d'aide sans valeur contractuelle : seul le bulletin fait foi.
