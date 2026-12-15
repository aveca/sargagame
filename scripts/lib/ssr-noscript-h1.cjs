'use strict'

/**
 * ssr-noscript-h1.cjs — garantit UN <h1> non vide dans le HTML servi.
 *
 * Mesuré le 2026-12-16 : les accueils /en/ et /es/ (shells dérivés de la home
 * FR via htmlSubpage) étaient servis avec h1=0, le bloc <noscript><h1>…</h1>
 * de la home FR ayant été retiré sans remplacement localisé.
 *
 * Le bloc est injecté DANS #root (React le remplace au montage) et JAMAIS
 * hors #root : l'app remonte les noscript éditoriaux hors root comme contenu
 * visible (SSR_EDITORIAL_ARTICLE), un h1 étranger y deviendrait visible.
 *
 * Contrat : h1/p sont du HTML déjà sûr (mêmes chaînes que <title>/meta
 * description) ; un h1 vide est refusé ; une réinjection ne crée jamais un
 * second <h1>.
 */
function injectNoscriptHeading(html, h1, p) {
  if (!String(h1 || '').trim()) throw new Error('injectNoscriptHeading: h1 requis (jamais de h1 vide)')
  const out = String(html)
  if (out.includes('<noscript><h1>')) return out // déjà un h1 noscript : jamais deux
  const block = `<noscript><h1>${h1}</h1>${String(p || '').trim() ? `<p>${p}</p>` : ''}</noscript>`
  if (!out.includes('<div id="root">')) return out
  return out.replace('<div id="root">', `<div id="root">\n      ${block}`)
}

module.exports = { injectNoscriptHeading }
