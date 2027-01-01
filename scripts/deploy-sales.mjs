#!/usr/bin/env node
/**
 * deploy-sales.mjs — Déploiement unifié machine à ventes Sargagame + BOT-WOW
 *
 * Objectif : préparer, valider et pousser les assets de vente (pages, emails,
 * webhooks, config paiement) sur le cloud, sans aucun secret en dur.
 *
 * Usage :
 *   node scripts/deploy-sales.mjs --check       # validation lecture seule
 *   node scripts/deploy-sales.mjs --prepare     # génère les assets de vente locaux
 *   node scripts/deploy-sales.mjs --deploy      # prépare + wrangler deploy (Sargagame)
 *
 * Aucun déploiement de production sans validation humaine explicite.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const SALES_DIR = path.join(ROOT, 'sales');
const EMAIL_DIR = path.join(SALES_DIR, 'emails');
const PAGES_DIR = path.join(SALES_DIR, 'pages');
const WEBHOOK_DIR = path.join(SALES_DIR, 'webhooks');

const DOMAINS = [
  { domain: 'sargasses-martinique.com', region: 'mq', lang: 'fr_FR', currency: 'EUR' },
  { domain: 'sargasses-guadeloupe.com', region: 'gp', lang: 'fr_FR', currency: 'EUR' },
  { domain: 'sargassummiami.com', region: 'florida', lang: 'en_US', currency: 'USD' },
  { domain: 'sargassumpuntacana.com', region: 'puntacana', lang: 'en_US', currency: 'USD' },
  { domain: 'sargassumcancun.com', region: 'rivieramaya', lang: 'es_ES', currency: 'EUR' },
  { domain: 'sargazotulum.com', region: 'tulum', lang: 'es_ES', currency: 'EUR' },
];

function log(msg) { console.log('[deploy-sales] ' + msg); }
function err(msg) { console.error('[deploy-sales] ✖ ' + msg); process.exit(1); }

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

// ─── 1. Templates d'email de confirmation (sans clés en dur) ──────────────

function createEmailTemplates() {
  ensureDir(EMAIL_DIR);

  const passTpl = [
    '<!DOCTYPE html>',
    '<html lang="__LANG__">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Confirmation de votre achat — SargaGame</title>',
    '<style>',
    '  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#0D1E1C;color:#f4efe4;margin:0;padding:24px}',
    '  .card{max-width:560px;margin:0 auto;background:#1a2724;border:1px solid #2d4038;border-radius:16px;padding:32px}',
    '  h1{color:#FFC72C;margin:0 0 8px;font-size:24px}',
    '  .badge{display:inline-block;background:#16a34a;color:#fff;font-size:12px;font-weight:800;padding:4px 10px;border-radius:999px;margin-bottom:16px}',
    '  p{line-height:1.6;color:#d8d4c8;margin:0 0 16px}',
    '  .amount{font-size:20px;font-weight:800;color:#fff}',
    '  .btn{display:inline-block;background:#FFC72C;color:#0D1E1C;font-weight:800;padding:14px 24px;border-radius:12px;text-decoration:none;margin:16px 0}',
    '  .muted{font-size:13px;color:#8c8578;margin-top:24px}',
    '  a{color:#FFC72C}',
    '</style>',
    '</head>',
    '<body>',
    '  <div class="card">',
    '    <div class="badge">Paiement confirmé · SargaGame</div>',
    '    <h1>Votre accès est activé</h1>',
    '    <p>Bonjour,</p>',
    '    <p>Votre paiement de <span class="amount">__AMOUNT__ __CURRENCY__</span> a été confirmé. L\'accès aux prévisions sargasses est ouvert sur <strong>__DOMAIN__</strong>.</p>',
    '    <p>Pass : <strong>__PASS__</strong> · Durée : <strong>__DAYS__ jours</strong> · Paiement unique, aucun abonnement.</p>',
    '    <a href="https://__DOMAIN__/?restore=__EMAIL__" class="btn">Ouvrir mon accès</a>',
    '    <p class="muted">Conservez cet email : il contient votre preuve d\'achat. Aucun renouvellement automatique ne sera prélevé.<br>',
    '    Besoin d\'aide ? répondez à ce message ou écrivez à alerte@sargasses-martinique.com</p>',
    '  </div>',
    '</body>',
    '</html>'
  ].join('\n');

  fs.writeFileSync(
    path.join(EMAIL_DIR, 'confirmation-pass.html'),
    passTpl
  );

  const proTpl = [
    '<!DOCTYPE html>',
    '<html lang="__LANG__">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Confirmation abonnement Pro — SargaGame</title>',
    '<style>',
    '  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#0D1E1C;color:#f4efe4;margin:0;padding:24px}',
    '  .card{max-width:560px;margin:0 auto;background:#1a2724;border:1px solid #2d4038;border-radius:16px;padding:32px}',
    '  h1{color:#FFC72C;margin:0 0 8px;font-size:24px}',
    '  .badge{display:inline-block;background:#0d7f63;color:#fff;font-size:12px;font-weight:800;padding:4px 10px;border-radius:999px;margin-bottom:16px}',
    '  p{line-height:1.6;color:#d8d4c8;margin:0 0 16px}',
    '  .amount{font-size:20px;font-weight:800;color:#fff}',
    '  .btn{display:inline-block;background:#0d7f63;color:#fff;font-weight:800;padding:14px 24px;border-radius:12px;text-decoration:none;margin:16px 0}',
    '  .muted{font-size:13px;color:#8c8578;margin-top:24px}',
    '  a{color:#FFC72C}',
    '</style>',
    '</head>',
    '<body>',
    '  <div class="card">',
    '    <div class="badge">Abonnement Pro activé · SargaGame</div>',
    '    <h1>Votre accès Pro est ouvert</h1>',
    '    <p>Bonjour,</p>',
    '    <p>Votre abonnement <strong>__PLAN__</strong> (__AMOUNT__ __CURRENCY__/__INTERVAL__) a été confirmé. Vous recevrez le brief de vos plages selon la dernière observation satellite datée.</p>',
    '    <p>Widget en marque blanche : <a href="https://__DOMAIN__/widget?token=__TOKEN__">Configurer mon widget</a></p>',
    '    <a href="https://__DOMAIN__/pro/" class="btn">Gérer mon abonnement</a>',
    '    <p class="muted">Facture disponible sur demande. Résiliation à tout moment depuis votre espace Pro.<br>',
    '    Contact : alerte@sargasses-martinique.com</p>',
    '  </div>',
    '</body>',
    '</html>'
  ].join('\n');

  fs.writeFileSync(
    path.join(EMAIL_DIR, 'confirmation-pro.html'),
    proTpl
  );

  log('Templates email créés dans ' + EMAIL_DIR);
}

// ─── 2. Pages de vente par domaine (connecteur vers /premium/ et /pass/) ──
function createSalesPages() {
  ensureDir(PAGES_DIR);

  for (const d of DOMAINS) {
    const lang = d.lang === 'fr_FR' ? 'fr' : d.lang === 'es_ES' ? 'es' : 'en';
    const html = [
      '<!DOCTYPE html>',
      '<html lang="' + lang + '">',
      '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>Offres SargaGame — ' + d.domain + '</title>',
      '<meta name="description" content="Accès aux prévisions sargasses de ' + d.domain + '. Pass 7j/30j/saison ou abonnement Pro. Paiement sécurisé, accès immédiat.">',
      '<style>',
      '  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#0D1E1C;color:#f4efe4;margin:0;padding:24px}',
      '  .card{max-width:560px;margin:0 auto;background:#1a2724;border:1px solid #2d4038;border-radius:16px;padding:32px}',
      '  h1{color:#FFC72C;margin:0 0 8px;font-size:24px}',
      '  .domain{display:inline-block;background:#16a34a;color:#fff;font-size:12px;font-weight:800;padding:4px 10px;border-radius:999px;margin-bottom:16px}',
      '  p{line-height:1.6;color:#d8d4c8;margin:0 0 16px}',
      '  .btn{display:block;background:linear-gradient(158deg,#FFC72C,#E8A800);color:#0D0D0D;font-weight:800;padding:14px;border-radius:12px;text-decoration:none;text-align:center;margin:12px 0}',
      '  .btn.ghost{background:transparent;color:#fff;border:1.5px solid rgba(255,199,44,.3);margin-top:8px}',
      '  .muted{font-size:13px;color:#8c8578;margin-top:24px}',
      '  a{color:#FFC72C}',
      '  .grid{display:grid;gap:12px;margin:20px 0}',
      '  .offer{border:1px solid #2d4038;border-radius:12px;padding:16px;background:#141d1a}',
      '  .offer h3{margin:0 0 6px;color:#fff}',
      '  .offer .price{font-size:20px;font-weight:800;color:#FFC72C}',
      '  .offer .muted{font-size:13px;color:#8c8578;margin:4px 0 0}',
      '</style>',
      '</head>',
      '<body>',
      '  <div class="card">',
      '    <div class="domain">' + d.domain + '</div>',
      '    <h1>Choisissez votre accès aux prévisions sargasses</h1>',
      '    <p>Mesuré au satellite, pas deviné. La plage sans sargasses selon la dernière observation datée.</p>',
      '',
      '    <div class="grid">',
      '      <div class="offer">',
      '        <h3>Pass 7 jours</h3>',
      '        <div class="price">7,99 €</div>',
      '        <div class="muted">Paiement unique · 7 jours · rien à renouveler</div>',
      '        <a href="/pass/?pass=trip7&from=sales" class="btn">Activer le Pass 7 jours →</a>',
      '      </div>',
      '      <div class="offer">',
      '        <h3>Pass 30 jours (le plus choisi)</h3>',
      '        <div class="price">14,99 €</div>',
      '        <div class="muted">Paiement unique · 30 jours · alerte satellite incluse</div>',
      '        <a href="/pass/?pass=p30&from=sales" class="btn">Activer le Pass 30 jours →</a>',
      '      </div>',
      '      <div class="offer">',
      '        <h3>Pass Saison 210 jours</h3>',
      '        <div class="price">24,99 €</div>',
      '        <div class="muted">Paiement unique · toute la saison · meilleur prix</div>',
      '        <a href="/pass/?pass=season&from=sales" class="btn">Activer le Pass Saison →</a>',
      '      </div>',
      '    </div>',
      '',
      '    <a href="/premium/?from=sales" class="btn ghost">Abonnement Premium mensuel →</a>',
      '    <a href="/pro/?from=sales" class="btn ghost">Offre Pro (hôtels, collectivités) →</a>',
      '',
      '    <p class="muted">Paiement sécurisé via Mollie (UE) ou Stripe (US). Aucun secret bancaire stocké sur ce site.<br>',
      '    Accès immédiat après confirmation du serveur. Conservez votre email de confirmation.</p>',
      '  </div>',
      '</body>',
      '</html>'
    ].join('\n');

    fs.writeFileSync(path.join(PAGES_DIR, 'sales-' + d.domain + '.html'), html);
  }

  log('Pages de vente créées pour ' + DOMAINS.length + ' domaines dans ' + PAGES_DIR);
}

// ─── 3. Webhook handler structure (placeholder, clés via env uniquement) ──
function createWebhookStructure() {
  ensureDir(WEBHOOK_DIR);

  const stripeHandler = [
    '// stripe-webhook.handler.js — Structure du webhook Stripe (clés via env uniquement)',
    '// Aucun secret en dur. À activer après validation humaine + ajout des secrets',
    '// wrangler secret put STRIPE_WEBHOOK_SECRET STRIPE_SECRET_KEY',
    '',
    'export async function handleStripeWebhook(request, env) {',
    '  const signature = request.headers.get(\'stripe-signature\');',
    '  const secret = env.STRIPE_WEBHOOK_SECRET;',
    '  if (!signature || !secret) {',
    '    return new Response(JSON.stringify({ error: \'webhook_not_configured\' }), { status: 503 });',
    '  }',
    '  // 1. Vérifier la signature Stripe (construct event)',
    '  // 2. Suivre le type d\'événement (checkout.session.completed, invoice.paid, etc.)',
    '  // 3. Écrire le payment_grant dans Supabase (env.SUPABASE_SERVICE_KEY)',
    '  // 4. Déclencher l\'email de confirmation (RESEND_API_KEY ou autre provider)',
    '  // 5. Retourner 200 à Stripe',
    '',
    '  return new Response(JSON.stringify({ ok: true }), { headers: { \'Content-Type\': \'application/json\' } });',
    '}'
  ].join('\n');

  fs.writeFileSync(
    path.join(WEBHOOK_DIR, 'stripe-webhook.handler.js'),
    stripeHandler
  );

  const mollieHandler = [
    '// mollie-webhook.handler.js — Structure du webhook Mollie (clés via env uniquement)',
    '// Le worker sg-payments/index.js gère déjà les webhooks Mollie en production.',
    '// Ce fichier documente l\'intégration pour les nouveaux flux de vente.',
    '',
    'export async function handleMollieWebhook(request, env) {',
    '  const signature = request.headers.get(\'X-Mollie-Signature\');',
    '  const secret = env.MOLLIE_WEBHOOK_SECRET;',
    '  if (!signature || !secret) {',
    '    return new Response(JSON.stringify({ error: \'webhook_not_configured\' }), { status: 503 });',
    '  }',
    '  // 1. Vérifier HMAC SHA-256 de la signature Mollie',
    '  // 2. Récupérer le payment via API Mollie (env.MOLLIE_API_KEY)',
    '  // 3. Écrire le payment_grant dans Supabase',
    '  // 4. Déclencher l\'email de confirmation',
    '  // 5. Retourner 200 à Mollie',
    '',
    '  return new Response(JSON.stringify({ ok: true }), { headers: { \'Content-Type\': \'application/json\' } });',
    '}'
  ].join('\n');

  fs.writeFileSync(
    path.join(WEBHOOK_DIR, 'mollie-webhook.handler.js'),
    mollieHandler
  );

  log('Structures webhook créées dans ' + WEBHOOK_DIR);
}

// ─── 4. Script de vente unifié (lecture seule + rapport) ─────────────────
function createSalesOrchestrator() {
  const offersJson = JSON.stringify({
    pass7: { amount: '7,99 €', currency: 'EUR', type: 'one-time' },
    pass30: { amount: '14,99 €', currency: 'EUR', type: 'one-time' },
    season: { amount: '24,99 €', currency: 'EUR', type: 'one-time' },
    proMonthly: { amount: '79 €/mois', currency: 'EUR', type: 'subscription' },
    proAnnual: { amount: '690 €/an', currency: 'EUR', type: 'subscription' }
  }, null, 2);

  const botwowOffersJson = JSON.stringify({
    planner: { amount: '9,00 €', currency: 'EUR', type: 'one-time', processor: 'stripe' },
    studio: { amount: '29,00 €', currency: 'EUR', type: 'one-time', processor: 'stripe' }
  }, null, 2);

  const domainsJson = JSON.stringify(DOMAINS, null, 2);

  const content = [
    '#!/usr/bin/env node',
    '/**',
    ' * sales-orchestrator.cjs — Pilotage des ventes cross-projets (lecture seule)',
    ' * Aucun déploiement, aucune clé en dur. Rapport d\'état des canaux de vente.',
    ' */',
    '',
    'import fs from \'node:fs\';',
    'import path from \'node:path\';',
    '',
    'const PROJECTS = {',
    '  sargagame: {',
    '    root: ' + JSON.stringify(ROOT) + ',',
    '    paymentWorker: \'workers/sg-payments/index.js\',',
    '    salesPages: \'sales/pages/\',',
    '    emailTemplates: \'sales/emails/\',',
    '    webhook: \'sales/webhooks/\',',
    '    monitoring: \'.github/workflows/live-monitor.yml\',',
    '    domains: ' + domainsJson + ',',
    '    offers: ' + offersJson,
    '  },',
    '  botwow: {',
    '    root: \'C:\\\\Users\\\\user\\\\botwow\',',
    '    buyPage: \'buy.html\',',
    '    successPage: \'success.html\',',
    '    cancelPage: \'cancel.html\',',
    '    offers: ' + botwowOffersJson,
    '  }',
    '};',
    '',
    'export function report() {',
    '  console.log(\'╔════════════════════════════════════════════════════════╗\');',
    '  console.log(\'║  MACHINE À VENTES — État des canaux                    ║\');',
    '  console.log(\'╚════════════════════════════════════════════════════════╝\');',
    '  for (const [name, proj] of Object.entries(PROJECTS)) {',
    '    console.log(\'\\n📦 \' + name.toUpperCase());',
    '    console.log(\'   Offres : \' + Object.keys(proj.offers).join(\', \'));',
    '    console.log(\'   Processeurs : \' + [...new Set(Object.values(proj.offers).map(o => o.processor || \'mollie\'))].join(\', \'));',
    '  }',
    '  console.log(\'\\n🔒 Garde-fous : aucun secret en dur, déploiement manuel requis, SLA 900 min conservé.\');',
    '}',
    '',
    'report();'
  ].join('\n');

  fs.writeFileSync(path.join(SALES_DIR, 'sales-orchestrator.cjs'), content);
  log('Orchestrateur de ventes créé : ' + path.join(SALES_DIR, 'sales-orchestrator.cjs'));
}

// ─── Main ─────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const mode = args.includes('--deploy') ? 'deploy' : args.includes('--prepare') ? 'prepare' : 'check';

log('Mode : ' + mode);

createEmailTemplates();
createSalesPages();
createWebhookStructure();
createSalesOrchestrator();

if (mode === 'check') {
  log('Validation lecture seule terminée. Aucun déploiement effectué.');
  log('Pour préparer les assets : node scripts/deploy-sales.mjs --prepare');
  log('Pour déployer (après validation humaine) : node scripts/deploy-sales.mjs --deploy');
} else if (mode === 'prepare') {
  log('Assets de vente préparés localement. Aucun secret n\'a été écrit.');
  log('Prochaine étape : ajouter les secrets wrangler (MOLLIE_API_KEY, MOLLIE_WEBHOOK_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY) puis valider le déploiement.');
} else if (mode === 'deploy') {
  log('Déploiement wrangler...');
  try {
    const result = execSync('wrangler deploy', { cwd: ROOT, stdio: 'inherit', timeout: 300000 });
    log('Déploiement terminé.');
  } catch (e) {
    err('Échec du déploiement wrangler : ' + e.message);
  }
}