'use strict'
// #1616 — Double lecture de concordance avant publication Pages code-only.
// Le script lisait une seule réponse publique par région : une divergence
// entre la réponse normale (cache CDN) et la donnée réelle passait inaperçue.
// Contrat : lecture normale + lecture cache-bustée (_sg_verify, no-store),
// signatures de données concordantes (hors dataAgeMinutes/stale) exigées,
// toute divergence / HTTP non-2xx / JSON invalide fait échouer (fail-closed,
// rien n'est écrit). Un test unitaire isolé, aucun réseau réel.
const assert = require('node:assert/strict')

const { fetchLivePayload, preparePayload, dataSignature } = require('../../scripts/automation/prepare-pages-code-only-payload.cjs')

const REGION = { id: 'mq', domain: 'sargasses-martinique.com' }
const BASE_TS = '2026-12-06T12:00:00.000Z'
const basePayload = (over = {}) => ({
  source: 'erddap-live',
  erddapTimestamp: BASE_TS,
  updatedAt: '2026-12-07T02:20:51.087Z',
  dataAgeMinutes: 864,
  stale: false,
  levels: [{ id: 'les-salines', score: 77, status: 'clean' }],
  weekly: { 'les-salines': { forecast: [{ status: 'clean' }] } },
  ...over
})

function fakeFetch(responses) {
  const calls = []
  const impl = async (url, opts) => {
    calls.push({ url, opts })
    const r = responses[calls.length - 1]
    if (!r) throw new Error('unexpected extra fetch: ' + url)
    if (r.throw) throw r.throw
    return {
      ok: r.ok !== false,
      status: r.status ?? 200,
      json: async () => { if (r.badJson) throw new Error('Unexpected token'); return r.body }
    }
  }
  impl.calls = calls
  return impl
}

;(async () => {
  let n = 0
  const ok = (cond, msg) => { n++; assert.ok(cond, msg) }

  // 1. Paire concordante : retourne la réponse cache-bustée, 2 appels, busting effectif
  {
    const fetchImpl = fakeFetch([{ body: basePayload() }, { body: basePayload() }])
    const out = await fetchLivePayload(REGION, fetchImpl)
    ok(fetchImpl.calls.length === 2, 'exactement deux lectures')
    ok(fetchImpl.calls[0].url === 'https://sargasses-martinique.com/api/copernicus/sargassum.json', 'première lecture : URL normale')
    ok(fetchImpl.calls[1].url.includes('?_sg_verify='), 'seconde lecture : cache-bustée _sg_verify')
    ok(fetchImpl.calls[1].opts.cache === 'no-store', 'seconde lecture : cache no-store')
    ok(dataSignature(out) === dataSignature(basePayload()), 'payload retourné : signature de données intacte')
  }

  // 2. Divergence métadonnées seule (âge/stale entre lectures) : tolérée
  {
    const fetchImpl = fakeFetch([
      { body: basePayload() },
      { body: basePayload({ dataAgeMinutes: 1030, stale: false }) }
    ])
    const out = await fetchLivePayload(REGION, fetchImpl)
    ok(out.dataAgeMinutes === 1030, 'divergence metadata seule tolérée, réponse cache-bustée utilisée')
  }

  // 3. Divergence scientifique (score) : refus
  {
    const divergente = basePayload({ levels: [{ id: 'les-salines', score: 12, status: 'avoid' }] })
    await assert.rejects(
      () => fetchLivePayload(REGION, fakeFetch([{ body: basePayload() }, { body: divergente }])),
      /divergence/, 'divergence scientifique doit être refusée'
    )
    n++
  }

  // 4. HTTP non-2xx sur l'une ou l'autre lecture : refus
  {
    await assert.rejects(
      () => fetchLivePayload(REGION, fakeFetch([{ ok: false, status: 500, body: {} }])),
      /HTTP 500/, 'HTTP 500 lecture normale refusé'
    )
    n++
    await assert.rejects(
      () => fetchLivePayload(REGION, fakeFetch([{ body: basePayload() }, { ok: false, status: 503, body: {} }])),
      /HTTP 503/, 'HTTP 503 lecture cache-bustée refusé'
    )
    n++
  }

  // 5. JSON invalide sur la seconde lecture : refus (fail-closed, rien d'écrit)
  {
    await assert.rejects(
      () => fetchLivePayload(REGION, fakeFetch([{ body: basePayload() }, { badJson: true }])),
      /Unexpected token/, 'JSON invalide refusé'
    )
    n++
  }

  // 6. Chaîne complète : paire concordante -> preparePayload ne touche que les métadonnées
  {
    const staleLive = basePayload({ dataAgeMinutes: 864, stale: false })
    const fetchImpl = fakeFetch([{ body: staleLive }, { body: structuredClone(staleLive) }])
    const live = await fetchLivePayload(REGION, fetchImpl)
    const prepared = preparePayload(live, Date.parse('2026-12-08T05:48:00Z'))
    ok(dataSignature(prepared) === dataSignature(live), 'preparePayload préserve les champs scientifiques')
    ok(prepared.dataAgeMinutes === 2508, `dataAgeMinutes recalculé depuis erddapTimestamp (reçu ${prepared.dataAgeMinutes})`)
    ok(prepared.stale === true, 'stale=true au-delà du seuil public 2160 min')
    ok(prepared.erddapTimestamp === BASE_TS, 'erddapTimestamp inchangé')
  }

  console.log(`PAGES_CODE_ONLY_DOUBLE_READ PASS (${n} assertions)`)
})().catch(e => { console.error(e); process.exit(1) })
