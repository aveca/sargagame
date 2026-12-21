// Upsell post-inscription /veille/ : le pont Pass n'apparait que dans l'etat
// succes (#done), jamais avant la capture email (funnel A decouple du paywall).
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'veille', 'index.html'), 'utf8');

const doneAt = html.indexOf('id="done"');
const offerAt = html.indexOf('id="offer"');
const ctaAt = html.indexOf('data-cta-id="veille-done-trip7"');
assert.ok(offerAt > -1 && doneAt > offerAt, 'structure offer/done presente');
assert.ok(ctaAt > doneAt, 'CTA Pass uniquement apres inscription (dans #done)');
assert.strictEqual(html.split('paywall=1').length - 1, 1, 'un seul lien paywall');
assert.ok(html.includes('pass=trip7'), 'pass 7 jours preselectionne');
assert.ok(html.includes('utm_source=veille_done'), 'attribution UTM dediee');
assert.ok(html.includes('7,99'), 'prix affiche = prix existant, inchange');
assert.ok(html.includes('id="f"'), 'formulaire de capture intact');
console.log('veille-upsell: OK');
