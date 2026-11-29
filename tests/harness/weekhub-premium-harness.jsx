// weekhub-premium-harness.jsx — HARNESS DE RENDU (dev-only, hors build prod).
//
// Pourquoi : la carte « Ton Veilleur personnel » (src/WeekHub.jsx) est
// INATTEIGNABLE en production pour un utilisateur réel — l'unique entrée du hub
// (pastille digest, WorldMapView) est abonné-only, la carte est non-abonné-only
// (chemin mort depuis b6211883b, cf. docs/mission-reviews/REV-V-01-weekhub-price.md).
// Ce harness monte le VRAI composant WeekHub (même chunk lazy, mêmes props que
// WorldMapView L2428-2436) avec isPremium=false — c'est-à-dire exactement l'état
// qu'aurait un gratuit DANS le hub. Il sert de preuve visuelle « avant/après »
// pour tout changement sur la carte (mission V-01 : prix annoncé).
//
// Usage :
//   npx vite --port 5173                       (serveur dev)
//   http://127.0.0.1:5173/tests/harness/weekhub-premium-harness.html?lang=fr&island=mq
//   node scripts/weekhub-audit-shots.mjs       (captures + styles calculés)
//
// Paramètres : ?lang=fr|en|es · ?island=mq|gp|florida|puntacana|rivieramaya
//              (dérive la devise : mq/gp → EUR, régions US → USD)
//              · ?premium=1 (simule un abonné → la carte DISPARAÎT, preuve de contraste)
//              · ?whcta=0 (même flag que la prod → carte + prix disparaissent, preuve rollback)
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
    onPlannerOptin={(m) => console.log("HARNESS_PLANNER " + JSON.stringify(m))}
    track={(e, p) => console.log("HARNESS_TRACK " + e + " " + JSON.stringify(p || {}))}
  />
)
document.title = "HARNESS WeekHub — " + lang + " / " + island + (isPremium ? " / premium" : " / gratuit")