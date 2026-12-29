import React, { useEffect, useMemo, useRef, useState } from 'react'
import { beachPageUrl } from './lib/slug-resolver.js'
import { getBeachRecommendation, matchesRegion } from './lib/trouve-plage-recommendation.js'
import { formatObservationTimestamp } from './lib/format-freshness.mjs'
import { resolveBeachPhotoSet } from './lib/beach-photo.js'
import './TrouvePlage.css'

// SARG-PE2027-D2 : la recherche de plage remplace l'ancien panneau d'entrée à
// deux boutons (le CTA de la carte menait à un parcours sans recherche).
// Rollback ?tpsearch=0 → ancien panneau, aucun autre comportement changé.
const TP_SEARCH_OFF = (() => {
  try { return /[?&]tpsearch=0/.test(window.location.search) } catch (_) { return false }
})()

const COPY = {
  fr: {
    eyebrow: 'LE VEILLEUR · RECOMMANDATION PERSONNELLE',
    title: 'Trouve ta plage idéale',
    subtitle: 'Une recommandation concrète, fondée sur la dernière observation satellite disponible.',
    useLocation: 'Trouver près de moi', manual: 'Choisir une plage', locationBusy: 'Recherche des plages à proximité…', privacy: 'La position est facultative. Elle sert uniquement à classer les plages proches dans cette session.',
    close: 'Fermer et revenir à la carte', photoCaption: 'Photo de la plage · pas une mesure satellite', verdictDated: 'Verdict daté',
    resultEyebrow: 'MEILLEURE OPTION DISPONIBLE', recommendedTitle: 'La meilleure option disponible', selectedEyebrow: 'ÉTAT DE LA PLAGE CHOISIE', selectedTitle: 'Statut actuel de cette plage',
    clean: 'Propre', moderate: 'Modéré', avoid: 'À éviter', score: 'Score plage',
    observed: 'Observation satellite', why: 'Pourquoi ce choix',
    whyCopy: 'Cette plage ressort selon son statut et son score actuels. Le statut peut changer après une nouvelle observation.',
    planB: 'Une alternative', planBHint: 'À comparer avant de partir',
    chooseTitle: 'Choisir une plage de la région', chooseLabel: 'Plage',
    choosePlaceholder: 'Sélectionner une plage…', showResult: 'Voir son état', back: 'Retour',
    searchLabel: 'Rechercher une plage', searchPlaceholder: 'Nom de plage ou commune…', clearSearch: 'Effacer la recherche',
    searchCount: n => n + (n === 1 ? ' plage trouvée' : ' plages trouvées'),
    searchEmpty: 'Aucune plage ne correspond. Essaie un autre nom ou une autre commune.',
    resultsTitle: 'Résultats de recherche',
    map: 'Explorer toutes les plages',
    noBeachesTitle: 'Aucune plage disponible', noBeaches: 'La liste des plages de cette région est indisponible.',
    noObservationTitle: 'Pas d’observation satellite datée',
    noObservation: 'Nous ne pouvons pas vérifier la fraîcheur des données nécessaires à une recommandation actuelle.',
    staleTitle: 'Observation trop ancienne',
    stale: 'La dernière observation disponible a 36 heures ou plus ou porte une date future. Nous ne la présentons pas comme actuelle.',
    noRegionalTitle: 'Aucune plage de cette région dans les données disponibles',
    noRegional: 'La source ne contient aucune plage correspondant à ce site.',
    noNearbyTitle: 'Aucune plage proche dans les données actuelles',
    noNearby: 'Aucune plage de cette région avec coordonnées disponibles n’a été trouvée à moins de 120 km. Choisis une plage manuellement.',
    noSafeTitle: 'Aucune recommandation positive disponible',
    noSafe: 'Les statuts actuels ne permettent pas de recommander une plage propre ou modérée. Consulte la carte et les dernières observations.',
    notFoundTitle: 'Plage indisponible', notFound: 'Cette plage ne figure pas dans les données actuelles de la région.',
    selectedAvoidTitle: 'Cette plage est signalée « à éviter »',
    selectedAvoid: 'Tu as choisi cette plage, mais son statut actuel ne permet pas de la recommander. Consulte l’alternative.',
    locationDenied: 'Position indisponible ou refusée. Tu peux continuer avec le choix manuel.',
    outsideRegion: 'La position est hors de la zone reconnue pour ce site. Choisis une plage de la liste.',
    distance: km => 'À environ ' + km + ' km', freshnessHours: h => 'Observation il y a ' + h + ' h',
    freshnessMinutes: m => 'Observation il y a ' + m + ' min', source: 'Source satellite',
    freshnessNow: 'Observation très récente', heroTag: 'SARGASSES · SIGNAL SATELLITE', hudTitle: 'ÉTAT DES DONNÉES', hudSource: 'COPERNICUS MARINE', hudFresh: 'Observation récente', hudStale: 'Vérification nécessaire', hudWindow: 'Fenêtre datée restante · 36 h', noPhoto: 'Photo non disponible'
  },
  en: {
    eyebrow: 'THE WATCHER · PERSONAL RECOMMENDATION',
    title: 'Find your ideal beach',
    subtitle: 'A useful recommendation based on the latest dated satellite observation available.',
    useLocation: 'Find beaches near me', manual: 'Choose a beach', locationBusy: 'Finding nearby beaches…', privacy: 'Location is optional and is used only to rank nearby beaches in this session.',
    close: 'Close and return to the map', photoCaption: 'Beach photo · not a satellite measurement', verdictDated: 'Dated verdict',
    resultEyebrow: 'BEST AVAILABLE MATCH', recommendedTitle: 'Your best available option', selectedEyebrow: 'STATUS OF YOUR SELECTED BEACH', selectedTitle: 'Current beach status',
    clean: 'Clean', moderate: 'Moderate', avoid: 'Avoid', score: 'Beach score',
    observed: 'Satellite observation', why: 'Why this beach',
    whyCopy: 'This beach ranks by its current status and score. Its status may change after a new observation.',
    planB: 'An alternative', planBHint: 'Compare before you go',
    chooseTitle: 'Choose a beach in this region', chooseLabel: 'Beach',
    choosePlaceholder: 'Select a beach…', showResult: 'Check its status', back: 'Back',
    searchLabel: 'Search for a beach', searchPlaceholder: 'Beach or town name…', clearSearch: 'Clear search',
    searchCount: n => n + (n === 1 ? ' beach found' : ' beaches found'),
    searchEmpty: 'No beach matches. Try another name or town.',
    resultsTitle: 'Search results',
    map: 'Explore all beaches',
    noBeachesTitle: 'No beaches available', noBeaches: 'The beach list for this region is unavailable.',
    noObservationTitle: 'No dated satellite observation',
    noObservation: 'We cannot verify data freshness well enough to make a current recommendation.',
    staleTitle: 'Observation is out of date',
    stale: 'The latest observation is 36 hours or older or has a future timestamp. We will not present it as current.',
    noRegionalTitle: 'No beaches from this region in the available data', noRegional: 'The source contains no beaches matching this site.',
    noNearbyTitle: 'No nearby beach in the current data',
    noNearby: 'No beach in this region with coordinates was found within 120 km. Choose a regional beach manually.',
    noSafeTitle: 'No positive recommendation is available',
    noSafe: 'Current statuses do not support recommending a clean or moderate beach. Check the map and latest observations.',
    notFoundTitle: 'Beach unavailable', notFound: 'This beach is not present in the current regional data.',
    selectedAvoidTitle: 'This beach is marked “avoid”',
    selectedAvoid: 'You selected this beach, but its current status does not support recommending it. Check the alternative below.',
    locationDenied: 'Location unavailable or permission denied. You can continue by choosing a beach.',
    outsideRegion: 'Your location is outside the area recognised for this site. Choose a beach from the list.',
    distance: km => 'About ' + km + ' km away', freshnessHours: h => 'Observed ' + h + ' h ago',
    freshnessMinutes: m => 'Observed ' + m + ' min ago', source: 'Satellite source',
    freshnessNow: 'Very recent observation', heroTag: 'SARGASSUM · SATELLITE SIGNAL', hudTitle: 'DATA STATUS', hudSource: 'COPERNICUS MARINE', hudFresh: 'Recent observation', hudStale: 'Check required', hudWindow: 'Dated window remaining · 36 h', noPhoto: 'Photo unavailable'
  },
  es: {
    eyebrow: 'EL VIGÍA · RECOMENDACIÓN PERSONAL',
    title: 'Encuentra tu playa ideal',
    subtitle: 'Una recomendación útil basada en la última observación satelital fechada disponible.',
    useLocation: 'Buscar cerca de mí', manual: 'Elegir una playa', locationBusy: 'Buscando playas cercanas…', privacy: 'La ubicación es opcional y solo se usa para ordenar las playas cercanas en esta sesión.',
    close: 'Cerrar y volver al mapa', photoCaption: 'Foto de la playa · no es una medición satelital', verdictDated: 'Veredicto fechado',
    resultEyebrow: 'MEJOR OPCIÓN DISPONIBLE', recommendedTitle: 'La mejor opción disponible', selectedEyebrow: 'ESTADO DE LA PLAYA ELEGIDA', selectedTitle: 'Estado actual de esta playa',
    clean: 'Limpia', moderate: 'Moderada', avoid: 'Evitar', score: 'Puntuación de playa',
    observed: 'Observación satelital', why: 'Por qué esta playa',
    whyCopy: 'Esta playa destaca según su estado y puntuación actuales. El estado puede cambiar tras una nueva observación.',
    planB: 'Una alternativa', planBHint: 'Compara antes de salir',
    chooseTitle: 'Elige una playa de esta región', chooseLabel: 'Playa',
    choosePlaceholder: 'Seleccionar una playa…', showResult: 'Ver su estado', back: 'Volver',
    searchLabel: 'Buscar una playa', searchPlaceholder: 'Nombre de playa o municipio…', clearSearch: 'Borrar la búsqueda',
    searchCount: n => n + (n === 1 ? ' playa encontrada' : ' playas encontradas'),
    searchEmpty: 'Ninguna playa coincide. Prueba otro nombre o municipio.',
    resultsTitle: 'Resultados de búsqueda',
    map: 'Explorar todas las playas',
    noBeachesTitle: 'No hay playas disponibles', noBeaches: 'La lista de playas de esta región no está disponible.',
    noObservationTitle: 'No hay una observación satelital fechada',
    noObservation: 'No podemos verificar la frescura de los datos para hacer una recomendación actual.',
    staleTitle: 'La observación está desactualizada',
    stale: 'La última observación tiene 36 horas o más o una fecha futura. No la presentamos como actual.',
    noRegionalTitle: 'No hay playas de esta región en los datos disponibles', noRegional: 'La fuente no contiene playas de este sitio.',
    noNearbyTitle: 'No hay playas cercanas en los datos actuales',
    noNearby: 'No se encontraron playas de esta región con coordenadas a menos de 120 km. Elige una playa manualmente.',
    noSafeTitle: 'No hay una recomendación positiva disponible',
    noSafe: 'Los estados actuales no permiten recomendar una playa limpia o moderada. Consulta el mapa y las últimas observaciones.',
    notFoundTitle: 'Playa no disponible', notFound: 'Esta playa no aparece en los datos actuales de la región.',
    selectedAvoidTitle: 'Esta playa figura como «evitar»',
    selectedAvoid: 'Has elegido esta playa, pero su estado actual no permite recomendarla. Consulta la alternativa.',
    locationDenied: 'Ubicación no disponible o permiso denegado. Puedes elegir una playa manualmente.',
    outsideRegion: 'Tu ubicación está fuera del área reconocida para este sitio. Elige una playa de la lista.',
    distance: km => 'A unos ' + km + ' km', freshnessHours: h => 'Observación hace ' + h + ' h',
    freshnessMinutes: m => 'Observación hace ' + m + ' min', source: 'Fuente satelital',
    freshnessNow: 'Observación muy reciente', heroTag: 'SARGAZO · SEÑAL SATELITAL', hudTitle: 'ESTADO DE LOS DATOS', hudSource: 'COPERNICUS MARINE', hudFresh: 'Observación reciente', hudStale: 'Requiere verificación', hudWindow: 'Ventana fechada restante · 36 h', noPhoto: 'Foto no disponible'
  }
}

