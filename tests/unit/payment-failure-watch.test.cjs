#!/usr/bin/env node
'use strict'

/**
 * payment-failure-watch.test.cjs — verrou de la veille échecs de paiement.
 *
 * POURQUOI CE TEST
 *   Les 14 échecs de paiement du 2026-12-09 (HTTP 400 Mollie) ont été TRACÉS
 *   par le front puis lus par PERSONNE : chaque échec est un panier perdu.
 *   payment-failure-watch.cjs ferme la boucle track → détecte → alerte. Ce
 *   test verrou les 6 invariants qui font que l'alerte est RÉELLE et sans
 *   danger — un script d'alerte qui alerte sur un événement fantôme ou qui
 *   envoie une donnée de session au fondateur est pire que pas de script.
 *
 * Invariants verrouillés :
 *   A. ÉVÉNEMENTS SANS FANTÔME — chaque nom de EVENTS est réellement émis par
 *      un `track(...)` du front (sinon on alerterait sur du vide) ET aucun
 *      événement suivi par kpi-funnel-snapshot n'est oublié.
 *   B. LISTE BLANCHE — sid / hostname / source / message / email présents dans
 *      `params` ne sortent JAMAIS de projectRow (RGPD by design).
 *   C. ASSAINISSEMENT — un `reason` contenant un email ou un long numérique
 *      (numéro de carte partiel) est masqué avant tout affichage.
 *   D. DÉDOUBLONNAGE — 1 alerte par échec (même événement rejoué = silence),
 *      1er run = ligne de base (pas d'alerte rétroactive), état borné.
 *   E. LECTURE SEULE — la requête est un SELECT PostgREST : aucune écriture,
 *      aucun accès à une clé de caisse (MOLLIE_API_KEY n'est pas lue).
 *   F. ÉCHEC BRUYANT — sans clé Supabase, le script SORT EN CODE 1 (jamais un
 *      skip silencieux : c'est exactement le défaut qu'il corrige).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const REPO = path.resolve(__dirname, '..', '..')
const W = require('../../scripts/automation/payment-failure-watch.cjs')

let checks = 0
function ok(cond, msg) { checks++; assert.ok(cond, msg) }
function eq(a, b, msg) { checks++; assert.equal(a, b, msg) }

// ── A. événements réellement émis (aucun fantôme, aucun oubli) ───────────────
{
  eq(W.EVENTS.join(','), 'sg_payment_failed,sg_pay_onsite_error', 'EVENTS = les 2 noms réellement tracés (pas de sg_pay_onsite_fail fantôme)')

  const src = ['src/lib/use-pay-gateway.js', 'src/PremiumModalBody.jsx', 'src/Sargasses_PROD.jsx']
    .map((f) => { try { return fs.readFileSync(path.join(REPO, f), 'utf8') } catch { return '' } })
    .join('\n')

  for (const ev of W.EVENTS) {
    ok(src.includes(`track("${ev}"`) || src.includes(`track('${ev}'`),
      `le front émet bien ${ev} — sinon la veille alerterait sur un événement fantôme`)
  }

  // la liste blanche historique du front contient sg_pay_onsite_fail, AUCUN
  // track() ne l'appelle : l'inclure compterait un échec qui n'arrive jamais.
  ok(!W.EVENTS.includes('sg_pay_onsite_fail'), 'sg_pay_onsite_fail (liste blanche front sans track()) est exclu')
  ok(!/track\(\s*['"]sg_pay_onsite_fail['"]/.test(src), 'preuve : aucun track("sg_pay_onsite_fail") dans le front')

  // kpi-funnel-snapshot agrège déjà ces 2 événements dans payment_failed :
  // la veille ne doit pas découvrir une 3e famille sans elle.
  const kpi = fs.readFileSync(path.join(REPO, 'scripts/measurement/kpi-funnel-snapshot.cjs'), 'utf8')
  ok(kpi.includes("sg_payment_failed") && kpi.includes('sg_pay_onsite_error'),
    'les 2 événements sont déjà agrégés par kpi-funnel-snapshot (source de vérité partagée)')
}

// ── B. liste blanche : aucune donnée de session ne sort ─────────────────────
{
  const projected = W.projectRow({
    id: 42,
    event: 'sg_payment_failed',
    island: ' MQ ',
    ts: '2026-12-18T10:00:00Z',
    params: {
      plan: 'p30', provider: 'mollie', http_status: 400, reason: 'declined',
      sid: 'visiteur-secret-abc', hostname: 'sargasses-martinique.com',
      source: 'paywall', message: 'Mollie a répondu 400', email: 'client@example.com',
      vh: 'hashvisiteur', consent: 1,
    },
  })

  const allowed = new Set(['id', 'event', 'island', 'ts', ...W.SAFE_PARAM_KEYS, '_h'])
  for (const k of Object.keys(projected)) {
    ok(allowed.has(k), `clé projetée autorisée : ${k}`)
  }

  const json = JSON.stringify(projected)
  for (const leak of ['visiteur-secret-abc', 'client@example.com', 'hashvisiteur', 'Mollie a répondu 400', 'sargasses-martinique.com']) {
    ok(!json.includes(leak), `fuite RGPD empêchée : ${leak} absent de la forme projetée`)
  }

  eq(projected.island, 'MQ', 'île normalisée')
  eq(projected.event, 'sg_payment_failed', 'event conservé')
  eq(projected.http_status, '400', 'code HTTP conservé (chaîne assainie)')
  ok(projected._h.length === 16 && /^[0-9a-f]{16}$/.test(projected._h), 'empreinte = 16 hex, jamais l\'id en clair')
  ok(W.EVENTS.includes(projected.event), 'la ligne projetée reste dans le périmètre des 2 événements')

  // params en texte JSON (PostgREST peut renvoyer une chaîne) + params absents
  eq(W.projectRow({ id: 1, event: 'sg_pay_onsite_error', params: '{"method":"card"}' }).method, 'card', 'params sérialisé parsé')
  ok(W.projectRow({ id: 1, event: 'sg_pay_onsite_error' }).plan === undefined, 'params absent → aucun champ inventé')
  ok(!W.projectRow({ event: 'sg_payment_failed' })._h, 'sans id, pas d\'empreinte (ligne non dédoublonnable)')
}

// ── C. assainissement des textes libres du front ────────────────────────────
{
  eq(W.sanitizeText('premium passe encore client@example.com maintenant'),
    'premium passe encore [email masque] maintenant', 'email masqué dans reason/message')
  eq(W.sanitizeText('card 4242 4242 4242 4242 refused'),
    'card [nombre masque] refused', 'long numérique (numéro de carte) masqué')
  eq(W.sanitizeText('  spaces\n\ttabs  '), 'spaces tabs', 'espaces et retours normalisés en un seul espace')
  ok(W.sanitizeText('x'.repeat(200)).length === 80, 'tronqué à 80 caractères par défaut')
ok(W.sanitizeText('x'.repeat(200), 30).length === 30, 'borné par le max demandé')
  eq(W.sanitizeText(null), '', 'null → chaîne vide (pas de crash)')
}

// ── D. dédoublonnage / ligne de base / état borné ───────────────────────────
{
  const rows = [
    { id: 'e1', event: 'sg_payment_failed', island: 'mq', ts: '2026-12-18T09:00:00Z', params: { plan: 'p30' } },
    { id: 'e2', event: 'sg_pay_onsite_error', island: 'gp', ts: '2026-12-18T08:00:00Z', params: { http_status: 500 } },
  ]

  // 1er run : ligne de base, aucune alerte (grâce d'installation).
  const base = W.evaluate({ rows, state: null, nowIso: '2026-12-18T12:00:00Z' })
  eq(base.mode, 'baseline', '1er run = baseline, jamais d\'alerte rétroactive')
  eq(base.fresh.length, 0, 'baseline : rien à envoyer')
  eq(base.newState.hashes.length, 2, 'baseline pose les empreintes de la fenêtre')
  ok(base.newState.baselineAt === '2026-12-18T12:00:00Z', 'baseline horodatée')

  // même jeu d'événements, état connu → silence (1 alerte par échec).
  const quiet = W.evaluate({ rows, state: base.newState, nowIso: '2026-12-18T13:00:00Z' })
  eq(quiet.mode, 'quiet', 'événements déjà alertés → silence')
  eq(quiet.fresh.length, 0, 'aucun doublon renvoyé')

  // un nouvel échec → alerte, les anciens restent connus.
  const rows2 = [...rows, { id: 'e3', event: 'sg_payment_failed', island: 'tulum', ts: '2026-12-18T12:30:00Z', params: { reason: 'declined' } }]
  const alert = W.evaluate({ rows: rows2, state: base.newState, nowIso: '2026-12-18T14:00:00Z' })
  eq(alert.mode, 'alert', 'nouvel échec → mode alerte')
  eq(alert.fresh.length, 1, 'seul le nouvel échec alerte')
  eq(alert.fresh[0].id, 'e3', 'le bon événement')
  eq(alert.newState.hashes.length, 3, 'état enrichi sans perdre les anciennes empreintes')
  ok(alert.newState.baselineAt === base.newState.baselineAt, 'la date de baseline est conservée')

  // état borné : les empreintes fraîches d'abord, jamais de croissance infinie.
  const many = Array.from({ length: 40 }, (_, i) => `h${String(i).padStart(2, '0')}`)
  const merged = W.mergeHashes(many.slice(0, 5), many.slice(5), 10)
  eq(merged.length, 10, 'état borné à max')
  eq(merged[0], 'h00', 'empreintes fraîches d\'abord (les anciennes sortent en premier)')
  eq(new Set(W.mergeHashes(['a', 'a', 'a'], ['a', 'b'])).size, 2, 'dédoublonné à la fusion')
  ok(!JSON.stringify(merged).match(/e3|visiteur/), 'l\'état ne contient que des empreintes (aucune PII)')
}

// ── D2. agrégation et rendu (compteurs, régions, sujet) ─────────────────────
{
  const events = [
    { event: 'sg_payment_failed', island: 'MQ', plan: 'p30', http_status: '400', ts: '2026-12-18T12:00:00Z', reason: 'declined' },
    { event: 'sg_payment_failed', island: 'MQ', plan: 'p30', http_status: '400', ts: '2026-12-18T11:00:00Z' },
    { event: 'sg_pay_onsite_error', island: 'gp', http_status: '500', ts: '2026-12-18T10:00:00Z' },
  ]
  const s = W.summarize(events)
  eq(s.failed, 2, 'échecs réels distingués des erreurs techniques')
  eq(s.errors, 1, 'erreurs techniques comptées à part')
  eq(s.total, 3, 'total cohérent')
  eq(s.byRegion.mq.total, 2, 'région MQ = 2')
  const ranked = W.rankedRegions(s).map(([k]) => k)
  eq(ranked[0], 'mq', 'région la plus volumineuse en tête (déterministe)')

  const r = W.renderEmail({ fresh: events, summary: s, hours: 6, sinceIso: '2026-12-18T06:00:00Z' })
  ok(r.subject.includes('2 échec') && r.subject.includes('mq'), 'sujet annonce le volume et la région la plus touchée')
  ok(r.html.includes('MQ') && r.html.includes('HTTP 500'), 'détail par région + code HTTP')
  ok(!r.html.includes('sid') && !r.html.includes('visiteur'), 'email sans donnée de session')
  ok(/<\/div>\s*$/.test(r.html), 'HTML fermé (email bien formé)')
  ok(W.eventLine(events[0]).includes('pass p30'), 'ligne de détail lisible (plan + HTTP + raison)')
}

// ── E. lecture seule : la requête ne peut rien écrire ───────────────────────
{
  const q = W.buildQuery({ sinceIso: '2026-12-18T06:00:00Z' })
  for (const need of ['select=id,event,island,ts,params', 'event=in.(sg_payment_failed,sg_pay_onsite_error)',
    'ts=gte.', 'order=ts.desc', 'limit=']) {
    ok(q.includes(need), `requête contient ${need}`)
  }
  ok(!/insert|update|delete|merge|rpc|drop|create|alter/i.test(q), 'aucune opération d\'écriture dans la requête')
  ok(q.includes('2026-12-18T06%3A00%3A00Z'), 'borne de fenêtre encodée (pas d\'injection)')
  eq(W.sinceIsoFrom('2026-12-18T12:00:00.000Z', 6), '2026-12-18T06:00:00Z', 'fenêtre glissante calculée depuis now')
  assert.throws(() => W.sinceIsoFrom('pas-une-date', 6), /horodatage invalide/, 'now invalide rejeté')
}

// ── E2. arguments ───────────────────────────────────────────────────────────
{
  const a = W.parseArgs(['--hours=24', '--max=200', '--send'])
  ok(a.send === true && a.hours === 24 && a.max === 200, '--hours/--max/--send lus')
  const d = W.parseArgs([])
  ok(d.send === false && d.hours === W.DEFAULT_HOURS, 'dry-run par défaut')
  assert.throws(() => W.parseArgs(['--hours=0']), /--hours doit être un entier > 0/, 'fenêtre vide refusée')
  assert.throws(() => W.parseArgs(['nawak']), /argument inattendu/, 'argument inconnu rejeté')
  assert.throws(() => W.parseArgs(['--hours=abc']), /--hours doit être un entier > 0/, '--hours non numérique rejeté')
  assert.throws(() => W.parseArgs(['--max=-5']), /--max doit être un entier > 0/, '--max négatif rejeté')
}

// ── F. échec bruyant : sans clé Supabase, le script sort en code 1 ──────────
{
  // Env contrôlé : on ne dépend ni du .env local ni des variables du runner CI.
  const env = { ...process.env, SUPABASE_SERVICE_KEY: '', SUPABASE_URL: '', SMTP_PASS: '' }
  delete env.SUPABASE_SERVICE_KEY
  delete env.SUPABASE_URL
  delete env.SMTP_PASS
  let code = 0
  let stderr = ''
  try {
    execFileSync('node', [path.join(REPO, 'scripts/automation/payment-failure-watch.cjs')], { env, stdio: 'pipe' })
  } catch (e) {
    code = e.status || 1
    stderr = String(e.stderr || '')
  }
  ok(code === 1, 'sans clé Supabase : exit 1 (échec bruyant, jamais un skip silencieux)')
  ok(/SUPABASE_SERVICE_KEY/.test(stderr), 'la cause est nommée dans stderr')
}

// ── G. câblage workflow (la veille doit VRAIMENT tourner) ───────────────────
{
  const wf = fs.readFileSync(path.join(REPO, '.github/workflows/daily-copernicus.yml'), 'utf8')
  ok(wf.includes('scripts/automation/payment-failure-watch.cjs'),
    'daily-copernicus.yml appelle bien le script (sinon personne n\'est alerté)')
  ok(/name: Payment failure watch/.test(wf), 'étape nommée « Payment failure watch »')

  // le bloc de l'étape, de son `- name` au prochain `- name`
  const idx = wf.indexOf('name: Payment failure watch')
  const block = wf.slice(idx, wf.indexOf('\n      - name:', idx + 10))
  ok(block.includes('--send'), 'en planifié, l\'alerte part (--send)')
  ok(block.includes('= "schedule"'), 'envoi réservé au déclenchement planifié')
  ok(/else[\s\S]*payment-failure-watch\.cjs --hours=12\r?\n/.test(block) && !/else[\s\S]*--send/.test(block),
    'dispatch manuel = DRY-RUN (aucun --send) pour vérifier le chemin de lecture sans envoyer')
  ok(block.includes('SUPABASE_SERVICE_KEY: ${{ secrets.SUPABASE_SERVICE_KEY }}'), 'clé de lecture Supabase fournie')
  ok(block.includes('SMTP_PASS: ${{ secrets.SMTP_PASS }}'), 'clé d\'envoi SMTP fournie')

  // garde ARGENT : ce script ne doit jamais recevoir une clé de caisse.
  for (const caisse of ['MOLLIE_API_KEY', 'STRIPE_SECRET_KEY']) {
    ok(!block.includes(caisse), `aucune clé de caisse (${caisse}) dans l'étape — lecture analytics_events uniquement`)
  }
}

console.log(`\nOK — payment-failure-watch : ${checks} vérifications`)
process.exit(0)