#!/usr/bin/env node
'use strict';

/**
 * veilleur-vivant.test.cjs — récit animé du Veilleur (HomeHeroV2, 6 domaines).
 *
 * Demande fondateur 2026-12-23 : animation + storytelling journalier et
 * saisonnier, honnêteté datée 36 h inchangée. Verrous :
 *  - état du récit = âge réel de l'observation (frais <12 h, daté 12–36 h,
 *    attente ≥36 h / inconnu / futur), jamais un verdict inventé ;
 *  - chapitre = calendrier, moment = horloge visiteur (récit, pas mesure) ;
 *  - câblage hero : import, rollback ?vivant=0, aria-live, reduced-motion,
 *    plancher typo du récit ≥ 12,5 px, aucun prix dans le bloc vivant.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..', '..');

(async () => {
  const lib = await import(pathToFileURL(path.join(root, 'src', 'lib', 'veilleur-vivant.mjs')).href);
  const { vivantScene, vivantState, vivantChapter, vivantMoment } = lib;

  // Bornes du contrat daté : 12 h et 36 h exactement.
  assert.strictEqual(vivantState(0), 'frais');
  assert.strictEqual(vivantState(11.99), 'frais');
  assert.strictEqual(vivantState(12), 'date');
  assert.strictEqual(vivantState(35.99), 'date');
  assert.strictEqual(vivantState(36), 'attente');
  assert.strictEqual(vivantState(200), 'attente');
  assert.strictEqual(vivantState(null), 'attente');
  assert.strictEqual(vivantState(undefined), 'attente');
  assert.strictEqual(vivantState(NaN), 'attente');
  assert.strictEqual(vivantState(-1), 'attente', 'horodatage futur = attente, jamais frais');

  // Chapitres : les 12 mois couverts, 4 chapitres à l'année.
  const chapters = new Set();
  for (let m = 0; m < 12; m++) chapters.add(vivantChapter(m));
  assert.deepStrictEqual([...chapters].sort(), ['alizes', 'calme', 'derive', 'reveil']);
  assert.strictEqual(vivantChapter(11), 'alizes', 'décembre = alizés');
  assert.strictEqual(vivantChapter(6), 'derive', 'juillet = grande dérive');

  // Moments : rituel journalier complet.
  assert.strictEqual(vivantMoment(7), 'matin');
  assert.strictEqual(vivantMoment(13), 'jour');
  assert.strictEqual(vivantMoment(19), 'soir');
  assert.strictEqual(vivantMoment(2), 'nuit');
  assert.strictEqual(vivantMoment(23), 'nuit');

  // Scènes FR/EN/ES : 3 phrases par état, aucune promesse interdite.
  for (const lang of ['fr', 'en', 'es']) {
    for (const ageH of [2, 20, 90]) {
      const s = vivantScene({ ageH, now: new Date(2026, 11, 23, 8), lang });
      assert.strictEqual(s.phrases.length, 3, `${lang} ageH=${ageH} : 3 phrases`);
      assert.ok(s.chapterLabel.length > 10 && s.momentLabel.length > 3);
      const all = (s.phrases.join(' ') + s.chapterLabel).toLowerCase();
      for (const banned of ['en direct', 'live', 'garanti', 'guaranteed', 'garantizado', '€', '$']) {
        assert.ok(!all.includes(banned), `${lang} : « ${banned} » interdit dans le récit`);
      }
    }
  }
  // État daté : la phrase dit l'âge affiché / la date, jamais un verdict actuel.
  const dated = vivantScene({ ageH: 17, now: new Date(2026, 11, 23, 8), lang: 'fr' });
  assert.strictEqual(dated.state, 'date');
  assert.ok(dated.phrases.join(' ').includes('datée'));

  // Câblage HomeHeroV2.
  const hero = fs.readFileSync(path.join(root, 'src', 'HomeHeroV2.jsx'), 'utf8');
  assert.ok(hero.includes('from "./lib/veilleur-vivant.mjs"'), 'import lib vivant');
  assert.ok(hero.includes('"vivant") !== "0"'), 'rollback ?vivant=0');
  assert.ok(hero.includes('className="hh-vivant hh-in"'), 'bloc vivant rendu');
  assert.ok(hero.includes('aria-live="polite"'), 'phrase annoncée aux lecteurs d’écran');
  assert.ok(hero.includes('sg_vivant_tap'), 'micro-interaction mesurée');
  // Reduced-motion : le bloc vivant et ses animations sont coupés.
  const rm = hero.slice(hero.lastIndexOf('@media (prefers-reduced-motion:reduce)'));
  assert.ok(rm.includes('.hh-vivant'), 'reduced-motion couvre le vivant');
  assert.ok(rm.includes('animation:none'), 'reduced-motion coupe les animations');
  // Plancher typo lisibilité : récit ≥ 12,5 px, titre du récit ≥ 14 px.
  assert.ok(/\.hh-vivant-s\{[^}]*font-size:12\.5px/.test(hero), 'sous-texte vivant 12,5 px');
  assert.ok(/\.hh-vivant-t\{[^}]*font-size:14\.5px/.test(hero), 'phrase vivante 14,5 px');
  // Mobile : le récit remplace le sous-titre générique (hauteur du bandeau préservée).
  assert.ok(hero.includes('.hh-vivant-on .hh-sub{display:none}'), 'mobile : récit à la place du sous-titre');

  console.log('veilleur-vivant: OK');
})().catch((e) => { console.error(e); process.exit(1); });
