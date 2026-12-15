#!/usr/bin/env node
'use strict'

// Agent D — Volet 2 (P2) : prévisions des 4 domaines non français.
//   1. Les intros SEO annoncent le VRAI nombre de plages suivies (régions/*.json
//      = source de vérité, données régionales = 20 FL / 12 PC / 20 RM / 5 Tulum
//      avec levels+weekly pour chacune). Florida et Riviera Maya annonçaient 12.
//   2. La SPA reconnaît les slugs de prévisions régionaux (primaire + secondaire)
//      et affiche la landing prévisions au lieu de la carte d'accueil : la table
//      REGIONAL_FORECAST_PATHS de Sargasses_PROD.jsx doit rester en parité avec
//      les slugs de regions/seo-content/*.json (un slug renommé côté SEO doit
//      l'être ici, sinon la route retombe sur la carte).
//   3. Les heures d'observation dans l'app sont en UTC explicite (contrat
//      formatObservationTimestamp), pas l'heure locale du visiteur sans fuseau
//      (« 12:00 UTC » vs « 08:00 » pour la même observation).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf-8')
const trouve = fs.readFileSync(path.join(root, 'src/TrouvePlage.jsx'), 'utf-8')
const loadJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf-8'))

const REGIONS = ['florida', 'puntacana', 'rivieramaya', 'tulum']
// Fichiers de contenu par région : primaire + secondaire (s'il existe).
const contentFiles = (id) => {
  const out = [`regions/seo-content/${id}.json`]
  for (const l of ['en', 'es']) {
    const p = `regions/seo-content/${id}.${l}.json`
    if (fs.existsSync(path.join(root, p))) out.push(p)
  }
  return out
}
// Nombre revendiqué dans une intro (« We track 12 of them », « las 12 playas »…).
const claimedCounts = (text) => {
  const found = new Set()
  for (const m of String(text).matchAll(/(\d+)\s*(?:of them|beaches|playas|de ellas)/g)) found.add(Number(m[1]))
  for (const m of String(text).matchAll(/cada una de las (\d+)/g)) found.add(Number(m[1]))
  for (const m of String(text).matchAll(/Seguimos (\d+)/g)) found.add(Number(m[1]))
  return found
}

// --- 1. Comptes de plages : le contenu dit le vrai nombre suivi -------------
const expectedPaths = new Set()
for (const id of REGIONS) {
  const region = loadJson(`regions/${id}.json`)
  const n = region.beaches.length
  assert.ok(n > 0, `${id}: la région définit des plages`)
  // Les données régionales couvrent toutes les plages configurées.
  const data = loadJson(`public/api/copernicus/${id}/sargassum.json`)
  const covered = region.beaches.filter((b) => (data.levels || []).some((l) => l.id === b.id) || (data.weekly || {})[b.id])
  assert.strictEqual(covered.length, n, `${id}: données satellite pour les ${n} plages`)
  for (const file of contentFiles(id)) {
    const content = loadJson(file)
    const intro = content.pages?.forecast?.intro || ''
    const claimed = claimedCounts(intro)
    // Une intro sans revendication de nombre n'est pas un défaut (ex.
    // puntacana.es : paragraphe d'honnêteté sur la fraîcheur). Quand un
    // nombre est revendiqué, il doit être le vrai nombre suivi.
    if (claimed.size > 0) {
      assert.deepStrictEqual([...claimed], [n], `${file}: l'intro doit annoncer ${n} plages, pas ${[...claimed]}`)
    }
    // Aucune revendication « 12 » résiduelle dans le fichier quand n = 20.
    if (n !== 12) {
      assert.doesNotMatch(JSON.stringify(content), /12 (of them|beaches|playas|de ellas)|las 12 playas|each of the 12|We track 12|Seguimos 12/,
        `${file}: aucune revendication « 12 plages » quand la région en suit ${n}`)
    }
    // Slugs attendus dans la SPA : primaire à la racine, secondaire sous /<lang>/.
    const slug = content.pages?.forecast?.slug
    assert.ok(slug, `${file}: slug de prévisions défini`)
    const isPrimary = file === `regions/seo-content/${id}.json`
    const lang = isPrimary ? null : file.match(/\.([a-z]{2})\.json$/)[1]
    expectedPaths.add(isPrimary ? `/${slug}/` : `/${lang}/${slug}/`)
    // Contenu spécifique à la destination : pas de plage martiniquaise recyclée.
    assert.doesNotMatch(intro, /Grande Anse d'Arlet|Anse Dufour|Anse Mitan|Martinique/,
      `${file}: intro des prévisions sans plage martiniquaise`)
  }
}
// Cas particuliers Riviera Maya : la page extra et sa FAQ annoncent aussi 20.
{
  const rm = loadJson('regions/seo-content/rivieramaya.json')
  const extra = rm.extraPages[3]
  assert.ok(claimedCounts(extra.intro).has(20), 'rivieramaya extraPages[3]: intro à 20 plages')
  assert.ok(claimedCounts(extra.sections[0].text).has(20), 'rivieramaya extraPages[3]: section à 20 plages')
  assert.ok(claimedCounts(extra.faq[0].a).has(20), 'rivieramaya extraPages[3]: FAQ à 20 plages')
  assert.doesNotMatch(extra.sections[0].text, /las 12 playas/, 'rivieramaya extraPages[3]: plus de « 12 playas »')
}

