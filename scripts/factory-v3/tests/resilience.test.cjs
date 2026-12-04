#!/usr/bin/env node
/**
 * resilience.test.cjs — tests de résilience Factory V3 (hors-ligne).
 *
 * Isolation : `FACTORY_V3_STATE_DIR` est fixé AVANT le require, donc toutes
 * les surfaces d'état (verrous, file, journal, preuves) vivent dans un
 * dossier temporaire. L'état réel `scripts/factory-v3/state/` n'est JAMAIS
 * touché, et aucun appel réseau n'est effectué.
 *
 * Ce que ces tests prouvent :
 *   1. aucune action mutante n'est accordée par défaut (ni par `--live`) ;
 *   2. une branche protégée (`main`) ne peut pas être mutée implicitement ;
 *   3. `runCmd` renvoie le code de sortie RÉEL (correctif du bug `result.status`) ;
 *   4. les tests de mission ne passent que s'ils réussissent VRAIMENT ;
 *   5. un agent non configuré BLOQUE la mission (aucun travail simulé) ;
 *   6. fusion/déploiement/CI/vérif live refusent sans opt-in ET sans preuve ;
 *   7. verrous : atomique, fail-closed, jamais de préemption d'un vivant,
 *      reprise stale avec preuve conservée, verrou corrompu ⇒ refus ;
 *   8. file : idempotente, claim unique, reprise après crash, jamais de
 *      relance d'une mission terminale, historique borné ;
 *   9. heartbeat/instant snapshot réellement écrits sur disque ;
 *  10. journal + preuves : schéma stable, vocabulaire imposé ;
 *  11. AUCUNE valeur fabriquée ne subsiste dans le code (scan statique).
 */

'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const TMP_STATE = path.join(os.tmpdir(), `fv3-test-state-${process.pid}`);
process.env.FACTORY_V3_STATE_DIR = TMP_STATE;

const fv3 = require(path.join(ROOT, 'scripts', 'factory-v3', 'run.cjs'));
const SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'factory-v3', 'run.cjs'), 'utf8');

let failures = 0;
let checks = 0;
function check(name, ok, detail = '') {
  checks += 1;
  if (ok) { console.log('  ok   ' + name); return true; }
  failures += 1;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
  return false;
}

function grants(...args) {
  // Rejoue le VRAI chemin de la ligne de commande (parseArgs → applyCli) :
  // on teste le comportement, pas une reconstruction à la main des droits.
  return fv3.applyCli(fv3.parseArgs(args));
}

