// Test adaptateur Factory contre un faux Mission Bus MCP local.
// Prouve la séquence poll -> claim -> heartbeat -> preuve, sans réseau réel.
// Lancer: node --test scripts/factory-bus/factory-adapter.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import test from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const mission = {
  id: "gh:aveca/martinique-photo-studio#3",
  repo: "aveca/martinique-photo-studio",
  title: "Audit infrastructure locale",
  status: "queued",
  priority: "P2",
  version: 1,
};

function startMockBus(calls) {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const msg = JSON.parse(body || "{}");
      const reply = (result) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
      };
      if (msg.method === "initialize") return reply({ protocolVersion: "2025-06-18" });
      if (msg.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
      if (msg.method === "tools/call") {
        const { name, arguments: args } = msg.params;
        calls.push({ name, args });
        const structured = (o) => reply({ structuredContent: o, content: [{ type: "text", text: JSON.stringify(o) }] });
        if (name === "list_missions") {
          return structured({ missions: args.status === "queued" ? [mission] : [] });
        }
        if (name === "update_mission_status") {
          return structured({ mission: { ...mission, status: args.status, version: mission.version + 1, assigned_worker: args.worker_id } });
        }
        if (name === "add_mission_proof") {
          return structured({ mission: { ...mission, status: "running", proofs: [{ kind: args.kind, summary: args.summary }] } });
        }
      }
      res.writeHead(400); res.end("{}");
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function runAdapter(port, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(here, "factory-adapter.mjs"), ...args], {
      env: {
        ...process.env,
        MISSION_BUS_URL: `http://127.0.0.1:${port}/mcp`,
        MISSION_BUS_FACTORY_TOKEN: "test-token-not-a-secret",
      },
    });
    let out = "", err = "";
    child.stdout.on("data", (c) => { out += c; });
    child.stderr.on("data", (c) => { err += c; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

test("poll claim heartbeat preuve sur mission MPS #3", async () => {
  const calls = [];
  const server = await startMockBus(calls);
  const port = server.address().port;
  try {
    const poll = await runAdapter(port, [
      "poll", "--worker-id", "factory-test-1",
      "--repo", "aveca/martinique-photo-studio",
      "--mission-id", mission.id, "--no-device-auth",
    ]);
    assert.equal(poll.code, 0, poll.err);
    assert.match(poll.out, /"claimed": true/);

    const hb = await runAdapter(port, [
      "heartbeat", "--mission-id", mission.id, "--worker-id", "factory-test-1", "--no-device-auth",
    ]);
    assert.equal(hb.code, 0, hb.err);

    const proof = await runAdapter(port, [
      "proof", "--mission-id", mission.id, "--kind", "test",
      "--summary", "adaptateur minimal prouvé", "--no-device-auth",
    ]);
    assert.equal(proof.code, 0, proof.err);

    const names = calls.map((c) => c.name);
    assert.deepEqual(names, [
      "list_missions", "list_missions", "update_mission_status",
      "update_mission_status", "add_mission_proof",
    ]);
    const claim = calls[2].args;
    assert.equal(claim.status, "running");
    assert.equal(claim.worker_id, "factory-test-1");
    assert.equal(claim.expected_version, 1);
  } finally {
    server.close();
  }
});

test("sans token et --no-device-auth: échec rapide explicite", async () => {
  const child = spawn(process.execPath, [join(here, "factory-adapter.mjs"), "poll", "--worker-id", "x", "--no-device-auth"], {
    env: {
      ...process.env,
      MISSION_BUS_URL: "http://127.0.0.1:9/mcp",
      MISSION_BUS_FACTORY_TOKEN: "",
      MISSION_BUS_TOKEN_FILE: "/tmp/factory-adapter-test-absent-token.json",
    },
  });
  let err = "";
  child.stderr.on("data", (c) => { err += c; });
  const code = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(code, 1);
  assert.match(err, /factory_token_missing/);
});

test("dédup claim authorized+queued et lease invalide rejeté sans réseau", async () => {
  const calls = [];
  const server = createServer((req, res) => {
    let body = ""; req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const msg = JSON.parse(body || "{}");
      const reply = (result) => { res.writeHead(200, {"Content-Type":"application/json"});
        res.end(JSON.stringify({jsonrpc:"2.0", id:msg.id, result})); };
      if (msg.method === "initialize") return reply({protocolVersion:"2025-06-18"});
      if (msg.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
      const {name, arguments: args} = msg.params; calls.push({name, args});
      if (name === "list_missions") return reply({structuredContent:{missions:[mission]},
        content:[{type:"text",text:"{}"}]});
      // claim refusé: déjà pris
      return reply({isError:true, content:[{type:"text",text:"mission_claimed: déjà claimée"}]});
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const poll = await runAdapter(server.address().port,
      ["poll","--worker-id","w1","--no-device-auth"]);
    assert.equal(poll.code, 0, poll.err);
    assert.match(poll.out, /"claimed":false/);
    // 2 listes, mais UN seul essai de claim malgré le doublon authorized+queued
    assert.equal(calls.filter((c) => c.name === "update_mission_status").length, 1);
    const bad = await runAdapter(server.address().port,
      ["poll","--worker-id","w1","--lease-seconds","abc","--no-device-auth"]);
    assert.equal(bad.code, 1);
    assert.match(bad.err, /lease-seconds invalide/);
  } finally { server.close(); }
});

test("lease perdu pendant run: enfant arrêté, ni proof ni done, exit 75", async () => {
  const calls = [];
  let updates = 0;
  const server = createServer((req, res) => {
    let body = ""; req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const msg = JSON.parse(body || "{}");
      const reply = (result) => { res.writeHead(200, {"Content-Type":"application/json"});
        res.end(JSON.stringify({jsonrpc:"2.0", id:msg.id, result})); };
      if (msg.method === "initialize") return reply({protocolVersion:"2025-06-18"});
      if (msg.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
      const {name, arguments: args} = msg.params; calls.push({name, args});
      const structured = (o) => reply({structuredContent:o, content:[{type:"text",text:JSON.stringify(o)}]});
      if (name === "list_missions") return structured({missions: args.status === "queued" ? [mission] : []});
      if (name === "update_mission_status") {
        updates += 1;
        if (updates === 1) return structured({mission:{...mission,status:"running",version:2}});
        return reply({isError:true, content:[{type:"text",text:"mission_claimed: repris par w2"}]});
      }
      return structured({mission});
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const started = Date.now();
    const run = await runAdapter(server.address().port,
      ["run","--worker-id","w1","--heartbeat-seconds","1","--no-device-auth",
       "--command","sleep 30"]);
    assert.equal(run.code, 75, run.out + run.err);
    assert.ok(Date.now() - started < 15000, "enfant arrêté vite, pas après 30 s");
    assert.match(run.out, /lease_lost/);
    assert.equal(calls.filter((c) => c.name === "add_mission_proof").length, 0);
  } finally { server.close(); }
});
