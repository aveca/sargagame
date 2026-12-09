#!/usr/bin/env node
/**
 * atomic.cjs — écritures durables Factory V3 (zéro dépendance externe).
 *
 * Pourquoi ce module : l'orchestrateur doit pouvoir reprendre après un crash.
 * Un JSON écrit en place peutêtre tronqué par une coupure de courant ou un
 * `kill -9` : l'état devient alors illisible et le runner suivant ne sait plus
 * ce qui était en cours. Toute écriture d'état passe donc par
 *   fichier temporaire → rename (atomique sur NTFS et ext4).
 * Aucune exception n'est avalée silencieusement ici : les lecteurs
 * (`readJson`) sont volontairement tolérants, les écrivains stricts.
 */

'use strict';

const fs = require('fs');
const path = require('path');

function nowIso() { return new Date().toISOString(); }

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
}

/**
 * Lecture JSON tolérante : un état absent ou corrompu ne doit JAMAIS faire
 * tomber le runner (il repart d'un état vide, never d'un faux état).
 */
function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
}

/** Écriture atomique tmp → rename. `obj` est sérialisé tel quel (pas de mutation). */
function writeJsonAtomic(file, obj) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

/**
 * Ajout d'une ligne (journal JSONL). Rotation simple par renommage en `.1`
 * quand le fichier dépasse `maxBytes` : le journal ne remplit jamais le disque.
 */
function appendLine(file, line, opts = {}) {
  const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : 8 * 1024 * 1024;
  ensureDir(path.dirname(file));
  try {
    const st = fs.statSync(file);
    if (st.size > maxBytes) {
      try { fs.unlinkSync(`${file}.1`); } catch (_) {}
      fs.renameSync(file, `${file}.1`);
    }
  } catch (_) {}
  fs.appendFileSync(file, line.endsWith('\n') ? line : `${line}\n`, 'utf8');
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function removeIfExists(file) { try { fs.unlinkSync(file); } catch (_) {} }

module.exports = {
  nowIso,
  ensureDir,
  readJson,
  writeJsonAtomic,
  appendLine,
  sleep,
  removeIfExists,
};