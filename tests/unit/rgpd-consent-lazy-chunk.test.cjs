// Contrat RGPD — bandeau de consentement : UI lazy (CookieBanner.jsx), gating intact.
//
// Mission REVENUE-002 : le markup du bandeau vivait DANS src/Sargasses_PROD.jsx et
// faisait dépasser le budget eager de 210 Ko gzip (+625 o pour une marge de seulement
// 72 o sur le commit parent — CI `perf` + `test-frontend` rouges, PR #1560 bloquée).
// L'extraction dans un chunk lazy ne doit JAMAIS affaiblir le consentement : ce test
// verrouille les DEUX côtés — le markup a bien quitté le chemin critique, et les
// comportements RGPD (accepter / refuser / personnaliser / retirer) sont intacts.
//
// NB : le garde-fou de conformité n'est PAS ce chunk. Le blocage des traceurs vit
// dans index.html (`window.sgConsent` + consent GA4 `denied` par défaut) : si le
// chunk lazy tarde ou échoue, rien n'est collecté. On le vérifie ici aussi.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const app = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
const banner = fs.readFileSync(path.join(root, 'src/CookieBanner.jsx'), 'utf8')
const shell = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
const releaseWorkflow = fs.readFileSync(path.join(root, '.github/workflows/pages-code-only-release.yml'), 'utf8')
const { ALLOWED_PAGES_ONLY_PATHS } = require('../../scripts/automation/verify-pages-code-only-change.cjs')

// ── 1. Le markup est SORTI du chemin critique ────────────────────────────────
assert.match(app, /const LazyCookieBanner=lazyWithRetry\(\(\)=>import\("\.\/CookieBanner\.jsx"\)\)/,
  'le bandeau doit être importé en lazy (import() => chunk hors preload eager)')
assert.doesNotMatch(app, /sg-cookie-banner/,
  'aucun markup de bandeau ne doit rester dans le chunk eager (régression budget 210 Ko)')
assert.doesNotMatch(app, /applyCookieChoice/,
  'le handler inline a bien été déplacé avec le markup')
assert.match(app, /<ErrBound fallback=\{null\}><Suspense fallback=\{null\}>\s*<LazyCookieBanner lang=\{lang\} track=\{track\} island=\{island\}/,
  'le bandeau lazy est rendu sous Suspense + error boundary (aucun spinner éternel)')

// ── 2. L'état persisté et la garde d'occlusion restent dans le parent ────────
assert.match(app, /localStorage\.getItem\("sg_cookie_consent"\)/,
  'l\'état de consentement persisté reste lu par le parent')
assert.match(app, /--sg-consent-h/, 'la garde anti-occlusion du chrome bas est conservée')
assert.ok(app.includes('/[?&]cookies=1(?:&|$)/'), '?cookies=1 rouvre toujours le bandeau (retrait)')

// ── 3. Les 4 comportements RGPD sont dans le composant ───────────────────────
for (const label of ['Tout accepter', 'Tout refuser', 'Personnaliser', 'Retirer mon consentement']) {
  assert.ok(banner.includes(label), 'le bandeau doit conserver le bouton « ' + label + '» (FR)')
  assert.ok(banner.includes('_t(lang,'), 'chaque libellé reste traduit FR/EN/ES')
}
assert.match(banner, /checked=\{analytics\} onChange=\{e => setAnalytics\(e\.target\.checked\)\}/,
  'la catégorie facultative (mesure d\'audience) reste personnalisable')

// ── 3bis. La catégorie facultative est en OPT-IN (défaut mesuré puis corrigé) ─
// Régression observée AVANT correction : `useState(true)` pré-cochait la case
// « mesure d'audience » quel que soit le contexte. Un visiteur ayant DÉJÀ refusé
// et rouvrant le bandeau (?cookies=1) voyait donc une case cochée — et un simple
// « Enregistrer mon choix » transformait son refus en acceptation (opt-out
// déguisé, non conforme). La case est maintenant décochée par défaut et réalignée
// sur le choix déjà exercé à chaque ouverture du panneau.
assert.doesNotMatch(banner, /setAnalytics\]\s*=\s*useState\(true\)/,
  'la case « mesure d\'audience » ne doit JAMAIS être pré-cochée par défaut (opt-in)')
assert.match(banner, /useState\(currentGranted\)/,
  'l\'état initial de la case reflète le consentement déjà exercé, pas une valeur codée en dur')
assert.match(banner, /useEffect\(\(\) => \{ if \(panel\) setAnalytics\(currentGranted\(\)\) \}, \[panel\]\)/,
  'à l\'ouverture du panneau, la case se réaligne sur le choix en cours (un refus reste un refus)')
assert.match(banner, /window\.sgConsent\s*&&\s*window\.sgConsent\.get\s*&&\s*window\.sgConsent\.get\(\)\)\s*===\s*"granted"/,
  'la lecture du consentement courant passe par le garde-fou sgConsent (index.html)')
assert.match(banner, /import \{useState,\s*useEffect\} from "react"/,
  'useEffect est importé (resynchronisation à l\'ouverture du panneau)')
assert.match(banner, /legalHref\("privacy", lang\)/,
  'le bandeau renvoie vers la politique de confidentialité')

// ── 4. Application du choix : persistance + blocage/déblocage des traceurs ──
assert.match(banner, /window\.sgConsent\s*&&\s*window\.sgConsent\.set/,
  'le choix est transmis au garde-fou sgConsent (index.html)')
assert.match(banner, /localStorage\.setItem\("sg_cookie_consent",\s*choice\)/,
  'le choix est persisté (retrait et rechargement honorés)')
for (const ev of ['sg_cookie_accept', 'sg_cookie_deny', 'sg_cookie_withdraw']) {
  assert.ok(banner.includes(ev), 'l\'événement de mesure ' + ev + ' est conservé (funnel)')
}

// ── 5. Le blocage des traceurs ne dépend PAS du chunk lazy (index.html) ─────
assert.match(shell, /window\.sgConsent=\(function\(\)\{/, 'le module sgConsent reste dans le shell')
assert.match(shell, /gtag\('consent','default',\{analytics_storage:'denied'/,
  'le consentement GA4 reste DENIED par défaut dans le shell (aucune collecte prématurée)')
assert.match(shell, /analytics_storage:v==="granted"\?"granted":"denied"/,
  'la mise à jour du consentement reste conditionnée au choix')

// ── 6. Le nouveau fichier doit pouvoir sortir en production (verrou 46202713137)
assert.ok(ALLOWED_PAGES_ONLY_PATHS.includes('src/CookieBanner.jsx'),
  'la release Pages doit accepter src/CookieBanner.jsx, sinon un correctif RGPD reste bloqué sur main')
assert.ok(releaseWorkflow.includes("- 'src/CookieBanner.jsx'"),
  'le push touchant src/CookieBanner.jsx doit déclencher la release Pages')

console.log('PASS: consentement RGPD — UI lazy hors chemin critique, gating et 4 comportements intacts, release Pages non bloquée')