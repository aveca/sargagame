'use strict';

// Contrat d'horodatage des bancs (sargassum-banks.json), aligné sur celui de
// sargassum.json : l'observation satellite (erddapTimestamp) est la référence,
// pas updatedAt (heure de génération). Les bancs portent des positions et des
// dérives 24-72 h : réutilisés sans contrôle d'âge, ils peuvent annoncer une
// « arrivée » calculée depuis des positions périmées. Fail-closed : un âge
// invérifiable n'est jamais considéré comme frais.

const { satelliteFreshness } = require('./satellite-freshness.cjs');

// Le pipeline tourne ~4x/j (toutes les ~6 h). 12 h = deux runs manqués :
// au-delà, les positions/dérives des bancs ne décrivent plus l'état actuel.
const MAX_BANKS_AGE_HOURS = 12;

// Champs de fraîcheur à publier dans le payload (mêmes clés que sargassum.json).
function banksFreshnessFields(erddapTimestamp, now = Date.now()) {
  const { dataAgeMinutes, stale } = satelliteFreshness(erddapTimestamp, now);
  return {
    source: erddapTimestamp ? 'erddap-live' : 'unknown',
    erddapTimestamp: erddapTimestamp || null,
    dataAgeMinutes,
    stale,
  };
}

// Décide si le fichier du run précédent peut nourrir le signal d'arrivée du
// forecast. Deux âges distincts : l'observation (stale, seuil public 36 h) et
// la génération du fichier (updatedAt, seuil 12 h = 2 runs manqués).
function banksUsableForArrival(payload, now = Date.now()) {
  if (!payload || !Array.isArray(payload.banks) || !payload.banks.length) {
    return { usable: false, reason: 'empty' };
  }

  // stale est une métadonnée sérialisée/cachable, pas une preuve de fraîcheur.
  // stale:false ne peut jamais prouver la fraîcheur : recalculer depuis ERDDAP.
  // stale:true reste un veto conservateur (invalidation explicite déjà publiée).
  const stale = payload.stale === true || satelliteFreshness(payload.erddapTimestamp, now).stale;
  if (stale) return { usable: false, reason: 'satellite-stale-or-unverified' };

  const generated = Date.parse(String(payload.updatedAt ?? ''));
  if (!Number.isFinite(generated) || !Number.isFinite(now)) {
    return { usable: false, reason: 'unverified-generation-age' };
  }
  const ageMinutes = (now - generated) / 60_000;
  // Tolérance 5 min : updatedAt est écrit par la même machine que la lecture,
  // un léger décalage d'horloge ne doit pas invalider un fichier frais.
  if (ageMinutes < -5) return { usable: false, reason: 'generation-in-future' };
  if (ageMinutes > MAX_BANKS_AGE_HOURS * 60) return { usable: false, reason: 'generation-too-old' };
  return { usable: true, reason: 'fresh', ageMinutes: Math.round(ageMinutes) };
}

module.exports = { MAX_BANKS_AGE_HOURS, banksFreshnessFields, banksUsableForArrival };
