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

  // Hero « commence par… » + CTA pass au-dessus de la ligne de flottaison,
  // parité avec les listes propres EN/ES (revue interface 2026-12-22 : en FR
  // le premier CTA pass était un lien texte de 19 px à ~1 500 px de scroll,
  // contre une carte hero + CTA pleine largeur dès ~350 px en EN/ES).
  // Prix existants uniquement, inchangés ; aucun verdict créé : le hero ne
  // fait que relayer la sélection datée ci-dessus, et disparaît avec elle
  // quand l'observation sort de la fenêtre 36 h.
  const bestLine = (items, islandLabel) => items.length
    ? `<p style="margin:0 0 6px"><strong>${islandLabel} :</strong> commence par <a href="/plages/${escapeHtml(items[0].slug)}/" style="color:#fff;font-weight:700">${escapeHtml(items[0].name)}</a> — ${escapeHtml(items[0].commune)}` +
      (items[0].score != null ? ` · score ${items[0].score}/100` : '') +
      ` (${items.length} plage${items.length > 1 ? 's' : ''} classée${items.length > 1 ? 's' : ''} propre${items.length > 1 ? 's' : ''})</p>`
    : '';
  const hero = freshness.satelliteFresh && totalClean > 0
    ? `<div style="background:#0b6e63;color:#fff;border-radius:16px;padding:16px;margin:0 0 16px">` +
      `<p style="margin:0 0 8px;font-size:19px;font-weight:800">Aujourd'hui, commence par la mieux notée</p>` +
      bestLine(cleanByIsland.mq, 'Martinique') +
      bestLine(cleanByIsland.gp, 'Guadeloupe') +
      `<a href="/offres/" style="display:block;background:#fff;color:#0b6e63;font-weight:800;text-align:center;border-radius:999px;padding:14px 16px;margin-top:12px;text-decoration:none">Pass 7 jours 7,99&nbsp;€ une fois · 30 jours 14,99&nbsp;€ →</a>` +
      `<p style="margin:10px 0 0;font-size:14px">Prévision 7 jours par plage et alerte dès qu'une nouvelle observation arrive. Un pass ne crée pas un verdict actuel : il couvre les jours qui viennent.</p></div>`
    : '';

  return {
    summary, hero, mqList, gpList, totalClean,
    satelliteFresh: freshness.satelliteFresh,
    satelliteLabel: freshness.satelliteLabel,
    bestMq: cleanByIsland.mq[0] || null,
    bestGp: cleanByIsland.gp[0] || null,
  };
}


// Partage daté + rituel sur les pages intent FR (aujourd'hui / plages
// propres) : baseline live 2026-12-22 = aucun partage en SSR sur ces pages,
// alors que home (#2090), prévisions (#2086) et fiches plage en ont un.
// Liens directs sans JS (l'article vit dans <noscript>) : WhatsApp/X/mail.
// Honnêteté : le texte partagé porte TOUJOURS l'étiquette d'observation
// datée ; sélection suspendue = aucune plage revendiquée propre, le partage
// dit la suspension. URL canonique MQ (contenu bi-îles, miroir GP exclu du
// swap aveugle). Cibles >=44px, contrastes >=4,5:1, focus visible.
// KPI J+7 (2026-12-29) : sessions utm_source=share sur ces 2 pages et
// clics /offres/ depuis elles, vs baseline 0 partage SSR. Rollback : revert.
function buildShareBlock({ pagePath, medium, satelliteFresh, satelliteLabel, bestMq, bestGp, totalClean }) {
  const shareUrl = 'https://sargasses-martinique.com' + pagePath
    + '?utm_source=share&utm_medium=' + medium + '&utm_campaign=dated_verdict';
  const best = (label, beach) => beach
    ? label + ' : ' + beach.name + (beach.score != null ? ' (score ' + beach.score + '/100)' : '')
    : null;
  const picks = [best('Martinique', bestMq), best('Guadeloupe', bestGp)].filter(Boolean);
  const text = satelliteFresh && totalClean > 0
    ? 'Plages classées propres (verdict daté) — ' + picks.join(' · ')
      + '. ' + satelliteLabel + '.'
    : 'Sélection des plages propres suspendue jusqu\'à une observation satellite récente. '
      + satelliteLabel + '.';
  const enc = encodeURIComponent(text + ' ' + shareUrl);
  const btn = 'display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 18px;border-radius:999px;border:2px solid #1b2522;font-weight:800;font-size:15px;line-height:1.2;text-decoration:none;box-sizing:border-box';
  return '<section class="sg-share-today" aria-label="Partager ce verdict daté">'
    + '<style>.sg-share-today a:focus-visible{outline:3px solid #1b6bff;outline-offset:3px}.sg-share-today a:hover{filter:brightness(1.06)}</style>'
    + '<h2>Partage le verdict daté</h2>'
    + '<p>Un nouveau composite satellite est publié chaque jour : envoie ce verdict daté à ton groupe, puis revérifie demain matin avant de partir.</p>'
    + '<p style="display:flex;flex-wrap:wrap;gap:10px;margin:14px 0">'
    + '<a href="https://wa.me/?text=' + enc + '" target="_blank" rel="noopener" style="' + btn + ';background:#0b6b3a;color:#ffffff">WhatsApp</a>'
    + '<a href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&amp;url=' + encodeURIComponent(shareUrl) + '" target="_blank" rel="noopener" style="' + btn + ';background:#1b2522;color:#ffffff">X</a>'
    + '<a href="mailto:?subject=' + encodeURIComponent('Sargasses : verdict daté Martinique et Guadeloupe') + '&amp;body=' + enc + '" style="' + btn + ';background:#ffffff;color:#1b2522">Email</a>'
    + '</p></section>';
}