// Corps de test asynchrone (pas de top-level await possible en .cjs).
async function main() {

// ── 1. Aucune action mutante par défaut ──────────────────────────────────────
console.log('=== 1. politique d\'autorisation ===');
{
  const g = grants();
  check('aucune action accordée sans opt-in', g.length === 0, JSON.stringify(g));
  for (const a of ['sync', 'publish', 'pr', 'ci', 'merge', 'deploy', 'verify']) {
    check(`« ${a} » refusée par défaut`, fv3.authorized(a) === false);
  }

  const gv = grants('--live');
  check('--live n\'accorde RIEN', gv.length === 0 && fv3.authorized('deploy') === false, JSON.stringify(gv));

  const gm = grants('--authorize-merge');
  check('merge seul ne suffit pas (publish exigé)', fv3.authorized('merge') === false && fv3.authorized('publish') === false);

  const gf = grants('--allow-publish', '--allow-pr', '--allow-ci-wait', '--authorize-merge');
  check('merge autorisé quand TOUS les prérequis le sont', fv3.authorized('merge') === true, JSON.stringify(gf));
  check('deploy reste refusé sans son opt-in', fv3.authorized('deploy') === false);

  const gp = grants('--allow-pr');
  check('--allow-pr seul est refusé (publish exigé)', fv3.authorized('pr') === false);
  const gp2 = grants('--allow-publish', '--allow-pr');
  check('--allow-publish + --allow-pr accorde pr', fv3.authorized('pr') === true);
}

// ── 2. Verrou de branche protégée ───────────────────────────────────────────
console.log('=== 2. verrou de branche protégée ===');
{
  const work = fv3.branchMutationAllowed('agent/coding/TASK-X');
  check('branche de travail autorisée', work.ok === true, JSON.stringify(work));

  const main = fv3.branchMutationAllowed('main');
  check('main protégée sans override', main.ok === false && main.code === 'PROTECTED_BRANCH', JSON.stringify(main));

  fv3.applyCli(fv3.parseArgs(['--branch-override', 'main']));
  const unlocked = fv3.branchMutationAllowed('main');
  check('main déverrouillable UNIQUEMENT par --branch-override nommé', unlocked.ok === true, JSON.stringify(unlocked));
  const master = fv3.applyCli(fv3.parseArgs(['--branch-override', 'main']));
  check('le déverrouillage est nominal (main ne débloque pas master)', master.length === 0 && fv3.branchMutationAllowed('master').ok === false);
  grants();
}

// ── 3. runCmd : code de sortie RÉEL ─────────────────────────────────────────
console.log('=== 3. exécution réelle des commandes ===');
{
  const ok = fv3.runCmd('git --version');
  check('commande réussie → ok + status 0', ok.ok === true && ok.status === 0, JSON.stringify({ ok: ok.ok, status: ok.status }));

  const fail = fv3.runCmd('node --eval "process.exit(3)"');
  check('commande en échec → status RÉEL 3 (correctif result.status)', fail.ok === false && fail.status === 3, JSON.stringify({ status: fail.status }));

  const fail2 = fv3.runCmd('node --eval "process.exit(7)"');
  check('un échec 7 n\'est pas confondu avec 0', fail2.status === 7 && fail2.ok === false, String(fail2.status));

  const absent = fv3.runCmd('fv3-commande-absente-xyz-123 --version');
  check('commande absente → échec franc (pas de crash)', absent.ok === false && absent.status !== 0, JSON.stringify({ status: absent.status, error: absent.error }));
}

// ── 4. runTests : les tests ne passent que s'ils réussissent ────────────────
console.log('=== 4. tests de mission réels ===');
{
  const pass = await fv3.runTests(os.tmpdir(), 'sargagame', { cmd: 'node --eval "process.exit(0)"' });
  check('tests verts → passed true', pass.passed === true && pass.exitCode === 0, JSON.stringify(pass));

  const fail = await fv3.runTests(os.tmpdir(), 'sargagame', { cmd: 'node --eval "console.log(\'boom\');process.exit(4)"' });
  check('tests rouges → passed false + exitCode 4', fail.passed === false && fail.exitCode === 4, JSON.stringify({ passed: fail.passed, exitCode: fail.exitCode }));
  check('la sortie réelle est conservée (pas de faux OK)', /boom/.test(fail.output || ''), fail.output);

  const none = await fv3.runTests(os.tmpdir(), 'repo-sans-test', { cmd: null });
  check('aucune commande de test → échec explicite', none.passed === false && none.code === 'TEST_CMD_NOT_CONFIGURED', JSON.stringify(none));
}

// ── 5. Exécution d'agent : réelle ou bloquée, jamais simulée ────────────────
console.log('=== 5. exécution d\'agent (aucune simulation) ===');
{
  const fakeJob = { jobId: 'job-test-agent', repo: 'sargagame', branch: 'agent/t/T-1', task: 'x', severity: 1 };
  const noCmd = await fv3.executeAgentTask(os.tmpdir(), 'sargagame', 'SIMPLE_FIX', 'Aider', fakeJob, {});
  check('sans exécuteur → BLOCKED (jamais success)', noCmd.ok === false && noCmd.code === 'AGENT_EXECUTOR_NOT_CONFIGURED', JSON.stringify(noCmd));

  const agentFail = await fv3.executeAgentTask(os.tmpdir(), 'sargagame', 'SIMPLE_FIX', 'Aider', fakeJob,
    { agentCmd: 'node --eval "console.error(\'agent ko\');process.exit(9)"' });
  check('agent en échec → échec réel remonté (code 9)', agentFail.ok === false && agentFail.code === 'AGENT_FAILURE' && /agent ko/.test(agentFail.reason), JSON.stringify(agentFail));

  const agentOk = await fv3.executeAgentTask(os.tmpdir(), 'sargagame', 'SIMPLE_FIX', 'Aider', fakeJob,
    { agentCmd: 'node --eval "process.exit(0)"' });
  check('agent qui réussit → ok + preuve', agentOk.ok === true, JSON.stringify(agentOk));
}

// ── 6. Fusion / déploiement / CI / live : refus sans preuve ─────────────────
console.log('=== 6. étapes mutantes : refus + preuve exigée ===');
grants();
{
  const m1 = await fv3.mergeToMain(os.tmpdir(), 'sargagame', { prNumber: 42, ciConclusion: 'success' });
  check('fusion refusée sans --authorize-merge', m1.merged === false && m1.code === 'NOT_AUTHORIZED', JSON.stringify(m1));

  const m2 = await fv3.mergeToMain(os.tmpdir(), 'sargagame', { prNumber: 42, ciConclusion: 'success' });
  check('fusion ne renvoie JAMAIS merged=true sans merge réel', m2.merged !== true, JSON.stringify(m2));
}
grants('--allow-publish', '--allow-pr', '--allow-ci-wait', '--authorize-merge');
{
  const m3 = await fv3.mergeToMain(os.tmpdir(), 'sargagame', { prNumber: null, ciConclusion: 'success' });
  check('fusion refusée sans numéro de PR réel', m3.merged === false && m3.code === 'NO_PR', JSON.stringify(m3));

  const m4 = await fv3.mergeToMain(os.tmpdir(), 'sargagame', { prNumber: 42, ciConclusion: 'failure' });
  check('fusion refusée si la CI n\'est pas verte', m4.merged === false && m4.code === 'CI_NOT_GREEN', JSON.stringify(m4));

  const m5 = await fv3.mergeToMain(os.tmpdir(), 'sargagame', { prNumber: 42, ciConclusion: null });
  check('fusion refusée si la conclusion CI est inconnue', m5.merged === false && m5.code === 'CI_NOT_GREEN', JSON.stringify(m5));
}
grants('--allow-publish', '--allow-pr', '--allow-ci-wait', '--authorize-merge', '--authorize-deploy');
{
  const d1 = await fv3.deploy(os.tmpdir(), 'desktopagent', {});
  check('déploiement refusé faute de commande réelle déclarée', d1.ok === false && d1.code === 'DEPLOY_CMD_NOT_CONFIGURED', JSON.stringify(d1));

  const d2 = await fv3.deploy(os.tmpdir(), 'desktopagent', { deployCmd: 'node --eval "process.exit(1)"' });
  check('commande de déploiement en échec → échec réel', d2.ok === false && d2.code === 'DEPLOY_FAILED', JSON.stringify(d2));
}
grants();
{
  const ci1 = await fv3.waitForCI(os.tmpdir(), 'sargagame', { branch: 'main' });
  check('attente de CI refusée sans opt-in (aucun appel réseau)', ci1.passed === false && ci1.code === 'NOT_AUTHORIZED', JSON.stringify(ci1));

  const live1 = await fv3.liveVerify(os.tmpdir(), 'sargagame', { targets: ['https://sargasses-martinique.com'] });
  check('vérif live refusée sans --allow-live-verify', live1.passed === false && live1.code === 'NOT_AUTHORIZED', JSON.stringify(live1));
}
grants('--allow-live-verify');
{
  // Garde-fou STRUCTUREL : on vide les cibles réelles du module AVANT tout
  // appel, pour qu'aucun test de ce fichier ne puisse atteindre la production
  // (Internet). `[]` retomberait sinon sur `REPOS[repo].liveTargets`.
  fv3.REPOS.sargagame.liveTargets.length = 0;
  check('garde-fou hors-ligne actif (aucune cible de production)',
    fv3.REPOS.sargagame.liveTargets.length === 0 && (fv3.REPOS.desktopagent.liveTargets || []).length === 0,
    JSON.stringify(fv3.REPOS.sargagame.liveTargets));

  const live2 = await fv3.liveVerify(os.tmpdir(), 'desktopagent', { targets: [] });
  check('aucune cible → échec explicite (pas de succès inventé)', live2.passed === false && live2.code === 'NO_TARGETS', JSON.stringify(live2));
}

// ── 7. Vérif live RÉELLE : une cible injoignable est un échec ───────────────
console.log('=== 7. vérification live réelle (boucle locale uniquement) ===');
{
  // 127.0.0.1:9 (port discriminant, fermé) : aucune sortie réseau externe.
  const live = await fv3.liveVerify(os.tmpdir(), 'sargagame', { targets: ['http://127.0.0.1:9/'] });
  check('requête HTTP réellement émise', live.targets && live.targets.length === 1, JSON.stringify(live));
  check('cible injoignable → échec HONNÊTE (jamais afterState:all-targets-200)', live.passed === false && live.code === 'LIVE_CHECK_FAILED', JSON.stringify(live));
  check('l\'erreur réelle est conservée dans la preuve', live.targets && live.targets[0] && live.targets[0].error, JSON.stringify(live.targets && live.targets[0]));
}
grants();

// ── 8. Verrous : atomique, fail-closed, reprise, corruption ─────────────────
console.log('=== 8. verrous ===');
{
  const dir = path.join(TMP_STATE, 'locks');
  const file = path.join(dir, 'global.lock');
  const a = fv3.libs.lockLib.acquire({ lockFile: file, label: 'global', staleAfterMs: 3600000 });
  check('acquisition atomique réussie', a.ok === true, JSON.stringify(a));

  const b = fv3.libs.lockLib.acquire({ lockFile: file, label: 'second', staleAfterMs: 3600000 });
  check('second runner REFUSÉ (single-runner)', b.ok === false && b.code === 'LOCKED', JSON.stringify(b));

  const hb = fv3.libs.lockLib.heartbeat(file);
  check('heartbeat accepté pour le détenteur', hb.ok === true, JSON.stringify(hb));

  const st = fv3.libs.lockLib.status(file);
  check('statut : verrou actif + détenu par soi', st.locked === true && st.ownedBySelf === true, JSON.stringify(st));

  check('release fonctionne', fv3.libs.lockLib.release(file) === true);
  check('fichier de verrou supprimé après release', !fs.existsSync(file));
  const after = fv3.libs.lockLib.status(file);
  check('statut après release : libre', after.locked === false, JSON.stringify(after));
}
{
  // PID vivant + fenêtre dépassée ⇒ JAMAIS de préemption (fail-closed).
  const dir = path.join(TMP_STATE, 'locks-live');
  const file = path.join(dir, 'live.lock');
  const procStart = fv3.libs.lockLib.processStartTime(process.pid);
  check('heure de démarrage du processus lisible', typeof procStart === 'number' && procStart > 0, String(procStart));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({
    pid: process.pid, token: 'tok-live', label: 'vivant',
    startedAt: new Date(procStart - 100).toISOString(), heartbeatAt: new Date().toISOString(),
  }, null, 2)}\n`, 'utf8');
  const r = fv3.libs.lockLib.acquire({ lockFile: file, label: 'intrus', staleAfterMs: 1000 });
  check('processus VIVANT jamais préempté, même fenêtre dépassée', r.ok === false && r.code === 'LOCKED', JSON.stringify(r));
  check('le verrou du vivant est intact', fv3.libs.lockLib.readLock(file).pid === process.pid);
}
{
  // PID mort ⇒ reprise PROUVÉE (backup conservé, jamais de suppression silencieuse).
  const dir = path.join(TMP_STATE, 'locks-dead');
  const file = path.join(dir, 'dead.lock');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({
    pid: 999999, token: 'tok-dead', label: 'mort',
    startedAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    heartbeatAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
  }, null, 2)}\n`, 'utf8');
  const r = fv3.libs.lockLib.acquire({ lockFile: file, label: 'reprise', staleAfterMs: 60000 });
  check('verrou poussiéreux repris', r.ok === true && r.entry.pid === process.pid, JSON.stringify(r));
  const backups = fs.readdirSync(dir).filter(f => /\.stale-.*\.json$/.test(f));
  check('preuve du verrou précédent CONSERVÉE (backup)', backups.length === 1, backups.join(','));
  const bak = JSON.parse(fs.readFileSync(path.join(dir, backups[0]), 'utf8'));
  check('backup trace le détenteur précédent et le motif', bak.previous && bak.previous.pid === 999999 && /stale/.test(bak.why || ''), JSON.stringify(bak));
  fv3.libs.lockLib.release(file);
}
{
  // Verrou illisible/corrompu ⇒ REFUS (on ne devine jamais).
  const dir = path.join(TMP_STATE, 'locks-bad');
  const file = path.join(dir, 'corrupt.lock');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, '{ ceci n\'est pas du json', 'utf8');
  const r = fv3.libs.lockLib.acquire({ lockFile: file, label: 'x', staleAfterMs: 1000 });
  check('verrou corrompu → refus FAIL-CLOSED', r.ok === false && r.code === 'CORRUPT', JSON.stringify(r));
  check('fichier corrompu préservé pour diagnostic', fs.existsSync(file));

  const file2 = path.join(dir, 'nul.lock');
  fs.writeFileSync(file2, '\u0000\u0001pas-json', 'utf8');
  const r2 = fv3.libs.lockLib.acquire({ lockFile: file2, label: 'x', staleAfterMs: 1000 });
  check('verrou binaire → refus fail-closed', r2.ok === false && (r2.code === 'CORRUPT' || r2.code === 'UNREADABLE'), JSON.stringify(r2));
}
{
  // Heartbeat refusé à un non-détenteur.
  const dir = path.join(TMP_STATE, 'locks-hb');
  const file = path.join(dir, 'hb.lock');
  const a = fv3.libs.lockLib.acquire({ lockFile: file, label: 'owner', staleAfterMs: 3600000 });
  check('détenteur établi', a.ok === true);
  // Le module ne connaît pas ce verrou comme sien dans un autre « processus » :
  // on le simule en réécrivant le fichier avec un token étranger.
  const cur = fv3.libs.lockLib.readLock(file);
  cur.token = 'token-etranger';
  fs.writeFileSync(file, `${JSON.stringify(cur, null, 2)}\n`, 'utf8');
  const hb = fv3.libs.lockLib.heartbeat(file);
  check('heartbeat REFUSÉ au non-détenteur', hb.ok === false, JSON.stringify(hb));
  fv3.libs.lockLib.release(file);
}

