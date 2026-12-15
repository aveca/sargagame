'use strict';

const STATUSES = Object.freeze({
  FRESH_AND_PUBLISHED: 'FRESH_AND_PUBLISHED',
  NO_NEW_OBSERVATION: 'NO_NEW_OBSERVATION',
  BLOCKED_STALE_SOURCE: 'BLOCKED_STALE_SOURCE',
  FAILED_VALIDATION: 'FAILED_VALIDATION',
  FAILED_PUBLISH: 'FAILED_PUBLISH',
});

function classifyPublicationStatus(input = {}) {
  const {
    gateStatus,
    erddapOutcome,
    source,
    gateOutcome,
    publishOutcome,
    publishChanged,
    publishMerged,
    publishMergeSha,
  } = input;

  if (gateStatus === STATUSES.BLOCKED_STALE_SOURCE) {
    return STATUSES.BLOCKED_STALE_SOURCE;
  }
  if (
    erddapOutcome !== 'success' ||
    !['erddap-live', 'copernicus'].includes(source) ||
    gateOutcome !== 'success'
  ) {
    return STATUSES.FAILED_VALIDATION;
  }
  if (publishOutcome === 'failure') {
    return STATUSES.FAILED_PUBLISH;
  }
  if (publishOutcome === 'skipped') {
    return STATUSES.NO_NEW_OBSERVATION;
  }
  if (publishOutcome !== 'success') {
    return STATUSES.FAILED_VALIDATION;
  }
  if (publishChanged === false) {
    return STATUSES.NO_NEW_OBSERVATION;
  }
  if (publishChanged !== true) {
    return STATUSES.FAILED_VALIDATION;
  }
  // Le script de publication expose false lorsque main porte déjà une
  // observation >= candidate : c'est un no-op scientifique, pas un échec.
  // Une valeur absente reste ambiguë et échoue en mode fail-closed.
  if (publishMerged === false) {
    return STATUSES.NO_NEW_OBSERVATION;
  }
  if (publishMerged !== true) {
    return STATUSES.FAILED_PUBLISH;
  }
  // Un booléen seul ne prouve pas une fusion : exiger le SHA retourné par
  // l'API GitHub après le merge réel. La nouveauté du timestamp est contrôlée
  // en amont par decideAgainstLive avant l'appel de merge.
  if (typeof publishMergeSha !== 'string' || !/^[a-f0-9]{40}$/i.test(publishMergeSha)) {
    return STATUSES.FAILED_PUBLISH;
  }
  return STATUSES.FRESH_AND_PUBLISHED;
}

module.exports = { STATUSES, classifyPublicationStatus };
