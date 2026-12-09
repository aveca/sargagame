// tests/unit/funnel-page-attribution.test.cjs — régression SARG-1533
// Chaque événement funnel doit porter la page qui l'a émis (params.page) pour
// être attribuable par page régionale côté Supabase. Contrat : chemin seul
// (jamais le query), jamais d'écrasement d'une valeur explicite, fail-safe si
// le chemin est absent, aucune mutation de l'objet d'entrée.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}

(async () => {
  const { withPageAttribution } = await import('../../src/lib/page-attribution.mjs');

  // 1. Attribution ajoutée quand absente.
  const base = { source: 'paywall', offer: 'pass' };
  const withPath = withPageAttribution(base, '/plages/anse-mitan/');
  check(withPath.page === '/plages/anse-mitan/', 'page ajoutée depuis le pathname');
  check(withPath.source === 'paywall' && withPath.offer === 'pass', 'les autres params sont préservés');
  check(base.page === undefined, "l'objet d'entrée n'est pas muté");

  // 2. Jamais d'écrasement d'une valeur explicite.
  const explicit = withPageAttribution({ page: '/explicite/' }, '/implicite/');
  check(explicit.page === '/explicite/', 'une page explicite prime sur le pathname');
  const explicitNull = withPageAttribution({ page: null }, '/implicite/');
  check(explicitNull.page === '/implicite/', 'page: null est traité comme absent (attribué)');

  // 3. Fail-safe : chemin absent, vide ou non-texte → aucun page ajouté.
  check(withPageAttribution({ a: 1 }, null).page === undefined, 'pathname null → pas de page');
  check(withPageAttribution({ a: 1 }, '').page === undefined, 'pathname vide → pas de page');
  check(withPageAttribution({ a: 1 }, undefined).page === undefined, 'pathname undefined → pas de page');
  check(withPageAttribution({ a: 1 }, 42).page === undefined, 'pathname non-texte → pas de page');
  check(withPageAttribution(null, '/x/').page === '/x/', 'params null → objet propre avec page');
  check(withPageAttribution(undefined, '/x/').page === '/x/', 'params undefined → objet propre avec page');

  // 4. Le query string n'est jamais inclus : l'appelant passe un pathname.
  const query = withPageAttribution({}, '/carte-sargasses/');
  check(!String(query.page).includes('?'), 'aucun query string dans page');

  // 5. Câblage : track() utilise le helper avec le pathname courant.
  const src = fs.readFileSync(path.join(__dirname, '../../src/Sargasses_PROD.jsx'), 'utf8');
  check(src.includes('from "./lib/page-attribution.mjs"'), 'Sargasses_PROD importe le helper');
  const trackFn = (src.match(/export function track\(event,params=\{\}\)\{[\s\S]*?\n\}/) || [''])[0];
  check(trackFn.includes('withPageAttribution(params'), 'track() appelle withPageAttribution(params, …)');
  check(/window\.location\?window\.location\.pathname/.test(trackFn) || /window\.location\.pathname/.test(trackFn),
    'track() transmet window.location.pathname');

  console.log(`FUNNEL_PAGE_ATTRIBUTION_TESTS PASS (${assertions} assertions)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
