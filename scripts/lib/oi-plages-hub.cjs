'use strict'

/**
 * oi-plages-hub.cjs
 * SARG-PE2027-D7-MQ-01 puis SARG-PE2027-D7-GP-01 (Phase D, cycle D7) — le hub
 * /plages/ migre région par région sous Ocean Intelligence : Martinique (D7-MQ),
 * puis Guadeloupe (D7-GP).
 *
 * Contrat verrouillé :
 *  - la branche historique (région non listée dans OI_MIGRATED_REGIONS)
 *    reproduit À L'OCTET le gabarit d'origine de vite.config.js : aucun autre
 *    domaine ne change ;
 *  - la branche Ocean Intelligence ne consomme QUE des primitives et des
 *    tokens --oi-* existants (var() uniquement, aucune redéfinition) ;
 *  - aucun contenu scientifique n'est inventé ni modifié : mêmes liens de
 *    plage, mêmes statuts (mêmes mots), même résumé de statuts, même
 *    horodatage d'observation, même nombre de plages.
 *
 * Le hub est servi par le shell SPA : en JS actif, l'article <noscript> est
 * remonté dans #root (SSR_EDITORIAL_ARTICLE), donc le scope `.oi` est porté
 * par un conteneur INTÉRIEUR à <article> (l'innerHTML seul est remonté).
 */

// ── Régions migrées (D7) ───────────────────────────────────────────────────
// Une région n'entre ici qu'avec sa preuve d'isolation build (seule sa sortie
// change), ses captures réelles et ses contrastes mesurés. Verrouillé par
// tests/unit/oi-plages-hub.test.cjs : toute extension exige de mettre à jour
// ce test (mutation GP-only).
const OI_MIGRATED_REGIONS = new Set(['mq', 'gp'])


// ── Branche historique : gabarit EXACT de vite.config.js avant D7 ──────────
const LEGACY_STATUS_BADGE = (st) => {
  if (st === 'clean') return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#dcfce7;color:#16a34a;font-size:12px;font-weight:600">Propre</span>'
  if (st === 'moderate') return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#fef3c7;color:#b87a00;font-size:12px;font-weight:600">Modéré</span>'
  if (st === 'avoid') return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#fee2e2;color:#e8522a;font-size:12px;font-weight:600">À éviter</span>'
  return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#f1f5f9;color:#475569;font-size:12px;font-weight:600">À vérifier</span>'
}

function renderLegacyArticle({ island, beachCount, communeGroups, statusById, statusSummary, observationLabel }) {
  let communeListHtml = ''
  for (const group of communeGroups) {
    const beachLinks = group.beaches.map(b => {
      const st = statusById[b.id] || null
      return `<li style="padding:6px 0"><a href="/plages/${b.slug}/" style="color:#0D0D0D;text-decoration:none;font-weight:500">${b.name}</a> ${LEGACY_STATUS_BADGE(st)}</li>`
    }).join('')
    communeListHtml += `<h2 style="margin:28px 0 8px;font-size:18px;color:#0D0D0D">${group.commune}</h2><ul style="list-style:none;padding:0">${beachLinks}</ul>`
  }
  return `<article style="max-width:700px;margin:0 auto;padding:24px 16px;font-family:system-ui,sans-serif"><h1 style="font-size:26px;margin-bottom:8px">Toutes les plages de ${island}</h1><p style="color:#686868;margin-bottom:24px">${beachCount} plages suivies par satellite. ${statusSummary} ${observationLabel}</p>${communeListHtml}<nav style="margin-top:32px;padding-top:16px;border-top:1px solid #eee"><a href="/carte-sargasses/" style="color:#8A6A00;font-weight:600;margin-right:16px">Carte des sargasses</a><a href="/alertes/" style="color:#8A6A00;font-weight:600">Alertes sargasses</a></nav></article>`
}

// ── Branche Ocean Intelligence (Dark = identité régionale par défaut) ─────
// Le sens d'un statut n'est jamais porté par la couleur seule : le mot reste.
const OI_STATUS_PILL = {
  clean: { modifier: 'oi-pill--ok', label: 'Propre' },
  moderate: { modifier: 'oi-pill--warn', label: 'Modéré' },
  avoid: { modifier: 'oi-pill--bad', label: 'À éviter' },
}
const OI_STATUS_FALLBACK = { modifier: 'oi-pill--neutral', label: 'À vérifier' }

function renderOiPill(st) {
  const s = OI_STATUS_PILL[st] || OI_STATUS_FALLBACK
  return `<span class="oi-pill ${s.modifier}">${s.label}</span>`
}

