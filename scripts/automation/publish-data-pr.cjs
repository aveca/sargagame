#!/usr/bin/env node
/**
 * publish-data-pr.cjs — publie les payloads Copernicus générés par une PR vers
 * `main` (branche PROTÉGÉE, 4 checks requis) au lieu d'un `git push` direct.
 *
 * POURQUOI CE SCRIPT EXISTE (cause racine prouvée sur #1777) :
 *   `git push origin HEAD:main` depuis data-refresh.yml / daily-copernicus.yml
 *   est rejeté par GitHub : `GH006: Protected branch update failed` /
 *   `4 of 4 required status checks are expected`. Le fetch ERDDAP et le gate
 *   d'intégrité réussissent ; seul le push est refusé. Contourner la protection
 *   est interdit : le chemin canonique est PR + checks sur le SHA exact + merge.
 *
 * CE QUE FAIT CE SCRIPT :
 *   1. vérifie que la branche est bien une branche de données (jamais `main`) ;
 *   2. ouvre (ou réutilise) une PR vers `main` ;
 *   3. dispatch ci-tests.yml, perf-budget.yml et e2e-funnel.yml sur cette branche
 *      (un push fait avec GITHUB_TOKEN ne déclenche AUCUN `pull_request`) ;
 *   4. attend les 4 checks requis (test-frontend, perf, lighthouse-report,
 *      e2e-funnel) sur le SHA de tête exact ;
 *   5. merge la PR SEULEMENT si les 4 checks sont verts sur ce SHA exact ;
 *   6. vérifie que `main` pointe sur le SHA fusionné.
 *
 * CE QUE CE SCRIPT NE FAIT PAS :
 *   - il ne pousse JAMAIS sur `main` ;
 *   - il ne contourne jamais la protection de branche ;
 *   - il ne déclenche AUCUN déploiement : le dispatch production reste une
 *     étape séparée du workflow, conditionnée à `merged == 'true'` ;
 *   - il ne modifie ni SLA ni seuil.
 *
 * Usage (dans un workflow) :
 *   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo DATA_BRANCH=data/copernicus-<run>
 *   EXPECTED_SHA=<sha du commit poussé> node scripts/automation/publish-data-pr.cjs
 *
 * Sorties GITHUB_OUTPUT : pr_number, pr_url, merged, merge_sha, main_sha.
 */
'use strict';

const https = require('https');
const {
  REQUIRED_CHECKS,
  REQUIRED_WORKFLOWS,
  validateDataBranch,
  validatePublishBranch,
  selectPendingApprovalRuns,
  evaluateRequiredChecks,
  decideMerge,
  decideAgainstLive,
  decideEarlyPublication,
  decideDeploy,
} = require('../lib/data-publication-pr.cjs');

const API = 'https://api.github.com';

// Un seul workflow par famille de checks : dispatch de repli seulement si la PR
// n'a déclenché aucun run pour ce workflow.
const WORKFLOWS = REQUIRED_WORKFLOWS;

function env(name, fallback) {
  const v = process.env[name];
  return v && String(v).trim() ? String(v).trim() : fallback;
}

function note(line) {
  console.log(line);
  const summary = env('GITHUB_STEP_SUMMARY');
  if (!summary) return;
  try {
    require('fs').appendFileSync(summary, line + '\n');
  } catch (_) { /* le résumé est un confort, jamais un point de blocage */ }
}

function output(key, value) {
  const file = env('GITHUB_OUTPUT');
  if (!file) return;
  require('fs').appendFileSync(file, `${key}=${value}\n`);
}

function sleep(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch (_) {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* attente active de secours */ }
  }
}

/** erddapTimestamp du payload candidat (fichier local du checkout). */
function readLocalErddapTimestamp() {
  try {
    const payload = JSON.parse(require('fs').readFileSync('public/api/copernicus/sargassum.json', 'utf8'));
    return typeof payload.erddapTimestamp === 'string' ? payload.erddapTimestamp : null;
  } catch (_) {
    return null;
  }
}

