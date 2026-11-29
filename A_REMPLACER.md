# À remplacer avant mise en ligne — Pack « Sargasses »

**Liste exhaustive, fichier par fichier et ligne par ligne, de tout ce qui n'est pas
encore réel dans le package.**

Destiné aux propriétaires des 5 sites : Martinique, Guadeloupe, Punta Cana, Cancún,
Miami. Ce document est le complément technique de `LIVRAISON_SARGASSES.md`.

---

## Comment lire ce document

- Tous les chemins sont donnés depuis la racine du package
  (`sites/sargasses/<région>/<page>.html`).
- Les numéros de ligne correspondent à la version des fichiers livrée
  (régénérée le 28 novembre 2026). Si vous modifiez un fichier, recherchez le
  **texte exact** indiqué dans la colonne « Contenu actuel » plutôt que le numéro
  de ligne.
- Les 5 régions ont la même structure : `martinique`, `guadeloupe` (français) et
  `puntacana`, `cancun`, `miami` (anglais). Quand un élément est identique dans
  les 5 régions, il est noté « ×5 régions ».

---

## 1. Liens Stripe en mode TEST — 26 occurrences

Chaque ligne contient un lien `https://buy.stripe.com/TEST_...`. **Aucun paiement
réel n'est possible.** Remplacez l'URL complète par le lien Stripe LIVE
correspondant (même offre, même montant).

| Fichier | Ligne | Lien actuel | À remplacer par |
|---|---|---|---|
| `sites/sargasses/martinique/carte.html` | 352 | `TEST_PASS7_MQ` | lien LIVE Pass 7 j (7,99 €) |
| `sites/sargasses/martinique/carte.html` | 362 | `TEST_PASS30_MQ` | lien LIVE Pass 30 j (14,99 €) |
| `sites/sargasses/martinique/offres.html` | 64 | `TEST_PASS7_MQ` | idem |
| `sites/sargasses/martinique/offres.html` | 74 | `TEST_PASS30_MQ` | idem |
| `sites/sargasses/martinique/offres.html` | 84 | `TEST_PASSSAISON_MQ` | lien LIVE Pass Saison (24,99 €) |
| `sites/sargasses/martinique/offres.html` | 94 | `TEST_PRO_M_MQ` | lien LIVE Pro Mensuel (79 €/mois) |
| `sites/sargasses/martinique/offres.html` | 104 | `TEST_PRO_A_MQ` | lien LIVE Pro Annuel (690 €/an) |
| `sites/sargasses/guadeloupe/carte.html` | 348 | `TEST_PASS7_GP` | lien LIVE Pass 7 j (7,99 €) |
| `sites/sargasses/guadeloupe/carte.html` | 358 | `TEST_PASS30_GP` | lien LIVE Pass 30 j (14,99 €) |
| `sites/sargasses/guadeloupe/offres.html` | 64 | `TEST_PASS7_GP` | idem |
| `sites/sargasses/guadeloupe/offres.html` | 74 | `TEST_PASS30_GP` | idem |
| `sites/sargasses/guadeloupe/offres.html` | 84 | `TEST_PASSSAISON_GP` | lien LIVE Pass Saison (24,99 €) |
| `sites/sargasses/guadeloupe/offres.html` | 94 | `TEST_PRO_M_GP` | lien LIVE Pro Mensuel (79 €/mois) |
| `sites/sargasses/guadeloupe/offres.html` | 104 | `TEST_PRO_A_GP` | lien LIVE Pro Annuel (690 €/an) |
| `sites/sargasses/puntacana/carte.html` | 347 | `TEST_PASS30_PC` | lien LIVE Pass 30 j (16,99 $) |
| `sites/sargasses/puntacana/carte.html` | 357 | `TEST_PRO_M_PC` | lien LIVE Pro Mensuel (89 $/mois) |
| `sites/sargasses/puntacana/offres.html` | 64 | `TEST_PASS30_PC` | idem |
| `sites/sargasses/puntacana/offres.html` | 74 | `TEST_PRO_M_PC` | idem |
| `sites/sargasses/cancun/carte.html` | 346 | `TEST_PASS30_CUN` | lien LIVE Pass 30 j (16,99 $) |
| `sites/sargasses/cancun/carte.html` | 356 | `TEST_PRO_M_CUN` | lien LIVE Pro Mensuel (89 $/mois) |
| `sites/sargasses/cancun/offres.html` | 64 | `TEST_PASS30_CUN` | idem |
| `sites/sargasses/cancun/offres.html` | 74 | `TEST_PRO_M_CUN` | idem |
| `sites/sargasses/miami/carte.html` | 347 | `TEST_PASS30_MIA` | lien LIVE Pass 30 j (16,99 $) |
| `sites/sargasses/miami/carte.html` | 357 | `TEST_PRO_M_MIA` | lien LIVE Pro Mensuel (89 $/mois) |
| `sites/sargasses/miami/offres.html` | 64 | `TEST_PASS30_MIA` | idem |
| `sites/sargasses/miami/offres.html` | 74 | `TEST_PRO_M_MIA` | idem |

