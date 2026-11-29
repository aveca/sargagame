# Livraison — Pack CRO « Sargasses »

**À l'attention des propriétaires des 5 sites Sargasses**
Martinique · Guadeloupe · Punta Cana · Cancún · Miami

Ce document explique ce que vous recevez, ce qui est prêt à l'emploi, ce que vous
devez fournir avant la mise en ligne, et comment déployer le pack. Il est écrit
pour un profil non technique.

---

## 1. Résumé en une page

| | |
|---|---|
| **Pages livrées** | 40 pages HTML (8 pages × 5 régions) |
| **Régions** | Martinique, Guadeloupe (français) — Punta Cana, Cancún, Miami (anglais) |
| **Design** | « Sargasses Design System v2 — Sable & Lagon » (un seul fichier CSS) |
| **Paiement** | Stripe, liens actuellement en **mode TEST** |
| **Mesure d'audience** | Prévu et compatible GA4 / Matomo, **désactivé par défaut** |
| **RGPD** | Bandeau de consentement déjà intégré sur les 40 pages |
| **État** | Code livrable, mais **5 éléments restent à fournir par vous** avant ouverture au public (voir §3) |

---

## 2. Ce que contient le package

### 2.1 Arborescence

```
racine/
├── components/                     => apparence et interactions du site
│   ├── sargasses-design.css        => le design system (couleurs, boutons, cartes)
│   ├── sargasses-interactions.js   => carte interactive, accordéon FAQ, formulaires
│   ├── cta-styles.css              => styles des boutons d'action (CTA)
│   ├── cta-button.html             => exemple de bouton à copier
│   ├── cta-inline.html             => exemple de bouton dans un texte
│   ├── cta-sticky-mobile.html      => bouton fixe en bas d'écran sur mobile
│   ├── gdpr-banner.html            => bandeau cookies (déjà présent dans les pages)
│   └── waitlist-form.html          => formulaire de liste d'attente
│
├── tracking/                       => mesure d'audience (consentement + événements)
│   ├── consent-manager.js          => gère le bandeau et le choix du visiteur
│   ├── events.js                   => envoie les événements (CTA, formulaires, paiement)
│   └── ab-test.js                 => outil de test A/B
│
├── payments/
│   └── stripe-links.json           => liste des offres et liens Stripe (TEST)
│
├── seo/                            => aide au référencement
│   ├── internal-links.md
│   └── meta-templates.json
│
├── plan/                           => plan d'action (7 j, 24 h, 30 j)
│
├── README.md
├── INTEGRATION_SARGASSES.md        => guide d'intégration technique
├── CHECKLIST_DEPLOIEMENT_SARGASSES.md
├── EMAIL_PROPRIETAIRES_SARGASSES.md
│
└── sites/
    └── sargasses/
        ├── martinique/   8 pages
        ├── guadeloupe/   8 pages
        ├── puntacana/    8 pages
        ├── cancun/       8 pages
        └── miami/        8 pages
```

> Le package (archive ZIP) est produit par le script `scripts/build_deploy_package.py`.
> Il contient exactement les dossiers et fichiers listés ci-dessus, y compris les
> 40 pages. Les scripts de contrôle interne ne font pas partie du ZIP : ils ont été
> exécutés par le prestataire avant livraison (voir §5).

### 2.2 Les 8 pages par région

