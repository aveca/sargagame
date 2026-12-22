'use strict';
/* Seuil suspension 36 h (décision fondateur 2026-12-21) : verdict + prévision
 * 7 j affichés DATÉS jusqu'à 36 h, suspension seulement >= 36 h.
 * Bornes : 11h59 courant, 12h daté montrable, 35h59 daté montrable, 36h suspendu. */
const assert = require('node:assert/strict');
const { getPublishableBeachDecision, getSatelliteObservationFreshness } =
  require('../../scripts/lib/region-seo-pages.cjs');
const { evaluateConditionsFreshness } = require('../../scripts/lib/conditions-freshness.cjs');

(async () => {
  const ff = await import('../../src/lib/format-freshness.mjs');
  const now = Date.parse('2026-12-21T12:00:00Z') + 40 * 3600_000;
  const at = (h) => ({
    source: 'erddap-live', stale: h >= 36,
    erddapTimestamp: new Date(now - h * 3600_000).toISOString(),
  });
  const cases = [
    [11 + 59 / 60, 'current', true],
    [12, 'dated', true],
    [35 + 59 / 60, 'dated', true],
    [36, 'stale', false],
  ];
  for (const [h, state, show] of cases) {
    const v = ff.satelliteVerdictFreshness(at(h), now);
    assert.equal(v.state, state, `${h}h state`);
    assert.equal(v.showVerdict, show, `${h}h showVerdict`);
    assert.equal(v.showForecast, show, `${h}h showForecast`);
    assert.equal(ff.isSatelliteShowable36h(at(h), now), show, `${h}h showable`);
    assert.equal(ff.shareVerdictView(at(h), 'fr', now).showForecast, show, `${h}h share forecast`);
    const offer = ff.lcOfferCtaCopy(at(h), 'fr', now);
    assert.equal(offer.forecastCurrent, show, `${h}h offer forecast`);
    assert.equal(offer.offerAvailable, true, `${h}h offer always available`);
    if (state === 'dated') assert.match(offer.note, /datée/, `${h}h dated note`);
    // Statique EN/ES/FR : même seuil publiable
    const d = getPublishableBeachDecision(at(h), { status: 'clean', score: 80 }, now);
    assert.equal(d.available, show, `${h}h static publishable`);
    assert.equal(getSatelliteObservationFreshness(at(h), now).state,
      state === 'current' ? 'fresh' : state === 'dated' ? 'dated' : 'delayed', `${h}h static state`);
    // Conditions statiques (satellite)
    const c = evaluateConditionsFreshness(at(h), new Date(now).toISOString(), now);
    assert.equal(c.satelliteFresh, show, `${h}h conditions satellite`);
    if (state === 'dated') assert.match(c.satelliteLabel, /verdict daté/, `${h}h conditions label`);
  }
  // Âge toujours visible en daté, jamais « en retard » avant 36 h
  assert.match(ff.lcDetailFreshnessLabel(at(20), 'fr', now), /20 h : verdict daté/);
  assert.match(ff.homeAzFreshness(at(20), 'fr', now).label, /20 h · verdict daté/);
  assert.equal(ff.homeAzFreshness(at(20), 'fr', now).state, 'recent');
  assert.equal(ff.homeAzFreshness(at(36), 'fr', now).state, 'stale');
  assert.match(ff.chasseMapCtaSummary(3, 10, 20, 'fr'), /3\/10 plages propres à la mesure d'il y a 20 h/);
  // Fail closed : inconnu/futur jamais montrable
  assert.equal(ff.isSatelliteShowable36h({}, now), false);
  assert.equal(ff.isSatelliteShowable36h({ erddapTimestamp: new Date(now + 3600_000).toISOString() }, now), false);
  console.log('fresh36-showable-threshold: OK');
})().catch((e) => { console.error(e); process.exit(1); });
