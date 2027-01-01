# B2B Reply Playbook — réponses aux cold emails

> Contexte : les cold emails B2B partent du Gmail fondateur via Apps Script.
> Les réponses arrivent dans cette boîte **sans process**. Ce doc est le process.
> Règle d'or du produit : **l'honnêteté est le moat** — jamais de promesse
> qu'on ne peut pas livrer, jamais de prix hors grille.

---

## 1. Les 3 scénarios types

### (a) Intérêt (« oui », « ça m'intéresse », « envoyez-moi », « comment ça marche »)

Répondre **court**, ramener à l'action self-serve. Zéro call, zéro activation manuelle.

```
Super, {Prénom}. Tout est self-serve : vous démarrez l'essai 21 jours (sans
carte) et choisissez vos plages directement ici →
sargasses-martinique.com/pro/espace/

Le 1er brief part le lendemain matin. Si ça tourne, on en parle — sinon rien.

{TonPrénom}
```

Variantes d'accroche warm selon le ton reçu :
- Réponse enthousiaste → « Content que ça parle, {Prénom}… »
- Réponse prudente (« je vais voir ») → « Pas de souci, regardez sans pression — l'essai ne coûte rien et ne vous engage pas. »

### (b) Question prix / produit

Réponse **factuelle et courte**. La grille est figée — jamais de remise,
jamais de tarif inventé, jamais de négociation hors grille.

```
Bonjour {Prénom},

Le Pro hôtel : 79 €/mois (widget marque-blanche + brief quotidien de vos
plages + alertes + prévision 7 jours), ou 690 €/an (2 mois offerts).
Le Brief pour les plus petites structures : 29 €/mois (290 €/an).
Tout est détaillé sur la page publique → sargasses-martinique.com/pro/

Le plus simple pour juger : l'essai 21 jours, gratuit et sans carte,
à lancer ici → sargasses-martinique.com/pro/espace/

{TonPrénom}
```

Si la question porte sur une feature précise (widget, API, rapports) :
répondre en une phrase factuelle, renvoyer à `/pro/` — **ne pas inventer**
une capacité. Si la feature n'existe pas encore : « pas encore, c'est sur la
feuille de route » — jamais « bientôt » sans date.

### (c) Pas intéressé / pas le bon contact

```
Bonjour {Prénom},

Merci pour votre retour, et pas de souci. Je vous laisse tranquille —
votre adresse ne recevra plus rien de ma part.

Bonne saison,
{TonPrénom}
```

Si « pas le bon contact » : une seule question max (« qui s'occupe des
réservations / de la communication chez vous ? »), puis stop quoi qu'il arrive.
Si demande explicite de désinscription : confirmer la désinscription dans la
réponse, et logger (voir §3).

---

## 2. Règles dures

1. **Répondre sous 24 h.** Une réponse rapide = le seul signal de sérieux qu'on peut envoyer à un hôtelier.
2. **Jamais de promesse non livrable.** On ne vend que ce qui tourne : brief quotidien, widget, prévision 7 j. Tout le reste → « feuille de route ».
3. **Honnêteté = moat.** Si la donnée satellite a un trou, un doute, une limite → on le dit. Un client B2B qui découvre qu'on bluffait = mort du canal.
4. **Pas de relance après réponse.** Si le prospect a répondu (même « non »), **aucune relance automatique ou manuelle** sur ce fil. Le drip s'arrête ici.
5. **Un seul fil, un seul CTA.** Chaque réponse pointe vers `/pro/espace/` (essai) ou `/pro/` (tarifs). Jamais deux demandes dans le même email.
6. **Court.** 3-6 lignes max. L'hôtelier lit sur mobile entre deux appels.

---

## 3. Logger la réponse

### ⚠️ Ne PAS éditer `data/b2b-funnel.json` à la main

`scripts/automation/data/b2b-funnel.json` est **régénéré** par
`scripts/automation/b2b-funnel.cjs` à chaque run du pipeline, à partir des
signaux machine (cold-sent, subscribers, paiements Mollie). Une édition
manuelle est **écrasée au run suivant**. Les stages (`discovered` →
`contacted` → `lead` → `paid`) avancent automatiquement quand le prospect
s'inscrit (`source` `b2b_*` dans subscribers) ou paie.

### Ce qu'on fait à la place

Créer/tenir un fichier `scripts/automation/data/b2b-replies.json`
(format calqué sur les autres fichiers `data/` — hash RGPD, jamais d'email en clair) :

```json
{
  "updatedAt": "2027-01-02T09:00:00.000Z",
  "replies": {
    "<emailHash>": {
      "name": "Hôtel Exemple",
      "island": "MQ",
      "repliedAt": "2027-01-01T18:22:00.000Z",
      "scenario": "interest|pricing|refusal|wrong_contact",
      "hotSignal": true,
      "unsubscribed": false,
      "nextAction": "essai lancé / relance J+5 si pas de retour / archivé"
    }
  }
}
```

- `emailHash` = `require('./scripts/automation/lib/email-hash.cjs').emailHash(email)`
- `scenario` = le scénario du §1 utilisé pour répondre.
- `hotSignal` = `true` si la réponse contient un signal chaud (§4) — ces
  entrées sont les **priorités absolues** du lendemain.
- `unsubscribed` = `true` si le prospect a demandé à ne plus recevoir de mail
  → le sort de toute future campagne.

> Note honnête : `b2b-replies.json` est **un format proposé** — aucun script ne
> le lit encore. En attendant un lecteur, le fichier sert de journal de bord
> lisible par l'agent humain/IA qui traite la boîte. Quand le volume de
> réponses le justifiera, brancher `b2b-funnel.cjs` ou le drip sur ce signal.

---

## 4. Signaux chauds — priorité absolue

Une réponse contenant l'un de ces signaux = **traiter en premier**, le jour même :

| Signal | Mots-clés / indices |
|---|---|
| **Prêt à payer / urgent** | « tarif », « combien », « je prends », « on part », « demain », « maintenant », « c'est quoi le prix », « paiement », « facture » |
| **Demande de démo / données** | « données », « rapport », « stats », « comment ça marche en détail », « je veux voir », « envoyez-moi l'état de nos plages » |
| **Multi-sites / chaîne** | mention de plusieurs hôtels, groupe, chaîne, « tous nos établissements » → territoire/Pro, upsell naturel |
| **Réponse à une relance** | réponse sur un fil `Re:` de relance J+3/J+7 → le prospect était chaud, traiter vite |
| **Forward interne** | réponse qui cite/forwarde un collègue, ou « je transmets à mon directeur / aux achats » → il y a un décideur derrière |

À l'inverse, **signal froid** (ne pas prioriser) : « pas intéressé »,
« supprimez », « stop », réponse automatique/hors-saison → scénario (c),
logger et passer à autre chose.

---

## Références

- Grille tarifaire figée : `docs/_archive/B2B_OUTREACH_KIT.md` (offre Brief/Pro/Territoire)
- Templates d'emails initiaux : même fichier (emails 1/2/3)
- Format du funnel : `scripts/automation/b2b-funnel.cjs` + `data/b2b-funnel.json`
- Page tarifs publique : `sargasses-martinique.com/pro/` · essai : `/pro/espace/`
