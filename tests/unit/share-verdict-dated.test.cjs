// Garde-fou S7 : carte verdict partageable gratuite, datée, suspendue si périmée.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..', '..');
(async () => {
  const m = await import(pathToFileURL(path.join(root, 'src/lib/format-freshness.mjs')).href);
  const now = Date.parse('2026-12-20T12:00:00Z');
  const at = h => ({ erddapTimestamp: new Date(now - h * 36e5).toISOString() });
  // current <12h : verdict + prévision, date d'observation affichée
  let v = m.shareVerdictView(at(2), 'fr', now);
  assert.equal(v.state, 'current'); assert.equal(v.showVerdict, true); assert.equal(v.showForecast, true);
  assert.match(v.line, /20 déc\. 10:00 UTC/);
  // dated 12-36h : verdict daté, pas de prévision, jamais "en direct/aujourd'hui"
  v = m.shareVerdictView(at(20), 'en', now);
  assert.equal(v.state, 'dated'); assert.equal(v.showVerdict, true); assert.equal(v.showForecast, true);
  assert.match(v.line, /19 Dec 16:00 UTC/); assert.match(v.line, /not live/);
  // stale >=36h + inconnu : suspendu (fail-closed), date réelle conservée si connue
  v = m.shareVerdictView(at(50), 'es', now);
  assert.equal(v.showVerdict, false); assert.equal(v.showForecast, false);
  assert.match(v.line, /Veredicto suspendido/); assert.match(v.line, /18 dic/);
  v = m.shareVerdictView(null, 'fr', now);
  assert.equal(v.showVerdict, false); assert.match(v.line, /Verdict suspendu/);
  v = m.shareVerdictView({ erddapTimestamp: new Date(now + 36e5).toISOString() }, 'fr', now);
  assert.equal(v.showVerdict, false, 'futur = suspendu');
  // UTM mesurable, ref préservé, idempotent
  const u = m.withShareUtm('https://sargasses-martinique.com/plages/x/?ref=ABC', 'verdict');
  assert.match(u, /ref=ABC/); assert.match(u, /utm_source=share/); assert.match(u, /utm_campaign=share_verdict/);
  assert.equal(m.withShareUtm(u, 'verdict'), u);
  // Câblage : partage non gaté Premium, prédicat partagé, plus de date du jour sur la carte verdict
  const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8');
  assert.match(prod, /shareVerdictView\(sargData,lang\)/);
  assert.match(prod, /onShare=\{\(b,l,fc\)=>shareBeachCard\(b,l,fc,sargData\)\}/);
  assert.match(prod, /sg_share",\{beach_id:beach\.id,method:"card"[^}]*freshness:_sv\.state/);
  const card = prod.slice(prod.indexOf('async function shareBeachCard'), prod.indexOf('function _scDomain'));
  assert.doesNotMatch(card, /new Date\(\)\.toLocaleDateString/, 'carte verdict: pas de date du jour');
  assert.doesNotMatch(card, /isPremium|onPremium/, 'carte verdict: pas de gating Premium');
  assert.match(card, /sv\.suspendedShort/); assert.match(card, /withShareUtm\(link,"verdict"\)/);
  console.log('share-verdict-dated OK');
})().catch(e => { console.error(e); process.exit(1); });
