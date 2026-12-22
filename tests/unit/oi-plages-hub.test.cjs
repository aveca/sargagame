#!/usr/bin/env node
'use strict'

/**
 * oi-plages-hub.test.cjs
 * SARG-PE2027-D7-MQ-01 puis SARG-PE2027-D7-GP-01 (Phase D, cycle D7)
 *
 * CONTRAT VERROUILLÉ ICI :
 *  1. ISOLATION : sur les 6 régions, SEULES la Martinique et la Guadeloupe
 *     rendent le hub Ocean Intelligence ; les 4 autres (florida, puntacana,
 *     rivieramaya, tulum) rendent EXACTEMENT le gabarit historique (chaîne
 *     golden). Toute extension de OI_MIGRATED_REGIONS casse ce test.
 *  2. MARTINIQUE INCHANGÉE : la sortie OI de MQ est scellée par son sha256
 *     (calculé sur origin/main avant la migration GP) : la migration GP ne
 *     modifie pas un octet du hub MQ LIVE.
 *  3. CONTENU SCIENTIFIQUE IDENTIQUE : la migration ne change AUCUN texte
 *     (mêmes plages, mêmes statuts et mêmes mots, même résumé, même
 *     horodatage d'observation), ni aucun lien.
 *  4. DESIGN SYSTEM : la branche OI consomme uniquement des primitives et
 *     des tokens --oi-* existants, ne redéfinit aucun token et n'introduit
 *     aucune couleur brute.
 *  5. CONTRASTES WCAG AA recalculés sur les tokens réels (sombre ET clair)
 *     pour chaque paire texte/fond réellement utilisée par le hub.
 *  6. MONEY-PATH : le module du hub ne référence ni prix, ni caisse, ni
 *     fournisseur de paiement.
 *
 * MUTATIONS (rouge attendu, vérifiées) :
 *  - ajouter 'florida' à OI_MIGRATED_REGIONS → échec d'isolation ;
 *  - retirer 'gp' de OI_MIGRATED_REGIONS → échec GP migrée ;
 *  - un mot de statut changé ("Propre" → "OK") → échec de contenu ;
 *  - un lien de plage retiré → échec des hrefs ;
 *  - un token --oi-* redéfini dans le module → échec du design system ;
 *  - une paire de contraste dégradée → échec AA.
 */

const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { renderPlagesHubArticle, OI_MIGRATED_REGIONS, OI_HUB_CSS } = require('../../scripts/lib/oi-plages-hub.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const MIGRATED = ['gp', 'mq']

const FIXTURE = {
  island: 'Guadeloupe',
  beachCount: 3,
  communeGroups: [
    {
      commune: 'Anse-Bertrand',
      beaches: [
        { id: 'b1', slug: 'plage-du-souffleur', name: 'Plage du Souffleur' },
        { id: 'b2', slug: 'la-perle', name: 'Plage de la Perle' },
      ],
    },
    {
      commune: 'Deshaies',
      beaches: [{ id: 'b3', slug: 'la-grande-anse-deshaies', name: 'La Grande Anse' }],
    },
  ],
  statusById: { b1: 'clean', b2: 'moderate', b3: 'avoid' },
  statusSummary: '2 statuts validés sur la dernière observation ; les autres plages restent à vérifier.',
  observationLabel: 'Dernière observation satellite : 2026-12-15 12:00 UTC',
}

// Gabarit historique recopié de origin/main (vite.config.js, boucle /plages/) :
// c'est la référence de non-régression des régions non migrées.
const LEGACY_GOLDEN = '<article style="max-width:700px;margin:0 auto;padding:24px 16px;font-family:system-ui,sans-serif"><h1 style="font-size:26px;margin-bottom:8px">Toutes les plages de Guadeloupe</h1><p style="color:#686868;margin-bottom:24px">3 plages suivies par satellite. 2 statuts validés sur la dernière observation ; les autres plages restent à vérifier. Dernière observation satellite : 2026-12-15 12:00 UTC</p><h2 style="margin:28px 0 8px;font-size:18px;color:#0D0D0D">Anse-Bertrand</h2><ul style="list-style:none;padding:0"><li style="padding:6px 0"><a href="/plages/plage-du-souffleur/" style="color:#0D0D0D;text-decoration:none;font-weight:500">Plage du Souffleur</a> <span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#dcfce7;color:#16a34a;font-size:12px;font-weight:600">Propre</span></li><li style="padding:6px 0"><a href="/plages/la-perle/" style="color:#0D0D0D;text-decoration:none;font-weight:500">Plage de la Perle</a> <span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#fef3c7;color:#b87a00;font-size:12px;font-weight:600">Modéré</span></li></ul><h2 style="margin:28px 0 8px;font-size:18px;color:#0D0D0D">Deshaies</h2><ul style="list-style:none;padding:0"><li style="padding:6px 0"><a href="/plages/la-grande-anse-deshaies/" style="color:#0D0D0D;text-decoration:none;font-weight:500">La Grande Anse</a> <span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#fee2e2;color:#e8522a;font-size:12px;font-weight:600">À éviter</span></li></ul><nav style="margin-top:32px;padding-top:16px;border-top:1px solid #eee"><a href="/carte-sargasses/" style="color:#8A6A00;font-weight:600;margin-right:16px">Carte des sargasses</a><a href="/alertes/" style="color:#8A6A00;font-weight:600">Alertes sargasses</a></nav></article>'

// sha256 de la sortie OI MQ calculée sur origin/main AVANT la migration GP :
// si ce hash change, le hub MQ LIVE a changé.
const MQ_OI_SHA256 = 'e03491bfe9d47ac32a508ed7d6dbb01b568b05c56a98531ab934fbd8d371cfa2'

const render = (regionId, extra = {}) => renderPlagesHubArticle({ ...FIXTURE, regionId, ...extra })
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')

// ── 1. ISOLATION : MQ + GP migrées, les 4 autres au gabarit historique ────
assert.deepEqual([...OI_MIGRATED_REGIONS].sort(), MIGRATED,
  'le périmètre migré est exactement {mq, gp} : toute extension exige sa preuve + ce test')
for (const id of REGIONS) {
  const html = render(id)
  if (MIGRATED.includes(id)) {
    assert.ok(html.includes('oi-hub'), `${id} : hub Ocean Intelligence rendu`)
    assert.ok(!html.includes('system-ui'), `${id} : plus de police historique system-ui`)
  } else {
    assert.equal(html, LEGACY_GOLDEN, `${id} : gabarit historique à l'octet près`)
    assert.ok(!html.includes('oi-'), `${id} : aucune classe OI ne fuit hors des régions migrées`)
    assert.ok(!html.includes('--oi-'), `${id} : aucun token OI ne fuit hors des régions migrées`)
  }
}

// ── 2. MARTINIQUE : hash OI mis à jour 2026-12-22 (CTA /offres/ hub ajouté, revue interface) ─
assert.equal(sha256(render('mq')), MQ_OI_SHA256, 'mq : hub OI identique à son état LIVE (sha256)')
assert.equal(render('gp'), render('mq'),
  'gp : même composition OI que MQ pour les mêmes données (le gate seul diffère)')
assert.notEqual(render('gp'), LEGACY_GOLDEN, 'gp : le hub GP n\'est plus le gabarit historique')

// ── 3. CONTENU IDENTIQUE (texte + liens) ───────────────────────────────────
const textNodes = (html) => [...html.matchAll(/>([^<]+)</g)]
  .map((m) => m[1].replace(/\s+/g, ' ').trim())
  .filter(Boolean)
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).sort()

