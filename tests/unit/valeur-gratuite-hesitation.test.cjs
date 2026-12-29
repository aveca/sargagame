const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const src = fs.readFileSync(path.join(__dirname, '../../src/useFrustrationDetection.js'), 'utf8')
// Baseline 7j au 2026-12-29 : 6012 hesitations / 11837 sessions (seuil 10s),
// lecture normale du verdict gratuit. Seuil 45s, mesure J+7 hesitation/session.
assert.match(src, /hesitation: \{ threshold: 45000 \}/)
assert.doesNotMatch(src, /hesitation: \{ threshold: 10000 \}/)
console.log('valeur-gratuite-hesitation OK')
