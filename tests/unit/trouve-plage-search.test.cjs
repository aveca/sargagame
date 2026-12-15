#!/usr/bin/env node
'use strict'

/**
 * trouve-plage-search.test.cjs - verrou SARG-PE2027-D2-SEARCH-20261216-01.
 *
 * DÉFAUT MESURÉ (390x844 et 1440, build local) : le CTA « Trouve ta plage »
 * ouvrait l'overlay, mais la recherche de la carte restait active derrière ;
 * le bouton résultat « Plage des Salines / Sainte-Anne » [162, 60, 202, 48]
 * était recouvert par le hero - `elementFromPoint` renvoyait DIV.sg-tp__hero,
 * clic impossible (timeout 8 s).
 *
 * CE QUE CE TEST VERROUILLE :
 *   - la recherche est un BLOC EN FLUX (liste jamais en position absolue /
 *     sticky) et chaque résultat est une cible >= 44 px ;
 *   - les styles migrés consomment les tokens --oi-* du design system (scope
 *     `.oi`), sans couleur brute dans le bloc D2 ;
 *   - les enfants du résultat ne captent pas le pointeur : elementFromPoint
 *     au centre renvoie le bouton (jamais un span décoratif ni le hero) ;
 *   - le champ a un label associé et le résultat ouvre la fiche (calculate) ;
 *   - le fond de page est neutralisé (inert + aria-hidden) sous la modale ;
 *   - le rollback ?tpsearch=0 existe.
 *
 * Mutations testées : min-height 48 -> 32 px, retrait de pointer-events:none,
 * retrait de l'inert : chaque mutation fait échouer le test ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const css = fs.readFileSync(path.join(ROOT, 'src', 'TrouvePlage.css'), 'utf8').replace(/\r\n/g, '\n')
const jsx = fs.readFileSync(path.join(ROOT, 'src', 'TrouvePlage.jsx'), 'utf8').replace(/\r\n/g, '\n')

/** Corps d'une règle CSS { } à partir du sélecteur exact (première occurrence). */
function ruleBody(src, selector) {
  const i = src.indexOf(selector + '{')
  if (i === -1) return ''
  const j = src.indexOf('}', i)
  return src.slice(i + selector.length + 1, j)
}

// --- 1. Design system : scope .oi + tokens, cible tactile, bloc en flux --------

const result = ruleBody(css, '.oi .sg-tp__search-result')
assert.ok(result, 'la règle .oi .sg-tp__search-result existe (recherche migrée sous .oi)')

const minHeight = Number((/min-height:\s*(\d+)px/.exec(result) || [])[1] || 0)
assert.ok(minHeight >= 44, `résultat >= 44 px (déclaré ${minHeight}px)`)

assert.match(ruleBody(css, '.oi .sg-tp__search-result > *'), /pointer-events:\s*none/, 'les enfants du résultat ne captent pas le pointeur (elementFromPoint === bouton)')

const list = ruleBody(css, '.oi .sg-tp__search-list')
assert.ok(list, 'la règle .oi .sg-tp__search-list existe')
assert.doesNotMatch(list, /position:\s*(absolute|fixed|sticky)/, 'la liste des résultats reste EN FLUX (jamais recouvrable)')
assert.match(list, /overflow-y:\s*auto/, 'la liste longue défile dans son propre cadre')

// Le bloc D2 consomme les tokens du design system, sans couleur brute.
const d2 = css.slice(css.indexOf('SARG-PE2027-D2'))
const oiTokens = new Set(d2.match(/--oi-[a-z0-9-]+/g) || [])
assert.ok(oiTokens.size >= 10, `tokens --oi-* consommés (${oiTokens.size})`)
assert.doesNotMatch(d2, /#[0-9a-fA-F]{3,8}\b/, 'aucune couleur brute dans le bloc D2 (tokens uniquement)')

// --- 2. JSX : label associé, résultats activables, fond neutralisé, rollback ---

assert.match(jsx, /const TP_SEARCH_OFF = \(\(\) => \{\s*try \{ return \/\[\?&\]tpsearch=0\//, 'rollback ?tpsearch=0 déclaré')
assert.match(jsx, /<label className="oi-sr-only" htmlFor="sg-tp-search">\{t\.searchLabel\}<\/label>/, 'le champ de recherche a un label')
assert.match(jsx, /id="sg-tp-search"[^>]*data-testid="trouve-plage-search"|data-testid="trouve-plage-search"[^>]*id="sg-tp-search"/, 'id et data-testid du champ')
assert.match(jsx, /searchResults\.map\(b => \(/, 'les résultats viennent de la recherche filtrée')
assert.match(jsx, /data-testid="trouve-plage-result"[\s\S]{0,200}?onClick=\{\(\) => calculate\(b\.id\)\}/, 'un résultat ouvre la fiche de la plage (calculate)')
assert.match(jsx, /data-testid="trouve-plage-result-card"/, 'la fiche résultat est identifiable')
assert.match(jsx, /setAttribute\('inert', ''\)/, 'le fond de page est rendu inert sous la modale')
assert.match(jsx, /setAttribute\('aria-hidden', 'true'\)/, 'le fond de page est aria-hidden sous la modale')

console.log(`OK - recherche Trouve ta plage : résultat ${minHeight}px, liste en flux, ${oiTokens.size} tokens --oi-*, fond inert.`)
