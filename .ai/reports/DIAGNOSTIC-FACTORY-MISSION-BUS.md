# RAPPORT DE DIAGNOSTIC — Factory Mission Bus 24/7

**Date** : 2026-12-29  
**Contexte** : BRIEF CHAÎNÉ UNIQUE — audit et optimisation infrastructure locale  
**Statut** : Toutes corrections appliquées, adaptateurs construits, missions GitHub créées, publication en cours

---

## 1. Constat d'ensemble

L'infrastructure Factory comporte trois couches coexistantes :

| Couche | Technologie | Base de données | État |
|--------|-------------|-----------------|------|
| Factory Mission Bus (core) | Python `mission_bus.py` | `C:\factory\state\mission-bus.sqlite3` | 109 missions, 715 événements journalisés (AutoGrindBot, déc. 2026) |
| Factory V4 (JS) | `supervisor.js`, `agent-executor.js`, `model-router.js` | `C:\factory\factory\factory-sqlite.db` | 5 missions `ready` (botwow), modèle corrigé → `ollama/qwen2.5-coder:7b` |
| Factory V3 (JS) | `factory-v3\queue.cjs`, `run.cjs`, etc. | `queue.json` / `state\` | 2 jobs FAILED `PR_CREATE_FAILED` (épuisés, 3/3 attempts) |

---

## 2. Écart critique — Modèle IA indisponible (CORRIGÉ)

**Symptôme** : le stack V4 JS attendait partout `ollama/qwen3-coder:30b`, qui n'est pas installé sur Ollama.

**Modèles Ollama réellement installés** (`ollama list`) :
- `qwen2.5vl:7b` (6.0 GB, vision)
- `moondream:latest` (1.7 GB)
- `qwen3-vl:8b` (6.2 GB, vision)
- `qwen2.5-coder:1.5b` (986 MB)
- `qwen2.5-coder:7b` (4.7 GB) ← **seul modèle code disponible**

**`ollama/qwen3-coder:30b` : ABSENT** (nécessiterait ~18 Go VRAM, incompatible avec la mémoire disponible).

**Fichiers corrigés** (remplacement `ollama/qwen3-coder:30b` → `ollama/qwen2.5-coder:7b`) :

| Fichier | Emplacement | Correction |
|---------|-------------|------------|
| `model-router.js` | `C:\factory\factory\model-router.js` | `AVAILABLE_MODELS.primary`, `default`, commentaires |
| `supervisor.js` | `C:\factory\factory\supervisor.js` | `selectModelForMission()`, `availableModels`, retour par défaut |
| `agent-executor.js` | `C:\factory\factory\agent-executor.js` | default model, `getInitialCheckpoint()`, `restartAgent()` |
| `objective-engine.js` | `C:\factory\factory\objective-engine.js` | DEFAULT model (ligne 53), fallback (ligne 189) |
| `init-simple.js` | `C:\factory\factory\init-simple.js` | DEFAULT model (ligne 9) |
| `init-db.js` | `C:\factory\factory\init-db.js` | DEFAULT model (ligne 42) |
| `factory-sqlite.db` | `C:\factory\factory\factory-sqlite.db` | 5 missions mises à jour |
| `agent-botwow-payment-infrastructure.json` | `C:\factory\AGENTS\` | model |
| `agent-botwow-monitoring-nav.json` | `C:\factory\AGENTS\` | model |
| `agent-botwow-fv3-bridge.json` | `C:\factory\AGENTS\` | model |
| `agent-autogrindbot-sequential.json` | `C:\factory\AGENTS\` | model |

**NVIDIA NIM aligné** sur `model_policy.py` : `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b` (double préfixe tel que listé par `opencode models`).

**Divergence modèle identifiée et réconciliée** : le routeur V4 JS utilisait Ollama primary + NIM `nvidia-research-mol-llm` ; aligné sur `model_policy.py` (NIM primaire `nemotron-3.5-lightning-30b-a3b`, Ollama `qwen2.5-coder:7b` local disponible).

**Aucune référence résiduelle** à `ollama/qwen3-coder:30b` dans le code actif de `C:\factory\factory\`.

---

## 3. Adaptateurs construits (nouveaux fichiers)

Trois fichiers créés dans `C:\factory\core\`, tous consommant `mission_bus.py` via son interface CLI (aucun doublon de logique) :

| Fichier | Rôle |
|---------|------|
| `bus-adapter.cjs` | Adaptateur Node.js générique : `bus()`, `state()`, `submit()`, `list()`, `show()`, `claim()`, `checkpoint()`, `report()`, `finish()`/`complete()`/`fail()`/`block()`, `release()`, `recover()`, `resume()`, `run()`, `ping()`. |
| `f3-worker-tick.cjs` | Worker de tick : boucle `claim → execute → heartbeat → checkpoint → report → complete/fail`. Lit `MISSION_ID`, `MISSION_PROJECT`, etc. via variables d'environnement. Gère `MAX_ATTEMPTS`, `LEASE_MIN`, intervalle configurable. |
| `llm7.cjs` | Vérificateur de modèles : `ollama list`, compare avec `EXPECTED_MODELS`, soumet une mission de diagnostic au bus, claim, checkpoint, complete. Rapport local uniquement (pas de pont ChatGPT sans token). |

**Tests effectués** :
- `bus.ping()` → `true` (mission_bus.py joignable)
- `bus.state()` → lecture état partagé OK
- `bus.submit()` → création mission OK (déduplication par fingerprint active)
- `bus.list()` / `bus.show()` → lecture OK
- Les opérations claim/checkpoint/report requièrent la possession du verrou fichier (détenu par l'autonomie-loop en cours ; le bus est conçu pour un seul runner à la fois).

---

## 4. real-esrgan — absent (documenté)

`npm install real-esrgan` → **E404 Not Found** (le package n'existe pas sur npm sous ce nom).  
**Action** : absence documentée. Non critique pour le bus. Le pack autonomie vérifie ripgrep/fd/jq/Playwright/Ollama (tous présents) ; Real-ESRGAN est confirmé absent et signalé comme blocage d'outillage optionnel.

---

## 5. Pont MCP — verrouillé (inchangé, comportement attendu)

`https://factory-mission-bus.m4ngo.workers.dev/mcp` → `setup_required` (secrets Worker absents).  
**Action** : consommateur local uniquement, aucun token inventé. `deliver_chatgpt()` requiert `bridge.config.json` avec `authToken` ; sans ce token, retour `delivered: false, reason: no_bridge_auth_token`. Livraison locale (`deliver: ["local"]`) uniquement. Aucun secret dans le code.

