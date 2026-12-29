#!/usr/bin/env node
'use strict'

/**
 * first-paint-free-beaches.test.cjs — valeur gratuite tappable au premier peint.
 *
 * DÉFAUT LIVE 2026-12-28 23:35-23:49 -04 : premier peint froid = écran sombre
 * dont seuls les CTA payants étaient tappables avant le bundle JS, alors que
 * le texte annonce « verdict du jour gratuit » ; fallback DOM 9-10 plages vs
 * 53/53 dans l'UI. Le hub régional (toutes les plages) existe et répond
 * HTTP 200 sur les 6 domaines (vérifié 2026-12-29) ; les hubs cross-langue
 * sont en 404 (/beaches/ sur MQ, /playas/ sur Punta Cana), d'où un hub choisi
 * par région, jamais par langue.
 *
 * CONTRAT : lien gratuit hub régional AVANT les passes (trip7 principal
 * inchangé), attribution utm_source=firstpaint_free, aucun prix/checkout touché.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { firstPaintInner } = require('../../scripts/lib/home-first.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const iso = '2026-12-28T12:00:00.000Z'
const expectedHub = {
  mq: '/plages/', gp: '/plages/',
  florida: '/beaches/', puntacana: '/beaches/',
  rivieramaya: '/playas/', tulum: '/playas/',
}

for (const [id, hub] of Object.entries(expectedHub)) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  const html = firstPaintInner(region, iso)
  const free = `href="${hub}?utm_source=firstpaint_free"`
  assert.ok(html.includes(free), id + ' : lien gratuit hub régional attendu ' + free)
  assert.ok(html.indexOf(free) < html.indexOf('pass=trip7'),
    id + ' : le gratuit doit précéder le pass 7 j principal')
  assert.ok(html.indexOf('pass=trip7') < html.indexOf('pass=p30'),
    id + ' : trip7 reste principal, p30 secondaire')
  assert.ok(html.indexOf('pass=p30') < html.indexOf('/offres/#pro'),
    id + ' : Pro reste en lien texte après les passes')
}

// Langue forcée (hubs /en/ /es/ de MQ) : le hub reste celui de la région (200),
// jamais le hub cross-langue en 404.
const mq = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', 'mq.json'), 'utf8'))
for (const lang of ['en', 'es']) {
  const html = firstPaintInner(mq, iso, lang)
  assert.ok(html.includes('href="/plages/?utm_source=firstpaint_free"'),
    'MQ/' + lang + ' : hub régional /plages/ attendu')
  assert.ok(!html.includes('/beaches/?utm_source=firstpaint_free') &&
            !html.includes('/playas/?utm_source=firstpaint_free'),
    'MQ/' + lang + ' : aucun hub cross-langue (404 live)')
}

console.log('OK : premier peint = plages gratuites (hub régional) avant trip7/p30/Pro, 6 régions + overrides')
