#!/usr/bin/env node
'use strict'

/**
 * paywall-value-clarity.test.cjs — garde-fou de la mission « clarifier la
 * valeur et améliorer le CTA » sur le paywall principal (skin World, .pww-*).
 *
 * Verrouille 4 invariants, sur les SIX régions et leurs variantes
 * linguistiques (les libellés passent tous par _t(lang, fr, en, es)) :
 *
 *  1. Les avantages sont ordonnés par importance DÉCISIONNELLE :
 *     prévision pour la plage + la date choisies → aide à la décision →
 *     fonctionnalités Premium complémentaires. Aucun libellé inventé.
 *  2. PAIEMENT UNIQUE (2026-12-08) : AUCUNE offre d'abonnement ne survit
 *     dans le modal — ni mensuel 4,99 €, ni annuel 49 €, ni essai 7 jours,
 *     ni toggle Mensuel/Annuel, ni checkout `subscribe`. Les 3 passes sont
 *     présentes aux prix de pricing.js (7,99 € / 14,99 € / 24,99 €).
 *  3. La grille des passes est affichée via PassStorefront / passBaseCents
 *     (prix dérivés de pricing.js, jamais en dur) — plus d'économie annuelle
 *     calculée (saveYr supprimé avec le toggle).
 *  4. Le CTA est contextualisé (date réelle du contexte) et non générique.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const pw = fs.readFileSync(path.join(root, 'src', 'PremiumModal.jsx'), 'utf8');
const pricing = fs.readFileSync(path.join(root, 'src', 'lib', 'pricing.js'), 'utf8');

// ── 1. Ordre décisionnel des avantages ─────────────────────────────────────
const perksStart = pw.indexOf('<div className="pww-perks">');
assert.ok(perksStart >= 0, 'le bloc .pww-perks doit exister');
const perks = pw.slice(perksStart, pw.indexOf('</div>', pw.indexOf('pww-perk b', perksStart)));

const iDate = perks.indexOf('pww-perk c');   // prévision pour la date choisie
const iBrief = perks.indexOf('pww-perk a');  // brief matin = aide à la décision
const iAlert = perks.indexOf('pww-perk b');  // alerte = fonctionnalité complémentaire
assert.ok(iDate >= 0 && iBrief >= 0 && iAlert >= 0, 'les 3 avantages doivent exister');
assert.ok(iDate < iBrief, 'la prévision pour la date choisie doit être PREMIÈRE');
assert.ok(iBrief < iAlert, 'l aide à la décision doit précéder les fonctionnalités complémentaires');
// Aucun libellé inventé : les 3 textes d'origine sont conservés
assert.ok(/Samedi/.test(perks), 'libellé du week-end conservé');
assert.ok(/brief chaque matin/.test(perks), 'libellé du brief conservé');
assert.ok(/Alerte le jour/.test(perks), 'libellé de l alerte conservé');

// ── 2. Paiement unique : AUCUNE offre d'abonnement ─────────────────────────
// Prix source de vérité (pricing.js) — les 3 passes, rien d'autre.
assert.ok(/p30:\s*Object\.freeze\(\{\s*eur:\s*1499,\s*usd:\s*1699\s*\}\)/.test(pricing),
  'pricing.js : p30 = 14,99 € / $16.99');
assert.ok(/trip7:\s*Object\.freeze\(\{\s*eur:\s*799,\s*usd:\s*899\s*\}\)/.test(pricing),
  'pricing.js : trip7 = 7,99 € / $8.99');
assert.ok(/season:\s*Object\.freeze\(\{\s*eur:\s*2499,\s*usd:\s*2799\s*\}\)/.test(pricing),
  'pricing.js : season = 24,99 € / $27.99');
assert.ok(/PASS_KEYS\s*=\s*Object\.freeze\(\["p30",\s*"trip7",\s*"season"\]\)/.test(pricing),
  'pricing.js : PASS_KEYS = [p30, trip7, season]');
// Le modal ne contient plus AUCUN mécanisme d'abonnement (hors commentaires
// historiques explicites « RETIRÉ 2026-12-08 » — on les exclut du scan).
const live = pw.split('\n').filter(l => !/^\s*\/\//.test(l) && !/^\s*\*/.test(l)).join('\n');
for (const [re, what] of [
  [/PRICE_MO|PRICE_YR/, 'PRICE_MO/PRICE_YR'],
  [/REGION_PAY/, 'REGION_PAY'],
  [/LINK_MONTHLY|LINK_ANNUAL|LINK_PRO/, 'LINK_MONTHLY/ANNUAL/PRO'],
  [/hasAnnual|effectivePlan|stripeLinkFor|stripeUrlWith/, 'état plan / liens Stripe'],
  [/startCheckout/, 'startCheckout'],
  [/showPrelude|preludeVariant|_preludeDates/, 'Prelude'],
  [/payPlanRef/, 'payPlanRef'],
  [/ppSub|paypalBtnRef/, 'PayPal front'],
  [/create_subscription/, 'create_subscription'],
  [/action:"subscribe"/, 'action subscribe'],
  [/sg_plan_toggle/, 'sg_plan_toggle'],
  [/saveYr|planBtn/, 'saveYr / planBtn'],
  [/NO_TRIAL/, 'NO_TRIAL'],
  [/(?<!2)4,99|(?<!2)4\.99|49 €/, 'prix abonnement 4,99 € / 49 €'],
  [/7 jours offerts/, '« 7 jours offerts » (hors capture Barbados, qui vit dans Sargasses_PROD)'],
  [/annule en 2 clics|annulable en 2 clics/i, '« annule en 2 clics »'],
  [/Puis .* dans 7 jours/, '« Puis … dans 7 jours »'],
]) assert.ok(!re.test(live), `aucun ${what} ne doit survivre dans le code vivant`);
// Les 3 passes sont bien affichées par le storefront, aux prix pricing.js.
assert.ok(/passBaseCents\(key, cur\)/.test(pw), 'PassStorefront dérive les prix de passBaseCents');
assert.ok(/showPassStorefront/.test(pw), 'la porte showPassStorefront existe');
assert.ok(/Pass dès 7,99 € · paiement unique, sans abonnement/.test(pw),
  'le CTA skin affiche le pass dès 7,99 €, paiement unique');