function localeFor(lang) {
  return lang === 'es' ? 'es-MX' : lang === 'en' ? 'en-US' : 'fr-FR'
}

function formattedObservation(observationMs, lang) {
  if (!Number.isFinite(observationMs)) return null
  // UTC explicite + suffixe « UTC » (contrat formatObservationTimestamp) :
  // l'heure locale du visiteur, sans fuseau, faisait diverger « 12:00 UTC »
  // (pages statiques) et « 08:00 » (cette vue) pour la même observation.
  // Le fuseau de la région n'est plus utilisé ici : l'affichage est cohérent
  // avec le reste de l'app (libellé « Dernière observation satellite »).
  return formatObservationTimestamp(observationMs, lang)
}

function withinRegionBounds(position, region) {
  const geo = region && region.geoDetect
  if (geo && [geo.latMin, geo.latMax, geo.lngMin, geo.lngMax].every(Number.isFinite)) {
    return position.latitude >= geo.latMin && position.latitude <= geo.latMax &&
      position.longitude >= geo.lngMin && position.longitude <= geo.lngMax
  }
  const box = region && region.bbox
  if (Array.isArray(box) && box.length === 4) {
    const [lngMin, latMin, lngMax, latMax] = box.map(Number)
    return position.latitude >= latMin && position.latitude <= latMax &&
      position.longitude >= lngMin && position.longitude <= lngMax
  }
  return true
}

