'use strict';
/**
 * tulum-payload-i18n-fraicheur-20261228.test.cjs
 * Défaut mesuré 2026-12-28 : le payload régional Tulum (ES) servait
 * day="Auj./Dem.", driftLabel et forecastDisclaimer en français ; idem
 * Riviera Maya (ES) et Punta Cana/Florida (EN). Le générateur localise
 * désormais via opts.lang (défaut FR inchangé), le caller régional passe
 * region.primaryLang, et le front remappe les anciens payloads FR.
 * + prochaine mesure honnête (composite quotidien 12:00 UTC, aucune heure
 * de publication garantie) et douleur demain/plan B/distance avant le CTA.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { buildHonestForecast } = require(path.join(ROOT, 'scripts/lib/forecast.cjs'));

let n = 0;
const check = (c, m) => { n++; assert.ok(c, m); };

const beach = { id: 'tu001', lat: 20.2, lng: -87.43, island: 'tulum' };
const hist = [];
for (let k = 0; k < 7; k++) hist.push({ date: `2026-12-2${k}`, levels: [{ id: 'tu001', afai: 0.07, status: 'clean' }] });
const level = [{ id: 'tu001', afai: 0.05, status: 'clean', confidence: 80 }];
const FR_LEAK = /Auj\.|Dem\.|Derive possible|Persistance|Pas de banc|Arrivee imminente|Dispersion attendue/;

const es = buildHonestForecast(level, null, hist, [beach], null, null, null, { lang: 'es' }).tu001;
check(es.forecast[0].day === 'Hoy' && es.forecast[1].day === 'Mañ.', `ES jours localisés (${es.forecast[0].day}/${es.forecast[1].day})`);
check(!FR_LEAK.test(es.driftLabel) && !FR_LEAK.test(es.forecastDisclaimer), `ES drift/disclaimer sans FR (${es.driftLabel} | ${es.forecastDisclaimer})`);

const en = buildHonestForecast(level, null, hist, [beach], null, null, null, { lang: 'en' }).tu001;
check(en.forecast[0].day === 'Today' && en.forecast[1].day === 'Tmrw', 'EN jours localisés');
check(!FR_LEAK.test(en.driftLabel) && !FR_LEAK.test(en.forecastDisclaimer), 'EN drift/disclaimer sans FR');

const fr = buildHonestForecast(level, null, hist, [beach], null, null, null).tu001;
check(fr.forecast[0].day === 'Auj.' && fr.forecast[1].day === 'Dem.', 'FR défaut inchangé (MQ/GP, backtests)');
check(es.forecast[1].status === fr.forecast[1].status && es.drift === fr.drift, 'clés machine identiques toutes langues');

const caller = fs.readFileSync(path.join(ROOT, 'scripts/fetch-sargassum-live.cjs'), 'utf8');
check(caller.includes("{ lang: region.primaryLang || 'fr' }"), 'caller régional passe primaryLang');

const sheet = fs.readFileSync(path.join(ROOT, 'src/BeachSheet.jsx'), 'utf8');
check(sheet.includes('fcDayLabel(d,lang)'), 'BeachSheet remappe les jours payload');
check(!sheet.includes('en:"ÉVITER') && !sheet.includes('es:"ÉVITER'), 'BeachSheet ÉVITER localisé en/es');
check(sheet.includes('Demain à ${beach.name}') && sheet.includes('Plan B propre'), 'douleur demain + plan B/distance avant CTA');
check(sheet.includes('nextObservationLine(sargData,lang)'), 'prochaine mesure affichée sur la fiche');

const share = fs.readFileSync(path.join(ROOT, 'src/ShareBeachCard.jsx'), 'utf8');
check(!share.includes('${d.day || ""}'), 'carte partagée : plus de jour FR brut');

const offer = fs.readFileSync(path.join(ROOT, 'src/PassOffer.jsx'), 'utf8');
check(offer.includes('inscrits aux alertes par email') && !offer.includes('suivent leurs plages'),
  'delta #2197 : libellé preuve sociale honnête');

(async () => {
  const { nextObservationLine } = await import(path.join(ROOT, 'src/lib/format-freshness.mjs'));
  const line = nextObservationLine({ erddapTimestamp: '2026-12-28T12:00:00Z' }, 'fr');
  check(/29/.test(line) && /sans heure garantie/.test(line), `prochaine mesure datée sans heure inventée (${line})`);
  check(/próxima|Próxima/.test(nextObservationLine({ erddapTimestamp: '2026-12-28T12:00:00Z' }, 'es')), 'prochaine mesure ES');
  check(nextObservationLine({ erddapTimestamp: 'illisible' }, 'fr') === null, 'horodatage illisible => rien affiché');
  console.log(`tulum-payload-i18n-fraicheur: ${n} assertions OK`);
})().catch((e) => { console.error(e); process.exit(1); });
