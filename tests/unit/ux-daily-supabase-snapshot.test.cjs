'use strict'
// ux-daily — repointage source stats.php (404, mesuré 2026-12-08) → funnel
// Supabase. snapshotSupabase ne fabrique aucune métrique heatmap (rage /
// dead-clicks absents de analytics_events → null honnête, diff les ignore) ;
// le changement de source est explicite dans le diff (aucun delta comparé
// entre définitions différentes).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const { snapshot, snapshotSupabase, diff } = require('../../scripts/ux-daily.cjs')

const funnel = {
  by_region: {
    mq: { premium_modal_open: 100, premium_modal_cta: 4, pass_cta: 1, checkout_redirect: 2, conversion: 1, email_submit: 3 }
  },
  distinct_sessions_by_region: { mq: 500 }
}

const cur = snapshotSupabase('mq', funnel)
assert.equal(cur.source, 'supabase', 'source marquée supabase')
assert.equal(cur.sessions, 500, 'sessions distinctes production')
assert.equal(cur.modal_to_cta, 5, 'modal→CTA = (4+1)/100 = 5%')
assert.equal(cur.cta_to_redirect, 40, 'CTA→redirect = 2/5 = 40%')
assert.equal(cur.redirect_to_conversion, 50, 'redirect→conversion = 1/2 = 50%')
assert.equal(cur.session_to_conversion, 0.2, 'session→conversion = 1/500 = 0,2%')
assert.equal(cur.session_to_email, 0.6, 'session→email = 3/500 = 0,6%')
assert.equal(cur.friction, null, 'rage-clicks heatmap : null (source morte, jamais inventé)')
assert.equal(cur.dead_rate, null, 'dead-rate heatmap : null')
assert.deepEqual(cur.top_dead_els, [], 'top_dead_els vide')

// Région absente du funnel : sessions null, taux null (pas 0 inventé)
const absent = snapshotSupabase('tulum', funnel)
assert.equal(absent.sessions, null, 'région sans données : sessions null')
assert.equal(absent.modal_to_cta, null, 'région sans données : taux null, pas 0')

// Diff cross-source : aucun delta numérique entre définitions différentes
const prevStats = { source: 'stats', date: '2026-08-05', sessions: 33, dead_rate: 0, friction: 0, modal_to_cta: 0, cta_to_redirect: 0, redirect_to_conversion: 0, top_dead_els: [] }
const cross = diff('mq', cur, prevStats)
assert.equal(cross.changes.length, 1, 'cross-source : un seul changement signalé')
assert.match(cross.changes[0], /source changée/, 'cross-source explicite dans le digest')

// Diff même source : les deltas taux produisent des changements, les nulls heatmap sont ignorés
const prevSupa = { ...cur, modal_to_cta: 2, sessions: 400, date: '2026-12-07' }
const same = diff('mq', cur, prevSupa)
assert.ok(same.changes.some(c => c.includes('modal→CTA')), 'delta modal→CTA présent en même source')
assert.ok(!same.changes.some(c => c.includes('dead-rate') || c.includes('rage')), 'aucun delta heatmap fabriqué depuis des nulls')

// Le legacy stats garde sa marque source (mock/tests historiques)
const legacy = snapshot('mq', { sessions: 10, clicks: {}, screens: {}, byRegion: { mq: { rates: {}, friction: 1 } } })
assert.equal(legacy.source, 'stats', 'snapshot legacy marqué stats')

// Câblage workflow : le step UX reçoit la clé Supabase déjà utilisée par le funnel
const wf = fs.readFileSync(path.join(__dirname, '../../.github/workflows/daily-copernicus.yml'), 'utf8')
const uxBlock = wf.slice(wf.indexOf('UX daily tracking'), wf.indexOf('UX daily tracking') + 1200)
assert.ok(uxBlock.includes('SUPABASE_SERVICE_KEY'), 'step UX daily : SUPABASE_SERVICE_KEY fourni')
assert.ok(uxBlock.includes('node scripts/ux-daily.cjs --send'), 'step UX daily : chemin corrigé (#1143) toujours en place')

console.log('UX_DAILY_SUPABASE_SNAPSHOT PASS (13 assertions)')