function ResultPhoto({ beach, photoMap, statusLabel, t, dated = false }) {
  const photo = resolveBeachPhotoSet(beach && beach.id, photoMap)
  const src = photo ? photo.src : null
  const srcSet = photo ? photo.srcSet : undefined
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  return (
    <div className="sg-tp__photo-wrap">
      {src && !broken ? (
        <picture>
          <source srcSet={srcSet} type="image/webp" />
          <img className="sg-tp__photo" src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
        </picture>
      ) : (
        <div className="sg-tp__photo-fallback" aria-hidden="true">
          <svg viewBox="0 0 800 340" role="presentation">
            <defs>
              <linearGradient id="sg-tp-card-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#123846" />
                <stop offset=".62" stopColor="#D38A58" />
                <stop offset="1" stopColor="#F1C78D" />
              </linearGradient>
              <linearGradient id="sg-tp-card-sea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2B958F" />
                <stop offset="1" stopColor="#0A3D48" />
              </linearGradient>
            </defs>
            <rect width="800" height="340" fill="url(#sg-tp-card-sky)" />
            <circle cx="610" cy="102" r="48" fill="#FFE2A3" />
            <path d="M0 190 Q160 170 320 190 T640 185 T800 190 V340 H0Z" fill="url(#sg-tp-card-sea)" />
            <path d="M0 228 Q150 212 300 229 T600 222 T800 228" fill="none" stroke="#C1F5E7" strokeWidth="4" opacity=".7" />
            <path d="M0 264 Q130 246 260 264 T520 260 T800 263" fill="none" stroke="#C1F5E7" strokeWidth="2" opacity=".5" />
            <path d="M0 307 Q150 291 300 310 T600 300 T800 305 V340 H0Z" fill="#E6C28B" />
          </svg>
        </div>
      )}
      {dated && <span className="sg-tp__photo-dated" aria-hidden="true">{t.verdictDated}</span>}
      <div className="sg-tp__photo-overlay" />
      <div className="sg-tp__photo-bottom">
        <span className={'sg-tp__status sg-tp__status--' + (beach.status || 'moderate')}>{statusLabel}</span>
        <span className="sg-tp__photo-note">{t.photoCaption}</span>
      </div>
    </div>
  )
}

