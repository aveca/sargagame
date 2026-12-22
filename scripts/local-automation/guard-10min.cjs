#!/usr/bin/env node
'use strict';
/**
 * guard-10min.cjs — SargaLocal-Guard10 : garde-fou toutes les 10 minutes,
 * avec rollback PRÉPARÉ ET AUTOMATISÉ si le site est réellement cassé.
 *
 * Règles de sécurité (aucune n'est optionnelle) :
 *  - « cassé » = 2 contrôles consécutifs en échec (20 min), pas un hoquet réseau ;
 *  - attribution : seul le DERNIER merge de main (≤ 6 h) est candidat au revert ;
 *  - jamais de push direct sur main : branche revert/auto-* + PR + auto-merge
 *    quand les checks passent (le chemin certifié, comme tout le reste) ;
 *  - au plus UN rollback par heure ; tout est journalisé dans
 *    %LOCALAPPDATA%\SargaAutomation\logs et l'état dans state\guard.json ;
 *  - la PR de revert reste ouverte si l'auto-merge n'est pas disponible :
 *    un humain la voit, rien n'est forcé.
 */
const https = require('https');
const fs = require('fs');
const path = require('path');
const { log, readState, writeState, acquireLock, run, REPO, ROOT } = require('./lib/state.cjs');
const { getAllRegions } = require('../../regions/index.cjs');

const TASK = 'guard-10min';
const release = acquireLock('guard', 8 * 60 * 1000);
if (!release) { log(TASK, 'skip: verrou déjà pris'); process.exit(0); }

function probe(url, timeoutMs = 15000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = https.get(url, { timeout: timeoutMs }, (res) => {
      let len = 0;
      res.on('data', (c) => (len += c.length));
      res.on('end', () => resolve({ url, ok: res.statusCode < 400 && len > 100, status: res.statusCode, ms: Date.now() - start }));
    });
    req.on('error', (e) => resolve({ url, ok: false, status: 0, error: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ url, ok: false, status: 0, error: 'TIMEOUT' }); });
  });
}

(async () => {
  try {
    const regions = getAllRegions().filter((r) => r.live !== false);
    const probes = await Promise.all(regions.map((r) => probe(`https://${r.domain}/`)));
    const down = probes.filter((p) => !p.ok);
    const st = readState('guard');
    st.at = new Date().toISOString();
    st.probes = probes.map((p) => ({ url: p.url, ok: p.ok, status: p.status, ms: p.ms, error: p.error || null }));
    st.consecutiveFail = down.length ? (st.consecutiveFail || 0) + 1 : 0;
    st.lastRollback = st.lastRollback || null;

    log(TASK, down.length ? `${down.length}/${probes.length} site(s) en échec (consécutifs: ${st.consecutiveFail})`
      : `${probes.length}/${probes.length} sites OK`);

    const reallyBroken = st.consecutiveFail >= 2;
    const rateLimited = st.lastRollback && (Date.now() - Date.parse(st.lastRollback.at)) < 60 * 60 * 1000;

    if (reallyBroken && !rateLimited) {
      // Attribution : dernier merge sur main, ≤ 6 h.
      const last = run('gh', ['pr', 'list', '--repo', 'aveca/sargagame', '--state', 'merged', '--base', 'main',
        '--limit', '1', '--json', 'number,title,mergeCommit,mergedAt']);
      let candidate = null;
      if (last.code === 0) {
        try {
          const [pr] = JSON.parse(last.stdout);
          const ageH = pr && pr.mergedAt ? (Date.now() - Date.parse(pr.mergedAt)) / 3600000 : Infinity;
          if (pr && pr.mergeCommit && ageH <= 6 && !/^revert/i.test(pr.title)) candidate = pr;
        } catch (_) {}
      }

      if (!candidate) {
        log(TASK, 'site cassé mais aucun merge récent attribuable → incident seul, pas de revert aveugle');
      } else {
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const branch = `revert/auto-${candidate.number}-${ts}`;
        const scratch = path.join(ROOT, 'rollback-worktree');
        const steps = [];
        const git = (...a) => run('git', a, { cwd: scratch, timeout: 120000 });
        try {
          if (fs.existsSync(scratch)) run('git', ['worktree', 'remove', '--force', scratch], { timeout: 120000 });
          steps.push(run('git', ['fetch', 'origin', 'main', '--quiet'], { timeout: 120000 }).code);
          steps.push(run('git', ['worktree', 'add', scratch, 'origin/main', '--detach'], { timeout: 120000 }).code);
          steps.push(git('checkout', '-b', branch).code);
          let rv = git('revert', candidate.mergeCommit.oid, '--no-edit');
          if (rv.code !== 0) { git('revert', '--abort'); rv = git('revert', '-m', '1', candidate.mergeCommit.oid, '--no-edit'); }
          if (rv.code !== 0) throw new Error(`git revert a échoué: ${(rv.stderr || rv.stdout).slice(0, 200)}`);
          const push = git('push', 'origin', 'HEAD');
          if (push.code !== 0) throw new Error(`push a échoué: ${(push.stderr || push.stdout).slice(0, 200)}`);
          const pr = run('gh', ['pr', 'create', '--repo', 'aveca/sargagame', '--base', 'main', '--head', branch,
            '--title', `revert: rollback auto #${candidate.number} (site cassé)`,
            '--body', `Rollback automatique : site injoignable 2 contrôles consécutifs (guard-10min).\n\nRevert de #${candidate.number} « ${candidate.title} ».\n\nSonde : ${down.map((d) => `${d.url} ${d.status || d.error}`).join(', ')}\n\nSi le revert n'est pas la bonne réponse, fermer cette PR et traiter l'incident à la main.`]);
          const numMatch = /(\d+)\s*$/.exec((pr.stdout || '').trim());
          if (pr.code !== 0 || !numMatch) throw new Error(`gh pr create: ${(pr.stderr || pr.stdout).slice(0, 200)}`);
          const auto = run('gh', ['pr', 'merge', numMatch[1], '--repo', 'aveca/sargagame', '--auto', '--squash']);
          st.lastRollback = { at: new Date().toISOString(), pr: Number(numMatch[1]), reverted: candidate.number, autoMerge: auto.code === 0 };
          log(TASK, `ROLLBACK PR #${numMatch[1]} (revert #${candidate.number}) auto-merge=${auto.code === 0 ? 'activé' : 'NON (PR laissée ouverte)'}`);
        } catch (e) {
          log(TASK, `rollback impossible: ${e.message}`);
        } finally {
          run('git', ['worktree', 'remove', '--force', scratch], { timeout: 120000 });
          run('git', ['worktree', 'prune'], { timeout: 60000 });
        }
      }
    } else if (reallyBroken && rateLimited) {
      log(TASK, `déjà cassé mais rollback ${st.lastRollback.pr} tenté à ${st.lastRollback.at} → rate-limit 1 h`);
    }

    writeState('guard', st);
  } finally {
    release();
  }
})().catch((e) => { log(TASK, `erreur: ${e && e.message}`); process.exitCode = 1; });
