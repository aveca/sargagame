#!/usr/bin/env node
/**
 * sales-orchestrator.cjs — Pilotage des ventes cross-projets (lecture seule)
 * Aucun déploiement, aucune clé en dur. Rapport d'état des canaux de vente.
 */

import fs from 'node:fs';
import path from 'node:path';

const PROJECTS = {
  sargagame: {
    root: "C:\\Users\\user\\.factory-worktrees\\mission-sarga-banniere-premium-20261216221001",
    paymentWorker: 'workers/sg-payments/index.js',
    salesPages: 'sales/pages/',
    emailTemplates: 'sales/emails/',
    webhook: 'sales/webhooks/',
    monitoring: '.github/workflows/live-monitor.yml',
    domains: [
  {
    "domain": "sargasses-martinique.com",
    "region": "mq",
    "lang": "fr_FR",
    "currency": "EUR"
  },
  {
    "domain": "sargasses-guadeloupe.com",
    "region": "gp",
    "lang": "fr_FR",
    "currency": "EUR"
  },
  {
    "domain": "sargassummiami.com",
    "region": "florida",
    "lang": "en_US",
    "currency": "USD"
  },
  {
    "domain": "sargassumpuntacana.com",
    "region": "puntacana",
    "lang": "en_US",
    "currency": "USD"
  },
  {
    "domain": "sargassumcancun.com",
    "region": "rivieramaya",
    "lang": "es_ES",
    "currency": "EUR"
  },
  {
    "domain": "sargazotulum.com",
    "region": "tulum",
    "lang": "es_ES",
    "currency": "EUR"
  }
],
    offers: {
  "pass7": {
    "amount": "7,99 €",
    "currency": "EUR",
    "type": "one-time"
  },
  "pass30": {
    "amount": "14,99 €",
    "currency": "EUR",
    "type": "one-time"
  },
  "season": {
    "amount": "24,99 €",
    "currency": "EUR",
    "type": "one-time"
  },
  "proMonthly": {
    "amount": "79 €/mois",
    "currency": "EUR",
    "type": "subscription"
  },
  "proAnnual": {
    "amount": "690 €/an",
    "currency": "EUR",
    "type": "subscription"
  }
}
  },
  botwow: {
    root: 'C:\\Users\\user\\botwow',
    buyPage: 'buy.html',
    successPage: 'success.html',
    cancelPage: 'cancel.html',
    offers: {
  "planner": {
    "amount": "9,00 €",
    "currency": "EUR",
    "type": "one-time",
    "processor": "stripe"
  },
  "studio": {
    "amount": "29,00 €",
    "currency": "EUR",
    "type": "one-time",
    "processor": "stripe"
  }
}
  }
};

export function report() {
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║  MACHINE À VENTES — État des canaux                    ║');
  console.log('╚════════════════════════════════════════════════════════╝');
  for (const [name, proj] of Object.entries(PROJECTS)) {
    console.log('\n📦 ' + name.toUpperCase());
    console.log('   Offres : ' + Object.keys(proj.offers).join(', '));
    console.log('   Processeurs : ' + [...new Set(Object.values(proj.offers).map(o => o.processor || 'mollie'))].join(', '));
  }
  console.log('\n🔒 Garde-fous : aucun secret en dur, déploiement manuel requis, SLA 900 min conservé.');
}

report();