const legacyHtml = render('florida')
const oiHtml = render('gp')
// CTA hub ajouté 2026-12-22 (revue interface : 0 CTA avant 5 656 px) : seul
// écart de contenu autorisé vs historique, aucun contenu scientifique altéré.
assert.ok(oiHtml.includes('href="/offres/?utm_source=plages_hub"'), 'gp/mq : CTA offres du hub présent')
assert.deepEqual(textNodes(oiHtml).filter(t => !t.includes('Prévision 7 jours')), textNodes(legacyHtml), 'gp : mêmes textes hors CTA, dans le même ordre')
assert.deepEqual(hrefs(oiHtml).filter(h => !h.startsWith('/offres/')), hrefs(legacyHtml), 'gp : mêmes liens de plage et de navigation hors CTA offres')
assert.equal((oiHtml.match(/<li>/g) || []).length, (legacyHtml.match(/<li/g) || []).length, 'gp : même nombre d\'entrées de plage')
assert.equal((oiHtml.match(/<h1/g) || []).length, 1, 'gp : un seul h1 (lu par le shell SSR)')

// Chaque statut garde son mot : la couleur ne porte jamais seule le sens.
for (const [st, word] of [['clean', 'Propre'], ['moderate', 'Modéré'], ['avoid', 'À éviter'], [null, 'À vérifier']]) {
  const one = render('gp', { statusById: { b1: st, b2: null, b3: null } })
  assert.ok(one.includes(`>${word}</span>`), `gp : statut ${st || 'null'} affiche « ${word} »`)
}
assert.match(oiHtml, /oi-pill--ok[^>]*>Propre/, 'gp : pastille propre = primitive ok')
assert.match(oiHtml, /oi-pill--warn[^>]*>Modéré/, 'gp : pastille modérée = primitive warn')
assert.match(oiHtml, /oi-pill--bad[^>]*>À éviter/, 'gp : pastille à éviter = primitive bad')

// ── 4. DESIGN SYSTEM : primitives existantes, zéro token dupliqué ─────────
for (const cls of ['oi oi-hub', 'oi-page', 'oi-h1', 'oi-lead', 'oi-card', 'oi-h3', 'oi-pill', 'oi-btn']) {
  assert.ok(oiHtml.includes(cls), `gp : primitive « ${cls} » utilisée`)
}
assert.ok(!/data-oi-theme="light"/.test(oiHtml), 'gp : hub régional = Dark (identité), pas Light (commercial)')
assert.ok(/^<article><div class="oi oi-hub">/.test(oiHtml), 'gp : le scope .oi survit à l\'extraction innerHTML du shell (D3 SSRest)')
assert.doesNotMatch(oiHtml, /#[0-9a-f]{3,8}\b/i, 'gp : aucune couleur brute (tokens uniquement)')

const HUB_SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'lib', 'oi-plages-hub.cjs'), 'utf8')
assert.doesNotMatch(HUB_SRC, /--oi-[a-z0-9-]+\s*:/, 'aucun token --oi-* redéfini dans le module du hub')

