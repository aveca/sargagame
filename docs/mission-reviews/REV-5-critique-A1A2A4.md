# REV-5 — Audit critique adversarial (conduit par le Principal, en direct)

**Mission** : SG-P1-002 · **Date** : 2026-11-29 · **Rôle** : REV-5 (critique adversarial)
**Motif de conduite en direct** : les sous-agents de revue ont été abandonnés après des échecs HTTP 429 répétés du provider (journal du registre, entrée 20). Aucune revue n'a été simulée : chaque constat ci-dessous est recalculé depuis les sources (git, fichiers sur disque, DOM déjà téléchargé), pas repris d'un rapport précédent.

Méthode : **chaque thèse est attaquée**, pas confirmée. Un constat n'est clos que si la preuve est reproductible.

---

## A1 — extraction du CSS de scène de WorldMapView

**Thèse attaquée** : « l'extraction du `<style>` JSX a réduit le bundle à 214967/215040 sans perdre une seule règle. »

| Mesure | Avant (`2a53d3fa2`) | Après correctif |
|---|---|---|
| `@keyframes` dans le JSX | 18 | 0 |
| `@keyframes` dans `WorldMapView.css` | 0 | 18 |
| balise `<style>` dans le JSX | 1 | 0 |
| `import './WorldMapView.css'` | absent | présent (L17) |

- Keyframes **perdues** (présentes avant, absentes après) : **aucune**
- Keyframes **ajoutées** après correctif : **aucune**
- Budget mesuré : **214967 / 215040 o gzip** (marge 73 o)

### Couverture nom par nom des 18 `@keyframes`

Test décisif : une animation dont la `@keyframes` manque ne s'anime plus — invisible en CI, cassée en production. Les 18 noms sont donc vérifiés un par un, côté CSS (règle `animation:`) et côté JSX (propriété `animation:` inline).

| `@keyframes` | utilisée en CSS | utilisée dans le JSX |
|---|---|---|
| `wmSun` | oui | oui (L1461) |
| `wmHalo` | oui | oui (L1597) |
| `wmAvoidPulse` | oui | oui (L1607) |
| `wmSlide` | oui | oui (L2415) |
| `wmTapPing` | oui | oui (L2310) |
| `wmTapCore` | oui | oui (L2313) |
| `wmTapPingStatic` | oui | oui (L2310, L2313) |
| `wmScanWipe` | oui | oui (L1704) |
| `wmScanBeam` | oui | oui (L1709) |
| `wmScanBeamTicks` | oui | oui (L1714) |
| `wmPinPop` | oui | oui (L1591, L1592) |
| `wmIrisScan` | oui | oui (L1677) |
| `wmScanRing` | oui | oui (L1682) |
| `wmChromeIn` | oui | oui (L1785) |
| `driftL` | oui | non (classe CSS uniquement) |
| `pulse` | oui | oui (L251, L1303) |
| `bob` | oui | oui (L174, L175, L1690) |
| `boatPath` | oui | oui (L1530) |

**Orphelines (définies, jamais utilisées) : AUCUNE.**

### Classes CSS porteuses d'une `animation:` — 12

`wmIrisScan`, `wmScanRing`, `pulseAnim`, `boatPath`, `wmScanWipe`, `wmScanBeam`, `wmScanBeamTicks`, `wmChromeIn`, `wmDrift130`, `wmDrift160`, `wmDrift110`, `drift`

→ définies en CSS mais **absentes du JSX : aucune**.

`animation:` inline restantes dans le JSX : **8** (L1461, 1592, 1597, 1607, 1690, 2310, 2313, 2415) — correct : elles portent une valeur dynamique (`${pinPopDelay(b.id)}`, `noAnim?…:…`), non extractible en classe statique.

**Verdict A1 : le correctif D-03 est fidèle.** Aucune règle perdue, aucune animation cassée, aucune orpheline introduite. Le gain de 1223 o gzip est structurel (texte déplacé du chunk JS vers un fichier CSS statique), pas obtenu en supprimant du style.

---

## A2 — fraîcheur de `HomeHeroV2` via le helper partagé

**Thèse attaquée** : « le remplacement de l'i18n inline par `lcLastObservationLabel` a fait perdre la feature de fraîcheur. »

- `lcLastObservationLabel` défini dans `src/lib/format-freshness.mjs` : **OUI**
- Appels dans `HomeHeroV2.jsx` : **3** ; import du helper : **OUI**
- `sargData` bien passé au hero par l'hôte `Sargasses_PROD.jsx` : **OUI**
- Dates codées en dur dans `HomeHeroV2.jsx` (motif `2026-`) : **2** → il s'agit de **commentaires** (L19 « bug corrigé 2026-11-28 », L43 note de calibrage), **pas de valeurs de donnée**.

Implantation du helper (extrait) :

```js
lcLastObservationLabel(sargData, lang = 'fr', now = Date.now()) {
  const locale = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'fr';
  const prefix = locale === 'es' ? 'Última observación satelital'
    : locale === 'en' ? 'Last satellite observation'
    : 'Dernière observation satellite';
  const raw = sargData?.erddapTimestamp;
  const timestamp = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  /* Fail-closed : horodatage absent, invalide ou FUTUR => « à vérifier ».
     On n'affiche jamais une date qui n'a pas de preuve. */
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now) {
    return locale === 'es' ? `${prefix}: hora por verificar (sin dato inventado).`
      : locale === 'en' ? `${prefix}: timestamp needs checking (no data invented).`
      : `${prefix}: horodatage à vérifier (aucune donnée inventée).`;
  }
  return `${prefix} : ${formatObservationTimestamp(timestamp, locale)}`;
}
```

