// Garde S7 : partage daté de la liste « plages propres » (CleanList) +
// sg_share enfin allowlisté Supabase (0 ligne all-time mesuré 2026-12-21).
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..', '..');
(async () => {
  const m = await import(pathToFileURL(path.join(root, 'src/lib/format-freshness.mjs')).href);
  const now = Date.parse('2026-12-21T12:00:00Z');
  const at = h => ({ erddapTimestamp: new Date(now - h * 36e5).toISOString() });
  const beaches = [{ name: 'Salines' }, { name: 'Anse Caritan' }, { name: 'Pointe Marin' }, { name: 'Extra' }];
  // current <12h : noms (max 3) + date d'observation réelle
  let v = m.cleanListShareText({ lang: 'fr', cleanBeaches: beaches, sargData: at(2), now });
  assert.equal(v.state, 'current'); assert.equal(v.showVerdict, true);
  assert.match(v.text, /Salines, Anse Caritan, Pointe Marin/);
  assert.doesNotMatch(v.text, /Extra/);
  assert.match(v.text, /Observation satellite : 21 déc\. 10:00 UTC/);
  // dated 12-36h : noms datés, jamais « aujourd'hui / en direct »
  v = m.cleanListShareText({ lang: 'en', cleanBeaches: beaches, sargData: at(20), now });
  assert.equal(v.state, 'dated'); assert.equal(v.showVerdict, true);
  assert.match(v.text, /Clean at that measurement: Salines/);
  assert.match(v.text, /not live/);
  assert.doesNotMatch(v.text, /today/i);
  // stale >=36h : suspendu, AUCUN nom de plage partagé, date réelle conservée
  v = m.cleanListShareText({ lang: 'es', cleanBeaches: beaches, sargData: at(50), now });
  assert.equal(v.showVerdict, false);
  assert.match(v.text, /Veredicto suspendido/);
  assert.doesNotMatch(v.text, /Salines|Caritan/);
  // inconnu / futur / liste vide : fail-closed, aucun verdict inventé
  v = m.cleanListShareText({ lang: 'fr', cleanBeaches: beaches, sargData: null, now });
  assert.equal(v.showVerdict, false); assert.doesNotMatch(v.text, /Salines/);
  v = m.cleanListShareText({ lang: 'fr', cleanBeaches: beaches, sargData: at(-2), now });
  assert.equal(v.showVerdict, false); assert.doesNotMatch(v.text, /Salines/);
  v = m.cleanListShareText({ lang: 'fr', cleanBeaches: [], sargData: at(2), now });
  assert.equal(v.showVerdict, false);
  // UTM share clean_list mesurable
  const u = m.withShareUtm('https://sargasses-martinique.com/plages-sans-sargasses/', 'clean_list');
  assert.match(u, /utm_source=share/); assert.match(u, /utm_campaign=share_clean_list/);
  // Câblage CleanList : bouton, prédicat partagé, sg_share source/fraîcheur, rollback
  const cl = fs.readFileSync(path.join(root, 'src/CleanList.jsx'), 'utf8');
  assert.match(cl, /cleanListShareText\(\{lang:LANG,cleanBeaches:CLEAN,sargData:SARG\}\)/);
  assert.match(cl, /withShareUtm\(window\.location\.href,"clean_list"\)/);
  assert.match(cl, /track\("sg_share",\{source:"clean_list",method:"native",freshness:sv\.state/);
  assert.match(cl, /track\("sg_share",\{source:"clean_list",method:"clipboard",freshness:sv\.state/);
  assert.match(cl, /sgshare/); // rollback ?sgshare=0
  assert.match(cl, /min-height:44px/); // cible tactile du bouton Partager
  // Front 5 (2026-12-21) : CTA pass ajouté à CleanList (garde dédiée
  // cleanlist-pass-cta) — le partage reste, lui, sans gating Premium :
  // shareCleanList ne lit ni isPremium ni onPremium.
  const shareFn = cl.slice(cl.indexOf('function shareCleanList'), cl.indexOf('function shareEnabled'));
  assert.doesNotMatch(shareFn, /isPremium|onPremium|HAS_PASS/, 'partage CleanList: pas de gating Premium');
  // sg_share allowlisté Supabase (sinon KPI J+7 invisible, mesuré 0 all-time)
  const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8');
  const set = prod.slice(prod.indexOf('const SG_FUNNEL_EVENTS'), prod.indexOf('function sgCorrelation'));
  assert.match(set, /"sg_share"\]/);
  console.log('s7-cleanlist-share OK');
})().catch(e => { console.error(e); process.exit(1); });
