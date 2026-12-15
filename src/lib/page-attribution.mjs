/**
 * page-attribution.mjs — SARG-1533 : attribuer chaque événement funnel à la
 * page qui l'a émis (`params.page`), pour que le funnel Supabase sache sur
 * quelle page régionale un paywall, un CTA ou un début de checkout est
 * réellement déclenché.
 *
 * Contrat :
 *  - ne JAMAIS écraser une valeur `page` fournie explicitement par l'appelant ;
 *  - n'ajouter que le chemin (pathname), jamais le query string (aucun
 *    paramètre d'URL ne doit fuiter dans l'analytics) ;
 *  - pathname absent/vide/non-texte → objet copié sans attribution (fail-safe) ;
 *  - ne mute jamais l'objet d'entrée.
 */
export function withPageAttribution(params, pathname) {
  const p = { ...(params || {}) }
  if (p.page == null && typeof pathname === 'string' && pathname.length > 0) {
    p.page = pathname
  }
  return p
}