/** erddapTimestamp actuellement servi sur main (lu par l'API, pas deviné). */
async function readMainErddapTimestamp(repo, token, ref) {
  const r = await request('GET', `/repos/${repo}/contents/public/api/copernicus/sargassum.json?ref=${encodeURIComponent(ref)}`, token);
  const j = JSON.parse(r.text);
  if (!j || typeof j.content !== 'string') return null;
  const payload = JSON.parse(Buffer.from(j.content, j.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8'));
  return typeof payload.erddapTimestamp === 'string' ? payload.erddapTimestamp : null;
}

/**
 * Approuve les runs `pull_request` en attente sur le SHA de la PR et renvoie
 * l'ensemble des workflows qui ont un run sur ce SHA (pour ne pas les
 * dispatcher en double). L'approbation est indispensable : les runs en attente
 * maintiennent les 4 contextes requis en « expected » et bloquent le merge.
 */
async function approvePendingPullRequestRuns(repo, token, headSha, note) {
  const runsPath = `/repos/${repo}/actions/runs?head_sha=${headSha}&event=pull_request&per_page=100`;
  const seenWorkflows = new Set();
  const approved = new Set();
  const deadline = Date.now() + 60 * 1000;
  for (;;) {
    const r = await request('GET', runsPath, token);
    const j = JSON.parse(r.text);
    const runs = Array.isArray(j.workflow_runs) ? j.workflow_runs : [];
    for (const run of runs) seenWorkflows.add(String(run.path || '').split('/').pop());
    for (const run of selectPendingApprovalRuns(runs, headSha)) {
      if (approved.has(run.id)) continue;
      await request('POST', `/repos/${repo}/actions/runs/${run.id}/approve`, token);
      approved.add(run.id);
      note(`run pull_request en attente approuvé : ${run.path}#${run.id}`);
    }
    const allSeen = REQUIRED_WORKFLOWS.every((wf) => seenWorkflows.has(wf.file));
    if (allSeen || Date.now() > deadline) break;
    sleep(3000);
  }
  return seenWorkflows;
}

function request(method, path, token, body) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'sargagame-data-publication',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: 'Bearer ' + token,
    };
    if (data) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = data.length;
    }
    const req = https.request(API + path, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ status: res.statusCode, text });
        } else {
          reject(new Error(`HTTP ${res.statusCode} ${method} ${path} :: ${text.slice(0, 500)}`));
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  const repo = env('GITHUB_REPOSITORY');
  const token = env('GITHUB_TOKEN');
  const dataBranch = env('DATA_BRANCH');
  const baseBranch = env('BASE_BRANCH', 'main');
  const expectedSha = env('EXPECTED_SHA');
  const timeoutMs = Number(env('CHECK_TIMEOUT_MS', String(45 * 60 * 1000)));
  const pollMs = Number(env('CHECK_POLL_MS', '20000'));

  if (!repo) { console.error('GITHUB_REPOSITORY absent : dépôt inconnu (refus).'); process.exit(1); }
  if (!token) { console.error('GITHUB_TOKEN absent : PR/dispatch impossibles (refus).'); process.exit(1); }

  // Branche de données Copernicus par défaut ; certains workflows
  // d'automatisation (hebdomadaires) publient leurs commits via le même
  // chemin PR protégée avec un préfixe dédié explicite (jamais `main`).
  let branchCheck = validateDataBranch(dataBranch);
  if (!branchCheck.ok) {
    const prefixes = env('PUBLISH_BRANCH_PREFIXES', '');
    if (prefixes) branchCheck = validatePublishBranch(dataBranch, prefixes);
  }
  if (!branchCheck.ok) { console.error(branchCheck.reason); process.exit(1); }
  if (baseBranch !== 'main') { console.error(`BASE_BRANCH "${baseBranch}" refusée : seul main est déployable.`); process.exit(1); }

  // 1. La branche existe-t-elle, et porte-t-elle bien le commit attendu ?
  const refRes = await request('GET', `/repos/${repo}/git/ref/heads/${encodeURIComponent(dataBranch)}`, token);
  const branchSha = JSON.parse(refRes.text).object.sha;
  if (expectedSha && branchSha !== expectedSha) {
    console.error(`La branche ${dataBranch} pointe sur ${branchSha}, attendu ${expectedSha} (refus).`);
    process.exit(1);
  }
  note(`Branche de données : ${dataBranch} @ ${branchSha.slice(0, 8)}`);

  // 1b. Garde anti-republication anticipée : si main porte déjà cette
  // observation (cas mesuré dominant : 53/60 PR de données fermées non
  // fusionnées du 2026-12-15 au 2026-12-22), ne pas ouvrir de PR ni attendre
  // les 4 checks (~4 min) pour aboutir au même refus. Sorties identiques au
  // chemin post-checks (merged/publication_acquired = false, aucun dispatch
  // production) et branche supprimée. La garde post-checks (étape 4b) reste
  // l'autorité finale si main avance pendant l'attente des checks.
  if (env('SKIP_LIVE_GUARD') !== '1') {
    const early = decideEarlyPublication({
      candidateTimestamp: readLocalErddapTimestamp(),
      mainTimestamp: await readMainErddapTimestamp(repo, token, baseBranch),
    });
    if (early.action === 'skip-already-published') {
      note(`${early.reason} : republication évitée avant PR/checks, rien de plus récent à publier.`);
      output('merged', 'false');
      output('publication_acquired', 'false');
      try {
        await request('DELETE', `/repos/${repo}/git/refs/heads/${encodeURIComponent(dataBranch)}`, token);
      } catch (e) {
        note(`Branche ${dataBranch} non supprimée (non bloquant) : ${e.message.slice(0, 160)}`);
      }
      return;
    }
    if (early.action === 'fail') {
      console.error(`Publication refusée avant PR : ${early.reason}`);
      process.exit(1);
    }
    note(early.reason);
  }

  // 2. PR existante ou création.
  const owner = repo.split('/')[0];
  const listPath = `/repos/${repo}/pulls?state=open&base=${baseBranch}&head=${encodeURIComponent(owner + ':' + dataBranch)}`;
  let pr = null;
  {
    const r = await request('GET', listPath, token);
    const list = JSON.parse(r.text);
    if (Array.isArray(list) && list.length) pr = list[0];
  }
  if (!pr) {
    const title = env('PR_TITLE', `chore(data): publication Copernicus ${branchSha.slice(0, 8)}`);
    const body = env('PR_BODY', [
      'Publication automatique des payloads Copernicus générés par le pipeline.',
      '',
      `- Branche : \`${dataBranch}\``,
      `- Commit : \`${branchSha}\``,
      '- Merge uniquement si les 4 checks requis sont verts sur ce SHA exact.',
      '- Rollback : `git revert <sha du merge>` sur main.',
    ].join('\n'));
    try {
      const r = await request('POST', `/repos/${repo}/pulls`, token, { title, head: dataBranch, base: baseBranch, body });
      pr = JSON.parse(r.text);
    } catch (e) {
      // 422 « A pull request already exists » : course possible avec un run concurrent.
      const r = await request('GET', listPath, token);
      const list = JSON.parse(r.text);
      if (Array.isArray(list) && list.length) pr = list[0];
      else throw e;
    }
  }
  if (!pr || !pr.number) { console.error('PR introuvable après création (refus).'); process.exit(1); }
  const prNumber = pr.number;
  const prUrl = pr.html_url || '';
  const prHeadSha = pr.head && pr.head.sha;
  if (!prHeadSha) { console.error('SHA de tête de PR illisible (refus).'); process.exit(1); }
  if (pr.base && pr.base.ref && pr.base.ref !== baseBranch) {
    console.error(`La PR #${prNumber} cible ${pr.base.ref}, attendu ${baseBranch} (refus).`);
    process.exit(1);
  }
  if (prHeadSha !== branchSha) {
    console.error(`La PR #${prNumber} porte ${prHeadSha}, la branche ${dataBranch} porte ${branchSha} (refus).`);
    process.exit(1);
  }
  output('pr_number', prNumber);
  output('pr_url', prUrl);
  note(`PR #${prNumber} : ${prUrl} (tête ${String(prHeadSha).slice(0, 8)})`);

  // 2b. Ouvrir la PR déclenche les workflows `pull_request`, mais leurs runs
  //     restent `action_required` (approbation requise pour une PR créée par le
  //     jeton du bot). Tant qu'ils sont en attente, les 4 contextes requis sont
  //     « expected » et le merge est refusé (HTTP 405, prouvé sur #1799) même si
  //     des runs `workflow_dispatch` réussissent sur le même SHA. On approuve
  //     donc ces runs : ce sont EUX que la protection de branche évalue.
  const prRunWorkflows = await approvePendingPullRequestRuns(repo, token, prHeadSha, note);

  // 3. Dispatcher les workflows qui produisent les 4 checks sur ce SHA exact,
  //    uniquement en repli si la PR n'a déclenché aucun run pour ce workflow.
  //    Un push GITHUB_TOKEN ne déclenche aucun `pull_request` : dispatch explicite.
  const dispatched = new Set();
  const deadline = Date.now() + (Number.isFinite(timeoutMs) ? timeoutMs : 45 * 60 * 1000);
  let evaluation = { ready: false, passed: [], pending: [], missing: [...REQUIRED_CHECKS], failed: [] };

  const checksPath = `/repos/${repo}/commits/${prHeadSha}/check-runs?per_page=100`;
  const readChecks = async () => {
    const r = await request('GET', checksPath, token);
    const j = JSON.parse(r.text);
    return Array.isArray(j.check_runs) ? j.check_runs : [];
  };

  for (;;) {
    const runs = await readChecks();
    evaluation = evaluateRequiredChecks(runs);
    if (evaluation.failed.length) {
      console.error(`Check(s) requis en échec sur ${prHeadSha.slice(0, 8)} : ${evaluation.failed.map(f => `${f.name}=${f.conclusion}`).join(', ')}`);
      console.error('Aucun merge : corriger la cause, relancer le pipeline.');
      process.exit(1);
    }
    if (evaluation.ready) break;
    if (Date.now() > deadline) {
      console.error(`Attente des checks épuisée (${Math.round(timeoutMs / 60000)} min) : pending=[${evaluation.pending}] missing=[${evaluation.missing}]`);
      process.exit(1);
    }
    for (const wf of WORKFLOWS) {
      if (dispatched.has(wf.file)) continue;
      if (prRunWorkflows.has(wf.file)) continue; // run pull_request déjà approuvé sur ce SHA
      const states = wf.checks.map((name) => {
        if (evaluation.passed.includes(name)) return 'passed';
        if (evaluation.pending.includes(name)) return 'pending';
        if (evaluation.missing.includes(name)) return 'missing';
        return 'failed';
      });
      if (states.every(s => s === 'passed')) continue;
      if (states.some(s => s === 'pending')) continue; // run déjà en cours : ne pas dupliquer
      if (states.some(s => s === 'failed')) continue; // traité ci-dessus au prochain tour
      await request('POST', `/repos/${repo}/actions/workflows/${wf.file}/dispatches`, token, { ref: dataBranch });
      dispatched.add(wf.file);
      note(`dispatch ${wf.file} sur ${dataBranch} (checks : ${wf.checks.join(', ')})`);
    }
    sleep(pollMs);
  }
  note(`4 checks verts sur ${prHeadSha.slice(0, 8)} : ${evaluation.passed.join(', ')}`);

  // 4. Merge seulement si tout concorde.
  const mergeDecision = decideMerge({ checks: evaluation, prHeadSha, expectedSha: branchSha, baseBranch });
  if (!mergeDecision.allowed) { console.error(`Merge refusé : ${mergeDecision.reason}`); process.exit(1); }

  // 4b. Garde anti-régression : main peut avoir avancé depuis la création de la
  // branche. Ne JAMAIS écraser une observation plus récente déjà en ligne.
  // Pour les publications non-Copernicus (workflows hebdomadaires), la garde
  // temporelle ne s'applique pas : SKIP_LIVE_GUARD=1.
  if (env('SKIP_LIVE_GUARD') !== '1') {
    const candidateTs = readLocalErddapTimestamp();
    const mainTs = await readMainErddapTimestamp(repo, token, baseBranch);
    const liveDecision = decideAgainstLive({ candidateTimestamp: candidateTs, mainTimestamp: mainTs });
    if (!liveDecision.allowed && liveDecision.alreadyPublished) {
      note(`${liveDecision.reason} : rien de plus récent à publier, merge inutile.`);
      output('merged', 'false');
      // Le workflow consomme ce signal comme preuve de merge : false ici.
      // Le candidat est déjà couvert par main, mais sa PR n'a PAS été fusionnée.
      output('publication_acquired', 'false');
      try {
        await request('DELETE', `/repos/${repo}/git/refs/heads/${encodeURIComponent(dataBranch)}`, token);
      } catch (e) {
        note(`Branche ${dataBranch} non supprimée (non bloquant) : ${e.message.slice(0, 160)}`);
      }
      return;
    }
    if (!liveDecision.allowed) {
      console.error(`Merge refusé : ${liveDecision.reason}`);
      process.exit(1);
    }
    note(liveDecision.reason);
  } else {
    note('Garde anti-régression temporelle ignorée (SKIP_LIVE_GUARD=1, publication non-Copernicus).');
  }

  const mergeRes = await request('PUT', `/repos/${repo}/pulls/${prNumber}/merge`, token, {
    sha: prHeadSha,
    merge_method: 'squash',
  });
  const mergeJson = JSON.parse(mergeRes.text);
  if (mergeJson.merged !== true) {
    console.error(`Merge non effectué : ${mergeJson.message || 'raison inconnue'}`);
    process.exit(1);
  }
  const mergeSha = mergeJson.sha;
  output('merged', 'true');
  output('publication_acquired', 'true');
  output('merge_sha', mergeSha);
  note(`PR #${prNumber} fusionnée (squash) : ${mergeSha.slice(0, 8)}`);

  // 5. Preuve que main a réellement avancé sur ce SHA.
  const mainRef = await request('GET', `/repos/${repo}/git/ref/heads/${baseBranch}`, token);
  const mainSha = JSON.parse(mainRef.text).object.sha;
  const deployDecision = decideDeploy({ merged: true, mergeSha, mainSha });
  output('main_sha', mainSha);
  if (!deployDecision.allowed) { console.error(`Dispatch production interdit : ${deployDecision.reason}`); process.exit(1); }
  note(`main = ${mainSha.slice(0, 8)} : ${deployDecision.reason}`);

  // Nettoyage best-effort de la branche de données (jamais bloquant).
  try {
    await request('DELETE', `/repos/${repo}/git/refs/heads/${encodeURIComponent(dataBranch)}`, token);
    note(`Branche ${dataBranch} supprimée.`);
  } catch (e) {
    note(`Branche ${dataBranch} non supprimée (non bloquant) : ${e.message.slice(0, 160)}`);
  }
}

main().catch((e) => {
  console.error('ERREUR : ' + (e && e.message ? e.message : e));
  process.exit(1);
});
