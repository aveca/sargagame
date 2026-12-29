# Factory adapter minimal

Adaptateur local Factory/OpenCode pour le Factory Mission Bus MCP
(`https://factory-mission-bus.m4ngo.workers.dev/mcp`). Un seul fichier,
aucune dépendance, Node >= 20.

## Usage (machine locale)

Première fois : device flow OAuth, approbation navigateur une fois,
token stocké dans `~/.factory-mission-bus/factory-token.json` (0600),
jamais dans Git.

```powershell
node scripts/factory-bus/factory-adapter.mjs poll --worker-id factory-local-1 --out .\factory-mission.json
node scripts/factory-bus/factory-adapter.mjs poll --worker-id factory-local-1 --repo aveca/martinique-photo-studio --mission-id "gh:aveca/martinique-photo-studio#3"
node scripts/factory-bus/factory-adapter.mjs heartbeat --mission-id "gh:aveca/martinique-photo-studio#3" --worker-id factory-local-1
node scripts/factory-bus/factory-adapter.mjs proof --mission-id "gh:aveca/martinique-photo-studio#3" --kind test --summary "outils locaux vérifiés"
node scripts/factory-bus/factory-adapter.mjs run --worker-id factory-local-1 --command "powershell -File .\run-mission.ps1"
```

`--no-device-auth` : échec rapide `factory_token_missing` si aucun token
local valide (automatisation non interactive, jamais d'attente navigateur).

## Règles

- Repos allowlistés uniquement : sargagame, bot-wow,
  martinique-photo-studio, blackjack-vision.
- Poll `authorized` puis `queued` sûres ; le serveur refuse les missions
  sensibles non autorisées (argent/prix/checkout/secrets/suppression/DNS).
- Heartbeat toutes les 60 s pendant `run`, timeout dur, preuve exit code.
- Test : `node --test scripts/factory-bus/factory-adapter.test.mjs`
