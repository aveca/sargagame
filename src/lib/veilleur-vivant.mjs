/**
 * Le Veilleur vivant — récit animé du bandeau hero (HomeHeroV2), 6 domaines.
 *
 * Demande fondateur 2026-12-23 : « sites pas animés, pas amusant » →
 * storytelling + animation régulière journalière/saisonnière, à l'année.
 *
 * HONNÊTETÉ (moat produit, contrat daté 36 h inchangé) :
 *   - l'état du récit vient de l'ÂGE RÉEL de l'observation satellite
 *     (satelliteAgeHours, même source que le reste du hero) : frais < 12 h,
 *     daté 12–36 h, attente ≥ 36 h ou âge inconnu/futur. Jamais un verdict
 *     inventé, jamais « en direct » ;
 *   - le « moment » vient de l'horloge du visiteur (rituel matin/soir/nuit),
 *     le « chapitre » du calendrier (récit de saison) : ce sont des repères
 *     de récit, présentés comme tels, pas des mesures de sargasses ;
 *   - aucune quantité, aucun score, aucune prévision n'est produite ici.
 */

const COPY = {
  fr: {
    phrases: {
      frais: [
        "Le Veilleur vient de lire la mer.",
        "Lecture fraîche : la plage du jour est juste en dessous.",
        "Je veille depuis l'orbite, toi tu choisis ta baignade.",
      ],
      date: [
        "Le Veilleur garde la dernière lecture, datée.",
        "Aucun verdict inventé : l'âge de la mesure est affiché.",
        "Nouvelle lecture chaque jour — reviens demain matin.",
      ],
      attente: [
        "Le Veilleur attend la prochaine mesure.",
        "Pendant l'attente, aucun verdict n'est inventé.",
        "La carte garde la dernière mesure, avec sa date.",
      ],
    },
    chapters: {
      alizes: "Récit de saison : chapitre des alizés",
      reveil: "Récit de saison : chapitre du réveil des courants",
      derive: "Récit de saison : chapitre de la grande dérive",
      calme: "Récit de saison : chapitre du retour au calme",
    },
    moments: {
      matin: "rituel du matin",
      jour: "veille de mi-journée",
      soir: "veille du soir",
      nuit: "veille de nuit",
    },
  },
  en: {
    phrases: {
      frais: [
        "The Watcher has just read the sea.",
        "Fresh reading: today's beach is right below.",
        "I watch from orbit, you pick your swim.",
      ],
      date: [
        "The Watcher keeps the last reading, dated.",
        "No invented verdict: the reading's age is shown.",
        "A new reading every day — come back tomorrow morning.",
      ],
      attente: [
        "The Watcher is waiting for the next reading.",
        "While waiting, no verdict is invented.",
        "The map keeps the last reading, with its date.",
      ],
    },
    chapters: {
      alizes: "Season story: chapter of the trade winds",
      reveil: "Season story: chapter of the waking currents",
      derive: "Season story: chapter of the great drift",
      calme: "Season story: chapter of the returning calm",
    },
    moments: {
      matin: "morning ritual",
      jour: "midday watch",
      soir: "evening watch",
      nuit: "night watch",
    },
  },
  es: {
    phrases: {
      frais: [
        "El Vigía acaba de leer el mar.",
        "Lectura fresca: la playa del día está justo debajo.",
        "Yo vigilo desde la órbita, tú eliges tu baño.",
      ],
      date: [
        "El Vigía guarda la última lectura, con fecha.",
        "Sin veredicto inventado: se muestra la antigüedad.",
        "Nueva lectura cada día: vuelve mañana por la mañana.",
      ],
      attente: [
        "El Vigía espera la próxima medición.",
        "Durante la espera, no se inventa ningún veredicto.",
        "El mapa guarda la última medición, con su fecha.",
      ],
    },
    chapters: {
      alizes: "Relato de temporada: capítulo de los alisios",
      reveil: "Relato de temporada: capítulo del despertar de las corrientes",
      derive: "Relato de temporada: capítulo de la gran deriva",
      calme: "Relato de temporada: capítulo del regreso a la calma",
    },
    moments: {
      matin: "ritual de la mañana",
      jour: "vigilia del mediodía",
      soir: "vigilia de la tarde",
      nuit: "vigilia nocturna",
    },
  },
}

/* Chapitre de saison par mois calendaire (0 = janvier). Récit, pas mesure. */
export function vivantChapter(month) {
  if (month === 11 || month <= 2) return "alizes" // déc.–mars
  if (month <= 5) return "reveil" // avr.–juin
  if (month <= 8) return "derive" // juil.–sept.
  return "calme" // oct.–nov.
}

/* Moment du rituel par heure locale du visiteur. */
export function vivantMoment(hour) {
  if (hour >= 5 && hour < 11) return "matin"
  if (hour >= 11 && hour < 17) return "jour"
  if (hour >= 17 && hour < 21) return "soir"
  return "nuit"
}

/* État honnête depuis l'âge réel de l'observation (heures). */
export function vivantState(ageH) {
  if (typeof ageH !== "number" || !Number.isFinite(ageH) || ageH < 0) return "attente"
  if (ageH < 12) return "frais"
  if (ageH < 36) return "date"
  return "attente"
}

const PUPIL = {
  matin: { x: -2.4, y: -1.2 },
  jour: { x: 0, y: -2 },
  soir: { x: 2.4, y: -0.6 },
  nuit: { x: 1.2, y: 1.4 },
}

export function vivantScene({ ageH, now = new Date(), lang = "fr" } = {}) {
  const copy = COPY[lang] || COPY.fr
  const state = vivantState(ageH)
  const moment = vivantMoment(now.getHours())
  const chapter = vivantChapter(now.getMonth())
  return {
    state,
    moment,
    chapter,
    phrases: copy.phrases[state],
    chapterLabel: copy.chapters[chapter],
    momentLabel: copy.moments[moment],
    pupil: PUPIL[moment],
  }
}