### 1.b Texte « mode test » visible par les clients — 26 occurrences

Juste sous chaque lien, une mention le signale. **Ces lignes doivent être
supprimées** (ou remplacées par une mention de votre choix) après passage en LIVE.

| Fichier | Lignes | Contenu actuel |
|---|---|---|
| `martinique/carte.html` | 353, 363 | `Lien Stripe en mode test` |
| `martinique/offres.html` | 65, 75, 85, 95, 105 | `Lien Stripe en mode test` |
| `guadeloupe/carte.html` | 349, 359 | `Lien Stripe en mode test` |
| `guadeloupe/offres.html` | 65, 75, 85, 95, 105 | `Lien Stripe en mode test` |
| `puntacana/carte.html` | 348, 358 | `Stripe link in test mode` |
| `puntacana/offres.html` | 65, 75 | `Stripe link in test mode` |
| `cancun/carte.html` | 347, 357 | `Stripe link in test mode` |
| `cancun/offres.html` | 65, 75 | `Stripe link in test mode` |
| `miami/carte.html` | 348, 358 | `Stripe link in test mode` |
| `miami/offres.html` | 65, 75 | `Stripe link in test mode` |

---

## 2. Fichier de configuration des paiements

| Fichier | Ligne / clé | Contenu actuel | Action |
|---|---|---|---|
| `payments/stripe-links.json` | 2 | commentaire `Remplacez par vos vrais liens Stripe Payment Links ou Checkout. Mode test par défaut.` | mettre à jour le commentaire |
| `payments/stripe-links.json` | bloc `sargasses_martinique` | 5 liens `TEST_PASS7_MQ`, `TEST_PASS30_MQ`, `TEST_PASSSAISON_MQ`, `TEST_PRO_M_MQ`, `TEST_PRO_A_MQ` | remplacer par les 5 liens LIVE |
| `payments/stripe-links.json` | bloc `sargasses_guadeloupe` | 5 liens `..._GP` | idem |
| `payments/stripe-links.json` | bloc `sargasses_puntacana` | 2 liens `TEST_PASS30_PC`, `TEST_PRO_M_PC` | idem |
| `payments/stripe-links.json` | bloc `sargasses_cancun` | 2 liens `..._CUN` | idem |
| `payments/stripe-links.json` | bloc `sargasses_miami` | 2 liens `..._MIA` | idem |
| `payments/stripe-links.json` | bloc `botwow` | `TEST_PLANNER_LINK`, `TEST_STUDIO_LINK` | hors périmètre Sargasses, à ne pas publier sur ces sites |

Total : **16 liens Stripe** (5 + 5 + 2 + 2 + 2) à remplacer dans ce fichier, plus
les 26 occurrences des pages (certaines pointent vers la même offre).

---

## 3. Témoignages clients — 30 blocs (noms fictifs)

**3 témoignages par page, sur 10 pages** : `carte.html` et `alertes.html` de chaque
région. Les noms, fonctions, villes et citations sont des exemples rédigés pour la
maquette. Remplacez-les par de **vrais avis** accompagnés de l'**accord écrit** des
personnes citées (obligation légale d'utilisation de l'image et des propos).

### Martinique

