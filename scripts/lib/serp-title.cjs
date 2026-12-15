/**
 * serp-title.cjs — titres bornés pour l'affichage SERP.
 *
 * POURQUOI (mesuré 2026-12-15) : les fiches plage MQ/GP construisaient leur
 * <title> par concaténation libre (`Sargasses <nom> aujourd'hui (<île>) —
 * état en temps réel`) → jusqu'à 88 caractères, tronqués par Google au
 * milieu d'un segment. La description, elle, était déjà bornée
 * (clampDesc) ; le titre ne l'était pas.
 *
 * CONTRAT :
 *   - jamais plus de SERP_TITLE_MAX caractères (idempotent si déjà court) ;
 *   - on coupe au dernier espace, jamais en plein mot ; une parenthèse
 *     ouvrante orpheline et la ponctuation pendante sont retirées ;
 *   - pour une fiche plage, on dégrade d'abord le suffixe (« aujourd'hui »,
 *     puis l'île) au lieu de rogner le nom : le nom identifie la plage.
 */
'use strict'

const SERP_TITLE_MAX = 62

// Coupe au dernier espace ≤ max. Même esprit que smartTrim de
// region-seo-pages.cjs (audit 2026-06-10 : titres coupés « …Live Beach St »).
function trimAtWord(s, max = SERP_TITLE_MAX) {
  s = String(s || '').replace(/\s+/g, ' ').trim()
  if (s.length <= max) return s
  let cut = s.slice(0, max + 1)
  const sp = cut.lastIndexOf(' ')
  cut = sp > max * 0.55 ? cut.slice(0, sp) : cut.slice(0, max)
  cut = cut.replace(/\s*\([^)]*$/, '')
  return cut.replace(/[\s—–·,;:&|-]+$/, '')
}

// Premier candidat qui rentre dans la borne ; sinon le dernier, coupé proprement.
function firstBounded(candidates, max = SERP_TITLE_MAX) {
  const list = candidates.filter(Boolean)
  for (const c of list) if (c.length <= max) return c
  return trimAtWord(list[list.length - 1] || '', max)
}

// Titre d'une fiche plage : le nom reste toujours entier (données actuelles :
// nom ≤ 32 ch), on sacrifie d'abord « aujourd'hui », puis l'île.
function beachTitle(name, island, enrichment = null, max = SERP_TITLE_MAX) {
  if (enrichment) return trimAtWord(enrichment, max)
  const base = `Sargasses ${name}`
  return firstBounded([
    `${base} aujourd'hui (${island})`,
    `${base} (${island})`,
    `${base} aujourd'hui`,
    base,
  ], max)
}

module.exports = { SERP_TITLE_MAX, trimAtWord, firstBounded, beachTitle }
