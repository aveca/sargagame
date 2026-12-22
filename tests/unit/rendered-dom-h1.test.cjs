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
 *
 * TROISIÈME DÉFAUT (2026-12-07, SARG-8H-H5) : la pill de fraîcheur `.sg-live`
 * (« Observation du jour » / « vérification en cours », teal, unique lien vers
 * la source Copernicus) était rognée à toutes les largeurs — voir §8.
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
// ── 8. PILL FRAÎCHEUR `.sg-live` : plus de rognage, à TOUTES les largeurs ─────
// DÉFAUT PRODUCTION MESURÉ (2026-12-07, 6 domaines, Playwright Chromium, mobile
// 320/360/390/430 + desktop 1024/1280/1440/1920) : `a.sg-live` — pill « Observation
// du jour » / « vérification en cours », teal, SEUL lien vers la source Copernicus
// et signal de fraîcheur PRIMAIRE de la carte — était le seul enfant du rail sans
// `flex-shrink:0` ET portait `min-width:0` + `overflow:hidden` : il absorbait à lui
// seul tout le débordement du rail et son label `white-space:nowrap` (130px) était
// rogné (pill écrasée à 22px en mobile ; clientWidth 115 vs scrollWidth 170 en
// desktop, chrome plafonnée à 460px). Et `padding-right:52px` de `.sg-header-row`
// (commit a60fee456) réservait 52px pour un `.sg-carib-btn` qui n'existe plus.
// Preuve APRÈS (h5-verify.cjs) : pill `pos=absolute` hors flux, `lblClipped=false`,
// rail `scroll==client` aux 7 largeurs, `outOfViewport=[]`, `overlaps=[]`.
const css = fs.readFileSync(path.join(root, 'src', 'app-runtime.css'), 'utf8')
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
const wmv = fs.readFileSync(path.join(root, 'src', 'WorldMapView.jsx'), 'utf8')

// profondeur d'accolades à l'OUVERTURE de chaque ligne (commentaires neutralisés)
function cssLineDepths(text) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
  const depths = []
  let d = 0
  for (const line of clean.split(/\r?\n/)) {
    depths.push(d)
    for (const ch of line) { if (ch === '{') d++; else if (ch === '}') d-- }
  }
  return depths
}
function cssBlock(lines, idx) {
  let depth = 0, started = false, out = []
  for (let i = idx; i < lines.length; i++) {
    out.push(lines[i])
    for (const ch of lines[i]) { if (ch === '{') { depth++; started = true } else if (ch === '}') depth-- }
    if (started && depth <= 0) break
  }
  return out.join('\n')
}
const cssLines = css.split(/\r?\n/)
const cssDepths = cssLineDepths(css)