/**
 * CSS de composition du hub : uniquement des var(--oi-*) existants.
 * Aucune couleur brute, aucune taille de texte hors tokens.
 */
const OI_HUB_CSS = `
.oi-hub{min-height:100vh;background:var(--oi-bg)}
/* Le shell monte l'article dans .sg-sr-art (fond blanc + padding INLINE) : sur
   le hub migré seulement, on rend la page au design system. !important requis
   face au style inline; les encoches safe-area restent respectées. Aucun autre
   écran n'est touché (la règle ne s'applique que si .oi-hub est présent). */
.sg-sr-art:has(.oi-hub){background:var(--oi-bg)!important;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)!important}
.oi-hub__communes{display:grid;gap:var(--oi-s-3);grid-template-columns:1fr}
@media (min-width:768px){.oi-hub__communes{grid-template-columns:repeat(2,1fr)}}
@media (min-width:920px){.oi-hub__communes{grid-template-columns:repeat(3,1fr)}}
.oi-hub ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.oi-hub li{display:flex;align-items:center;justify-content:space-between;gap:var(--oi-s-3);padding:2px 0;border-bottom:1px solid var(--oi-line)}
.oi-hub li:last-child{border-bottom:0}
.oi-hub li a{display:inline-flex;align-items:center;min-height:var(--oi-target);color:var(--oi-ink);text-decoration:none;font-weight:600}
.oi-hub li a:hover{color:var(--oi-accent)}
.oi-hub__nav{padding-top:var(--oi-s-4);border-top:1px solid var(--oi-line)}
/* Le shell monte l'article dans .sg-sr-art : ses règles h1/a (0,1,1) passent
   devant .oi-h1 (0,1,0) et .oi-btn--ghost (0,1,0). On rétablit le contrat OI
   avec une spécificité supérieure mesurée (h1 800 -> 400, lien 3,76:1 -> AA). */
.oi-hub .oi-h1{font-weight:400}
.oi-hub .oi-btn--ghost{color:var(--oi-ink)}
.oi-hub .oi-btn--ghost:hover{color:var(--oi-ink);background:var(--oi-surface-2)}
`

function renderOiArticle({ island, beachCount, communeGroups, statusById, statusSummary, observationLabel }) {
  const groupsHtml = communeGroups.map(group => {
    const items = group.beaches.map(b => {
      const st = statusById[b.id] || null
      return `<li><a href="/plages/${b.slug}/">${b.name}</a> ${renderOiPill(st)}</li>`
    }).join('')
    return `<section class="oi-card oi-card--flat oi-stack"><h2 class="oi-h3">${group.commune}</h2><ul>${items}</ul></section>`
  }).join('')
  return `<article><div class="oi oi-hub"><div class="oi-page oi-stack oi-stack--lg"><header class="oi-stack"><h1 class="oi-h1">Toutes les plages de ${island}</h1><p class="oi-lead">${beachCount} plages suivies par satellite. ${statusSummary} ${observationLabel}</p><p><a class="oi-btn oi-btn--primary" href="/offres/?utm_source=plages_hub">Prévision 7 jours + alerte si ta plage bascule →</a></p></header><div class="oi-hub__communes">${groupsHtml}</div><nav class="oi-row oi-wrap oi-hub__nav" aria-label="Navigation du hub"><a class="oi-btn oi-btn--ghost oi-btn--sm" href="/carte-sargasses/">Carte des sargasses</a><a class="oi-btn oi-btn--ghost oi-btn--sm" href="/alertes/">Alertes sargasses</a></nav></div></div></article>`
}

/**
 * Rend l'article du hub /plages/.
 * @param {object} opts
 * @param {string} opts.regionId  id de région ('mq' | 'gp' | 'florida' | …) ;
 *   seule une région de OI_MIGRATED_REGIONS reçoit le rendu Ocean Intelligence
 * @param {string} opts.island 'Martinique' | 'Guadeloupe'
 * @param {number} opts.beachCount nombre de plages de la région
 * @param {Array<{commune:string, beaches:Array<{id:string,slug:string,name:string}>}>} opts.communeGroups
 * @param {Record<string,string|null>} opts.statusById statuts validés (jamais inventés)
 * @param {string} opts.statusSummary résumé honnête des statuts
 * @param {string} opts.observationLabel horodatage de l'observation
 */
function renderPlagesHubArticle(opts) {
  return OI_MIGRATED_REGIONS.has(opts.regionId) ? renderOiArticle(opts) : renderLegacyArticle(opts)
}

module.exports = {
  renderPlagesHubArticle,
  renderLegacyArticle,
  renderOiArticle,
  OI_MIGRATED_REGIONS,
  OI_HUB_CSS,
}
