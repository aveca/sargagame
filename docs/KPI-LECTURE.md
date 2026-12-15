# Lecture des KPI du funnel Sargagame

> Protocole de la boucle KPI 7 jours (SARG-KPI-DRIVEN-LOOP-20261216-01).
> Outil : `scripts/measurement/kpi-funnel-snapshot.cjs` (lecture seule, testé par
> `tests/unit/kpi-funnel-snapshot.test.cjs`). Aucune PII, aucune écriture Supabase.

## 1. Source des données

- **Mesuré** : Supabase `analytics_events` (résumés de session `sg_session` + événements top-level).
- **NOT_VERIFIED** : GA4 (non lu ici), dimension appareil/mobile, preuve serveur de paiement/Premium
  (Mollie / `payment_grants` hors script).

## 2. Définitions (à lire avant tout chiffre)

| Terme | Définition |
|---|---|
| **Session** | `sid` distinct du résumé `sg_session`. C'est **le dénominateur** : pas `sg_session_start` (un visiteur peut consentir après le premier événement). |
| **Résumé de session** | Buffer cumulatif d'événements envoyé au Worker `/collect` ; plafonné à 120 événements par chargement. |
| **Flush dupliqué** | Le même buffer est renvoyé plusieurs fois (interval / pagehide / hide) : les lignes `(sid, buffer ts)` identiques sont fusionnées en gardant la plus complète. |
| **Bot / démo** | Session marquée `bot=1` ou `demo=1` par le front : exclue. ~48 % des résumés sont des bots. |
| **Présence brute** | La session contient au moins un événement du groupe, sans ordre. |
| **Présence chaînée** | La session contient l'étape ET toutes ses étapes amont (récursivement). Garantit un taux ≤ 100 %. |
| **Région** | `d.region` du résumé (mq, gp, puntacana, florida, rivieramaya, tulum) ; conflit si plusieurs. |

**Le piège des totaux d'événements** : sur la même semaine, le top-level compte 1 104 `sg_premium_modal_open`
alors que seulement **118 sessions** ouvrent le paywall. Additionner les événements compte ~9 fois le même
utilisateur (flushs cumulatifs). Toute décision se prend sur les sessions, jamais sur les événements.

## 3. Funnel et indicateurs

| Étape | Groupe d'événements | Prérequis |
|---|---|---|
| A · Sessions | toutes (hors bot/démo) | — |
| B · Carte | `sg_map_open`, `sg_home_hero_map_click` | A |
| C · Fiche | `sg_beach_open` | B |
| D · Verdict | `sg_verdict_scan_view`, `sg_verdict_confirm` | C |
| E · Alternative | `sg_chasse_nearby_pick`, `sg_chasse_card_open`, `sg_planb_view`, `sg_next_suggest_click` | D (branche) |
| F · Paywall | `sg_premium_modal_open`, `sg_paywall_view`, `pricing_view` | C |
| G · CTA | `sg_pass_cta`, `sg_premium_modal_cta`, `CTA_click`, `sg_premium_banner_cta` | F |
| H · Checkout | `sg_checkout_started`, `sg_checkout_redirect`, `checkout_started` | G |
| I · Conversion | `sg_conversion` (déclaré après retour Mollie) | H |
| J · Premium | preuve serveur | — → **NOT_VERIFIED** |

Indicateurs : I1 carte/sessions · I2 fiche/carte · I3 verdict/fiche · I4 alt/verdict · I5 paywall/fiche ·
I6 CTA/paywall · I7 checkout/CTA · I8 conversion/checkout (pas une preuve).

E est une branche : F n'exige pas E. Le paywall s'ouvre aussi depuis la carte, le bandeau et le hero.

## 4. Boucle 7 jours

