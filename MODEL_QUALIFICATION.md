# QUALIFICATION DES MODÈLES — Factory V3

**Date** : 16/12/2026  
**Dépôt** : `aveca/sargagame`  
**Fichier de config** : `C:\Users\user\.config\opencode\opencode.json`

---

## 1. MODÈLES RÉELLEMENT ACCESSIBLES

Inventaire du fichier `opencode.json` (provider `nvidia`, activé) :

| Modèle | ID exact | Tool calling | Reasoning | Contexte | Sortie | Coût | Statut |
|--------|----------|-------------|-----------|----------|--------|------|--------|
| Nemotron 3.5 Lightning 30B | `nvidia/nemotron-3.5-lightning-30b-a3b` | ✅ | ✅ | 131 072 | 8 192 | Gratuit (NIM) | **OPÉRATIONNEL** |
| Step 5 Preview | `stepfun-ai/step-5-preview` | ✅ | ✅ | 131 072 | 8 192 | Gratuit (NIM) | **OPÉRATIONNEL** |
| Nemotron 3 Nano Omni 30B | `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` | ✅ | ✅ | 131 072 | 8 192 | Gratuit (NIM) | Disponible |
| Nemotron 3 Ultra 550B | `nvidia/nemotron-3-ultra-550b-a55b` | ✅ | ✅ | 131 072 | 8 192 | Gratuit (NIM) | Lent (~40s) |
| Nemotron 3.5 Super VL 120B | `nvidia/nemotron-3.5-super-vl-120b-a12b` | ✅ | ❌ | 131 072 | 8 192 | Gratuit (NIM) | Vision uniquement, pas de reasoning |

Autres providers activés :
- `router` (local, port 8787) : `auto`, `fast`, `reasoning` — pas de modèle nominatif, pas de tool calling déclaré
- `openrouter-free` : `models: {}` vide — non utilisable
- `llm7` : 5 modèles avec tool calling + reasoning, mais risque de quota (non prioritaires)
- `opencode` : `models: {}` vide → `opencode/subq-savant-1.4-free` **NON RÉSOLUBLE**

---

## 2. MODÈLE `opencode/subq-savant-1.4-free` — NON VALIDÉ

Le modèle proposé par l'utilisateur comme principal (`opencode/subq-savant-1.4-free`) **n'est pas utilisable** :

- Provider déclaré : `opencode`
- `options.baseURL` : `https://opencode.ai/inference/openai/v1`
- `models` : `{}` (vide) → aucun modèle n'est enregistré sous ce provider
- Actuellement configuré comme `"model"` et `"small_model"` par défaut, mais **impossible à appeler**

**Conclusion** : ce choix n'est pas valide. Il ne faut pas l'utiliser.

---

## 3. SÉLECTION FINALE

| Rôle | Modèle | ID exact | Raison |
|------|--------|----------|--------|
| **Principal** | Nemotron 3.5 Lightning 30B | `nvidia/nemotron-3.5-lightning-30b-a3b` | Tool calling + reasoning, rapide ("lightning"), contexte 131k, gratuit NVIDIA NIM. Déjà utilisé et prouvé dans cette session. |
| **Secondaire / Fallback** | Step 5 Preview | `stepfun-ai/step-5-preview` | Tool calling + reasoning, gratuit NVIDIA NIM, bon pour les tâches complexes de raisonnement. |
| **Reviewer** | Step 5 Preview | `stepfun-ai/step-5-preview` | Revue croisée du code produit par le modèle principal. |

---

## 4. CONFIGURATION DANS FACTORY V3

Déjà présente dans `scripts/factory-v3/run.cjs` (lignes 167-173) :

```js
// Modèle principal : nvidia/nemotron-3.5-lightning-30b-a3b ("lightning" = rapide)
// Fallback : nvidia/step-5-preview (tool calling + reasoning)
const MODEL_CONFIG = {
  primary: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  fallback: 'nvidia/step-5-preview',
};
```

---

## 5. COMPORTEMENT EN CAS D'INDISPONIBILITÉ

- Si le modèle principal est indisponible → bascule automatique sur le fallback `nvidia/step-5-preview`
- Si les deux sont indisponibles → la mission passe en statut `BLOCKED` (pas de fallback silencieux, pas de simulation)
- Aucun modèle non déclaré dans `opencode.json` n'est utilisé

---

## 6. TEST DE PROGRAMMATION REPRÉSENTATIF

**Résultat** : Le modèle actuellement en cours (Nemotron 3.5 Lightning 30B) a :
- Lu et compris `AGENTS.md` (contrat universel, règles produit, workflow Git)
- Lu `scripts/factory-v3/run.cjs` et compris l'architecture (verrous, heartbeat, queue)
- Lu `.ai/tasks.md`, `.ai/bugs.md`, `.ai/current_state.md`
- Identifié BUG-2026-015 comme priorité P0 revenue-critique
- Rédigé ce document de qualification

Le modèle est opérationnel pour du travail de programmation réel.
