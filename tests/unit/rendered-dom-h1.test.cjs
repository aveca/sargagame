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

console.log('OK Test 5: la fiche plage rend son heading SSR (entité + retard honnête), région en fallback');
