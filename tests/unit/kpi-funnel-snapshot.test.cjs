#!/usr/bin/env node
'use strict'

/**
 * kpi-funnel-snapshot.test.cjs — verrou du snapshot KPI session-cohérent
 * (SARG-KPI-DRIVEN-LOOP-20261216-01).
 *
 * Ce que ce test protège :
 *   1. dénominateur = SESSIONS (sid distinct), jamais le nombre d'événements ;
 *   2. flushs répétés du même buffer dédupliqués (on garde le plus complet) ;
 *   3. bots/démos exclus ;
 *   4. taux CHAÎNÉS (≤ 100 %) distincts de la présence brute ;
 *   5. erreurs d'IC et de test de proportions bornées ;
 *   6. alerte de baisse seulement au-delà du seuil ET avec assez de sessions ;
 *   7. sortie déterministe, sans PII (aucun sid), avec les NOT_VERIFIED.
 */

const assert = require('node:assert/strict')
const {
  parseArgs, resolveWindow, wilson, assertReadOnlySql, buildSql, normalizeRow,
  buildSessions, tally, indicatorsFrom, aggregate, twoProportionTest, compareReports, renderMarkdown,
} = require('../../scripts/measurement/kpi-funnel-snapshot.cjs')

let checks = 0
function ok(cond, msg) { checks++; assert.ok(cond, msg) }

// ── fixtures ────────────────────────────────────────────────────────────────
function summaryRow({ sid = 's1', region = 'mq', bot = false, demo = false, bufferTs = 1, ev = [] } = {}) {
  return normalizeRow({
    event: 'sg_session', island: 'mq', ts: '2026-12-10T00:00:00Z',
    params: { d: { sid, region, bot: bot ? 1 : 0, demo: demo ? 1 : 0, ts: bufferTs, ev: ev.map((e, i) => ({ e, t: i })) } },
  })
}

// ── 1. arguments et fenêtre ─────────────────────────────────────────────────
{
  const a = parseArgs(['--days=7', '--out=x.md'])
  ok(a.days === '7' && a.out === 'x.md', 'parseArgs lit --clé=valeur')
  assert.throws(() => parseArgs(['days']), /argument inattendu/)
  const now = Date.parse('2026-12-15T00:00:00Z')
  const w = resolveWindow({ days: '7', now })
  ok(w.complete === true && w.since === '2026-12-08T00:00:00Z' && w.until === '2026-12-15T00:00:00Z', 'fenêtre glissante 7 j ancrée sur now')
  const future = resolveWindow({ since: '2026-12-14T00:00:00Z', until: '2026-12-20T00:00:00Z', now })
  ok(future.complete === false, 'fenêtre qui finit dans le futur marquée INCOMPLETE')
  assert.throws(() => resolveWindow({ since: '2026-12-15T00:00:00Z', until: '2026-12-14T00:00:00Z', now }), /après/)
}

// ── 2. garde SQL + construction ─────────────────────────────────────────────
{
  ok(assertReadOnlySql('select 1').startsWith('select'), 'SELECT accepté')
  ok(assertReadOnlySql("with x as (select 1) select * from x").startsWith('with'), 'WITH accepté')
  for (const bad of [
    'insert into t values (1)',
    'update t set a=1',
    'delete from t',
    'drop table t',
    'select 1; delete from t',
    'grant select on t to anon',
    "select 'insert'", // littéral : le mot-clé est neutralisé, mais ce n'est pas une écriture
  ]) {
    if (bad === "select 'insert'") { ok(assertReadOnlySql(bad), 'mot-clé dans un littéral neutralisé'); continue }
    assert.throws(() => assertReadOnlySql(bad), /SQL refusé/, `refus attendu : ${bad}`)
  }
  const sql = buildSql({ since: '2026-12-08T00:00:00Z', until: '2026-12-15T00:00:00Z' })
  ok(/^select/i.test(sql.trim()), 'buildSql = SELECT')
  ok(sql.includes("ts >= '2026-12-08T00:00:00Z'") && sql.includes("ts < '2026-12-15T00:00:00Z'"), 'bornes de fenêtre explicites')
  ok(sql.includes("event = 'sg_session'"), 'résumé de session inclus')
  ok(!/;\s*\S/.test(sql), 'une seule instruction')
}

// ── 3. normalisation : aucun paramètre brut en sortie ───────────────────────
{
  const s = summaryRow({ ev: ['sg_beach_open'] })
  ok(s.kind === 'summary' && s.sid === 's1' && s.region === 'mq' && s.ev.length === 1, 'résumé normalisé')
  const bad = normalizeRow({ event: 'sg_session', params: { d: 'scalar' } })
  ok(bad.invalid === 'd_scalar', 'résumé scalaire marqué invalide')
  const noSid = normalizeRow({ event: 'sg_session', params: { d: { ev: [] } } })
  ok(noSid.invalid === 'sid_missing', 'résumé sans sid marqué invalide')
  const noEv = normalizeRow({ event: 'sg_session', params: { d: { sid: 'x' } } })
  ok(noEv.invalid === 'ev_scalar', 'résumé sans tableau ev marqué invalide')
  const e = normalizeRow({ event: 'sg_beach_open', params: { sid: 'abc' } })
  ok(e.kind === 'event' && e.sid === 'abc' && e.sidState === 'present', 'événement avec sid')
  const eNo = normalizeRow({ event: 'sg_beach_open', params: {} })
  ok(eNo.sidState === 'absent', 'sid absent distingué')
}