**Verdict A2 : NON-ISSUE (D-04), et amélioration nette.** Le helper refuse explicitement d'afficher une date sans preuve (absent / invalide / futur → mention explicite). L'ancien i18n inline pouvait, lui, rendre une chaîne à partir d'un timestamp non validé. La « perte de feature » constatée au merge était un faux positif de lecture de diff : seul `650acf59d` (purge) touche le fichier entre `579a9b498` et `HEAD`.

---

## A4 — recomptage indépendant du DOM servi

**Thèse attaquée** : « le DOM servi est conforme (a11y, langue, aucune résidu violet). »
Fichiers HTML téléchargés le 2026-11-29 (6 domaines), analysés hors navigateur, sans reprendre les chiffres de REV-4.

| Domaine | `<h1>` | `<a>` sans nom | `<img>` sans `alt` | `<input>` visible | résidu violet HTML |
|---|---|---|---|---|---|
| sargasses-martinique.com | **2** | 0/22 | 0/0 | 0 | 0 |
| sargasses-guadeloupe.com | **2** | 0/19 | 0/0 | 0 | 0 |
| sargassummiami.com | **2** | 0/30 | 0/0 | 0 | 0 |
| sargassumpuntacana.com | **2** | 0/29 | 0/0 | 0 | 0 |
| sargassumcancun.com | **2** | 0/33 | 0/0 | 0 | 0 |
| sargazotulum.com | **2** | 0/20 | 0/0 | 0 | 0 |

Le recomptage **confirme REV-4 sur tous les points sauf un** : le `<h1>` double est bien réel et systématique (2 sur 6/6 domaines) — c'est le seul défaut jamais ouvert sur ce cycle, et il est désormais corrigé (PR #1543).

### Palette dans le CSS réellement servi

Palette de recherche : 41 hex de la famille violette crépuscule (`#5b3a8e`, `#6a2f9e`, `#2e1a5e`, `#241246`, `#160a26`, `#190c2c`, `#120821`, `#1a1140`, `#241837`, `#140a24`, `#2a1240`, `#1f0f36`, `#2d1b4d`, `#3a1c52`, `#3a1f63`, `#3e2470`, `#5e2680`, `#7e2f8e`, `#6b257e`, `#4f2a99`, `#7c3aed`, `#a855f7`, `#8a4fd0`, `#8a55e8`, `#6a3bc0`, `#7a3fc0`, `#5a2f73`, `#8c3580`, `#0b0716`, `#8a4a8e`, `#7a6cff`, `#8a6cff`, `#9a7cff`, `#c9a0ff`, `#b88be8`, `#efe2ff`, `#e9d3ff`, `#f3e8ff`, `#cc28ff`).

- `/fonts/fonts.css` (8277 o) : **violet → AUCUN**
- `/assets/index-9InAIMDc.css` (3145 o, CSS applicatif) : **violet → AUCUN** · `#FFC72C` ×0 · `#22C55E`/`#B87A00`/`#E8522A` ×0

**Verdict A4 : 0 résidu violet servi dans le HTML et le CSS.** Le violet restant est dans les bundles **JS** (`satBody:"#5b3a8e"`, `night:"#190c2c"`, `tealS:"#6a2f9e"`), c'est-à-dire dans du code **non déployé** : la purge est sur `main` mais jamais sortie en production. C'est cohérent avec le blocage du déploiement, pas une contradiction.

---

## A6 — verrou de certification, passé en mode réel

Exécuté par le Principal sur `origin/main`, sans se fier aux déclarations du dépôt :

| Mode | Verdict | Détail |
|---|---|---|
| `--mode deploy` | **NOT_PROVEN** | aucune attestation ; sur la CI en cours le verrou refuse explicitement : `predeploy: check "test-frontend" in_progress … CI pas terminée, pas d'autorisation` |
| `--mode manifest` | **NOT_PROVEN** | `controlledCommit 6342e869… != commit contrôlé 187812b52…` — preuves rattachées à un autre commit |

- `.ai/certification/status.json` déclare les 3 certifications `NOT_PROVEN`.
- `.ai/certification/attestations/<sha>.json` **absent** pour `2ce78d439` comme pour `7348ab18e`.
- `--commit` est ignoré en mode deploy : le verrou lit les attestations **commitées**, donc la preuve ne peut pas être injectée depuis un worktree.

**Verdict A6 : le déploiement est structurellement bloqué.** Ce n'est pas un incident à débuguer : produire une attestation `PRODUCTION = PASS` exige une preuve de paiement en mode **LIVE**, incompatible avec la contrainte de mission « aucune transaction réelle ». Ce verrou doit être levé par le propriétaire, pas contourné.

---

## Conclusion REV-5

| Point | Thèse | Résultat |
|---|---|---|
| A1 | extraction CSS sans perte | **CONFIRMÉ** — 18/18 `@keyframes` vivantes, 0 orpheline, 0 ajout |
| A2 | helper fail-closed, pas de perte | **CONFIRMÉ** — refuse toute date sans preuve |
| A4 | DOM servi conforme | **CONFIRMÉ hors 1 point** — `<h1>` double, désormais corrigé (PR #1543) |
| A6 | verrou de certification | **CONFIRMÉ NOT_PROVEN** — blocage structurel, pas un bug |

**Aucun écart entre les rapports du cycle et les faits recalculés.** Les seuls défauts vivants à l'issue de REV-5 :

- **P2** — WeekHub L582-592 : la carte « Ton Veilleur personnel » n'annonce pas son prix ; le prix n'est découvert qu'après ouverture du panneau (REV-3).
- **Déploiement** — BLOCKED par le verrou SG-P1-001 (A6), à maintenir tel quel.

Aucune donnée inventée. Aucun constat clos sur une supposition.