'use strict'

/**
 * oi-commercial.cjs
 * SARG-PE2027-D6-COMMERCIAL-20261216-01
 *
 * Socle partagé des pages commerciales statiques (/offres/ et /premium/) sous
 * le design system Ocean Intelligence :
 *   - la FEUILLE DE STYLE du design system est copiée à l'identique depuis sa
 *     source unique (src/design-system/ocean-intelligence.css) dans la sortie
 *     déployée : aucune palette n'est recopiée à la main, aucune dérive ;
 *   - le CSS COMMUN aux deux pages (chrome, pied de page, sections) est une
 *     chaîne consommée par les deux générateurs, pour une seule source.
 *
 * Aucun prix, aucun CTA de caisse, aucun texte commercial validé n'est défini
 * ici : uniquement de la présentation (tokens --oi-*).
 */

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const OI_CSS_SRC = path.join(ROOT, 'src', 'design-system', 'ocean-intelligence.css')
const OI_CSS_PUBLIC = '/design-system/ocean-intelligence.css'

/** Chemin public de la feuille du design system servie aux pages commerciales. */
function oiStylesheetHref() {
  return OI_CSS_PUBLIC
}

/**
 * Écrit la feuille statique du design system dans une sortie déployée
 * (dist/, dossier FTP d'une région). Copie byte-identique de la source unique.
 */
function writeOiAssets(outDir) {
  const css = fs.readFileSync(OI_CSS_SRC, 'utf8')
  const dest = path.join(outDir, OI_CSS_PUBLIC.replace(/^\/+/, ''))
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, css, 'utf8')
  return OI_CSS_PUBLIC
}

// ── CSS commun /offres/ + /premium/ ─────────────────────────────────────────
// Contrat : uniquement des var(--oi-*), jamais une couleur brute ; toute
// taille de texte littérale est >= 14 px (plancher propriétaire mobile, verrou
// offres-page-text-floor / premium-text-min-14px).
const COMMERCIAL_CSS = `
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;background:var(--oi-bg);background-image:radial-gradient(var(--oi-line) 1px,transparent 1px);background-size:22px 22px}
h1{font-family:var(--oi-font-display);font-weight:400;letter-spacing:.02em;font-size:var(--oi-t-h1);line-height:var(--oi-lh-head);letter-spacing:.005em;text-transform:uppercase;text-wrap:balance;margin:0 0 var(--oi-s-2);color:var(--oi-ink)}
h2{font-family:var(--oi-font-display);font-weight:400;letter-spacing:.02em;font-size:var(--oi-t-h2);line-height:1.15;letter-spacing:.01em;text-transform:uppercase;text-wrap:balance;margin:0 0 var(--oi-s-2);color:var(--oi-ink)}
h3{font-family:var(--oi-font-body);font-size:var(--oi-t-h3);font-weight:800;line-height:1.3;margin:0 0 var(--oi-s-2);color:var(--oi-ink)}
p{margin:0 0 var(--oi-s-3);color:var(--oi-ink-2)}
.oi-header{position:sticky;top:0;z-index:var(--oi-z-header);background:var(--oi-glass);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--oi-line)}
.oi-header__row{display:flex;align-items:center;flex-wrap:wrap;gap:var(--oi-s-2);max-width:1180px;margin:0 auto;min-height:56px;padding:var(--oi-s-2) var(--oi-gutter)}
.oi-header__tools{margin-left:auto;display:flex;align-items:center;gap:var(--oi-s-1);flex-wrap:wrap}
.oi-brand{display:flex;align-items:center;gap:var(--oi-s-2);color:var(--oi-ink);text-decoration:none}
.oi-brand__mark{display:grid;place-items:center;width:34px;height:34px;border-radius:var(--oi-r-ctl);background:var(--oi-surface-2);border:1px solid var(--oi-line-strong);color:var(--oi-accent)}
.oi-brand__name{font-family:var(--oi-font-display);font-weight:400;font-size:17px;line-height:1;letter-spacing:.06em;text-transform:uppercase}
.oi-icon-btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--oi-s-1);min-width:var(--oi-target);min-height:var(--oi-target);padding:0 var(--oi-s-2);border-radius:var(--oi-r-ctl);border:1px solid transparent;color:var(--oi-ink-2);font-size:14px;font-weight:700;text-decoration:none}
.oi-icon-btn:hover{background:var(--oi-surface-2);color:var(--oi-ink)}
.oi-icon-btn svg{width:20px;height:20px}
.oi-page{max-width:1180px;margin:0 auto;padding:var(--oi-s-5) var(--oi-gutter) var(--oi-s-7)}
.oi-lead{font-size:var(--oi-t-lead);line-height:1.5;color:var(--oi-ink-2);max-width:62ch}
.oi-foot{margin-top:var(--oi-s-7);border-top:1px solid var(--oi-line);background:var(--oi-bg-deep);color:var(--oi-ink-3)}
.oi-foot__row{display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--oi-s-4);max-width:1180px;margin:0 auto;padding:var(--oi-s-3) var(--oi-gutter) calc(var(--oi-s-4) + env(safe-area-inset-bottom))}
.oi-foot__brand{font-family:var(--oi-font-mono);font-size:14px;letter-spacing:.02em;margin-right:auto}
.oi-foot a{display:inline-flex;align-items:center;min-height:var(--oi-target);font-size:14px;font-weight:700;text-decoration:none;color:var(--oi-accent-2)}
.oi-foot a:hover{color:var(--oi-ink)}
.oi-section{margin:var(--oi-s-5) 0}
@media (min-width:768px){
  .oi-header__row{padding:var(--oi-s-2) var(--oi-gutter-lg)}
  .oi-page{padding:var(--oi-s-6) var(--oi-gutter-lg) var(--oi-s-8)}
  .oi-foot__row{padding:var(--oi-s-4) var(--oi-gutter-lg) calc(var(--oi-s-5) + env(safe-area-inset-bottom))}
}
`

module.exports = { oiStylesheetHref, writeOiAssets, COMMERCIAL_CSS, OI_CSS_PUBLIC, OI_CSS_SRC }
