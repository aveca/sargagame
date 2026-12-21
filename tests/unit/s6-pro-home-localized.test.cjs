#!/usr/bin/env node
'use strict'
// S6 (2026-12-21) — /pro/ localisée EN/ES + prix Pro existants + CTA unique.
// Baseline prouvée live 2026-12-21 : /pro/ lang="fr" sans prix sur Miami,
// Punta Cana, Cancún, Tulum ; /pro/en/pricing/ et /pro/es/pricing/ déjà
// localisées ($89/$790). Ce garde verrouille : copie régionale EN/ES au
// packaging, canonical du domaine, prix catalogue inchangés, CTA bénéfice
// unique vers la pricing existante, événement sg_b2b_open au clic, FR intact.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { localizeProHome } = require('../../scripts/lib/localize-pro-pricing.cjs')
const { PRO } = require('../../scripts/lib/commercial-catalog.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
let n = 0
function t(cond, label) { n++; assert.ok(cond, label); console.log('OK  ' + label) }

const EXPECT = {
  florida: { lang: 'en', price: '$89/month or $790/year', cta: 'href="/pro/en/pricing/"' },
  puntacana: { lang: 'en', price: '$89/month or $790/year', cta: 'href="/pro/en/pricing/"' },
  rivieramaya: { lang: 'es', price: '$89/mes o $790/año', cta: 'href="/pro/es/pricing/"' },
  tulum: { lang: 'es', price: '$89/mes o $790/año', cta: 'href="/pro/es/pricing/"' },
}
for (const [id, exp] of Object.entries(EXPECT)) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-s6-'))
  const r = localizeProHome(out, region, ROOT)
  const html = fs.readFileSync(path.join(out, 'pro', 'index.html'), 'utf8')
  t(r.copied && r.lang === exp.lang, id + ' : /pro/ copiée en ' + exp.lang)
  t(html.includes('<html lang="' + exp.lang + '"'), id + ' : lang=' + exp.lang)
  t(html.includes('rel="canonical" href="https://' + region.domain + '/pro/"'), id + ' : canonical du domaine')
  t(html.includes(exp.price), id + ' : prix Pro catalogue ' + exp.price)
  t(html.includes(exp.cta) && html.includes('id="proPricingCta"'), id + ' : CTA unique vers pricing localisée')
  t(html.includes("ev:'sg_b2b_open'") && html.includes("source:'pro_home'") && html.includes("lang:'" + exp.lang + "'"), id + ' : sg_b2b_open pro_home au clic')
  t(!html.includes('79 €') && !html.includes('690 €'), id + ' : aucun prix EUR sur domaine USD')
  fs.rmSync(out, { recursive: true, force: true })
}

// FR (MQ/GP) : pas de copie, page FR avec prix EUR catalogue + CTA pricing FR.
for (const id of ['mq', 'gp']) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-s6fr-'))
  const r = localizeProHome(out, region, ROOT)
  t(!r.copied && r.lang === 'fr', id + ' : /pro/ FR inchangée au packaging')
  fs.rmSync(out, { recursive: true, force: true })
}
const fr = fs.readFileSync(path.join(ROOT, 'public/pro/index.html'), 'utf8')
t(fr.includes(PRO.eur.month + '/mois ou ' + PRO.eur.year + '/an'), 'FR : prix Pro catalogue 79 €/690 €')
t(fr.includes('href="/pro/pricing/"') && fr.includes("lang:'fr'"), 'FR : CTA /pro/pricing/ + événement fr')
t(!fr.includes('$89'), 'FR : aucun prix USD')

// Câblage packaging : prepare-ftp appelle localizeProHome.
const prep = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
t(prep.includes('localizeProHome(out, region, root)'), 'prepare-ftp câble localizeProHome')

console.log(n + ' checks')