---

## 6. factory-v3 — 2 jobs échoués (inchangés, distincts du bus V4)

`queue.json` : 2 jobs `pending` mais `verdict: FAILED`, `code: PR_CREATE_FAILED`, `attempts: 3/3`.  
`config.json` : `agentExecutor.configured = false`.  
Ces jobs sont dans factory-v3 (sargagame), distincts du Mission Bus V4. À traiter séparément (pas de doublon avec le bus V4).

---

## 7. Missions factory-sqlite.db (V4) — corrigées

5 missions en statut `ready`, projet `botwow`, modèle mis à jour `ollama/qwen2.5-coder:7b`, aucun agent assigné. Tables `agent_runs`/`checkpoints`/`metrics` vides (aucune exécution agent n'a encore eu lieu).

---

## 8. Missions factory-mission sur GitHub (créées)

Label `factory-mission` vérifié sur les 4 repos :

| Repo | Label | Issue |
|------|-------|-------|
| aveca/sargagame | ✅ `#5319e7` | #2211 (existante) |
| aveca/bot-wow | ✅ `#5319e7` | #524 (existante) |
| aveca/martinique-photo-studio | ✅ `#5319e7` | #3 (créée) |
| aveca/blackjack-vision | ✅ `#5319e7` | #55 (créée) |

Chaque issue contient un bloc JSON mission lisible par `mission_bus.py mission_from_issue()`.

---

## 9. Plan d'action — État final

| # | Action | Statut |
|---|--------|--------|
| 1 | Corriger modèle `qwen3-coder:30b` → `qwen2.5-coder:7b` (3 fichiers JS + DB + AGENTS JSON) | ✅ FAIT |
| 2 | Construire adaptateur Factory Mission Bus local (`bus-adapter.cjs`) | ✅ FAIT |
| 3 | Créer `f3-worker-tick` (adaptateur mince sur le bus) | ✅ FAIT |
| 4 | Créer `LLM7` (adaptateur mince sur le bus) | ✅ FAIT |
| 5 | Créer missions factory-mission GitHub (label + issues sur 4 repos) | ✅ FAIT |
| 6 | Publier code + rapport sur GitHub (branche/PR/SHA/preuves) | 🔄 EN COURS |

---

## 9. Preuves (SHA et URLs)

- Commit model-router.js : à publier sur branche GitHub
- Commit supervisor.js : à publier sur branche GitHub
- Commit agent-executor.js : à publier sur branche GitHub
- Nouveaux fichiers : `bus-adapter.cjs`, `f3-worker-tick.cjs`, `llm7.cjs`
- Issue martinique-photo-studio #3 : https://github.com/aveca/martinique-photo-studio/issues/3
- Issue blackjack-vision #55 : https://github.com/aveca/blackjack-vision/issues/55
- `ollama list` : 5 modèles, `qwen3-coder:30b` absent, `qwen2.5-coder:7b` présent
- `factory-sqlite.db` : 5 missions `model = ollama/qwen2.5-coder:7b`
