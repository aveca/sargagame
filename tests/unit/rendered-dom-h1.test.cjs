#!/usr/bin/env node
'use strict'

/**
 * rendered-dom-h1.test.cjs — garde-fou : la home ET la fiche plage doivent
 * rendre un <h1> (et non zéro), et la fiche doit rendre SA propre entité.
 *
 * DÉFAUT PRODUCTION RÉEL (mesuré sur les 6 domaines, 2026-10-26, AVANT correctif) :
 * `src/Sargasses_PROD.jsx` rendait le mot-clé SEO de niveau heading dans un
 * `<p>` sr-only, avec ce commentaire :
 *     « Mot-clé SEO sr-only — <p> (PAS <h1>) : la scène/route visible fournit
 *        déjà l'unique <h1> ; deux <h1> = anti-pattern SEO + a11y. »
 * Or la mesure (Playwright/Chromium, 390x844) montrait `h1=false` sur la home
 * ET sur la fiche plage, sur les 6 domaines : le `<h1>` visible supposé
 * n'existe pas. Les deux surfaces carte étaient donc rendues SANS aucun heading
 * de niveau 1 — perte du signal SEO le plus fort de la homepage, et aucune
 * structure de titres pour les lecteurs d'écran.
 *
 * Note : /pro/, /for-hotels/ et /fiabilite/ avaient déjà un <h1> (h1=true) —
 * ces pages étaient saines, le défaut ne touchait que les deux surfaces carte.
 *
 * SECOND DÉFAUT PRODUCTION RÉEL (mesuré le 2026-12-06, Playwright Chromium
 * 390×844 UA iPhone, réseau réel, 6 domaines) : une fois le <h1> rétabli, la
 * fiche plage rendait le <h1> DE LA HOME. 8/8 pages à heading SSR mesurées
 * (fiches MQ/GP/MIA/PC/CUN/TUL, /plages/, /previsions/) perdaient leur entité :
 * `/beaches/south-beach/` affichait « Florida sargassum by satellite — beach map
 * today ». Cause : le bon heading est livré dans le <noscript> SSR de la page
 * (« South Beach Sargassum — satellite observation delayed »), mais JS actif le
 * parser le conserve en TEXTE (childElementCount=0) → jamais monté comme heading.
 * Correctif : `BEACH_PAGE_H1` relit ce heading SSR sur les routes fiche et le
 * rend en <h1> — JS == no-JS, zéro copie inventée, mention de retard honnête
 * conservée. Le mot-clé régional reste le fallback (home, hubs, zones).
 *
 * La preuve du rendu RÉEL (nombre de <h1> effectivement dans le DOM) est faite
 * au niveau navigateur, via le token `H1=` de scripts/ux-smoke.mjs (exécuté en
 * CI). Ici on verrouille la CAUSE dans la source.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'src', 'Sargasses_PROD.jsx'), 'utf8');

// ── 1. Le mot-clé SEO sr-only doit être un <h1>, pas un <p> ──────────────────
// (le heading SSR de la fiche, `BEACH_PAGE_H1||`, prime désormais sur le mot-clé
//  régional — voir §5 ; le fallback régional doit rester la dernière branche.)
const seoOpenP = /<p\s+style=\{\{position:"absolute",width:"1px",height:"1px",overflow:"hidden",clip:"rect\(0,0,0,0\)",whiteSpace:"nowrap"\}\}>\{IS_NEW_REGION\?/;
const seoOpenH1 = /<h1\s+style=\{\{position:"absolute",width:"1px",height:"1px",overflow:"hidden",clip:"rect\(0,0,0,0\)",whiteSpace:"nowrap"\}\}>\{BEACH_PAGE_H1\|\|\(?IS_NEW_REGION\?/;

assert.ok(!seoOpenP.test(src),
  'le mot-clé SEO sr-only ne doit PLUS être un <p> (il était rendu sans aucun <h1> de niveau 1)');
assert.ok(seoOpenH1.test(src),
  'le mot-clé SEO sr-only doit être un <h1> — unique heading de niveau 1 des surfaces carte');

// ── 2. Le shell carte ne rend qu'UN <h1> ─────────────────────────────────────
// NB : on ne compte PAS les <h1> de tout le fichier — Sargasses_PROD.jsx contient
// du code dormant (arène, onboarding, anciennes fiches) qui n'est pas monté sur
// la home. Le compte statique serait donc trompeur ; le rendu réel est vérifié
// au niveau DOM par le token `H1=` de ux-smoke.mjs (exécuté en CI).
const shellRendersSingleH1 = seoOpenH1.test(src) && !seoOpenP.test(src);
assert.ok(shellRendersSingleH1,
  'le shell carte doit rendre exactement un <h1> sr-only, et plus aucun <p> de heading');

// ── 3. Le <h1> doit rester invisible (aucun changement visuel) ──────────────
const h1Line = src.split(/\r?\n/).find(l => /<h1\s+style=\{\{position:"absolute",width:"1px"/.test(l)) || '';
assert.ok(/position:"absolute"/.test(h1Line), 'le <h1> sort du flux (aucun décalage visuel)');
assert.ok(/width:"1px",height:"1px"/.test(h1Line), 'le <h1> est réduit à 1px (invisible)');
assert.ok(/clip:"rect\(0,0,0,0\)"/.test(h1Line), 'le <h1> est clippé à zéro (invisible)');
assert.ok(/whiteSpace:"nowrap"/.test(h1Line), 'le <h1> reste sur une ligne (pas de saut de layout)');

// ── 4. Le texte reste multilingue (3 langues, aucune chaîne inventée) ───────
assert.ok(/Sargazo en \$\{REGION\.name\} por satélite — mapa de playas hoy/.test(src), 'libellé ES conservé');
assert.ok(/\$\{REGION\.name\} sargassum by satellite — beach map today/.test(src), 'libellé EN conservé');
assert.ok(/Sargasses Martinique par satellite — carte et plages aujourd'hui/.test(src), 'libellé FR MQ conservé');
assert.ok(/Sargasses Guadeloupe par satellite — carte et plages aujourd'hui/.test(src), 'libellé FR GP conservé');

// ── 5. La fiche plage rend SON entité (défaut mesuré 2026-12-06, 8/8 pages) ──
// Le heading SSR de la page doit être réutilisé sur les routes fiche, sans
// aucune copie inventée : le texte rendu est exactement celui du <noscript>.
assert.ok(src.includes('const BEACH_ROUTE_RE=/^\\/(?:plages|beaches|playas)\\/([^/]+)\\/?$/'),
  'la route fiche doit être reconnue (plages|beaches|playas/<slug>/, mêmes préfixes que le deep-link du shell)');
assert.ok(src.includes('const BEACH_PAGE_H1='), 'le helper de heading SSR de fiche doit exister');
assert.ok(src.includes('document.querySelectorAll("noscript")'),
  'le heading doit être lu dans le <noscript> SSR de la page');
assert.ok(src.includes('const h=/>\\s*<h1[^>]*>([\\s\\S]*?)<\\/h1>/.exec('),
  'le parsing doit cibler le <h1> du bloc SSR');
assert.ok(src.includes('d.innerHTML=h[1]') && src.includes('d.textContent'),
  'les entités HTML doivent être décodées (pas de & rendu dans le heading)');
assert.ok(src.includes('(d.textContent||"").replace(/\\s+/g," ").trim()'),
  'le heading rendu doit être normalisé (espaces) — identique au no-JS après normalisation');
// Zones côtières (/plages/plages-<zone>/) = écran carte monté → PAS une fiche.
assert.ok(src.includes('Object.values(COAST_ZONES).flat().some(z=>z.slug===_slug)'),
  'les slugs de zone côtière doivent être exclus (écran carte monté, pas une fiche)');
// Garde : la lecture doit être défensive (aucune exception au montage du shell).
assert.ok(src.includes('}catch(_){}') && src.includes('return ""})()'),
  'le helper doit être fail-safe (heading vide → fallback régional, jamais une exception)');
// Régression guard : le régional doit rester un FALLBACK, jamais la seule source.
assert.ok(seoOpenH1.test(src),
  'le heading SSR de fiche doit primer ; le mot-clé régional reste le fallback');

// ── 6. Les HUBS SSR rendent AUSSI leur heading (/plages/, /beaches/, /playas/,
//       /previsions/) — même défaut, même remède (mesuré 2026-12-06, 8 pages) ────
// DÉFAUT MESURÉ : /plages/ rendait « Sargasses Martinique par satellite — carte et
// plages aujourd'hui » (mot-clé de la home) alors que son <noscript> SSR porte
// « Toutes les plages de Martinique », identique au <title> de la page. 6 hubs
// plage + 2 /previsions/ (MQ, GP — 404 sur MIA/PC/CUN/TUL) perdaient leur entité.
assert.ok(src.includes('const HUB_ROUTE_RE=/^\\/(?:plages|beaches|playas|previsions)\\/?$/'),
  'les routes hub (plages|beaches|playas|previsions, sans slug) doivent être reconnues');
assert.ok(/const _isHub=HUB_ROUTE_RE\.test\(_path\)/.test(src),
  'la détection hub doit être testée sur le pathname réel de la page');
assert.ok(/if\(!_m&&!_isHub\)return ""/.test(src),
  'hors route fiche ET hors hub, la lecture SSR ne doit rien renvoyer (fallback régional)');
assert.ok(/const _slug=_m\?_m\[1\]:""/.test(src),
  'la lecture du slug doit rester défensive (hub = pas de slug)');
assert.ok(/if\(_slug&&Object\.values\(COAST_ZONES\)/.test(src),
  'l\'exclusion des zones côtières ne doit s\'appliquer qu\'aux routes fiche (slug non vide)');
// Garde anti-régression (FONCTIONNELLE, pas textuelle) : on extrait les deux
// regex de la source et on les exécute sur les routes réelles des 6 domaines.
assert.ok(/const _path=window\.location\.pathname\|\|""/.test(src),
  'la détection doit utiliser le pathname (pas l\'URL complète, pas l\'état React)');
const beachReLine = src.split(/\r?\n/).find(l => l.includes('const BEACH_ROUTE_RE='))
const hubReLine = src.split(/\r?\n/).find(l => l.includes('const HUB_ROUTE_RE='))
assert.ok(beachReLine && hubReLine, 'les deux regex de route doivent être déclarées au niveau module');
// (extraction de la SOURCE entre les délimiteurs /…/ de la regex littérale)
const beachRe = new RegExp(beachReLine.slice(beachReLine.indexOf('/^') + 1, beachReLine.lastIndexOf('/')))
const hubRe = new RegExp(hubReLine.slice(hubReLine.indexOf('/^') + 1, hubReLine.lastIndexOf('/')))
// Home et écrans sans heading SSR : JAMAIS captés (fallback régional intact).
for (const homePath of ['/', '']) {
  assert.ok(!beachRe.test(homePath) && !hubRe.test(homePath),
    'la home (' + JSON.stringify(homePath) + ') ne doit jamais entrer dans la détection SSR');
}
// Hubs captés (avec et sans slash final) — entité « Toutes les plages… » rendue.
for (const hub of ['/plages/', '/plages', '/beaches/', '/playas/', '/previsions/']) {
  assert.ok(hubRe.test(hub) && !beachRe.test(hub),
    'hub ' + hub + ' doit être reconnu comme hub (heading SSR relu)');
}
// Fiches captées par la regex fiche (et PAS par la regex hub → slug ≠ route exacte).
for (const fiche of ['/plages/anse-mitan/', '/beaches/south-beach/', '/playas/playa-paraiso/']) {
  assert.ok(beachRe.test(fiche) && !hubRe.test(fiche),
    'fiche ' + fiche + ' doit rester sur la route fiche (pas absorbée par le hub)');
}

console.log('OK Test 6: les hubs SSR (/plages/, /beaches/, /playas/, /previsions/) rendent leur heading, home hors détection');
// ── 7. L'ARTICLE ÉDITORIAL SSR doit être MONTÉ dans #root ───────────────────
// DÉFAUT PRODUCTION MESURÉ (2026-12-06, 53 routes, 6 domaines, Playwright
// Chromium 390×844 UA iPhone, réseau réel) : chaque page éditoriale SSR livre
// son article (<article><h1>…</h1><p>…<a>…</h2></article>, 4→85 liens) dans un
// <noscript> HORS #root, en fin de <body>. JS actif, ce bloc reste du texte brut
// et React remplace #root par la HOME : 44/44 routes mesurées rendaient la carte
// (rootTextLen ≈ 1360–1490, h1 = mot-clé régional) alors que document.title était
// correct. L'utilisateur arrivé de Google ne voyait donc jamais la page.
// Correctif verrouillé ici : le <noscript> hors #root est remonté tel quel.
assert.ok(src.includes('const SSR_EDITORIAL_ARTICLE='),
  'le helper d\'article éditorial SSR doit exister');
assert.ok(src.includes('const SSR_ART_ON='),
  'le kill-switch ?ssrart=0 doit exister (rollback immédiat, sans redeploy)');
assert.ok(/\[\?&\]ssrart=0/.test(src), 'rollback ?ssrart=0 documenté dans la source');
assert.ok(src.includes('document.createElement("template")'),
  'le contenu du noscript doit être parsé HORS document (aucun effet de bord)');
assert.ok(/if\(_root&&_root\.contains\(_b\)\)continue/.test(src),
  'le contenu DANS #root (home : supprimé par createRoot) doit être exclu du remontage');
assert.ok(/if\(!\/<h1\[\\s>\]\/\.test\(_raw\)\)continue/.test(src),
  'un bloc noscript sans heading ne doit pas être remonté (garde)');
assert.ok(src.includes('dangerouslySetInnerHTML={{__html:_ssrArticle}}'),
  'l\'article doit être monté TEL QUEL (zéro copie inventée, JS == no-JS)');
assert.ok(src.includes('className="sg-sr-art"'),
  'le lecteur doit être scopé par une classe (styles dédiés, aucun reset global)');
assert.ok(src.includes('_ssrArticle?null:<h1 style={{position:"absolute"'),
  'l\'article monté porte son <h1> visible → le sr-only doit être sauté (un seul h1/page)');
// z-index calibré par sonde navigateur (H4) : --z-hero (1050) passe SOUS le bandeau
// hero HomeHeroV2 (.hh-root, z-index:1425, calibré 2026-11-28) → l'en-tête du hero
// peignait par-dessus le lecteur et INTERCEPTAIT le ✕ (elementFromPoint renvoyait
// HEADER.hh-top, clic réel impossible). Le lecteur doit donc être > 1425 tout en
// restant sous les toasts (1480) et la bannière de consentement (1500).
// (extraction depuis la ligne du panneau .sg-sr-art, pas d'une autre modale)
const panelLine = src.split(/\r?\n/).find(l => l.includes('className="sg-sr-art"') && l.includes('zIndex:'))
const zPanelMatch = panelLine ? /zIndex:(\d+)/.exec(panelLine) : null
assert.ok(zPanelMatch, 'le panneau lecteur doit porter un z-index littéral (pas var(--z-hero))')
const zPanel = Number(zPanelMatch[1])
assert.ok(zPanel > 1425, 'le lecteur doit passer AU-DESSUS du hero bandeau (.hh-root 1425), reçu ' + zPanel)
assert.ok(zPanel < 1480, 'le lecteur doit rester SOUS les toasts (1480) / bannière (1500), reçu ' + zPanel)
// Garde anti-régression FONCTIONNELLE : les exclusions de route sont extraites de
// la source et exécutées sur les routes réelles des 6 domaines.
// (extraction entre le délimiteur initial /^ et le $/ final du littéral regex)
function extractRe(src, marker) {
  const line = src.split(/\r?\n/).find(l => l.includes(marker))
  if (!line) return null
  const from = line.indexOf('/^')
  const to = line.indexOf('$/')
  if (from < 0 || to < 0) return null
  return new RegExp(line.slice(from + 1, to + 1))
}
const ficheRe = extractRe(src, 'const SSR_ARTICLE_FICHE_RE=')
const homeRe = extractRe(src, 'noscript DANS #root')
assert.ok(ficheRe && homeRe, 'les exclusions fiche/home doivent être déclarées au niveau module');
// Fiches : feuille SPA réelle → JAMAIS remontées (doublon de contenu évité).
for (const fiche of ['/plages/plage-des-salines/', '/beaches/south-beach/', '/playas/playa-paraiso/', '/es/playas/miami-beach/', '/en/beaches/playa-delfines/']) {
  assert.ok(ficheRe.test(fiche) && !homeRe.test(fiche),
    'fiche ' + fiche + ' doit rester exclue du remontage (feuille SPA)');
}
// Routes éditoriales/hubs remontables (mesurées rendues HOME avant correctif).
for (const editorial of ['/faq/', '/conditions/', '/alertes/', '/sargasses-le-marin/', '/sargasses-saint-pierre/', '/bilan-sargasses-2025/', '/methode-carte/', '/nettoyer-sargasses/', '/carte-sargasses/', '/mapa-sargazo/', '/methodology/', '/que-es-el-sargazo/', '/porque-hay-tanto-sargazo-tulum/', '/plages/', '/beaches/', '/playas/', '/previsions/', '/en/beaches/', '/es/playas/']) {
  assert.ok(!ficheRe.test(editorial) && !homeRe.test(editorial),
    'route éditoriale ' + editorial + ' doit rester remontable');
}
// Homes : jamais captées (leur noscript est DANS #root, mot-clé régional intact).
for (const homePath of ['/', '/en/', '/es/', '/en', '/es']) {
  assert.ok(homeRe.test(homePath) && !ficheRe.test(homePath),
    'home ' + JSON.stringify(homePath) + ' ne doit jamais déclencher de remontage');
}
console.log('OK Test 7: l\'article éditorial SSR (noscript hors #root) est remonté, fiches/homes exclues');