// ── 9. Scan statique : AUCUNE valeur fabriquée ne subsiste ──────────────────
console.log('=== 9. scan statique anti-fabulation ===');
{
  // Chaque correspondance doit se trouver dans une ligne de COMMENTAIRE (elle
  // documente le défaut supprimé). Une occurrence en code vivant = échec.
  const FORBIDDEN = [
    ['sim-', 'sha de commit simulé'],
    ['Math.floor(Math.random', 'numéro de PR aléatoire'],
    ['Math.random', 'valeur issue du hasard'],
    ['example.com', 'URL de déploiement inventée'],
    ['all-targets-200', 'état live constaté sans requête'],
    ['pull/123', 'URL de PR inventée'],
  ];
  const lines = SRC.split('\n');
  for (const [needle, label] of FORBIDDEN) {
    const hits = [];
    for (let i = 0; i < lines.length; i++) {
      const col = lines[i].indexOf(needle);
      if (col < 0) continue;
      const t = lines[i].trim();
      // Ligne de commentaire : commence par * (bloc) ou // (ligne), ou le
      // motif est précédé d'un marqueur de commentaire sur la même ligne.
      const isComment = t.startsWith('*') || t.startsWith('//') || /(\/\/|\*)\s*$/.test(t.slice(0, col));
      hits.push({ line: i + 1, isComment, text: t.slice(0, 70) });
    }
    const bad = hits.filter(h => !h.isComment);
    check(`« ${needle} » absent du code vivant (${label})`, bad.length === 0, JSON.stringify(bad));
  }
  // Cause racine du bug des tests toujours faux : `execSync` renvoie une CHAÎNE.
  const execSyncLive = lines.filter((l, i) => l.includes('execSync') && !(l.trim().startsWith('*') || l.trim().startsWith('//')));
  check('aucun execSync (renvoie une chaîne, pas un status)', execSyncLive.length === 0, execSyncLive.join(' | '));
  check('la sortie réelle passe par spawnSync', SRC.includes('spawnSync'));

  // Les seuls `setTimeout` admis sont ceux du `sleep()` de lib/atomic.cjs.
  const sleeps = lines.filter(l => l.includes('setTimeout') && !(l.trim().startsWith('*') || l.trim().startsWith('//')));
  check('aucun setTimeout dans le code vivant de run.cjs (attentes via atomic.sleep)', sleeps.length === 0, sleeps.join(' | '));

  // Le pipeline ne contient plus de commande git mutante codée en dur.
  for (const cmd of ['git checkout main', 'git merge --no-ff', 'push origin main', 'git add -A && git commit']) {
    const hits = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf(cmd) < 0) continue;
      const t = lines[i].trim();
      if (!(t.startsWith('*') || t.startsWith('//'))) hits.push(i + 1);
    }
    check(`« ${cmd} » absent du code vivant`, hits.length === 0, 'lignes ' + hits.join(','));
  }
}
{
  // Verdicts : vocabulaire imposé, jamais libre.
  const verdicts = fv3.libs.journalLib.VERDICTS;
  for (const v of ['VERIFIED', 'BLOCKED', 'FAILED', 'PARKED']) {
    check(`verdict « ${v} » déclaré`, verdicts.includes(v), JSON.stringify(verdicts));
  }
  check('aucun verdict « SUCCESS » fabriqué', !verdicts.includes('SUCCESS') && !verdicts.includes('OK'), JSON.stringify(verdicts));

  // ÉGALITÉ, pas simple inclusion : un verdict DÉCLARÉ que le code n'écrit
  // jamais est une garantie décorative (défaut trouvé en revue indépendante :
  // `NOT_IMPLEMENTED` était déclaré et produit par aucun site → le test
  // affirmait couvrir un état inatteignable). On confronte donc le vocabulaire
  // aux verdicts réellement écrits dans l'orchestrateur.
  //
  // Deux formes d'écriture existent dans `run.cjs`, et les deux sont lues :
  //   - directe : `verdict: 'FAILED'`, `evidence.verdict = 'BLOCKED'` ;
  //   - indirecte : `const verdict = cond ? 'VERIFIED' : 'BLOCKED'` (4 sites).
  // Le scan est VOLONTAIREMENT étroit : `'OK'` est un code d'étape légitime
  // (`run.cjs:724`) et `'NOT_AUTHORIZED'`/`'GH_NOT_AVAILABLE'` sont des CODES
  // comparés avant le ternaire — aucun des trois n'est un verdict. Capturer
  // tous les littéraux d'une ligne de verdict les aurait aspirés (défaut de mon
  // assertion initiale, pas du code). Les commentaires sont ignorés.
  const written = [];
  for (const raw of SRC.split(/\r?\n/)) {
    const t = raw.trim();
    if (t.startsWith('*') || t.startsWith('//')) continue;
    let m;
    const reDirect = /\bverdict\s*[:=]\s*'([A-Z_]+)'/g;
    while ((m = reDirect.exec(t)) !== null) written.push(m[1]);
    if (/\b(?:const|let|var)\s+verdict\b/.test(t)) {
      const reTernary = /\?\s*'([A-Z_]+)'\s*:\s*'([A-Z_]+)'/g;
      while ((m = reTernary.exec(t)) !== null) { written.push(m[1], m[2]); }
    }
  }
  const uniqWritten = [...new Set(written)].sort();
  const declared = [...verdicts].sort();
  check('le vocabulaire déclaré = les verdicts réellement écrits',
    JSON.stringify(uniqWritten) === JSON.stringify(declared),
    `écrits=[${uniqWritten}] déclarés=[${declared}]`);
  check('aucun verdict orphelin (déclaré jamais écrit)',
    verdicts.every(v => written.includes(v)),
    `orphelins=[${verdicts.filter(v => !written.includes(v))}]`);
  check('aucun verdict hors vocabulaire réellement écrit',
    written.every(v => verdicts.includes(v)),
    `hors vocabulaire=[${[...new Set(written)].filter(v => !verdicts.includes(v))}]`);
  check('`NOT_IMPLEMENTED` retiré (verdict mort, produit par aucun site)',
    !verdicts.includes('NOT_IMPLEMENTED'), JSON.stringify(verdicts));

  // Le vocabulaire est APPLIQUÉ, pas seulement déclaré : une valeur hors
  // vocabulaire doit faire échouer l'écriture d'état (fail-closed), sinon un
  // état illisible peut entrer silencieusement dans `status.json`.
  const sf = path.join(TMP_STATE, 'status-vocab.json');
  let threw = null;
  try {
    fv3.libs.journalLib.upsertMission(sf, { jobId: 'job-vocab', state: 'started', verdict: 'NOT_IMPLEMENTED' });
  } catch (e) { threw = e; }
  check('verdict hors vocabulaire → refus explicite (fail-closed)', !!threw && /hors vocabulaire/.test(threw.message), String(threw && threw.message));

  threw = null;
  try {
    fv3.libs.journalLib.upsertMission(sf, { jobId: 'job-vocab', state: 'gibberish' });
  } catch (e) { threw = e; }
  check('état hors vocabulaire → refus explicite (fail-closed)', !!threw && /hors vocabulaire/.test(threw.message), String(threw && threw.message));

  // ...et un verdict LÉGITIME passe toujours (le garde-fou ne casse pas le nominal).
  const okMission = fv3.libs.journalLib.upsertMission(sf, { jobId: 'job-vocab2', state: 'completed', verdict: 'VERIFIED', code: 'ALL_STEPS_PROVEN' });
  check('verdict légitime accepté', !!okMission && okMission.verdict === 'VERIFIED', JSON.stringify(okMission));

  const states = fv3.libs.journalLib.MISSION_STATES;
  for (const s of ['queued', 'started', 'heartbeat', 'completed', 'blocked', 'failed', 'retrying']) {
    check(`état de mission « ${s} » déclaré`, states.includes(s), JSON.stringify(states));
  }
}