// (a) la pill sort du flux du rail et occupe la rangée vide du cluster .sg-mapnav
const pillIdx = cssLines.findIndex(l => /^\s*\.sg-rail\s+\.sg-live\{/.test(l))
assert.ok(pillIdx >= 0, 'la règle .sg-rail .sg-live (pill hors flux) doit exister dans app-runtime.css')
assert.equal(cssDepths[pillIdx], 0,
  'la règle pill doit être hors de toute @media — le rognage desktop a été mesuré à 1024–1920px, reçu profondeur ' + cssDepths[pillIdx])
const pillRule = cssBlock(cssLines, pillIdx)
assert.match(pillRule, /position:absolute/, 'la pill doit sortir du flux du rail (position:absolute)')
assert.match(pillRule, /left:0/, 'la pill doit s\'ancrer à gauche du chrome (rangée vide sous le rail)')
assert.match(pillRule, /top:50px/, 'la pill doit occuper la rangée du cluster (top:50px relatif au rail → y=62)')
assert.match(pillRule, /flex:0 0 auto/, 'la pill ne doit plus jamais rétrécir (flex:0 0 auto)')
assert.match(pillRule, /max-width:none/, 'max-width:none neutralise le min-width:0 hérité (label nowrap non rogné)')
assert.match(pillRule, /height:44px/, 'la pill doit garder une cible tactile de 44px')
assert.match(pillRule, /z-index:\d+/, 'z-index littéral (pas de var() qui pourrait passer sous une couche carte)')
// la pill doit rester RENDUE : le correctif la déplace, il ne la supprime pas
assert.match(src, /className="sg-seg sg-live"/, 'la pill fraîcheur doit rester rendue dans le rail (déplacée, jamais supprimée)')
assert.match(src, /href="https:\/\/marine\.copernicus\.eu"/, 'la pill doit rester le lien vers la source Copernicus')

// (b) le doublon compte ne sort du rail qu'aux très petites largeurs
const acctIdx = cssLines.findIndex(l => /\.sg-util\s+\.sg-util-acct\{display:none\}/.test(l))
assert.ok(acctIdx >= 0, 'le masquage conditionnel .sg-util .sg-util-acct doit exister')
assert.ok(cssDepths[acctIdx] > 0,
  'le retrait du bouton compte doit rester conditionné à une media query (jamais global)')
let acctMedia = ''
for (let i = acctIdx; i >= 0; i--) {
  const m = /@media\(([^)]*)\)/.exec(cssLines[i])
  if (m) { acctMedia = m[1]; break }
}
const acctMax = /max-width:\s*(\d{2,4})px/.exec(acctMedia)
assert.ok(acctMax && Number(acctMax[1]) <= 380,
  'le doublon compte ne doit être masqué que sur les très petites largeurs (≤380px), reçu ' + JSON.stringify(acctMedia))
// Garde FONCTIONNELLE : retirer un doublon ne doit perdre AUCUNE fonction — le
// cluster .sg-mapnav (rendu juste sous le rail) offre les deux mêmes entrées.
const acctLine = src.split(/\r?\n/).find(l => /<button\s+className="sg-util-acct"/.test(l))
assert.ok(acctLine && /onClick=\{onAccess\}/.test(acctLine),
  'le bouton compte du rail doit garder le même handler onAccess que le doublon du cluster')
assert.match(wmv, /className="sg-mapnav"[\s\S]{0,240}onAccess\(\)/,
  'le cluster .sg-mapnav doit continuer à offrir le point d\'entrée compte (onAccess) — aucune fonction perdue')
assert.match(wmv, /className="sg-mapnav"[\s\S]{0,240}onEnableNotif\(\)/,
  'le cluster .sg-mapnav doit continuer à offrir la cloche alertes (onEnableNotif)')

// (c) la réserve morte du header doit rester supprimée
assert.ok(!/\.sg-header-row\{padding-right:52px\}/.test(indexHtml),
  'la réserve morte padding-right:52px (.sg-carib-btn disparu du JSX) doit rester supprimée')
assert.match(indexHtml, /Rollback/, 'la suppression doit documenter son rollback dans index.html')
assert.ok(!src.includes('className="sg-carib-btn"'),
  '.sg-carib-btn ne doit pas revenir dans le JSX (sinon la réserve du header redevient nécessaire)')
console.log('OK Test 8: pill fraîcheur hors flux (toutes largeurs), doublon compte masqué à ≤360px, réserve morte supprimée');

// ═══ 9. RAIL HEADER MORT EN MODE WORLD : wrappers masqués, contrôles migrés ═══
// DÉFAUT PRODUCTION MESURÉ (2026-12-07, 6 domaines + local, clics réels
// Playwright) : la racine WorldMapView (fixed, zIndex:1020, fond opaque) est
// peinte PAR-DESSUS les wrappers z700 du Header et de la recherche basse ⇒
// invisibles ET incliquables (timeout au clic). Seuls cloche+compte avaient
// un doublon visible (.sg-mapnav) ; îles MQ/GP, langue, thème et pill fraîcheur
// étaient perdus pour le pointeur (et pièges à Tab invisibles au clavier).
// Correctif SARG-8H-H6 : en mode world, les wrappers z700 sont masqués
// (display:none, plus aucun focusable invisible) et les contrôles sont rendus
// dans la chrome carte (segment îles + stickers thème/langue, rootMode only).
// Rollback : ?mapchrome=0 → état antérieur exact. Ce verrou échoue si le
// masquage disparaît, si les props carte sont débranchées, si le track
// sg_island_switch (parité rail) saute, ou si le masquage thème ≤360px devient
// global (réglage perdu à toutes les largeurs).
assert.match(src, /const MAPCHROME_OFF=/, 'le flag rollback ?mapchrome=0 doit exister (SARG-8H-H6)');
assert.match(src, /const worldMapLive=showArchipel&&mapWorld==="world"&&!view3d/,
  'worldMapLive doit décrire exactement le montage de WorldMapView (showArchipel + monde + hors view3d)');
