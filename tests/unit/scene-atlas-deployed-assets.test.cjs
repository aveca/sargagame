// tests/unit/scene-atlas-deployed-assets.test.cjs — non-régression SARG-SCENE-ASSET-20261203-MQ012 (#1602)
//
// Contexte : les médias de `public/scene-atlas/` (mp4/gif/png) sont `.gitignore`és
// (doctrine du dépôt : « on COMMIT le manifest + la galerie, PAS les médias » —
// .gitignore L121-123). Aucun déploiement ne les contient donc JAMAIS : mesuré en
// production le 2026-12-03 par sonde HTTP (lecture seule), `/scene-atlas/*.png` →
// 404 sur sargasses-martinique.com, sargasses-guadeloupe.com et sargazotulum.com,
// alors que `/scene-atlas/manifest.json` → 200 (le manifeste, lui, est versionné).
// `src/HomeHeroV2.jsx` chargeait pourtant 4 de ces PNG (photo hero + vignette de
// chaque carte plage) → icône d'image cassée dans le hero ET dans les 3 rails de
// plages, sur les 6 régions. Le préfixe était de surcroît faux : Vite copie
// `public/` à la RACINE de `dist/`, donc une URL `/public/…` est un 404 garanti.
//
// Ce test verrouille le correctif :
//   1. AUCUNE référence, depuis src/, vers un média gitignoré (scene-atlas,
//      cine-atlas, films) — sinon l'image cassée revient ;
//   2. AUCUNE URL runtime préfixée `/public/` — c'est un 404 structurel en prod ;
//   3. le manifeste scene-atlas reste intègre (ids uniques, phases, ratios,
//      durées, motif de nommage, pas de traversal) puisqu'il EST versionné ;
//   4. si l'arbre média est présent localement (cas du flux local/artefact),
//      TOUT média du manifeste doit exister sur disque — sinon l'artefact est
//      incomplet. Si l'arbre est absent (cas normal d'un checkout git), on
//      n'exige rien : c'est l'état attendu, pas un échec ;
//   5. le correctif n'a pas démoli la mise en page : les cadres encrés du hero
//      et des rails existent toujours dans HH_CSS.
// Lancement : node tests/unit/scene-atlas-deployed-assets.test.cjs

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');

let passed = 0;
function check(label, cond) {
  if (!cond) throw new Error('ÉCHEC : ' + label);
  passed++;
  console.log('  ✓ ' + label);
}

/* ── Outil : liste les fichiers source du client ──────────────────────────── */
function sourceFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { out.push(...sourceFiles(p)); continue }
    if (/\.(jsx?|tsx?)$/.test(e.name)) out.push(p);
  }
  return out;
}

/* ── Outil : retire les commentaires (bloc, ligne, JSX) ─────────────────────
   On ne teste QUE du code vivant : une mention dans un commentaire de doc ne
   casse rien en production, la rendre échouerait le test à tort. */
function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')            // blocs /* … */
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')          // ligne // … (épargne http://)
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, ' ');  // commentaire JSX {/* … */}
}

/* ── Outil : tous les littéraux de chaîne (quote, double-quote, backtick) ─── */
function stringLiterals(code) {
  const out = [];
  const re = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
  let m;
  while ((m = re.exec(code)) !== null) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  return out;
}

const files = sourceFiles(SRC);
check(`src/ contient des fichiers source (${files.length})`, files.length > 0);

