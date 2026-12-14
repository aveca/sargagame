#!/usr/bin/env node
'use strict'
/**
 * b2c-morning-alerts-locale.test.cjs - langue des alertes matinales B2C.
 *
 * DEFAUT REEL (verrouille par ce test) : `REGION_CONFIG` de
 * scripts/automation/send-b2c-morning-alerts.cjs declarait `lang: 'en'` pour
 * les regions hispanophones (rivieramaya = sargassumcancun.com, tulum =
 * sargazotulum.com) alors que `regions/*.json primaryLang` (source de verite
 * des langues) vaut `es` pour les deux, et que le reste de la chaine (caisse,
 * page de retour, emails d'acces, pages du site) est deja en espagnol sur ces
 * domaines. Un abonne de Cancun ou Tulum recevait donc son alerte du matin en
 * anglais - et `STATUS_LABEL` n'avait meme aucun libelle `es`.
 *
 * Contrat verrouille ici :
 *   - pour les SIX domaines, `lang` == `primaryLang` de regions/<id>.json ;
 *   - un abonne de Tulum / Riviera Maya recoit un email ESPAGNOL complet
 *     (sujet, corps, libelle de statut, note de fraicheur, desinscription),
 *     jamais francais ni anglais ;
 *   - MQ/GP restent en francais et Florida/Punta Cana en anglais (inchanges) ;
 *   - la note « observation datee » (>36 h) est aussi traduite en espagnol.
 *
 * Aucun envoi reel : `buildEmail` est une fonction pure, aucune connexion SMTP
 * ni Supabase n'est ouverte.
 *
 * Lancement : node tests/unit/b2c-morning-alerts-locale.test.cjs
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const {
  REGION_CONFIG,
  buildEmail,
  resolveRegion,
} = require(path.join(ROOT, 'scripts', 'automation', 'send-b2c-morning-alerts.cjs'))

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }
const eq = (a, b, label) => t(a === b, `${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`)

// Source de verite : regions/<id>.json primaryLang.
const readPrimaryLang = (regionId) => JSON.parse(
  fs.readFileSync(path.join(ROOT, 'regions', `${regionId}.json`), 'utf8')
).primaryLang

const DOMAIN_TO_REGION = {
  'sargasses-martinique.com': 'mq',
  'sargasses-guadeloupe.com': 'gp',
  'sargassummiami.com': 'florida',
  'sargassumpuntacana.com': 'puntacana',
  'sargassumcancun.com': 'rivieramaya',
  'sargazotulum.com': 'tulum',
}

const SUB = { domain: 'sargazotulum.com', unsubscribe_token: 'tok_abcdef0123456789' }
const LEVELS = [
  { id: 'tu001', status: 'clean' },
  { id: 'tu002', status: 'high' },
]
const payload = (erddapTimestamp) => ({ erddapTimestamp, levels: LEVELS })
const NOW = new Date().toISOString()

// 1) Chaque entree de REGION_CONFIG suit primaryLang de sa region.
for (const [alias, region] of Object.entries(REGION_CONFIG)) {
  const regionId = DOMAIN_TO_REGION[region.domain]
  t(!!regionId, `${alias}: domaine connu ${region.domain}`)
  eq(region.lang, readPrimaryLang(regionId), `${alias} (${regionId}): lang == primaryLang`)
}
eq(REGION_CONFIG.tulum.lang, 'es', 'Tulum: espagnol (primaryLang es)')
eq(REGION_CONFIG.rivieramaya.lang, 'es', 'Riviera Maya: espagnol (primaryLang es)')
eq(REGION_CONFIG.mx.lang, 'es', 'alias mx (Riviera Maya): espagnol')
eq(REGION_CONFIG.mq.lang, 'fr', 'Martinique: francais inchange')
eq(REGION_CONFIG.florida.lang, 'en', 'Florida: anglais inchange')
eq(REGION_CONFIG.puntacana.lang, 'en', 'Punta Cana: anglais inchange')

// resolveRegion : les valeurs stockees en base retombent sur la bonne config.
for (const raw of ['tulum', 'Tulum', 'rivieramaya', 'Riviera Maya', 'mx', 'puntacana', 'Punta Cana']) {
  t(resolveRegion({ region: raw }) != null, `resolveRegion(${JSON.stringify(raw)}) resout`)
}
eq(resolveRegion({ region: 'Tulum' }).lang, 'es', 'resolveRegion(Tulum).lang == es')

// 2) Tulum : email entierement espagnol.
const tulum = buildEmail(
  { domain: 'sargazotulum.com', unsubscribe_token: SUB.unsubscribe_token },
  REGION_CONFIG.tulum,
  payload(NOW),
  LEVELS
)
eq(tulum.subject, 'Tus playas hoy — Tulum', 'Tulum: sujet espagnol')
t(tulum.html.includes('Resumen de la mañana'), 'Tulum: corps espagnol')
t(tulum.html.includes('El pase de 30 días cuesta $16.99'), 'Tulum: CTA pase en espagnol (prix USD inchange)')
t(tulum.html.includes('Cancelar suscripción'), 'Tulum: desinscription espagnole')
t(tulum.html.includes('>limpia<'), 'Tulum: statut clean traduit (limpia)')
t(tulum.html.includes('>fuerte<'), 'Tulum: statut high traduit (fuerte)')
t(!tulum.html.includes('Your beaches today'), 'Tulum: plus de sujet anglais')
t(!tulum.html.includes('Tes plages'), 'Tulum: plus de francais')
eq(tulum.unsubUrl, `https://sargazotulum.com/unsubscribe?token=${SUB.unsubscribe_token}`, 'Tulum: lien de desinscription par domaine')

// 3) Riviera Maya : meme contrat espagnol.
const rm = buildEmail(
  { domain: 'sargassumcancun.com', unsubscribe_token: SUB.unsubscribe_token },
  REGION_CONFIG.rivieramaya,
  payload(NOW),
  [{ id: 'rm001', status: 'moderate' }]
)
eq(rm.subject, 'Tus playas hoy — Riviera Maya', 'Riviera Maya: sujet espagnol')
t(rm.html.includes('>moderado<'), 'Riviera Maya: statut moderate traduit (moderado)')

// 4) Note de fraicheur (>36 h) traduite en espagnol.
const old = new Date(Date.now() - 40 * 3600 * 1000).toISOString()
const stale = buildEmail(SUB, REGION_CONFIG.tulum, payload(old), LEVELS)
t(stale.html.includes('Observación satelital del'), 'Tulum stale: note espagnole')
t(stale.html.includes('hace 40 h'), 'Tulum stale: age affiche')
t(!stale.html.includes('Satellite observation from'), 'Tulum stale: plus de note anglaise')

// 5) Non-regression FR et EN.
const mq = buildEmail(
  { domain: 'sargasses-martinique.com', unsubscribe_token: SUB.unsubscribe_token },
  REGION_CONFIG.mq,
  payload(NOW),
  [{ id: 'mq001', status: 'clean' }]
)
eq(mq.subject, "Tes plages aujourd'hui — Martinique", 'MQ: sujet francais inchange')
t(mq.html.includes('Se désabonner'), 'MQ: desinscription francaise inchangee')
t(mq.html.includes('>propre<'), 'MQ: statut clean francais inchange')
t(mq.html.includes('14,99 €'), 'MQ: prix EUR inchange')

const fl = buildEmail(
  { domain: 'sargassummiami.com', unsubscribe_token: SUB.unsubscribe_token },
  REGION_CONFIG.florida,
  payload(NOW),
  [{ id: 'fl001', status: 'avoid' }]
)
eq(fl.subject, 'Your beaches today — Florida', 'Florida: sujet anglais inchange')
t(fl.html.includes('Unsubscribe'), 'Florida: desinscription anglaise inchangee')
t(fl.html.includes('>avoid<'), 'Florida: statut avoid anglais inchange')

const pc = buildEmail(
  { domain: 'sargassumpuntacana.com', unsubscribe_token: SUB.unsubscribe_token },
  REGION_CONFIG.puntacana,
  payload(NOW),
  [{ id: 'pc001', status: 'unknown' }]
)
eq(pc.subject, 'Your beaches today — Punta Cana', 'Punta Cana: sujet anglais inchange')

console.log(`\nB2C_MORNING_ALERTS_LOCALE_TESTS PASS (${n} assertions)`)
