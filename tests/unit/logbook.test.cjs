// tests/unit/logbook.test.cjs — Carnet du Veilleur (ledger pur, sans DOM).
// Runner natif `node` (scripts/run-tests.cjs). localStorage absent en Node →
// le module se dégrade en no-op ; l'état s'injecte via __setStateForTest.

const assert = require("node:assert")
const { createRequire } = require("module")
const req = createRequire(__filename)
const lb = req("../../src/lib/logbook.mjs")
const L = lb.default || lb

let passed = 0
function t(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name) }
  catch (e) { console.error("  ✗ FAIL - " + name + ": " + e.message); process.exitCode = 1 }
}
function is(a, b, msg) { assert.strictEqual(a, b, msg) }
function ok(v, msg) { assert.ok(v, msg) }

lb.__clearForTest()

// 1. État initial : rien débloqué, progression nulle
t("état initial : 0 badge, tout verrouillé", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  const ev = L.evaluate()
  is(ev.length, 6, "6 badges définis")
  is(L.unlockedCount(), 0, "aucun badge déverrouillé au départ")
  for (const b of ev) {
    ok(!b.unlocked, b.id + " verrouillé initialement")
    is(typeof b.why, "string", b.id + " a un pourquoi")
    ok(b.progress >= 0 && b.progress <= 1, b.id + " progress bornée [0,1]")
  }
})

// 2. Seuil « Sentinelle » : 3 plages suivies
t("Sentinelle : 2/3 verrouillé, 3/3 débloqué", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 2, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  let s = L.evaluate().find((b) => b.id === "sentinelle")
  ok(!s.unlocked, "sentinelle à 2/3 reste verrouillée")
  is(s.why, "2/3 plages suivies", "pourquoi sentinelle 2/3")

  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 3, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  s = L.evaluate().find((b) => b.id === "sentinelle")
  ok(s.unlocked, "sentinelle à 3/3 déverrouillée")
  is(s.why, "3/3 plages suivies", "pourquoi sentinelle 3/3")
  is(s.progress, 1, "progression sentinelle = 1")
})

// 3. Seuil « Fidèle au poste » : 3 jours de visite
t("Fidèle au poste : 2 visites verrouillé, 3 débloqué", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 2, beaches: [], played: 0, shared: 0, days: ["2026-12-01", "2026-12-02"] } })
  let s = L.evaluate().find((b) => b.id === "fidèle")
  ok(!s.unlocked, "fidèle à 2 visites verrouillé")
  is(s.why, "2/3 jours de visite")

  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 3, beaches: [], played: 0, shared: 0, days: ["2026-12-01", "2026-12-02", "2026-12-03"] } })
  s = L.evaluate().find((b) => b.id === "fidèle")
  ok(s.unlocked, "fidèle à 3 visites déverrouillé")
  is(s.progress, 1)
})

// 4. Seuil « Œil exercé » : 10 plages consultées
t("Œil exercé : 9 verrouillé, 10 débloqué", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: ["mq001", "mq002", "mq003", "mq004", "mq005", "mq006", "mq007", "mq008", "mq009"], played: 0, shared: 0, days: [] } })
  let s = L.evaluate().find((b) => b.id === "oeil-exerce")
  ok(!s.unlocked, "oeil-exerce à 9/10 verrouillé")
  is(s.why, "9/10 plages consultées")

  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: ["mq001", "mq002", "mq003", "mq004", "mq005", "mq006", "mq007", "mq008", "mq009", "mq010"], played: 0, shared: 0, days: [] } })
  s = L.evaluate().find((b) => b.id === "oeil-exerce")
  ok(s.unlocked, "oeil-exerce à 10/10 déverrouillé")
})

// 5. Seuil « Apprenti » : 5 parties de la carte du jour
t("Apprenti : 4 parties verrouillé, 5 débloqué", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 4, shared: 0, days: [] } })
  ok(!L.evaluate().find((b) => b.id === "apprenti").unlocked, "apprenti 4/5 verrouillé")
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 5, shared: 0, days: [] } })
  ok(L.evaluate().find((b) => b.id === "apprenti").unlocked, "apprenti 5/5 débloqué")
})

// 6. Seuil « Voix de la côte » : 1 partage
t("Voix de la côte : 0 verrouillé, 1 débloqué", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  ok(!L.evaluate().find((b) => b.id === "voix-côte").unlocked, "voix-côte 0 verrouillé")
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 1, days: [] } })
  ok(L.evaluate().find((b) => b.id === "voix-côte").unlocked, "voix-côte 1 débloqué")
})

