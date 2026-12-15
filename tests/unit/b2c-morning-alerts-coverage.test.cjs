#!/usr/bin/env node
/**
 * b2c-morning-alerts-coverage.test.cjs — verrou de COUVERTURE du briefing B2C.
 *
 * Défauts prouvés dans scripts/automation/send-b2c-morning-alerts.cjs :
 *   1. la lecture `b2c_alerts` était UNE requête sans Range : PostgREST plafonne
 *      la réponse (max-rows, 1000 par défaut sur Supabase) ⇒ au-delà, les
 *      abonnés ne sont jamais lus (perte silencieuse, aucun log) ;
 *   2. le plafond d'envoi (MAX_EMAILS=80) coupait toujours la MÊME tête de
 *      liste : le job ne tourne qu'une fois par jour et la déduplication
 *      est par jour d'observation ⇒ au-delà de 80 abonnés éligibles, les
 *      suivants ne recevaient JAMAIS le briefing.
 *
 * La correction : lire TOUTES les pages (Range) et faire tourner le point de
 * départ par jour (`rotationStart`). Mutation : une seule page / départ fixe 0
 * fait échouer les assertions ci-dessous.
 */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  fetchAllActiveAlerts,
  rotationStart,
  rotateRows,
} = require(path.join(__dirname, '..', '..', 'scripts', 'automation', 'send-b2c-morning-alerts.cjs'));

let assertions = 0;
const ok = (cond, label) => {
  assertions++;
  assert.ok(cond, label);
  console.log(`OK  ${label}`);
};

(async () => {
  // ── 1. Pagination : 2 pages pleines + une queue partielle ─────────────────
  {
    const pages = [
      Array.from({ length: 1000 }, (_, i) => ({ id: `a${i}` })),
      Array.from({ length: 1000 }, (_, i) => ({ id: `b${i}` })),
      [{ id: 'c0' }, { id: 'c1' }, { id: 'c2' }],
    ];
    const calls = [];
    const fake = async (pathname, options = {}) => {
      calls.push(options.headers && options.headers.Range);
      const page = pages[calls.length - 1] || [];
      return { ok: true, status: 200, data: page, text: '' };
    };
    const r = await fetchAllActiveAlerts(fake);
    ok(r.ok === true, 'lecture complète : statut OK');
    ok(r.rows.length === 2003, `lecture complète : 2003 abonnés lus (reçu ${r.rows.length})`);
    ok(calls.length === 4, `4 requêtes (3 pages + page vide de fin), reçu ${calls.length}`);
    ok(calls[0] === '0-999' && calls[1] === '1000-1999' && calls[2] === '2000-2999',
      'les Range avancent exactement après la dernière ligne reçue');
  }

  // ── 2. max-rows serveur plus petit que la page demandée ───────────────────
  // PostgREST peut plafonner CHAQUE réponse (ex. 500) : le curseur doit
  // avancer du nombre réellement reçu, jamais de la taille demandée, sinon
  // des lignes sont sautées.
  {
    const total = 1207;
    const serverCap = 500;
    const all = Array.from({ length: total }, (_, i) => ({ id: `r${i}` }));
    const calls = [];
    const fake = async (pathname, options = {}) => {
      const range = String(options.headers.Range);
      calls.push(range);
      const [start, end] = range.split('-').map(Number);
      const rows = all.slice(start, Math.min(end + 1, start + serverCap));
      return { ok: true, status: 200, data: rows, text: '' };
    };
    const r = await fetchAllActiveAlerts(fake);
    ok(r.ok === true && r.rows.length === total, `max-rows 500 : ${total} lignes lues sans trou (reçu ${r.rows.length})`);
    ok(r.rows[0].id === 'r0' && r.rows[total - 1].id === `r${total - 1}`, 'première et dernière lignes présentes');
    ok(new Set(r.rows.map((x) => x.id)).size === total, 'aucun doublon');
  }

  // ── 3. Échec HTTP en cours de pagination = échec explicite ────────────────
  {
    const fake = async (pathname, options = {}) => {
      const from = Number(String(options.headers.Range).split('-')[0]);
      if (from === 0) return { ok: true, status: 200, data: [{ id: 'x0' }], text: '' };
      return { ok: false, status: 503, data: null, text: 'unavailable' };
    };
    const r = await fetchAllActiveAlerts(fake, 1);
    ok(r.ok === false, 'page en erreur ⇒ échec explicite (jamais une liste partielle présentée comme complète)');
  }

  // ── 4. Rotation quotidienne : tout le monde finit par passer ─────────────
  {
    const rows = Array.from({ length: 100 }, (_, i) => i);
    const cap = 80;
    const seen = new Set();
    for (let day = 0; day < 5; day++) {
      const start = rotationStart(rows.length, cap, day);
      for (const r of rotateRows(rows, start).slice(0, cap)) seen.add(r);
    }
    ok(seen.size === 100, `5 jours × 80 envois couvrent les 100 abonnés (couvert ${seen.size})`);
    ok(rotationStart(100, 80, 0) === 0 && rotationStart(100, 80, 1) === 80 && rotationStart(100, 80, 2) === 60,
      'départ = (jour × plafond) modulo total');
    ok(rotationStart(0, 80, 3) === 0, 'aucun abonné ⇒ départ 0 (pas de division par zéro)');
    const rotated = rotateRows([1, 2, 3, 4], 1);
    ok(JSON.stringify(rotated) === JSON.stringify([2, 3, 4, 1]), 'rotation circulaire stable, ordre préservé');
  }

  console.log(`\nB2C_MORNING_ALERTS_COVERAGE PASS (${assertions} assertions)`);
})().catch((e) => {
  console.error('FAIL', e && e.message);
  process.exit(1);
});