// ── 4. sessions : dédup des flushs, bot/démo, région, cap ───────────────────
{
  const rows = [
    summaryRow({ sid: 'a', bufferTs: 100, ev: ['sg_map_open'] }),
    summaryRow({ sid: 'a', bufferTs: 100, ev: ['sg_map_open', 'sg_beach_open'] }), // même buffer, plus complet
    summaryRow({ sid: 'a', bufferTs: 200, ev: ['sg_paywall_view'] }),
    summaryRow({ sid: 'b', bot: true, ev: ['sg_map_open'] }),
    summaryRow({ sid: 'c', demo: true, ev: ['sg_map_open'] }),
    summaryRow({ sid: 'd', region: 'gp', ev: ['sg_map_open'] }),
    summaryRow({ sid: 'd', region: 'mq', bufferTs: 2, ev: ['sg_map_open'] }),
    summaryRow({ sid: 'e', ev: Array.from({ length: 120 }, () => 'sg_map_open') }),
  ]
  const { sessions, quality } = buildSessions(rows)
  ok(sessions.length === 5, `5 sid distincts (obtenu ${sessions.length})`)
  ok(quality.duplicate_flushes === 1, 'un flush dupliqué compté')
  const a = sessions.find((s) => s.sid === 'a')
  ok(a.loads.length === 2, 'flush dupliqué fusionné : 2 chargements restants')
  ok(a.loads.find((l) => l.bufferTs === 100).ev.length === 2, 'le résumé le plus complet est gardé')
  ok(sessions.find((s) => s.sid === 'd').region === 'conflict', 'deux régions = conflit')
  ok(sessions.find((s) => s.sid === 'e').capped === true, 'session au cap signalée')
}

// ── 5. taux chaînés vs présence brute ───────────────────────────────────────
{
  const rows = [
    summaryRow({ sid: 's1', ev: ['sg_map_open', 'sg_beach_open', 'sg_verdict_scan_view', 'sg_premium_modal_open'] }),
    summaryRow({ sid: 's2', ev: ['sg_beach_open'] }), // fiche sans carte
    summaryRow({ sid: 's3', ev: ['sg_premium_modal_open'] }), // paywall sans fiche
    summaryRow({ sid: 's4', ev: ['sg_map_open', 'sg_beach_open', 'sg_verdict_scan_view', 'sg_chasse_nearby_pick', 'sg_premium_modal_open', 'sg_pass_cta'] }),
  ]
  const { sessions } = buildSessions(rows)
  const t = tally(sessions.filter((s) => !s.bot && !s.demo))
  ok(t.A === 4, 'A = 4 sessions')
  ok(t.chained.B === 2, 'B chaîné = 2 (carte)')
  ok(t.chained.C === 2, 'C chaîné = 2 (fiche après carte) ; s2 exclue')
  ok(t.raw.C === 3, 'C brut = 3 (fiche présente)')
  ok(t.chained.F === 2, 'F chaîné = 2 (paywall après fiche) ; s3 exclue')
  ok(t.raw.F === 3, 'F brut = 3')
  ok(t.chained.G === 1, 'G chaîné = 1 (CTA après paywall)')
  ok(t.chained.E === 1, 'E chaîné = 1 (alternative après verdict)')
  for (const [k, v] of Object.entries(t.chained)) {
    if (v != null) ok(v <= t.A, `chaque étape chaînée ${k} ≤ A`)
  }
  const ind = indicatorsFrom(t)
  const i6 = ind.find((i) => i.id === 'I6')
  ok(i6.numerator === 1 && i6.denominator === 2 && i6.value === 0.5, 'I6 = CTA / paywall = 1/2')
  const i8 = ind.find((i) => i.id === 'I8')
  ok(i8.status === 'NOT_VERIFIED', 'I8 sans dénominateur = NOT_VERIFIED')
}

