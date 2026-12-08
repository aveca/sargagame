// tests/unit/private-forecast-exposure.test.cjs — non-régression SG-SECURITY-001
//
// Contexte : le dépôt aveca/sargagame est PUBLIC. La prévision premium J+2→J+7
// (_private/forecast-full.json, 8 fichiers) y était commitée : n'importe qui
// pouvait la lire via raw.githubusercontent.com, quel que soit le .htaccess ou
// le Worker. Ce test verrouille la suppression :
//   - aucun payload privé suivi par git ;
//   - chaque chemin est bien couvert par .gitignore ;
//   - les workflows ne stag(ent) plus ces fichiers et gardent le refus ;
//   - les protections serveur existantes (.assetsignore + Worker) restent ;
//   - la garde CI détecte une réintroduction (simulation).
// Lancement : node tests/unit/private-forecast-exposure.test.cjs

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');

const {
  isForbiddenPrivatePayload,
  findTrackedPrivatePayloads,
  findWorkflowStagingViolations,
  checkPrivateDataExposure,
} = require(path.join(ROOT, 'scripts', 'check-private-data-exposure.cjs'));

const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum', 'barbados'];
const PRIVATE_PATHS = [
  'public/api/copernicus/_private/forecast-full.json',
  ...REGIONS.map((r) => `public/api/copernicus/${r}/_private/forecast-full.json`),
];

let passed = 0;
function check(name, cond) {
  assert.ok(cond, name);
  passed++;
  console.log('  ✓ ' + name);
}

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

console.log('PRIVATE-FORECAST-EXPOSURE — dépôt public, données premium\n');

// 1. Classification des chemins
for (const p of PRIVATE_PATHS) check('payload privé détecté : ' + p, isForbiddenPrivatePayload(p) === true);
check('payload privé imbriqué détecté', isForbiddenPrivatePayload('public/api/copernicus/mq/_private/sub/dir/x.json') === true);
check('.htaccess n\'est pas un payload', isForbiddenPrivatePayload('public/api/copernicus/mq/_private/.htaccess') === false);
check('JSON public non bloqué', isForbiddenPrivatePayload('public/api/copernicus/mq/sargassum.json') === false);
check('archive publique non bloquée par ce classifieur', isForbiddenPrivatePayload('public/api/copernicus/forecast-archive.json') === false);

// 2. Aucun payload privé suivi par git (HEAD/index de la branche)
const tracked = git(['ls-files', '-z']).split('\0').filter(Boolean);
const trackedPrivate = findTrackedPrivatePayloads(tracked);
check('aucun _private/*.json suivi par git (' + trackedPrivate.length + ')', trackedPrivate.length === 0);

// 3. .gitignore couvre chaque chemin (réintroduction par `git add -A` impossible)
for (const p of PRIVATE_PATHS) {
  let ignored = false;
  try {
    execFileSync('git', ['check-ignore', '-q', p], { cwd: ROOT, stdio: 'ignore' });
    ignored = true;
  } catch { ignored = false; }
  check('.gitignore ignore ' + p, ignored);
}

// 4. Le .htaccess Deny reste suivi (protection FTP) pour chaque répertoire privé
for (const p of PRIVATE_PATHS.map((f) => f.replace(/forecast-full\.json$/, '.htaccess'))) {
  check('.htaccess toujours suivi : ' + p, tracked.includes(p));
}

// 5. Workflows : plus aucun `git add` sur _private, garde de refus présente
const daily = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'daily-copernicus.yml'), 'utf8');
const refresh = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'data-refresh.yml'), 'utf8');
for (const [name, content] of [['daily-copernicus.yml', daily], ['data-refresh.yml', refresh]]) {
  check(name + ' ne stage plus _private', !/git\s+add[^\n#]*_private/i.test(content));
  check(name + ' refuse un index contenant _private', /Prévision premium détectée|_private\/\*\.json/.test(content));
}

// 6. Protections serveur existantes préservées
const assetsIgnore = fs.readFileSync(path.join(ROOT, 'public', '.assetsignore'), 'utf8');
const ignoreRules = new Set(assetsIgnore.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
check('.assetsignore exclut toujours **/_private/', ignoreRules.has('**/_private/'));
const worker = fs.readFileSync(path.join(ROOT, 'workers', 'sargagame', 'index.js'), 'utf8');
check('Worker refuse toujours /_private/', /\/_private\//.test(worker));
check('Worker refuse toujours les .php/.htaccess', /\.php\$/i.test(worker) && /\.htaccess/.test(worker));

// 7. La garde CI passe sur l'état courant
const verdict = checkPrivateDataExposure();
check('garde CI OK (' + (verdict.failures.join(' | ') || 'aucune violation') + ')', verdict.ok === true);

// 8. Simulation d'une régression : la garde DOIT échouer
check('régression simulée détectée (payload suivi)',
  findTrackedPrivatePayloads(['public/api/copernicus/mq/_private/forecast-full.json']).length === 1);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-priv-'));
fs.mkdirSync(path.join(tmp, '.github', 'workflows'), { recursive: true });
fs.writeFileSync(
  path.join(tmp, '.github', 'workflows', 'bad.yml'),
  'steps:\n  - run: git add public/api/copernicus/_private/forecast-full.json\n',
  'utf8'
);
const simulated = findWorkflowStagingViolations(tmp);
check('régression simulée détectée (workflow git add)', simulated.length === 1);
fs.rmSync(tmp, { recursive: true, force: true });

console.log('\n' + passed + ' assertions OK — la prévision premium n\'est plus exposée par git, et toute réintroduction est bloquée.\n');
