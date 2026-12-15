// tests/unit/mollie-error-log-pii.test.cjs
// Mission SARG-MOLLIE-ERROR-LOG-20261213-01 (money-path, diagnostic seul).
//
// Le catch de `handleMollie` (workers/sg-payments/index.js) journalise UNE
// ligne de diagnostic quand une action Mollie leve : action, statut HTTP
// renvoye, statut Mollie, code Mollie, message. Ce verrou echoue si :
//   - la ligne disparait ou perd un de ses champs ;
//   - une cle/secret y apparait ;
//   - un email present dans le message d'erreur fuit en clair dans le log ;
//   - la reponse renvoyee au client change (le log est le SEUL ajout).
// Aucune API reelle n'est appelee : le fetch du harness est intercepte.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createEnv, installFetch, jsonResponse } = require('./mollie-worker-harness.cjs');

const ROOT = path.join(__dirname, '..', '..');
const WORKER_PATH = path.join(ROOT, 'workers', 'sg-payments', 'index.js');

let n = 0;
const check = (cond, msg) => { n++; assert.ok(cond, msg); };

async function main() {
  // ── 1. Contrat de source : une seule ligne, champs attendus, redaction ──
  const src = fs.readFileSync(WORKER_PATH, 'utf8');
  const logLines = src.split('\n').filter((l) => l.includes('[sg] mollie ') && l.includes('mollie=${e?.status'));
  check(logLines.length === 1, 'exactement une ligne de log [sg] mollie <action> error dans handleMollie');
  const logLine = logLines[0] || '';
  for (const field of [
    '${action}',
    'status=${status}',
    'mollie=${e?.status || "-"}',
    'code=${e?.mollieCode || "-"}',
    'msg=${'
  ]) {
    check(logLine.includes(field), 'la ligne de log porte ' + field);
  }
  check(/msg=\$\{msg\.replace\(/.test(logLine), 'msg est redige avant affichage (aucun email brut)');
  check(!/apiKey|MOLLIE_API_KEY|SUPABASE_SERVICE_KEY|Authorization|MOLLIE_WEBHOOK_SECRET/.test(logLine), 'la ligne de log ne porte aucune cle ni secret');

  // ── 2. Comportement : le catch reel emet le log attendu ──
  const { env } = createEnv();
  const net = installFetch(() => jsonResponse({}));
  const logs = [];
  const originalLog = console.log;
  console.log = (...args) => { logs.push(args.map(String).join(' ')); };
  try {
    const { default: worker } = await import(pathToFileURL(WORKER_PATH).href);
    const post = (payload) => worker.fetch(new Request('https://worker.test/api/mollie', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }), env, { waitUntil() {} });

    // a) Erreur sans PII : format complet, valeurs « - » quand Mollie n'a rien fourni.
    const r1 = await post({ action: 'applepay_session' });
    check(r1.status === 500, 'une erreur non-prix reste un 500');
    const l1 = logs.find((l) => l.startsWith('[sg] mollie applepay_session error '));
    check(!!l1, 'le catch emet [sg] mollie <action> error ...');
    check(l1.includes('status=500'), 'statut HTTP loggue');
    check(l1.includes('mollie=-'), 'statut Mollie absent loggue « - »');
    check(l1.includes('code=-'), 'code Mollie absent loggue « - »');
    check(l1.includes('msg=validationUrl requis'), 'message d\'erreur loggue');
    check(!l1.includes(env.MOLLIE_API_KEY) && !l1.includes(env.SUPABASE_SERVICE_KEY), 'aucune cle dans le log');

    // b) Erreur dont le message contient un email : redige dans le log.
    const EMAIL = 'voyageur.test@example.com';
    const r2 = await post({ action: 'create_subscription', plan: EMAIL });
    check(r2.status === 500, 'plan inconnu reste un 500 (comportement inchange)');
    const r2body = await r2.json();
    check(r2body.error === 'Plan inconnu: ' + EMAIL, 'la reponse client est inchangee : le log seul est redige');
    const l2 = logs.find((l) => l.startsWith('[sg] mollie create_subscription error '));
    check(!!l2, 'le catch emet le log pour create_subscription');
    check(!l2.includes(EMAIL), 'l\'email n\'apparait JAMAIS en clair dans le log');
    check(l2.includes('[redacted-email]'), 'l\'email est remplace par [redacted-email]');
    check(!l2.includes(env.MOLLIE_API_KEY) && !l2.includes(env.SUPABASE_SERVICE_KEY), 'aucune cle dans le log redige');
  } finally {
    console.log = originalLog;
    net.restore();
  }

  console.log(`MOLLIE_ERROR_LOG_PII_TESTS PASS (${n} assertions)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