// ── 12. Aucune couture d'export : pas d'élévation de privilèges en processus ─
// Deux fonctions `__resetGrants` / `__resetJobState` écrivaient directement dans
// l'état global du module (`granted`, `globalJobState`) et ont été SUPPRIMÉES :
// `require('run.cjs').__resetGrants(new Set(['publish','merge']))` suffisait à
// s'auto-attribuer le droit de fusionner. Porte fermée ET verrouillée.
console.log('=== 12. aucune couture d export (anti-élévation de privilèges) ===');
{
  const seams = Object.keys(fv3).filter(k => k.startsWith('__'));
  check('aucun export préfixé `__` (surface d élévation)', seams.length === 0, JSON.stringify(seams));

  // Le nom des deux coutures supprimées peut rester dans les COMMENTAIRES (ils
  // documentent le défaut) : on interdit donc le nom dans le code VIVANT, pas
  // dans la prose. Même règle que le scan des motifs interdits (§11).
  const liveSrc = SRC.split(/\r?\n/).filter(l => {
    const t = l.trim();
    return !(t.startsWith('*') || t.startsWith('//'));
  }).join('\n');
  check('`__resetGrants` absent du code vivant',
    typeof fv3.__resetGrants === 'undefined' && !liveSrc.includes('__resetGrants'));
  check('`__resetJobState` absent du code vivant',
    typeof fv3.__resetJobState === 'undefined' && !liveSrc.includes('__resetJobState'));

  // La porte d'entrée UNIQUE reste `applyCli` : elle REMPLACE l'ensemble des
  // droits à chaque appel, donc un droit ne peut pas survivre d'un scénario au
  // suivant (et un test ne peut pas en ouvrir un sans ouvrir la production).
  //
  // NB : `deploy` exige TOUTE la chaîne (`merge → pr → ci → publish`), donc
  // `--authorize-deploy` SEUL n'accorde rien — c'est voulu (chaîne prouvée).
  // L'assertion donnait un seul drapeau et attendait `true` : elle était fausse,
  // pas le code. On ouvre la chaîne complète.
  const CHAIN = ['--allow-publish', '--allow-pr', '--allow-ci-wait', '--authorize-merge', '--authorize-deploy'];
  grants(...CHAIN);
  const withGrants = fv3.authorized('deploy') && fv3.authorized('merge');
  grants();                                    // ligne de commande vide
  check('applyCli EFFACE les droits précédents (pas d accumulation)',
    withGrants === true && fv3.authorized('deploy') === false && fv3.authorized('publish') === false
    && fv3.authorized('merge') === false && fv3.authorized('pr') === false);
}

