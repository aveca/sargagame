#!/usr/bin/env node
'use strict';
/**
 * s1-fr-fiche-honnete-hero-i18n.test.cjs — cycle S1 (plan CEO 2026-12-20).
 *
 * 1. Fiches FR statiques : même prédicat de publication que EN/ES
 *    (getPublishableBeachDecision). Observation non fraîche → verdict
 *    suspendu/daté, aucun LIVE, aucun score, aucune prévision présentée
 *    comme actuelle, badge SVG absent. Observation fraîche → verdict
 *    actuel inchangé, badge = heure d'observation (jamais updatedAt).
 * 2. HomeHeroV2 : puce de statut, « daté »/« score daté » et titres de
 *    rails localisés FR/EN/ES (plus de FR en dur sur EN/ES).
 * 3. Lien Offres du hero : contraste ≥ 4,5:1 sur fond papier.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');

const { buildFrBeachHeroVerdict } = require(path.join(ROOT, 'scripts/lib/fr-beach-hero-verdict.cjs'));
const { buildHeroSvg } = require(path.join(ROOT, 'scripts/lib/scene-svg.cjs'));

let n = 0;
function test(name, fn) {
  n++;
  try { fn(); console.log(`  ✓ ${name}`); }
  catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
}

const NOW = Date.parse('2026-12-20T07:00:00Z');
const beach = { id: 'mq001', name: 'Plage des Salines', commune: 'Sainte-Anne', island: 'mq', slug: 'plage-des-salines', status: 'moderate', afai: 0.42 };
const level = { status: 'clean', score: 73, afai: 0.05 };
const forecastLine = 'dim. Propre · lun. Propre';
// Cas prouvé live 2026-12-20 : observation 19 déc. 12:00 UTC (~19 h),
// republication updatedAt 20 déc. 01:46 UTC → l'ancien hero affichait
// « LIVE 01:46 UTC · Propre · 73/100 » + prévision 7 j.
const staleData = { source: 'erddap-live', erddapTimestamp: '2026-12-19T12:00:00Z', updatedAt: '2026-12-20T01:46:20Z', stale: false };
const freshData = { source: 'erddap-live', erddapTimestamp: '2026-12-20T05:00:00Z', updatedAt: '2026-12-20T06:46:20Z', stale: false };

test('fiche FR non fraîche (~19 h) : verdict suspendu daté, ni LIVE ni score ni prévision actuelle', () => {
  const v = buildFrBeachHeroVerdict({ beach, data: staleData, level, forecastLine, now: NOW });
  assert.equal(v.available, false);
  assert.match(v.verdictHtml, /Verdict suspendu/);
  assert.match(v.verdictHtml, /19 décembre 2026 à 12:00 UTC/);
  assert.doesNotMatch(v.verdictHtml, /LIVE/);
  assert.doesNotMatch(v.verdictHtml, /73\/100/);
  assert.doesNotMatch(v.verdictHtml, /Prévision 7 j/);
  assert.doesNotMatch(v.verdictHtml, /Sargasses aujourd'hui/);
  assert.equal(v.svgLv.status, null);
  assert.equal(v.svgData.updatedAt, null);
  const svg = buildHeroSvg(beach, v.svgLv, v.svgData, { label: v.svgLabel });
  assert.doesNotMatch(svg, /LIVE|OBSERVATION/);
  assert.doesNotMatch(svg, /01:46/);
});

test('fiche FR fraîche (2 h) : verdict actuel inchangé, badge = heure d’observation', () => {
  const v = buildFrBeachHeroVerdict({ beach, data: freshData, level, forecastLine, now: NOW });
  assert.equal(v.available, true);
  assert.match(v.verdictHtml, /Sargasses aujourd'hui : Propre/);
  assert.match(v.verdictHtml, /73\/100/);
  // Score daté en toutes lettres, comme les fiches EN/ES (pas que l'heure SVG).
  assert.match(v.verdictHtml, /Observation satellite : 20 décembre 2026 à 05:00 UTC/);
  assert.match(v.verdictHtml, /Prévision 7 j — dim\. Propre/);
  assert.match(v.verdictHtml, /LIVE · satellite 05:00 UTC/);
  const svg = buildHeroSvg(beach, v.svgLv, v.svgData, { label: v.svgLabel });
  assert.match(svg, /OBSERVATION 05:00 UTC/);
  assert.doesNotMatch(svg, /06:46/); // jamais l'heure de republication
});

test('fiche FR fraîche sans statut live valide : pas de verdict plage par plage, pas « suspendu »', () => {
  // QA cohérence 2026-12-21 : observation du jour fraîche affichée sur la
  // fiche, mais 115 fiches MQ/GP disaient « verdict suspendu … tant qu'une
  // observation récente n'est pas disponible » — la raison réelle est le
  // périmètre surveillé, pas un retard satellite (distinction EN/ES).
  const v = buildFrBeachHeroVerdict({ beach, data: freshData, level: null, forecastLine, now: NOW });
  assert.equal(v.available, false);
  assert.equal(v.unavailableReason, 'no-beach-status');
  assert.match(v.verdictHtml, /Pas de verdict plage par plage pour cette plage/);
  assert.match(v.verdictHtml, /dernière observation satellite régionale : 20 décembre 2026 à 05:00 UTC/);
  assert.match(v.verdictHtml, /périmètre surveillé plage par plage/);
  assert.doesNotMatch(v.verdictHtml, /Verdict suspendu/);
  assert.doesNotMatch(v.verdictHtml, /tant qu'une observation récente n'est pas disponible/);
  assert.doesNotMatch(v.verdictHtml, /Propre ·|73\/100|LIVE/);
});

test('fiche FR non fraîche : raison stale-observation, wording suspendu conservé', () => {
  const v = buildFrBeachHeroVerdict({ beach, data: staleData, level: null, forecastLine, now: NOW });
  assert.equal(v.available, false);
  assert.equal(v.unavailableReason, 'stale-observation');
  assert.match(v.verdictHtml, /Verdict suspendu/);
});

test('vite.config.js : le hero fiche FR passe par la décision datée, desc/JSON-LD sans « temps réel » émis', () => {
  const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
  assert.match(vite, /buildFrBeachHeroVerdict\(\{ beach: b, data: _heroLive, level: heroLevelLive\(b\)/);
  assert.match(vite, /buildHeroSvg\(b, _decision\.svgLv, _decision\.svgData, \{ label: _decision\.svgLabel \}\)/);
  assert.doesNotMatch(vite, /buildHeroSvg\(b, _lv, \{ updatedAt: _heroLive\.updatedAt \}/);
  assert.doesNotMatch(vite, /État en temps réel et prévisions/);
  assert.doesNotMatch(vite, /état en temps réel<\/h1>/);
  assert.match(vite, /_heroLive\.source = _lj\.source/);
  // Meta/FAQ/Conditions : même distinction périmètre vs retard satellite.
  assert.ok((vite.match(/unavailableReason === 'no-beach-status'/g) || []).length >= 3);
  assert.match(vite, /pas de verdict plage par plage pour cette plage/);
});

test('HomeHeroV2 : statusChip localisé FR/EN/ES, aucun appel sans langue', () => {
  const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8');
  for (const word of ['"Propre"', '"Modéré"', '"À éviter"', '"Clean"', '"Moderate"', '"Avoid"', '"Limpia"', '"Moderada"', '"Evitar"']) {
    assert.ok(hero.includes(word), `mot de statut manquant : ${word}`);
  }
  assert.doesNotMatch(hero, /statusChip\((?:b|best)\.status\)/);
  assert.match(hero, /statusChip\(b\.status, lang\)/);
  assert.match(hero, /statusChip\(best\.status, l\)/);
  // « daté » / « score daté » ne sont plus en dur dans le rendu des cartes.
  assert.doesNotMatch(hero, /\? " · daté"/);
  assert.doesNotMatch(hero, /\? "score daté "/);
  assert.match(hero, /datedScore: "dated score"/);
  assert.match(hero, /datedScore: "puntaje fechado"/);
});

test('HomeHeroV2 : titres de rails localisés, plus de FR en dur dans le rendu', () => {
  const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8');
  for (const key of ['railFollowed', 'railCleanestToday', 'railCleanestLast', 'railAvoidToday', 'railAvoidLast']) {
    assert.equal((hero.match(new RegExp(`${key}:`, 'g')) || []).length, 3, `${key} doit exister en FR/EN/ES`);
    assert.ok(hero.includes(`t.${key}`), `${key} doit être rendu via t.`);
  }
  assert.doesNotMatch(hero, />\s*Vos plages suivies/);
  assert.doesNotMatch(hero, /Les plus propres aujourd'hui<\/>/);
  assert.match(hero, /decisionAvailable \? t\.railAvoidToday/);
});

test('HomeHeroV2 : lien Offres lisible sur papier (contraste ≥ 4,5:1)', () => {
  const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8');
  assert.doesNotMatch(hero, /rgba\(255,255,255,\.38\)/);
  const ink = (/const INK = "(#[0-9a-f]{6})"/i.exec(hero) || [])[1];
  const paper = (/const PAPER = "(#[0-9a-f]{6})"/i.exec(hero) || [])[1];
  assert.match(hero, /className="hh-offres" style=\{\{color:INK,/);
  const rgb = h => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const lum = c => c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (lum(rgb(paper)) + 0.05) / (lum(rgb(ink)) + 0.05);
  assert.ok(ratio >= 4.5, `Offres INK sur PAPER = ${ratio.toFixed(2)}:1 < 4,5:1`);
});

console.log(`S1_FR_FICHE_HONNETE_HERO_I18N_TESTS ${process.exitCode ? 'FAIL' : 'PASS'} (${n} cas)`);
