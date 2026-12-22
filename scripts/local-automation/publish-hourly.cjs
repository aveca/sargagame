#!/usr/bin/env node
'use strict';
/**
 * publish-hourly.cjs — SargaLocal-PublishHourly : levier fraîcheur des données.
 *
 * Ne duplique JAMAIS le pipeline (daily-copernicus.yml est le chemin certifié,
 * 4 runs/jour) : chaque heure, lit le payload LIVE de chaque région, évalue la
 * cadence de publication (scripts/lib/publication-cadence.cjs) et, si une
 * publication quotidienne est réellement en retard ET qu'aucun run n'est en
 * cours/file, DISPATCHE daily-copernicus.yml. Un seul pipeline, une seule
 * source de vérité.
 *
 * Ne touche ni aux prix, ni au paiement, ni aux secrets. Lecture seule des
 * payloads publics + dispatch du workflow déjà existant.
 */
const https = require('https');
const { log, readState, writeState, acquireLock, run } = require('./lib/state.cjs');
const { getAllRegions } = require('../../regions/index.cjs');
const { evaluatePublicationCadence } = require('../lib/publication-cadence.cjs');

const TASK = 'publish-hourly';
const release = acquireLock('publish', 50 * 60 * 1000);
if (!release) { log(TASK, 'skip: verrou déjà pris'); process.exit(0); }

function getJson(url, timeoutMs = 15000) {
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try { resolve({ ok: res.statusCode >= 200 && res.statusCode < 400, data: JSON.parse(body) }); }
        catch (_) { resolve({ ok: false, data: null }); }
      });
    });
    req.on('error', () => resolve({ ok: false, data: null }));
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, data: null }); });
  });
}

(async () => {
  try {
    const regions = getAllRegions().filter((r) => r.live !== false);
    const results = [];
    for (const r of regions) {
      const { ok, data } = await getJson(`https://${r.domain}/api/copernicus/sargassum.json`);
      const ts = ok && data ? (data.erddapTimestamp || data.updatedAt) : null;
      const cadence = ts ? evaluatePublicationCadence(ts) : { status: 'UNKNOWN', reason: 'unreachable-or-missing-timestamp' };
      results.push({ region: r.id, domain: r.domain, timestamp: ts, status: cadence.status, reason: cadence.reason || null });
    }
    const overdue = results.filter((r) => r.status === 'PUBLICATION_OVERDUE');

    // Un run déjà en cours/file ? On ne double jamais.
    let runBusy = false;
    const runs = run('gh', ['run', 'list', '--repo', 'aveca/sargagame', '--workflow', 'daily-copernicus.yml',
      '--limit', '1', '--json', 'status,conclusion']);
    if (runs.code === 0) {
      try {
        const [last] = JSON.parse(runs.stdout);
        runBusy = last && ['queued', 'in_progress', 'waiting', 'pending', 'requested'].includes(last.status);
      } catch (_) {}
    }
    // Une publication déjà en attente de merge (branche data/* ou PR ouverte) ? On ne double jamais.
    let dataPrOpen = false;
    const prs = run('gh', ['pr', 'list', '--repo', 'aveca/sargagame', '--state', 'open', '--json', 'headRefName,title', '--limit', '60']);
    if (prs.code === 0) {
      try {
        const list = JSON.parse(prs.stdout);
        dataPrOpen = list.some((p) => String(p.headRefName || '').startsWith('data/') || /copernicus|publication/i.test(String(p.title || '')));
      } catch (_) {}
    }

    let action = 'none';
    if (overdue.length && !runBusy && !dataPrOpen) {
      const d = run('gh', ['workflow', 'run', 'daily-copernicus.yml', '--repo', 'aveca/sargagame', '--ref', 'main']);
      action = d.code === 0 ? 'dispatched daily-copernicus.yml' : `dispatch FAILED: ${(d.stderr || d.stdout).slice(0, 160)}`;
    } else if (overdue.length) {
      action = `overdue mais ${runBusy ? 'run en cours' : 'PR data déjà ouverte'} → pas de doublon`;
    }

    writeState('publish', { at: new Date().toISOString(), regions: results, action });
    for (const r of results) log(TASK, `${r.region} ${r.domain}: ${r.status}${r.reason ? ` (${r.reason})` : ''} ts=${r.timestamp || 'n/a'}`);
    log(TASK, `action: ${action}`);
  } finally {
    release();
  }
})().catch((e) => { log(TASK, `erreur: ${e && e.message}`); process.exitCode = 1; });