| Fichier | Lignes du bloc | Personne citée | Citation (extrait) |
|---|---|---|---|
| `martinique/carte.html` | 311-316 | Karina Bellance — Hôtelière, Sainte-Anne | « Je demandais chaque matin à mon équipe d'aller voir la plage… » |
| `martinique/carte.html` | 318-323 | Yann Cadre — Père de famille, Sainte-Luce | « On sortait parfois avec les enfants et on tombait sur un banc de sargasses énorme… » |
| `martinique/carte.html` | 325-330 | David Exantus — Tour-opérateur, Le Marin | « Je planifie les excursions catamaran en fonction des prévisions 7 jours… » |
| `martinique/alertes.html` | 98-103 | Karina Bellance | idem |
| `martinique/alertes.html` | 105-110 | Yann Cadre | idem |
| `martinique/alertes.html` | 112-117 | David Exantus | idem |

### Guadeloupe

| Fichier | Lignes du bloc | Personne citée | Citation (extrait) |
|---|---|---|---|
| `guadeloupe/carte.html` | 307-312 | Marie-Ange Flesselles — Guide, Deshaies | « Entre Grande-Terre et Basse-Terre, l'état change d'une rive à l'autre… » |
| `guadeloupe/carte.html` | 314-319 | Serge Lubin — Club de natation, Bouillante | « Les baignades du club de natation sont confirmées ou annulées selon l'alerte… » |
| `guadeloupe/carte.html` | 321-326 | Elodie Marcan — Club de paddle, Sainte-Anne | « En pleine saison, je planifie mes sorties paddle sur 7 jours… » |
| `guadeloupe/alertes.html` | 98-103 / 105-110 / 112-117 | idem (mêmes 3 personnes) | idem |

### Punta Cana

| Fichier | Lignes du bloc | Personne citée | Citation (extrait) |
|---|---|---|---|
| `puntacana/carte.html` | 306-311 | Luis Ferreira — Excursions manager, Bávaro | « I run beach excursions every day… » |
| `puntacana/carte.html` | 313-318 | Ashley Grant — Family traveler, Toronto | « We almost took the family to Macao on a heavy sargassum day… » |
| `puntacana/carte.html` | 320-325 | Diego Ramírez — Surf school owner, Macao | « My surf school schedule is now built around the 7-day forecast… » |
| `puntacana/alertes.html` | 98-103 / 105-110 / 112-117 | idem (mêmes 3 personnes) | idem |

### Cancún

| Fichier | Lignes du bloc | Personne citée | Citation (extrait) |
|---|---|---|---|
| `cancun/carte.html` | 305-310 | Roberto Cámara — Hotel manager, Zona Hotelera | « Semana Santa is chaos. With this map I move my guests… » |
| `cancun/carte.html` | 312-317 | Amanda Cole — Group traveler, Chicago | « Our group planned three days between three beaches… » |
| `cancun/carte.html` | 319-324 | Jorge Núñez — Boat tour operator, Cancún | « I run boat tours daily. The forecast is what decides my route… » |
| `cancun/alertes.html` | 98-103 / 105-110 / 112-117 | idem (mêmes 3 personnes) | idem |

### Miami

| Fichier | Lignes du bloc | Personne citée | Citation (extrait) |
|---|---|---|---|
| `miami/carte.html` | 306-311 | Carlos Mendez — Paddle instructor, North Beach | « I teach paddleboarding at North Shore… » |
| `miami/carte.html` | 313-318 | Brittany Shaw — Weekend father of three | « We almost drove to Key Biscayne on a heavy day… » |
| `miami/carte.html` | 320-325 | Natalia Reyes — Vacation rentals, Sunny Isles | « My rental company answers the same question all day… » |
| `miami/alertes.html` | 98-103 / 105-110 / 112-117 | idem (mêmes 3 personnes) | idem |

> Chaque bloc contient aussi une note `★★★★★` (`aria-label="5/5"`), ligne du milieu
> du bloc. Si vous utilisez une vraie note d'avis, corrigez-la également.

---

## 4. Adresses e-mail et formulaires non connectés

### 4.a Placeholders d'exemple dans les champs de saisie

| Fichier | Ligne | Contenu actuel | Action |
|---|---|---|---|
| `martinique/alertes.html` | 55 | `placeholder="votre@email.com"` | remplacer par votre adresse d'exemple réelle, ou supprimer le placeholder |
| `guadeloupe/alertes.html` | 55 | `placeholder="votre@email.com"` | idem |
| `puntacana/alertes.html` | 55 | `placeholder="your@email.com"` | idem |
| `cancun/alertes.html` | 55 | `placeholder="your@email.com"` | idem |
| `miami/alertes.html` | 55 | `placeholder="your@email.com"` | idem |
| `<région>/alertes.html` (×5) | 59 | `placeholder="Votre plage (ex: …)"` / `"Your beach (e.g. …)"` | exemple de plage, à conserver ou adapter |
| `components/waitlist-form.html` | 9 | `placeholder="votre@email.com"` | modèle BOT-WOW ; ne pas publier sur les sites Sargasses |

