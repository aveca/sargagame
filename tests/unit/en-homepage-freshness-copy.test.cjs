#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const html = fs.readFileSync(path.join(root, 'public/en/index.html'), 'utf8')
const mqSitemap = fs.readFileSync(path.join(root, 'public/sitemap-martinique.xml'), 'utf8')
const gpSitemap = fs.readFileSync(path.join(root, 'public/sitemap-guadeloupe.xml'), 'utf8')
const lower = html.toLowerCase()

// The English fallback must describe published observations, not imply a live feed.
const unsupportedClaims = [
  'real-time',
  'real time',
  'in real time',
  'live map',
  'live status',
  'updated regularly',
  'updated daily',
  'four times a day',
  '4 times a day',
  '4×',
]
for (const claim of unsupportedClaims) {
  assert.equal(lower.includes(claim.toLowerCase()), false, `Unsupported freshness claim remains: ${claim}`)
}

assert.match(html, /latest published satellite observations/i)
assert.match(html, /satellite passes are intermittent/i)
assert.match(html, /do not guarantee the exact shoreline state/i)

// Preserve the English landing's indexation and language contract.
assert.ok(html.includes('<link rel="canonical" href="https://sargasses-martinique.com/en/" />'))
assert.ok(html.includes('<link rel="alternate" hreflang="fr" href="https://sargasses-martinique.com/" />'))
assert.ok(html.includes('<link rel="alternate" hreflang="en" href="https://sargasses-martinique.com/en/" />'))
assert.ok(html.includes('<link rel="alternate" hreflang="x-default" href="https://sargasses-martinique.com/" />'))
assert.ok(html.includes('<meta property="og:url" content="https://sargasses-martinique.com/en/" />'))

// The primary CTA must leave the fallback page for the real English map route.
const cta = html.match(/<a\b(?=[^>]*\bclass="cta")(?=[^>]*\bhref="([^"]+)")[^>]*>([\s\S]*?)<\/a>/i)
assert.ok(cta, 'English landing CTA must exist')
assert.equal(cta[1], '/en/sargassum-map/', 'CTA must open the English map, not loop back to /en/')
assert.ok(mqSitemap.includes('https://sargasses-martinique.com/en/sargassum-map/'), 'MQ CTA destination must remain in the published sitemap')
assert.ok(gpSitemap.includes('https://sargasses-guadeloupe.com/en/sargassum-map/'), 'GP CTA destination must remain in the published sitemap')
assert.match(cta[2], /Explore the beach map/i)

// LOCK (2026-12-03): the DEPLOYED /en/ home page is generated at build time by
// vite.config.js (the EN block hard-codes <title>/<meta>/JSON-LD), which used to
// overwrite this honest copy with "real-time ... 7-day outlook" claims. A live
// check on 2026-12-03 proved the served HTML still carried them. Lock the
// generated block itself so the fallback page cannot lie again.
const vite = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8')
const genStart = vite.indexOf(".replace(/<html lang=\"fr\">/, '<html lang=\"en\">')")
const genEnd = vite.indexOf("writeFileSync(resolve(enDir, 'index.html')", genStart)
assert.ok(genStart !== -1 && genEnd !== -1, 'EN home generation block must exist in vite.config.js')
const genBlock = vite.slice(genStart, genEnd)
for (const claim of [...unsupportedClaims, '7-day', 'clean or avoid beaches']) {
  assert.equal(
    genBlock.toLowerCase().includes(claim.toLowerCase()),
    false,
    `vite.config.js EN home generation keeps an unsupported claim: ${claim}`
  )
}
assert.ok(
  genBlock.includes('<title>Sargassum observations in Martinique | Satellite beach map</title>'),
  'generated EN home title must describe published observations'
)
assert.ok(genBlock.includes('satellite passes are intermittent'), 'generated EN home description must state satellite intermittency')
assert.ok(
  genBlock.includes('"name":"Sargassum observations in Martinique"'),
  'generated EN home JSON-LD must not claim real-time monitoring'
)

console.log('PASS: English fallback freshness copy, canonical/hreflang, non-looping map CTA for MQ/GP, and the generated /en/ home block in vite.config.js.')
