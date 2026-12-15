/**
 * Classement des plages affichées dans le hero d'accueil (HomeHeroV2).
 *
 * Source : la liste `allBeaches` DÉJÀ mappée du parent (Sargasses_PROD) —
 * chaque entrée porte id/name/commune/island/status/score/afai. On ne rejoint
 * JAMAIS les `levels` erddap (ids slugs « grande-anse ») avec beaches-list
 * (ids « mq014 ») ici : cette jointure naïve rendait le hero vide à 100 %
 * (mesuré 2026-12-12 : 0/21 ids communs → 0 carte rendue).
 *
 * Filtre : seules les plages avec un nom, un état et un score numériques
 * (jamais d'« afai undefined » ni de carte fantôme). Tri : score décroissant.
 */
export function rankBeachesForHero(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((b) => b && b.id && b.name && b.status && b.score != null && Number.isFinite(Number(b.score)))
    .slice()
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
}