// ── 6. statistiques bornées ────────────────────────────────────────────────
{
  ok(wilson(0, 0) === null, 'Wilson(0,0) = null (pas de division par zéro)')
  const w5 = wilson(5, 10)
  ok(Math.abs(w5[0] - 0.2366) < 0.001 && Math.abs(w5[1] - 0.7634) < 0.001, 'Wilson(5,10) = [0,2366 ; 0,7634]')
  const w0 = wilson(0, 10)
  ok(w0[0] === 0 && w0[1] > 0.25 && w0[1] < 0.31, 'Wilson(0,10) borne haute < 0,31')
  const z = twoProportionTest(30, 100, 40, 100)
  ok(Math.abs(z.delta_pp - 10) < 1e-9 && Math.abs(z.relative - 1 / 3) < 1e-3, '2-proportions : Δ 10 pts, relatif +33 %')
  ok(z.p_value > 0.1 && z.p_value < 0.2, 'p-value ~0,136 exploitable')
  ok(twoProportionTest(0, 0, 1, 1) === null, '2-proportions sans dénominateur = null')
}

// ── 7. comparaison avant/après et alertes ───────────────────────────────────
{
  const mk = (num, den, status = 'OK') => ({ funnel: { indicators: [{ id: 'I6', label: 'CTA / paywall', numerator: num, denominator: den, value: den ? num / den : null, status }] } })
  const alert = compareReports(mk(30, 100), mk(15, 100), { alertDrop: 25, minDen: 20 })[0]
  ok(alert.verdict === 'ALERT_DROP' && alert.delta_pp === -15, 'baisse de 50 % → ALERT_DROP')
  const flat = compareReports(mk(30, 100), mk(27, 100), { alertDrop: 25, minDen: 20 })[0]
  ok(flat.verdict === 'NO_SIGNIFICANT_CHANGE', 'baisse de 10 % → pas d’alerte')
  const lowN = compareReports(mk(3, 5), mk(0, 5), { alertDrop: 25, minDen: 20 })[0]
  ok(lowN.verdict === 'NOT_SIGNIFICANT', 'baisse sur 5 sessions → NOT_SIGNIFICANT, pas d’alerte')
  const up = compareReports(mk(30, 100), mk(45, 100), { alertDrop: 25, minDen: 20 })[0]
  ok(up.verdict === 'IMPROVED', 'hausse de 50 % → IMPROVED')
  const nv = compareReports(mk(0, 0, 'NOT_VERIFIED'), mk(1, 2))[0]
  ok(nv.verdict === 'NOT_VERIFIED', 'dénominateur nul → NOT_VERIFIED')
  // asymétrie : seuil exact
  const exact = compareReports(mk(100, 100), mk(75, 100), { alertDrop: 25, minDen: 20 })[0]
  ok(exact.verdict === 'ALERT_DROP', 'seuil atteint (−25 %) → alerte')
  const below = compareReports(mk(100, 100), mk(76, 100), { alertDrop: 25, minDen: 20 })[0]
  ok(below.verdict === 'NO_SIGNIFICANT_CHANGE', 'juste sous le seuil → pas d’alerte')
}

// ── 8. agrégat + rendu : déterministe, sans PII, NOT_VERIFIED visibles ──────
{
  const rows = [
    summaryRow({ sid: 'sid-secret-xyz', region: 'mq', ev: ['sg_map_open', 'sg_beach_open', 'sg_verdict_scan_view', 'sg_premium_modal_open', 'sg_pass_cta', 'sg_checkout_started'] }),
    summaryRow({ sid: 'sid-secret-abc', region: 'gp', ev: ['sg_map_open', 'sg_beach_open'] }),
    summaryRow({ sid: 'bot-1', bot: true, ev: ['sg_map_open', 'sg_premium_modal_open'] }),
  ]
  const agg = aggregate(rows, { since: '2026-12-08T00:00:00Z', until: '2026-12-15T00:00:00Z' })
  ok(agg.data_quality.sessions === 3 && agg.data_quality.sessions_eligible === 2, 'bots exclus de l’éligible')
  ok(agg.data_quality.sessions_bot === 1, 'bot compté')
  ok(agg.by_region.mq.sessions === 1 && agg.by_region.gp.sessions === 1, 'régions ventilées')
  ok(agg.by_device.status === 'NOT_VERIFIED', 'appareil NOT_VERIFIED')
  const premium = agg.funnel.steps.find((s) => s.key === 'J')
  ok(premium.status === 'NOT_VERIFIED', 'Premium activé NOT_VERIFIED (pas de preuve serveur)')

  const report = {
    meta: { script_version: 1, generated_at: '2026-12-15T00:00:00Z', source: 'rows-file' },
    ...agg,
    limits: ['limite test'],
  }
  const md1 = renderMarkdown(report)
  const md2 = renderMarkdown(report)
  ok(md1 === md2, 'rendu déterministe')
  ok(!md1.includes('sid-secret'), 'aucun sid dans le rapport')
  ok(md1.includes('NOT_VERIFIED') && md1.includes('Premium activé'), 'NOT_VERIFIED du Premium affiché')
  ok(md1.includes('Par région') && md1.includes('Par appareil'), 'sections région et appareil présentes')
  ok(md1.includes('Sessions éligibles'), 'tableau du funnel présent')
}

console.log(`KPI_FUNNEL_SNAPSHOT_TESTS PASS (${checks} checks)`)