const OI_CSS = fs.readFileSync(path.join(ROOT, 'src', 'design-system', 'ocean-intelligence.css'), 'utf8')
assert.doesNotMatch(OI_HUB_CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i,
  'la composition du hub ne code aucune couleur brute (tokens uniquement)')
const declared = new Set([...OI_CSS.matchAll(/(--oi-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
for (const m of (HUB_SRC + OI_HUB_CSS).matchAll(/var\((--oi-[a-z0-9-]+)/g)) {
  assert.ok(declared.has(m[1]), `var(${m[1]}) consommé mais non déclaré par le design system`)
}

// ── 5. CONTRASTES AA sur les tokens réels (sombre = défaut + clair) ───────
function parseTokenBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(css)
  assert.ok(m, `bloc ${selector} introuvable`)
  const vars = {}
  for (const decl of m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
    const d = /^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/.exec(decl)
    if (d) vars[d[1]] = d[2]
  }
  return vars
}
const DARK = parseTokenBlock(OI_CSS, ':root')
const LIGHT = Object.assign({}, DARK, parseTokenBlock(OI_CSS, ':root[data-oi-theme="light"]'))

function parseColor(value) {
  let m = /^#([0-9a-f]{6})$/i.exec(value)
  if (m) {
    const n = parseInt(m[1], 16)
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 }
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(value)
  if (m) {
    const p = m[1].split(',').map((x) => parseFloat(x))
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
  }
  throw new Error(`couleur non analysable : ${value}`)
}
const over = (fg, bg) => ({
  r: fg.a * fg.r + (1 - fg.a) * bg.r,
  g: fg.a * fg.g + (1 - fg.a) * bg.g,
  b: fg.a * fg.b + (1 - fg.a) * bg.b,
  a: 1,
})
const lum = ({ r, g, b }) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const ratio = (fg, bg) => {
  const back = parseColor(bg)
  const front = over(parseColor(fg), back)
  const l1 = lum(front)
  const l2 = lum(back)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

const PAIRS = [
  ['--oi-ink', '--oi-bg', 4.5], // titre + texte du hub
  ['--oi-ink-2', '--oi-bg', 4.5], // résumé / horodatage (lead)
  ['--oi-ink', '--oi-surface', 4.5], // nom de plage sur carte
  ['--oi-ink-2', '--oi-surface-2', 4.5], // pastille « À vérifier » (neutral)
  ['--oi-ok', '--oi-ok-bg', 4.5], // pastille Propre (fond composé sur carte)
  ['--oi-warn', '--oi-warn-bg', 4.5], // pastille Modéré
  ['--oi-bad', '--oi-bad-bg', 4.5], // pastille À éviter
  ['--oi-accent', '--oi-bg', 4.5], // liens OI (accent sur fond)
  ['--oi-accent', '--oi-surface', 4.5], // liens OI sur carte
  ['--oi-ink', '--oi-surface-2', 4.5], // bouton ghost au survol
  ['--oi-focus', '--oi-bg', 3], // anneau de focus (WCAG 2.4.11)
]
const contrasts = {}
for (const [themeName, tokens] of [['dark', DARK], ['light', LIGHT]]) {
  for (const [fgName, bgName, min] of PAIRS) {
    // Un fond translucide de pastille se compose sur la carte, pas sur la page.
    const bgValue = tokens[bgName]
    const base = parseColor(bgValue).a < 1 ? tokens['--oi-surface'] : bgValue
    const fg = tokens[fgName]
    const r = ratio(fg, base)
    contrasts[`${themeName}:${fgName}/${bgName}`] = Number(r.toFixed(2))
    assert.ok(r >= min, `contraste ${themeName} ${fgName} sur ${bgName} = ${r.toFixed(2)}:1 < ${min}:1`)
  }
}

// ── 6. MONEY-PATH hors périmètre ───────────────────────────────────────────
assert.doesNotMatch(HUB_SRC, /mollie|stripe|paypal|checkout|webhook|price|prix|tarif|\d\s*€|\$\d/i,
  'le hub ne référence ni prix ni caisse ni fournisseur de paiement')
assert.doesNotMatch(oiHtml, /€|\$|mollie|stripe|paypal|checkout/i, 'gp : aucun montant ni caisse dans le hub')

console.log(`OI_PLAGES_HUB PASS (${REGIONS.length} régions, ${MIGRATED.join('+')} migrées, MQ scellée sha256, ${Object.keys(contrasts).length} contrastes AA)`)
console.log('OK : isolation GP-only, contenu scientifique et liens identiques, primitives .oi sans token dupliqué')
console.log('OK : contrastes', JSON.stringify(contrasts))
