#!/usr/bin/env node
'use strict'

// Agent D — Volet 1 (P1) : dates lisibles, langue de la page d'offres,
// libellés de pied de page, et garde-fou d'espacement (modale Veilleur,
// comptes de signalements).
//
// Contexte espaces : l'audit navigateur 2026-12-07 23:51-23:55 UTC rapportait
// « YOURWEEKOF CLEAN BEACHES », « a differentbeach », « at7am », « TUSEMANADE »,
// « seaotraplaya », « a las7h », « 1signalement », « 0report », « 1reports ».
// Reproduction Playwright (innerText réel, FR/EN/ES, desktop + mobile 390 px,
// modale forcée par ?exit_veilleur=preview, comptes injectés via fb-reports) :
// le DOM affiche partout les espaces — « YOUR WEEK OF CLEAN BEACHES IS READY. »,
// « Tomorrow it may be a different beach. Get the plan every morning at 7am. »,
// « 1 signalement », « 14 signalements · Consensus : … ». Les chaînes de
// l'audit sont un artefact d'extraction du navigateur (jointure aux frontières
// d'éléments), pas un défaut du DOM. Ce test épingle les espaces en source pour
// qu'ils ne puissent pas disparaître silencieusement ; il n'y a RIEN à corriger
// dans ces chaînes. Les assertions qui ÉCHOUENT sur l'ancien contenu sont
// celles sur l'ISO brut, la langue Punta Cana et les libellés de pied de page.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const { formatObservation, formatObservationHtml } = require(path.join(root, 'scripts/lib/home-first.cjs'))
const { htmlShowsStaleObservation } = require(path.join(root, 'scripts/autopilot/check-predeploy-satellite-freshness.cjs'))
const { offerLang } = require(path.join(root, 'scripts/lib/commercial-catalog.cjs'))
const { buildOffersPage } = require(path.join(root, 'scripts/lib/offers-page.cjs'))
// ExitVeilleurCard (modale) vit dans EngagementOverlays.jsx depuis le split
// eager 2026-12-21 : la garde d'espacement couvre les deux sources.
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf-8')
  + fs.readFileSync(path.join(root, 'src/EngagementOverlays.jsx'), 'utf-8')

const ISO_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/
const STALE_ISO = '2026-12-06T12:00:00.000Z' // observation réelle, > 900 min à chaque run
const FRESH_ISO = new Date(Date.now() - 60 * 60 * 1000).toISOString()

// --- 1. formatObservation : jamais d'ISO brut, trois états distingués -------
for (const lang of ['fr', 'en', 'es']) {
  const stale = formatObservation(STALE_ISO, lang)
  assert.doesNotMatch(stale, ISO_RE, `home-first[${lang}]: pas de timestamp ISO brut quand périmé`)
  assert.doesNotMatch(stale, /2026-12-06T12:00:00\.000Z/, `home-first[${lang}]: l'ISO exact ne doit pas fuiter`)
  assert.match(stale, /UTC/, `home-first[${lang}]: date formatée avec fuseau UTC explicite`)
  const fresh = formatObservation(FRESH_ISO, lang)
  assert.doesNotMatch(fresh, ISO_RE, `home-first[${lang}]: pas d'ISO brut quand frais`)
  assert.doesNotMatch(fresh, /non actualisée|not updated|no actualizado/, `home-first[${lang}]: pas d'avis de péremption quand frais`)
  const unknown = formatObservation(null, lang)
  assert.doesNotMatch(unknown, ISO_RE, `home-first[${lang}]: pas d'ISO brut quand inconnue`)
  assert.doesNotMatch(unknown, /\d{1,2} (déc|Dec|dic)\.? \d{4}|\d{4}-\d{2}-\d{2}/, `home-first[${lang}]: aucune date inventée quand inconnue`)
  assert.notStrictEqual(stale, fresh, `home-first[${lang}]: périmé ≠ frais`)
  assert.notStrictEqual(fresh, unknown, `home-first[${lang}]: frais ≠ inconnu`)
  assert.notStrictEqual(stale, unknown, `home-first[${lang}]: périmé ≠ inconnu`)
}
assert.match(formatObservation(STALE_ISO, 'fr'), /non actualisée/, 'home-first[fr]: avis de péremption en français')
assert.match(formatObservation(STALE_ISO, 'en'), /not updated/, 'home-first[en]: stale notice in English')
assert.match(formatObservation(STALE_ISO, 'es'), /no actualizado/, 'home-first[es]: aviso de desactualización en español')
assert.match(formatObservation(null, 'fr'), /indisponible/, 'home-first[fr]: date inconnue libellée, pas inventée')
assert.match(formatObservation(null, 'en'), /unavailable/, 'home-first[en]: unknown date labelled, not invented')
assert.match(formatObservation(null, 'es'), /no disponible/, 'home-first[es]: fecha desconocida etiquetada, no inventada')

