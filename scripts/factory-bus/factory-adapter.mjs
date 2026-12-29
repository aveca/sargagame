#!/usr/bin/env node
// Adaptateur Factory/OpenCode minimal — Factory Mission Bus (MCP Streamable HTTP).
// Aucune dépendance, Node >= 20. Aucun secret dans le code ni dans Git :
// le token vit dans ~/.factory-mission-bus/factory-token.json (0600),
// obtenu par device flow OAuth approuvé une fois dans le navigateur.
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ENDPOINT = process.env.MISSION_BUS_URL ?? "https://factory-mission-bus.m4ngo.workers.dev/mcp";
const TIMEOUT_MS = Number(process.env.MISSION_BUS_FETCH_TIMEOUT_MS ?? "15000");
const TOKEN_FILE = process.env.MISSION_BUS_TOKEN_FILE ?? join(homedir(), ".factory-mission-bus", "factory-token.json");
const ACTIVE_REPOS = new Set([
  "aveca/sargagame",
  "aveca/bot-wow",
  "aveca/martinique-photo-studio",
  "aveca/blackjack-vision",
]);

let token = process.env.MISSION_BUS_FACTORY_TOKEN;
let nextId = 1;

function timedFetch(url, init = {}) {
  return fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS) });
}

async function saveTokens(data) {
  token = data.access_token;
  await mkdir(dirname(TOKEN_FILE), { recursive: true });
  await writeFile(
    TOKEN_FILE,
    JSON.stringify({
      refresh_token: data.refresh_token,
      access_token: data.access_token,
      expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
    }),
    { mode: 0o600 },
  );
}

// Token: env > fichier local valide > refresh > device flow (interactif).
// --no-device-auth : échec rapide et explicite au lieu d'attendre une
// approbation navigateur (cron/automatisation non interactive).
async function ensureToken({ allowDeviceAuth = true } = {}) {
  if (token) return;
  const origin = new URL(ENDPOINT).origin;
  try {
    const saved = JSON.parse(await readFile(TOKEN_FILE, "utf8"));
    if (saved.access_token && saved.expires_at > Date.now() + 60_000) {
      token = saved.access_token;
      return;
    }
    if (saved.refresh_token) {
      const r = await timedFetch(`${origin}/oauth/token`, {
        method: "POST",
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: saved.refresh_token }),
      });
      if (r.ok) return saveTokens(await r.json());
    }
  } catch { /* pas de token local: device flow ci-dessous */ }
  if (!allowDeviceAuth) {
    throw new Error(
      `factory_token_missing: aucun token Factory valide dans ${TOKEN_FILE} et --no-device-auth actif. ` +
      "Lancer une fois sans ce flag sur la machine locale pour approuver le device flow.",
    );
  }
  const start = await (await timedFetch(`${origin}/oauth/device_authorization`, {
    method: "POST",
    body: new URLSearchParams({ scope: "missions:read missions:update missions:proof offline_access" }),
  })).json();
  console.error(`Factory Mission Bus: ouvre ${start.verification_uri_complete} et clique Autoriser (code ${start.user_code}).`);
  const deadline = Date.now() + (start.expires_in ?? 900) * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, (start.interval ?? 5) * 1000));
    const r = await timedFetch(`${origin}/oauth/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: start.device_code,
      }),
    });
    if (r.ok) return saveTokens(await r.json());
  }
  throw new Error("Autorisation Factory expirée; relancer la commande.");
}

async function rpc(method, params, notification = false) {
  const response = await timedFetch(ENDPOINT, {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(notification ? {} : { id: nextId++ }),
      method,
      ...(params ? { params } : {}),
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Mission Bus HTTP ${response.status}: ${text.slice(0, 500)}`);
  if (notification || !text) return undefined;
  const payload = JSON.parse(text);
  if (payload.error) throw new Error(`MCP ${payload.error.code}: ${payload.error.message}`);
  return payload.result;
}

async function initialize(opts) {
  await ensureToken(opts);
  await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "factory-adapter", version: "1.0.0" },
  });
  await rpc("notifications/initialized", undefined, true);
}

async function callTool(name, args) {
  const result = await rpc("tools/call", { name, arguments: args });
  if (!result) throw new Error(`Réponse MCP vide pour ${name}`);
  if (result.isError) {
    throw new Error(result.content?.map((i) => i.text).filter(Boolean).join("\n") || "Erreur outil MCP");
  }
  return result.structuredContent;
}