assert.match(src, /display:\(showPremium\|\|\(\(worldMapLive\|\|archipelLive\)&&!MAPCHROME_OFF\)\)\?"none":undefined/,
  'le wrapper Header doit être masqué en mode world ET en mode contrôle (la chrome carte fait foi)');
assert.match(src, /\{view==="map"&&!\(\(worldMapLive\|\|archipelLive\)&&!MAPCHROME_OFF\)&&\(/,
  'le panneau recherche bas z700 doit être masqué en mode world et contrôle (même cause racine)');
assert.match(src, /const mapChromeProps=MAPCHROME_OFF\?\{\}:\{/,
  'les props chrome monde/contrôle doivent venir d UN objet partagé (budget eager : duplication = +1,2 Ko)');
assert.ok((src.match(/\{\.\.\.mapChromeProps\}/g) || []).length >= 2,
  'mapChromeProps doit être répandu aux deux sites de montage (WorldMapView + ArchipelView)');
assert.match(src, /onLangToggle:toggleLang,/,
  'la langue doit être transmise aux cartes (même toggleLang que le Header)');
assert.match(src, /onThemeToggle:toggleTheme/,
  'le thème doit être transmis aux cartes (même toggleTheme que le Header)');
assert.match(src, /onIslandChange:IS_NEW_REGION\?undefined:\(id\)=>\{setIsland\(id\);setSelectedBeach\(null\)\}/,
  'le segment îles doit recevoir le même handler que le rail, absent en nouvelle région (build mono-région)');
assert.match(wmv, /const showMapIsland = rootMode && !!onIslandChange/,
  'le segment îles carte doit être gaté rootMode + prop transmise');
assert.match(wmv, /const showMapLang = rootMode && !!onLangToggle && !!langNext/,
  'le sticker langue carte doit être gaté rootMode + props transmises');
assert.match(wmv, /const showMapTheme = rootMode && !!onThemeToggle/,
  'le sticker thème carte doit être gaté rootMode + prop transmise');
assert.match(wmv, /track&&track\("sg_island_switch",\{to:id\}\)/,
  'le segment îles carte doit garder le track sg_island_switch du rail');
assert.match(wmv, /aria-pressed=\{island===id\}/,
  'le segment îles carte doit exposer l\'île active (aria-pressed)');
const themeIdx = cssLines.findIndex(l => /\.sg-mapnav-theme\{display:none/.test(l));
assert.ok(themeIdx >= 0, 'le masquage ≤360px du sticker thème carte doit exister (chevauchement segment îles à 320px)');
let themeMedia = '';
for (let i = themeIdx; i >= 0; i--) { const m = /@media\(([^)]*)\)/.exec(cssLines[i]); if (m) { themeMedia = m[1]; break } }
const themeMax = /max-width:\s*(\d{2,4})px/.exec(themeMedia);
assert.ok(themeMax && Number(themeMax[1]) <= 360,
  'le sticker thème ne doit être masqué que ≤360px (accessible ≥390px), reçu ' + JSON.stringify(themeMedia));
// le skin .sg-onink-scope strippe le fond inline des <button> : sans règle
// forcée, l'île active resterait visuellement indistincte (aria seul ne suffit pas)
assert.match(css, /\.sg-mapisl\.sg-mapisl\.sg-mapisl\[aria-pressed="true"\]\{background:#FFC72C!important\}/,
  'l\'or de l\'île active doit être re-forcé en triple-classe !important (skin .sg-onink-scope)');
assert.match(wmv, /className="sg-mapisl"/, 'les boutons du segment îles carte doivent porter la classe sg-mapisl');
// revue 2026-12-22 : le reset .sg-onink-scope strippe aussi le
// border-radius:999 inline ⇒ fond or actif à coins carrés débordant de la
// pill (desktop + mobile 390). Le radius doit être re-forcé triple-classe.
assert.match(css, /\.sg-mapisl\.sg-mapisl\.sg-mapisl\{border-radius:999px!important\}/,
  'le radius pill du segment îles doit être re-forcé en triple-classe !important (skin .sg-onink-scope)');
console.log('OK Test 9: rail masqué en mode world, contrôles migrés dans la chrome carte (îles/langue/thème), rollback ?mapchrome=0');

// ═══ 10. MÊME DÉFAUT EN MODE CONTRÔLE (SARG-8H-O12) + PILL z710 + STUB MORT ═══
// L'ArchipelView INTERNE (Sargasses_PROD, fixed z1006 opaque) couve le rail
// z700 exactement comme WorldMapView : mesuré en contrôle (clics bloqués).
// Correctif : archipelLive masque les mêmes wrappers, les contrôles sont
// rendus dans la chrome contrôle (segment îles + cluster verre), la pill
// « prochaine plage » z710 est masquée sous les deux cartes, et le stub
// jamais importé src/ArchipelView.jsx est supprimé (piège à confusion).
// Ce verrou échoue si le masquage contrôle disparaît, si la pill z710 redevient
// rendue sous une carte opaque, ou si le stub mort réapparaît.
assert.match(src, /const archipelLive=showArchipel&&mapWorld!=="world"&&!view3d/,
  'archipelLive doit décrire exactement le montage de l ArchipelView interne (showArchipel + contrôle + hors view3d)');
assert.match(src, /\{nextSuggestion&&!selectedBeach&&view==="map"&&!\(\(worldMapLive\|\|archipelLive\)&&!MAPCHROME_OFF\)&&\(/,
  'la pill nextSuggestion z710 doit être masquée sous les cartes opaques world ET contrôle');
assert.match(src, /const showArchIsland=rootMode&&tour==null&&!!onIslandChange/,
  'le segment îles contrôle doit être gaté rootMode + hors tour guidé + prop transmise');
assert.match(src, /const showArchCluster=rootMode&&tour==null&&\(!!onAccess\|\|!!onEnableNotif\|\|showArchTheme\|\|showArchLang\)/,
  'le cluster contrôle doit être gaté rootMode + hors tour guidé + au moins un contrôle transmis');
const archControls = fs.readFileSync(path.join(root, 'src', 'ArchipelChromeControls.jsx'), 'utf8')
assert.match(archControls, /className="sg-arch-seg-btn"/,
  'les boutons du segment îles contrôle doivent porter sg-arch-seg-btn (fond forcé car le skin strippe l inline)');
assert.match(archControls, /track && track\("sg_island_switch", \{ to: id \}\)/,
  'le segment îles contrôle (chunk lazy) doit garder le track sg_island_switch du rail');
assert.match(src, /\(showArchIsland\|\|showArchCluster\)&&\(\s*<Suspense fallback=\{null\}><LazyArchipelChromeControls/,
  'la chrome contrôle doit être montée en lazy (hors budget eager, montée uniquement en mode contrôle)');
assert.match(css, /\.sg-arch-btn\.sg-arch-btn\.sg-arch-btn\{[^}]*background:rgba\(4,9,11,\.55\)!important/,
  'les stickers contrôle doivent être forcés en verre triple-classe (skin .theme-comic button sinon crème)');
assert.match(css, /\.sg-arch-seg-btn\.sg-arch-seg-btn\.sg-arch-seg-btn\[aria-pressed="true"\]\{background:#FFC72C!important;color:#0d0b14!important\}/,
  'l or de l île active contrôle doit être re-forcé (skin .theme-comic button)');
assert.ok(!fs.existsSync(path.join(root, 'src', 'ArchipelView.jsx')),
  'le stub mort src/ArchipelView.jsx (jamais importé) doit rester supprimé — le mode contrôle rend l ArchipelView interne');
console.log('OK Test 10: rail masqué en mode contrôle, contrôles migrés dans la chrome contrôle, pill z710 masquée sous les cartes, stub mort supprimé');

// ═══ 11. DOUBLE <h1> /alertes/ (SARG-8H-O8) : le panneau AlertHub est un <h2> ═══
// Mesuré navigateur (preview MQ, 2026-12-07) : /alertes/ rendait DEUX <h1> —
// l'article SSR (« Alertes sargasses Martinique et Guadeloupe — Le Veilleur »)
// + le panneau AlertHub (« On surveille ta plage pendant que tu dors. ») quand
// l'article est ouvert, et le sr-only régional + le panneau quand il est fermé.
// Le <h1> de la page est l'article (ouvert) ou le sr-only (fermé) : le heading
// du panneau doit donc être un <h2>. Ce verrou échoue si un <h1> réapparaît
// dans le composant AlertHub.
{
  // AlertHub vit dans EngagementOverlays.jsx (chunk lazy, split eager 2026-12-21).
  const overlaysSrc = fs.readFileSync(path.join(root, 'src', 'EngagementOverlays.jsx'), 'utf8')
  const start = overlaysSrc.indexOf('function AlertHub(')
  assert.ok(start >= 0, 'composant AlertHub introuvable dans EngagementOverlays.jsx')
  const nextFn = overlaysSrc.indexOf('\nexport function ', start + 1)
  const alertHubBlock = overlaysSrc.slice(start, nextFn > start ? nextFn : start + 8000).replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!/<h1[\s>]/.test(alertHubBlock),
    'AlertHub ne doit contenir aucun <h1> (le <h1> de page est l article SSR ou le sr-only)');
  assert.match(alertHubBlock, /<h2[^>]*>\s*\{_t\(lang,"On surveille ta plage pendant que tu dors\./,
    'le heading du panneau doit être un <h2> portant le texte « On surveille ta plage… »');
  assert.match(alertHubBlock, /<\/h2>/,
    'le heading déclassé doit être fermé en </h2>');
}
console.log('OK Test 11: panneau AlertHub en <h2> — un seul <h1> par page sur /alertes/ (article ouvert comme fermé)');

// ── 12. Le h1 sr-only régional suit la LANGUE de la page (/en/, /es/) ────────
// DÉFAUT MESURÉ (2026-12-16, build prod, Chromium 390x844) : /en/ se déclare
// lang="en" (hero anglais « KNOW WHERE TO SWIM ») mais son unique <h1> rendu
// était encore le mot-clé français « Sargasses Martinique par satellite… ».
// Correctif : la branche MQ/GP passe par _t(lang, fr, en, es).
const mqGpLine = src.split(/\r?\n/).find(l => l.includes('island==="mq"?_t(lang,')) || ''
assert.ok(mqGpLine, 'la branche MQ doit sélectionner le h1 par la langue (_t(lang, …))')
assert.ok(mqGpLine.includes('_t(lang,"Sargasses Guadeloupe par satellite'),
  'la branche GP doit aussi sélectionner le h1 par la langue')
for (const en of ['Martinique sargassum by satellite — beach map today', 'Guadeloupe sargassum by satellite — beach map today']) {
  assert.ok(mqGpLine.includes(en), 'libellé EN du h1 régional présent : ' + JSON.stringify(en))
}
for (const es of ['Sargazo en Martinique por satélite — mapa de playas hoy', 'Sargazo en Guadalupe por satélite — mapa de playas hoy']) {
  assert.ok(mqGpLine.includes(es), 'libellé ES du h1 régional présent : ' + JSON.stringify(es))
}
// Le français reste la première branche (aucune régression FR).
assert.ok(/island==="mq"\?_t\(lang,"Sargasses Martinique par satellite/.test(mqGpLine),
  'libellé FR MQ conservé en première branche')
console.log('OK Test 12: le h1 sr-only régional est localisé (FR/EN/ES) au lieu du seul français')