// Existing prices only (founder gate: never change here). CTA -> /offres/
// (commercialLine precedent in vite.config.js beach pages).
const PASS_CTA = `<p><strong>Partir sans deviner demain :</strong> prévisions 7 jours par plage et alertes dès qu'une observation arrive, avec le <a href="/offres/">Pass 7 jours à 7,99&nbsp;€</a> (30 jours : 14,99&nbsp;€). Un pass ne crée pas un verdict actuel : il couvre les prévisions et l'alerte à la prochaine lecture.</p>`;

function renderCleanBeachIndex(args = {}) {
  const sections = cleanBeachSections(args);
  const { summary, hero, mqList, gpList } = sections;
  const share = buildShareBlock({ pagePath: '/plages-sans-sargasses/', medium: 'clean_index', ...sections });
  return `<article><h1>Plages sans sargasses en Martinique et Guadeloupe — où se baigner aujourd'hui</h1>` +
    summary + hero + mqList + gpList + share +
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
  const sections = cleanBeachSections(args);
  const { summary, hero, mqList, gpList } = sections;
  const share = buildShareBlock({ pagePath: '/sargasses-aujourdhui/', medium: 'today_index', ...sections });
  return `<article><h1>Sargasses aujourd'hui en Martinique et Guadeloupe — où se baigner</h1>` +
    `<p>Vous cherchez une <strong>plage propre aujourd'hui</strong> en Martinique ou en Guadeloupe ? Voici le verdict <strong>daté</strong> de la dernière observation satellite, plage par plage : l'horodatage ci-dessous dit exactement de quand date la lecture.</p>` +
    summary + hero + mqList + gpList + share +
    `<p><strong>Comment lire ce verdict :</strong> une plage classée propre l'est dans l'observation horodatée ci-dessus. Les passages satellite sont intermittents, l'état du sable peut changer entre deux lectures, et au-delà de 36&nbsp;h sans nouvelle observation la sélection est suspendue plutôt que présentée comme actuelle. Vérifiez aussi la <a href="/carte-sargasses/">carte datée</a> et la <a href="/plages-sans-sargasses/">liste complète des plages propres</a>.</p>` +
    PASS_CTA +
    `<p><a href="/previsions/">Prévisions 7 jours par plage</a> · <a href="/alertes/">Alertes push</a> · <a href="/meteo-sargasses-martinique/">Météo des sargasses Martinique</a> · <a href="/meteo-sargasses-guadeloupe/">Météo des sargasses Guadeloupe</a> · <a href="/sargasses-pres-de-moi/">Plages propres près de moi</a></p></article>`;
}

module.exports = { renderCleanBeachIndex, renderTodayIndex };
