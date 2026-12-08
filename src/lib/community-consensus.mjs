/**
 * Consensus communautaire — escalade du verdict satellite UNIQUEMENT sur signal FRAIS.
 *
 * POURQUOI CE FICHIER : l'escalade « signalements » (Sargasses_PROD.jsx, rendu critique
 * différé de 3 s inclus) ne regardait que les compteurs pondérés `total`. Or ces poids
 * se désintègrent avec le temps MAIS un snapshot figé les conserve à vie :
 * `scripts/automation/aggregate-app-reports.cjs` garde le fichier existant quand
 * l'endpoint Apps Script échoue (« on garde le fichier existant »). Défaut mesuré en
 * production le 2026-12-06 sur sargasses-martinique.com : `app-reports.json` figé au
 * 2026-06-21 (dernier signalement 2026-06-10, soit 178 jours) faisait afficher
 * « Sargasses modérées » sur la Plage des Salines alors que la mesure satellite du jour
 * disait `clean` (afai 0,05) — et la pastille, orange, ne portait aucune attribution.
 * Le même payload exposait pourtant `recent24h` et `prev24_48h` à 0 partout.
 *
 * RÈGLE (cohérente avec le terrain, fenêtre 48 h tenue par le fondateur) : un consensus
 * n'escalade le statut satellite que si le payload porte un signalement daté de moins
 * de 48 h (`recent24h` + `prev24_48h`). Absence de bacins de fraîcheur, bacins vides ou
 * réponse malformée => null => satellite pur. On n'invente jamais un niveau, on ne
 * prolonge jamais un niveau au-delà de sa preuve.
 *
 * Format d'entrée (identique pour app-reports.json, fb-reports.json et le live Apps
 * Script /beach_reports, fusionné côté front) :
 *   { clean, moderate, avoid, total, recent24h:{clean,moderate,avoid},
 *     prev24_48h:{clean,moderate,avoid}, ... }
 */

/** Fenêtre de fraîcheur d'un signalement, en heures (même fenêtre que le terrain). */
export const COMMUNITY_FRESH_WINDOW_HOURS = 48;

function num(v) {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Masse de signalements datés de moins de 48 h (fraîcheur réelle du payload).
 * Les deux bacins du producteur ; un champ absent compte 0 (fail-closed).
 */
export function communityRecentCount(counts) {
  if (!counts || typeof counts !== 'object') return 0;
  let fresh = 0;
  for (const bucket of ['recent24h', 'prev24_48h']) {
    const b = counts[bucket];
    if (!b || typeof b !== 'object') continue;
    fresh += num(b.clean) + num(b.moderate) + num(b.avoid);
  }
  return fresh;
}

/**
 * Consensus à appliquer, ou `null` s'il ne doit RIEN changer au statut satellite.
 * Seuil de consensus inchangé (`total >= 2`, ~2 signalements récents) : seules les
 * preuves trop anciennes sont écartées, pas le dispositif.
 */
export function communityFreshConsensus(counts) {
  if (!counts || typeof counts !== 'object') return null;
  const clean = num(counts.clean);
  const moderate = num(counts.moderate);
  const avoid = num(counts.avoid);
  const total = counts.total != null ? num(counts.total) : clean + moderate + avoid;
  if (!(total >= 2)) return null; // pas de consensus (même garde qu'avant)
  if (communityRecentCount(counts) <= 0) return null; // snapshot figé => satellite pur
  return avoid >= moderate && avoid >= clean
    ? 'avoid'
    : moderate >= clean
      ? 'moderate'
      : 'clean';
}