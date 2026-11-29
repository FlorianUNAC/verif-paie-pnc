# Vérif'Paie PNC · UNAC

Outil de contrôle du bulletin de paie des PNC Air France, en ligne sur **florianunac.github.io/verif-paie-pnc/**.

Le PNC saisit son profil, son activité du mois et les lignes de son bulletin (ou importe le PDF). L'outil recalcule ce qui est dû selon l'accord collectif, signale les écarts et prépare le message de réclamation à envoyer par EasyRH.

**Confidentialité :** tout se passe dans le navigateur. Aucun serveur, aucun envoi ; le PDF est lu localement (pdf.js). Le profil peut être mémorisé sur l'appareil (localStorage) et effacé à tout moment.

## Contrôles

| Contrôle | Règle |
|---|---|
| Primes de vol | HC rémunérées × coefficient PV/HC, + nuit (0,5 × Cmt × heures de nuit × coef.), + vols de plus de 10 h (0,7 PV par unité de majoration), + forfait maladie (80 PV / 30 par jour) ; au moins le minimum garanti. |
| Coefficient | 1,08 (MC) / 1,07 (LC) jusqu'à l'activité de septembre 2026 ; 1,115 (MC) / 1,10 (LC) à partir de l'activité d'octobre 2026 (payée fin novembre). Détecte un bulletin calculé avec l'ancien coefficient. |
| Minimum garanti | MC : (30es de présence + 30es de maladie) × 85 / 30 ; LC : (1,127 × 30es de présence + 30es de maladie) × 85 / 30. |
| Heures sup | HC décomptées au-delà de 75 (65 / 57,5 / 50 en temps alterné), seuil abaissé de 2,5 h par jour d'absence, plancher 16 h. Montant estimé : 1/75e du fixe majoré de 25 % + 25 % de la PV horaire. |
| Heures créditées (mode rotation) | Par service de vol H1 = sup(Hcv ; Hct), par rotation H2 = sup(Hca ; ΣH1). Hcv = Σ temps de vol × Cmt + MEP/2 (réf. + 10 min MC / + 30 min LC pour la rémunération) ; Hct = TSV / 1,64 (MC, TSV mini 5,74 h) ou / 1,75 (LC, TSV mini 7 h) ; Hca = 4 HC par jour (MC) ou TA × 5/24 (LC) ; Cmt = sup(70 / (21 Tme + 30) ; 1). Sol : 4 HC par jour, 2 par demi-journée, 3 par réserve non déclenchée, e-learning à 70 %. |
| Éléments fixes | Traitement fixe (réduit d'1/30e par jour non payé), prime de fonction CC/CCP (barème au 1er octobre 2026), prime HST/STW déclenché CC (20 € par HCV). |
| Congés, maladie | Nombre de jours SGMM, estimation au 1/30e (fixe + moyenne des PV sur 12 mois) ; rappel du maintien maladie. |
| Lignes et totaux | Nombre × taux = montant sur chaque ligne ; brut = somme des gains ; net avant impôt = brut − cotisations. |

Sources : Accord collectif PNC 2023-2028, chapitre B ; Accord PNC « conditions de travail et produit » du 14 août 2026. Les règles sont regroupées dans `js/calc.js` (objet `REGLES`) pour faciliter leur mise à jour.

## Fichiers

- `index.html`, `css/style.css` : interface (charte UNAC).
- `js/calc.js` : moteur de calcul et contrôles, sans dépendance (testable avec Node).
- `js/import-pdf.js` : lecture du bulletin PDF et classement des lignes par mot-clé.
- `js/app.js` : interface, mémorisation locale, rapport et réclamation.
- `vendor/` : pdf.js 3.11 (Mozilla, licence Apache 2.0).
- `polices/` : sous-ensembles des polices de la charte ; `x-complement-*` : Inter (SIL OFL 1.1).

## À faire

- Caler l'import PDF sur un vrai bulletin Air France anonymisé (libellés et colonnes).
- Valider les formules d'heures sup, de congés (SGMM) et de maladie avec la gestion PNC.

Outil d'aide sans valeur contractuelle : seul le bulletin fait foi.