// Le lien Pro discret pointe vers la page /pro/ localisée, prix réels.
assert.ok(/\/pro\/pricing\/|proLink/.test(pw), 'le lien Pro vers /pro/pricing/ existe');

// ── 3. Grille des passes via PassStorefront (plus d'économie annuelle) ────
assert.ok(!/saveYr/.test(live), 'saveYr (économie annuelle) est supprimé avec le toggle');
assert.ok(/<PassStorefront lang=\{lang\}/.test(pw), 'PassStorefront est rendu dans le modal');
assert.ok(/PASS_DAYS|PASS_KEYS/.test(pw), 'le modal importe les clés/durées des passes depuis pricing.js');

// ── 4. CTA contextualisé (action réelle, date réelle) ──────────────────────
assert.ok(/wkend&&wkend\.name\s*\n\?_t\(lang,`Vérifier \$\{wkend\.name\} pour ma plage →`/.test(pw),
  'le CTA doit être contextualisé sur la date réelle du contexte (wkend.name)');
assert.ok(!/Je veux la prévision →/.test(pw),
  'le CTA générique « Je veux la prévision » ne doit plus exister');
// Repli explicite quand la date n est pas disponible
assert.ok(/Vérifier la prévision de ma plage →/.test(pw),
  'un repli explicite doit exister quand la date du contexte est absente');
// Aucune garantie de plage sans sargasses
assert.ok(!/garanti[^<]{0,30}sans sargasse/i.test(pw), 'aucune promesse de plage sans sargasses');

// ── 5. CTA principal de la fiche plage → contexte réel ─────────────────────
const beachCtxSources = pw.match(/const _bcSrcs=\[(.*?)\]/);
assert.ok(beachCtxSources && /[\\"']beach_sheet[\\"']/.test(beachCtxSources[1]),
  'the main beach-sheet CTA must preserve the selected beach in the paywall context');

console.log('OK Test 1: avantages ordonnés par importance décisionnelle (date > décision > complémentaire)');
console.log('OK Test 2: paiement unique — aucune offre d abonnement, 3 passes aux prix pricing.js (7,99/14,99/24,99 €)');
console.log('OK Test 3: grille des passes via PassStorefront/passBaseCents, saveYr supprimé');
console.log('OK Test 4: CTA contextualisé sur la date réelle, avec repli explicite, sans promesse');