```bash
# 1) Baseline (avant correction) : garder le JSON
node scripts/measurement/kpi-funnel-snapshot.cjs --days=7 \
  --out=scripts/measurement/reports/kpi-avant.md \
  --json-out=scripts/measurement/reports/kpi-avant.json

# 2) 7 jours après le déploiement : même commande + comparaison
node scripts/measurement/kpi-funnel-snapshot.cjs --days=7 \
  --baseline=scripts/measurement/reports/kpi-avant.json \
  --alert-drop=25 --min-den=20 \
  --out=scripts/measurement/reports/kpi-apres.md
```

Sources de données acceptées (au moins une) :
`SUPABASE_ACCESS_TOKEN` (Management API) ou `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` (REST).
Jamais de secret dans un fichier du dépôt.

### Règles de décision

- **Alerte** seulement si baisse relative ≥ `--alert-drop` (25 % par défaut) **ET** les deux fenêtres ont
  ≥ `--min-den` (20) sessions au dénominateur. Sinon `NOT_SIGNIFICANT`.
- Lire l'**IC 95 %** : à ~1 200 sessions/semaine, un écart de 5 points sur I5 (193 fiches) n'est pas
  distinguable du bruit. Seuls les gros effets sont mesurables en 7 jours.
- **Interdit** : attribuer une variation à une correction sans contrôle (pas d'A/B) → le rapport dit
  « descriptif, non causal ».
- Ne jamais comparer un chiffre d'événements à un chiffre de sessions.

## 5. Baseline mesurée (2026-12-08 → 2026-12-15)

1 261 sessions éligibles (bots exclus) :

| Indicateur | Valeur | IC 95 % |
|---|---|---|
| I1 carte/sessions | 44,1 % | [41,4 ; 46,8] |
| I2 fiche/carte | 34,7 % | [30,9 ; 38,8] |
| I5 paywall/fiche | 19,7 % | [14,7 ; 25,9] |
| I6 CTA/paywall | 25,4 % | [18,4 ; 34,0] |
| I8 conversion/checkout | 0 % (0/12) | [0 ; 24,3] |

Détail complet : `scripts/measurement/reports/kpi-funnel-baseline-20261215.md`.
Point de perte principal : **fiche → paywall** (−80,3 %, −155 sessions) ; deuxième : **paywall → CTA**
(−74,6 % en présence, 48 sessions ferment le paywall sans cliquer de CTA).

## 6. Limites

- **GA4 : NOT_VERIFIED** dans cette mission ; la vérité des canaux/segments n'est pas ici.
- **Mobile : NOT_VERIFIED** — aucun champ appareil/UA dans `analytics_events`.
- **Paiement/Premium : NOT_VERIFIED** — `sg_conversion` est une déclaration client ; la preuve serveur
  (Mollie, `payment_grants`) est hors de ce script.
- **Exécution 24/7 sans intervention** : l'agent cloud (`cloud-agent.yml`) est le seul runtime continu ;
  le secret `NVIDIA_API_KEY` n'est pas posé → humanGate. Cette boucle 7 jours se relance à la demande.
- La fenêtre glisse : deux exécutions rapprochées diffèrent de quelques sessions.

## 7. Cron GitHub proposé (non activé)

Rien à payer tant que le workflow n'existe pas ; il faut d'abord prouver que les secrets Supabase
existent côté GitHub (humanGate sur les secrets). Proposition, `workflow_dispatch` uniquement :

```yaml
name: kpi-weekly
on:
  workflow_dispatch: {}        # pas de cron tant que les secrets ne sont pas prouvés
jobs:
  snapshot:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci
      - name: Snapshot KPI (lecture seule)
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
          SUPABASE_PROJECT_REF: ${{ secrets.SUPABASE_PROJECT_REF }}
        run: node scripts/measurement/kpi-funnel-snapshot.cjs --days=7 --out=kpi.md
      - uses: actions/upload-artifact@v4
        with: { name: kpi-snapshot, path: kpi.md }
```

Ne pas l'activer avant : (1) preuve que les secrets existent, (2) accord fondateur (secrets = humanGate).