// --- 2. offerLang : la langue suit le domaine --------------------------------
assert.strictEqual(offerLang({ id: 'puntacana' }), 'en', 'offerLang: Punta Cana en anglais (site EN, primaryLang en)')
assert.strictEqual(offerLang({ id: 'florida' }), 'en', 'offerLang: Florida en anglais')
assert.strictEqual(offerLang({ id: 'rivieramaya' }), 'es', 'offerLang: Riviera Maya en espagnol')
assert.strictEqual(offerLang({ id: 'tulum' }), 'es', 'offerLang: Tulum en espagnol')
assert.strictEqual(offerLang({ id: 'mq' }), 'fr', 'offerLang: Martinique en français')
assert.strictEqual(offerLang({ id: 'gp' }), 'fr', 'offerLang: Guadeloupe en français')

// --- 3. Page /offres/ : langue, pied de page, pas d'ISO -----------------------
const pc = buildOffersPage(
  JSON.parse(fs.readFileSync(path.join(root, 'regions/puntacana.json'), 'utf-8')),
  STALE_ISO,
)
assert.match(pc, /<html lang="en"/, 'offres[PC]: page en anglais')
assert.match(pc, /<h1>Offers for Punta Cana<\/h1>/, 'offres[PC]: H1 anglais')
assert.match(pc, /Get 30 days — \$16\.99/, 'offres[PC]: CTA anglais nommé durée+prix')
assert.doesNotMatch(pc, /Ofertas para Punta Cana|Elegir este pase/, 'offres[PC]: plus aucune chaîne espagnole')
assert.match(pc, />Terms<\/a>/, 'offres[PC]: pied de page « Terms » en anglais')
assert.match(pc, />Map<\/a>/, 'offres[PC]: pied de page « Map » en anglais')
assert.match(pc, /<a href="\/terms\/">Terms<\/a>/, 'offres[PC]: CGV localisées /terms/')
assert.doesNotMatch(pc, />CGV<\/a>|>Carte<\/a>/, 'offres[PC]: plus de libellés français')
assert.doesNotMatch(pc.replace(/datetime="[^"]*"/g, ''), ISO_RE, 'offres[PC]: pas de timestamp ISO brut visible (attribut datetime autorisé)')
assert.doesNotMatch(pc.replace(/datetime="[^"]*"/g, ''), /2026-12-06T12:00:00\.000Z/, 'offres[PC]: l\'ISO exact ne doit pas fuiter hors attribut datetime')

const rm = buildOffersPage(
  JSON.parse(fs.readFileSync(path.join(root, 'regions/rivieramaya.json'), 'utf-8')),
  STALE_ISO,
)
assert.match(rm, /<html lang="es"/, 'offres[RM]: page en espagnol')
assert.match(rm, />Términos<\/a>/, 'offres[RM]: pied de page « Términos »')
assert.match(rm, />Mapa<\/a>/, 'offres[RM]: pied de page « Mapa »')
assert.match(rm, /<a href="\/terminos\/">Términos<\/a>/, 'offres[RM]: CGV localisées /terminos/')
assert.doesNotMatch(rm.replace(/datetime="[^"]*"/g, ''), ISO_RE, 'offres[RM]: pas de timestamp ISO brut visible (attribut datetime autorisé)')

const mq = buildOffersPage(
  JSON.parse(fs.readFileSync(path.join(root, 'regions/mq.json'), 'utf-8')),
  STALE_ISO,
)
assert.match(mq, /<html lang="fr"/, 'offres[MQ]: page en français')
assert.match(mq, />CGV<\/a>/, 'offres[MQ]: pied de page « CGV » conservé en français')
assert.match(mq, />Carte<\/a>/, 'offres[MQ]: pied de page « Carte » conservé en français')
assert.match(mq, /<a href="\/cgv\.html">CGV<\/a>/, 'offres[MQ]: CGV historiques /cgv.html')
assert.doesNotMatch(mq.replace(/datetime="[^"]*"/g, ''), ISO_RE, 'offres[MQ]: pas de timestamp ISO brut visible (attribut datetime machine-readable autorisé, gate predeploy)')
assert.match(mq, /<time datetime="2026-12-06T12:00:00.000Z">/, 'offres[MQ]: jour ISO en attribut datetime pour le gate predeploy')

// --- 4. Garde-fou d'espacement (artefact d'audit, voir en-tête) --------------
assert.match(prod, /Your <span style=\{hl\}>week<\/span> of clean beaches is ready\./,
  'modale[EN]: espace avant/après « week »')
assert.match(prod, /Tomorrow it may be a <b>different<\/b> beach\. Get the plan every morning at <b [^>]*>7am<\/b>\./,
  'modale[EN]: espaces autour de « different » et « 7am »')
assert.match(prod, /Tu <span style=\{hl\}>semana<\/span> de playas limpias está lista\./,
  'modale[ES]: espace avant/après « semana »')
assert.match(prod, /Mañana quizá sea <b>otra<\/b> playa\. Recibe el plan cada mañana a las <b [^>]*>7h<\/b>\./,
  'modale[ES]: espaces autour de « otra » et « 7h »')
assert.match(prod, /Ta <span style=\{hl\}>semaine<\/span> de plages propres est prête\./,
  'modale[FR]: espace avant/après « semaine »')
assert.match(prod, /Demain ce sera peut-être une <b>autre<\/b> plage\. Reçois le bon plan chaque matin à <b [^>]*>7h<\/b>\./,
  'modale[FR]: espaces autour de « autre » et « 7h »')
assert.match(prod, /\{counts\.rawTotal\|\|Math\.round\(total\)\} \{lang==="es"\?"reporte"/,
  'comptes: espace entre le nombre et le mot (« 1 signalement », pas « 1signalement »)')
assert.doesNotMatch(prod, /YOURWEEKOF|differentbeach|at7am|TUSEMANADE|seaotraplaya|a las7h|1signalement|0report|1reports/,
  'modale+comptes: aucune des chaînes collées de l\'audit ne doit exister en source')

// --- 5. Variante HTML : datetime machine-readable pour le gate predeploy ----
// Le gate (check-predeploy-satellite-freshness) exige avis + jour ISO dans le
// site préparé ; la variante HTML porte l'ISO en attribut <time datetime>
// sans jamais l'afficher. Avant correctif : hasDay=false -> déploiements bloqués.
for (const lang of ['fr', 'en', 'es']) {
  const html = formatObservationHtml(STALE_ISO, lang)
  assert.ok(html.includes(`datetime="${STALE_ISO}"`), `html[${lang}]: attribut datetime ISO présent`)
  assert.doesNotMatch(html.replace(/datetime="[^"]*"/g, ''), ISO_RE, `html[${lang}]: aucun ISO brut visible hors attribut`)
  assert.ok(htmlShowsStaleObservation('<p>' + html + '</p>', STALE_ISO).ok, `html[${lang}]: le gate predeploy accepte la page datée étiquetée`)
  assert.doesNotMatch(formatObservationHtml(null, lang), /datetime=/, `html[${lang}]: aucune date inventée quand inconnue`)
}

console.log('I18N_DATES_OFFERS PASS')
