# RAPPORT DE BENCHMARK — Modèles disponibles (coût 0)

**Date** : 2026-12-29  
**Méthode** : 3 tâches (code / rapide / raisonnement), exécution locale via `ollama run`, temps mesuré avec `process.hrtime`.

## Résultats mesurés

| Modèle | Taille | Tâche | Statut | Temps | Qualité |
|--------|--------|-------|--------|-------|---------|
| qwen2.5-coder:7b | 4,7 Go | code | OK | 10 333 ms | Fonction JS de validation email correcte |
| qwen2.5-coder:7b | 4,7 Go | rapide | OK | 308 ms | "Bonjour" |
| qwen2.5-coder:7b | 4,7 Go | raisonnement | OK | 3 084 ms | "C'est vrai." + démonstration par transitivité |
| qwen2.5-coder:1.5b | 986 Mo | code | OK | 5 015 ms | Fonction JS de validation email correcte |
| qwen2.5-coder:1.5b | 986 Mo | rapide | OK | 231 ms | "Bonjour" |
| qwen2.5-coder:1.5b | 986 Mo | raisonnement | OK | 2 176 ms | "Vrai." |
| moondream:latest | 1,7 Go | code | OK | 3 091 ms | Code incorrect (vérifie dans une liste, pas une vraie regex) |
| moondream:latest | 1,7 Go | rapide | OK | 210 ms | Réponse dégradée ("!!! Hello in french in a box") |
| moondream:latest | 1,7 Go | raisonnement | OK | 165 ms | ÉCHEC ("0") |

## Modèles disponibles mais non mesurés (pas de clé API / pas de test effectué)

- `qwen2.5vl:7b` (6,0 Go, vision) — disponible sur Ollama, non testé
- `qwen3-vl:8b` (6,2 Go, vision) — disponible sur Ollama, non testé
- NVIDIA NIM `nemotron-3.5-lightning-30b-a3b` — configuré via OpenCode, clé requise (non fournie, pas de secret dans le chat)
- OpenRouter free — configuré via OpenCode, clé requise (non fournie)
- LLM7 — solde épuisé (déjà noté), fallback bas

## Recommandation de rôles par modèle

| Rôle | Modèle choisi | Justification |
|------|--------------|---------------|
| Code | qwen2.5-coder:7b | Meilleure qualité de génération code (10,3s acceptable) |
| Rapide | qwen2.5-coder:1.5b | Latence faible (231 ms), qualité suffisante |
| Raisonnement | qwen2.5-coder:7b | Meilleure qualité de raisonnement (3,1s) |
| Vision | qwen2.5vl:7b ou qwen3-vl:8b | Disponibles localement, à tester si besoin vision |
| Fallback (quota épuisé) | qwen2.5-coder:1.5b | Fallback bas si qwen2.5-coder:7b indisponible |

## Téléchargement de modèles Ollama

Aucun nouveau modèle téléchargé : pas de gain mesuré justifiant l'utilisation de VRAM/disque supplémentaire. Les modèles déjà installés suffisent.

## Fournisseurs connectés

Nvidia (NIM), Ollama, OpenRouter free, Router, LLM7. Router fast/reasoning activés dans l'UI OpenCode. MCP actifs : playwright, github, cloudflare, chrome-devtools, memory, desktop-commander.

## Contraintes respectées

- Aucun achat, aucun abonnement, aucune clé API dans le chat/Git
- Clés API uniquement via coffre/flux sécurisé (aucune valeur transmise)
- Fallback automatique si quota/solde épuisé (OpenCode free et LLM7 déjà en fallback bas)