const arg = (args, name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const requireArg = (args, name) => {
  const v = arg(args, name);
  if (!v) throw new Error(`${name} requis`);
  return v;
};

// Poll + claim : authorized d'abord, puis queued sûres (le serveur refuse
// les sensibles). --mission-id cible une mission précise (ex. MPS #3).
export async function claimNext(args) {
  const workerId = requireArg(args, "--worker-id");
  const repo = arg(args, "--repo");
  if (repo && !ACTIVE_REPOS.has(repo)) throw new Error(`Repo hors allowlist: ${repo}`);
  const missionId = arg(args, "--mission-id");
  const lease = Number(arg(args, "--lease-seconds") ?? "900");
  const candidates = [];
  for (const status of ["authorized", "queued"]) {
    const { missions } = await callTool("list_missions", {
      status,
      ...(repo ? { repo } : {}),
      limit: 50,
    });
    candidates.push(...missions);
  }
  for (const candidate of candidates) {
    if (missionId && candidate.id !== missionId) continue;
    try {
      const { mission } = await callTool("update_mission_status", {
        mission_id: candidate.id,
        status: "running",
        worker_id: workerId,
        lease_seconds: lease,
        expected_version: candidate.version,
      });
      return mission;
    } catch (error) {
      const m = error instanceof Error ? error.message : String(error);
      if (/mission_claimed|version_conflict|sensitive_mission_requires_authorization|Mission sensible/.test(m)) continue;
      throw error;
    }
  }
  return undefined;
}

export async function heartbeat(missionId, workerId, leaseSeconds = 900) {
  const { mission } = await callTool("update_mission_status", {
    mission_id: missionId,
    status: "running",
    worker_id: workerId,
    lease_seconds: leaseSeconds,
  });
  return mission;
}

export async function addProof(missionId, kind, summary, url, sha) {
  const { mission } = await callTool("add_mission_proof", {
    mission_id: missionId,
    kind,
    summary,
    ...(url ? { url } : {}),
    ...(sha ? { sha } : {}),
    created_by: "factory",
  });
  return mission;
}

export async function setStatus(missionId, status, workerId, note) {
  const { mission } = await callTool("update_mission_status", {
    mission_id: missionId,
    status,
    ...(workerId ? { worker_id: workerId } : {}),
    ...(note ? { note } : {}),
  });
  return mission;
}

async function writeMissionFile(path, mission) {
  const absolute = resolve(path);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, `${JSON.stringify(mission, null, 2)}\n`, { mode: 0o600 });
  return absolute;
}

async function runCommand(args) {
  const workerId = requireArg(args, "--worker-id");
  const command = requireArg(args, "--command");
  const mission = await claimNext(args);
  if (!mission) {
    console.log(JSON.stringify({ claimed: false, reason: "aucune mission claimable" }));
    return;
  }
  const missionFile = await writeMissionFile(arg(args, "--out") ?? "./factory-mission.json", mission);
  console.log(JSON.stringify({ claimed: true, mission_id: mission.id, repo: mission.repo, mission_file: missionFile }));
  const child = spawn(command, {
    shell: true,
    stdio: "inherit",
    env: { ...process.env, FACTORY_MISSION_ID: mission.id, FACTORY_MISSION_REPO: mission.repo, FACTORY_MISSION_FILE: missionFile },
  });
  let inFlight = false;
  const timer = setInterval(() => {
    if (inFlight) return;
    inFlight = true;
    heartbeat(mission.id, workerId)
      .catch((e) => console.error(`Heartbeat échoué: ${e instanceof Error ? e.message : e}`))
      .finally(() => { inFlight = false; });
  }, 60_000);
  const timeoutSeconds = Number(arg(args, "--timeout-seconds") ?? "3600");
  const killTimer = timeoutSeconds > 0
    ? setTimeout(() => { child.kill("SIGTERM"); setTimeout(() => child.kill("SIGKILL"), 10_000).unref(); }, timeoutSeconds * 1000)
    : undefined;
  const exitCode = await new Promise((res, rej) => {
    child.on("error", rej);
    child.on("close", (code) => res(code ?? 1));
  }).finally(() => { clearInterval(timer); if (killTimer) clearTimeout(killTimer); });
  if (exitCode === 0) {
    await addProof(mission.id, "test", `Commande Factory terminée exit 0 pour ${mission.id}`);
    const done = await setStatus(mission.id, "done", workerId, "Exécution Factory terminée; preuves à relire par Muse");
    console.log(JSON.stringify({ mission_id: mission.id, status: done.status, exit_code: exitCode }));
  } else {
    await addProof(mission.id, "blocker", `Commande Factory terminée exit ${exitCode} pour ${mission.id}`);
    const blocked = await setStatus(mission.id, "blocked", workerId, `Exit code ${exitCode}; diagnostic requis`);
    console.log(JSON.stringify({ mission_id: mission.id, status: blocked.status, exit_code: exitCode }));
    process.exitCode = exitCode;
  }
}

export async function main(argv = process.argv.slice(2)) {
  const [command, ...args] = argv;
  await initialize({ allowDeviceAuth: !args.includes("--no-device-auth") });
  if (command === "poll") {
    const mission = await claimNext(args);
    if (!mission) return console.log(JSON.stringify({ claimed: false, reason: "aucune mission claimable" }));
    const out = arg(args, "--out");
    const missionFile = out ? await writeMissionFile(out, mission) : undefined;
    return console.log(JSON.stringify({ claimed: true, mission, mission_file: missionFile }, null, 2));
  }
  if (command === "heartbeat") {
    const mission = await heartbeat(requireArg(args, "--mission-id"), requireArg(args, "--worker-id"),
      Number(arg(args, "--lease-seconds") ?? "900"));
    return console.log(JSON.stringify({ mission }, null, 2));
  }
  if (command === "proof") {
    const mission = await addProof(requireArg(args, "--mission-id"), arg(args, "--kind") ?? "report",
      requireArg(args, "--summary"), arg(args, "--url"), arg(args, "--sha"));
    return console.log(JSON.stringify({ mission }, null, 2));
  }
  if (command === "status") {
    const mission = await setStatus(requireArg(args, "--mission-id"), requireArg(args, "--status"),
      arg(args, "--worker-id"), arg(args, "--note"));
    return console.log(JSON.stringify({ mission }, null, 2));
  }
  if (command === "run") return runCommand(args);
  throw new Error("Commandes: poll | heartbeat | proof | status | run");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