### 4.b Messages de confirmation affichés alors que rien n'est envoyé

Les formulaires affichent un message de réussite mais **n'envoient aucune donnée**
(le script `components/sargasses-interactions.js` bloque l'envoi et affiche le
message). Il faut brancher un vrai service d'envoi (e-mail, CRM ou API).

| Fichier | Ligne | Message affiché actuellement |
|---|---|---|
| `martinique/alertes.html` | 63 | `Votre alerte est activée — un email de confirmation arrive.` |
| `guadeloupe/alertes.html` | 63 | idem |
| `puntacana/alertes.html` | 63 | `Your alert is active — a confirmation email is on its way.` |
| `cancun/alertes.html` | 63 | idem |
| `miami/alertes.html` | 63 | idem |
| `martinique/offres.html` | 125 | `Demande envoyée — l'équipe Pro vous répond sous 24 h.` |
| `guadeloupe/offres.html` | 125 | idem |
| `puntacana/offres.html` | 95 | `Request sent — the Pro team replies within 24 h.` |
| `cancun/offres.html` | 95 | idem |
| `miami/offres.html` | 95 | idem |

> Sur les pages `offres.html`, les champs du formulaire Pro sont aux lignes
> 122-124 (Martinique, Guadeloupe) et 92-94 (Punta Cana, Cancún, Miami).

---

## 5. Chiffres et preuves sociales à valider ou corriger

Ces valeurs sont des **données de démonstration**. Elles doivent refléter votre
activité réelle, sinon elles constituent une allégation commerciale non étayée.

| Fichier | Ligne | Contenu actuel | À faire |
|---|---|---|---|
| `martinique/carte.html` | 299 | bandeau 4 chiffres sur une seule ligne : `6` plages suivies · `3 h` fréquence satellite · `12 400` alertes envoyées · `98 %` de précision | corriger chaque valeur |
| `guadeloupe/carte.html` | 295 | idem (`6` · `3 h` · `12 400` · `98 %`) | idem |
| `puntacana/carte.html` | 294 | idem en anglais (`6` beaches tracked · `3 h` satellite refresh · `12,400` alerts sent · `98 %` accuracy) | idem |
| `cancun/carte.html` | 293 | idem | idem |
| `miami/carte.html` | 294 | idem | idem |
| `<région>/fiabilite.html` (×5) | 60 | `98 %` de précision sur 30 jours | justifier ou corriger |
| `<région>/fiabilite.html` (×5) | 61 | `2` satellites croisés | vérifier |
| `martinique/carte.html` | 138 | `15 plages suivies` | à mettre en cohérence avec le `6` de la ligne 299 |
| `guadeloupe/carte.html` | 134 | `15 plages suivies` | idem |
| `puntacana/carte.html` | 133 | `15 beaches tracked` | idem |
| `cancun/carte.html` | 132 | `15 beaches tracked` | idem |
| `miami/carte.html` | 133 | `15 beaches tracked` | idem |
| `martinique/previsions.html` | 172 | `15 plages suivies` | idem |
| `guadeloupe/previsions.html` | 172 | `15 plages suivies` | idem |
| `puntacana/previsions.html` | 172 | `15 beaches tracked` | idem |
| `cancun/previsions.html` | 172 | `15 beaches tracked` | idem |
| `miami/previsions.html` | 172 | `15 beaches tracked` | idem |
| `martinique/alertes.html` | 146 | `15 plages suivies` | idem |
| `guadeloupe/alertes.html` | 146 | `15 plages suivies` | idem |
| `puntacana/alertes.html` | 146 | `15 beaches tracked` | idem |
| `cancun/alertes.html` | 146 | `15 beaches tracked` | idem |
| `miami/alertes.html` | 146 | `15 beaches tracked` | idem |

