'use strict';

const { evaluateConditionsFreshness } = require('./conditions-freshness.cjs');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

/**
 * Render the static /plages-sans-sargasses SEO index.
 * Beach verdicts are emitted only when the actual ERDDAP observation timestamp
 * is within the public dated-verdict window (36 h, #2029). updatedAt and dataAgeMinutes are
 * deliberately ignored because they can describe publication/cache age only.
 */
function cleanBeachSections({
  payload,
  beaches,
  beachToSarg,
  slugify,
  now = Date.now(),
} = {}) {
  const freshness = evaluateConditionsFreshness(payload, null, now);
  const cleanByIsland = { mq: [], gp: [] };

  if (freshness.satelliteFresh && Array.isArray(beaches) && Array.isArray(payload?.levels)) {
    const levelsById = Object.fromEntries(
      payload.levels
        .filter(level => level && level.id != null)
        .map(level => [level.id, level])
    );

    for (const beach of beaches) {
      if (!beach || beach.id == null) continue;
      const slug = typeof slugify === 'function' ? slugify(beach.name || '') : '';
      const sargId = (beachToSarg && beachToSarg[beach.id]) || slug;
      const level = levelsById[sargId] || levelsById[beach.id];

      if (level && level.status === 'clean') {
        cleanByIsland[beach.island === 'gp' ? 'gp' : 'mq'].push({
          name: beach.name,
          commune: beach.commune,
          slug,
          score: typeof level.score === 'number' && Number.isFinite(level.score) ? level.score : null,
        });
      }
    }
  }

  for (const island of ['mq', 'gp']) {
    cleanByIsland[island].sort((a, b) => (b.score || 0) - (a.score || 0));
  }

  const totalClean = cleanByIsland.mq.length + cleanByIsland.gp.length;
  const summary = freshness.satelliteFresh
    ? `<p><strong>${escapeHtml(freshness.satelliteLabel)}.</strong> Nombre de plages classées propres dans cette observation : <strong>${totalClean}</strong>. Les listes ci-dessous se rapportent à cet horodatage.</p>`
    : `<p><strong>${escapeHtml(freshness.satelliteLabel)}.</strong> La sélection des plages propres est suspendue jusqu'à une observation satellite récente et vérifiable. Les anciens statuts et scores ne sont pas présentés comme actuels.</p>`;

  const renderList = (items) => items.map(beach =>
    `<li><a href="/plages/${escapeHtml(beach.slug)}/">${escapeHtml(beach.name)}</a> — ${escapeHtml(beach.commune)}` +
    (beach.score != null ? ` · score ${beach.score}/100` : '') +
    '</li>'
  ).join('');

  const mqList = cleanByIsland.mq.length
    ? `<h2>Martinique — Plages classées propres dans la dernière observation</h2><ul>${renderList(cleanByIsland.mq)}</ul>`
    : '';
  const gpList = cleanByIsland.gp.length
    ? `<h2>Guadeloupe — Plages classées propres dans la dernière observation</h2><ul>${renderList(cleanByIsland.gp)}</ul>`
    : '';

  return { summary, mqList, gpList, totalClean, satelliteFresh: freshness.satelliteFresh };
}

// Existing prices only (founder gate: never change here). CTA -> /offres/
// (commercialLine precedent in vite.config.js beach pages).
const PASS_CTA = `<p><strong>Partir sans deviner demain :</strong> prévisions 7 jours par plage et alertes dès qu'une observation arrive, avec le <a href="/offres/">Pass 7 jours à 7,99&nbsp;€</a> (30 jours : 14,99&nbsp;€). Un pass ne crée pas un verdict actuel : il couvre les prévisions et l'alerte à la prochaine lecture.</p>`;

function renderCleanBeachIndex(args = {}) {
  const { summary, mqList, gpList } = cleanBeachSections(args);
  return `<article><h1>Plages sans sargasses en Martinique et Guadeloupe — où se baigner aujourd'hui</h1>` +
    summary + mqList + gpList +
    `<p><strong>Avant de choisir une plage :</strong> consultez la <a href="/carte-sargasses/">carte</a>, l'<a href="/sargasses-aujourdhui/">état daté du jour</a> et l'horodatage de la dernière observation. Les observations satellite sont intermittentes et ne confirment pas à elles seules l'état du sable.</p>` +
    PASS_CTA +
    `<p><a href="/previsions/">Prévisions 7 jours par plage</a> · <a href="/alertes/">Alertes push</a> · <a href="/bulletin-sargasses-martinique/">Bulletin Martinique</a> · <a href="/bulletin-sargasses-guadeloupe/">Bulletin Guadeloupe</a></p></article>`;
}

/**
 * Render /sargasses-aujourdhui/ (high-intent "sargasses [lieu] aujourd'hui").
 * Same dated-verdict contract as the clean index: verdicts/scores only inside
 * the 36 h window, suspended (never relabelled current) beyond it.
 */
function renderTodayIndex(args = {}) {
  const { summary, mqList, gpList } = cleanBeachSections(args);
  return `<article><h1>Sargasses aujourd'hui en Martinique et Guadeloupe — où se baigner</h1>` +
    `<p>Vous cherchez une <strong>plage propre aujourd'hui</strong> en Martinique ou en Guadeloupe ? Voici le verdict <strong>daté</strong> de la dernière observation satellite, plage par plage : l'horodatage ci-dessous dit exactement de quand date la lecture.</p>` +
    summary + mqList + gpList +
    `<p><strong>Comment lire ce verdict :</strong> une plage classée propre l'est dans l'observation horodatée ci-dessus. Les passages satellite sont intermittents, l'état du sable peut changer entre deux lectures, et au-delà de 36&nbsp;h sans nouvelle observation la sélection est suspendue plutôt que présentée comme actuelle. Vérifiez aussi la <a href="/carte-sargasses/">carte datée</a> et la <a href="/plages-sans-sargasses/">liste complète des plages propres</a>.</p>` +
    PASS_CTA +
    `<p><a href="/previsions/">Prévisions 7 jours par plage</a> · <a href="/alertes/">Alertes push</a> · <a href="/meteo-sargasses-martinique/">Météo des sargasses Martinique</a> · <a href="/meteo-sargasses-guadeloupe/">Météo des sargasses Guadeloupe</a> · <a href="/sargasses-pres-de-moi/">Plages propres près de moi</a></p></article>`;
}

module.exports = { renderCleanBeachIndex, renderTodayIndex };
