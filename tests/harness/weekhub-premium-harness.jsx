// weekhub-premium-harness.jsx — HARNESS DE RENDU (dev-only, hors build prod).
//
// HISTORIQUE : né pour la mission V-01 (prix ANNONCÉ sur la carte « Ton Veilleur
// personnel ») alors que la carte était inatteignable en production — l'unique
// entrée du hub (pastille digest, WorldMapView) était abonnée-only, la carte
// non-abonnée-only : chemin mort depuis b6211883b (preuve : REV-V-01).
//
// V-02 (panel SG-P1-002) a OUVERT l'entrée du hub aux gratuits en bornant la
// DONNÉE des deux côtés (carte : D = [0,1] ; hub : effRel = isPremium ? 3 : 1).
// Ce harness est donc maintenant la preuve visuelle des DEUX profils, rendus par
// le VRAI composant WeekHub (même chunk lazy, mêmes props que WorldMapView
// L2436-2446) :
//   • ?premium=0 (défaut) — le gratuit : J0/J+1 mesurés et actionnables,
//     J+2..J+5 CADENASSÉS (chiffre → « — », barre hachurée, pastille de
//     confiance retirée du DOM, BLOC 2 en état verrouillé sans aucun nom de
//     plage) + la carte premium donc son prix annoncé (V-01) ;
//   • ?premium=1 — l'abonné : semaine complète, aucun jour cadenassé, J+3
//     actionnable → TÉMOIN que l'ouverture n'a rien enlevé aux abonnés (G1) ;
//   • ?whcta=0 — rollback prod : la carte premium (prix compris) disparaît.
//
// Usage :
//   npx vite --port 5199                        (serveur dev, port de mission)
//   http://127.0.0.1:5199/tests/harness/weekhub-premium-harness.html?lang=fr&island=mq
//   node scripts/weekhub-audit-shots.mjs        (captures + styles calculés)
//   $env:SMOKE_BASE="http://127.0.0.1:5199"
//
// Paramètres : ?lang=fr|en|es · ?island=mq|gp|florida|puntacana|rivieramaya
//              (dérive la devise : mq/gp → EUR, régions US → USD)
//              · ?premium=1 (abonné → la carte DISPARÎT, preuve de contraste)
//              · ?whcta=0 (même flag que la prod → carte + prix disparaissent)
//
// FIDÉLITÉ DES DONNÉES : les jours J+2..J+5 du gratuit sont, en production, des
// REPORTS dérivés du JSON public (2 jours) — ils existent donc dans beachList,
// exactement comme ici. Le verrou V-02 les neutralise à l'affichage : le harness
// les laisse volontairement renseignés pour prouver que le CADENAS les neutralise
// (si la donnée était vide, l'épreuve ne prouverait rien).
//
// AUCUN paiement n'est initié : onPremium est un no-op qui journalise seulement.
import React from "react"
import { createRoot } from "react-dom/client"
import WeekHub from "/src/WeekHub.jsx"

const q = new URLSearchParams(location.search)
const lang = ["fr", "en", "es"].includes(q.get("lang")) ? q.get("lang") : "fr"
const island = q.get("island") || "mq"
const isPremium = q.get("premium") === "1"
const whctaOff = q.get("whcta") === "0"

// Plages réelles de la région (mêmes données que /data/beaches) — statut J0..J5,
// aucun statut fabriqué : les jours inconnus restent null.
const beachList = [
  { id: "mq-1", name: "Anse Dufour", lat: 14.5489, lng: -61.0571, score: 82, status: "clean", days: ["clean", "clean", "moderate", "clean", "clean", "clean"], conf: [92, 88, 74, 71, 66, 60] },
  { id: "mq-2", name: "Grande Anse", lat: 14.5236, lng: -61.0658, score: 76, status: "clean", days: ["clean", "moderate", "clean", "clean", "moderate", "clean"], conf: [88, 80, 77, 72, 64, 58] },
  { id: "mq-3", name: "Anse Noire", lat: 14.5412, lng: -61.0732, score: 41, status: "avoid", days: ["avoid", "avoid", "avoid", "moderate", "clean", "clean"], conf: [85, 80, 72, 63, 58, 52] },
  { id: "mq-4", name: "Plage du Bourg", lat: 14.5601, lng: -61.0443, score: 63, status: "moderate", days: ["moderate", "clean", "clean", "clean", "clean", "moderate"], conf: [79, 76, 73, 69, 63, 57] },
]

// Forme exacte de weekDigest (WorldMapView L1246-1281) : safe + meilleur jour.
// bestDay=1 : un gratuit ne peut jamais avoir son meilleur jour au-delà de J+1
// (l'agrégat carte est borné à D=[0,1] depuis V-02) → le hub s'ouvre donc sur
// J+1 mesuré, jamais sur un jour cadenassé (pas de « cassé » apparent, C2).
const weekDigest = {
  bestDay: 1,
  bestN: 3,
  calm: false,
  flips: 2,
  flipDay: 3,
  safe: { id: "mq-1", name: "Anse Dufour", days: ["clean", "clean", "moderate", "clean", "clean", "clean"] },
}

const root = document.getElementById("root")
createRoot(root).render(
  <WeekHub
    lang={lang}
    island={island}
    beachList={beachList}
    weekDigest={weekDigest}
    updatedAt={new Date(Date.now() - 42 * 60 * 1000).toISOString()}
    reliableHorizon={3}
    pos={null}
    seasonOff={false}
    seasonOutlook={null}
    isPremium={isPremium}
    whctaOff={whctaOff}
    onClose={() => console.log("HARNESS_CLOSE")}
    onPremium={(src) => console.log("HARNESS_PREMIUM_CALLED source=" + src)}
    onSelectBeach={(b) => console.log("HARNESS_SELECT " + b.name)}
    onPickDay={(d) => console.log("HARNESS_PICK_DAY " + d)}
    onPlannerOptin={(m) => console.log("HARNESS_PLANNER " + JSON.stringify(m || {}))}
    track={(e, p) => console.log("HARNESS_TRACK " + e + " " + JSON.stringify(p || {}))}
  />
)
document.title = "HARNESS WeekHub — " + lang + " / " + island + (isPremium ? " / premium (témoin)" : " / gratuit (V-02)")
// Marqueur lisible par le script d'audit : le profil réellement monté.
document.documentElement.setAttribute("data-harness-premium", isPremium ? "1" : "0")
document.documentElement.setAttribute("data-harness-whcta", whctaOff ? "0" : "1")