// --- 2. SPA : isPrevisions reconnaît les 8 chemins régionaux ----------------
const tableStart = prod.indexOf('REGIONAL_FORECAST_PATHS')
assert.ok(tableStart !== -1, 'PROD: table REGIONAL_FORECAST_PATHS présente')
const tableBlock = prod.slice(tableStart, prod.indexOf('}[REGION.id]', tableStart))
const tablePaths = new Set([...tableBlock.matchAll(/"(\/[^"]+\/)"/g)].map((m) => m[1]))
assert.deepStrictEqual([...tablePaths].sort(), [...expectedPaths].sort(),
  'PROD: les chemins de prévisions régionaux sont en parité avec les slugs SEO')
assert.match(prod, /REGIONAL_FORECAST_PATHS\.some\(/,
  'PROD: isPrevisions consulte la table régionale')
assert.doesNotMatch(prod, /isPrevisions=.*previsions.*_gp\/previsions[^}]*$/,
  'PROD: isPrevisions ne se limite plus à /previsions/ et /_gp/previsions/')

// --- 3. Heures d'observation : UTC explicite dans l'app -----------------------
const updBlocks = [...prod.matchAll(/const upd=\(\(\)=>\{try\{[\s\S]*?\}\)\(\)/g)].map((m) => m[0])
assert.strictEqual(updBlocks.length, 2, 'PROD: exactement deux blocs upd (GameFunnel, HeroVerdict)')
for (const block of updBlocks) {
  assert.match(block, /formatObservationTimestamp\(ts,lang\)/,
    'PROD upd: heure formatée UTC explicite via formatObservationTimestamp')
  assert.doesNotMatch(block, /toLocaleTimeString/,
    'PROD upd: plus de toLocaleTimeString sans fuseau (heure locale non libellée)')
}
assert.match(prod, /import \{[^}]*formatObservationTimestamp[^}]*\} from "\.\/lib\/format-freshness\.mjs"/,
  'PROD: formatObservationTimestamp importé du module de fraîcheur partagé')
assert.match(trouve, /import \{ formatObservationTimestamp \} from '\.\/lib\/format-freshness\.mjs'/,
  'TrouvePlage: formatObservationTimestamp importé')
assert.match(trouve, /return formatObservationTimestamp\(observationMs, lang\)/,
  'TrouvePlage: observation formatée UTC explicite')
assert.doesNotMatch(trouve, /region\.timezone/,
  'TrouvePlage: plus de fuseau de région implicite (source du « 08:00 » sans zone)')
assert.match(trouve, /if \(!Number\.isFinite\(observationMs\)\) return null/,
  'TrouvePlage: date inconnue → null (titre « pas d’observation datée »), pas de date inventée')

console.log('PREVISIONS_REGIONAL_PATHS PASS')
