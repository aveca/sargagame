# CRO Implementation Package — Sargasses

Package CRO complet pour les 5 sites Sargasses : **40 pages** (8 pages par région),
un design system « Sable & Lagon », des cartes SVG crédibles par région, des CTA,
un bandeau RGPD et un tracking conditionné au consentement.

Régions couvertes : Martinique, Guadeloupe (FR · €) — Punta Cana, Cancún, Miami (EN · $).

## Contenu par région (8 pages)

| Page | Rôle |
|------|------|
| `carte.html` | Carte SVG de l'état des plages + liste synchronisée |
| `offres.html` | Prix et CTA d'achat (liens Stripe **TEST**) |
| `previsions.html` | Prévisions 7 jours par plage |
| `alertes.html` | Formulaire d'activation des alertes |
| `fiabilite.html` | Méthode, sources satellite, précision |
| `cgv.html` | Conditions générales de vente |
| `confidentialite.html` | Politique de confidentialité |
| `retractation.html` | Formulaire / droits de rétractation |

## ⚠️ À remplacer avant toute mise en ligne

- **Les liens Stripe sont en mode TEST** (`buy.stripe.com/TEST_…`). Aucun paiement réel.
- **Les témoignages sont fictifs** (noms et rôles inventés) : à remplacer par de vrais clients.
- **Les chiffres de preuve sociale** (alertes envoyées, précision, fraîcheur) sont des démonstrations.
- Les **données de plages** sont figées dans le HTML : à brancher sur le flux réel.
- Détail exhaustif dans `A_REMPLACER.md` (fichier + ligne pour chaque élément).

## Scripts disponibles (dossier scripts/)

| Script | Rôle |
|--------|------|
| `validate_sargasses.py` | Valide la structure HTML, les attributs tracking, les liens Stripe, le bandeau RGPD |
| `test_links_and_cta.py` | Vérifie la cohérence des liens internes, CTA, scripts et attributs data-* |
| `audit_commercial.py` | Audit commercial complet (prix, Stripe, RGPD, CTA, encoding) — 40/40 pages |
| `build_deploy_package.py` | Crée l'archive ZIP prête à transmettre aux propriétaires des sites |
| `generate_design_pages.py` | Régénère les 40 pages depuis `REGIONS` |
| `sargasses_map.py` | Module des cartes SVG (tracés de côte, bancs, pins) |
| `make_all_previews.py` | Copies inlinées (CSS/JS embarqués) pour vérification visuelle |
| `make_mobile_preview.py`, `make_phone_frame.py` | Simulation du rendu mobile 390 px |

## Comment lancer les vérifications

Depuis le dossier `cro-implementation/` :

```powershell
python scripts\validate_sargasses.py     # 40/40 pages valides
python scripts\test_links_and_cta.py     # 0 problème
python scripts\audit_commercial.py       # NOTE : PRÊT À TRANSMETTRE
python scripts\build_deploy_package.py   # ZIP dans deploy/
```

## Déploiement sur les sites Sargasses

1. Exécuter `python scripts\build_deploy_package.py` pour générer le ZIP dans `deploy/`
2. Transmettre le ZIP + `LIVRAISON_SARGASSES.md` + `INTEGRATION_SARGASSES.md` au propriétaire
3. Suivre `CHECKLIST_DEPLOIEMENT_SARGASSES.md`
4. Remplacer les liens Stripe TEST par les vrais liens **uniquement avec accord explicite**

Les pages utilisent des chemins relatifs `../../../components/…` : déposez le dossier
`sites/sargasses/<region>/` dans la structure cible, ou recopiez les composants
à la racine du site (voir `INTEGRATION_SARGASSES.md`).

## Contraintes légales (à respecter absolument)

- Aucun vrai paiement sans activation explicite des clés Stripe live
- Ne pas modifier les prix ni conditions des offres Sargasses existantes
- Aucun suivi analytique avant consentement RGPD (bandeau avant `</body>`)

## Arborescence

```
cro-implementation/
├── components/           # design system, interactions, RGPD, CTA
├── tracking/             # events.js, consent-manager.js
├── payments/             # stripe-links.json (liens TEST)
├── seo/                  # meta-templates.json, internal-links.md
├── plan/                 # actions-24h.md, actions-7j.md, actions-30j.md
├── sites/sargasses/      # 5 régions × 8 pages
├── scripts/              # génération, validation, tests, packaging
├── LIVRAISON_SARGASSES.md        # carnet de livraison détaillé
├── A_REMPLACER.md               # liste exhaustive des placeholders
├── INTEGRATION_SARGASSES.md
├── CHECKLIST_DEPLOIEMENT_SARGASSES.md
├── EMAIL_PROPRIETAIRES_SARGASSES.md
└── README.md
```

## Avertissement

Ce code est un point de départ. Il doit être adapté à la stack réelle, testé en préproduction,
et validé juridiquement (CGV, RGPD) avant mise en production.