> **Incohérence à traiter en priorité** : la carte affiche 6 plages alors que la
> légende et les pieds de page annoncent 15 plages suivies.

---

## 6. Fraîcheur des données affichée en dur

Ces mentions sont figées dans le code. Elles doivent être remplacées par la vraie
heure de la dernière image satellite, sinon elles deviennent fausses à chaque
rafraîchissement.

| Fichier | Ligne | Contenu actuel |
|---|---|---|
| les 8 pages de chaque région (×40) | 34 | `Observations satellite mises à jour il y a 20 min` (français) / `Satellite observations updated 20 min ago` (anglais) |
| `martinique/carte.html` | 152, 163, 174, 185, 196, 207 | `il y a 20 min`, `il y a 22 min`, `il y a 18 min`, `il y a 25 min`, `il y a 15 min`, `il y a 30 min` |
| `guadeloupe/carte.html` | 148, 159, 170, 181, 192, 203 | `il y a 19 min`, `21 min`, `23 min`, `17 min`, `24 min`, `14 min` |
| `puntacana/carte.html` | 147, 158, 169, 180, 191, 202 | `18 min ago`, `20 min ago`, `17 min ago`, `22 min ago`, `16 min ago`, `13 min ago` |
| `cancun/carte.html` | 146, 157, 168, 179, 190, 201 | `16 min ago`, `19 min ago`, `15 min ago`, `18 min ago`, `21 min ago`, `12 min ago` |
| `miami/carte.html` | 147, 158, 169, 180, 191, 202 | `14 min ago`, `17 min ago`, `20 min ago`, `16 min ago`, `15 min ago`, `11 min ago` |

L'état des plages de la carte (couleurs, tendances, prévisions des 7 jours) est
également une maquette fixe dans `carte.html` : à connecter à votre source de
données réelle.

---

## 7. Mentions légales, éditeur et contact