| Page | Rôle commercial |
|---|---|
| `carte.html` | Page d'entrée : état des plages, prévisions 7 jours, offres, témoignages |
| `offres.html` | Page de vente : les formules Payant + formulaire Pro |
| `previsions.html` | Prévisions 7 jours détaillées |
| `alertes.html` | Inscription aux alertes e-mail gratuites (page de collecte d'adresses) |
| `fiabilite.html` | Rassure sur les données satellite (page de confiance) |
| `cgv.html` | Conditions générales de vente |
| `confidentialite.html` | Politique de confidentialité (RGPD) |
| `retractation.html` | Droit de rétractation |

### 2.3 Ce qui est prêt à l'emploi

- **Mise en page complète et cohérente** sur les 40 pages (en-tête, navigation,
  pied de page, bandeau mobile, animations légères).
- **Design system unique** : `components/sargasses-design.css`, intitulé
  *Sargasses Design System v2 — "Sable & Lagon"* (première ligne du fichier).
  Couleurs de statut des plages : vert (propre), orange (modéré), rouge (impacté).
- **Boutons d'action (CTA) tracés** : chaque bouton porte un identifiant
  (`data-cta`), le nom de la page (`data-page`) et le site (`data-site`), ce qui
  permet de mesurer quels boutons déclenchent des ventes.
- **Bandeau de consentement RGPD** déjà en place sur les 40 pages : aucun traceur
  ne se déclenche avant l'accord du visiteur.
- **Pages légales** rédigées (CGV, confidentialité, rétractation).
- **Responsive** : affichage adapté téléphone / tablette / ordinateur.

---

## 3. Ce que vous devez fournir avant la mise en ligne

Ces 5 points sont **obligatoires**. Tant qu'ils ne sont pas faits, le site ne doit
pas être ouvert au public. Le détail fichier par fichier et ligne par ligne est
dans le document compagnon **`A_REMPLACER.md`**.

| # | Élément | Pourquoi c'est bloquant |
|---|---|---|
| 1 | **Liens Stripe réels (mode LIVE)** | Tous les liens pointent vers `buy.stripe.com/TEST_...` : aucun paiement réel n'est possible, et les mentions « Lien Stripe en mode test » sont visibles par vos clients. |
| 2 | **Identifiants de mesure d'audience réels** | Dans `tracking/events.js`, la mesure est désactivée (`provider: 'none'`) avec un identifiant d'exemple `G-XXXXXXXXXX`. Sans réglage, vous n'aurez aucune statistique. |
| 3 | **Témoignages clients réels** | Les 30 témoignages (3 par page sur les pages Carte et Alertes des 5 régions) sont des exemples rédigés avec des noms fictifs. Ils doivent être remplacés par de vrais avis, avec l'accord écrit des personnes citées. |
| 4 | **Adresse e-mail de contact / support** | Aucune adresse e-mail réelle n'apparaît dans le package. Les pages légales renvoient « via le site » et la FAQ mentionne un « espace client » qui n'existe pas encore. |
| 5 | **Mentions légales de votre société** | Les CGV et la politique de confidentialité ne contiennent ni raison sociale, ni SIRET, ni adresse d'éditeur, ni coordonnées de l'hébergeur. |

### 3.1 Vérifier aussi (données affichées)

Le pack est livré avec des **valeurs de démonstration** qui doivent refléter votre
activité réelle. Aucune n'est inventée après coup : elles proviennent de la maquette.

| Affichage | Emplacement | Statut |
|---|---|---|
| « 6 plages suivies », « 3 h fréquence satellite », « 12 400 alertes envoyées », « 98 % de précision » | bandeau chiffres clés de chaque `carte.html` | à valider / corriger |
| « 15 plages suivies » / « 15 beaches tracked » | légende de la carte + pied des pages Prévisions et Alertes | à valider |
| « 98 % de précision sur 30 jours », « 2 satellites croisés » | `fiabilite.html` | à valider |
| « Observations satellite mises à jour il y a 20 min » | en-tête des 40 pages | indicatif statique, à remplacer par la donnée réelle |
| « 7 jours d'essai gratuit », « Sans engagement », « Annulable en 1 clic » | bandeau de garantie, lignes 42 à 44 des 40 pages | à aligner sur votre offre réelle : les Pass affichés sont payants, sans essai gratuit |
| État des plages, tendances, prévisions des 7 jours | `carte.html` (carte SVG + liste + prévisions) | données d'exemple |

> Attention : la carte affiche 6 plages alors que la légende annonce 15 plages
> suivies. Ces deux chiffres doivent être mis en cohérence avec votre couverture
> réelle.

### 3.2 Fonctionnalités qui demandent un développement

- **Les formulaires ne sont pas connectés** : le formulaire d'alerte (`alertes.html`)
  et le formulaire professionnel (`offres.html`) affichent un message de confirmation
  mais n'envoient rien. Il faut les brancher sur votre service d'e-mail ou votre CRM.
- **La carte est une maquette SVG** : les 6 plages, leurs couleurs et leurs tendances
  sont fixes dans le code. Pour de vraies données temps réel, il faut connecter votre
  source de données satellite.
- **Prix et TVA** : les prix affichés (7,99 € / 14,99 € / 24,99 € / 79 € par mois /
  690 € par an pour la Martinique et la Guadeloupe ; 16,99 $ et 89 $ par mois pour
  Punta Cana, Cancún et Miami) doivent correspondre exactement à ceux de vos
  produits Stripe réels, TVA incluse.

---

## 4. Étapes de déploiement

### 4.1 Où poser les dossiers

Les pages appellent leurs fichiers partagés par un **chemin relatif** :

```html
<link rel="stylesheet" href="../../../components/sargasses-design.css">
<script src="../../../components/sargasses-interactions.js"></script>
<script src="../../../tracking/consent-manager.js"></script>
<script src="../../../tracking/events.js"></script>
```

`../../../` signifie « remonte de 3 dossiers ». Les pages doivent donc rester à
**3 niveaux de profondeur** sous le dossier qui contient `components/` et `tracking/`.
L'arborescence livrée respecte cette règle :

```
racine/                        <= components/ et tracking/ sont ici
└── sites/
    └── sargasses/
        └── martinique/        <= les 8 pages sont ici (3 niveaux)
```

**Deux façons de procéder :**

- **A — Déposer le package tel quel (le plus simple).** Copiez tout le contenu du ZIP
  à la racine de votre hébergement. Les chemins fonctionnent immédiatement.
- **B — Intégrer à un site existant.** Si vous placez les pages ailleurs, vous devez
  ajuster les chemins : comptez le nombre de dossiers entre la page et le dossier qui
  contient `components/` et `tracking/`, et mettez autant de `../`.
  Exemple : des pages posées directement dans `/martinique/` avec `components/` à la
  racine du site utiliseront `../../components/...` (deux niveaux au lieu de trois).

À vérifier après chaque ajustement : le stylage est bien appliqué, la carte
fonctionne et le bandeau cookies s'affiche.

### 4.2 Ordre de mise en ligne recommandé

1. **Préparation** — remplacer les 5 éléments du §3 et corriger les chiffres du §3.1.
2. **Recette (préproduction)** — déposer le pack sur une adresse de test
   (par exemple `preprod.sargasses-martinique.com` ou un sous-dossier non indexé,
   avec une protection par mot de passe), puis contrôler :
   - les 8 pages s'affichent avec le bon habillage ;
   - les boutons renvoient vers une page de paiement Stripe **de test** et le
     montant affiché est bien le montant Stripe ;
   - le bandeau cookies apparaît et mémorise le choix ;
   - aucun message « en mode test » ne subsiste ;
   - affichage correct sur téléphone (test sur un vrai téléphone de préférence).
3. **Mise en ligne** — copier les fichiers validés vers l'adresse définitive.
4. **Après mise en ligne** — refaire un test de paiement réel (petit montant,
   remboursé ensuite) et vérifier que les statistiques remontent.

### 4.3 Ce qu'il ne faut pas faire

- Ne pas remplacer les liens TEST par les liens LIVE avant d'avoir validé la recette.
- Ne pas renommer ni déplacer `components/`, `tracking/` ou `payments/` sans
  corriger les chemins dans les 40 pages.
- Ne pas toucher aux attributs `data-cta`, `data-page`, `data-site` : ils servent à
  mesurer les ventes et leur suppression rend les statistiques inexploitables.

---

## 5. Contrôle qualité déjà effectué

Deux scripts de contrôle ont été exécutés sur l'ensemble des pages avant livraison.

### 5.1 Validation technique (`scripts/validate_sargasses.py`)

- **40 fichiers analysés, résultat : « TOUT EST VALIDE »** — aucune erreur.
- Pour chacune des 40 pages : structure HTML correcte, bandeau RGPD présent,
  script de consentement chargé, script d'événements chargé, attribut `data-site`
  présent.
- Nombre de boutons suivis par page : de 12 à 19 selon les pages.
- Vérification croisée de tous les liens Stripe déclarés dans `payments/stripe-links.json`
  (16 liens pour les sites Sargasses, tous en mode TEST).

### 5.2 Test des liens et des boutons (`scripts/test_links_and_cta.py`)

- **40 pages vérifiées, 0 problème détecté.**
- Pour chaque page : tous les liens internes pointent vers un fichier existant,
  chaque bouton suivi possède bien ses trois informations (CTA, page, site),
  les deux scripts de tracking sont chargés, le bandeau RGPD est présent.

### 5.3 Ce que ces contrôles ne couvrent pas

Ils portent sur la **technique**, pas sur le **contenu**. Ne sont pas vérifiés :
réalité des témoignages, exactitude des chiffres, validité des liens Stripe,
conformité des mentions légales, et fonctionnement réel de l'envoi d'e-mails.
C'est l'objet du §3.

---

## 6. Tableau récapitulatif des pages

| Région | Langue | Pages livrées | Formules affichées | Liens Stripe à remplacer |
|---|---|---|---|---|
| **Martinique** | Français | carte, offres, previsions, alertes, fiabilite, cgv, confidentialite, retractation (8) | Pass 7 j 7,99 € · Pass 30 j 14,99 € · Pass Saison 24,99 € · Pro Mensuel 79 €/mois · Pro Annuel 690 €/an | 7 |
| **Guadeloupe** | Français | idem (8) | idem Martinique | 7 |
| **Punta Cana** | Anglais | idem (8) | Pass 30 j 16,99 $ · Pro Mensuel 89 $/mois | 4 |
| **Cancún** | Anglais | idem (8) | Pass 30 j 16,99 $ · Pro Mensuel 89 $/mois | 4 |
| **Miami** | Anglais | idem (8) | Pass 30 j 16,99 $ · Pro Mensuel 89 $/mois | 4 |
| **Total** | | **40 pages** | | **26** |

Les 16 liens Stripe du fichier `payments/stripe-links.json` doivent être remplacés
en même temps que ceux des pages, pour que les deux restent cohérents.

---

## 7. Support

Pour toute question technique sur l'intégration, se référer à
`INTEGRATION_SARGASSES.md` (guide de copier-coller) et
`CHECKLIST_DEPLOIEMENT_SARGASSES.md` (checklist de mise en ligne) inclus dans le
package. La liste exhaustive des éléments à remplacer se trouve dans
**`A_REMPLACER.md`**.