/* ── 1 + 2. Interdits : média gitignoré, préfixe /public/ ─────────────────── */
const FORBIDDEN_MEDIA = [
  { re: /\/public\/(scene-atlas|cine-atlas|films)\//, why: 'chemin build-time passé en URL HTTP (jamais servi)' },
  { re: /^\/(scene-atlas|cine-atlas|films)\/.+\.(mp4|gif|png|webp|webm)$/, why: 'média gitignoré, jamais déployé (404 mesuré en prod)' },
];
const PUBLIC_PREFIX = /(^|["'`(\s])\/public\//;

let violations = [];
for (const f of files) {
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  const raw = fs.readFileSync(f, 'utf8');
  const live = stripComments(raw);
  for (const lit of stringLiterals(live)) {
    for (const { re, why } of FORBIDDEN_MEDIA) {
      if (re.test(lit)) violations.push(`${rel} → "${lit}" (${why})`);
    }
    if (PUBLIC_PREFIX.test(lit)) {
      // Exception légitime : un spécificateur d'import est résolu par Vite au
      // build, ce n'est pas une URL émise dans le DOM.
      const escaped = lit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const isImport = /(?:^|[\s;])(?:import|export)\s[^;]*["'`]/.test(live) && new RegExp('["\'`]' + escaped + '["\'`]').test(live)
        && new RegExp('(?:import|from)[^\\n]*["\'`]' + escaped).test(raw);
      if (!isImport) violations.push(`${rel} → "${lit}" (URL /public/ : 404 structurel en prod, Vite copie public/ à la racine de dist/)`);
    }
  }
}
check(`aucune référence à un média gitignoré ni à une URL /public/ (${violations.length} violation(s))`, violations.length === 0);
if (violations.length) console.log(violations.slice(0, 12).map(v => '      ✗ ' + v).join('\n'));

/* ── 3. Intégrité du manifeste (lui EST versionné, donc déployé) ─────────── */
const MANIFEST = path.join(ROOT, 'public/scene-atlas/manifest.json');
check('public/scene-atlas/manifest.json est versionné et déployé', fs.existsSync(MANIFEST));

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
check(`le manifeste est un tableau non vide (${manifest.length} entrées)`, Array.isArray(manifest) && manifest.length > 0);

const ids = manifest.map(e => e.id);
// 12 plages × 2 durées (micro/short) : la clé d'unicité est id+durée+ratio,
// pas l'id seul (sinon le test échouerait à tort sur un manifeste sain).
const clipKeys = manifest.map(e => `${e.id}-${e.duration}-${e.ratio}`);
check(`les clips sont uniques au triplet id+durée+ratio (${clipKeys.length} clips, ${new Set(clipKeys).size} distincts)`, new Set(clipKeys).size === clipKeys.length);
check(`chaque plage a ses 2 durées couvertes (${new Set(ids).size} plages)`, new Set(ids).size * 2 === ids.length);

const REQUIRED_KEYS = ['id', 'name', 'commune', 'island', 'phase', 'duration', 'ratio', 'poster', 'mp4', 'gif', 'domain'];
const PHASES = ['dawn', 'day', 'golden', 'night'];
const DURATIONS = ['micro', 'short'];
const NAMING = /^[a-z0-9-]+-[a-z0-9-]+-(micro|short)-(\d+x\d+)\.(png|gif|mp4)$/;
const DOMAINS = /^sargasses-(martinique|guadeloupe)\.com$|^sargazo(tulum|puntacana|maya|riviera)\.com$/;

let structOk = true, namingOk = true, traversalOk = true, domainsOk = true;
const msg = [];
for (const e of manifest) {
  for (const k of REQUIRED_KEYS) {
    if (typeof e[k] !== 'string' || e[k] === '') { structOk = false; msg.push(`entrée ${e.id || '?'} : clé "${k}" manquante/vide`); }
  }
  if (!PHASES.includes(e.phase)) { structOk = false; msg.push(`${e.id} : phase "${e.phase}" hors ${PHASES.join('/')}`); }
  if (!DURATIONS.includes(e.duration)) { structOk = false; msg.push(`${e.id} : durée "${e.duration}" hors ${DURATIONS.join('/')}`); }
  if (!/^\d+x\d+$/.test(e.ratio)) { structOk = false; msg.push(`${e.id} : ratio "${e.ratio}" invalide`); }
  if (typeof e.sec !== 'number' || !(e.sec > 0 && e.sec < 60)) { structOk = false; msg.push(`${e.id} : durée sec "${e.sec}" invalide`); }
  for (const k of ['poster', 'mp4', 'gif']) {
    if (!NAMING.test(e[k] || '')) { namingOk = false; msg.push(`${e.id}.${k} : nom "${e[k]}" hors motif (${NAMING})`); }
    if (/(^|\/)(\.\.|~)(\/|$)/.test(e[k] || '')) { traversalOk = false; msg.push(`${e.id}.${k} : traversal de chemin`); }
    if ((e[k] || '').includes('/')) { traversalOk = false; msg.push(`${e.id}.${k} : sous-dossier interdit`); }
  }
  if (!DOMAINS.test(e.domain || '')) { domainsOk = false; msg.push(`${e.id} : domaine "${e.domain}" hors des domaines du produit`); }
}
check('chaque entrée porte toutes les clés requises, avec phase/durée/ratio/sec valides', structOk);
check('les noms de médias suivent le motif <plage>-<phase>-<durée>-<ratio>.<ext>', namingOk);
check('aucun chemin de média ne traverse ni ne descend dans un sous-dossier', traversalOk);
check('chaque domaine annoncé est un domaine réel du produit (zéro invention)', domainsOk);
if (msg.length) console.log(msg.slice(0, 12).map(v => '      ✗ ' + v).join('\n'));

// Les ids du manifeste doivent exister dans la donnée produit (pas de plage fantôme)
const beachesList = path.join(ROOT, 'public/data/beaches-list.json');
if (fs.existsSync(beachesList)) {
  const known = new Set(JSON.parse(fs.readFileSync(beachesList, 'utf8')).map(b => b.id));
  const unknown = ids.filter(id => !known.has(id));
  check(`chaque plage du manifeste existe dans public/data/beaches-list.json (${unknown.length} inconnue(s))`, unknown.length === 0);
  if (unknown.length) console.log('      ✗ ' + unknown.slice(0, 12).join(', '));
}

/* ── 4. Cohérence locale conditionnelle (arbre média gitignoré) ──────────── */
const MEDIA_DIR = path.join(ROOT, 'public/scene-atlas');
const localMedia = fs.existsSync(MEDIA_DIR)
  ? fs.readdirSync(MEDIA_DIR).filter(f => /\.(mp4|gif|png|webp)$/.test(f))
  : [];

if (localMedia.length === 0) {
  console.log('  · arbre média absent localement (médias gitignorés) — cohérence disque non exigée, comme prévu par la doctrine du dépôt');
} else {
  const wanted = new Set();
  for (const e of manifest) for (const k of ['poster', 'mp4', 'gif']) wanted.add(e[k]);
  const present = new Set(localMedia);
  const missing = [...wanted].filter(w => !present.has(w));
  check(`tous les médias du manifeste sont présents sur disque (${missing.length} manquant(s))`, missing.length === 0);
  if (missing.length) console.log(missing.slice(0, 12).map(m => '      ✗ ' + m).join('\n'));
}

/* ── 5. La mise en page n'a pas été démolie par le correctif ─────────────── */
const hero = fs.readFileSync(path.join(SRC, 'HomeHeroV2.jsx'), 'utf8');
check('le cadre hero encré (.hh-hero-frame) existe toujours', /\.hh-hero-frame\{/.test(hero));
check('le halftone golden-hour du hero existe toujours', /\.hh-hero-halftone\{/.test(hero));
check('le badge île du hero a disparu (front B : nom une fois)', !/\.hh-hero-badge\{/.test(hero));
check('le cadre des rails (.hh-rail-card .frame) existe toujours', /\.hh-rail-card \.frame\{/.test(hero));
check('le CSS mort des images retirées a bien disparu', !/\.hh-hero-photo\{/.test(hero) && !/\.hh-rail-card \.pic\{/.test(hero));
check('aucun <img> ne pointe vers scene-atlas dans le hero', !/<img[^>]*scene-atlas/i.test(hero));
check('les cadres retirés sont marqués décoratifs (aria-hidden) — pas de doublon alt', /className="frame" aria-hidden="true"/.test(hero));

console.log('\n' + passed + ' assertions OK — aucune image scene-atlas cassée ne peut revenir depuis src/, et le manifeste déployé reste intègre.\n');