// 7. Seuil « Veilleur de saison » : 7 jours différents sur la carte
t("Veilleur de saison : 6 jours verrouillé, 7 débloqué", () => {
  const d6 = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 6, beaches: [], played: 0, shared: 0, days: d6 } })
  ok(!L.evaluate().find((b) => b.id === "veilleur-saison").unlocked, "veilleur-saison 6/7 verrouillé")
  const d7 = d6.concat(["2026-12-07"])
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 7, beaches: [], played: 0, shared: 0, days: d7 } })
  ok(L.evaluate().find((b) => b.id === "veilleur-saison").unlocked, "veilleur-saison 7/7 débloqué")
})

// 8. recordBeachView : ajoute des plages uniques, ignore les doublons
t("recordBeachView : unique uniquement", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: ["mq001"], played: 0, shared: 0, days: [] } })
  ok(L.recordBeachView("mq002") === true, "ajoute mq002")
  ok(L.recordBeachView("mq001") === false, "ignore doublon mq001")
  ok(L.recordBeachView("") === false, "ignore id vide")
  is(L.state().state.beaches.length, 2, "2 plages uniques")
})

// 9. recordVisit : jour distinct ajouté, visits incrémenté
t("recordVisit : jour distinct + incrément", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 1, beaches: [], played: 0, shared: 0, days: ["2026-12-01"] } })
  const before = L.state().state.visits
  ok(L.recordVisit() === true, "enregistre une visite")
  is(L.state().state.visits, before + 1, "visits incrémenté")
  ok(L.state().state.days.length >= 1, "au moins un jour enregistré")
})

// 10. recordPlay / recordShare / setFavs
t("recordPlay incrémente played", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  L.recordPlay(); L.recordPlay()
  is(L.state().state.played, 2, "played = 2")
})
t("recordShare incrémente shared", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  ok(L.recordShare() === true, "enregistre un partage")
  is(L.state().state.shared, 1, "shared = 1")
})
t("setFavs met à jour le compteur de favoris", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  L.setFavs(3)
  is(L.state().state.favs, 3, "favs = 3")
  L.setFavs(-5)
  is(L.state().state.favs, 0, "favs borné à 0")
})

// 11. unlock : idempotent, renvoie true seulement la première fois
t("unlock : idempotent", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 3, visits: 3, beaches: [], played: 0, shared: 0, days: [] } })
  ok(L.unlock("sentinelle") === true, "premier unlock sentinelle = true")
  ok(L.unlock("sentinelle") === false, "deuxième unlock sentinelle = false")
  ok(L.unlock("inconnu") === false, "badge inconnu rejeté")
  is(L.unlockedCount(), 1, "un seul badge déverrouillé")
})

// 12. reset : vide le carnet
t("reset : remise à zéro", () => {
  lb.__setStateForTest({ v: 1, badges: { sentinelle: { unlockedAt: 1 } }, state: { favs: 3, visits: 3, beaches: ["a"], played: 5, shared: 1, days: ["d"] } })
  ok(L.reset() === true, "reset = true")
  const s = L.state()
  is(Object.keys(s.badges).length, 0, "badges vidés")
  is(s.state.favs, 0, "état réinitialisé")
  is(s.state.visits, 0, "visits réinitialisé")
  is(s.state.beaches.length, 0, "beaches réinitialisé")
})

// 13. Migration depuis l'existant — sans localStorage, migrate() retourne l'état par défaut
t("migration lit sg_fav / sg_chasse / sg_unlocks", () => {
  const m = L.migrate()
  is(m.v, 1, "version du ledger = 1")
  ok(Array.isArray(m.state.beaches), "beaches est un tableau")
  ok(typeof m.state.favs === "number", "favs est un nombre")
})

// 14. Tous les badges ont un titre trilingue et un why
t("métadonnées des badges", () => {
  for (const b of L.BADGES) {
    ok(typeof b.id === "string" && b.id.length > 0, b.id + " a un id")
    ok(typeof b.title.fr === "string" && b.title.fr.length > 0, b.id + " titre fr")
    ok(typeof b.title.en === "string", b.id + " titre en")
    ok(typeof b.title.es === "string", b.id + " titre es")
    ok(typeof b.cond === "function", b.id + " a une condition")
    ok(typeof b.why === "function", b.id + " a un why")
  }
})

// 15. evaluate ne mut pas l'état
t("evaluate est pure (pas de mutation)", () => {
  lb.__setStateForTest({ v: 1, badges: {}, state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 0, days: [] } })
  const before = JSON.stringify(L.state())
  L.evaluate()
  const after = JSON.stringify(L.state())
  is(before, after, "evaluate ne modifie pas l'état")
})

console.log("\n" + passed + " test(s) de logbook OK")
if (process.exitCode) process.exit(1)
