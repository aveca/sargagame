'use strict';

// Entrée « bancs » des outils offline (backtest-forecast --reforecast,
// beached-calibrate) : eux aussi lisent sargassum-banks.json, mais ils étaient
// restés hors de la garde du chemin en ligne (#1742). Le contrat est le même :
// l'observation ERDDAP (seuil public 36 h) et la génération du fichier
// (MAX_BANKS_AGE_HOURS = 12 h) bornent l'usage des positions/dérives ; au-delà,
// un signal d'arrivée serait bâti sur du périmé.
//
// Deux règles en plus du contrat en ligne :
// - lecture fail-closed : un fichier absent/illisible/de forme invalide n'est
//   JAMAIS assimilé à « aucun bancs » en silence ;
// - l'observation est recalculée depuis erddapTimestamp, jamais lue dans le
//   booléen sérialisé `stale` (métadonnée cachable qui peut contredire la
//   donnée), puis l'âge de génération est délégué au contrat existant.
//
// Un tableau `banks` vide est un état légitime (aucun banc flottant) : le
// signal d'arrivée est simplement absent, pas périmé.
const fs = require('fs');
const { satelliteFreshness } = require('./satellite-freshness.cjs');
const { banksUsableForArrival } = require('./banks-freshness.cjs');

function refused(reason, message) {
  return { usable: false, reason, banks: [], ageMinutes: null, message };
}

function loadBanksForOfflineTool(filePath, now = Date.now()) {
  let payload;
  try {
    payload = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (_) {
    return refused('unreadable', 'fichier bancs absent ou illisible');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Array.isArray(payload.banks)) {
    return refused('invalid-shape', 'payload bancs sans tableau banks');
  }
  if (payload.banks.length === 0) {
    return { usable: true, reason: 'empty', banks: [], ageMinutes: null, message: 'aucun banc flottant (signal d’arrivée vide, pas périmé)' };
  }
  if (satelliteFreshness(payload.erddapTimestamp, now).stale) {
    return refused('satellite-stale-or-unverified', 'observation satellite périmée ou d’âge invérifiable');
  }
  const verdict = banksUsableForArrival(payload, now);
  if (!verdict.usable) {
    return refused(verdict.reason, `bancs non utilisables (${verdict.reason})`);
  }
  return { usable: true, reason: 'fresh', banks: payload.banks, ageMinutes: verdict.ageMinutes, message: null };
}

module.exports = { loadBanksForOfflineTool };
