'use strict'
/* Garde-fou SORTIE GÉNÉRÉE (2026-12-19) : share-metadata-coverage ne voit que
   public/ statique. Or /offres/ et /premium/ sont régénérées au build par
   write-commercial-pages (offers-page/premium-page) et /sargasses-pres-de-moi/
   est régénérée par vite.config.js (pages[] + editorialContent) par-dessus la
   copie public/ — les correctifs mergés #1955 (twitter:card/og:image:alt/
   og:locale) et #1956 (plus de « temps réel / ce matin ») étaient donc perdus
   en live. Ce test verrouille la sortie des générateurs, pas les sources. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const { writeCommercialPages } = require('../../scripts/lib/write-commercial-pages.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')
const { OG_LOCALE } = require('../../scripts/lib/share-metadata.cjs')

const REQUIRED = ['og:title', 'og:description', 'og:url', 'og:type', 'og:image"',
  'og:image:alt', 'og:locale', 'twitter:card', 'twitter:title',
  'twitter:description', 'twitter:image']
const attr = (html, re) => { const m = html.match(re); return m ? m[1] : null }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-share-meta-'))
try {
  for (const id of ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']) {
    const region = JSON.parse(fs.readFileSync(path.join(root, 'regions', id + '.json'), 'utf8'))
    const out = path.join(tmp, id)
    writeCommercialPages(out, region, root)
    const locale = OG_LOCALE[offerLang(region)]
    for (const page of ['offres', 'premium']) {
      const html = fs.readFileSync(path.join(out, page, 'index.html'), 'utf8')
      for (const tag of REQUIRED) assert.ok(html.includes(tag), `${id}/${page} sans ${tag}`)
      assert.equal(attr(html, /<meta property="og:url" content="([^"]*)"/),
        `https://${region.domain}/${page}/`, `${id}/${page} og:url`)
      assert.equal(attr(html, /<meta property="og:image" content="([^"]*)"/),
        `https://${region.domain}/social-share.png`, `${id}/${page} og:image`)
      assert.equal(attr(html, /<meta name="twitter:image" content="([^"]*)"/),
        `https://${region.domain}/social-share.png`, `${id}/${page} twitter:image`)
      assert.equal(attr(html, /<meta property="og:locale" content="([^"]*)"/), locale,
        `${id}/${page} og:locale`)
      assert.equal(attr(html, /<meta name="twitter:card" content="([^"]*)"/),
        'summary_large_image', `${id}/${page} twitter:card`)
      const ogTitle = attr(html, /<meta property="og:title" content="([^"]*)"/)
      assert.ok(ogTitle, `${id}/${page} og:title vide`)
      assert.equal(attr(html, /<meta property="og:image:alt" content="([^"]*)"/), ogTitle,
        `${id}/${page} og:image:alt = og:title`)
      assert.equal(attr(html, /<meta name="twitter:title" content="([^"]*)"/), ogTitle,
        `${id}/${page} twitter:title = og:title`)
      assert.equal(attr(html, /<meta name="twitter:description" content="([^"]*)"/),
        attr(html, /<meta property="og:description" content="([^"]*)"/),
        `${id}/${page} twitter:description = og:description`)
    }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}

// /sargasses-pres-de-moi/ générée par vite.config.js : ni la desc pages[] ni
// l'article editorialContent ne doivent réinjecter la promesse de fraîcheur
// retirée de la source public/ par #1956.
const vite = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8')
const presLines = vite.split('\n').filter(l =>
  l.includes("path: 'sargasses-pres-de-moi'") || l.includes("'sargasses-pres-de-moi':"))
assert.equal(presLines.length, 2, 'entrées pres-de-moi pages[] + editorialContent')
for (const line of presLines) {
  assert.ok(!/temps réel|chaque matin|ce matin/.test(line),
    'pres-de-moi générée sans promesse temps réel/chaque matin/ce matin')
}
assert.ok(presLines[0].includes('état satellite daté affiché sur chaque plage'),
  'pres-de-moi desc = wording daté de la source corrigée')
// La boucle pages FR synchronise twitter/alt sur titre/desc comme og.
for (const marker of ['og:image:alt', 'twitter:title', 'twitter:description']) {
  assert.ok(vite.includes(`.replace(/<meta ${marker.startsWith('og:') ? 'property' : 'name'}="${marker}"`),
    `boucle SEO synchronise ${marker}`)
}
console.log('GENERATED_SHARE_METADATA PASS (6 régions × offres/premium + pres-de-moi)')
