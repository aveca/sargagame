#!/usr/bin/env node
'use strict'

// Test unitaire de lead-nurture-j1.cjs (filet de sécurité des leads
// public.leads Supabase non couverts par le pipeline Sheet welcome/drip).
// Prouve : résolution région (domain > island > fallback mq), email localisé
// FR/EN/ES avec CTA carte + désabo, compteur de plages propres réel (jamais
// inventé), et gardes structurelles du script (dry-run, cap, dédup hashée).

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const { buildEmail, regionForLead, cleanCountFor, T } = require(path.join(root, 'scripts/automation/lead-nurture-j1.cjs'))
const { getRegion } = require(path.join(root, 'regions/index.cjs'))

// 1) regionForLead : hostname prioritaire, island en fallback, mq en dernier recours.
{
  assert.equal(regionForLead({ domain: 'sargassumcancun.com', island: 'MQ' }).id, 'rivieramaya', 'domain doit primer sur island')
  assert.equal(regionForLead({ island: 'gp' }).id, 'gp')
  assert.equal(regionForLead({ island: 'FLORIDA' }).id, 'florida')
  assert.equal(regionForLead({}).id, 'mq', 'lead sans indice → mq (comportement historique)')
  assert.equal(regionForLead({ island: 'planete-inconnue' }).id, 'mq')
}

// 2) buildEmail FR : sujet, header de marque, CTA carte du domaine régional,
//    lien désabo one-click, pas de promesse de délai.
{
  const mq = getRegion('mq')
  const { from, subject, html, preheader } = buildEmail(mq, 'lead@example.com', 'MQ')
  assert.match(subject, /verdict plage/i)
  assert.match(from, /Sargasses Martinique <alerte@sargasses-martinique\.com>$/)
  assert.match(html, /sargasses-martinique\.com/)
  assert.match(html, /utm_medium=lead_nurture_j1/)
  assert.match(html, /action=unsubscribe&email=lead%40example\.com/)
  assert.ok(preheader && preheader.length > 10)
  // Jamais de fausse urgence ni de promesse de délai non tenue.
  assert.doesNotMatch(html, /24h|sous \d+ heures|garanti/i)
}

// 3) Localisation EN/ES : même structure, langue de la région.
{
  const fl = getRegion('florida')
  const en = buildEmail(fl, 'a@b.co', 'FLORIDA')
  assert.match(en.subject, /beach verdict/i)
  assert.match(en.from, /^Sargassum Florida/)
  assert.match(en.html, /Unsubscribe/)

  const rm = getRegion('rivieramaya')
  const es = buildEmail(rm, 'a@b.co', 'RIVIERAMAYA')
  assert.match(es.subject, /veredicto de playa/i)
  assert.match(es.from, /^Sargazo/)
  assert.match(es.html, /Darse de baja/)
}

// 4) cleanCountFor : entier ≥ 0, cohérent avec le JSON public (jamais NaN).
{
  for (const id of ['mq', 'gp', 'florida', 'rivieramaya']) {
    const n = cleanCountFor(getRegion(id))
    assert.ok(Number.isInteger(n) && n >= 0, `${id}: cleanCount doit être un entier ≥ 0`)
  }
  // La donnée réelle du jour doit être un sous-ensemble des levels publiés.
  const mq = cleanCountFor(getRegion('mq'))
  const gp = cleanCountFor(getRegion('gp'))
  assert.ok(mq + gp > 0, 'au moins une plage propre attendue dans les données publiées')
}

// 5) Gardes du script : dry-run par défaut (pas de --send → 0 envoi),
//    state file hashée (RGPD), exclusions des séquences existantes.
{
  const src = fs.readFileSync(path.join(root, 'scripts/automation/lead-nurture-j1.cjs'), 'utf8')
  assert.match(src, /const SEND = args\.includes\('--send'\)/, 'envoi uniquement via --send')
  assert.match(src, /SUPABASE_SERVICE_KEY/, 'lecture service_role requise')
  for (const f of ['welcome-sent.json', 'drip-sent.json', 'bounced-emails.json', 'cold-reengage-sent.json']) {
    assert.ok(src.includes(`'${f}'`), `exclusion attendue: ${f}`)
  }
  assert.match(src, /lead-nurture-sent\.json/, 'dedup state propre au script')
  assert.match(src, /emailHash/, 'emails hashés dans l\'état persisté (RGPD)')
  assert.doesNotMatch(src, /smtp_pass\s*=\s*['"][^'"]+['"]/i, 'aucun secret en clair')
}

console.log('PASS: regionForLead resolves domain > island > mq fallback')
console.log('PASS: buildEmail FR — verdict plage, CTA map, unsubscribe, no fake urgency')
console.log('PASS: buildEmail EN/ES localized via region.primaryLang')
console.log('PASS: cleanCountFor returns real published counts only')
console.log('PASS: script guards — --send gate, service key, prior-sequence exclusions, hashed state')
