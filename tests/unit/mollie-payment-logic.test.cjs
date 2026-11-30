const assert = require("node:assert/strict");

(async () => {
  const { default: worker } = await import("../../workers/sargagame/index.js");
  const env = {
    MOLLIE_API_KEY: "test_only_key",
    SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_KEY: "test_only_service_key"
  };
  const state = { payment: null, apiStatus: 200, rpcStatus: 204, rpcBody: null, rpcCalls: [] };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.startsWith("https://api.mollie.com/v2/payments/")) {
      return new Response(JSON.stringify(state.payment || {}), {
        status: state.apiStatus, headers: { "content-type": "application/json" }
      });
    }
    if (url === env.SUPABASE_URL + "/rest/v1/rpc/sg_upsert_payment_grant") {
      state.rpcCalls.push({ url, init, body: JSON.parse(init.body) });
      if (state.rpcStatus === 204) return new Response(null, { status: 204 });
      return new Response(JSON.stringify(state.rpcBody || { code: "test_error" }), {
        status: state.rpcStatus, headers: { "content-type": "application/json" }
      });
    }
    throw new Error("Unexpected fetch URL: " + url);
  };

  function makePayment(overrides = {}) {
    return {
      id: "tr_testpaid",
      status: "paid",
      amount: { currency: "EUR", value: "14.99" },
      metadata: { pass: "p30", email: "buyer@example.com", source: "test" },
      ...overrides
    };
  }
  async function paymentStatus(payment, payload = {}) {
    state.payment = payment;
    state.apiStatus = 200;
    state.rpcStatus = 204;
    state.rpcBody = null;
    state.rpcCalls = [];
    const response = await worker.fetch(new Request("https://worker.test/api/mollie", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "payment_status", paymentId: payment.id || "tr_testpaid", ...payload })
    }), env);
    return { response, body: await response.json() };
  }

  try {
    // Paid EUR p30 payment grants through the RPC with its named parameters.
    let result = await paymentStatus(makePayment(), { email: "buyer@example.com" });
    assert.equal(result.response.status, 200);
    assert.equal(result.body.paid, true);
    assert.equal(state.rpcCalls.length, 1);
    assert.equal(state.rpcCalls[0].url, env.SUPABASE_URL + "/rest/v1/rpc/sg_upsert_payment_grant");
    assert.deepEqual(Object.keys(state.rpcCalls[0].body).sort(), [
      "p_currency", "p_email", "p_expires_at", "p_granted_at", "p_metadata", "p_pass", "p_payment_id"
    ].sort());
    assert.equal(state.rpcCalls[0].body.p_payment_id, "tr_testpaid");
    assert.equal(state.rpcCalls[0].body.p_pass, "p30");
    assert.equal(state.rpcCalls[0].body.p_email, "buyer@example.com");
    assert.equal(state.rpcCalls[0].body.p_currency, "EUR");
    assert.ok(Number.isFinite(Date.parse(state.rpcCalls[0].body.p_expires_at)));

    // A paid payment with an amount inconsistent with the configured p30 EUR price never grants.
    result = await paymentStatus(makePayment({ amount: { currency: "EUR", value: "1.00" } }));
    assert.equal(result.response.status, 409);
    assert.equal(result.body.paid, false);
    assert.equal(state.rpcCalls.length, 0);

    // SOS is the only B2C pass allowed to have an empty email.
    result = await paymentStatus(makePayment({
      id: "tr_sostest",
      amount: { currency: "EUR", value: "1.00" },
      metadata: { pass: "sos", email: "", source: "sos_plage" }
    }));
    assert.equal(result.response.status, 200);
    assert.equal(result.body.paid, true);
    assert.equal(state.rpcCalls.length, 1);
    assert.equal(state.rpcCalls[0].body.p_pass, "sos");
    assert.equal(state.rpcCalls[0].body.p_email, "");

    // Email ownership mismatch blocks a grant.
    result = await paymentStatus(makePayment(), { email: "attacker@example.com" });
    assert.equal(result.response.status, 403);
    assert.equal(state.rpcCalls.length, 0);

    // A missing RPC fails closed rather than granting without idempotence.
    state.payment = makePayment();
    state.rpcStatus = 404;
    state.rpcBody = { code: "PGRST202" };
    const response = await worker.fetch(new Request("https://worker.test/api/mollie", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "payment_status", paymentId: "tr_testpaid", email: "buyer@example.com" })
    }), env);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "rpc_unavailable");

    // Non-paid Mollie statuses cannot grant.
    state.payment = makePayment({ status: "open" });
    state.rpcStatus = 204;
    state.rpcCalls = [];
    const pending = await worker.fetch(new Request("https://worker.test/api/mollie", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "payment_status", paymentId: "tr_testpaid" })
    }), env);
    assert.equal(pending.status, 200);
    assert.equal((await pending.json()).paid, false);
    assert.equal(state.rpcCalls.length, 0);

    // ── Retrait du parcours SOS (2026-11-09) ─────────────────────────────────
    // CRÉATION : un pass « sos » ne peut plus être vendu (aucun montant libre).
    // LIVRAISON : un paiement « sos » DÉJÀ encaissé reste livré (encaisser
    // sans livrer serait un trou de confiance).
    const createCalls = [];
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      if (url === "https://api.mollie.com/v2/payments" && (init.method || "GET") === "POST") {
        createCalls.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ id: "tr_created01", _links: { checkout: { href: "https://mollie.test/checkout/tr_created01" } } }), {
          status: 201, headers: { "content-type": "application/json" }
        });
      }
      return originalFetch(input, init);
    };
    const sosCreate = await worker.fetch(new Request("https://worker.test/api/mollie", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "create_payment", pass: "sos", cents: 100, cur: "EUR", email: "" })
    }), env);
    // 2026-11-09 : le refus d'un pass « sos » est un 410 « offre_indisponible »
    // (offre RETIRÉE), aligné sur le serveur de paiement live — pas un 400
    // « Prix invalide » qui laisserait croire à une erreur de formulaire.
    assert.equal(sosCreate.status, 410);
    assert.equal((await sosCreate.json()).error, "offre_indisponible");
    assert.equal(createCalls.length, 0, "aucun paiement « sos » ne doit être créé");

    // ── CONTRÔLE PROPRIÉTAIRE : le client doit TOUJOURS transmettre l'email ──
    // Le serveur (payment_status) refuse un paiement appartenant à un autre
    // email (403 payment_owner_mismatch) — mais CE CONTRÔLE n'est effectif que
    // si le client envoie l'email. Un appel sans `email` laisserait la
    // confirmation serveur s'ouvrir à quiconque connaît un identifiant de
    // paiement. Garde-fou : chaque appel `payment_status` du client doit
    // porter un champ email.
    const fsMod = require("node:fs");
    const pathMod = require("node:path");
    // ⚠️ 2026-11-30 — le handler de retour (`?mollie_return=1`) est passé en
    // chunk LAZY (`src/lib/mollie-return.js`, budget du chemin critique). Il
    // reste le SEUL endroit du front qui confirme un paiement par
    // `payment_status` : il DOIT rester dans cette liste, sinon l'audit
    // perdrait le garde-fou de l'appel le plus sensible.
    const clientFiles = ["src/PremiumModal.jsx", "src/Sargasses_PROD.jsx", "src/lib/mollie-return.js"];
    let auditedCalls = 0;
    for (const rel of clientFiles) {
      const src = fsMod.readFileSync(pathMod.resolve(__dirname, "..", "..", rel), "utf8");
      const re = /action:"payment_status"/g;
      let m;
      while ((m = re.exec(src))) {
        // Extrait l'objet littéral transmis à JSON.stringify (accolades équilibrées).
        // L'accolade d'ouverture précède `action:` dans le source → recherche en ARRIÈRE.
        const open = src.lastIndexOf("{", m.index);
        assert.ok(open !== -1, rel + " : objet de requête introuvable");
        let depth = 0;
        let end = -1;
        for (let i = open; i < src.length; i++) {
          if (src[i] === "{") depth++;
          else if (src[i] === "}") {
            depth--;
            if (depth === 0) { end = i; break; }
          }
        }
        assert.ok(end !== -1, rel + " : objet de requête mal formé");
        const payload = src.slice(open, end + 1);
        auditedCalls++;
        assert.match(payload, /email/,
          rel + " : appel payment_status sans email -> le contrôle propriétaire serveur serait inerte");
      }
    }
    assert.ok(auditedCalls >= 4,
      "les appels payment_status du client ont tous été audités (" + auditedCalls + ")");

    console.log("PASS: payment_status RPC arguments, amount validation, owner mismatch, RPC fail-closed, pending status, CRÉATION sos refusée / LIVRAISON sos conservée, email transmis par TOUS les appels client payment_status");
  } finally {
    globalThis.fetch = originalFetch;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