function copyForState(state, t, selectedIsAvoid = false) {
  if (state === 'recommended') return { title: t.recommendedTitle, detail: t.whyCopy }
  if (state === 'selected' && selectedIsAvoid) return { title: t.selectedAvoidTitle, detail: t.selectedAvoid }
  if (state === 'selected') return { title: t.selectedTitle, detail: t.whyCopy }
  if (state === 'no_beaches') return { title: t.noBeachesTitle, detail: t.noBeaches }
  if (state === 'no_observation') return { title: t.noObservationTitle, detail: t.noObservation }
  if (state === 'stale') return { title: t.staleTitle, detail: t.stale }
  if (state === 'no_regional_beaches') return { title: t.noRegionalTitle, detail: t.noRegional }
  if (state === 'no_nearby_beaches') return { title: t.noNearbyTitle, detail: t.noNearby }
  if (state === 'no_recommended_beach') return { title: t.noSafeTitle, detail: t.noSafe }
  return { title: t.notFoundTitle, detail: t.notFound }
}

export default function TrouvePlage({ region, beaches = [], sargData, lang = 'fr', onClose = null, onExplore = null }) {
  const t = COPY[lang] || COPY.fr
  // ?ile=gp|mq est l'état île prioritaire de l'app (App island), mais l'appelant
  // dérivait la région du seul hostname : sur le domaine Martinique, ?ile=gp
  // affichait la liste Martinique (53) dans « Trouve ta plage ». On honore
  // donc le paramètre ici, uniquement pour le build partagé MQ/GP.
  const urlIsland = (() => {
    try {
      if (typeof window === 'undefined') return null
      const q = new URLSearchParams(window.location.search)
      const v = q.get('ile') || q.get('island') || q.get('region')
      return v === 'gp' || v === 'mq' ? v : null
    } catch (_) { return null }
  })()
  const effectiveRegion = region && (region.id === 'mq' || region.id === 'gp') && urlIsland && urlIsland !== region.id
    ? { ...region, id: urlIsland, name: urlIsland === 'gp' ? 'Guadeloupe' : 'Martinique' }
    : region
  const regionId = effectiveRegion && effectiveRegion.id
  const regionalBeaches = useMemo(
    () => (Array.isArray(beaches) ? beaches : []).filter(b => matchesRegion(b, regionId)),
    [beaches, regionId]
  )
  const [step, setStep] = useState('entry')
  const [result, setResult] = useState(null)
  const [position, setPosition] = useState(null)
  const [geoError, setGeoError] = useState('')
  const [manualId, setManualId] = useState('')
  const [photoMap, setPhotoMap] = useState(null)
  const [query, setQuery] = useState('')

  // Recherche locale (nom ou commune, accents pliés) sur les plages de la
  // région : la liste est rendue EN FLUX dans le panneau, jamais en dropdown
  // absolu recouvert par le hero.
  const searchResults = useMemo(() => {
    const fold = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const q = fold(query.trim())
    const sorted = regionalBeaches.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), localeFor(lang)))
    if (!q) return sorted
    return sorted.filter(b => fold(b.name).includes(q) || fold(b.commune).includes(q))
  }, [regionalBeaches, query, lang])

  // erddapTimestamp is the satellite observation time. updatedAt is a pipeline
  // timestamp and must not be represented as the observation itself.
  const observationAt = sargData && sargData.erddapTimestamp
  const observationMs = useMemo(() => {
    if (!observationAt) return null
    const value = typeof observationAt === 'number'
      ? (observationAt < 1e12 ? observationAt * 1000 : observationAt)
      : (/^\d+(?:\.\d+)?$/.test(String(observationAt)) ? Number(observationAt) * 1000 : Date.parse(observationAt))
    return Number.isFinite(value) ? value : null
  }, [observationAt])
  const ageHours = observationMs == null ? null : (Date.now() - observationMs) / 3600000
  const observationDate = formattedObservation(observationMs, lang)
  const freshnessLabel = ageHours == null ? null
    : ageHours < 1 ? t.freshnessMinutes(Math.max(1, Math.round(ageHours * 60)))
      : t.freshnessHours(Math.floor(ageHours))
  const dataIsFresh = ageHours != null && ageHours >= 0 && ageHours < 36 // montrable daté <36h, suspension >=36h
  const freshnessPercent = ageHours == null || ageHours < 0 ? 0 : Math.max(0, Math.min(100, Math.round((1 - ageHours / 36) * 100)))

  useEffect(() => {
    let active = true
    fetch('/data/beaches-images.json', { cache: 'force-cache', credentials: 'same-origin' })
      .then(response => response.ok ? response.json() : {})
      .then(map => { if (active) setPhotoMap(map && typeof map === 'object' && !Array.isArray(map) ? map : {}) })
      .catch(() => { if (active) setPhotoMap({}) })
    return () => { active = false }
  }, [])

  const close = () => {
    // Ouvert IN-APP (CTA accueil, sans ?recommend=1) : fermeture douce, sans rechargement.
    // Le deep-link historique conserve le comportement de sortie par URL.
    if (typeof onClose === 'function') {
      try {
        const url = new URL(window.location.href)
        if (url.searchParams.has('recommend')) {
          url.searchParams.delete('recommend')
          window.history.replaceState({}, '', url.pathname + url.search + url.hash)
        }
      } catch (_) {}
      onClose()
      return
    }
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete('recommend')
      window.location.assign(url.pathname + url.search + url.hash)
    } catch (_) {
      window.location.assign('/')
    }
  }

  // « Explorer toutes les plages » doit OUVRIR une liste, pas seulement fermer
  // (audit navigateur 2026-12-07 : le bouton fermait la modale sans rien montrer).
  // onExplore = destination fournie par l'hôte (liste des plages in-app) ; sans
  // elle, repli sur close() (comportement historique). Le nettoyage d'URL
  // (?recommend=1) est partagé avec close() : la liste s'ouvre sur une URL propre.
  const explore = () => {
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.has('recommend')) {
        url.searchParams.delete('recommend')
        window.history.replaceState({}, '', url.pathname + url.search + url.hash)
      }
    } catch (_) {}
    if (typeof onExplore === 'function') { onExplore(); return }
    close()
  }

  // Modale accessible (motif APG « dialog ») : le dialogue s'ouvre avec le focus
  // dedans (titre), Tab reste piégé dans le dialogue, Échap ferme, et le focus est
  // rendu au déclencheur à la fermeture. Sans ça, aria-modal="true" annonce une
  // modale au lecteur d'écran alors que le clavier continue de tabuler derrière.
  // SARG-PE2027-D2 : le contenu derrière la modale est aussi rendu `inert` +
  // `aria-hidden` (défaut mesuré : la recherche de la carte restait active
  // derrière l'overlay, recouverte par le hero, donc ni visible ni cliquable).
  const rootRef = useRef(null)
  const closeRef = useRef(null)
  closeRef.current = close
  useEffect(() => {
    const node = rootRef.current
    if (!node) return
    const previous = document.activeElement
    const isolated = []
    let cursor = node
    while (cursor && cursor !== document.body && cursor.parentElement) {
      const parent = cursor.parentElement
      for (const sibling of Array.from(parent.children)) {
        if (sibling === cursor || sibling.tagName === 'SCRIPT' || sibling.tagName === 'STYLE') continue
        isolated.push({ el: sibling, aria: sibling.getAttribute('aria-hidden'), inert: sibling.hasAttribute('inert') })
        sibling.setAttribute('aria-hidden', 'true')
        sibling.setAttribute('inert', '')
      }
      cursor = parent
    }
    const focusables = () => Array.from(node.querySelectorAll('a[href],button:not([disabled]),select:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
      .filter(el => el.getClientRects().length > 0)
    const title = node.querySelector('#sg-tp-title')
    if (title) { title.setAttribute('tabindex', '-1'); title.focus() }
    else if (focusables()[0]) focusables()[0].focus()
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); if (closeRef.current) closeRef.current(); return }
      if (e.key !== 'Tab') return
      const els = focusables()
      if (!els.length) return
      const first = els[0], last = els[els.length - 1], at = document.activeElement
      if (e.shiftKey && (at === first || at === title || !node.contains(at))) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && (at === last || !node.contains(at))) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      for (const { el, aria, inert } of isolated) {
        if (aria == null) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', aria)
        if (!inert) el.removeAttribute('inert')
      }
      try { if (previous && previous.focus) previous.focus() } catch (_) {}
    }
  }, [])

  const calculate = (manualSelection = '') => {
    const next = getBeachRecommendation({
      beaches: regionalBeaches,
      observationAt,
      now: Date.now(),
      regionId,
      position: manualSelection ? null : position,
      manualId: manualSelection
    })
    setResult(next)
    setStep('result')
  }

  // Après un choix, la fiche s'ouvre plus bas que la liste : on l'amène dans le
  // champ visible (le conteneur défile, le topbar sticky est compensé par
  // scroll-margin-top). Sans ça, taper un résultat peut sembler sans effet.
  const resultRef = useRef(null)
  useEffect(() => {
    if (step !== 'result' || !resultRef.current) return
    let smooth = true
    try { smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch (_) {}
    resultRef.current.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' })
  }, [step, result])

  // Retour vers le point de choix : la recherche quand elle est active,
  // l'ancien sélecteur quand le rollback ?tpsearch=0 est utilisé.
  const goChoose = () => setStep(TP_SEARCH_OFF ? 'manual' : 'entry')

  const onUsePosition = () => {
    setGeoError('')
    if (!navigator.geolocation) {
      setGeoError(t.locationDenied)
      setStep('manual')
      return
    }
    setStep('locating')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const pos = { latitude: coords.latitude, longitude: coords.longitude }
      if (!withinRegionBounds(pos, effectiveRegion)) {
        setGeoError(t.outsideRegion)
        setStep('manual')
        return
      }
      setPosition(pos)
      const next = getBeachRecommendation({
        beaches: regionalBeaches,
        observationAt,
        now: Date.now(),
        regionId,
        position: pos
      })
      setResult(next)
      if (next.state === 'recommended' || next.state === 'selected') setStep('result')
      else {
        setStep('manual')
        setGeoError(copyForState(next.state, t).detail)
      }
    }, () => {
      setGeoError(t.locationDenied)
      setStep('manual')
    }, { timeout: 12000, maximumAge: 300000 })
  }

  const selected = result && result.chosen
  const statusLabel = status => t[status] || status || '—'
  const resultCopy = result ? copyForState(result.state, t, result.selectedIsAvoid) : null
  const selectedHref = selected ? beachPageUrl(selected) : ''

  return (
    <section className="sg-trouve-plage" role="dialog" aria-modal="true" aria-labelledby="sg-tp-title" ref={rootRef} tabIndex={-1}>
      <div className="sg-tp__backdrop" />
      <div className="sg-tp__shell">
        <header className="sg-tp__topbar">
          <a className="sg-tp__brand" href="/" onClick={e => { e.preventDefault(); close() }} aria-label={t.close}>
            <span className="sg-tp__brand-mark" aria-hidden="true">
              <svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#FBCB61"/><circle cx="24" cy="24" r="9" fill="#0E403F"/><circle cx="27" cy="21" r="3" fill="#B9F2DF"/></svg>
            </span>
            <span>LE VEILLEUR</span>
          </a>
          <button className="sg-tp__close" type="button" onClick={close} aria-label={t.close}>×</button>
        </header>

        <main className="sg-tp__content">
          <div className="sg-tp__hero">
            <div className="sg-tp__hero-art" aria-hidden="true">
              <svg viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice">
                <defs>
                  <linearGradient id="sg-tp-hero-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#102D3A"/><stop offset=".58" stopColor="#D38B57"/><stop offset="1" stopColor="#F0C58B"/>
                  </linearGradient>
                  <linearGradient id="sg-tp-hero-sea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#2C938D"/><stop offset="1" stopColor="#092C39"/>
                  </linearGradient>
                </defs>
                <rect width="800" height="360" fill="url(#sg-tp-hero-sky)"/>
                <circle className="sg-tp__sun-halo" cx="610" cy="92" r="86" fill="#FFE3AC" opacity=".16"/>
                <g className="sg-tp__cloud sg-tp__cloud--one" fill="#FFF0D5" opacity=".19">
                  <ellipse cx="188" cy="94" rx="66" ry="13"/><ellipse cx="218" cy="85" rx="42" ry="17"/><ellipse cx="244" cy="96" rx="49" ry="10"/>
                </g>
                <g className="sg-tp__cloud sg-tp__cloud--two" fill="#FFF0D5" opacity=".13">
                  <ellipse cx="392" cy="127" rx="49" ry="9"/><ellipse cx="420" cy="119" rx="31" ry="13"/><ellipse cx="445" cy="128" rx="37" ry="8"/>
                </g>
                <circle className="sg-tp__sun" cx="610" cy="92" r="58" fill="#FFE5AD"/>
                <path d="M0 204 Q95 178 174 201 T330 196 L330 224 H0Z" fill="#274C48" opacity=".72"/>
                <path d="M318 207 Q405 168 493 204 T655 200 L655 226 H318Z" fill="#35594F" opacity=".62"/>
                <g className="sg-tp__birds" fill="none" stroke="#193D40" strokeWidth="2.5" strokeLinecap="round" opacity=".56">
                  <path d="M478 83 q8 -8 16 0 q8 -8 16 0"/><path d="M523 106 q6 -6 12 0 q6 -6 12 0"/>
                </g>
                <path d="M0 190 Q120 164 240 190 T480 190 T800 190 V360 H0Z" fill="url(#sg-tp-hero-sea)"/>
                <path className="sg-tp__sun-road" d="M566 171 L644 171 L738 333 L505 333Z" fill="#FFE4AA" opacity=".2"/>
                <path className="sg-tp__water-glint sg-tp__water-glint--one" d="M526 211 Q565 206 604 211 T681 211" fill="none" stroke="#FFF0BE" strokeWidth="3" strokeLinecap="round" opacity=".8"/>
                <path className="sg-tp__water-glint sg-tp__water-glint--two" d="M486 243 Q522 237 558 243 T621 243" fill="none" stroke="#C8F5E9" strokeWidth="2" strokeLinecap="round" opacity=".55"/>
                <path className="sg-tp__water-glint sg-tp__water-glint--three" d="M580 278 Q607 273 634 278 T691 278" fill="none" stroke="#FFF0BE" strokeWidth="2.5" strokeLinecap="round" opacity=".62"/>
                <path className="sg-tp__wave sg-tp__wave--one" d="M0 220 Q120 202 240 220 T480 220 T800 220" fill="none" stroke="#B8F4E7" strokeWidth="4" opacity=".85"/>
                <path className="sg-tp__wave sg-tp__wave--two" d="M0 260 Q110 245 220 260 T440 260 T660 260 T800 260" fill="none" stroke="#B8F4E7" strokeWidth="2.5" opacity=".58"/>
                <path d="M0 310 Q160 286 320 310 T640 310 T800 306 V360 H0Z" fill="#EBCB98"/>
                <path d="M0 314 Q160 290 320 314 T640 314 T800 310" fill="none" stroke="#FFF0D0" strokeWidth="3" opacity=".8"/>
                <g className="sg-tp__sea-sparkles" fill="#FFF3CA">
                  <circle cx="577" cy="201" r="2.3"/><circle cx="648" cy="225" r="1.8"/><circle cx="536" cy="253" r="1.6"/><circle cx="621" cy="295" r="2.2"/><circle cx="701" cy="263" r="1.5"/>
                </g>
              </svg>
            </div>
            <aside className="sg-tp__hero-hud" aria-label={t.hudTitle}>
              <div className="sg-tp__hud-compass" aria-hidden="true">
                <svg viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="43" fill="none" stroke="currentColor" strokeOpacity=".36"/>
                  <circle cx="50" cy="50" r="32" fill="none" stroke="currentColor" strokeOpacity=".22" strokeDasharray="2 5"/>
                  <path d="M50 14V25 M50 75V86 M14 50H25 M75 50H86" stroke="currentColor" strokeOpacity=".72" strokeWidth="1.5"/>
                  <path d="M50 25L61 58L50 51L39 58Z" fill="#FFD27C"/>
                  <circle cx="50" cy="50" r="3.5" fill="#76E5D1"/>
                </svg>
                <span>N · E · S · O</span>
              </div>
              <div className="sg-tp__hud-card">
                <div className="sg-tp__hud-card-top"><span className={'sg-tp__hud-pulse' + (dataIsFresh ? ' is-fresh' : '')}/><span>{t.hudSource}</span></div>
                <strong>{dataIsFresh ? t.hudFresh : t.hudStale}</strong>
                <span className="sg-tp__hud-date">{observationDate || t.noObservationTitle}</span>
                <div className="sg-tp__hud-window-label">{t.hudWindow}</div><div className="sg-tp__hud-signal" role="img" aria-label={t.hudWindow}><i style={{ width: freshnessPercent + "%" }}/></div>
              </div>
            </aside>
            <div className="sg-tp__hero-copy">
              <span className="sg-tp__eyebrow">{t.eyebrow}{effectiveRegion && effectiveRegion.name ? ' · ' + effectiveRegion.name : ''}<span className="sg-tp__hero-tag">{t.heroTag}</span></span>
              <h1 id="sg-tp-title">{t.title}</h1>
              <p>{t.subtitle}</p>
              <div className="sg-tp__trust-line">
                <span className={'sg-tp__fresh-dot' + (dataIsFresh ? ' is-fresh' : '')} />
                <span>{observationDate ? t.observed + ' · ' + observationDate : t.noObservationTitle}</span>
              </div>
            </div>
          </div>

          {!dataIsFresh && <p className="sg-tp__notice sg-tp__freshness-warning" role="status">{observationMs == null ? t.noObservation : t.stale}</p>}

          {step === 'entry' && (TP_SEARCH_OFF ? (
            <section className="sg-tp__panel">
              <p className="sg-tp__panel-title">{t.chooseTitle}</p>
              <div className="sg-tp__actions">
                <button type="button" className="sg-tp__button sg-tp__button--primary" onClick={onUsePosition}>
                  <span aria-hidden="true">⌖</span>{t.useLocation}
                </button>
                <button type="button" className="sg-tp__button sg-tp__button--secondary" onClick={() => setStep('manual')}>{t.manual}</button>
              </div>
              <p className="sg-tp__privacy">{t.privacy}</p>
            </section>
          ) : (
            <section className="sg-tp__panel sg-tp__search oi" aria-labelledby="sg-tp-search-title">
              <p className="sg-tp__panel-title" id="sg-tp-search-title">{t.chooseTitle}</p>
              <div className="oi-search sg-tp__search-field">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                <label className="oi-sr-only" htmlFor="sg-tp-search">{t.searchLabel}</label>
                <input id="sg-tp-search" data-testid="trouve-plage-search" className="sg-tp__search-input"
                  type="search" value={query} onChange={e => setQuery(e.target.value)}
                  placeholder={t.searchPlaceholder} autoComplete="off" enterKeyHint="search" />
                {query && (
                  <button type="button" className="sg-tp__search-clear" onClick={() => setQuery('')} aria-label={t.clearSearch}>×</button>
                )}
              </div>
              <p className="sg-tp__search-count" role="status">{t.searchCount(searchResults.length)}</p>
              {searchResults.length > 0 ? (
                <ul className="sg-tp__search-list" aria-label={t.resultsTitle}>
                  {searchResults.map(b => (
                    <li key={b.id}>
                      <button type="button" className="sg-tp__search-result" data-testid="trouve-plage-result"
                        data-beach-id={b.id} onClick={() => calculate(b.id)}>
                        <span className="sg-tp__search-result-main">
                          <strong>{b.name}</strong>
                          {b.commune && <small>{b.commune}</small>}
                        </span>
                        <span className={'sg-tp__search-status sg-tp__search-status--' + (b.status || 'moderate')}>{statusLabel(b.status)}</span>
                        <span className="sg-tp__search-arrow" aria-hidden="true">→</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sg-tp__notice" role="status">{t.searchEmpty}</p>
              )}
              <div className="sg-tp__actions">
                <button type="button" className="sg-tp__button sg-tp__button--secondary" onClick={onUsePosition}>
                  <span aria-hidden="true">⌖</span>{t.useLocation}
                </button>
                <button type="button" className="sg-tp__button sg-tp__button--secondary" onClick={() => setStep('manual')}>{t.manual}</button>
              </div>
              <p className="sg-tp__privacy">{t.privacy}</p>
            </section>
          ))}

          {step === 'locating' && (
            <section className="sg-tp__panel" role="status" aria-live="polite">
              <span className="sg-tp__spinner" aria-hidden="true" />
              <p>{t.locationBusy}</p>
            </section>
          )}

          {step === 'manual' && (
            <form className="sg-tp__panel sg-tp__form" onSubmit={e => { e.preventDefault(); calculate(manualId) }}>
              <h2>{t.chooseTitle}</h2>
              <label htmlFor="sg-tp-beach">{t.chooseLabel}</label>
              <select id="sg-tp-beach" value={manualId} onChange={e => setManualId(e.target.value)} required>
                <option value="">{t.choosePlaceholder}</option>
                {regionalBeaches.slice().sort((a,b) => String(a.name).localeCompare(String(b.name), localeFor(lang))).map(b =>
                  <option key={b.id} value={b.id}>{b.name}</option>
                )}
              </select>
              {geoError && <p className="sg-tp__notice" role="status">{geoError}</p>}
              <div className="sg-tp__actions">
                <button type="submit" className="sg-tp__button sg-tp__button--primary">{t.showResult}</button>
                <button type="button" className="sg-tp__button sg-tp__button--secondary" onClick={() => setStep('entry')}>{t.back}</button>
              </div>
            </form>
          )}

          {step === 'result' && result && (
            <section className="sg-tp__result-area" aria-live="polite" ref={resultRef}>
              {!selected ? (
                <div className="sg-tp__empty">
                  <span className="sg-tp__empty-icon" aria-hidden="true">≈</span>
                  <h2>{resultCopy.title}</h2>
                  <p>{resultCopy.detail}</p>
                  <div className="sg-tp__actions">
                    <button type="button" className="sg-tp__button sg-tp__button--primary" onClick={goChoose}>{t.manual}</button>
                    <button type="button" className="sg-tp__button sg-tp__button--secondary" onClick={explore}>{t.map}</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="sg-tp__result-heading">
                    <span className="sg-tp__eyebrow">{result.state === 'selected' ? t.selectedEyebrow : t.resultEyebrow}</span>
                    <h2>{resultCopy.title}</h2>
                    <p>{resultCopy.detail}</p>
                  </div>
                  <article className="sg-tp__beach-card" data-testid="trouve-plage-result-card">
                    <ResultPhoto beach={selected} photoMap={photoMap} statusLabel={statusLabel(selected.status)} t={t} dated={result.state === 'stale'}/>
                    <div className="sg-tp__beach-info">
                      <div className="sg-tp__beach-name-line">
                        <div>
                          <h3>{selected.name}</h3>
                          {selected.commune && <p className="sg-tp__commune">{selected.commune}</p>}
                          {Number.isFinite(selected._distanceKm) && <p className="sg-tp__commune">{t.distance(Math.max(1, Math.round(selected._distanceKm)))}</p>}
                        </div>
                        {selected.score != null && Number.isFinite(Number(selected.score)) &&
                          <div className="sg-tp__score"><strong>{Math.round(Number(selected.score))}</strong><span>/100</span><small>{t.score}</small></div>}
                      </div>
                      <p className="sg-tp__observation"><span className={'sg-tp__fresh-dot' + (dataIsFresh ? ' is-fresh' : '')}/>{t.observed}: {observationDate || t.noObservationTitle}{freshnessLabel ? ' · ' + freshnessLabel : ''}</p>
                      <div className="sg-tp__why">
                        <span className="sg-tp__why-mark" aria-hidden="true">✓</span>
                        <div><strong>{t.why}</strong><p>{resultCopy.detail}</p></div>
                      </div>
                      {result.selectedIsAvoid && <p className="sg-tp__warning" role="alert">{t.selectedAvoid}</p>}
                      <div className="sg-tp__actions">
                        {selectedHref && <a className="sg-tp__button sg-tp__button--primary" href={selectedHref}>{lang === 'es' ? 'Ver ficha completa' : lang === 'en' ? 'Open beach details' : 'Voir la fiche complète'} <span aria-hidden="true">↗</span></a>}
                        <button type="button" className="sg-tp__button sg-tp__button--secondary" onClick={goChoose}>{t.manual}</button>
                      </div>
                    </div>
                  </article>

                  {result.alt && (
                    <button type="button" className="sg-tp__planb" onClick={() => calculate(result.alt.id)}>
                      <span className="sg-tp__planb-photo"><ResultPhoto beach={result.alt} photoMap={photoMap} statusLabel={statusLabel(result.alt.status)} t={t}/></span>
                      <span className="sg-tp__planb-copy"><small>{t.planB}</small><strong>{result.alt.name}</strong><span>{statusLabel(result.alt.status)}{result.alt.score != null ? ' · ' + Math.round(Number(result.alt.score)) + '/100' : ''}{Number.isFinite(result.alt._distanceKm) ? ' · ' + t.distance(Math.max(1, Math.round(result.alt._distanceKm))) : ''}</span><em>{t.planBHint} →</em></span>
                    </button>
                  )}
                  <div className="sg-tp__bottom-links">
                    <button type="button" onClick={goChoose}>{t.back}</button>
                    <button type="button" onClick={explore}>{t.map} →</button>
                  </div>
                </>
              )}
            </section>
          )}
        </main>
        <footer className="sg-tp__footer">
          <span>{t.source}: Copernicus Marine</span>
          <span>{observationDate || t.noObservationTitle}</span>
        </footer>
      </div>
    </section>
  )
}