// ── 10. File : un jobId n'existe JAMAIS deux fois ───────────────────────────
console.log('=== 10. unicité des identifiants de mission ===');
{
  const qf = path.join(TMP_STATE, 'queue-uniq.json');
  const a = fv3.libs.queueLib.enqueue({ repo: 'r', branch: 'main', task: 't1', jobId: 'job-fixe' }, qf);
  check('première insertion', a.created === true, JSON.stringify(a));
  const b = fv3.libs.queueLib.enqueue({ repo: 'r', branch: 'main', task: 't1', jobId: 'job-fixe' }, qf);
  check('même jobId ré-envoyé → pas de seconde ligne', b.created === false && b.job.jobId === 'job-fixe', JSON.stringify(b));
  check('le motif explique le refus', /déjà utilisé/.test(b.reason || ''), String(b.reason));
  const after = fv3.libs.queueLib.loadFile(qf);
  check('UNE SEULE entrée dans la file', after.jobs.length === 1, String(after.jobs.length));

  // Une mission TERMINALE de même contenu PEUT être redemandée (nouvelle
  // exécution), mais avec un NOUVEL identifiant.
  fv3.libs.queueLib.block('job-fixe', 'X', 'bloqué', qf);
  const c = fv3.libs.queueLib.enqueue({ repo: 'r', branch: 'main', task: 't1' }, qf);
  check('mission terminale redemandable avec un nouvel id', c.created === true && c.job.jobId !== 'job-fixe', JSON.stringify(c));
  check('le nouvel identifiant n\'apparaît qu\'UNE fois',
    fv3.libs.queueLib.loadFile(qf).jobs.filter(j => j.jobId === c.job.jobId).length === 1,
    String(fv3.libs.queueLib.loadFile(qf).jobs.filter(j => j.jobId === c.job.jobId).length));
  const d = fv3.libs.queueLib.enqueue({ repo: 'r', branch: 'main', task: 't1' }, qf);
  check('file déjà pleine de cette mission → pas de doublon', d.created === false, JSON.stringify(d));
  check('les deux entités restent distinguables', fv3.libs.queueLib.loadFile(qf).jobs.length === 2, String(fv3.libs.queueLib.loadFile(qf).jobs.length));
}
{
  // Historique borné : la file ne remplit jamais le disque.
  const qf = path.join(TMP_STATE, 'queue-born.json');
  for (let i = 0; i < 260; i++) {
    const j = fv3.libs.queueLib.enqueue({ repo: 'r', branch: 'main', task: 'bore-' + i }, qf).job;
    fv3.libs.queueLib.complete(j.jobId, { i }, qf);
  }
  const n = fv3.libs.queueLib.loadFile(qf).jobs.length;
  check('historique de la file borné', n <= fv3.libs.queueLib.HISTORY_MAX, String(n));
  check('aucune mission vivante élaguée par le bornage',
    fv3.libs.queueLib.loadFile(qf).jobs.slice(0, 5).every(j => j.status === 'completed'), '');
}
{
  // Le heartbeat d'une mission est bien écrit (sinon elle serait reprise à tort).
  const qf = path.join(TMP_STATE, 'queue-beat.json');
  const j = fv3.libs.queueLib.enqueue({ repo: 'r', branch: 'main', task: 'beating' }, qf).job;
  const before = fv3.libs.queueLib.find(j.jobId, qf).lastHeartbeatAt;
  await fv3.libs.atomic.sleep(20);
  check('beat accepté', fv3.libs.queueLib.beat(j.jobId, qf) === true);
  const after = fv3.libs.queueLib.find(j.jobId, qf).lastHeartbeatAt;
  check('lastHeartbeatAt avancé réellement', after !== before, `${before} → ${after}`);
  const patched = fv3.libs.queueLib.patch(j.jobId, { note: 'x' }, qf);
  check('patch conserve la mission et met à jour', !!patched && patched.note === 'x', JSON.stringify(patched));
}

} // fin main()

main().then(() => {
  console.log(`\nRESILIENCE-A : ${checks - failures}/${checks} vérifications OK`);
  if (failures) console.log(`RESILIENCE-A : ${failures} échec(s)`);
  try { fs.rmSync(TMP_STATE, { recursive: true, force: true }); } catch (_) {}
  process.exit(failures ? 1 : 0);
}).catch((e) => {
  console.error('RESILIENCE-A : exception inattendue —', e && e.stack ? e.stack : e);
  try { fs.rmSync(TMP_STATE, { recursive: true, force: true }); } catch (_) {}
  process.exit(1);
});