Aucune identification de l'éditeur n'est présente. C'est un **manquement
obligatoire** avant toute ouverture au public (obligation d'information légale).

| Fichier | Ligne | Contenu actuel | Ce qui manque |
|---|---|---|---|
| `martinique/cgv.html` | 52 | `… conclues sur le site sargasses-martinique.com.` | raison sociale, forme juridique, adresse, SIRET, e-mail, TVA |
| `guadeloupe/cgv.html` | 52 | idem pour `sargasses-guadeloupe.com` | idem |
| `puntacana/cgv.html` | 52 | idem pour `sargasses-puntacana.com` | idem |
| `cancun/cgv.html` | 52 | idem pour `sargasses-cancun.com` | idem |
| `miami/cgv.html` | 52 | idem pour `sargasses-miami.com` | idem |
| `martinique/confidentialite.html` | 52 | `Ces demandes peuvent être adressées via le site.` | adresse e-mail de contact pour l'exercice des droits (accès, effacement, opposition) |
| `guadeloupe/confidentialite.html` | 52 | idem | idem |
| `puntacana/confidentialite.html` | 52 | idem | idem |
| `cancun/confidentialite.html` | 52 | idem | idem |
| `miami/confidentialite.html` | 52 | idem | idem |
| `<région>/cgv.html`, `confidentialite.html`, `retractation.html` (×15) | 51 | `Dernière mise à jour : novembre 2026` / `Last updated: November 2026` | à dater à la date réelle de publication |
| `<région>/<page>` (×40) | dernière ligne de pied de page | `© Le Veilleur — <Région> · Données satellite publiques (Sentinel-2/3)` | à compléter : mentions légales / SIRET / hébergeur, et remplacer « Le Veilleur » par votre raison sociale si différente |

Numéros de ligne du pied de page (`footer-note`) :
`martinique` 166 / 418 / 65 / 65 / 93 / 175 / 205 / 65 ;
`guadeloupe` 166 / 414 / 65 / 65 / 93 / 175 / 205 / 65 ;
`puntacana` 166 / 413 / 65 / 65 / 93 / 145 / 205 / 65 ;
`cancun` 166 / 412 / 65 / 65 / 93 / 145 / 205 / 65 ;
`miami` 166 / 413 / 65 / 65 / 93 / 145 / 205 / 65
(dans l'ordre `alertes`, `carte`, `cgv`, `confidentialite`, `fiabilite`, `offres`,
`previsions`, `retractation`).

---

## 8. Fonctionnalités annoncées mais inexistantes

| Fichier | Ligne(s) | Contenu actuel | Constat |
|---|---|---|---|
| `martinique/carte.html` | 386 | `Oui, à tout moment, depuis votre espace client.` | aucun espace client n'existe dans le package |
| `martinique/alertes.html` | 136 | idem | idem |
| `martinique/offres.html` | 143 | idem | idem |
| `guadeloupe/carte.html` | 382 | idem | idem |
| `guadeloupe/alertes.html` | 136 | idem | idem |
| `guadeloupe/offres.html` | 143 | idem | idem |
| `puntacana/carte.html` | 381 | `Yes, anytime from your account.` | idem |
| `puntacana/alertes.html` | 136 | idem | idem |
| `puntacana/offres.html` | 113 | idem | idem |
| `cancun/carte.html` | 380 | idem | idem |
| `cancun/alertes.html` | 136 | idem | idem |
| `cancun/offres.html` | 113 | idem | idem |
| `miami/carte.html` | 381 | idem | idem |
| `miami/alertes.html` | 136 | idem | idem |
| `miami/offres.html` | 113 | idem | idem |

Soit **15 lignes de FAQ** à corriger : soit vous créez l'espace client, soit vous
modifiez la réponse (« sur simple demande par e-mail », par exemple).

Autres mentions à aligner sur votre offre réelle, présentes en en-tête de chaque
page (lignes 42-44) : `7 jours d'essai gratuit`, `Sans engagement`,
`Annulable en 1 clic` (ou leur équivalent anglais `7-day free trial`,
`No commitment`, `Cancel anytime`).

---

## 9. Mesure d'audience (statistiques)

| Fichier | Ligne | Contenu actuel | Action |
|---|---|---|---|
| `tracking/events.js` | 19 | `provider: 'none'` | mettre `'ga4'` ou `'matomo'` |
| `tracking/events.js` | 21 | `measurementId: 'G-XXXXXXXXXX'` | votre identifiant GA4 (`G-…`) ou Matomo |
| `tracking/events.js` | 23 | `matomoEndpoint: 'https://analytics.votredomaine.com/matomo.php'` | votre URL Matomo réelle |
| `tracking/events.js` | 24 | `matomoSiteId: 1` | votre identifiant de site Matomo |

Sans ce réglage, la mesure est totalement désactivée : vous n'aurez aucune
statistique de vente. Le bandeau de consentement, lui, fonctionne déjà.

---

## 10. Ce qu'il ne faut surtout pas modifier

| Élément | Pourquoi |
|---|---|
| `data-site` sur `<body>` | identifie le site dans les statistiques (ex. `sargasses_martinique`, `sargasses_punta_cana`) |
| `data-cta`, `data-page` sur les boutons et liens | servent à mesurer quels boutons déclenchent des ventes ; les supprimer rend les statistiques inexploitables |
| Chemins `../../../components/…` et `../../../tracking/…` | les pages doivent rester à 3 niveaux de profondeur, sinon l'habillage et la carte ne se chargent plus |
| `components/sargasses-design.css` | design system unique des 40 pages ; le modifier impacte tout |
| Ordre des scripts (`consent-manager.js` avant `events.js`) | garantit le respect du consentement RGPD |

---

## 11. Récapitulatif

| Catégorie | Nombre d'éléments | Bloquant ? |
|---|---|---|
| Liens Stripe TEST dans les pages | 26 | oui |
| Mentions « mode test » | 26 | oui |
| Liens Stripe TEST dans `stripe-links.json` | 16 | oui |
| Témoignages fictifs | 30 blocs | oui (droit à l'image / accord écrit) |
| Formulaires non connectés | 10 messages de confirmation | oui (encadrement juridique) |
| Chiffres et preuves sociales | ~25 lignes | oui (allégations) |
| Fraîcheur des données en dur | 40 + 30 lignes | oui (données fausses) |
| Mentions légales / éditeur / contact | 15 pages légales + 40 pieds de page | oui (obligation légale) |
| « espace client » inexistant | 15 lignes FAQ | oui |
| Mesure d'audience | 4 lignes de configuration | non bloquant, mais aucune statistique sans réglage |

**Règle :** tant que les lignes marquées « oui » ne sont pas traitées, les 5 sites
ne doivent pas être ouverts au public.