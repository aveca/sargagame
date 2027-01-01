var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.ts
var ALLOWED_ORIGINS = [
  "https://sargasses-martinique.com",
  "https://sargasses-guadeloupe.com",
  "https://sargassumpuntacana.com",
  "https://sargassummiami.com",
  "https://sargassumcancun.com",
  "https://sargazotulum.com"
];
var ALLOWED_HOSTS = [
  "sargasses-martinique.com",
  "sargasses-guadeloupe.com",
  "sargassumpuntacana.com",
  "sargassummiami.com",
  "sargassumcancun.com",
  "sargazotulum.com"
];
// Decision fondateur 2026-12-19 : expediteur transactionnel unique depuis le
// domaine verifie chez Resend, pour les 6 sites. Seul sargasses-martinique.com
// est verifie chez Resend (DKIM/SPF constates le 2026-12-19) ; les 5 autres
// domaines n'ont aucun enregistrement Resend, donc un expediteur
// alerte@<domaine d'achat> serait refuse. N'ajouter un domaine ici qu'apres
// verification Resend effective. Le reply-to reste la boite support reelle.
var RESEND_VERIFIED_DOMAINS = ["sargasses-martinique.com"];
var TRANSACTIONAL_FROM_ADDRESS = "noreply@sargasses-martinique.com";
var TRANSACTIONAL_REPLY_TO = "alerte@sargasses-martinique.com";
function transactionalFrom(name) {
  return name + " <" + TRANSACTIONAL_FROM_ADDRESS + ">";
}
__name(transactionalFrom, "transactionalFrom");
// Grille de CRÉATION — les passes commercialement ouverts.
// OFFRE VALIDÉE 2026-11-09 (miroir EXACT du serveur live et de
// public/api/mollie.php $passPrices) :
//   trip7 = 7,99 € / $8.99 · p30 = 14,99 € / $16.99 · season = 24,99 € / $27.99
// `monthly` / `annual` = abonnements B2C legacy (4,99 €/mois, 49 €/an).
// Le pass « SOS » (1 €, rapport 24 h) a été RETIRÉ du parcours client
// (2026-11-09) : il n'est plus vendable, donc plus créable (410).
var PASS_PRICES = {
  p30: { EUR: 14.99, USD: 16.99 },
  trip7: { EUR: 7.99, USD: 8.99 },
  season: { EUR: 24.99, USD: 27.99 },
  monthly: { EUR: 4.99, USD: 4.99 },
  annual: { EUR: 49, USD: 49 }
};
// Grille de LIVRAISON — inclut `sos` pour les paiements DÉJÀ encaissés :
// sans elle, l'argent déjà pris ne serait jamais livré (trou de confiance).
// La CRÉATION reste interdite (cf. PASS_PRICES ci-dessus).
var FULFILL_PRICES = {
  p30: { EUR: 14.99, USD: 16.99 },
  trip7: { EUR: 7.99, USD: 8.99 },
  season: { EUR: 24.99, USD: 27.99 },
  monthly: { EUR: 4.99, USD: 4.99 },
  annual: { EUR: 49, USD: 49 },
  sos: { EUR: 1.00, USD: null }
};
// Montants de l'ANCIENNE offre B2C — acceptés UNIQUEMENT pour un paiement
// DÉJÀ encaissé avant le changement d'offre du 2026-11-09 (date de création
// vérifiable). Un paiement NOUVEL au tarif ancien reste refusé.
var HISTORICAL_PASS_PRICES = {
  p30: { EUR: [14.99], USD: [11.99] },
  trip7: { EUR: [4.99], USD: [5.99] },
  season: { EUR: [19.99], USD: [] }
};
var OFFER_CUTOFF_DATE = "2026-11-09T00:00:00Z";
var B2C_SUB_PLANS = {
  monthly: { pass: "monthly", amount: 4.99, currency: "EUR", description: "Sargasses Premium \u2014 mensuel (4,99 \u20AC)", interval: "1 month" },
  annual: { pass: "annual", amount: 49, currency: "EUR", description: "Sargasses Premium \u2014 annuel (49 \u20AC)", interval: "12 months" }
};
var B2B_PLANS = {
  pro_monthly: { amount: 79, currency: "EUR", description: "Sargasses Pro \u2014 mensuel (79 \u20AC/mois)", interval: "1 month" },
  brief_monthly: { amount: 29, currency: "EUR", description: "Sargasses Brief \u2014 mensuel (29 \u20AC/mois)", interval: "1 month" },
  pro_monthly_usd: { amount: 89, currency: "USD", description: "Sargassum Pro \u2014 monthly ($89/mo)", interval: "1 month" },
  brief_monthly_usd: { amount: 39, currency: "USD", description: "Sargassum Brief \u2014 monthly ($39/mo)", interval: "1 month" },
  pro_annual: { amount: 690, currency: "EUR", description: "Sargasses Pro \u2014 annuel (690 \u20AC/an)", interval: null },
  pro_annual_usd: { amount: 790, currency: "USD", description: "Sargassum Pro \u2014 yearly ($790/yr)", interval: null }
};
// Read-only verified live b2b_subscriptions.plan CHECK: free, alert, dashboard, enterprise.
// No approved mapping currently exists from B2B_PLANS keys to this schema contract.
var B2B_SUBSCRIPTION_SCHEMA_PLANS = new Set(["free", "alert", "dashboard", "enterprise"]);
var PASS_DURATIONS = { p30: 30, trip7: 7, season: 210, monthly: 30, annual: 365, sos: 1 };
var PLAN_ALIASES = {
  premium_monthly: "monthly",
  premium_mo: "monthly",
  premium_yearly: "annual",
  premium_yr: "annual",
  yearly: "annual",
  pro: "pro_monthly",
  pro_yearly: "pro_annual"
};
function normalizePlanKey(raw) {
  const k = String(raw || "").trim();
  return PLAN_ALIASES[k] || k;
}
__name(normalizePlanKey, "normalizePlanKey");
// ── P0 money path (2026-11-10) ─────────────────────────────────────────────
// Le SERVEUR décide de l'offre, du montant, de la devise et de la cible.
// Défauts PROUVÉS sur la version live de cette Worker, corrigés ici :
//   E1 `Host` client → URL du webhook Mollie (exfiltration des métadonnées).
//   E2 `metadata.source` / `metadata.plan` choisis par le client → 29 € pour
//      365 JOURS d'accès B2B (l'offre annuelle approuvée coûte 690 €).
//   E3 `redirectUrl` 100 % client → open redirect après paiement.
//   E4 `MOLLIE_PROFILE_ID` lu puis JAMAIS utilisé, avec un `pfl_…` codé en dur.
//   E5 SKU inconnu / absent → montant libre accepté (argent sans service).
// Ces règles ne modifient AUCUN prix : le catalogue reste `PASS_PRICES`.

// Host de la requête : seul un domaine de la flotte est accepté. L'en-tête
// `Host` est fourni par le client — sans ce filtre il devenait l'URL du
// webhook Mollie et l'URL de retour.
function requestHost(request) {
  const raw = String((request && request.headers && request.headers.get("Host")) || "").toLowerCase();
  const host = raw.split(":")[0];
  if (ALLOWED_HOSTS.includes(host)) return host;
  try {
    const urlHost = new URL(request.url).hostname.toLowerCase();
    if (ALLOWED_HOSTS.includes(urlHost)) return urlHost;
  } catch (_) {
  }
  return ALLOWED_HOSTS[0];
}
__name(requestHost, "requestHost");

// Locale de la caisse Mollie : DÉRIVÉE DU HOST servi, jamais d'une valeur
// envoyée par le client. Source de vérité des langues : `regions/*.json`
// `primaryLang` (mq/gp = fr, florida/puntacana = en, rivieramaya/tulum = es).
// Mollie attend les codes `<lang>_<COUNTRY>` : fr_FR, en_US, es_ES.
// Le front n'envoie pas la locale : sans cette table, tout le monde payait en
// français alors que 4 des 6 régions sont anglophones ou hispanophones.
var CHECKOUT_LOCALE_BY_HOST = {
  "sargasses-martinique.com": "fr_FR",
  "sargasses-guadeloupe.com": "fr_FR",
  "sargassumpuntacana.com": "en_US",
  "sargassummiami.com": "en_US",
  "sargassumcancun.com": "es_ES",
  "sargazotulum.com": "es_ES"
};
function checkoutLocaleForHost(host) {
  return CHECKOUT_LOCALE_BY_HOST[String(host || "").toLowerCase()] || "fr_FR";
}
__name(checkoutLocaleForHost, "checkoutLocaleForHost");

// URL de retour : acceptée uniquement si son origine est un domaine de la
// flotte (sinon open redirect / phishing après paiement).
function safeRedirectUrl(candidate, fallback) {
  try {
    const u = new URL(String(candidate || ""));
    if (ALLOWED_ORIGINS.includes(u.origin)) return u.toString();
  } catch (_) {
  }
  return fallback;
}
__name(safeRedirectUrl, "safeRedirectUrl");

// Identifiant de profil marchand Mollie : uniquement s'il vient du binding
// `MOLLIE_PROFILE_ID`. La valeur codée en dur (`pfl_…`) était lue mais JAMAIS
// utilisée — un identifiant de profil en dur dans le dépôt est une fuite
// d'information marchande et une source de divergence entre comptes.
function mollieProfileId(env) {
  const raw = String((env && env.MOLLIE_PROFILE_ID) || "").trim();
  return /^pfl_[A-Za-z0-9]+$/.test(raw) ? raw : "";
}
__name(mollieProfileId, "mollieProfileId");

// Résolution SERVEUR d'une offre B2C : le catalogue de CRÉATION est la seule
// autorité. `sos` est ABSENT de PASS_PRICES (offre retirée du parcours) : il
// n'est donc pas créable — la LIVRAISON d'un paiement `sos` déjà encaissé
// reste possible via FULFILL_PRICES (argent pris, accès dû).
// Retourne null si le SKU est inconnu ou si la devise n'est pas vendue.
function resolvePassOffer(pass, currency) {
  const key = String(pass || "").trim();
  if (!key || !Object.prototype.hasOwnProperty.call(PASS_PRICES, key)) return null;
  const row = PASS_PRICES[key];
  const cur = String(currency || "EUR").toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(row, cur)) return null;
  const value = row[cur];
  if (value === null || value === undefined) return null;
  const cents = Math.round(Number(value) * 100);
  if (!Number.isFinite(cents) || cents <= 0) return null;
  return { pass: key, currency: cur, cents, amount: cents / 100, days: PASS_DURATIONS[key] || 30 };
}
__name(resolvePassOffer, "resolvePassOffer");

// Allowlist de centimes PAR SKU, DÉRIVÉE du catalogue (source unique).
// Une seconde table de prix écrite à la main serait une divergence de plus —
// c'est exactement le défaut qui rendait l'ancien `trip7` USD incohérent
// entre le front, le PHP et la Worker.
function passCentsAllowlist(sku) {
  const row = PASS_PRICES[String(sku || "")] || null;
  const out = {};
  if (!row) return out;
  for (const [cur, value] of Object.entries(row)) {
    if (value === null || value === undefined) continue;
    const cents = Math.round(Number(value) * 100);
    if (Number.isFinite(cents) && cents > 0) out[cur] = [cents];
  }
  return out;
}
__name(passCentsAllowlist, "passCentsAllowlist");

// Clés de métadonnées RÉSERVÉES au SERVEUR : le client ne peut ni écrire ni
// usurper la classification d'une offre (`offer_kind`), le SKU (`pass`), le
// plan (`plan`), l'email, l'attribution (`source`) ni les champs de
// souscription (`customerId`, `interval`) — ces derniers déclenchaient la
// création d'un abonnement de suivi.
var RESERVED_METADATA_KEYS = new Set([
  "offer_kind",
  "pass",
  "plan",
  "source",
  "email",
  "customerId",
  "interval",
  "subscriptionId",
  "return_ref",
  "mode"
]);

// Copie filtrée des métadonnées client : aucune clé réservée ne survit.
function stripReservedMetadata(userMeta) {
  const out = {};
  if (userMeta && typeof userMeta === "object" && !Array.isArray(userMeta)) {
    for (const [k, v] of Object.entries(userMeta)) {
      if (RESERVED_METADATA_KEYS.has(k)) continue;
      out[k] = v;
    }
  }
  return out;
}
__name(stripReservedMetadata, "stripReservedMetadata");
var CLICK_REDIRECT_HOSTS = ["sargasses-martinique.com", "sargasses-guadeloupe.com", "sargassumpuntacana.com", "sargassummiami.com", "sargassumcancun.com", "sargazotulum.com"];
var COLLECT_HOSTS = [
  "sargasses-martinique.com",
  "sargasses-guadeloupe.com",
  "sargassumpuntacana.com",
  "sargassummiami.com",
  "sargassumcancun.com",
  "sargazotulum.com"
];
var PIXEL_GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));
async function mollieReq(method, path, apiKey, body, options = {}) {
  const headers = { "Authorization": `Bearer ${apiKey}`, "Accept": "application/json", "Content-Type": "application/json" };
  // Idempotency-Key (API Mollie, POST uniquement) : un timeout ambigu suivi
  // d'un rejeu avec la MEME cle ne cree pas un second objet cote Mollie.
  if (options.idempotencyKey) headers["Idempotency-Key"] = String(options.idempotencyKey);
  const resp = await fetch(`https://api.mollie.com/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : void 0
  });
  let data = null;
  try {
    data = await resp.json();
  } catch (_) {
    data = null;
  }
  if (!resp.ok) {
    const err = new Error(`Mollie: ${data?.detail || data?.title || resp.status}`);
    // Le statut est conserve : un 4xx definitif ne doit pas etre rejoue en
    // boucle, un 5xx/429/timeout si.
    err.status = resp.status;
    err.mollieCode = data?.code || null;
    throw err;
  }
  return data;
}
__name(mollieReq, "mollieReq");
function cors(request) {
  const origin2 = request.headers.get("Origin") || "";
  const h = { "Content-Type": "application/json; charset=utf-8" };
  if (ALLOWED_ORIGINS.includes(origin2)) h["Access-Control-Allow-Origin"] = origin2;
  return h;
}
__name(cors, "cors");
function kv(env) {
  const k = env.TRANSIENTS;
  return {
    async get(key) {
      if (!k) return null;
      try {
        return await k.get(key);
      } catch (e) {
        console.log("KV get KO:", e?.message);
        return null;
      }
    },
    async put(key, value, opts) {
      if (!k) return;
      try {
        await k.put(key, value, opts);
      } catch (e) {
        console.log("KV put KO:", e?.message);
      }
    },
    async delete(key) {
      if (!k) return;
      try {
        await k.delete(key);
      } catch (e) {
        console.log("KV del KO:", e?.message);
      }
    }
  };
}
__name(kv, "kv");
// ─────────────────────────────────────────────────────────────────────────────
// P0.7 — revocation B2C : helpers STRICTS.
//
// Le wrapper `kv()` ci-dessus avale volontairement les erreurs (lecture
// best-effort). Une revocation ne peut PAS etre best-effort : si la
// suppression du jeton ou l'ecriture Supabase echoue, on doit le savoir et
// laisser Mollie rejouer, jamais repondre `revoked: true` a tort.
// ─────────────────────────────────────────────────────────────────────────────
function sanitizeMarkerPart(value) {
  return String(value || "").replace(/[^A-Za-z0-9_.-]/g, "_");
}
__name(sanitizeMarkerPart, "sanitizeMarkerPart");
async function kvGetChecked(env, key) {
  const binding = env?.TRANSIENTS;
  // Absence de binding = environnement sans KV (tests historiques). La
  // production lie toujours TRANSIENTS ; on ne transforme pas cette absence
  // en erreur de lecture pour ne pas casser les parcours sans KV.
  if (!binding) return { ok: true, value: null };
  try {
    return { ok: true, value: await binding.get(key) };
  } catch (e) {
    return { ok: false, value: null, error: String(e?.message || e).slice(0, 120) };
  }
}
__name(kvGetChecked, "kvGetChecked");
async function kvPutChecked(env, key, value, opts) {
  const binding = env?.TRANSIENTS;
  if (!binding) return { ok: false, error: "kv_binding_absent" };
  try {
    await binding.put(key, value, opts);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 120) };
  }
}
__name(kvPutChecked, "kvPutChecked");
async function kvDeleteChecked(env, key) {
  const binding = env?.TRANSIENTS;
  if (!binding) return { ok: false, error: "kv_binding_absent" };
  try {
    await binding.delete(key);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 120) };
  }
}
__name(kvDeleteChecked, "kvDeleteChecked");
function amountToCents(amount) {
  if (!amount || typeof amount !== "object") return 0;
  const n = Math.round(Number.parseFloat(String(amount.value == null ? "" : amount.value)) * 100);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
__name(amountToCents, "amountToCents");
function isNegativePaymentState(payment) {
  return amountToCents(payment?.amountRefunded) > 0 || amountToCents(payment?.amountChargedBack) > 0;
}
__name(isNegativePaymentState, "isNegativePaymentState");
var REVOKING_EVENTS = /* @__PURE__ */ new Set(["payment.refunded", "refund.refunded", "chargeback.received"]);
function isRevokingWebhookEvent(event) {
  return REVOKING_EVENTS.has(String(event || ""));
}
__name(isRevokingWebhookEvent, "isRevokingWebhookEvent");
var RATE_LIMIT_CACHE = /* @__PURE__ */ new Map();
var FLUSH_INTERVAL_MS = 6e4;
var FLUSH_THRESHOLD = 100;
async function rateLimit(env, key, limit, windowSec = 86400) {
  const day = Math.floor(Date.now() / 864e5);
  const bucketKey = `ratelimit:${key}:${day}`;
  let entry = RATE_LIMIT_CACHE.get(bucketKey);
  if (!entry || entry.day !== day) {
    try {
      const kvVal = await kv(env).get(bucketKey);
      const count = kvVal ? parseInt(kvVal, 10) : 0;
      entry = { count, lastFlush: Date.now(), day };
      RATE_LIMIT_CACHE.set(bucketKey, entry);
    } catch (e) {
      console.log("rateLimit KV init KO \u2014 fail-open:", e?.message);
      entry = { count: 0, lastFlush: Date.now(), day };
      RATE_LIMIT_CACHE.set(bucketKey, entry);
    }
  }
  if (entry.count >= limit) return false;
  entry.count++;
  const now = Date.now();
  const shouldFlush = entry.count % FLUSH_THRESHOLD === 0 || now - entry.lastFlush > FLUSH_INTERVAL_MS;
  if (shouldFlush) {
    entry.lastFlush = now;
    kv(env).put(bucketKey, String(entry.count), { expirationTtl: 86400 * 2 }).catch((e) => {
      console.log("rateLimit KV flush KO:", e?.message);
    });
  }
  return true;
}
__name(rateLimit, "rateLimit");
var COLLECT_RATE_LIMIT_CACHE = new Map();
function collectRateLimit(key, limit, windowMs = 864e5) {
  const now = Date.now();
  let entry = COLLECT_RATE_LIMIT_CACHE.get(key);
  if (!entry || now - entry.startedAt >= windowMs) {
    if (entry) COLLECT_RATE_LIMIT_CACHE.delete(key);
    // Hard cap prevents attacker-controlled visitor keys from growing isolate memory.
    if (COLLECT_RATE_LIMIT_CACHE.size >= 2000) {
      for (const [cacheKey, cached] of COLLECT_RATE_LIMIT_CACHE) {
        if (now - cached.startedAt >= windowMs) COLLECT_RATE_LIMIT_CACHE.delete(cacheKey);
      }
      while (COLLECT_RATE_LIMIT_CACHE.size >= 2000) {
        const oldestKey = COLLECT_RATE_LIMIT_CACHE.keys().next().value;
        if (oldestKey === undefined) break;
        COLLECT_RATE_LIMIT_CACHE.delete(oldestKey);
      }
    }
    entry = { count: 0, startedAt: now };
    COLLECT_RATE_LIMIT_CACHE.set(key, entry);
  } else {
    // Refresh insertion order so eviction prefers the least recently used key.
    COLLECT_RATE_LIMIT_CACHE.delete(key);
    COLLECT_RATE_LIMIT_CACHE.set(key, entry);
  }
  if (entry.count >= limit) return false;
  entry.count++;
  return true;
}
__name(collectRateLimit, "collectRateLimit");

function cleanupRateLimitCache() {
  const now = Date.now();
  const day = Math.floor(now / 864e5);
  for (const [key, entry] of RATE_LIMIT_CACHE.entries()) {
    if (entry.day !== day || now - entry.lastFlush > 3e5) {
      RATE_LIMIT_CACHE.delete(key);
    }
  }
}
__name(cleanupRateLimitCache, "cleanupRateLimitCache");
function normalizeMollieSignature(sig) {
  // P0.118 §6 — normalisation de la signature Mollie.
  //   Next-gen : en-tete "X-Mollie-Signature: sha256=<hex 64>"
  //   Classique: hex 64 nu
  // La version live comparait la signature BRUTE : toute requete Next-gen
  // officielle etait donc rejetee en 403 (le prefixe "sha256=" n'etait pas
  // retire). On normalise, on refuse tout ce qui n'est pas 64 hex, et on
  // compare a temps constant.
  const v = String(sig || "").trim();
  const prefixed = /^sha256=([0-9a-fA-F]{64})$/.exec(v);
  if (prefixed) return prefixed[1].toLowerCase();
  if (/^[0-9a-fA-F]{64}$/.test(v)) return v.toLowerCase();
  return "";
}
__name(normalizeMollieSignature, "normalizeMollieSignature");
async function verifyHmac(body, sig, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  const expected = Array.from(new Uint8Array(s)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const provided = normalizeMollieSignature(sig);
  if (!provided) return false;
  const a = enc.encode(expected);
  const b = enc.encode(provided);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}
__name(verifyHmac, "verifyHmac");
async function supa(env, table, method, body, query = "") {
  if (!env.SUPABASE_SERVICE_KEY) return method === "GET" ? [] : null;
  const url = `${env.SUPABASE_URL}/rest/v1/${table}${query}`;
  const opts = { method, headers: {
    "apikey": env.SUPABASE_SERVICE_KEY,
    "Authorization": `Bearer ${env.SUPABASE_SERVICE_KEY}`,
    "Content-Type": "application/json",
    "Prefer": method === "GET" ? "return=representation" : "return=minimal"
  } };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(url, opts);
  if (!r.ok) return method === "GET" ? [] : null;
  if (r.status === 204) return [];
  try { return await r.json(); } catch { return method === "GET" ? [] : null; }
}
__name(supa, "supa");
async function widgetSign(env, payload) {
  const data = btoa(JSON.stringify(payload));
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.MOLLIE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return `${data}.${Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
__name(widgetSign, "widgetSign");
async function widgetVerify(env, k) {
  const parts = k.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.MOLLIE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", key, enc.encode(parts[0]));
  const expected = Array.from(new Uint8Array(s)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (expected !== parts[1]) return null;
  const payload = JSON.parse(atob(parts[0].replace(/-/g, "+").replace(/_/g, "/")));
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1e3)) return null;
  return payload;
}
__name(widgetVerify, "widgetVerify");
async function supaQ(env, table, method, body, query = "") {
  if (!env.SUPABASE_SERVICE_KEY) return method === "GET" ? [] : null;
  try {
    const url = `${env.SUPABASE_URL}/rest/v1/${table}${query}`;
    const r = await fetch(url, {
      method,
      headers: {
        "apikey": env.SUPABASE_SERVICE_KEY,
        "Authorization": `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
      },
      body: body !== void 0 ? JSON.stringify(body) : void 0
    });
    if (!r.ok) return method === "GET" ? [] : null;
    const t = await r.text();
    if (!t) return [];
    try {
      return JSON.parse(t);
    } catch {
      return [];
    }
  } catch {
    return method === "GET" ? [] : null;
  }
}
__name(supaQ, "supaQ");
function authSecret(env) {
  return env.AUTH_SECRET || (env.MOLLIE_WEBHOOK_SECRET || "") + "|sg-auth-v1";
}
__name(authSecret, "authSecret");
async function authSign(env, payload) {
  const data = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(authSecret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return `${data}.${Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
__name(authSign, "authSign");
async function authVerify(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(authSecret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const s = await crypto.subtle.sign("HMAC", key, enc.encode(parts[0]));
    const expected = Array.from(new Uint8Array(s)).map((b) => b.toString(16).padStart(2, "0")).join("");
    if (expected.length !== parts[1].length) return null;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ parts[1].charCodeAt(i);
    if (diff !== 0) return null;
    const b64 = parts[0].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(decodeURIComponent(escape(atob(b64 + "=".repeat((4 - b64.length % 4) % 4)))));
    if (payload.type !== "sg_session") return null;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1e3)) return null;
    if (!payload.uid) return null;
    return payload;
  } catch {
    return null;
  }
}
__name(authVerify, "authVerify");
var JWKS_CACHE = null;
function b64urlDecode(s) {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  return atob(b + "=".repeat((4 - b.length % 4) % 4));
}
__name(b64urlDecode, "b64urlDecode");
async function verifyGoogleIdToken(env, credential) {
  if (!env.GOOGLE_CLIENT_ID) return null;
  const parts = String(credential || "").split(".");
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = JSON.parse(b64urlDecode(parts[0]));
    payload = JSON.parse(b64urlDecode(parts[1]));
  } catch {
    return null;
  }
  if (header?.alg !== "RS256" || !header.kid) return null;
  if (payload.iss !== "accounts.google.com" && payload.iss !== "https://accounts.google.com") return null;
  if (payload.aud !== env.GOOGLE_CLIENT_ID) return null;
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1e3)) return null;
  if (!payload.email || payload.email_verified === false) return null;
  try {
    if (!JWKS_CACHE || Date.now() - JWKS_CACHE.at > 6 * 36e5) {
      const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
      const j = await r.json();
      if (!j?.keys?.length) return null;
      JWKS_CACHE = { at: Date.now(), keys: j.keys };
    }
    const jwk = JWKS_CACHE.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const sigBytes = Uint8Array.from(b64urlDecode(parts[2]), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sigBytes, new TextEncoder().encode(parts[0] + "." + parts[1]));
    if (!ok) return null;
  } catch {
    return null;
  }
  return { email: String(payload.email).toLowerCase().trim(), sub: String(payload.sub), name: String(payload.name || "") };
}
__name(verifyGoogleIdToken, "verifyGoogleIdToken");
async function userUpsert(env, email, provider, providerUserId) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (providerUserId) {
    const bySub = await supaQ(env, "sg_users", "GET", null, `?provider=eq.google&provider_user_id=eq.${encodeURIComponent(providerUserId)}&select=id,email&limit=1`);
    if (bySub?.[0]) {
      await supaQ(env, "sg_users", "PATCH", { email, updated_at: now }, `?id=eq.${bySub[0].id}`);
      return bySub[0];
    }
  }
  const byEmail = await supaQ(env, "sg_users", "GET", null, `?email=eq.${encodeURIComponent(email)}&select=id,email&limit=1`);
  if (byEmail?.[0]) {
    if (providerUserId) await supaQ(env, "sg_users", "PATCH", { provider: "google", provider_user_id: providerUserId, updated_at: now }, `?id=eq.${byEmail[0].id}`);
    return byEmail[0];
  }
  const created = await supaQ(env, "sg_users", "POST", { email, provider, provider_user_id: providerUserId }, "?select=id,email");
  if (created?.[0]) return created[0];
  const again = await supaQ(env, "sg_users", "GET", null, `?email=eq.${encodeURIComponent(email)}&select=id,email&limit=1`);
  return again?.[0] || null;
}
__name(userUpsert, "userUpsert");
async function userEntitlements(env, userId, email) {
  const filters = [];
  // P0.118 §7 — `public.payment_grants` n'a PAS de colonne `user_id`
  // (cf. supabase/schema.sql) : le filtre `user_id.eq.` faisait echouer la
  // requete (400 PostgREST) et les droits n'etaient jamais lus. Le user_id
  // est stocke dans metadata (jsonb).
  if (userId) filters.push(`metadata->>user_id.eq.${userId}`);
  if (email) filters.push(`email.eq.${encodeURIComponent(email)}`);
  if (!filters.length) return { entitlements: [], premium: { active: false } };
  const q = `?select=type,pass,plan,expires_at,payment_id&expires_at=gt.now()&${filters.length > 1 ? "or=(" + filters.join(",") + ")" : filters[0]}&order=expires_at.desc&limit=10`;
  const rows = await supaQ(env, "payment_grants", "GET", null, q) || [];
  const passRow = rows.find((r) => r.type === "b2c_pass");
  const passEnd = passRow ? new Date(passRow.expires_at).getTime() : 0;
  return {
    entitlements: rows,
    premium: {
      active: !!passRow && passEnd > Date.now(),
      kind: passRow ? "pass" : null,
      pass: passRow?.pass || null,
      passEnd: passEnd > Date.now() ? passEnd : null
    }
  };
}
__name(userEntitlements, "userEntitlements");
async function resendEmail(env, from, to, subject, html) {
  if (!env.RESEND_API_KEY) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html, reply_to: TRANSACTIONAL_REPLY_TO })
  });
}
__name(resendEmail, "resendEmail");
class EmailDeliveryOutcomeError extends Error {
  constructor(message, deliveryOutcome = "unknown") {
    super(message);
    this.name = "EmailDeliveryOutcomeError";
    this.deliveryOutcome = deliveryOutcome;
  }
}
__name(EmailDeliveryOutcomeError, "EmailDeliveryOutcomeError");
async function sendProviderRequest(url, init, provider) {
  let response;
  try {
    response = await fetch(url, init);
  } catch (_) {
    // The provider may have accepted the message before the connection failed.
    throw new EmailDeliveryOutcomeError(provider + " transport outcome unknown", "unknown");
  }
  if (response.status === 408 || response.status >= 500) {
    // A 5xx/timeout is ambiguous: never send the same message through another provider.
    throw new EmailDeliveryOutcomeError(provider + " response outcome unknown", "unknown");
  }
  if (!response.ok) {
    // Explicit 4xx rejection is safe to fail over from: the request was rejected.
    throw new EmailDeliveryOutcomeError(provider + " rejected request", "rejected");
  }
  return response;
}
__name(sendProviderRequest, "sendProviderRequest");
async function sendViaNamecheap(to, subject, html, domain, env) {
  // No credential is embedded in source. Missing binding is an explicit
  // pre-send rejection, so the next provider may be tried safely.
  const token = env.NAMECHEAP_MAIL_TOKEN;
  if (!token) throw new EmailDeliveryOutcomeError("NAMECHEAP_MAIL_TOKEN absent", "rejected");
  const res = await sendProviderRequest(`https://${domain}/send-email.php`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
    body: JSON.stringify({ to, subject, html, from: TRANSACTIONAL_FROM_ADDRESS, fromName: "SargaGame", replyTo: TRANSACTIONAL_REPLY_TO })
  }, "Namecheap");
  let data;
  try {
    data = await res.json();
  } catch (_) {
    throw new EmailDeliveryOutcomeError("Namecheap response could not confirm delivery", "unknown");
  }
  if (!data || data.success !== true) {
    throw new EmailDeliveryOutcomeError("Namecheap delivery outcome unconfirmed", "unknown");
  }
  return true;
}
__name(sendViaNamecheap, "sendViaNamecheap");
async function sendViaSendPulse(to, subject, html, domain, env) {
  if (!env.SENDPULSE_CLIENT_ID || !env.SENDPULSE_CLIENT_SECRET) {
    throw new EmailDeliveryOutcomeError("SendPulse credentials missing", "rejected");
  }
  let tokenRes;
  try {
    tokenRes = await fetch("https://api.sendpulse.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "client_credentials", client_id: env.SENDPULSE_CLIENT_ID, client_secret: env.SENDPULSE_CLIENT_SECRET })
    });
  } catch (_) {
    // Authentication did not submit an email; trying another provider is safe.
    throw new EmailDeliveryOutcomeError("SendPulse authentication unavailable", "rejected");
  }
  if (!tokenRes.ok) throw new EmailDeliveryOutcomeError("SendPulse authentication rejected", "rejected");
  let tokenData;
  try { tokenData = await tokenRes.json(); } catch (_) {
    throw new EmailDeliveryOutcomeError("SendPulse authentication response invalid", "rejected");
  }
  const token = tokenData && tokenData.access_token;
  if (!token) throw new EmailDeliveryOutcomeError("SendPulse auth failed", "rejected");
  await sendProviderRequest("https://api.sendpulse.com/smtp/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email: { from: { name: "SargaGame", email: TRANSACTIONAL_FROM_ADDRESS }, to: [{ email: to }], subject, html } })
  }, "SendPulse");
  return true;
}
__name(sendViaSendPulse, "sendViaSendPulse");
async function sendViaBrevo(to, subject, html, domain, env) {
  if (!env.BREVO_API_KEY) throw new EmailDeliveryOutcomeError("Brevo key missing", "rejected");
  await sendProviderRequest("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ sender: { name: "SargaGame", email: TRANSACTIONAL_FROM_ADDRESS }, replyTo: { email: TRANSACTIONAL_REPLY_TO }, to: [{ email: to }], subject, htmlContent: html })
  }, "Brevo");
  return true;
}
__name(sendViaBrevo, "sendViaBrevo");
async function sendViaResend(to, subject, html, domain, env) {
  if (!env.RESEND_API_KEY) throw new EmailDeliveryOutcomeError("Resend key missing", "rejected");
  await sendProviderRequest("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: transactionalFrom("SargaGame"), to: [to], subject, html, reply_to: TRANSACTIONAL_REPLY_TO })
  }, "Resend");
  return true;
}
__name(sendViaResend, "sendViaResend");
async function sendEmail(to, subject, html, domain, env) {
  const providers = [
    { name: "namecheap", fn: sendViaNamecheap },
    { name: "sendpulse", fn: sendViaSendPulse },
    { name: "brevo", fn: sendViaBrevo },
    { name: "resend", fn: sendViaResend }
  ];
  for (const p of providers) {
    try {
      const result = await p.fn(to, subject, html, domain, env);
      if (result) {
        console.log(`Email provider accepted message via ${p.name}`);
        return { success: true, provider: p.name };
      }
    } catch (e) {
      if (e && e.deliveryOutcome === "unknown") {
        // The message may already have been accepted. Stop: a second provider
        // could create a duplicate. The caller records manual review/failure.
        console.log(`Email provider ${p.name} outcome unknown; stopping fallback`);
        return { success: false, provider: p.name, ambiguous: true, error: "provider_delivery_unconfirmed" };
      }
      console.log(`Email provider ${p.name} unavailable or explicitly rejected; trying next provider`);
    }
  }
  return { success: false, ambiguous: false, error: "all_providers_rejected" };
}
__name(sendEmail, "sendEmail");
async function hashString(s) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(hashString, "hashString");
async function b2bProspects(env, request) {
  const h = cors(request);
  const url = new URL(request.url);
  const method = request.method;
  if (method === "POST") {
    const input = await request.json();
    if (!input.name) return new Response(JSON.stringify({ error: "name required" }), { status: 400, headers: h });
    const rows = await supa(env, "b2b_prospects", "POST", { name: input.name, beach: input.beach, island: input.island, phone: input.phone, email: input.email, grade: input.grade || "A" });
    const p = rows?.[0];
    if (p) await supa(env, "b2b_events", "POST", { prospect_id: p.id, type: "PROSPECT_CREATED", actor: "system", metadata: { name: p.name } });
    return new Response(JSON.stringify(p || { error: "create_failed" }), { status: p ? 200 : 500, headers: h });
  }
  if (method === "GET") {
    const id = url.searchParams.get("id");
    if (id) {
      const rows2 = await supa(env, "b2b_prospects", "GET", null, `?id=eq.${id}&select=*`);
      return new Response(JSON.stringify(rows2?.[0] || { error: "not_found" }), { status: rows2?.[0] ? 200 : 404, headers: h });
    }
    const status = url.searchParams.get("status");
    let q = "?select=*&order=created_at.desc";
    if (status) q += `&status=eq.${status}`;
    const rows = await supa(env, "b2b_prospects", "GET", null, q);
    return new Response(JSON.stringify(rows), { headers: h });
  }
  if (method === "PATCH") {
    const id = url.searchParams.get("id");
    if (!id) return new Response(JSON.stringify({ error: "id required" }), { status: 400, headers: h });
    const input = await request.json();
    const rows = await supa(env, "b2b_prospects", "PATCH", input, `?id=eq.${id}&select=*`);
    return new Response(JSON.stringify(rows?.[0] || { error: "not_found" }), { status: rows?.[0] ? 200 : 404, headers: h });
  }
  return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: h });
}
__name(b2bProspects, "b2bProspects");
async function b2bConcierge(env, request) {
  const h = cors(request);
  const url = new URL(request.url);
  const method = request.method;
  if (method === "POST") {
    const input = await request.json();
    if (!input.prospect_id) return new Response(JSON.stringify({ error: "prospect_id required" }), { status: 400, headers: h });
    const existing = await supa(env, "b2b_concierge", "GET", null, `?prospect_id=eq.${input.prospect_id}&status=eq.active&select=*&limit=1`);
    if (existing?.[0]) return new Response(JSON.stringify({ error: "active_exists", concierge: existing[0] }), { status: 409, headers: h });
    const start = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const end = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    const rows = await supa(env, "b2b_concierge", "POST", { prospect_id: input.prospect_id, start_date: start, end_date: end, status: "active", current_day: 0 });
    return new Response(JSON.stringify(rows?.[0] || { error: "failed" }), { status: rows?.[0] ? 200 : 500, headers: h });
  }
  if (method === "GET") {
    const pid = url.searchParams.get("prospect_id");
    if (!pid) return new Response(JSON.stringify({ error: "prospect_id required" }), { status: 400, headers: h });
    const rows = await supa(env, "b2b_concierge", "GET", null, `?prospect_id=eq.${pid}&status=eq.active&select=*&limit=1`);
    return new Response(JSON.stringify(rows?.[0] || null), { headers: h });
  }
  if (method === "PATCH") {
    const id = url.searchParams.get("id");
    if (!id) return new Response(JSON.stringify({ error: "id required" }), { status: 400, headers: h });
    const input = await request.json();
    const action = input.action;
    if (action === "advance_day") {
      const rows = await supa(env, "b2b_concierge", "PATCH", { current_day: input.day }, `?id=eq.${id}&select=*`);
      return new Response(JSON.stringify(rows?.[0]), { headers: h });
    }
    if (action === "payment_requested") {
      const rows = await supa(env, "b2b_concierge", "PATCH", { payment_requested: true }, `?id=eq.${id}&select=*`);
      return new Response(JSON.stringify(rows?.[0]), { headers: h });
    }
    if (action === "payment_confirmed") {
      const rows = await supa(env, "b2b_concierge", "PATCH", { payment_confirmed: true, status: "completed" }, `?id=eq.${id}&select=*`);
      return new Response(JSON.stringify(rows?.[0]), { headers: h });
    }
  }
  return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: h });
}
__name(b2bConcierge, "b2bConcierge");
var JEV_INTENTS = ["today_verdict", "when_later", "trip_planning", "which_beach", "avoid_seaweed", "b2b", "off_topic"];
async function handleJevIntent(request, env) {
  const J = { "Content-Type": "application/json" };
  const fb = /* @__PURE__ */ __name(() => new Response(JSON.stringify({ ok: false, fallback: true }), { headers: J }), "fb");
  const key = (env.TYPESAFE_API_KEY || "").trim();
  if (!key || key.startsWith("test")) return fb();
  let body = null;
  try {
    body = await request.json();
  } catch {
    return fb();
  }
  const text = String(body?.text || "").trim();
  if (text.length < 6 || text.length > 220) return fb();
  const lang = ["fr", "en", "es"].includes(body?.lang) ? body.lang : "fr";
  const region = String(body?.region || "").replace(/[^a-z_]/gi, "").slice(0, 24);
  const payload = {
    model: "jev-latest",
    state: {
      user_text: text,
      lang,
      region,
      context: "Beach decision app (sargassum/seaweed forecast per beach). The typed text was NOT recognized as a beach name by the deterministic search."
    },
    questions: {
      intent: {
        type: "choice",
        instructions: "Classify what this app visitor most wants right now. They could not find a beach by name search.",
        criteria: {
          today_verdict: "Wants to know where to swim / which beach is clean TODAY (implicit location ok)",
          when_later: 'Asks about tomorrow, the weekend, "when", or a future moment',
          trip_planning: 'Planning a stay/trip: several days, accommodation, "I am staying\u2026", itinerary',
          which_beach: 'Undecided between beaches / asks "which beach should I choose" without a day',
          avoid_seaweed: "Fears seaweed (sargasses) ruining a plan \u2014 wants reassurance or a safe option",
          b2b: "Speaks as a business: hotel, villa, tour operator, concierge, agency",
          off_topic: "Unrelated to beaches / sargassum / travel decision"
        }
      }
    }
  };
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 4e3);
  try {
    const r = await fetch("https://api.typesafe.ai/v1/systemone", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify(payload),
      signal: ctl.signal
    });
    if (!r.ok) return fb();
    const j = await r.json();
    const a = j?.answers?.intent;
    if (!a || a.type !== "choice" || !a.choice || !JEV_INTENTS.includes(a.choice)) return fb();
    return new Response(JSON.stringify({ ok: true, intent: a.choice, confidence: typeof a.confidence === "number" ? Math.round(a.confidence * 1e3) / 1e3 : null }), { headers: J });
  } catch {
    return fb();
  } finally {
    clearTimeout(to);
  }
}
__name(handleJevIntent, "handleJevIntent");
var index_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/_cron/drip") {
      ctx.waitUntil(runDripEmails(env));
      return new Response(JSON.stringify({ ok: true, cron: "drip" }), { headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname === "/_cron/b2c") {
      // No authenticated manual-cron contract or secret binding exists.
      // Keep the scheduled() trigger; deny public/manual invocation by default.
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }
    const path = url.pathname;
    if (path === "/api/jev-intent" || path === "/api/jev-intent.php") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers: cors(request) });
      return handleJevIntent(request, env);
    }
    if (path === "/api/mollie" || path === "/api/mollie.php") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers: cors(request) });
      return handleMollie(request, env);
    }
    if (path === "/api/stripe-webhook" || path === "/api/stripe-webhook.php") {
      return handleStripeWebhook(request, env);
    }
    if (path === "/api/stripe-status") {
      return handleStripeStatus(request, env);
    }
    if (path === "/api/stripe-track") {
      return handleStripeTrack(request, env);
    }
    if (path === "/api/mollie-webhook" || path === "/api/mollie-webhook.php") {
      if (request.method === "GET") return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
      return handleWebhook(request, env, ctx);
    }
    if (path === "/api/mollie-return") {
      return handleMollieReturn(request, env, ctx);
    }
    if (path === "/api/mollie-pay" || path === "/api/mollie-pay/") {
      return handleMolliePayPage(request, env);
    }
    if (path === "/api/widget-token.php") {
      const k = url.searchParams.get("k") || "";
      const payload = await widgetVerify(env, k);
      return new Response(JSON.stringify(payload ? { pro: true, host: payload.h } : { pro: false }), {
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }
    if (path === "/b2b" || path === "/b2b/" || path.startsWith("/b2b/")) {
      const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sargasses Pro \u2014 B2B</title><meta http-equiv="refresh" content="0;url=/pro/"><link rel="canonical" href="https://${url.hostname}/pro/"><style>body{font-family:system-ui;padding:40px;text-align:center;color:#0d1117} a{color:#0d7f63;font-weight:700}</style><h1>Sargasses Pro</h1><p>Redirection vers <a href="/pro/">/pro/</a> \u2014 pr\xE9vision satellite pour h\xF4tels & collectivit\xE9s.</p><p><a href="/pro/">Voir les offres Pro \u2192</a> \xB7 <a href="/pro/pricing/">Tarifs</a> \xB7 <a href="/pro/widget-sargasses-hotel/">Widget gratuit</a></p>`;
      return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (path === "/dashboard" || path === "/dashboard/") {
      const url2 = new URL(request.url);
      const token = url2.searchParams.get("token") || "";
      const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SargaGame Dashboard</title><link rel="stylesheet" href="/app-runtime.css"></head><body><div id="root"></div><script>window.__DASHBOARD_TOKEN__="${token}"<\/script><script src="/assets/index-B7MZ2uBf.js"><\/script></body></html>`;
      return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    if (path === "/widget") {
      const url2 = new URL(request.url);
      const token = url2.searchParams.get("token") || "";
      if (!token) return new Response(`<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px;text-align:center"><h2>Token manquant</h2><p>Ajoutez ?token=XXX \xE0 l'URL.</p></body>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
      const rows = await supa(env, "b2b_subscriptions", "GET", null, `?widget_token=eq.${token}&select=*&limit=1`);
      if (!rows?.length) return new Response('<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px;text-align:center"><h2>Token invalide</h2><p>Aucun abonnement trouv\xE9 pour ce widget token.</p></body>', { headers: { "Content-Type": "text/html; charset=utf-8" } });
      const sub = rows[0];
      const region = String(sub.region || "").trim();
      const regionInfo = resolveB2BWidgetRegion(region);
      if (!regionInfo) {
        return new Response('<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px;text-align:center"><h2>Widget indisponible</h2><p>Région non configurée.</p></body>', {
          status: 404,
          headers: { "Content-Type": "text/html; charset=utf-8" }
        });
      }
      const lang = regionInfo.lang;
      const domain = regionInfo.domain;
      let sargStatus = "unknown";
      let forecast3j = "";
      try {
        const c = await fetch(`${origin}/api/copernicus/sargassum.json`).then((r) => r.ok ? r.json() : null);
        if (c) {
          const wk = c.weekly;
          if (wk) {
            const firstKey = Object.keys(wk)[0];
            const fc = wk[firstKey]?.forecast?.slice(0, 3) || [];
            sargStatus = fc.length > 0 ? fc[0].status || "unknown" : "unknown";
            forecast3j = fc.slice(1, 4).map((d) => `<p>J+${fc.indexOf(d) + 1}: ${d.status}</p>`).join("");
          }
        }
      } catch {
      }
      const statusColors = { clean: "#16a34a", moderate: "#eab308", avoid: "#dc2626", high: "#dc2626", unknown: "#6b7280" };
      const statusEmoji = { clean: "\u{1F7E2}", moderate: "\u{1F7E1}", avoid: "\u{1F534}", high: "\u{1F534}", unknown: "\u26AA" };
      const html = lang === "en" ? `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;margin:0;padding:20px;color:#0d1117} .card{max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px} h1{color:#0D1E1C;margin-top:0} .btn{display:inline-block;background:#FFC72C;color:#0d1117;padding:12px 24px;border-radius:999px;font-weight:700;text-decoration:none;margin:8px}</style></head><body><div class="card"><h1>SargaGame Widget</h1><p><strong>Region:</strong> ${region}</p><p><strong>Status:</strong> <span style="color:${statusColors[sargStatus] || "#6b7280"}">${statusEmoji[sargStatus] || "\u26A0\uFE0F"} ${sargStatus}</span></p>${forecast3j ? `<div style="margin-top:16px"><h3>3-day forecast</h3>${forecast3j}</div>` : ""}<p><iframe src="https://${domain}/widget?token=${token}" width="100%" height="320" style="border:none; margin:16px 0;" frameborder="0"></iframe></p><p>Powered by SargaGame \u2022 <a href="https://${domain}/b2b?token=${token}" class="btn">Manage subscription \u2192</a> <a href="https://${domain}/" class="btn" style="background:#0d7f63;color:white">Back to map \u2192</a></p></div></body></html>` : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;margin:0;padding:20px;color:#0d1117} .card{max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px} h1{color:#0D1E1C;margin-top:0}</style></head><body><div class="card"><h1>Widget SargaGame</h1><p><strong>R\xE9gion:</strong> ${region}</p><p><strong>Niveau:</strong> <span style="color:${statusColors[sargStatus] || "#6b7280"}">${statusEmoji[sargStatus] || "\u26A0\uFE0F"} ${sargStatus}</span></p>${forecast3j ? `<div style="margin-top:16px"><h3>Pr\xE9visions 3 jours</h3>${forecast3j}</div>` : ""}<p><iframe src="https://${domain}/widget?token=${token}" width="100%" height="320" style="border:none; margin:16px 0;" frameborder="0"></iframe></p><p>Powered by SargaGame \u2022 <a href="https://${domain}/b2b?token=${token}" class="btn" style="background:#0d7f63;color:white">G\xE9rer l'abonnement \u2192</a> <a href="https://${domain}/" class="btn">Retour \xE0 la carte \u2192</a></p></div></body></html>`;
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    if (path === "/unsubscribe") {
      return handleUnsubscribe(request, env);
    }
    if (path === "/api/mollie-health") {
      return new Response(JSON.stringify({ ok: true, worker: "sg-payments", version: "payfix-20261110-b2c", routes: 48 }), { headers: { "Content-Type": "application/json" } });
    }
    if (path === "/api/mollie-mode") {
      // DIAGNOSTIC DU MODE DU BACKEND MOLLIE — LECTURE SEULE.
      // - ne cree AUCUNE transaction : aucun POST vers api.mollie.com ;
      // - ne retourne JAMAIS la cle ni un fragment de cle (un mode, rien de plus) ;
      // - `mode` = contrat Mollie sur le prefixe de la cle (`live_` / `test_`) ;
      // - `api_mode` = champ `mode` renvoye par l'API Mollie elle-meme
      //   (GET /v2/payments?limit=1 : lecture seule, aucune creation) ;
      // - sert a verifier le mode LIVE sur les six domaines SANS transaction.
      const key = String(env.MOLLIE_API_KEY || "");
      const mode = key.startsWith("live_") ? "live" : key.startsWith("test_") ? "test" : "unknown";
      let apiMode = "not_checked";
      if (key) {
        try {
          const r = await fetch("https://api.mollie.com/v2/payments?limit=1", {
            headers: { Authorization: "Bearer " + key },
          });
          if (r.status === 401) apiMode = "unauthorized";
          else if (r.ok) {
            const j = await r.json();
            const p = j && j._embedded && j._embedded.payments && j._embedded.payments[0];
            apiMode = p && p.mode ? String(p.mode) : "no_payment_yet";
          } else apiMode = "http_" + r.status;
        } catch {
          apiMode = "unreachable";
        }
      }
      return new Response(JSON.stringify({ ok: true, mode, api_mode: apiMode }), {
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    if (path === "/api/mollie-kv-test") {
      const k = env.TRANSIENTS;
      const hasBinding = !!k;
      let testResult = "no-test";
      if (k) {
        try {
          await k.put("diag-test", "ok", { expirationTtl: 60 });
          const val = await k.get("diag-test");
          testResult = val === "ok" ? "ok" : "mismatch";
        } catch (e) {
          testResult = `error: ${e?.message?.slice(0, 80) || "unknown"}`;
        }
      }
      return new Response(JSON.stringify({
        ok: true,
        kv_binding: hasBinding,
        test: testResult,
        kv_id: "528c05c792e046029a84e2fdb84f4ae6"
      }), { headers: { "Content-Type": "application/json" } });
    }
    if (path === "/api/mollie-health") {
      return new Response(JSON.stringify({ ok: true, worker: "sg-payments", version: "payfix-20261110-noso", routes: 48 }), { headers: { "Content-Type": "application/json" } });
    }
    if (path === "/collect.php") {
      return handleCollect(request, env, ctx);
    }
    if (path === "/api/track-click.php") {
      const id = (url.searchParams.get("id") || "").replace(/[^a-zA-Z0-9_-]/g, "");
      let redirectUrl = url.searchParams.get("url") || "/";
      redirectUrl = decodeURIComponent(redirectUrl).replace(/[\r\n]/g, "");
      if (!/^https?:\/\//i.test(redirectUrl)) redirectUrl = "/";
      const parsed = new URL(redirectUrl, "https://dummy");
      const host = parsed.hostname.replace(/^www\./, "");
      if (!CLICK_REDIRECT_HOSTS.some((h) => host === h || host.endsWith("." + h))) redirectUrl = "/";
      ctx.waitUntil(supa(env, "analytics_events", "POST", { event: "email_clicked", params: { email_id: id, url: redirectUrl } }));
      return Response.redirect(redirectUrl, 302);
    }
    if (path === "/api/track-open.php") {
      const id = (url.searchParams.get("id") || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (id) ctx.waitUntil(supa(env, "analytics_events", "POST", { event: "email_opened", params: { email_id: id } }));
      return new Response(PIXEL_GIF, {
        headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" }
      });
    }
    if (path.startsWith("/api/copernicus/forecast")) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
      const daysParam = parseInt(url.searchParams.get("days") || "7", 10);
      const isFree = !isNaN(daysParam) && daysParam <= 3;
      if (!isFree) {
        const k = url.searchParams.get("k") || "";
        let authorized = false;
        if (k) {
          const payload = await widgetVerify(env, k);
          if (payload) authorized = true;
        }
        if (!authorized && request.method === "POST") {
          try {
            const body = await request.json();
            const email = (body.email || "").trim();
            if (email) {
              const rows = await supa(env, "payment_grants", "GET", null, `?email=eq.${email}&expires_at=gt.now()&select=type&limit=1`);
              if (rows?.length) authorized = true;
            }
          } catch {
          }
        }
        if (!authorized) return new Response(JSON.stringify({ ok: false, error: "Premium required for days>3" }), { status: 403, headers: { "Content-Type": "application/json" } });
      }
      const sargData = await fetch(`${url.origin}/api/copernicus/sargassum.json`).then((r) => r.json()).catch(() => null);
      if (!sargData) return new Response(JSON.stringify({ ok: false, reason: "no_data" }), { status: 503, headers: { "Content-Type": "application/json" } });
      let weekly = sargData.weekly;
      if (!isNaN(daysParam) && weekly && typeof weekly === "object") {
        const sliced = {};
        for (const [bid, wk] of Object.entries(weekly)) {
          const w = wk;
          if (w?.forecast?.length) sliced[bid] = { ...w, forecast: w.forecast.slice(0, daysParam) };
          else sliced[bid] = w;
        }
        weekly = sliced;
      }
      return new Response(JSON.stringify({ ok: true, updatedAt: sargData.updatedAt, weekly, days: daysParam, free: isFree }), {
        headers: { "Content-Type": "application/json", "Cache-Control": isFree ? "public, max-age=1800" : "no-store" }
      });
    }
    if (path === "/api/b2b-lead" || path === "/api/b2b-lead.php") {
      return handleB2BLead(request, env);
    }
    if (path === "/api/b2b-prospects.php" || path === "/api/b2b-concierge.php") {
      return new Response(JSON.stringify({ error: "endpoint_retired" }), {
        status: 410,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
    if (path === "/api/b2b-trial.php") {
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: cors(request) });
      if (!await rateLimit(env, "b2b_trial", 50)) return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429, headers: cors(request) });
      const input = await request.json();
      const email = (input.email || "").trim();
      if (!email || !email.includes("@")) return new Response(JSON.stringify({ error: "invalid_email" }), { status: 400, headers: cors(request) });
      const name = (input.name || "").replace(/[<>"]/g, "").slice(0, 60);
      const beach = (input.beach || "").replace(/[^A-Za-z0-9-]/g, "").toLowerCase().slice(0, 60);
      const island = (input.island || "mq").replace(/[^A-Za-z]/g, "").toLowerCase();
      const ISLAND_MAP = { mq: "MQ", gp: "GP", florida: "florida", puntacana: "puntacana", rivieramaya: "rivieramaya" };
      const islandNorm = ISLAND_MAP[island] || "MQ";
      // ── CONSENTEMENT MARKETING (optionnel, JAMAIS pré-coché) ────────────────
      // Aligné sur public/api/b2b-trial.php : version + horodatage + source
      // sont conservés avec le lead. L'essai reste TRANSACTIONNEL : cet
      // endpoint n'envoie AUCUNE campagne marketing (email d'essai seul).
      const CONSENT_VERSION = "2026-11-04";
      const rawConsent = input.marketingConsent;
      const marketingConsent = rawConsent === true || rawConsent === 1 || rawConsent === "1" || rawConsent === "true" || rawConsent === "on";
      const consentSource = String(input.consentSource || "b2b_trial_form").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40).toLowerCase() || "b2b_trial_form";
      const consentTs = marketingConsent ? new Date().toISOString() : "";
      const domainMap = { MQ: "sargasses-martinique.com", GP: "sargasses-guadeloupe.com", florida: "sargassummiami.com", puntacana: "sargassumpuntacana.com", rivieramaya: "sargassumcancun.com" };
      const domain = domainMap[islandNorm] || "sargasses-martinique.com";
      const lang = ["florida", "puntacana", "rivieramaya"].includes(islandNorm) ? "en" : "fr";
      // ── PERSISTANCE ATTENDUE (accusé serveur) ────────────────────────────────
      // AVANT, les 3 écritures étaient en ctx.waitUntil (fire-and-forget) :
      // `{ok:true}` ne prouvait RIEN — un lead perdu se voyait quand même
      // activé (faux succès, issue #1273). Ici l'écriture du lead est ATTENDUE
      // et son accusé est exigé : sans `{ok:true}` du sink, PAS de token et
      // PAS de succès (fail-closed). Le sink déduplique par email → un
      // réessai de l'hôtelier ne crée jamais de doublon.
      const leadPayload = {
        type: "email_signup",
        email,
        source: "b2b_trial",
        island: islandNorm,
        org: name,
        marketing_consent: marketingConsent ? 1 : 0,
        consent_v: marketingConsent ? CONSENT_VERSION : "",
        consent_ts: consentTs,
        consent_source: marketingConsent ? consentSource : ""
      };
      let leadSaved = false;
      try {
        const r = await fetch("https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(leadPayload) });
        const j = r.ok ? await r.json().catch(() => null) : null;
        leadSaved = !!(j && j.ok === true);
      } catch (e) {
        leadSaved = false;
      }
      if (!leadSaved) {
        // Aucun accusé → aucun token, aucun faux succès (message sans PII).
        console.log("b2b_trial: lead non confirmé par le sink — refus fail-closed");
        return new Response(JSON.stringify({ ok: false, error: "lead_not_persisted" }), { status: 503, headers: cors(request) });
      }
      const token = await widgetSign(env, { exp: Math.floor(Date.now() / 1e3) + 30 * 86400, type: "b2b_pro" });
      const accessUrl = `https://${domain}/?k=${token}${beach ? `&beach=${beach}` : ""}${name ? `&name=${encodeURIComponent(name)}` : ""}`;
      const title = lang === "en" ? "Your PRO trial is active" : "Ton essai PRO est actif";
      const bodyText = lang === "en" ? `Hi ${name} Your 30-day PRO trial is ready.` : `Bonjour ${name} Ton essai PRO de 30 jours est actif.`;
      const cta = lang === "en" ? "Open my dashboard" : "Ouvrir mon espace";
      const html = `<div style="font-family:system-ui;max-width:520px;margin:0 auto;padding:20px;font-size:15px;color:#1a1a1a"><h2 style="margin:0 0 12px;color:#0D1E1C">${title}</h2><p>${bodyText}</p><p><a href="${accessUrl}" style="display:inline-block;background:linear-gradient(135deg,#FFC72C,#E8A800);color:#0D1E1C;font-weight:700;padding:14px 32px;border-radius:999px;text-decoration:none;font-size:16px">${cta} &rarr;</a></p></div>`;
      // Email TRANSACTIONNEL + télémétrie : best-effort (ce ne sont pas la
      // preuve de persistance — c'est l'écriture du lead ci-dessus qui l'est).
      ctx.waitUntil(resendEmail(env, transactionalFrom("Sargasses Pro"), [email], title, html).catch(() => {
      }));
      ctx.waitUntil(supa(env, "analytics_events", "POST", { event: "b2b_trial_started", params: { org: name, beach }, island: islandNorm }).catch(() => {
      }));
      // Consentement marketing : on ne trace QUE l'opt-in explicite (sans envoi).
      if (marketingConsent) {
        ctx.waitUntil(supa(env, "analytics_events", "POST", { event: "b2b_marketing_consent", params: { consent: 1, v: CONSENT_VERSION, ts: consentTs, src: consentSource }, island: islandNorm }).catch(() => {
        }));
      }
      return new Response(JSON.stringify({ ok: true, token, days: 30, persisted: true }), { headers: cors(request) });
    }
    if (path === "/api/b2b-meeting.php") {
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: cors(request) });
      if (!await rateLimit(env, "b2b_meeting", 50)) return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429, headers: cors(request) });
      const input = await request.json();
      const email = (input.email || "").trim();
      if (!email || !email.includes("@")) return new Response(JSON.stringify({ error: "invalid_email" }), { status: 400, headers: cors(request) });
      const org = (input.org || "").replace(/[<>"]/g, "").slice(0, 80);
      const littoral = (input.littoral || "").replace(/[<>"]/g, "").slice(0, 120);
      const phone = (input.phone || "").replace(/[^0-9 +().-]/g, "").slice(0, 30);
      const island = (input.island || "").replace(/[^A-Za-z]/g, "").toUpperCase();
      const html = `<div style="font-family:system-ui;max-width:520px;margin:0 auto;padding:20px;font-size:15px;color:#1a1a1a"><h2>Nouvelle demande B2B \u2014 ${org}</h2><table style="width:100%;border-collapse:collapse"><tr><td style="padding:6px 0;font-weight:700;width:100px">Email</td><td>${email}</td></tr><tr><td style="padding:6px 0;font-weight:700">Organisation</td><td>${org}</td></tr><tr><td style="padding:6px 0;font-weight:700">Littoral</td><td>${littoral}</td></tr><tr><td style="padding:6px 0;font-weight:700">T\xE9l\xE9phone</td><td>${phone}</td></tr><tr><td style="padding:6px 0;font-weight:700">\xCEle</td><td>${island}</td></tr></table></div>`;
      ctx.waitUntil(resendEmail(env, transactionalFrom("Sargasses B2B"), ["contact@sargasses-martinique.com"], `Nouvelle demande B2B \u2014 ${org}`, html).catch(() => {
      }));
      // PERSISTANCE ATTENDUE : la demande de RDV doit être enregistrée dans le
      // sink AVANT d'accuser réception (sinon `{ok:true}` = faux succès et le
      // prospect est perdu — issue #1273). Échec → 503, le front réessaie.
      let meetingSaved = false;
      try {
        const r = await fetch("https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "email_signup", email, source: "b2b_territoire_meeting", island: island || "MQ", org }) });
        const j = r.ok ? await r.json().catch(() => null) : null;
        meetingSaved = !!(j && j.ok === true);
      } catch (e) {
        meetingSaved = false;
      }
      if (!meetingSaved) {
        console.log("b2b_meeting: demande non confirmée par le sink — refus fail-closed");
        return new Response(JSON.stringify({ ok: false, error: "lead_not_persisted" }), { status: 503, headers: cors(request) });
      }
      return new Response(JSON.stringify({ ok: true, persisted: true }), { headers: cors(request) });
    }
    if (path === "/api/b2b-create-checkout.php") {
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers: cors(request) });
      const host = requestHost(request);
      return new Response(JSON.stringify({ error: "use_pricing_page", url: "https://" + host + "/pro/pricing/" }), {
        status: 410,
        headers: { ...cors(request), "Cache-Control": "no-store" }
      });
    }
    if (path === "/api/b2b-contacts.php" || path === "/api/b2b-events.php" || path === "/api/b2b-scores.php" || path === "/api/b2b-forecast-delivery.php") {
      return new Response(JSON.stringify({ error: "endpoint_retired" }), {
        status: 410,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
    if (path.startsWith("/api/partner/")) {
      return handlePartnerCommerce(request, env, ctx, path);
    }
    if (path === "/api/create-checkout.php" || path === "/api/paypal.php") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "POST only", provider: "mollie" }), { status: 405, headers: cors(request) });
      return handleLegacyCheckout(request, env);
    }
    if (path.endsWith(".php")) {
      return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
    }
    if (request.method === "GET" && path === "/api/b2b-paylinks.json") {
      const host = requestHost(request);
      // `value` + `reachable: true` = contrat exigé par selectB2bPaylink()
      // (src/lib/b2b-paylink-offer.mjs, CTA annuel du paywall) ET urlFromCatalog()
      // (scripts/automation/lib/b2b-paylinks.cjs, emails B2B). Sans EUX, le garde
      // `reachable !== true` renvoie null → le CTA annuel ne s'affichait JAMAIS
      // (retombée silencieuse /?pro=1) — mesuré 2026-11-26 : catalogue live
      // publié avec amount/currency seuls. Preuve de vivacité du jour :
      // GET /api/mollie-pay?plan=pro_annual → 200 · pro_annual_usd → 200.
      // brief_annual / territory_annual restent ABSents : leur page de paiement
      // répond 404 (plan hors B2B_PLANS) — le garde a raison de les cacher.
      // Aucun prix touché : `value` est le MIROIR de `amount` (690 / 790).
      return new Response(JSON.stringify({
        links: {
          pro_annual: { url: `https://${host}/api/mollie-pay?plan=pro_annual`, amount: 690, currency: "EUR", value: "690.00", reachable: true },
          pro_annual_usd: { url: `https://${host}/api/mollie-pay?plan=pro_annual_usd`, amount: 790, currency: "USD", value: "790.00", reachable: true }
        }
      }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } });
    }
    return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "Content-Type": "application/json" } });
  },
  async scheduled(event, env, ctx) {
    console.log(`Cron triggered: ${event.cron}`);
    cleanupRateLimitCache();
    ctx.waitUntil(runDripEmails(env));
    // Reprise des recurrences dont l'abonnement de suivi n'a pas ete confirme.
    ctx.waitUntil(runRecurrenceRetryTasks(env));
    if (event.cron === "0 6,18 * * *") {
      ctx.waitUntil(runB2CAlerts(env));
    }
  }
};
async function runDripEmails(env) {
  console.log("Drip: starting runDripEmails");
  const now = Date.now();
  const cutoff = new Date(now - 36e5).toISOString();
  const staleClaimCutoff = new Date(now - 30 * 60 * 1000).toISOString();

  // A claim older than 30 minutes is never resent automatically: delivery
  // may have been accepted before a Worker/database interruption.
  const staleClaims = await supaQ(
    env,
    "b2b_leads",
    "GET",
    null,
    "?status=eq.processing&claimed_at=lt." + encodeURIComponent(staleClaimCutoff) + "&select=id,claimed_at"
  );
  for (const stale of Array.isArray(staleClaims) ? staleClaims : []) {
    const recovered = await supaQ(
      env,
      "b2b_leads",
      "PATCH",
      { status: "manual_review", claimed_at: null, last_contact_error: "stale_claim_requires_manual_review" },
      "?id=eq." + encodeURIComponent(stale.id) + "&status=eq.processing&claimed_at=lt." + encodeURIComponent(staleClaimCutoff) + "&select=id,status"
    );
    if (Array.isArray(recovered) && recovered.length === 1) {
      console.log("Drip: stale claim moved to manual_review lead=" + String(stale.id || "unknown"));
    } else {
      console.log("Drip: stale claim recovery not persisted lead=" + String(stale.id || "unknown"));
    }
  }

  const leads = await supa(
    env,
    "b2b_leads",
    "GET",
    null,
    "?status=eq.new&created_at=lt." + encodeURIComponent(cutoff) + "&select=*"
  );
  if (!Array.isArray(leads) || leads.length === 0) {
    console.log("Drip: no eligible leads");
    return;
  }

  const domainByRegion = {
    do: "sargassumpuntacana.com",
    puntacana: "sargassumpuntacana.com",
    punta_cana: "sargassumpuntacana.com",
    florida: "sargassummiami.com",
    gp: "sargasses-guadeloupe.com",
    guadeloupe: "sargasses-guadeloupe.com",
    mq: "sargasses-martinique.com",
    martinique: "sargasses-martinique.com",
    rivieramaya: "sargassumcancun.com",
    riviera_maya: "sargassumcancun.com",
    tulum: "sargazotulum.com"
  };

  for (const lead of leads) {
    const claimAt = new Date().toISOString();
    const claim = await supaQ(
      env,
      "b2b_leads",
      "PATCH",
      {
        status: "processing",
        claimed_at: claimAt,
        contact_attempts: Math.max(0, Number(lead.contact_attempts) || 0) + 1,
        last_contact_error: null
      },
      "?id=eq." + encodeURIComponent(lead.id) +
        "&status=eq.new&created_at=lt." + encodeURIComponent(cutoff) +
        "&select=id,email,domain,region,created_at,status,claimed_at,contact_attempts"
    );

    // PostgREST PATCH + status=eq.new is the atomic claim. A concurrent
    // Worker receives zero rows and cannot send the same lead.
    if (!Array.isArray(claim) || claim.length !== 1) {
      console.log("Drip: lead not claimed; skip id=" + String(lead.id || "unknown"));
      continue;
    }

    const claimedLead = claim[0];
    const regionKey = String(claimedLead.region || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const domain = String(claimedLead.domain || "").trim().toLowerCase();
    const expectedDomain = domainByRegion[regionKey];
    const email = String(claimedLead.email || "").trim();
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    const markManualReview = async (reason) => {
      const rows = await supaQ(
        env,
        "b2b_leads",
        "PATCH",
        { status: "manual_review", claimed_at: null, last_contact_error: reason },
        "?id=eq." + encodeURIComponent(claimedLead.id) +
          "&status=eq.processing&claimed_at=eq." + encodeURIComponent(claimAt) +
          "&select=id,status"
      );
      return Array.isArray(rows) && rows.length === 1;
    };

    if (!validEmail || !expectedDomain || domain !== expectedDomain) {
      const persisted = await markManualReview(!validEmail ? "invalid_email" : "unsupported_region_domain");
      console.log("Drip: lead requires manual review id=" + String(claimedLead.id || "unknown") + " persisted=" + persisted);
      continue;
    }

    const lang = ["mq", "martinique", "gp", "guadeloupe"].includes(regionKey)
      ? "fr"
      : ["do", "puntacana", "punta_cana", "rivieramaya", "riviera_maya", "tulum"].includes(regionKey)
        ? "es"
        : "en";
    const subject = lang === "fr"
      ? "Prévisions sargasses " + regionKey + " — observation datée"
      : lang === "es"
        ? "Previsión de sargazo " + regionKey + " — observación fechada"
        : "Sargassum forecast " + regionKey + " — timestamped observation";
    const html = lang === "fr"
      ? '<div style="font-family:system-ui;max-width:560px;margin:0 auto;padding:20px;color:#0d1117"><h2>Dernière observation disponible — ' + regionKey + '</h2><p>Consultez la carte et vérifiez l’heure réelle de la dernière observation AFAI avant de prendre une décision.</p><p><a href="https://' + domain + '/?utm_source=drip&amp;utm_medium=email">Voir la carte et l’heure de mesure</a></p><p><a href="https://' + domain + '/fiabilite/">Méthode et fiabilité</a></p></div>'
      : lang === "es"
        ? '<div style="font-family:system-ui;max-width:560px;margin:0 auto;padding:20px;color:#0d1117"><h2>Última observación disponible — ' + regionKey + '</h2><p>Consulta el mapa y comprueba la hora real de la última observación AFAI antes de decidir.</p><p><a href="https://' + domain + '/?utm_source=drip&amp;utm_medium=email">Ver mapa y hora de medición</a></p><p><a href="https://' + domain + '/fiabilite/">Método y fiabilidad</a></p></div>'
        : '<div style="font-family:system-ui;max-width:560px;margin:0 auto;padding:20px;color:#0d1117"><h2>Latest available observation — ' + regionKey + '</h2><p>Check the map and the actual timestamp of the latest AFAI observation before making a decision.</p><p><a href="https://' + domain + '/?utm_source=drip&amp;utm_medium=email">View map and observation time</a></p><p><a href="https://' + domain + '/fiabilite/">Method and reliability</a></p></div>';

    try {
      const result = await sendEmail(email, subject, html, domain, env);
      if (!result || !result.success) {
        const persisted = await markManualReview("provider_delivery_unconfirmed");
        console.log("Drip: delivery unconfirmed; manual review id=" + String(claimedLead.id || "unknown") + " persisted=" + persisted);
        continue;
      }

      const contactedAt = new Date().toISOString();
      const saved = await supaQ(
        env,
        "b2b_leads",
        "PATCH",
        { status: "contacted", contacted_at: contactedAt, claimed_at: null, last_contact_error: null },
        "?id=eq." + encodeURIComponent(claimedLead.id) +
          "&status=eq.processing&claimed_at=eq." + encodeURIComponent(claimAt) +
          "&select=id,status,contacted_at"
      );
      if (!Array.isArray(saved) || saved.length !== 1) {
        // Do not release the claim or resend: the provider may already have
        // accepted the message. Stale claims move to manual_review above.
        console.log("Drip: provider accepted but contacted_at persistence failed; claim retained lead=" + String(claimedLead.id || "unknown"));
        continue;
      }
      console.log("Drip: provider accepted and contacted_at persisted lead=" + String(claimedLead.id || "unknown") + " via " + result.provider);
    } catch (_) {
      const persisted = await markManualReview("processing_exception");
      console.log("Drip: processing exception; manual review id=" + String(claimedLead.id || "unknown") + " persisted=" + persisted);
    }
  }
}
__name(runDripEmails, "runDripEmails");
var B2C_REGION_CONFIG = {
  mq: { domain: "sargasses-martinique.com", label: "Martinique", lang: "fr" },
  martinique: { domain: "sargasses-martinique.com", label: "Martinique", lang: "fr" },
  gp: { domain: "sargasses-guadeloupe.com", label: "Guadeloupe", lang: "fr" },
  guadeloupe: { domain: "sargasses-guadeloupe.com", label: "Guadeloupe", lang: "fr" },
  us: { domain: "sargassummiami.com", label: "Florida", lang: "en" },
  florida: { domain: "sargassummiami.com", label: "Florida", lang: "en" },
  do: { domain: "sargassumpuntacana.com", label: "Punta Cana", lang: "en" },
  puntacana: { domain: "sargassumpuntacana.com", label: "Punta Cana", lang: "en" },
  mx: { domain: "sargassumcancun.com", label: "Riviera Maya", lang: "en" },
  rivieramaya: { domain: "sargassumcancun.com", label: "Riviera Maya", lang: "en" },
  tulum: { domain: "sargazotulum.com", label: "Tulum", lang: "en" }
};
function resolveB2BWidgetRegion(region) {
  const key = String(region || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  return B2C_REGION_CONFIG[key] || null;
}
var B2C_ALERT_STATUSES = ["moderate", "avoid", "high"];
function b2cObservationIsFresh(payload, now = Date.now()) {
  // P0.46 §4 — PORTE SCIENTIFIQUE (fail-closed).
  // L'unique horodatage autorise est `erddapTimestamp` (l'instant REEL de
  // l'observation satellite) :
  //   • `updatedAt` = date de republication du JSON -> jamais un substitut ;
  //   • `dataAgeMinutes` = valeur stockee, potentiellement perimee -> jamais
  //     un substitut ;
  //   • `stale` doit etre EXACTEMENT false (un champ absent ou non booleen
  //     est traite comme stale).
  // Exigences cumulees : payload present, `levels` non vide, `stale === false`,
  // `erddapTimestamp` valide, non futur, age reel <= 900 minutes.
  if (!payload || payload.stale !== false || !Array.isArray(payload.levels) || payload.levels.length === 0) return false;
  const observedAt = Date.parse(payload.erddapTimestamp);
  if (!Number.isFinite(observedAt) || observedAt > now) return false;
  return now - observedAt <= 900 * 60 * 1000;
}
__name(b2cObservationIsFresh, "b2cObservationIsFresh");
function b2cSelectedAlertLevels(subscription, payload) {
  if (!Array.isArray(subscription.beaches) || subscription.beaches.length === 0) return [];
  const selectedIds = subscription.beaches.map((id) => typeof id === "string" ? id.trim() : "");
  if (selectedIds.some((id) => !id) || new Set(selectedIds).size !== selectedIds.length) return [];
  const byId = new Map();
  for (const level of payload.levels) {
    if (!level || typeof level.id !== "string" || !level.id.trim() || byId.has(level.id)) return [];
    byId.set(level.id, level);
  }
  if (selectedIds.some((id) => !byId.has(id))) return [];
  return selectedIds.map((id) => byId.get(id)).filter((level) => B2C_ALERT_STATUSES.includes(String(level.status || "").toLowerCase()));
}
__name(b2cSelectedAlertLevels, "b2cSelectedAlertLevels");
function escapeB2CHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
__name(escapeB2CHtml, "escapeB2CHtml");
var B2C_ALERT_DELIVERY_RPC = "sg_claim_b2c_alert_delivery";
var B2C_ALERT_DELIVERY_TABLE = "b2c_alert_deliveries";
async function b2cDeliveryFingerprint(subscription, payload, selectedAlerts) {
  // P0.46 §6 — Identite d'une alerte : (abonne, observation satellite, ensemble
  // des plages). Une NOUVELLE observation = une NOUVELLE alerte (autorisee) ;
  // la MEME observation rejouee = MEME cle => doublon supprime.
  // Aucune PII : ni email, ni nom — id d'abonnement, region, timestamp et une
  // empreinte SHA-256 des IDs de plage.
  const subscriptionId = typeof subscription.id === "string" ? subscription.id.trim() : "";
  if (!subscriptionId) return null;
  const observedAt = Date.parse(payload.erddapTimestamp);
  if (!Number.isFinite(observedAt)) return null;
  const beachIds = Array.from(new Set(selectedAlerts.map((beach) => String(beach?.id || "").trim()).filter(Boolean))).sort();
  if (beachIds.length === 0) return null;
  const beachesHash = await hashString(beachIds.join("|"));
  return {
    subscriptionId,
    observationTs: new Date(observedAt).toISOString(),
    beachesHash,
    region: String(subscription.region || "").trim().toLowerCase() || null
  };
}
__name(b2cDeliveryFingerprint, "b2cDeliveryFingerprint");
async function claimB2cAlertDelivery(env, fingerprint) {
  // P0.46 §6 — RECLAMATION ATOMIQUE du marqueur de livraison.
  // La fonction SQL `public.sg_claim_b2c_alert_delivery(...)` fait
  // `INSERT ... ON CONFLICT DO NOTHING` sur la cle primaire
  // (subscription_id, observation_ts, beaches_hash) : deux invocations
  // concurrentes du cron ne peuvent obtenir le marqueur qu'une seule fois.
  // Contrat : {claimed:true} = envoi autorise, {claimed:false} = doublon
  // (supprime), {error} = marqueur indisponible => FAIL-CLOSED (aucun envoi).
  if (!env.SUPABASE_SERVICE_KEY) return { claimed: false, error: "SUPABASE_SERVICE_KEY absent" };
  try {
    const url = `${env.SUPABASE_URL}/rest/v1/rpc/${B2C_ALERT_DELIVERY_RPC}`;
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "apikey": env.SUPABASE_SERVICE_KEY,
        "Authorization": `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
      },
      body: JSON.stringify({
        p_subscription_id: fingerprint.subscriptionId,
        p_observation_ts: fingerprint.observationTs,
        p_beaches_hash: fingerprint.beachesHash,
        p_region: fingerprint.region
      })
    });
    const text = await r.text();
    if (!r.ok) return { claimed: false, error: `http_${r.status}:${text.slice(0, 160)}` };
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    const claimed = data === true || data === "true" || (Array.isArray(data) && (data[0] === true || data[0] === "true"));
    return { claimed: claimed === true, error: null };
  } catch (e) {
    return { claimed: false, error: String(e?.message || e).slice(0, 160) };
  }
}
__name(claimB2cAlertDelivery, "claimB2cAlertDelivery");
async function markB2cAlertDelivery(env, fingerprint, status, provider) {
  // Mise a jour BEST EFFORT du marqueur (statut 'sent'/'failed' + provider).
  // Un echec ici n'annule PAS l'envoi : le marqueur existe deja, donc le
  // doublon reste impossible (le sens de securite est preserve).
  const query = "?subscription_id=eq." + encodeURIComponent(fingerprint.subscriptionId) +
    "&observation_ts=eq." + encodeURIComponent(fingerprint.observationTs) +
    "&beaches_hash=eq." + encodeURIComponent(fingerprint.beachesHash);
  const result = await supaExec(env, B2C_ALERT_DELIVERY_TABLE, "PATCH", {
    status,
    provider: provider || null,
    updated_at: new Date().toISOString()
  }, query);
  return result.ok;
}
__name(markB2cAlertDelivery, "markB2cAlertDelivery");
async function runB2CAlerts(env) {
  console.log("B2C: starting runB2CAlerts");
  const alerts = await supa(env, "b2c_alerts", "GET", null, "?status=eq.active&select=*");
  if (!Array.isArray(alerts) || alerts.length === 0) {
    console.log("B2C: 0 active subscribers");
    return;
  }
  console.log("B2C: active subscriber count=" + alerts.length);
  for (const sub of alerts) {
    try {
      const region = String(sub.region || "").trim().toLowerCase();
      const regionInfo = B2C_REGION_CONFIG[region];
      const domain = String(sub.domain || "").trim().toLowerCase();
      if (!regionInfo || !domain || domain !== regionInfo.domain) {
        console.log("B2C: invalid region/domain contract subscription=" + String(sub.id || "unknown"));
        continue;
      }
      if (typeof sub.email !== "string" || !sub.email.includes("@") || /\s/.test(sub.email) ||
          typeof sub.unsubscribe_token !== "string" || !sub.unsubscribe_token.trim()) {
        console.log("B2C: invalid subscriber contact subscription=" + String(sub.id || "unknown"));
        continue;
      }
      // PostgreSQL text[] is expected. Empty, NULL, display-name or unknown selections never imply consent for all beaches.
      if (!Array.isArray(sub.beaches) || sub.beaches.length === 0) {
        console.log("B2C: no explicit beach selection subscription=" + String(sub.id || "unknown"));
        continue;
      }
      let payload;
      try {
        const response = await fetch("https://" + domain + "/api/copernicus/sargassum.json", { cf: { cacheTtl: 300 } });
        if (!response.ok) {
          console.log("B2C: forecast HTTP failure subscription=" + String(sub.id || "unknown"));
          continue;
        }
        payload = await response.json();
      } catch (e) {
        console.log("B2C: forecast fetch failed subscription=" + String(sub.id || "unknown") + ": " + e.message);
        continue;
      }
      if (!b2cObservationIsFresh(payload)) {
        console.log("B2C: observation missing, stale, future or older than 900m subscription=" + String(sub.id || "unknown"));
        continue;
      }
      const selectedAlerts = b2cSelectedAlertLevels(sub, payload);
      if (selectedAlerts.length === 0) {
        console.log("B2C: no exact selected-beach alert subscription=" + String(sub.id || "unknown"));
        continue;
      }
      // P0.46 §6 — Idempotence DURABLE : le marqueur de livraison est
      // RECLAME AVANT l'envoi (ecriture atomique en base).
      //   • marqueur indisponible (migration 005 non appliquee, reseau HS)
      //     => FAIL-CLOSED : aucune alerte n'est envoyee ;
      //   • marqueur deja pris (meme observation rejouee) => doublon supprime.
      // Le marqueur vit dans une table DEDICEE : public.b2c_alerts (les
      // abonnements) n'est JAMAIS modifie par le moteur d'alertes.
      const fingerprint = await b2cDeliveryFingerprint(sub, payload, selectedAlerts);
      if (!fingerprint) {
        console.log("B2C: delivery fingerprint unavailable subscription=" + String(sub.id || "unknown"));
        continue;
      }
      const claim = await claimB2cAlertDelivery(env, fingerprint);
      if (claim.error) {
        console.log("B2C: delivery marker unavailable (fail-closed) subscription=" + String(sub.id || "unknown") + ": " + claim.error);
        continue;
      }
      if (!claim.claimed) {
        console.log("B2C: duplicate alert suppressed subscription=" + String(sub.id || "unknown") + " observation=" + fingerprint.observationTs);
        continue;
      }
      const severity = { moderate: 1, avoid: 2, high: 3 };
      const level = selectedAlerts.reduce((worst, beach) => {
        const status = String(beach.status).toLowerCase();
        return severity[status] > severity[worst] ? status : worst;
      }, "moderate");
      const forecastDate = new Date(payload.erddapTimestamp).toISOString().slice(0, 10);
      const token = sub.unsubscribe_token;
      const unsubUrl = "https://" + domain + "/unsubscribe?token=" + encodeURIComponent(token);
      const lang = regionInfo.lang;
      const regionLabel = regionInfo.label;
      const levelEmoji = { clean: "🟢", moderate: "🟡", avoid: "🔴", high: "🔴", unknown: "⚪" };
      const levelColor = { clean: "#16a34a", moderate: "#eab308", avoid: "#dc2626", high: "#dc2626", unknown: "#6b7280" };
      const emoji = levelEmoji[level] || "⚠️";
      const color = levelColor[level] || "#c0392b";
      const beachesList = selectedAlerts.map((beach) => escapeB2CHtml(beach.id)).join(", ");
      const weekly = payload.weekly && typeof payload.weekly === "object" ? payload.weekly : {};
      const forecastRows = [];
      for (const beach of selectedAlerts) {
        const beachForecast = weekly[beach.id] && weekly[beach.id].forecast;
        if (!Array.isArray(beachForecast)) continue;
        for (let i = 1; i < Math.min(beachForecast.length, 4); i++) {
          const day = beachForecast[i];
          if (!day || typeof day.status !== "string") continue;
          const dayStatus = String(day.status).toLowerCase();
          forecastRows.push("<tr><td style='padding:6px 10px;border:1px solid #e5e7eb'>" +
            escapeB2CHtml(beach.id) + "</td><td style='padding:6px 10px;border:1px solid #e5e7eb'>J+" + i +
            "</td><td style='padding:6px 10px;border:1px solid #e5e7eb'>" +
            (levelEmoji[dayStatus] || "") + " " + escapeB2CHtml(dayStatus) +
            "</td><td style='padding:6px 10px;border:1px solid #e5e7eb'>" +
            escapeB2CHtml(day.date || "") + "</td></tr>");
        }
      }
      const forecastHtml = forecastRows.length
        ? "<table style='width:100%;border-collapse:collapse;margin:12px 0;font-size:13px'><tr><th>Plage</th><th>Jour</th><th>Niveau</th><th>Date</th></tr>" + forecastRows.join("") + "</table>"
        : "";
      const subject = lang === "en"
        ? "⚠️ Sargassum alert — " + regionLabel + " — " + forecastDate
        : "⚠️ Alerte sargassum — " + regionLabel + " — " + forecastDate;
      const html = lang === "en"
        ? '<div style="font-family:system-ui;max-width:560px;margin:0 auto;padding:20px;color:#0d1117"><h2 style="color:' + color + '">' + emoji + ' Sargassum alert — ' + escapeB2CHtml(regionLabel) + '</h2><p>Hello,</p><p>The sargassum level is <strong style="color:' + color + '">' + emoji + " " + level + '</strong> in <strong>' + escapeB2CHtml(regionLabel) + '</strong> today.</p><p>Beaches concerned: <strong>' + beachesList + '</strong></p>' + forecastHtml + '<p><a href="https://' + domain + '/?utm_source=b2c_alert&utm_medium=email" style="display:inline-block;background:#FFC72C;color:#0d1117;font-weight:700;padding:12px 24px;border-radius:999px;text-decoration:none">View map →</a> <a href="https://' + domain + '/b2b?utm_source=b2c_alert" style="display:inline-block;background:#0d7f63;color:white;font-weight:700;padding:12px 24px;border-radius:999px;text-decoration:none;margin-left:8px">See full forecasts →</a></p><p style="font-size:11px;color:#888;margin-top:20px">You receive this email because you subscribed to SargaGame alerts.<br><a href="' + unsubUrl + '">Unsubscribe</a> — Measured by satellite, not guessed. <a href="https://' + domain + '/fiabilite/">/fiabilite/</a></p></div>'
        : '<div style="font-family:system-ui;max-width:560px;margin:0 auto;padding:20px;color:#0d1117"><h2 style="color:' + color + '">' + emoji + ' Alerte sargassum — ' + escapeB2CHtml(regionLabel) + '</h2><p>Bonjour,</p><p>Le niveau de sargassum est <strong style="color:' + color + '">' + emoji + " " + level + '</strong> sur <strong>' + escapeB2CHtml(regionLabel) + '</strong> aujourd’hui.</p><p>Plages concernées : <strong>' + beachesList + '</strong></p>' + forecastHtml + '<p><a href="https://' + domain + '/?utm_source=b2c_alert&utm_medium=email" style="display:inline-block;background:#FFC72C;color:#0d1117;font-weight:700;padding:12px 24px;border-radius:999px;text-decoration:none">Voir la carte →</a> <a href="https://' + domain + '/b2b?utm_source=b2c_alert" style="display:inline-block;background:#0d7f63;color:white;font-weight:700;padding:12px 24px;border-radius:999px;text-decoration:none;margin-left:8px">Voir les prévisions complètes →</a></p><p style="font-size:11px;color:#888;margin-top:20px">Vous recevez cet email car vous êtes abonné aux alertes SargaGame.<br><a href="' + unsubUrl + '">Se désabonner</a> — Mesuré au satellite, pas deviné. <a href="https://' + domain + '/fiabilite/">/fiabilite/</a></p></div>';
      // Le marqueur de livraison est deja reclame (atomique) : un rejeu de la
      // meme observation est supprime par la cle primaire, pas par un KV
      // best-effort. Aucune ligne de public.b2c_alerts n'est modifiee.
      const result = await sendEmail(sub.email, subject, html, domain, env);
      if (result.success) {
        await markB2cAlertDelivery(env, fingerprint, "sent", result.provider);
        console.log("B2C: alert sent subscription=" + String(sub.id || "unknown") + " provider=" + result.provider);
      } else {
        // Le marqueur reste en place : la MEME observation ne sera pas
        // rejouee (pas de doublon possible). L'observation suivante, elle, a
        // une cle differente et reste autorisee.
        await markB2cAlertDelivery(env, fingerprint, "failed", result.provider || null);
        console.log("B2C: email delivery not confirmed subscription=" + String(sub.id || "unknown") +
          " provider=" + String(result.provider || "none") +
          " ambiguous=" + String(Boolean(result.ambiguous)));
      }
    } catch (e) {
      console.log("B2C: error subscription=" + String(sub.id || "unknown") + ": " + e.message);
    }
  }
}
__name(runB2CAlerts, "runB2CAlerts");
async function handleUnsubscribe(request, env) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  if (!token) {
    return new Response('<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px;text-align:center"><h2>Token manquant</h2><p>Lien invalide.</p></body>', { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  try {
    await supa(env, "b2c_alerts", "PATCH", { status: "unsubscribed" }, `?unsubscribe_token=eq.${token}&select=*`);
  } catch {
  }
  const lang = url.pathname.includes("/en") ? "en" : "fr";
  const html = lang === "en" ? `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px;text-align:center;max-width:520px;margin:0 auto"><h2 style="color:#0D1E1C">You are unsubscribed \u2713</h2><p>You will no longer receive sargassum alerts.</p><p><a href="/" style="color:#0d7f63">Back to map</a></p></body>` : `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px;text-align:center;max-width:520px;margin:0 auto"><h2 style="color:#0D1E1C">Vous \xEAtes d\xE9sabonn\xE9 \u2713</h2><p>Vous ne recevrez plus d'alertes sargasses.</p><p><a href="/" style="color:#0d7f63">Retour \xE0 la carte</a></p></body>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
__name(handleUnsubscribe, "handleUnsubscribe");
async function handleCollect(request, env, ctx) {
  const noSniff = { "X-Content-Type-Options": "nosniff" };
  if (request.method !== "POST") return new Response(null, { status: 405, headers: noSniff });
  const hostOk = /* @__PURE__ */ __name((u) => {
    if (!u) return null;
    try {
      const h = new URL(u).hostname.toLowerCase();
      return COLLECT_HOSTS.some((d) => h === d || h.endsWith("." + d));
    } catch {
      return false;
    }
  }, "hostOk");
  let ok = hostOk(request.headers.get("Origin"));
  if (ok === null) ok = hostOk(request.headers.get("Referer"));
  if (ok === false) return new Response(null, { status: 403, headers: noSniff });
  const raw2 = await request.text().catch(() => "");
  if (raw2.length > 65536 || raw2.length < 2) return new Response(null, { status: 204, headers: noSniff });
  let data = null;
  try {
    data = JSON.parse(raw2);
  } catch {
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return new Response(null, { status: 204, headers: noSniff });
  const day = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ua = (request.headers.get("User-Agent") || "").slice(0, 120);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}|${ip}|${ua}`));
  const vh = Array.from(new Uint8Array(digest)).slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!collectRateLimit(`collect:global`, 5e3)) return new Response(null, { status: 204, headers: noSniff });
  if (!collectRateLimit(`collect:${vh}`, 100)) return new Response(null, { status: 204, headers: noSniff });
  const region = typeof data.region === "string" ? data.region.slice(0, 20) : "";
  ctx.waitUntil(supa(env, "analytics_events", "POST", {
    event: "sg_session",
    params: { vh, d: data },
    island: region || new URL(request.url).hostname
  }));
  return new Response(null, { status: 204, headers: noSniff });
}
__name(handleCollect, "handleCollect");
async function handleMollie(request, env) {
  const h = cors(request);
  let body;
  let raw = "";
  try {
    raw = await request.text();
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return new Response(JSON.stringify({ error: "invalid_json", raw_preview: raw.slice(0, 100) || "empty" }), { status: 400, headers: { ...h, "X-Diag-Source": "worker" } });
  }
  const action = body.action || "";
  if (!await rateLimit(env, `mol_${action}`, 100)) return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429, headers: h });
  try {
    const apiKey = env.MOLLIE_API_KEY;
    const host = requestHost(request);
    if (action === "create_payment") {
      if (String(body.pass || "") === "sos" || String(body.source || "") === "sos_plage") {
        return new Response(JSON.stringify({ error: "offre_indisponible" }), { status: 410, headers: h });
      }
      const { email, cents, amount: amountObj } = body;
      // ── P0 money path : le SERVEUR décide du SKU, de la devise et du montant ──
      // AVANT : un `pass` inconnu (ou ABSENT) court-circuitait l'allowlist
      // (montant libre accepté jusqu'à 300 €) et le montant DÉBITÉ pouvait être
      // dicté par le client. Le catalogue serveur est la seule autorité :
      // SKU inconnu ou devise non vendue => 400, AUCUN appel Mollie.
      const pass = String(body.pass || "").trim();
      // Garde explicite (fail-closed) : un SKU inconnu n'atteint jamais la
      // résolution d'offre, ni un appel Mollie, ni une écriture de metadata.
      if (!Object.prototype.hasOwnProperty.call(PASS_PRICES, pass)) {
        return new Response(JSON.stringify({ error: "Prix invalide", reason: "unknown_offer" }), { status: 400, headers: h });
      }
      const requestedCurrency = String(body.cur || body.currency || amountObj?.currency || "EUR").toUpperCase();
      const offer = resolvePassOffer(pass, requestedCurrency);
      // Le message d'erreur public reste « Prix invalide » (contrat affiché au
      // client et déjà vérifié par les tests) ; `reason` porte le diagnostic
      // technique pour les logs et la mesure.
      if (!offer) return new Response(JSON.stringify({ error: "Prix invalide", reason: "unknown_offer" }), { status: 400, headers: h });
      // Montant ANNONCÉ par le client : il doit concorder avec le catalogue.
      // Le montant DÉBITÉ est celui du serveur, jamais celui du client.
      let announcedCents = null;
      if (cents != null) {
        const c = parseInt(cents, 10);
        if (!Number.isFinite(c) || c <= 0) return new Response(JSON.stringify({ error: "Prix invalide", reason: "invalid_amount" }), { status: 400, headers: h });
        announcedCents = c;
      } else if (amountObj && amountObj.value != null) {
        const v = Number.parseFloat(amountObj.value);
        if (!Number.isFinite(v)) return new Response(JSON.stringify({ error: "Prix invalide", reason: "invalid_amount" }), { status: 400, headers: h });
        announcedCents = Math.round(v * 100);
      }
      const allowedCents = passCentsAllowlist(pass)[offer.currency] || [];
      if (announcedCents != null && !allowedCents.some((n) => Math.abs(announcedCents - n) <= 2)) {
        return new Response(JSON.stringify({ error: "Prix invalide", reason: "price_mismatch" }), { status: 400, headers: h });
      }
      // Email OPTIONNEL (décision fondateur 2026-12-15) : la caisse Mollie
      // carte ne collecte AUCUN email, et le paywall ne le demande plus AVANT
      // paiement. S'il est fourni (wallet, client existant, legacy), il reste
      // validé et porté par metadata.email. Sinon la page de retour le demande
      // APRÈS paiement et le grant n'est créé qu'à ce moment-là : jamais de
      // grant sans email, jamais d'argent encaissé sans formulaire de livraison.
      const normalizedEmail = String(email || "").trim().toLowerCase();
      if (normalizedEmail && !EMAIL_RE.test(normalizedEmail)) {
        return new Response(JSON.stringify({ error: "Email invalide", reason: "invalid_email" }), { status: 400, headers: h });
      }
      // P0 MONEY PATH : la caisse Sargagame est MOLLIE (MOLLIE_MIGRATION.md).
      // Le compte Stripe est bloque depuis le 24/06 et partage avec BOT-WOW :
      // AUCUN paiement Sargagame ne doit partir vers Stripe. Avant ce correctif,
      // ce handler renvoyait un Payment Link Stripe (et #1715, en debloquant la
      // redirection cliente, l'a rendu atteignable).
      if (!apiKey) {
        return new Response(JSON.stringify({ error: "payment_unavailable", reason: "no_mollie_key" }), { status: 503, headers: h });
      }
      // Contrat de retour : /api/mollie-return lit ?ref= puis KV mol_return_<ref>.
      // La reference est generee et associee au paiement cote SERVEUR (jamais au
      // seul parametre d'URL) ; l'entree expire avec la duree de vie du paiement.
      const returnRef = crypto.randomUUID();
      // Description lisible sur la caisse Mollie et le releve bancaire
      // (jamais la cle interne « p30 »), dans la langue du host servi.
      const _payLang = checkoutLocaleForHost(host).slice(0, 2);
      const _payDesc = _payLang === "en" ? `Sargassum — ${offer.days}-day pass`
        : _payLang === "es" ? `Sargazo — Pase ${offer.days} días`
        : `Sargasses — Pass ${offer.days} jours`;
      // Attribution + consentement portes en metadata (assainis/bornes) :
      // le front les envoyait deja, le serveur les jetait.
      const _paySource = String(body.source || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
      const _consentV = body.consent && body.consent.accepted ? String(body.consent.v || "").replace(/[^0-9-]/g, "").slice(0, 10) : "";
      const molliePayload = {
        amount: { value: Number(offer.amount).toFixed(2), currency: String(offer.currency || "EUR").toUpperCase() },
        description: _payDesc,
        redirectUrl: `https://${host}/api/mollie-return?ref=${returnRef}`,
        webhookUrl: `https://${host}/api/mollie-webhook`,
        metadata: { ...(normalizedEmail ? { email: normalizedEmail } : {}), pass, days: offer.days, ...(_paySource ? { source: _paySource } : {}), ...(_consentV ? { consent_v: _consentV } : {}) },
        locale: checkoutLocaleForHost(host)
      };
      const payment = await mollieReq("POST", "v2/payments", apiKey, molliePayload);
      try { await kv(env).put(`mol_return_${returnRef}`, JSON.stringify({ paymentId: payment.id }), { expirationTtl: 86400 }) } catch (_) {}
      const mollieCheckoutUrl = payment && payment._links && payment._links.checkout ? payment._links.checkout.href : null;
      if (!mollieCheckoutUrl) {
        return new Response(JSON.stringify({ error: "payment_unavailable", reason: "no_checkout_url" }), { status: 503, headers: h });
      }
      return new Response(JSON.stringify({
        checkoutUrl: mollieCheckoutUrl,
        paymentId: payment.id || null,
        provider: "mollie",
        orderId: payment.id || null,
        amount: molliePayload.amount,
        pass,
        days: offer.days
      }), { headers: h });
    }
    if (action === "create_subscription") {
      const { plan: rawPlan, email } = body;
      const planKey = normalizePlanKey(rawPlan);
      const b2c = B2C_SUB_PLANS[planKey];
      const b2b = B2B_PLANS[planKey];
      if (!b2c && !b2b) throw new Error(`Plan inconnu: ${rawPlan || ""}`);
      const plan = b2c || b2b;
      // Meme regle money-path : jamais de Payment Link Stripe pour Sargagame.
      if (!apiKey) {
        return new Response(JSON.stringify({ error: "payment_unavailable", reason: "no_mollie_key" }), { status: 503, headers: h });
      }
      const normalizedEmail = String(email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(normalizedEmail)) {
        return new Response(JSON.stringify({ error: "Email invalide", reason: "invalid_email" }), { status: 400, headers: h });
      }
      // Contrat de retour : /api/mollie-return lit ?ref= puis KV mol_return_<ref>.
      // Sans cette reference, la page de retour ne connait PAS le paiement et ne
      // peut ni confirmer l'acces ni afficher « activation en cours ».
      const returnRef = crypto.randomUUID();
      // Metadata ECRITES PAR LE SERVEUR a partir du catalogue :
      //  - B2C : contrat historique STRICTEMENT inchange (`pass` = plan) ;
      //  - B2B : `offer_kind` decrit la classe de livraison, JAMAIS `pass`
      //    (un plan Pro n'est pas un SKU de livraison B2C). Mensuel = premier
      //    paiement recurrent (mandat) ; annuel = acces 365 j prepaye.
      const metadata = b2b
        ? { email: normalizedEmail, plan: planKey, offer_kind: plan.interval ? "b2b_first" : "b2b_annual" }
        : { email: normalizedEmail, plan: planKey, pass: planKey };
      let customerId = "";
      const recurring = !!(b2b && plan.interval);
      if (recurring) {
        // FAIL-CLOSED (revue #1723) : une offre MENSUELLE est TOUJOURS le
        // premier paiement d'un mandat Mollie. Si le client ne peut pas etre
        // prepare, on REFUSE la vente : jamais de conversion silencieuse en
        // paiement unique (30 j au tarif mensuel, sans abonnement futur).
        let customer = null;
        try {
          customer = await mollieCustomerForEmail(env, apiKey, normalizedEmail);
        } catch (e) {
          console.log("[sg] customer prepare failed:", String(e?.message || e).slice(0, 120));
          return new Response(JSON.stringify({ error: "payment_unavailable", reason: "recurring_customer_unavailable" }), { status: 503, headers: h });
        }
        if (!customer || !customer.id) {
          return new Response(JSON.stringify({ error: "payment_unavailable", reason: "recurring_customer_unavailable" }), { status: 503, headers: h });
        }
        customerId = customer.id;
        metadata.customerId = customerId;
        metadata.interval = plan.interval;
      }
      const subPayload = {
        // B2B_PLANS.amount est en EUROS (ex. 79 = 79 €) : Mollie attend une
        // chaine decimale en euros, jamais des centimes. Un /100 donnerait 0,79 €.
        amount: { value: Number(plan.amount).toFixed(2), currency: String(plan.currency || "EUR").toUpperCase() },
        description: `Sargasses ${planKey}`,
        redirectUrl: `https://${host}/api/mollie-return?ref=${returnRef}`,
        webhookUrl: `https://${host}/api/mollie-webhook`,
        metadata,
        locale: checkoutLocaleForHost(host)
      };
      if (recurring) {
        // Mandat obligatoire : premier paiement sur le client Mollie. Le
        // webhook installe l'abonnement de suivi APRES encaissement.
        subPayload.customerId = customerId;
        subPayload.sequenceType = "first";
      }
      const subPayment = await mollieReq("POST", "v2/payments", apiKey, subPayload);
      if (!subPayment || !subPayment.id) return new Response(JSON.stringify({ error: "payment_unavailable", reason: "no_payment_id" }), { status: 503, headers: h });
      try { await kv(env).put(`mol_return_${returnRef}`, JSON.stringify({ paymentId: subPayment.id, plan: planKey }), { expirationTtl: 86400 }) } catch (_) {}
      const subCheckoutUrl = subPayment && subPayment._links && subPayment._links.checkout ? subPayment._links.checkout.href : null;
      if (!subCheckoutUrl) return new Response(JSON.stringify({ error: "payment_unavailable", reason: "no_checkout_url" }), { status: 503, headers: h });
      return new Response(JSON.stringify({
        checkoutUrl: subCheckoutUrl, paymentId: subPayment.id || null, provider: "mollie",
        orderId: subPayment.id || null, amount: subPayload.amount, plan: planKey,
        offer_kind: metadata.offer_kind || null, recurring
      }), { headers: h });
    }
    if (action === "payment_status") {
      const paymentId = String(body.paymentId || "").trim();
      if (!paymentId) throw new Error("paymentId requis");
      // Format d'identifiant Mollie : l'endpoint ne doit pas servir d'oracle
      // d'existence pour un identifiant arbitraire.
      if (!/^tr_[A-Za-z0-9]+$/.test(paymentId)) return new Response(JSON.stringify({ error: "invalid_payment_id" }), { status: 400, headers: h });
      const p = await mollieReq("GET", `v2/payments/${paymentId}`, apiKey);
      const status = p.status || "unknown";
      // Un paiement de TEST (`mode:"test"`) ne débloque JAMAIS Premium : le
      // front déverrouille sur `paid` (src/PremiumModal.jsx). L'état
      // autoritatif est relu auprès de l'API Mollie, jamais pris du client.
      const isTestMode = String(p.mode || "") === "test";
      const paid = !isTestMode && ["paid", "settled"].includes(status);
      // ── Contrôle du PROPRIÉTAIRE (P0 2026-11-09) ─────────────────────────
      // La redirection navigateur ne vaut RIEN : l'état est relu auprès de
      // l'API Mollie. Mais `payment_status` ne doit pas devenir une source de
      // fuite : si l'appelant fournit un email, il doit être celui du
      // paiement. Sans ce contrôle, un identifiant deviné suffit à lire le
      // pass et l'email d'un client.
      const metadata = p.metadata && typeof p.metadata === "object" && !Array.isArray(p.metadata) ? p.metadata : {};
      const requestedEmail = String(body.email || "").trim().toLowerCase();
      const ownerEmail = String(metadata.email || "").trim().toLowerCase();
      if (requestedEmail && ownerEmail && ownerEmail !== requestedEmail) {
        return new Response(JSON.stringify({ error: "payment_owner_mismatch", paid: false, status }), { status: 403, headers: h });
      }
      let granted = false;
      let grant = null;
      if (paid) {
        try {
          grant = await fulfillPaidPayment(env, p, null, host);
          granted = !!grant?.granted;
        } catch (err) {
          grant = { granted: false, error: String(err?.message || err).slice(0, 80) };
        }
      }
      const out = { paid, status, paymentId, mode: p.mode || null, terminal: ["canceled", "expired", "failed"].includes(status), granted, grant };
      // Fin d'accès servie au client : la durée vient de la grille serveur.
      const passKey = String(metadata.pass || "");
      if (granted) {
        if (passKey && PASS_DURATIONS[passKey]) out.pass = passKey;
        if (metadata.plan) out.plan = String(metadata.plan);
        // Expiration DURABLE du grant, jamais now + days (un rejeu ne doit pas
        // repousser la fin du pass affichee au client).
        const grantExpMs = Date.parse(String(grant && grant.expiresAt || ""));
        if (Number.isFinite(grantExpMs)) out.passEnd = grantExpMs;
      }
      return new Response(JSON.stringify(out), { headers: h });
    }
    if (action === "verify_subscription") {
      // Le grant est stocke avec l'email NORMALISE (minuscules) par
      // create_payment : sans normalisation ici, un client qui retape
      // « John+Pass@Example.com » ne retrouvait pas son acces. L'email doit
      // aussi etre ENCODE dans le filtre PostgREST (un `+` brut devient un
      // espace cote serveur).
      const rawEmail = String(body.email || "").trim();
      const email = rawEmail.toLowerCase();
      if (!email || !email.includes("@")) return new Response(JSON.stringify({ error: "Missing email" }), { status: 400, headers: h });
      // P0.118 §7 — `user_id` n'est pas une colonne de public.payment_grants :
      // il est lu dans metadata (jsonb), ou create_payment l'a depose.
      const lookup = (addr) => supa(env, "payment_grants", "GET", null, `?select=pass,expires_at,payment_id,metadata&type=eq.b2c_pass&email=eq.${encodeURIComponent(addr)}&expires_at=gt.now()&order=expires_at.desc&limit=1`);
      let rows = await lookup(email);
      // Grants historiques eventuellement ecrits avec une casse mixte : on
      // retente l'adresse EXACTE telle que saisie (jamais une seconde famille
      // de droits, seulement la meme ligne autrement cassee).
      if ((!rows || !rows.length) && rawEmail && rawEmail !== email) rows = await lookup(rawEmail);
      let b2cEnd = rows?.length ? new Date(rows[0].expires_at).getTime() : 0;
      // Grant créé en panne satellite + donnée fraîche revenue : prolongation
      // unique avant de rendre la fin d'accès (cf. maybeExtendStaleGrant).
      if (rows?.length && rows[0].payment_id) {
        const extended = await maybeExtendStaleGrant(env, String(rows[0].payment_id));
        const extMs = Date.parse(String(extended || ""));
        if (Number.isFinite(extMs)) b2cEnd = extMs;
      }
      if (rows?.length && b2cEnd && b2cEnd > Date.now()) {
        const grantUserId = rows[0].metadata?.user_id || null;
        return new Response(JSON.stringify({ active: true, kind: "pass", pass: rows[0].pass, passEnd: b2cEnd, status: "paid", user_id: grantUserId }), { headers: h });
      }
      // ── Source de verite SERVEUR pour les acces Pro/B2B ──────────────────
      // grant durable `b2b_pro` NON expire rattache a CET email :
      //   - customer_id = email pour les paiements (grantB2B) ;
      //   - metadata.email = email pour les abonnements (heritee de Mollie).
      // La ligne retournee est REVALIDEE en code (type, email reellement le
      // sien, expiration future) : la reponse ne fabrique jamais un droit.
      const proLookup = (col, addr) => supa(env, "payment_grants", "GET", null, `?select=type,plan,customer_id,expires_at,payment_id,metadata&type=eq.b2b_pro&${col}=eq.${encodeURIComponent(addr)}&expires_at=gt.now()&order=expires_at.desc&limit=5`);
      const proRows = [];
      for (const addr of (rawEmail && rawEmail !== email ? [email, rawEmail] : [email])) {
        proRows.push(...(await proLookup("customer_id", addr) || []));
        proRows.push(...(await proLookup("metadata->>email", addr) || []));
      }
      const proRow = proRows.find((r) => String(r.type || "") === "b2b_pro"
        && Date.parse(String(r.expires_at || "")) > Date.now()
        && (String(r.customer_id || "").trim().toLowerCase() === email
          || String((r.metadata && r.metadata.email) || "").trim().toLowerCase() === email));
      if (proRow) {
        return new Response(JSON.stringify({ active: true, kind: "b2b_pro", plan: proRow.plan || null, passEnd: Date.parse(proRow.expires_at), status: "paid" }), { headers: h });
      }
      return new Response(JSON.stringify({ active: false, reason: "no_pass_grant" }), { headers: h });
    }
    if (action === "auth_google") {
      if (!env.GOOGLE_CLIENT_ID) return new Response(JSON.stringify({ error: "google_not_configured" }), { status: 501, headers: h });
      const credential = String(body.credential || "");
      if (!credential || credential.length > 8192) return new Response(JSON.stringify({ error: "invalid_credential" }), { status: 400, headers: h });
      const g = await verifyGoogleIdToken(env, credential);
      if (!g) return new Response(JSON.stringify({ error: "google_auth_invalid" }), { status: 401, headers: h });
      const user = await userUpsert(env, g.email, "google", g.sub);
      if (!user) return new Response(JSON.stringify({ error: "user_unavailable" }), { status: 503, headers: h });
      const token = await authSign(env, { uid: user.id, email: g.email, type: "sg_session", exp: Math.floor(Date.now() / 1e3) + 90 * 86400 });
      const ent = await userEntitlements(env, user.id, g.email);
      return new Response(JSON.stringify({ ok: true, user_id: user.id, email: g.email, name: g.name, provider: "google", token, ...ent }), { headers: h });
    }
    if (action === "auth_email") {
      const email = String(body.email || "").toLowerCase().trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return new Response(JSON.stringify({ error: "invalid_email" }), { status: 400, headers: h });
      const user = await userUpsert(env, email, "email", null);
      const ent = await userEntitlements(env, user?.id || null, email);
      return new Response(JSON.stringify({ ok: true, user_id: user?.id || null, email, provider: "email", ...ent }), { headers: h });
    }
    if (action === "auth_session") {
      const payload = await authVerify(env, String(body.token || ""));
      if (!payload) return new Response(JSON.stringify({ ok: false, error: "invalid_session" }), { status: 401, headers: h });
      const users = await supaQ(env, "sg_users", "GET", null, `?id=eq.${payload.uid}&select=id,email&limit=1`);
      const email = users?.[0]?.email || String(payload.email || "");
      const ent = await userEntitlements(env, String(payload.uid), email || null);
      return new Response(JSON.stringify({ ok: true, user_id: payload.uid, email, ...ent }), { headers: h });
    }
    if (action === "applepay_session" || action === "applepay_merchant_session") {
      const validationUrl = body.validationUrl || body.validationURL;
      if (!validationUrl) throw new Error("validationUrl requis");
      if (!/^https:\/\/(apple|cdn-apple|guzzoni).*\.apple\.com\//i.test(validationUrl)) throw new Error("validationUrl doit provenir d'apple.com");
      const session = await mollieReq("POST", "v2/wallets/applepay/sessions", apiKey, { validationUrl, domain: body.domain || host });
      return new Response(JSON.stringify(session), { headers: h });
    }
    if (action === "claim_referral_credit") {
      const code = String(body.code || "");
      if (!/^REF-[A-Z0-9]{6}$/.test(code)) return new Response(JSON.stringify({ error: "Code de parrainage invalide" }), { status: 400, headers: h });
      return new Response(JSON.stringify({ days: 0, code, enabled: false }), { headers: h });
    }
    return new Response(JSON.stringify({ error: "action_inconnue" }), { status: 400, headers: h });
  } catch (e) {
    // Un refus de PRIX est une erreur CLIENT (400), pas une panne serveur :
    // un 500 ferait croire à un incident et déclencherait des reprises.
    const msg = String(e?.message || "payment_processing_error").slice(0, 120);
    const status = /Prix invalide/.test(msg) ? 400 : 500;
    console.log(`[sg] mollie ${action} error status=${status} mollie=${e?.status || "-"} code=${e?.mollieCode || "-"} msg=${msg.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[redacted-email]")}`);
    return new Response(JSON.stringify({ error: msg }), { status, headers: h });
  }
}
__name(handleMollie, "handleMollie");
// ─────────────────────────────────────────────────────────────────────────────
// P0.118 §6/§7 — Webhook Mollie : adapters, validation autoritative et
// fulfillment durable (grant durable VERIFIE avant tout marqueur KV).
//
// DEUX generations de webhook coexistent chez Mollie :
//   CLASSIQUE : POST application/x-www-form-urlencoded, corps
//               "id=tr_xxx&event=payment.paid". L'identifiant de l'evenement
//               EST l'identifiant de l'entite. (La version live faisait
//               JSON.parse() sur ce corps : le webhook Classique levait une
//               exception et le paiement n'etait jamais honore.)
//   NEXT-GEN  : POST application/json, corps
//               { "resource": "payment", "id": "event_xxx",
//                 "type": "payment.paid", "entityId": "tr_xxx" }.
//               `id` est l'IDENTIFIANT D'EVENEMENT, `entityId` l'identifiant
//               de l'ENTITE. Confondre les deux marque un evenement comme
//               traite alors que l'entite n'a pas ete honoree.
//
// REGLES non negociables :
//   1. Le statut n'est JAMAIS lu dans le corps du webhook : l'etat de
//      l'entite est recupere depuis l'API Mollie (source autoritative).
//   2. Un evenement inconnu ne cree AUCUN grant et n'est PAS marque comme
//      traite (un rejeu ulterieur ne doit pas etre perdu).
//   3. Le grant durable (RPC / ecriture Supabase) est ecrit ET VERIFIE
//      AVANT tout marqueur KV. Un marqueur pose sans grant durable = argent
//      paye sans droit servi, et plus de rejeu possible.
// ─────────────────────────────────────────────────────────────────────────────
function deriveSnapshotEvent(resource, snapshot) {
  if (resource === "refund") {
    const status = String(snapshot?.status || "").trim();
    return status ? `refund.${status}` : "";
  }
  if (resource === "chargeback") {
    return snapshot?.reversedAt ? "chargeback.reversed" : "chargeback.received";
  }
  return "";
}
__name(deriveSnapshotEvent, "deriveSnapshotEvent");
function parseMollieWebhook(request, raw) {
  const contentType = String(request.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(raw);
    const id = String(params.get("id") || "").trim();
    const event = String(params.get("event") || params.get("type") || "").trim();
    const resource = event.startsWith("subscription.") ? "subscription" : "payment";
    return {
      generation: "classic",
      eventId: id,
      entityId: id,
      // Format Classique : le corps ne contient que l'identifiant du
      // paiement. Un remboursement/chargeback est detecte plus tard sur
      // l'etat AUTORITATIF du paiement (amountRefunded / amountChargedBack).
      paymentId: resource === "payment" ? id : "",
      resource,
      event,
      type: event,
      malformed: !id
    };
  }
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { generation: "unknown", eventId: "", entityId: "", paymentId: "", resource: "", event: "", type: "", malformed: true };
  }
  const eventId = String(data.id || "").trim();
  let type = String(data.type || "").trim();
  const rawResource = String(data.resource || "").trim();
  let resource = rawResource;
  let entityId = String(data.entityId || data.entity_id || "").trim();
  let paymentId = String(data.paymentId || data.payment_id || "").trim();
  const embedded = data._embedded && typeof data._embedded === "object" && data._embedded.entity && typeof data._embedded.entity === "object"
    ? data._embedded.entity
    : null;

  // Enveloppe Next-gen : { resource:"event", id:"event_...", type,
  // entityId, _embedded.entity }. L'entite embarquee porte le vrai
  // identifiant et, pour un remboursement/chargeback, le paymentId.
  if (resource === "event") {
    const prefix = type.split(".")[0];
    resource = ["payment", "subscription", "refund", "chargeback"].includes(prefix)
      ? prefix
      : String(embedded?.resource || "").trim();
    if (!entityId && embedded?.id) entityId = String(embedded.id).trim();
    if (!paymentId && embedded?.paymentId) paymentId = String(embedded.paymentId).trim();
  } else if (resource === "refund" || resource === "chargeback") {
    // Snapshot direct (webhook d'entite Refunds/Chargebacks API) : le corps
    // EST l'entite, sans champ `type`. On derive l'evenement du statut.
    if (!entityId) entityId = eventId;
    if (!type) type = deriveSnapshotEvent(resource, data);
  } else if (!resource) {
    const prefix = type.split(".")[0];
    if (["payment", "subscription", "refund", "chargeback"].includes(prefix)) resource = prefix;
  }

  // Un identifiant d'evenement ("event_xxx") n'est JAMAIS un identifiant
  // d'entite ("tr_xxx" / "sub_xxx") : on ne confond pas les deux.
  if (!entityId && /^(tr|sub|re|chb)_/.test(eventId)) entityId = eventId;
  if (!paymentId && resource === "payment") paymentId = entityId;

  const isNegativeResource = resource === "refund" || resource === "chargeback";
  return {
    generation: "nextgen",
    eventId,
    entityId,
    paymentId,
    resource,
    event: type,
    type,
    malformed: isNegativeResource ? !eventId || !paymentId : !eventId || !type || !entityId
  };
}
__name(parseMollieWebhook, "parseMollieWebhook");
function classifyPayment(metadata) {
  // La classification vient EXCLUSIVEMENT de `offer_kind`, écrit par le
  // SERVEUR à la création du paiement. Avant, elle dérivait de
  // `metadata.source` / `metadata.plan` — deux champs choisis par le client :
  // `source:"b2b_annual"` + `plan:"brief_monthly"` + 29 € suffisaient à
  // obtenir 365 JOURS d'accès B2B (l'offre annuelle approuvée coûte 690 €).
  const kind = String(metadata?.offer_kind || "");
  if (kind === "b2b_annual") return "b2b_annual";
  if (kind === "b2b_first") return "b2b_first";
  if (kind === "b2b_subscription") return "b2b_subscription_only";
  if (kind === "b2b_onboarding") return "b2b_onboarding";
  if (kind === "b2c_subscription" || kind === "b2c_pass") return "b2c";
  // Paiement créé AVANT le correctif : aucun `offer_kind`. La source ne
  // sélectionne plus AUCUN chemin de livraison B2B « annuel » ou « premier »
  // sur la seule foi d'un champ client. On conserve les canaux historiques
  // pour ne pas laisser de l'argent DÉJÀ encaissé sans accès livré, mais le
  // droit reste dérivé du CATALOGUE du plan (durée) et le MONTANT reste
  // validé contre ce même plan : un `offer_kind`/`source` « annuel » sur un
  // plan MENSUEL est refusé (cf. `offer_kind_plan_mismatch`).
  // Un pass B2C LÉGITIME reste B2C : une source forgée ne doit pas priver
  // l'acheteur de l'accès qu'il a payé (ni le transformer en 365 jours).
  const pass = String(metadata?.pass || "");
  if (pass && Object.prototype.hasOwnProperty.call(FULFILL_PRICES, pass)) return "b2c";
  const source = String(metadata?.source || "");
  if (source === "b2b_annual" || source === "b2b_espace_annual") return "b2b_annual";
  if (source === "b2b_first" || source === "b2b_espace_monthly") return "b2b_first";
  if (source === "b2b_subscription") return "b2b_onboarding";
  if (source === "b2b_monthly" || source === "b2b_concierge") return "b2b_subscription_only";
  // Compatibilité des paiements Pro DÉJÀ encaissés : create_subscription écrivait
  // `plan` ET `pass` = planKey (pro_monthly…), sans `source`. `plan` vient du
  // CATALOGUE serveur et le montant est revalidé contre ce même plan dans la
  // branche B2B. Placé APRÈS les sources historiques : un paiement d'onboarding
  // (`source: b2b_subscription`) garde sa classe. Un pass B2C légitime a déjà
  // été retourné ci-dessus : il reste B2C.
  const planKey = String(metadata?.plan || "");
  if (Object.prototype.hasOwnProperty.call(B2B_PLANS, planKey)) {
    return B2B_PLANS[planKey].interval ? "b2b_first" : "b2b_annual";
  }
  return "b2c";
}
__name(classifyPayment, "classifyPayment");
function validateMollieAmount(payment, pass) {
  const currency = String(payment?.amount?.currency || "").toUpperCase();
  const cents = Math.round(Number.parseFloat(payment?.amount?.value || "") * 100);
  if (!Number.isFinite(cents) || cents <= 0) return { ok: false, reason: "amount_invalid" };
  const expected = FULFILL_PRICES[pass];
  if (!expected) return { ok: false, reason: "unknown_sku" };
  const base = expected[currency];
  if (base == null) {
    const upper = currency === "USD" && pass !== "trip7" ? 5750 : 5000;
    if (cents <= 50 || cents >= upper) return { ok: false, reason: "amount_out_of_range" };
    return { ok: true, currency, cents };
  }
  const acceptable = [Math.round(base * 100)];
  // Montant de l'ANCIENNE offre : accepté UNIQUEMENT pour un paiement déjà
  // encaissé avant la coupure du 2026-11-09 (date de création vérifiable).
  // Sans cette fenêtre, les ventes payées à l'ancien tarif ne seraient jamais
  // livrées (argent encaissé, accès jamais délivré). Un paiement NOUVEL au
  // tarif ancien reste refusé.
  const historical = HISTORICAL_PASS_PRICES[pass] || {};
  if (Object.prototype.hasOwnProperty.call(historical, currency)) {
    const createdRaw = payment?.createdAt;
    const created = typeof createdRaw === "number" ? createdRaw : Date.parse(String(createdRaw || ""));
    if (Number.isFinite(created) && created < Date.parse(OFFER_CUTOFF_DATE)) {
      for (const n of historical[currency]) acceptable.push(Math.round(n * 100));
    }
  }
  if (!acceptable.some((n) => Math.abs(cents - n) <= 2)) return { ok: false, reason: "amount_mismatch" };
  return { ok: true, currency, cents };
}
__name(validateMollieAmount, "validateMollieAmount");
function validateB2BAmount(payment, planKey) {
  const currency = String(payment?.amount?.currency || "").toUpperCase();
  const cents = Math.round(Number.parseFloat(payment?.amount?.value || "") * 100);
  if (!Number.isFinite(cents) || cents <= 0) return { ok: false, reason: "amount_invalid" };
  if (!["EUR", "USD"].includes(currency)) return { ok: false, reason: "currency_invalid" };
  const plan = B2B_PLANS[planKey];
  if (!plan) return { ok: false, reason: "unknown_plan" };
  if (String(plan.currency).toUpperCase() !== currency) return { ok: false, reason: "currency_mismatch" };
  const base = Math.round(plan.amount * 100);
  // 1x (periode) .. 12x (prepaiement annuel) : jamais un montant arbitraire.
  const multiples = [];
  for (let i = 1; i <= 12; i++) multiples.push(base * i);
  if (!multiples.some((n) => Math.abs(cents - n) <= 2)) return { ok: false, reason: "amount_mismatch" };
  return { ok: true, currency, cents };
}
__name(validateB2BAmount, "validateB2BAmount");
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
async function handleB2BLead(request, env) {
  const headers = { ...cors(request), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  if (request.method !== "POST") return new Response(JSON.stringify({ ok: false, error: "method_not_allowed" }), { status: 405, headers });
  let body = {};
  try { body = await request.json(); } catch (_) {
    return new Response(JSON.stringify({ ok: false, error: "invalid_json" }), { status: 400, headers });
  }
  const email = String(body.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return new Response(JSON.stringify({ ok: false, error: "invalid_email" }), { status: 400, headers });
  const host = requestHost(request);
  const region = String(body.region || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32) || host;
  const organization = String(body.organization || "").replace(/[<>]/g, "").trim().slice(0, 120);
  const row = { email, domain: host, region, status: "new" };
  if (organization) row.organization = organization;
  let saved = await supa(env, "b2b_leads", "POST", row);
  if (saved == null && organization) {
    delete row.organization;
    saved = await supa(env, "b2b_leads", "POST", row);
  }
  if (saved == null) return new Response(JSON.stringify({ ok: false, error: "not_stored" }), { status: 503, headers });
  return new Response(JSON.stringify({ ok: true, stored: "b2b_leads" }), { headers });
}
__name(handleB2BLead, "handleB2BLead");
const STRIPE_LIVE_LINKS = {
  trip7_eur: { url: "https://buy.stripe.com/8x2dR95oa5S1awpbfiebu00", amount: 799, currency: "eur", kind: "b2c", pass: "trip7", days: 7 },
  trip7_usd: { url: "https://buy.stripe.com/28EcN5bMyfsB5c53MQebu01", amount: 899, currency: "usd", kind: "b2c", pass: "trip7", days: 7 },
  p30_eur: { url: "https://buy.stripe.com/8x200jg2O6W56g997aebu02", amount: 1499, currency: "eur", kind: "b2c", pass: "p30", days: 30 },
  p30_usd: { url: "https://buy.stripe.com/9B69ATbMycgpeMFabeebu03", amount: 1699, currency: "usd", kind: "b2c", pass: "p30", days: 30 },
  season_eur: { url: "https://buy.stripe.com/4gMcN55oagwF4816Z2ebu04", amount: 2499, currency: "eur", kind: "b2c", pass: "season", days: 210 },
  season_usd: { url: "https://buy.stripe.com/4gM28r8AmfsB481eruebu05", amount: 2799, currency: "usd", kind: "b2c", pass: "season", days: 210 },
  pro_monthly_eur: { url: "https://buy.stripe.com/4gM28rcQCeox7kd6Z2ebu06", amount: 7900, currency: "eur", kind: "b2b", plan: "pro_monthly", days: 30 },
  pro_monthly_usd: { url: "https://buy.stripe.com/cNi4gzdUGbcl1ZTcjmebu07", amount: 8900, currency: "usd", kind: "b2b", plan: "pro_monthly_usd", days: 30 },
  pro_annual_eur: { url: "https://buy.stripe.com/cNifZhcQC1BL1ZTbfiebu08", amount: 69000, currency: "eur", kind: "b2b", plan: "pro_annual", days: 365 },
  pro_annual_usd: { url: "https://buy.stripe.com/cNi8wP4k6gwF33X4QUebu09", amount: 79000, currency: "usd", kind: "b2b", plan: "pro_annual_usd", days: 365 }
};
function stripeSpec(pass, currency) {
  const raw = String(pass || "");
  if (STRIPE_LIVE_LINKS[raw]) return STRIPE_LIVE_LINKS[raw];
  const key = raw + "_" + (String(currency || "").toUpperCase() === "USD" ? "usd" : "eur");
  return STRIPE_LIVE_LINKS[key] || null;
}
__name(stripeSpec, "stripeSpec");
function stripePriceKey(metadata, amount, currency) {
  const meta = metadata && typeof metadata === "object" ? metadata : {};
  const fromMeta = typeof meta.price_key === "string" ? meta.price_key : "";
  const cur = String(currency || "").toLowerCase();
  const cents = Number(amount);
  let fromAmount = "";
  for (const [key, row] of Object.entries(STRIPE_LIVE_LINKS)) {
    if (row.amount === cents && row.currency === cur) fromAmount = key;
  }
  if (fromMeta && !STRIPE_LIVE_LINKS[fromMeta]) return { error: "unknown_price_key" };
  if (fromMeta && fromAmount && fromMeta !== fromAmount) return { error: "price_key_mismatch" };
  const priceKey = fromMeta || fromAmount;
  if (!priceKey) return { error: "unknown_amount" };
  return { priceKey, spec: STRIPE_LIVE_LINKS[priceKey] };
}
__name(stripePriceKey, "stripePriceKey");
async function stripeLinkCheckout(env, opts) {
  const spec = stripeSpec(opts.pass, opts.currency);
  if (!spec) return null;
  const orderId = crypto.randomUUID();
  const url = new URL(spec.url);
  url.searchParams.set("client_reference_id", orderId);
  if (opts.email && String(opts.email).includes("@")) url.searchParams.set("prefilled_email", String(opts.email).trim());
  try {
    await kv(env).put("stripe_order_" + orderId, JSON.stringify({ state: "pending", email: opts.email || "", currency: spec.currency }), { expirationTtl: 14 * 86400 });
  } catch (_) {}
  return { checkoutUrl: url.toString(), provider: "stripe_link", orderId, amount: { value: (spec.amount / 100).toFixed(2), currency: spec.currency.toUpperCase() }, pass: spec.pass || spec.plan, days: spec.days };
}
__name(stripeLinkCheckout, "stripeLinkCheckout");
async function stripeSignatureOk(payload, header, secret) {
  const items = String(header || "").split(",");
  let t = "";
  const v1 = [];
  for (const item of items) {
    const i = item.indexOf("=");
    if (i < 0) continue;
    const k = item.slice(0, i).trim();
    const v = item.slice(i + 1).trim();
    if (k === "t") t = v;
    if (k === "v1") v1.push(v);
  }
  if (!t || !v1.length || !secret) return false;
  const age = Math.abs(Date.now() / 1000 - Number(t));
  if (!Number.isFinite(age) || age > 300) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(t + "." + payload));
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return v1.some((sig) => sig.length === hex.length && sig === hex);
}
__name(stripeSignatureOk, "stripeSignatureOk");
function stripeCorrelation(obj, eventId) {
  const ref = obj && (obj.client_reference_id || obj.id);
  return String(ref || eventId || "").slice(0, 80);
}
__name(stripeCorrelation, "stripeCorrelation");
function stripeTrack(env, name, fields) {
  const params = {
    livemode: fields.livemode === true,
    correlation_id: String(fields.correlation_id || "").slice(0, 80),
    price_key: fields.price_key || null,
    reason: fields.reason || null,
    // Hostname attesté serveur (requête réelle) : distingue le pricing_view
    // /pro/ (ici, island=stripe) du pricing_view modale app (hostname+sid
    // côté front) et permet d'exclure le staging en lecture (2026-12-19).
    hostname: fields.hostname || null
  };
  return supa(env, "analytics_events", "POST", { event: name, params, island: "stripe" }).catch(() => {});
}
__name(stripeTrack, "stripeTrack");
const STRIPE_CLIENT_EVENTS = new Set(["pricing_view", "CTA_click", "checkout_started"]);
async function handleStripeTrack(request, env) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  let data = {};
  try { data = await request.json(); } catch (_) { data = {}; }
  const event = String(data.event || "");
  if (!STRIPE_CLIENT_EVENTS.has(event)) return new Response(null, { status: 204 });
  const correlation = String(data.correlation_id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
  const priceKey = typeof data.price_key === "string" ? data.price_key.slice(0, 40) : null;
  let hostname = null;
  try { hostname = new URL(request.url).hostname.toLowerCase(); } catch (_) {}
  await stripeTrack(env, event, { livemode: data.livemode === true, correlation_id: correlation, price_key: priceKey, hostname });
  return new Response(null, { status: 204 });
}
__name(handleStripeTrack, "handleStripeTrack");
function stripeMeta(obj) {
  if (!obj || typeof obj !== "object") return {};
  if (obj.metadata && Object.keys(obj.metadata).length) return obj.metadata;
  const parent = obj.parent && obj.parent.subscription_details && obj.parent.subscription_details.metadata;
  if (parent && Object.keys(parent).length) return parent;
  const lines = obj.lines && Array.isArray(obj.lines.data) ? obj.lines.data : [];
  for (const line of lines) {
    if (line && line.metadata && Object.keys(line.metadata).length) return line.metadata;
  }
  return {};
}
__name(stripeMeta, "stripeMeta");
function stripeMoney(obj) {
  const item = obj.items && Array.isArray(obj.items.data) ? obj.items.data[0] : null;
  const price = item && (item.price || item.plan);
  const amount = obj.amount_total != null ? obj.amount_total : obj.amount_paid != null ? obj.amount_paid : obj.plan && obj.plan.amount != null ? obj.plan.amount : price && price.unit_amount != null ? price.unit_amount : null;
  const currency = obj.currency || (obj.plan && obj.plan.currency) || (price && price.currency) || "";
  return { amount, currency };
}
__name(stripeMoney, "stripeMoney");
function stripeEmail(obj) {
  return String(
    obj.customer_details && obj.customer_details.email
    || obj.customer_email
    || (obj.metadata && obj.metadata.email)
    || ""
  ).trim().toLowerCase();
}
__name(stripeEmail, "stripeEmail");
async function stripeEndAccess(env, grantId) {
  const id = String(grantId || "");
  if (!id) return false;
  await revokeB2CAccess(env, id, "stripe_end");
  await supaExec(env, "payment_grants", "PATCH", { expires_at: new Date().toISOString() }, "?subscription_id=eq." + encodeURIComponent(id) + "&type=eq.b2b_pro");
  const prev = await kv(env).get("stripe_session_" + id);
  let rec = { state: "ended", accessUrl: null, livemode: true };
  try { if (prev) rec = Object.assign(JSON.parse(prev), { state: "ended", accessUrl: null }); } catch (_) {}
  await kv(env).put("stripe_session_" + id, JSON.stringify(rec), { expirationTtl: 400 * 86400 });
  return true;
}
__name(stripeEndAccess, "stripeEndAccess");
function stripeLiveSecret(env) {
  const key = String(env && env.STRIPE_SECRET_KEY || "");
  return /^sk_live_|^rk_live_/.test(key) ? key : "";
}
__name(stripeLiveSecret, "stripeLiveSecret");
async function stripePortalUrl(env, customerId, returnUrl) {
  const key = stripeLiveSecret(env);
  const customer = String(customerId || "");
  if (!key || !customer.startsWith("cus_")) return null;
  const body = new URLSearchParams({ customer, return_url: returnUrl });
  const response = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  return data && typeof data.url === "string" && data.url.startsWith("https://") ? data.url : null;
}
__name(stripePortalUrl, "stripePortalUrl");
function proWidgetSnippet(host, token) {
  const src = "https://" + host + "/widget/embed/?k=" + encodeURIComponent(token);
  return '<iframe src="' + src + '" width="100%" height="168" style="border:0;width:100%" title="Sargasses"></iframe>';
}
__name(proWidgetSnippet, "proWidgetSnippet");
async function sendStripeProEmail(env, options) {
  const opts = options || {};
  const email = String(opts.email || "").trim();
  const token = String(opts.token || "");
  const grantId = String(opts.grantId || "").trim();
  if (!email || !token || !grantId) return { sent: false, reason: "missing_email_or_token" };
  if (!env.RESEND_API_KEY) return { sent: false, reason: "resend_key_missing" };
  const markerKey = "stripe_pro_mail_" + grantId;
  if (await kv(env).get(markerKey)) return { sent: false, reason: "already_delivered" };
  const host = String(opts.host || ALLOWED_HOSTS[0]).toLowerCase().replace(/^www\./, "");
  const lang = host.includes("miami") || host.includes("puntacana") ? "en" : host.includes("cancun") || host.includes("tulum") ? "es" : "fr";
  const accessUrl = "https://" + host + "/pro/espace/?k=" + encodeURIComponent(token);
  const snippet = proWidgetSnippet(host, token);
  let portal = null;
  try { portal = await stripePortalUrl(env, opts.customerId, "https://" + host + "/pro/pricing/"); } catch (_) { portal = null; }
  const subject = lang === "en" ? "Sargassum Pro — your access" : lang === "es" ? "Sargassum Pro — tu acceso" : "Sargasses Pro — votre accès";
  const lead = lang === "en" ? "Your Pro payment is confirmed. This email is the access." : lang === "es" ? "Tu pago Pro está confirmado. Este correo es el acceso." : "Votre paiement Pro est confirmé. Cet e-mail est l'accès.";
  const open = lang === "en" ? "Open Pro access" : lang === "es" ? "Abrir el acceso Pro" : "Ouvrir l'accès Pro";
  const widgetLabel = lang === "en" ? "Paste this widget code on the hotel website:" : lang === "es" ? "Pega este código del widget en el sitio del hotel:" : "Collez ce code du widget sur le site de l'hôtel :";
  const manage = portal
    ? (lang === "en" ? "Manage or cancel the subscription: " : lang === "es" ? "Gestiona o cancela la suscripción: " : "Gérer ou résilier l'abonnement : ")
    : (lang === "en" ? "To manage or cancel, reply to this email. Support is by email only." : lang === "es" ? "Para gestionar o cancelar, responde a este correo. El soporte es solo por correo." : "Pour gérer ou résilier, répondez à cet e-mail. Le support se fait uniquement par e-mail.");
  const portalHtml = portal ? `<p>${manage}<a href="${portal}">${portal}</a></p>` : `<p>${manage}</p>`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#1a1408;line-height:1.5"><p>${lead}</p><p><a href="${accessUrl}">${open}</a></p><p>${widgetLabel}</p><pre style="white-space:pre-wrap;background:#f6f1e6;padding:12px;border-radius:8px">${snippet.replace(/</g, "&lt;")}</pre>${portalHtml}</div>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: transactionalFrom("Sargasses Pro"), to: [email], subject, html, reply_to: TRANSACTIONAL_REPLY_TO })
  });
  if (!response.ok) throw new Error("resend_http_" + response.status);
  await kv(env).put(markerKey, "sent", { expirationTtl: 400 * 86400 });
  return { sent: true, portal: !!portal };
}
__name(sendStripeProEmail, "sendStripeProEmail");
async function stripeGrantPaid(env, request, obj, priceKey, spec, livemode) {
  const email = stripeEmail(obj);
  if (!EMAIL_RE.test(email)) return { granted: false, reason: "missing_email" };
  const grantId = String(obj.id || "");
  if (!grantId) return { granted: false, reason: "missing_id" };
  let accessUrl = null;
  if (spec.kind === "b2c") {
    await grantB2C(env, grantId, spec.pass, email, { price_key: priceKey, brand: "sargasses", provider: "stripe_link", livemode }, spec.currency.toUpperCase());
  } else {
    const granted = await grantB2B(env, String(obj.customer || email), spec.plan, grantId, spec.days, { metadata: { price_key: priceKey, brand: "sargasses", email, livemode } });
    if (granted && granted.token) {
      const host = requestHost(request);
      accessUrl = "https://" + host + "/pro/espace/?k=" + encodeURIComponent(granted.token);
      await sendStripeProEmail(env, { email, token: granted.token, grantId, host, customerId: obj.customer, planKey: spec.plan });
    }
  }
  const record = { state: "paid", livemode: livemode === true, pass: spec.pass || null, plan: spec.plan || null, days: spec.days, accessUrl, price_key: priceKey };
  const keys = ["stripe_session_" + grantId];
  if (obj.client_reference_id) keys.push("stripe_order_" + String(obj.client_reference_id).slice(0, 200));
  for (const key of keys) await kv(env).put(key, JSON.stringify(record), { expirationTtl: 400 * 86400 });
  if (typeof obj.payment_intent === "string" && obj.payment_intent) await kv(env).put("stripe_pi_" + obj.payment_intent, grantId, { expirationTtl: 400 * 86400 });
  if (typeof obj.subscription === "string" && obj.subscription) await kv(env).put("stripe_sub_" + obj.subscription, grantId, { expirationTtl: 400 * 86400 });
  return { granted: true, price_key: priceKey };
}
__name(stripeGrantPaid, "stripeGrantPaid");
async function handleStripeStatus(request, env) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers });
  const id = new URL(request.url).searchParams.get("session_id") || "";
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return new Response(JSON.stringify({ error: "invalid_session" }), { status: 400, headers });
  const raw = await kv(env).get("stripe_session_" + id);
  if (!raw) return new Response(JSON.stringify({ state: "pending" }), { headers });
  let rec = {};
  try { rec = JSON.parse(raw); } catch (_) { rec = {}; }
  if (rec.state === "ended") return new Response(JSON.stringify({ state: "ended", livemode: rec.livemode === true }), { headers });
  if (rec.state !== "paid" || rec.livemode !== true) return new Response(JSON.stringify({ state: "pending", livemode: rec.livemode === true }), { headers });
  return new Response(JSON.stringify({ state: "paid", livemode: true, pass: rec.pass || null, plan: rec.plan || null, days: rec.days || null, accessUrl: rec.accessUrl || null }), { headers });
}
__name(handleStripeStatus, "handleStripeStatus");
async function handleStripeWebhook(request, env) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (request.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers });
  const payload = await request.text();
  const sig = request.headers.get("Stripe-Signature") || request.headers.get("stripe-signature") || "";
  if (!sig) return new Response(JSON.stringify({ error: "missing_signature" }), { status: 400, headers });
  const secret = String(env.STRIPE_WEBHOOK_SECRET || "");
  if (!secret || !await stripeSignatureOk(payload, sig, secret)) {
    return new Response(JSON.stringify({ error: "invalid_signature" }), { status: 400, headers });
  }
  let event;
  try { event = JSON.parse(payload); } catch (_) {
    return new Response(JSON.stringify({ error: "invalid_json" }), { status: 400, headers });
  }
  const eventId = String(event.id || "");
  if (eventId && await kv(env).get("stripe_evt_" + eventId)) {
    return new Response(JSON.stringify({ ok: true, duplicate: true }), { headers });
  }
  const obj = event.data && event.data.object || {};
  const type = String(event.type || "");
  const livemode = event.livemode === true;
  const correlation = stripeCorrelation(obj, eventId);
  const finish = async (body, status) => {
    if (eventId && status < 500) await kv(env).put("stripe_evt_" + eventId, JSON.stringify({ livemode, type }), { expirationTtl: 30 * 86400 });
    return new Response(JSON.stringify(body), { status, headers });
  };
  try {
    if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
      if (!livemode) return finish({ ok: true, granted: false, reason: "not_live", livemode: false }, 200);
      if (String(obj.payment_status || "") !== "paid") {
        await stripeTrack(env, "payment_failed", { livemode, correlation_id: correlation, reason: "not_paid" });
        return finish({ ok: true, granted: false, reason: "not_paid", livemode: true }, 200);
      }
      const resolved = stripePriceKey(obj.metadata, obj.amount_total, obj.currency);
      if (resolved.error) return finish({ ok: false, error: resolved.error, livemode: true }, 400);
      await stripeTrack(env, "payment_success", { livemode, correlation_id: correlation, price_key: resolved.priceKey });
      const granted = await stripeGrantPaid(env, request, obj, resolved.priceKey, resolved.spec, true);
      if (granted.granted) await stripeTrack(env, "entitlement_granted", { livemode: true, correlation_id: correlation, price_key: resolved.priceKey });
      return finish({ ok: true, granted: granted.granted === true, reason: granted.reason || null, livemode: true }, 200);
    }
    if (type === "checkout.session.async_payment_failed" || type === "invoice.payment_failed") {
      await stripeTrack(env, "payment_failed", { livemode, correlation_id: correlation, reason: type });
      return finish({ ok: true, granted: false, reason: "payment_failed", livemode }, 200);
    }
    if (type === "invoice.paid") {
      const invoicePaid = obj.status === "paid" || obj.paid === true;
      if (!livemode || !invoicePaid) {
        return finish({ ok: true, granted: false, reason: livemode ? "not_paid" : "not_live", livemode }, 200);
      }
      const money = stripeMoney(obj);
      const resolved = stripePriceKey(stripeMeta(obj), money.amount, money.currency);
      if (resolved.error) return finish({ ok: true, granted: false, reason: resolved.error, livemode: true }, 200);
      await stripeTrack(env, "payment_success", { livemode: true, correlation_id: correlation, price_key: resolved.priceKey });
      const granted = await stripeGrantPaid(env, request, obj, resolved.priceKey, resolved.spec, true);
      if (granted.granted) await stripeTrack(env, "entitlement_granted", { livemode: true, correlation_id: correlation, price_key: resolved.priceKey });
      return finish({ ok: true, granted: granted.granted === true, reason: granted.reason || null, livemode: true }, 200);
    }
    if (type === "customer.subscription.updated") {
      const status = String(obj.status || "");
      const money = stripeMoney(obj);
      const resolved = stripePriceKey(stripeMeta(obj), money.amount, money.currency);
      if (livemode && (status === "active" || status === "trialing") && !resolved.error) {
        const granted = await stripeGrantPaid(env, request, obj, resolved.priceKey, resolved.spec, true);
        if (granted.granted) await stripeTrack(env, "entitlement_granted", { livemode: true, correlation_id: correlation, price_key: resolved.priceKey });
        return finish({ ok: true, granted: granted.granted === true, status, livemode: true }, 200);
      }
      if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") {
        const mapped = await kv(env).get("stripe_sub_" + String(obj.id || ""));
        await stripeEndAccess(env, mapped || obj.id);
        await stripeTrack(env, "payment_failed", { livemode, correlation_id: correlation, price_key: resolved.priceKey || null, reason: status });
        return finish({ ok: true, ended: true, livemode }, 200);
      }
      return finish({ ok: true, granted: false, status, livemode }, 200);
    }
    if (type === "customer.subscription.deleted" || type === "charge.refunded" || type === "charge.dispute.created") {
      let grantId = "";
      if (type === "customer.subscription.deleted") grantId = await kv(env).get("stripe_sub_" + String(obj.id || "")) || String(obj.id || "");
      else {
        const pi = typeof obj.payment_intent === "string" ? obj.payment_intent : "";
        grantId = pi ? await kv(env).get("stripe_pi_" + pi) || "" : "";
      }
      if (!grantId) return finish({ ok: true, ended: false, reason: "unknown_payment", livemode }, 200);
      await stripeEndAccess(env, grantId);
      await stripeTrack(env, "refund", { livemode, correlation_id: correlation, reason: type });
      return finish({ ok: true, ended: true, livemode }, 200);
    }
    if (eventId) await kv(env).put("stripe_evt_" + eventId, JSON.stringify({ livemode, type }), { expirationTtl: 30 * 86400 });
    return new Response(JSON.stringify({ ok: true, ignored: true, livemode }), { headers });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e).slice(0, 160) }), { status: 500, headers });
  }
}
__name(handleStripeWebhook, "handleStripeWebhook");
function validatePaymentForFulfillment(payment, metadata) {
  const problems = [];
  const mode = String(payment?.mode || "");
  const status = String(payment?.status || "");
  const kind = classifyPayment(metadata);
  const pass = String(metadata?.pass || "");
  const email = String(metadata?.email || "");
  const currency = String(payment?.amount?.currency || "").toUpperCase();
  const cents = Math.round(Number.parseFloat(payment?.amount?.value || "") * 100);

  if (mode !== "live") problems.push("not_live_mode");
  if (status !== "paid" && status !== "settled") problems.push("not_paid");
  if (!payment?.paidAt) problems.push("missing_paid_at");
  if (!Number.isFinite(cents) || cents <= 0) problems.push("amount_invalid");
  if (!["EUR", "USD"].includes(currency)) problems.push("currency_invalid");

  if (kind === "b2c") {
    // Grille de LIVRAISON (pas de CRÉATION) : un paiement `sos` DÉJÀ encaissé
    // doit pouvoir être livré — encaisser sans livrer serait un trou de
    // confiance. La CRÉATION de `sos` reste interdite (cf. PASS_PRICES).
    if (!pass || !FULFILL_PRICES[pass]) problems.push("invalid_sku");
    else {
      const amt = validateMollieAmount(payment, pass);
      if (!amt.ok) problems.push(amt.reason);
    }
    // P0 (2026-12-31) : email ABSENT = grant quand meme cree (email vide),
    // rattache ensuite sur la page de retour / payment_status. Avant : le
    // webhook repondait awaiting_email sans RIEN accorder — onglet ferme =
    // argent pris, acces jamais livre (paid_no_grant). Email PRESENT mais
    // malforme = rejet (metadonnees forgees possibles).
    if (email && !EMAIL_RE.test(email)) problems.push("invalid_email");
  } else if (kind === "b2b_annual" || kind === "b2b_first") {
    // Le DROIT (durée) est dérivé du CATALOGUE du plan, jamais d'un indicateur
    // choisi par le client. Un `offer_kind` « annuel » sur un plan MENSUEL
    // (29 €) est refusé : c'est exactement le forged-metadata qui offrait
    // 365 jours pour 29 €.
    const planKey = String(metadata?.plan || "");
    const plan = B2B_PLANS[planKey];
    // Un paiement B2B ne porte JAMAIS un SKU de livraison B2C : la
    // contradiction est un signe de metadonnees forgees => refus explicite.
    // Le `pass` historique ecrit par create_subscription valait le PLAN
    // lui-meme (pro_monthly) : ce n'est pas un SKU B2C, et le refuser laissait
    // un paiement encaisse sans droit ni email. Tolerance STRICTE : pass vide,
    // ou pass === plan (forme legacy exacte). Tout autre pass (SKU B2C ou plan
    // different) reste refuse : le contrat B2C n'est jamais affaibli.
    const b2bPass = String(metadata?.pass || "");
    if (b2bPass && (Object.prototype.hasOwnProperty.call(FULFILL_PRICES, b2bPass) || b2bPass !== planKey)) problems.push("b2b_offer_with_pass");
    if (!plan) {
      problems.push("unknown_plan");
    } else {
      const annualPlan = !plan.interval;
      if (annualPlan !== (kind === "b2b_annual")) problems.push("offer_kind_plan_mismatch");
      const amt = validateB2BAmount(payment, planKey);
      if (!amt.ok) problems.push(amt.reason);
    }
    if (!EMAIL_RE.test(email)) problems.push("invalid_email");
  } else if (kind === "b2b_onboarding") {
    if (!EMAIL_RE.test(email)) problems.push("invalid_email");
    const planKey = String(metadata?.plan || "");
    if (!B2B_PLANS[planKey]) problems.push("b2b_offer_not_approved");
    if (!B2B_SUBSCRIPTION_SCHEMA_PLANS.has(planKey)) problems.push("b2b_plan_schema_mismatch");
  } else {
    problems.push("unsupported_source");
  }
  return { kind, ok: problems.length === 0, problems, mode, status, pass, email, currency, cents };
}
__name(validatePaymentForFulfillment, "validatePaymentForFulfillment");
// Un paiement B2C RÉELLEMENT payé peut arriver SANS email : ni la caisse
// Mollie (carte) ni le paywall ne le collectent avant paiement (décision
// fondateur 2026-12-15 : payer d'abord, email ensuite). Ce n'est PAS un
// paiement invalide : la page de retour demande l'email APRÈS confirmation
// serveur, et le grant n'est créé qu'à ce moment-là. Toute AUTRE anomalie
// (montant, mode, pass) reste fail-closed.
function paymentAwaitingEmail(check) {
  const problems = Array.isArray(check?.problems) ? check.problems : [];
  return check?.kind === "b2c" && problems.length === 1 && problems[0] === "invalid_email";
}
__name(paymentAwaitingEmail, "paymentAwaitingEmail");
async function supaExec(env, table, method, body, query = "") {
  // Ecriture Supabase VERIFIEE : le statut HTTP et le corps sont exposes.
  // L'ancien helper `supa` renvoyait `null` sur erreur, ce qui rendait TOUTE
  // ecriture ratsee silencieusement indiscernable d'un succes.
  if (!env.SUPABASE_SERVICE_KEY) return { ok: false, status: 0, data: null, error: "SUPABASE_SERVICE_KEY absent" };
  try {
    const url = `${env.SUPABASE_URL}/rest/v1/${table}${query}`;
    const r = await fetch(url, {
      method,
      headers: {
        "apikey": env.SUPABASE_SERVICE_KEY,
        "Authorization": `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
      },
      body: body !== void 0 ? JSON.stringify(body) : void 0
    });
    const text = await r.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!r.ok) return { ok: false, status: r.status, data, error: `http_${r.status}:${text.slice(0, 160)}` };
    return { ok: true, status: r.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: null, error: String(e?.message || e).slice(0, 160) };
  }
}
__name(supaExec, "supaExec");
async function supaGetChecked(env, table, query) {
  if (!env.SUPABASE_SERVICE_KEY) return { ok: false, status: 0, rows: [], error: "SUPABASE_SERVICE_KEY absent" };
  try {
    const url = `${env.SUPABASE_URL}/rest/v1/${table}${query}`;
    const r = await fetch(url, {
      method: "GET",
      headers: {
        "apikey": env.SUPABASE_SERVICE_KEY,
        "Authorization": `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
      }
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, status: r.status, rows: [], error: `http_${r.status}:${text.slice(0, 160)}` };
    let rows = [];
    try {
      rows = text ? JSON.parse(text) : [];
    } catch {
      rows = [];
    }
    return { ok: true, status: r.status, rows: Array.isArray(rows) ? rows : [] };
  } catch (e) {
    return { ok: false, status: 0, rows: [], error: String(e?.message || e).slice(0, 160) };
  }
}
__name(supaGetChecked, "supaGetChecked");
async function revokeB2CAccess(env, paymentId, reason) {
  // Revocation VERIFIEE du droit B2C :
  //   1. lire les lignes existantes (un echec Supabase doit etre visible) ;
  //   2. expirer UNIQUEMENT les grants b2c_pass de CE paiement ;
  //   3. relire et verifier qu'aucune ligne ne reste active ;
  //   4. supprimer le jeton KV du pass (echec = echec, pas de faux succes) ;
  //   5. poser le marqueur de revocation, distinct du marqueur d'attribution.
  // Les autres paiements et les autres types de grants ne sont jamais touches.
  const pid = String(paymentId || "").trim();
  if (!pid) throw new Error("b2c_revoke_missing_payment_id");
  const nowIso = new Date().toISOString();
  const filter = `?payment_id=eq.${encodeURIComponent(pid)}&type=eq.b2c_pass`;
  const select = "&select=payment_id,type,expires_at";
  const before = await supaGetChecked(env, "payment_grants", `${filter}${select}`);
  if (!before.ok) throw new Error(`b2c_revoke_read_failed:${before.error}`);
  const patched = await supaExec(env, "payment_grants", "PATCH", { expires_at: nowIso }, filter);
  if (!patched.ok) throw new Error(`b2c_revoke_failed:${patched.error}`);
  const after = await supaGetChecked(env, "payment_grants", `${filter}${select}`);
  if (!after.ok) throw new Error(`b2c_revoke_verify_read_failed:${after.error}`);
  const nowMs = Date.now();
  for (const row of after.rows) {
    const exp = Date.parse(String(row.expires_at || ""));
    if (!Number.isFinite(exp) || exp > nowMs + 1e3) throw new Error("b2c_revoke_verify_still_active");
  }
  const del = await kvDeleteChecked(env, `mol_b2c_pass_${pid}`);
  if (!del.ok) throw new Error(`b2c_revoke_kv_failed:${del.error}`);
  const marker = await kvPutChecked(
    env,
    `mollie_rev_${sanitizeMarkerPart(pid)}`,
    JSON.stringify({ at: nowIso, reason: String(reason || "").slice(0, 80) }),
    { expirationTtl: 30 * 86400 }
  );
  if (!marker.ok) throw new Error(`b2c_revoke_marker_failed:${marker.error}`);
  return { ok: true, revokedRows: after.rows.length, previousRows: before.rows.length };
}
__name(revokeB2CAccess, "revokeB2CAccess");
async function verifyNegativeMollieEntity(env, apiKey, parsed) {
  // Un webhook Refunds/Chargebacks est un SNAPSHOT : son statut n'est pas
  // repris tel quel. On relit l'entite chez Mollie avant de revoquer.
  const event = String(parsed.event || "");
  if (parsed.resource === "refund") {
    if (event && event !== "refund.refunded") return { ok: true, revokes: false, reason: event };
    if (!parsed.paymentId || !parsed.entityId) return { ok: true, revokes: false, reason: "refund_identifiers_missing" };
    let refund;
    try {
      refund = await mollieReq("GET", `v2/payments/${parsed.paymentId}/refunds/${parsed.entityId}`, apiKey);
    } catch (e) {
      throw new Error(`refund_verification_failed:${String(e?.message || e).slice(0, 120)}`);
    }
    const status = String(refund?.status || "");
    if (status !== "refunded") return { ok: true, revokes: false, reason: `refund_${status || "unknown"}` };
    return { ok: true, revokes: true, paymentId: String(refund?.paymentId || parsed.paymentId) };
  }
  if (parsed.resource === "chargeback") {
    if (event === "chargeback.reversed") return { ok: true, revokes: false, reason: "chargeback_reversed" };
    if (event && event !== "chargeback.received") return { ok: true, revokes: false, reason: event };
    if (!parsed.paymentId || !parsed.entityId) return { ok: true, revokes: false, reason: "chargeback_identifiers_missing" };
    let chargeback;
    try {
      chargeback = await mollieReq("GET", `v2/payments/${parsed.paymentId}/chargebacks/${parsed.entityId}`, apiKey);
    } catch (e) {
      throw new Error(`chargeback_verification_failed:${String(e?.message || e).slice(0, 120)}`);
    }
    if (chargeback?.reversedAt) return { ok: true, revokes: false, reason: "chargeback_reversed" };
    return { ok: true, revokes: true, paymentId: String(chargeback?.paymentId || parsed.paymentId) };
  }
  return { ok: true, revokes: false, reason: "unsupported_resource" };
}
__name(verifyNegativeMollieEntity, "verifyNegativeMollieEntity");
async function callPaymentGrantRpc(env, args) {
  // P0.118 §7 — le grant B2C passe par la fonction SQL
  // public.sg_upsert_payment_grant(...) : ecriture idempotente et atomique
  // (ON CONFLICT (payment_id) DO NOTHING). Les 7 arguments sont EXACTS
  // (cf. scripts/migrations/001_idempotent_payment_grant.sql).
  // Les colonnes `session_id` / `user_id` N'EXISTENT PAS dans
  // public.payment_grants : le POST direct de la version live echouait
  // silencieusement. Le user_id est conserve dans metadata (jsonb).
  if (!env.SUPABASE_SERVICE_KEY) return { ok: false, status: 0, error: "SUPABASE_SERVICE_KEY absent" };
  try {
    const url = `${env.SUPABASE_URL}/rest/v1/rpc/sg_upsert_payment_grant`;
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "apikey": env.SUPABASE_SERVICE_KEY,
        "Authorization": `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({
        p_payment_id: args.paymentId,
        p_pass: args.pass,
        p_email: args.email,
        p_currency: args.currency,
        p_expires_at: args.expiresAt,
        p_granted_at: args.grantedAt,
        p_metadata: args.metadata
      })
    });
    if (!r.ok) {
      const t = await r.text();
      return { ok: false, status: r.status, error: `rpc_http_${r.status}:${t.slice(0, 160)}` };
    }
    return { ok: true, status: r.status };
  } catch (e) {
    return { ok: false, status: 0, error: String(e?.message || e).slice(0, 160) };
  }
}
__name(callPaymentGrantRpc, "callPaymentGrantRpc");
// ── Récurrence Mollie (Pro mensuel) ─────────────────────────────────────────
// Un abonnement Mollie se crée sur un CLIENT (mandat) : le premier paiement
// doit porter `customerId` + `sequenceType:"first"`, et l'abonnement lui-même
// est créé APRÈS encaissement par maybeCreateFollowupSubscription. Le client
// Mollie est RÉUTILISÉ par email (KV puis liste de l'API) : deux paiements du
// même email ne doivent pas produire deux abonnements (double débit).
// Hash non reversible : les cles d'idempotence ne contiennent JAMAIS l'email.
// SHA-256 tronque a 128 bits : une collision associerait un mauvais client ou
// un mauvais abonnement, donc pas de hash 32 bits.
async function idempotencyHash(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value || "")));
  return Array.from(new Uint8Array(digest)).slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(idempotencyHash, "idempotencyHash");
const MOLLIE_MAX_LIST_PAGES = 40;
function mollieRelativePath(href) {
  const raw = String(href || "").trim();
  if (!raw) return "";
  const u = new URL(raw, "https://api.mollie.com/");
  // Le jeton Bearer ne doit JAMAIS partir vers un autre hote qu'un lien de
  // pagination fourni par Mollie.
  if (u.hostname.toLowerCase() !== "api.mollie.com") throw new Error("mollie_pagination_host_rejected");
  return u.pathname.replace(/^\/+/, "") + u.search;
}
__name(mollieRelativePath, "mollieRelativePath");
// Parcourt TOUTES les pages (boucle sur _links.next) : une limite isolee
// `limit=250` rendait les clients au-dela de la premiere page invisibles, donc
// duplicables. Une pagination incomplete est une ERREUR (jamais un faux vide).
async function mollieListAll(apiKey, firstPath, collection) {
  const items = [];
  const seen = new Set();
  let next = String(firstPath || "");
  let pages = 0;
  while (next) {
    if (seen.has(next)) throw new Error("mollie_pagination_loop");
    seen.add(next);
    if (++pages > MOLLIE_MAX_LIST_PAGES) throw new Error("mollie_pagination_incomplete");
    const page = await mollieReq("GET", next, apiKey);
    const embedded = page && page._embedded && page._embedded[collection];
    if (Array.isArray(embedded)) items.push(...embedded);
    const href = page && page._links && page._links.next ? page._links.next.href : null;
    next = href ? mollieRelativePath(href) : "";
  }
  return items;
}
__name(mollieListAll, "mollieListAll");
// Un POST sans reponse (timeout reseau) est AMBIGU : il a pu aboutir cote
// Mollie. On ne conclut jamais « echec » sur un timeout, on reconcilie.
async function withMollieTimeout(promise, ms) {
  const timeoutMs = Number(ms) > 0 ? Number(ms) : 10000;
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error("mollie_timeout");
      err.ambiguous = true;
      reject(err);
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
__name(withMollieTimeout, "withMollieTimeout");
function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
}
__name(sleepMs, "sleepMs");
async function mollieCustomerForEmail(env, apiKey, email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) throw new Error("customer_email_required");
  const cacheKey = `mol_cust_${normalized}`;
  const cached = await kv(env).get(cacheKey);
  if (cached) return { id: String(cached), cached: true };
  // Lecture COMPLETE et paginee. Si elle echoue, on NE cree PAS de client :
  // une indisponibilite temporaire ne doit pas produire un doublon.
  const customers = await mollieListAll(apiKey, "v2/customers?limit=250", "customers");
  const matches = customers.filter((c) => c && c.id && String(c.email || "").trim().toLowerCase() === normalized);
  let chosen = matches.length ? matches[0] : null;
  if (matches.length > 1) {
    // Plusieurs clients portent le meme email : preferer celui qui a un
    // mandat valide, sinon on repartirait sur un mandat supplementaire.
    for (const candidate of matches.slice(0, 5)) {
      try {
        const mandates = await mollieListAll(apiKey, `v2/customers/${encodeURIComponent(candidate.id)}/mandates?limit=250`, "mandates");
        if (mandates.some((m) => String(m && m.status || "") === "valid")) { chosen = candidate; break; }
      } catch (_) { /* mandats illisibles : premier client conserve */ }
    }
  }
  if (chosen) {
    await kv(env).put(cacheKey, String(chosen.id), { expirationTtl: 400 * 86400 });
    return { id: String(chosen.id), cached: false };
  }
  // Creation idempotente (1 h) : deux requetes concurrentes du meme email
  // n'ouvrent qu'UN client. La cle est un hash, jamais l'email.
  const created = await mollieReq("POST", "v2/customers", apiKey, { email: normalized }, { idempotencyKey: `sg-cust-${await idempotencyHash(normalized)}` });
  if (!created || !created.id) throw new Error("customer_create_failed");
  await kv(env).put(cacheKey, String(created.id), { expirationTtl: 400 * 86400 });
  return { id: String(created.id), cached: false };
}
__name(mollieCustomerForEmail, "mollieCustomerForEmail");
// Expiration DURABLE portée par un jeton d'accès signé (jamais recalculée).
function accessTokenExpiresAt(token) {
  try {
    const payload = JSON.parse(atob(String(token || "").split(".")[0]));
    const exp = Number(payload && payload.exp);
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : 0;
  } catch (_) {
    return 0;
  }
}
__name(accessTokenExpiresAt, "accessTokenExpiresAt");
function findFollowupSubscription(subs, payment, planKey, plan) {
  const planAmount = Number(plan.amount).toFixed(2);
  const planCurrency = String(plan.currency || "EUR").toUpperCase();
  const deadStatuses = ["canceled", "expired", "suspended", "completed"];
  for (const sub of Array.isArray(subs) ? subs : []) {
    if (!sub || !sub.id || deadStatuses.includes(String(sub.status || ""))) continue;
    const meta = sub.metadata && typeof sub.metadata === "object" && !Array.isArray(sub.metadata) ? sub.metadata : {};
    if (String(meta.firstPaymentId || "") === String(payment.id || "")) return sub;
    const amount = sub.amount && sub.amount.value != null ? Number(sub.amount.value).toFixed(2) : "";
    const currency = String((sub.amount && sub.amount.currency) || "").toUpperCase();
    if (String(meta.plan || "") === planKey && amount === planAmount && currency === planCurrency
      && String(sub.interval || meta.interval || "") === String(plan.interval || "")) return sub;
  }
  return null;
}
__name(findFollowupSubscription, "findFollowupSubscription");
// Champs INDISPENSABLES des metadata recopiees sur l'abonnement Mollie.
// Mollie herite ces metadata sur CHAQUE paiement de renouvellement : un
// abonnement sans `email` valide produit des renouvellements refuses en boucle
// (`invalid_email`) ALORS QUE le client est debite. On valide donc AVANT de
// creer l'abonnement, jamais apres.
function followupMetadataProblems(metadata, planKey) {
  const problems = [];
  if (!EMAIL_RE.test(String(metadata?.email || "").trim())) problems.push("invalid_email");
  if (!String(metadata?.customerId || "")) problems.push("missing_customer_id");
  if (!String(metadata?.interval || "")) problems.push("missing_interval");
  const key = String(planKey || metadata?.plan || "");
  if (!B2B_PLANS[key] && !B2C_SUB_PLANS[key]) problems.push("unknown_plan");
  return problems;
}
__name(followupMetadataProblems, "followupMetadataProblems");
async function maybeCreateFollowupSubscription(env, apiKey, payment, metadata, host, options = {}) {
  const interval = String(metadata?.interval || "");
  const customerId = String(metadata?.customerId || "");
  const planKey = String(metadata?.plan || "");
  if (!interval || !customerId || !apiKey) return { created: false, reason: "not_recurring", required: false, installed: false };
  // GARDE-FOU « PAS DE DOUBLON D'ABONNEMENT » (P0 argent).
  // Le paiement de RENOUVELLEMENT herite des metadata de l'abonnement, dont
  // `firstPaymentId` : sans ce garde-fou, chaque renouvellement recraitait un
  // NOUVEL abonnement pour le meme client → debit 2x, 3x… par mois.
  if (metadata?.firstPaymentId) return { created: false, reason: "renewal_payment" };
  const sequenceType = String(payment?.sequenceType || "");
  if (sequenceType && sequenceType !== "first") return { created: false, reason: "not_first_sequence", required: false, installed: false };
  const plan = B2B_PLANS[planKey] || B2C_SUB_PLANS[planKey];
  if (!plan || !plan.interval) return { created: false, reason: "no_plan_interval", required: false, installed: false };
  // Marqueur par CLIENT + OFFRE (et non par paiement) : deux premiers
  // paiements du meme client ne doivent creer qu'UN abonnement. L'ancienne
  // cle par paiement est conservee en lecture (migration sans risque).
  const k = `mol_sub_cust_${customerId}_${planKey}`;
  const legacyKey = `mol_sub_from_${payment.id}`;
  const marked = String(await kv(env).get(k) || await kv(env).get(legacyKey) || "");
  if (marked) return { created: false, reason: "already", required: true, installed: true, existing: true, subscriptionId: marked };
  // FAIL-CLOSED : jamais d'abonnement (ni de « remplacement ») avec des
  // metadata incompletes. La validation couvre TOUS les appelants, y compris
  // la reprise cron qui reconstruisait auparavant un objet sans `email`.
  const metadataProblems = followupMetadataProblems(metadata, planKey);
  if (metadataProblems.length) {
    return { created: false, reason: `invalid_metadata_${metadataProblems.join("_")}`, required: true, installed: false, retryable: false, metadataProblems };
  }
  // Cle d'idempotence DETERMINISTE : le meme premier paiement rejoue (timeout,
  // double webhook) ne cree jamais deux abonnements. Hash seulement.
  const idemKey = `sg-followup-${await idempotencyHash(`${customerId}|${planKey}|${payment.id}`)}`;
  const maxAttempts = Math.max(1, Math.min(5, Number(options.maxAttempts) || 3));
  const configuredTimeout = Number(options.timeoutMs || (env && env.SG_MOLLIE_TIMEOUT_MS));
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 10000;
  let lastReason = "";
  let lastRetryable = true;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) {
      // Tentative precedente AMBIGUE (timeout / 5xx) : elle a pu aboutir.
      // On VERIFIE la liste paginee AVANT de rejouer.
      try {
        const subs = await mollieListAll(apiKey, `v2/customers/${encodeURIComponent(customerId)}/subscriptions?limit=250`, "subscriptions");
        const existing = findFollowupSubscription(subs, payment, planKey, plan);
        if (existing) {
          await kv(env).put(k, String(existing.id), { expirationTtl: 400 * 86400 });
          await kv(env).put(legacyKey, String(existing.id), { expirationTtl: 400 * 86400 });
          return { created: false, reason: "already_confirmed", required: true, installed: true, existing: true, subscriptionId: String(existing.id), attempts: attempt };
        }
      } catch (e) {
        lastReason = "subscription_lookup_failed";
        await sleepMs(Math.min(200, 40 * attempt));
        continue;
      }
    }
    try {
      const sub = await withMollieTimeout(
        mollieReq("POST", `v2/customers/${encodeURIComponent(customerId)}/subscriptions`, apiKey, {
          amount: { value: Number(plan.amount).toFixed(2), currency: plan.currency },
          description: plan.description,
          webhookUrl: `https://${host}/api/mollie-webhook`,
          metadata: { ...metadata, firstPaymentId: payment.id, plan: planKey },
          interval: plan.interval
        }, { idempotencyKey: idemKey }),
        timeoutMs
      );
      const status = String(sub && sub.status || "");
      if (!sub || !sub.id) throw new Error("subscription_create_no_id");
      if (["canceled", "expired", "suspended"].includes(status)) throw new Error("subscription_create_bad_status");
      // CONFIRMATION Mollie obtenue (id + statut exploitable) : c'est
      // seulement maintenant que la recurrence est declaree installee.
      await kv(env).put(k, String(sub.id), { expirationTtl: 400 * 86400 });
      await kv(env).put(legacyKey, String(sub.id), { expirationTtl: 400 * 86400 });
      return { created: true, required: true, installed: true, subscriptionId: String(sub.id), attempts: attempt };
    } catch (e) {
      const status = Number(e && e.status || 0);
      lastReason = String(e && e.message || e).slice(0, 80);
      lastRetryable = !(status >= 400 && status < 500 && status !== 409 && status !== 429);
      if (!lastRetryable) return { created: false, reason: `mollie_${status}`, required: true, installed: false, retryable: false, attempts: attempt };
      await sleepMs(Math.min(200, 40 * attempt));
    }
  }
  return { created: false, reason: lastReason || "subscription_create_failed", required: true, installed: false, retryable: lastRetryable, attempts: maxAttempts };
}
__name(maybeCreateFollowupSubscription, "maybeCreateFollowupSubscription");
// Tache DURABLE de reprise : enregistree seulement si le KV confirme l'ecriture.
// Aucune adresse email n'y est stockee (reprise = relire le paiement par id).
async function scheduleRecurrenceRetry(env, payment, metadata, host) {
  const customerId = String(metadata?.customerId || "");
  const planKey = String(metadata?.plan || "");
  if (!customerId || !planKey || !payment?.id) return { scheduled: false, reason: "missing_identity" };
  const key = `mol_sub_retry_${customerId}_${planKey}`;
  const task = {
    paymentId: String(payment.id),
    customerId,
    plan: planKey,
    interval: String(metadata.interval || ""),
    host: String(host || ""),
    attempts: 0,
    createdAt: Date.now(),
    nextAt: Date.now() + 15 * 60 * 1000
  };
  const put = await kvPutChecked(env, key, JSON.stringify(task), { expirationTtl: 30 * 86400 });
  return put.ok ? { scheduled: true, key, nextAt: task.nextAt } : { scheduled: false, reason: put.error || "kv_put_failed" };
}
__name(scheduleRecurrenceRetry, "scheduleRecurrenceRetry");
async function runRecurrenceRetryTasks(env) {
  const binding = env && env.TRANSIENTS;
  if (!binding || typeof binding.list !== "function" || !env.MOLLIE_API_KEY) return { processed: 0 };
  let names = [];
  try {
    const listed = await binding.list({ prefix: "mol_sub_retry_", limit: 50 });
    names = Array.isArray(listed && listed.keys) ? listed.keys.map((entry) => entry.name) : [];
  } catch (e) {
    console.log("[sg] recurrence retry list failed:", String(e?.message || e).slice(0, 120));
    return { processed: 0 };
  }
  let processed = 0;
  for (const key of names.slice(0, 10)) {
    const raw = await kv(env).get(key);
    let task = null;
    try {
      task = raw ? JSON.parse(raw) : null;
    } catch (_) {
      task = null;
    }
    if (!task) { await kv(env).delete(key); continue; }
    if (Number(task.nextAt || 0) > Date.now()) continue;
    processed++;
    let installed = false;
    try {
      const payment = await mollieReq("GET", "v2/payments/" + encodeURIComponent(String(task.paymentId || "")), env.MOLLIE_API_KEY);
      // REUTILISER les metadata COMPLETES du paiement source : l'abonnement
      // Mollie en herite a chaque renouvellement. Les RECONSTRUIRE depuis la
      // tache (sans `email`) produisait des renouvellements refuses
      // (`invalid_email`) en boucle, alors que le client continuait d'etre
      // debite. Aucune adresse email n'est stockee dans la tache.
      const sourceMetadata = payment && payment.metadata && typeof payment.metadata === "object" && !Array.isArray(payment.metadata) ? payment.metadata : null;
      const metadataProblems = sourceMetadata
        ? followupMetadataProblems(sourceMetadata, String(sourceMetadata.plan || task.plan || ""))
        : ["missing_source_metadata"];
      if (metadataProblems.length) {
        // JAMAIS d'abonnement de remplacement silencieux avec des metadata
        // incompletes : la tache reste durable et porte une erreur observable.
        task.lastError = `source_metadata_invalid:${metadataProblems.join(",")}`;
        console.log("[sg] recurrence retry blocked: " + task.lastError + " payment=" + String(task.paymentId || ""));
      } else {
        const result = await maybeCreateFollowupSubscription(env, env.MOLLIE_API_KEY, payment, { ...sourceMetadata }, task.host, { maxAttempts: 2 });
        installed = !!result.installed;
        if (!installed) task.lastError = String(result.reason || "install_failed");
      }
    } catch (e) {
      console.log("[sg] recurrence retry failed:", String(e?.message || e).slice(0, 120));
    }
    if (installed) { await kv(env).delete(key); continue; }
    task.attempts = Number(task.attempts || 0) + 1;
    task.nextAt = Date.now() + Math.min(6 * 36e5, 15 * 60 * 1000 * Math.pow(2, task.attempts));
    if (task.attempts >= 8) {
      console.log("[sg] recurrence retry abandoned: " + String(task.lastError || "unknown") + " payment=" + String(task.paymentId || ""));
      await kv(env).delete(key);
    }
    else await kv(env).put(key, JSON.stringify(task), { expirationTtl: 30 * 86400 });
  }
  return { processed };
}
__name(runRecurrenceRetryTasks, "runRecurrenceRetryTasks");
// Serialisation par paiement DANS l'isolate : deux webhooks concurrents du
// meme paiement ne doivent ni doubler l'email ni l'abonnement. La garantie
// durable reste KV/Supabase/Idempotency-Key ; ce verrou reduit la course.
const fulfillmentLocks = new Map();
async function fulfillPaidPayment(env, payment, ctx, host) {
  const key = String(payment?.id || "");
  if (!key) return fulfillPaidPaymentLocked(env, payment, ctx, host);
  const previous = fulfillmentLocks.get(key) || Promise.resolve();
  let release = null;
  const gate = new Promise((resolve) => { release = resolve; });
  const tail = previous.then(() => gate);
  fulfillmentLocks.set(key, tail);
  await previous;
  try {
    return await fulfillPaidPaymentLocked(env, payment, ctx, host);
  } finally {
    if (release) release();
    if (fulfillmentLocks.get(key) === tail) fulfillmentLocks.delete(key);
  }
}
__name(fulfillPaidPayment, "fulfillPaidPayment");
async function fulfillPaidPaymentLocked(env, payment, ctx, host) {
  const metadata = payment?.metadata && typeof payment.metadata === "object" && !Array.isArray(payment.metadata) ? payment.metadata : {};
  const check = validatePaymentForFulfillment(payment, metadata);
  if (!check.ok) return { granted: false, reasons: check.problems, kind: check.kind };
  if (check.kind === "b2b_onboarding") {
    const onboarding = await grantOnboardingAuto(env, check.email, metadata);
    return { granted: true, kind: "b2b_onboarding", email: onboarding.email_sent ? "sent" : "failed" };
  }
  if (check.kind === "b2b_annual" || check.kind === "b2b_first") {
    // RÉSOLUTION DU CONFLIT #1406 + #1411 (P0 « chemin argent ») :
    //   - la DURÉE vient du CATALOGUE du plan (intervalle absent = annuel),
    //     jamais d'un indicateur de métadonnées : un client ne peut plus
    //     transformer 29 € de Brief mensuel en 365 jours d'accès (#1406) ;
    //   - le jeton retourné par grantB2B est UTILISÉ pour LIVRER l'accès par
    //     email (sinon le client paie et ne reçoit rien) (#1411).
    // Les deux intentions sont conservées : aucune n'est sacrifiée.
    const planKey = String(metadata.plan || "");
    const plan = B2B_PLANS[planKey];
    const days = plan && !plan.interval ? 365 : 30;
    const grant = await grantB2B(env, check.email, planKey, payment.id, days, { metadata });
    // LIVRAISON : l'email qui porte le lien d'acces. AVANT ce correctif, le
    // droit etait cree SANS email → le client payait et ne recevait rien.
    const delivery = await deliverProAccessEmail(env, {
      email: check.email,
      token: grant.token,
      planKey,
      host,
      subId: payment.id,
      days,
    });
    let recurrence = null;
    if (check.kind === "b2b_first") {
      // Plus de waitUntil aveugle : la recurrence doit etre CONFIRMEE par
      // Mollie avant que le webhook ne se declare traite.
      recurrence = await maybeCreateFollowupSubscription(env, env.MOLLIE_API_KEY, payment, metadata, host);
      if (recurrence.required && !recurrence.installed) {
        // Second filet seulement si la tache durable est reellement ecrite.
        recurrence = { ...recurrence, retryTask: await scheduleRecurrenceRetry(env, payment, metadata, host) };
      }
    }
    return { granted: true, kind: check.kind, plan: planKey, email: check.email, token: grant.token, expiresAt: grant.expiresAt || "", delivery, recurrence };
  }
  const email = check.email;
  const grant = await grantB2C(env, payment.id, check.pass, email, metadata, check.currency);
  // LIVRAISON B2C : l'email qui porte le lien d'acces, MEME exigence que le
  // chemin Pro ci-dessus. Sans lui, un client qui ferme la page de retour
  // perd son acces jusqu'a ce qu'il devine « Mon acces → Retrouver mon acces ».
  const delivery = await deliverPassAccessEmail(env, {
    email,
    pass: check.pass,
    host,
    paymentId: payment.id,
    days: PASS_DURATIONS[check.pass] || 30,
    expiresAt: grant.expiresAt
  });
  let recurrence = null;
  if (metadata.interval && metadata.customerId) {
    recurrence = await maybeCreateFollowupSubscription(env, env.MOLLIE_API_KEY, payment, metadata, host);
    if (recurrence.required && !recurrence.installed) recurrence = { ...recurrence, retryTask: await scheduleRecurrenceRetry(env, payment, metadata, host) };
  }
  return { granted: true, kind: "b2c_pass", pass: check.pass, email, expiresAt: grant.expiresAt, delivery, recurrence };
}
__name(fulfillPaidPaymentLocked, "fulfillPaidPaymentLocked");
function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
__name(escapeHtml, "escapeHtml");
// Page de retour /api/mollie-return : MEME langue que la caisse Mollie
// (derivee du host servi, cf. checkoutLocaleForHost). Avant, la page etait
// 100 % francaise sur les 6 domaines, y compris Miami, Punta Cana, Cancun et
// Tulum. Les textes francais sont inchanges.
var RETURN_TEXT = {
  fr: {
    titlePaidGranted: "Paiement confirmé",
    titlePaidPending: "Paiement reçu, activation en cours",
    titleNotFinal: "Paiement non finalisé",
    titleChecking: "Vérification du paiement",
    leadPaidGranted: "Votre accès est activé. Merci !",
    leadPaidPending: "Votre paiement a bien été reçu. L'activation peut prendre quelques instants.",
    leadNotFinal: "Le paiement n'a pas abouti. Vous pouvez réessayer depuis le site.",
    leadChecking: "Si vous venez de payer, cette page se met à jour automatiquement.",
    deliveryToken: "Votre accès Pro est actif. Le bouton ci-dessous ouvre votre Espace Pro avec votre accès — vous l'avez aussi reçu par email.",
    deliveryPassSent: "Ton accès est actif. Un email avec ton lien d'accès vient d'être envoyé à l'adresse de ton paiement.",
    deliveryPassAlready: "Ton accès est actif. L'email d'accès t'a déjà été envoyé.",
    deliveryPassDevice: "Ton accès est actif sur cet appareil. Garde l'adresse email de ton paiement : elle suffit pour le retrouver via « Mon accès ».",
    deliverySubEmail: "Votre accès Pro est actif. Vous l'avez reçu par email.",
    claimTitle: "Paiement confirmé",
    claimLead: "Où t'envoyer ton accès ?",
    claimLabel: "Ton email",
    claimCta: "Recevoir mon accès",
    claimInvalid: "Cet email ne semble pas valide. Vérifie-le et réessaie.",
    claimAlready: "Ce paiement est déjà rattaché à une autre adresse. Écris-nous si c'est une erreur.",
    claimRetry: "Paiement confirmé, mais l'activation n'a pas abouti. Réessaie dans un instant.",
    claimUnavailable: "Lien de paiement incomplet. Retourne sur le site pour retrouver ton accès.",
    homeCta: "Retour au site",
    verifyCta: "Vérifier mon accès",
    proCta: "Mon Espace Pro"
  },
  en: {
    titlePaidGranted: "Payment confirmed",
    titlePaidPending: "Payment received, activation in progress",
    titleNotFinal: "Payment not completed",
    titleChecking: "Checking payment",
    leadPaidGranted: "Your access is active. Thank you!",
    leadPaidPending: "Your payment was received. Activation may take a few moments.",
    leadNotFinal: "The payment did not go through. You can try again from the site.",
    leadChecking: "If you just paid, this page updates automatically.",
    deliveryToken: "Your Pro access is active. The button below opens your Pro Space with your access — you also received it by email.",
    deliveryPassSent: "Your access is active. An email with your access link has just been sent to your payment address.",
    deliveryPassAlready: "Your access is active. The access email was already sent to you.",
    deliveryPassDevice: "Your access is active on this device. Keep the email address of your payment: it is enough to find it again via “My access”.",
    deliverySubEmail: "Your Pro access is active. You received it by email.",
    claimTitle: "Payment confirmed",
    claimLead: "Where should we send your access?",
    claimLabel: "Your email",
    claimCta: "Get my access",
    claimInvalid: "That email doesn't look valid. Check it and try again.",
    claimAlready: "This payment is already linked to another address. Contact us if that's a mistake.",
    claimRetry: "Payment confirmed, but activation didn't complete. Try again in a moment.",
    claimUnavailable: "Incomplete payment link. Go back to the site to find your access.",
    homeCta: "Back to the site",
    verifyCta: "Check my access",
    proCta: "My Pro Space"
  },
  es: {
    titlePaidGranted: "Pago confirmado",
    titlePaidPending: "Pago recibido, activación en curso",
    titleNotFinal: "Pago no finalizado",
    titleChecking: "Verificando el pago",
    leadPaidGranted: "Tu acceso está activo. ¡Gracias!",
    leadPaidPending: "Hemos recibido tu pago. La activación puede tardar unos instantes.",
    leadNotFinal: "El pago no se completó. Puedes intentarlo de nuevo desde el sitio.",
    leadChecking: "Si acabas de pagar, esta página se actualiza automáticamente.",
    deliveryToken: "Tu acceso Pro está activo. El botón de abajo abre tu Espacio Pro con tu acceso; también lo recibiste por correo.",
    deliveryPassSent: "Tu acceso está activo. Acabamos de enviar un correo con tu enlace de acceso a la dirección de tu pago.",
    deliveryPassAlready: "Tu acceso está activo. El correo de acceso ya te fue enviado.",
    deliveryPassDevice: "Tu acceso está activo en este dispositivo. Guarda el correo de tu pago: basta para recuperarlo desde «Mi acceso».",
    deliverySubEmail: "Tu acceso Pro está activo. Lo recibiste por correo.",
    claimTitle: "Pago confirmado",
    claimLead: "¿A dónde enviamos tu acceso?",
    claimLabel: "Tu email",
    claimCta: "Recibir mi acceso",
    claimInvalid: "Ese email no parece válido. Revísalo e inténtalo de nuevo.",
    claimAlready: "Este pago ya está vinculado a otra dirección. Escríbenos si es un error.",
    claimRetry: "Pago confirmado, pero la activación no se completó. Inténtalo de nuevo en un momento.",
    claimUnavailable: "Enlace de pago incompleto. Vuelve al sitio para encontrar tu acceso.",
    homeCta: "Volver al sitio",
    verifyCta: "Verificar mi acceso",
    proCta: "Mi espacio Pro"
  }
};
async function handleMollieReturn(request, env, ctx) {
  const url = new URL(request.url);
  const ref = String(url.searchParams.get("ref") || "").trim();
  const recRaw = ref ? await kv(env).get(`mol_return_${ref}`) : null;
  let rec = null;
  try {
    rec = recRaw ? JSON.parse(recRaw) : null;
  } catch {
    rec = null;
  }
  const paymentId = rec?.paymentId || "";
  const host = requestHost(request);
  // Textes de la page : MEME langue que la caisse (host -> fr/en/es).
  const lang = checkoutLocaleForHost(host).slice(0, 2);
  const t = RETURN_TEXT[lang] || RETURN_TEXT.fr;
  // Formulaire « où t'envoyer ton accès ? » : l'email est demandé APRÈS le
  // paiement (décision fondateur 2026-12-15). Il n'est JAMAIS une preuve de
  // paiement : le statut est toujours relu auprès de l'API Mollie.
  const wantsClaim = request.method === "POST";
  let claimEmail = "";
  let claimError = "";
  if (wantsClaim) {
    const rawBody = await request.text().catch(() => "");
    claimEmail = String(new URLSearchParams(rawBody).get("email") || "").trim().toLowerCase();
    if (!EMAIL_RE.test(claimEmail)) claimError = t.claimInvalid;
  }
  let status = "unknown";
  let granted = false;
  let pass = "";
  let email = "";
  let plan = "";
  let accessToken = "";
  let accessExpiresAt = "";
  let delivery = null;
  let reasons = [];
  if (paymentId && env.MOLLIE_API_KEY) {
    try {
      const payment = await mollieReq("GET", `v2/payments/${paymentId}`, env.MOLLIE_API_KEY);
      status = payment.status || "unknown";
      email = String(payment.metadata?.email || "");
      pass = String(payment.metadata?.pass || "");
      plan = String(payment.metadata?.plan || pass || "");
      if (["paid", "settled"].includes(status)) {
        if (wantsClaim && !claimError) {
          // Propriétaire déjà inscrit (metadata Mollie OU ligne durable) :
          // jamais de réattribution d'un paiement à une autre adresse.
          let owner = EMAIL_RE.test(email) ? email.toLowerCase() : "";
          const existing = await supaGetChecked(env, "payment_grants", `?select=email&payment_id=eq.${encodeURIComponent(paymentId)}&type=eq.b2c_pass&limit=1`);
          if (!existing.ok) {
            claimError = t.claimRetry;
          } else {
            const rowEmail = String(existing.rows[0]?.email || "").toLowerCase();
            if (!owner) owner = rowEmail;
            if (owner && owner !== claimEmail) {
              claimError = t.claimAlready;
            } else {
              // Ligne durable historique SANS email : complétée UNIQUEMENT si
              // elle est vide (jamais un écrasement), avant le fulfillment.
              if (existing.rows[0] && rowEmail === "") {
                const patch = await supaExec(env, "payment_grants", "PATCH", { email: claimEmail }, `?payment_id=eq.${encodeURIComponent(paymentId)}&type=eq.b2c_pass&or=(email.is.null,email.eq.)`);
                if (!patch.ok) claimError = t.claimRetry;
              }
              if (!claimError) {
                // L'email est passé au fulfillment par une COPIE du paiement :
                // aucune métadonnée n'est écrite avant que le grant n'existe.
                const baseMeta = payment.metadata && typeof payment.metadata === "object" && !Array.isArray(payment.metadata) ? payment.metadata : {};
                const claimPayment = { ...payment, metadata: { ...baseMeta, email: claimEmail } };
                const result = await fulfillPaidPayment(env, claimPayment, ctx, host);
                granted = !!result.granted;
                reasons = result.reasons || [];
                accessToken = String(result.token || "");
                accessExpiresAt = String(result.expiresAt || "");
                delivery = result.delivery || null;
                if (granted) {
                  email = claimEmail;
                  // Trace de l'email dans les métadonnées Mollie (best-effort :
                  // la ligne payment_grants fait déjà foi).
                  try {
                    await mollieReq("PATCH", `v2/payments/${paymentId}`, env.MOLLIE_API_KEY, { metadata: claimPayment.metadata });
                  } catch (_) {}
                } else {
                  claimError = t.claimRetry;
                }
              }
            }
          }
        } else if (!wantsClaim && EMAIL_RE.test(email)) {
          // Retour simple : l'email est déjà connu → livraison normale.
          const result = await fulfillPaidPayment(env, payment, ctx, host);
          granted = !!result.granted;
          reasons = result.reasons || [];
          accessToken = String(result.token || "");
          accessExpiresAt = String(result.expiresAt || "");
          delivery = result.delivery || null;
        }
      }
    } catch (e) {
      reasons = [String(e?.message || e).slice(0, 80)];
      if (wantsClaim && !claimError) claimError = t.claimRetry;
    }
  } else if (wantsClaim) {
    claimError = t.claimUnavailable;
  }
  const paid = status === "paid" || status === "settled";
  // Expiration AFFICHEE = expiration DURABLE du grant quand elle existe
  // (jamais now + days : recharger cette page repoussait la fin du pass).
  const accessExpiresMs = Date.parse(accessExpiresAt);
  const passEndMs = Number.isFinite(accessExpiresMs) ? accessExpiresMs : 0;
  // Un pass est TIME-BOXE : il ne pose JAMAIS le flag permanent `sg_premium`
  // (avant ce correctif, revenir par cette page donnait un Premium a vie pour
  // un pass de 7 jours). Les abonnements recurrents gardent le flag.
  const oneOffPass = !!PASS_DURATIONS[pass] && !(B2C_SUB_PLANS[pass] && B2C_SUB_PLANS[pass].interval);
  const home = `https://${host}/`;
  const espace = `https://${host}/pro/espace/`;
  // LIVRAISON : le lien jeton est porte par la page de retour (2e canal de
  // livraison, en plus de l'email). AVANT, le bouton « Espace Pro » menait a
  // une page SANS jeton → le client payait et ne pouvait pas ouvrir son espace.
  const espaceUrl = accessToken ? `${espace}?k=${encodeURIComponent(accessToken)}` : espace;
  // Paiement ENCAISSE mais aucun email connu : la page DEMANDE l'email
  // (c'est le seul moyen de livrer). Le grant n'existe pas encore.
  const needsEmail = paid && !granted && !EMAIL_RE.test(email);
  // Paiement ENCAISSE, email connu, droit non confirme : rien en local et un
  // chemin de recuperation (meme mecanisme que l'email d'acces).
  const pendingActivation = paid && !granted && !needsEmail;
  const verifyUrl = EMAIL_RE.test(email) ? `https://${host}/?premium_email=${encodeURIComponent(email)}` : "";
  const title = paid
    ? granted ? t.titlePaidGranted : needsEmail ? t.claimTitle : t.titlePaidPending
    : status === "canceled" || status === "expired" || status === "failed" ? t.titleNotFinal : t.titleChecking;
  const lead = paid && granted
    ? t.leadPaidGranted
    : paid
      ? (needsEmail ? t.claimLead : t.leadPaidPending)
      : status === "canceled" || status === "expired" || status === "failed" ? t.leadNotFinal : t.leadChecking;
  const deliveryNote = paid && granted
    ? (accessToken
      ? t.deliveryToken
      : oneOffPass
        ? (delivery && delivery.sent
          ? t.deliveryPassSent
          : delivery && delivery.reason === "already_delivered"
            ? t.deliveryPassAlready
            : t.deliveryPassDevice)
        : t.deliverySubEmail)
    : "";
  const showPro = !!(plan && String(plan).startsWith("pro"));
  // Formulaire POST vers CETTE page : le ref (capacité aléatoire, TTL 24 h)
  // identifie le paiement ; l'email saisi n'est qu'une demande de livraison.
  const claimForm = needsEmail
    ? `<form method="post" action="${escapeHtml(url.pathname)}?ref=${encodeURIComponent(ref)}" style="margin:18px auto 0;max-width:360px;text-align:left">
<label for="claim-email" style="display:block;font-weight:700;margin-bottom:6px">${escapeHtml(t.claimLabel)}</label>
<input id="claim-email" name="email" type="email" required autocomplete="email" inputmode="email" placeholder="you@email.com" style="width:100%;box-sizing:border-box;padding:14px;border-radius:12px;border:1px solid rgba(13,13,13,.2);font-size:16px">
<button class="cta" type="submit" style="border:0;width:100%;margin-top:10px;cursor:pointer;font-size:16px">${escapeHtml(t.claimCta)}</button>
</form>`
    : "";
  const claimErrorHtml = claimError ? `<p role="alert" style="color:#B42318;font-weight:700">${escapeHtml(claimError)}</p>` : "";
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)} — Sargasses</title>
<style>body{font-family:system-ui,sans-serif;background:#FDFCF7;color:#0D0D0D;margin:0;padding:40px 20px;text-align:center}.card{max-width:520px;margin:0 auto;background:#fff;border:1px solid rgba(13,13,13,.12);border-radius:20px;padding:32px 24px;box-shadow:0 10px 30px rgba(13,13,13,.08)}h1{margin:0 0 12px;font-size:28px}p{line-height:1.5;color:#5A5A5A}.cta{display:inline-block;margin:10px 6px 0;background:linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317);color:#0D0D0D;font-weight:800;text-decoration:none;padding:14px 22px;border-radius:999px}.sec{background:#fff;border:2px solid #0D0D0D}</style></head>
<body><div class="card"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(lead)}</p>
${claimErrorHtml}
${deliveryNote ? `<p>${escapeHtml(deliveryNote)}</p>` : ""}
${claimForm}
<p><a class="cta" href="${home}">${escapeHtml(t.homeCta)}</a>${pendingActivation && verifyUrl ? `<a class="cta sec" href="${escapeHtml(verifyUrl)}">${escapeHtml(t.verifyCta)}</a>` : ""}${showPro && granted ? `<a class="cta sec" href="${escapeHtml(espaceUrl)}">${escapeHtml(t.proCta)}</a>` : ""}</p></div>
<script>(function(){try{var e=${JSON.stringify(email)};var isPaid=${paid ? "true" : "false"};var isGranted=${granted ? "true" : "false"};var oneOff=${oneOffPass ? "true" : "false"};var end=${Number(passEndMs) || 0};
if(e) localStorage.setItem("sg_email", e);
if(isPaid && isGranted){ if(oneOff){ if(end) localStorage.setItem("sg_premium_pass_end", String(end)); } else { localStorage.setItem("sg_premium","1"); if(end) localStorage.setItem("sg_premium_pass_end", String(end)); } if(e) localStorage.setItem("sg_premium_email", e); }
}catch(x){}
var pid=${JSON.stringify(paymentId)};
if(!${paid ? "true" : "false"} && pid){var n=0;var t=setInterval(function(){n++;fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:pid})}).then(function(r){return r.json()}).then(function(j){if(j&&(j.granted||j.terminal)) location.reload();}).catch(function(){});if(n>=8)clearInterval(t);},2500);}
})();</script></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
__name(handleMollieReturn, "handleMollieReturn");
// Page de paiement /api/mollie-pay : MEME langue que la caisse Mollie
// (derivee du host servi, cf. checkoutLocaleForHost). Avant, la page etait
// 100 % francaise sur les 6 domaines, y compris Miami, Punta Cana, Cancun et
// Tulum. Les textes francais sont inchanges.
var PAY_TEXT = {
  fr: {
    title: "Paiement",
    lead: "Paiement sécurisé via Mollie. Entrez votre email pour recevoir l'accès.",
    leadPass: "Paiement sécurisé via Mollie. Votre email vous sera demandé après le paiement pour recevoir votre accès — vous pouvez aussi l'indiquer maintenant (optionnel).",
    emailLabel: "Email",
    emailLabelOptional: "Email (optionnel)",
    emailPlaceholder: "vous@etablissement.com",
    emailPlaceholderPass: "ton@email.com",
    payCta: "Payer maintenant →",
    emailRequired: "Email requis.",
    opening: "Ouverture du paiement…",
    unavailable: "Paiement indisponible.",
    network: "Réseau indisponible."
  },
  en: {
    title: "Payment",
    lead: "Secure payment via Mollie. Enter your email to receive access.",
    leadPass: "Secure payment via Mollie. Your email will be asked after payment to receive your access — you can also enter it now (optional).",
    emailLabel: "Email",
    emailLabelOptional: "Email (optional)",
    emailPlaceholder: "you@yourbusiness.com",
    emailPlaceholderPass: "you@email.com",
    payCta: "Pay now →",
    emailRequired: "Email required.",
    opening: "Opening payment…",
    unavailable: "Payment unavailable.",
    network: "Network unavailable."
  },
  es: {
    title: "Pago",
    lead: "Pago seguro vía Mollie. Introduce tu correo para recibir el acceso.",
    leadPass: "Pago seguro vía Mollie. Tu correo se pedirá después del pago para recibir tu acceso — también puedes indicarlo ahora (opcional).",
    emailLabel: "Email",
    emailLabelOptional: "Email (opcional)",
    emailPlaceholder: "tu@tuempresa.com",
    emailPlaceholderPass: "tu@email.com",
    payCta: "Pagar ahora →",
    emailRequired: "Email obligatorio.",
    opening: "Abriendo el pago…",
    unavailable: "Pago no disponible.",
    network: "Red no disponible."
  }
};
async function handleMolliePayPage(request, env) {
  const url = new URL(request.url);
  if (String(url.searchParams.get("pass") || "") === "sos" || String(url.searchParams.get("source") || "") === "sos_plage") {
    return new Response(JSON.stringify({ error: "offre_indisponible" }), { status: 410, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const planKey = normalizePlanKey(url.searchParams.get("plan") || "pro_annual");
  // Passes B2C : MEME catalogue serveur que create_payment. Le client peut nommer
  // la devise (EUR/USD) mais JAMAIS le montant : resolvePassOffer lit PASS_PRICES.
  const requestedCur = String(url.searchParams.get("cur") || "EUR").toUpperCase();
  const passOffer = Object.prototype.hasOwnProperty.call(PASS_PRICES, planKey) ? resolvePassOffer(planKey, requestedCur) : null;
  const host0 = requestHost(request);
  const lang0 = checkoutLocaleForHost(host0).slice(0, 2);
  // Titre humain localise (jamais la cle interne « p30 » ni « jours » en dur
  // sur les domaines EN/ES) : duree + prix du catalogue serveur, formates
  // dans la langue du host. Aucun montant client.
  const passTitle = passOffer ? (() => {
    const amt = passOffer.currency === "USD" ? "$" + passOffer.amount.toFixed(2)
      : lang0 === "en" ? "€" + passOffer.amount.toFixed(2)
      : passOffer.amount.toFixed(2).replace(".", ",") + " €";
    return lang0 === "en" ? `${passOffer.days}-day pass — ${amt}`
      : lang0 === "es" ? `Pase ${passOffer.days} días — ${amt}`
      : `Pass ${passOffer.days} jours — ${amt}`;
  })() : null;
  const plan = passOffer ? { description: passTitle } : (B2B_PLANS[planKey] || B2C_SUB_PLANS[planKey]);
  if (!plan) return new Response("Plan inconnu", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  // Corps posté par le formulaire : un pass est un PAIEMENT UNIQUE
  // (create_payment, prix et devise résolus par le catalogue serveur via
  // resolvePassOffer) ; un plan Pro reste un abonnement (create_subscription).
  // Poster un pass en create_subscription => 400 « Plan inconnu » : c'est le
  // défaut corrigé ici. Le montant n'est jamais transmis par le client.
  // Attribution : source nommee par le lien d'origine (?source=offres…),
  // assainie et bornee ; defaut explicite, jamais vide.
  const paySource = String(url.searchParams.get("source") || "mollie_pay").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "mollie_pay";
  const checkoutBody = passOffer
    ? { action: "create_payment", pass: planKey, cur: passOffer.currency, source: paySource, consent: { accepted: true, v: "2026-06-29", lang: lang0 } }
    : { action: "create_subscription", plan: planKey, hosted: true, source: "b2b_espace_annual" };
  const host = host0;
  // Textes de la page : MEME langue que la caisse (host -> fr/en/es).
  const lang = lang0;
  // Pass B2C : email OPTIONNEL avant paiement (decision fondateur
  // 2026-12-15, deja appliquee au paywall et au serveur create_payment).
  // Cette page l'exigeait encore : ecran + saisie supplementaires apres le
  // clic CTA /offres/, avant Mollie. Il est demande APRES paiement sur la
  // page de retour. Les plans Pro/abonnement le gardent requis (le serveur
  // create_subscription l'exige pour le mandat).
  const emailOptional = !!passOffer;
  const t = PAY_TEXT[lang] || PAY_TEXT.fr;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(t.title)} — ${escapeHtml(plan.description)}</title>
<style>body{font-family:system-ui,sans-serif;background:#FDFCF7;color:#0D0D0D;margin:0;padding:40px 20px}.card{max-width:480px;margin:0 auto;background:#fff;border:1px solid rgba(13,13,13,.12);border-radius:20px;padding:28px 22px}h1{font-size:24px;margin:0 0 8px}p{color:#5A5A5A;line-height:1.45}label{display:block;font-weight:700;margin:16px 0 8px}input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1.5px solid rgba(13,13,13,.2);font:inherit}button{width:100%;margin-top:18px;padding:14px;border:0;border-radius:14px;background:linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317);color:#0D0D0D;font-weight:800;font:inherit;cursor:pointer}.err{color:#E8522A;font-weight:700;margin-top:12px}</style></head>
<body><div class="card"><h1>${escapeHtml(plan.description)}</h1><p>${escapeHtml(emailOptional ? t.leadPass : t.lead)}</p>
<label for="em">${escapeHtml(emailOptional ? t.emailLabelOptional : t.emailLabel)}</label><input id="em" type="email" autocomplete="email"${emailOptional ? "" : " required"} placeholder="${escapeHtml(emailOptional ? t.emailPlaceholderPass : t.emailPlaceholder)}">
<button id="go" type="button">${escapeHtml(t.payCta)}</button><div class="err" id="err" hidden></div></div>
<script>document.getElementById("go").onclick=async function(){var em=document.getElementById("em").value.trim();var err=document.getElementById("err");err.hidden=true;if(em&&!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(em)||(!em&&!${emailOptional ? "true" : "false"})){err.hidden=false;err.textContent=${JSON.stringify(t.emailRequired)};return;}this.disabled=true;this.textContent=${JSON.stringify(t.opening)};
try{var r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.assign(${JSON.stringify(checkoutBody)},{email:em,lang:${JSON.stringify(lang)}}))});
var d=await r.json();if(d&&d.checkoutUrl){location.href=d.checkoutUrl;return;}err.hidden=false;err.textContent=d&&d.error?d.error:${JSON.stringify(t.unavailable)};this.disabled=false;this.textContent=${JSON.stringify(t.payCta)};}
catch(e){err.hidden=false;err.textContent=${JSON.stringify(t.network)};this.disabled=false;this.textContent=${JSON.stringify(t.payCta)};}};
</script></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
__name(handleMolliePayPage, "handleMolliePayPage");
async function handleLegacyCheckout(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "invalid_json", provider: "mollie" }), { status: 400, headers: cors(request) });
  }
  const action = String(body.action || "");
  if (action === "setup" || action === "portal") {
    return new Response(JSON.stringify({ error: "stripe_disabled", provider: "mollie" }), { status: 410, headers: cors(request) });
  }
  if (action === "pay_once") body.action = "create_payment";
  else if (action === "subscribe") body.action = "create_subscription";
  const headers = new Headers(request.headers);
  headers.set("Content-Type", "application/json");
  const forwarded = new Request(request.url, { method: "POST", headers, body: JSON.stringify(body) });
  return handleMollie(forwarded, env);
}
__name(handleLegacyCheckout, "handleLegacyCheckout");
async function handleWebhook(request, env, ctx) {
  const raw2 = await request.text();
  const secret = env.MOLLIE_WEBHOOK_SECRET;
  const sig = request.headers.get("X-Mollie-Signature") || request.headers.get("x-mollie-signature") || "";
  // ── Signature : vérifiée QUAND elle est présente, jamais exigée ────────────
  // DÉFAUT MESURÉ (2026-12-19) : exiger l'HMAC refusait en 403 TOUS les
  // webhooks CLASSIQUES de paiement, que Mollie n'envoie PAS signés
  // (docs.mollie.com/overview/webhooks : POST form `id=tr_…`, aucun en-tête).
  // En production, 671 appels authentiques de « Mollie HTTP client/1.0 »
  // (IP NL/BE) ont été rejetés en une semaine, et Mollie rejouait en boucle.
  // La sécurité ne vient JAMAIS du corps : l'état du paiement est relu auprès
  // de l'API Mollie (autorité, mollieReq plus bas) avant tout octroi. Une
  // signature PRÉSENTE mais invalide reste refusée (mauvaise config / forgery).
  if (sig) {
    if (!secret) return new Response(JSON.stringify({ error: "webhook_unavailable" }), { status: 503 });
    if (!await verifyHmac(raw2, sig, secret)) return new Response(JSON.stringify({ error: "invalid_signature" }), { status: 403 });
  }

  const parsed = parseMollieWebhook(request, raw2);
  if (parsed.malformed) return new Response(JSON.stringify({ error: "invalid_payload" }), { status: 400 });
  // Identifiant d'entité au format Mollie uniquement (tr_/sub_/re_/chb_) :
  // un webhook non signé ne doit pas pouvoir diriger la requête authentifiée
  // vers une autre ressource de l'API (chaîne libre dans l'URL). Tout le reste
  // est acquitté (Mollie ne rejoue pas) sans requête ni grant.
  if (!/^(tr|sub|re|chb)_[A-Za-z0-9_-]+$/.test(String(parsed.entityId || ""))) {
    return new Response(JSON.stringify({ received: true, processed: false, granted: false, reason: "unsupported_entity" }), { status: 200 });
  }

  // Idempotence : namespaces separes pour eviter qu'un paiement deja honore
  // (mollie_<pid>) bloque la revocation d'un remboursement/chargeback sur le
  // meme paymentId (defaut P0.7).
  // - Attribution (payment.paid)       : mollie_<pid>
  // - Revocation (refund/chargeback)   : mollie_rev_<pid> (TTL 30j, pose par revokeB2CAccess)
  const isRevoking = isRevokingWebhookEvent(parsed.event);
  const revPid = String(parsed.paymentId || parsed.entityId || "").trim();
  const markerKey = isRevoking
    ? `mollie_rev_${sanitizeMarkerPart(revPid)}`
    : `mollie_${sanitizeMarkerPart(String(parsed.eventId || parsed.entityId || "").trim())}`;
  const existing = await kvGetChecked(env, markerKey);
  if (existing.ok && existing.value !== null) return new Response(JSON.stringify({ received: true, duplicate: true }), { status: 200 });

  try {
    const apiKey = env.MOLLIE_API_KEY;

    // ---------- REFUND / CHARGEBACK BRANCH ----------
    if (parsed.resource === "refund" || parsed.resource === "chargeback") {
      const attrKey = "mollie_attr_" + (parsed.entityId || parsed.paymentId || "");
      const attrMarker = await kvGetChecked(env, attrKey);
      if (attrMarker.ok && attrMarker.value !== null) {
        // Deja revoke; on repond succes pour idempotence.
        return new Response(JSON.stringify({ received: true, type: parsed.resource || "payment", processed: true, granted: false, revoked: true }), { status: 200 });
      }

      let verifyResult;
      if (parsed.resource === "refund") {
        verifyResult = await verifyNegativeMollieEntity(env, apiKey, parsed);
      } else {
        // chargeback
        if (parsed.event === "chargeback.reversed") {
          // Etat terminal non-revocateur : on marque pour eviter le rejeu
          // infini sans revoquer l'acces (defaut P0.7).
          await kvPutChecked(env, `mollie_rev_${sanitizeMarkerPart(parsed.paymentId || parsed.entityId || "")}`, "1", { expirationTtl: 30 * 86400 });
          return new Response(JSON.stringify({ received: true, type: "chargeback", event: "chargeback.reversed", processed: true, granted: false, revoked: false, paymentId: parsed.paymentId || parsed.entityId || "" }), { status: 200 });
        }
        verifyResult = await verifyNegativeMollieEntity(env, apiKey, parsed);
      }
      if (!verifyResult.ok) throw new Error("verify_negative_failed:" + (verifyResult.error || "unknown"));

      if (verifyResult.revokes) {
        // Revocation effective par autorite Mollie.
        const rev = await revokeB2CAccess(env, verifyResult.paymentId || parsed.entityId || "", parsed.resource === "refund" ? "refund" : "chargeback");
        if (!rev.ok) throw new Error("b2c_revoke_failed:" + rev.error);
        return new Response(JSON.stringify({ received: true, type: parsed.resource || "payment", processed: true, granted: false, revoked: true, paymentId: verifyResult.paymentId || parsed.entityId || parsed.paymentId || "" }), { status: 200 });
      } else {
        // Evenement non-revocateur (refund.failed, refund.pending, etc.)
        // : on ne supprime rien, on laisse Mollie rejouer.
        return new Response(JSON.stringify({ received: true, type: parsed.resource || "payment", processed: false, granted: false, revoked: false }), { status: 200 });
      }
    }

    // ---------- PAYMENT BRANCH ----------
    if (parsed.resource === "payment") {
      // Verifier idempotence par marqueur (Classic utilise entityId, Next-gen
      // utilise eventId distinct -> pas de collision).
      // Note: les events non revokeurs comme payment.failed ne marquent pas
      // comme "traite" sauf quand c'est definitif, mais le handler en dessous
      // gère cela.

      const payment = await mollieReq("GET", "v2/payments/" + parsed.entityId, apiKey);
      const status = String(payment.status || "");
      const metadata = payment.metadata && typeof payment.metadata === "object" && !Array.isArray(payment.metadata) ? payment.metadata : {};
      const event = parsed.event || "";
      const pass = String(metadata.pass || "");

      // Check if payment already has a negative state (refund/chargeback) in Mollie
      const hasRefundOrChargeback = isNegativePaymentState(payment);

      // Known events that the classic format supports.
      const knownEvents = ["payment.paid", "payment.failed", "payment.canceled", "payment.expired", "payment.refunded", "chargeback.received"];

      // Un evenement inconnu ne cree AUCUN grant et n'est PAS marque comme
      // traite (un rejeu ulterieur ne doit pas etre perdu).
      if (event && !knownEvents.includes(event) && !parsed.resource.startsWith("subscription.")) {
        // Pour les ressources payment non connues, on laisse Mollie rejouer
        // et on ne pose AUCUN marqueur (kvPutChecked n'est pas appele).
        return new Response(JSON.stringify({ received: true, type: "payment", status, event, processed: false, granted: false, reasons: ["unsupported_event"] }));
      }

      // Remboursement/chargeback detecte via montant authoritaire
      // (amountRefunded / amountChargedBack) OU event definitif.
      if (hasRefundOrChargeback || event === "payment.refunded") {
        if (parsed.generation === "classic") {
          // Classic: use entityId (tr_xxx) for grant lookups.
          // Payment may already be paid; revocation is authoritative.
          await revokeB2CAccess(env, parsed.entityId || "", "refund");
          if (pass && FULFILL_PRICES[pass]) await kvDeleteChecked(env, "mol_b2c_pass_" + parsed.entityId);
          return new Response(JSON.stringify({ received: true, type: "payment", status, event, processed: true, granted: false, revoked: true, paymentId: parsed.entityId || "" }), { status: 200 });
        } else {
          // Next-gen: use paymentId for authoritative revocation.
          await revokeB2CAccess(env, parsed.paymentId || parsed.entityId || "", "refund");
          if (pass && FULFILL_PRICES[pass]) await kvDeleteChecked(env, "mol_b2c_pass_" + (parsed.entityId || parsed.paymentId || ""));
          return new Response(JSON.stringify({ received: true, type: "payment", status, event, processed: true, granted: false, revoked: true, paymentId: parsed.paymentId || parsed.entityId || "" }), { status: 200 });
        }
      }

      // Etat terminal negatif : failed / canceled / expired
      // -> on libere le pass en attente et pose le marqueur definitive.
      if (status === "failed" || status === "canceled" || status === "expired") {
        if (pass && FULFILL_PRICES[pass]) await kvDeleteChecked(env, "mol_b2c_pass_" + (parsed.entityId || parsed.paymentId || ""));
        await kvPutChecked(env, markerKey, "1", { expirationTtl: 86400 });
        return new Response(JSON.stringify({ received: true, type: "payment", status, event, processed: true, granted: false }), { status: 200 });
      }

      const check = validatePaymentForFulfillment(payment, metadata);
      if (!check.ok && paymentAwaitingEmail(check)) {
        // Email présent mais MALFORMÉ (métadonnées forgées possibles) : aucun
        // grant ici, réponse 200 pour ne pas faire rejouer Mollie en boucle.
        // Cas email ABSENT : traité par le fulfillment ci-dessous — le grant
        // est créé immédiatement (email vide, rattaché ensuite), plus jamais
        // de paid_no_grant (P0 2026-12-31).
        console.log("[sg] mollie payment paid awaiting email " + parsed.entityId);
        return new Response(JSON.stringify({ received: true, type: "payment", status, event, processed: false, granted: false, awaiting_email: true }), { status: 200 });
      }
      if (!check.ok) {
        // Aucun grant et AUCUN marqueur "traite" : l'evenement reste
        // rejouable et on ne pretend pas avoir honore le paiement.
        console.log("[sg] mollie payment non honore " + parsed.entityId + ": " + check.problems.join(","));
        // Evenement "paye" contredit par l'etat autoritaire : etat
        // transitoire -> on repond en erreur pour que Mollie rejoue.
        if (event === "payment.paid" && !check.problems.includes("not_live_mode")) {
          return new Response(JSON.stringify({ error: "payment_not_settled_yet", reasons: check.problems }), { status: 409 });
        }
        return new Response(JSON.stringify({ received: true, type: "payment", status, event, processed: false, granted: false, reasons: check.problems }));
      }

      const host = requestHost(request);
      const fulfilled = await fulfillPaidPayment(env, payment, ctx, host);
      if (!fulfilled.granted) {
        return new Response(JSON.stringify({ received: true, type: "payment", status, event, processed: false, granted: false, reasons: fulfilled.reasons || ["fulfillment_failed"] }), { status: fulfilled.retry ? 409 : 200 });
      }
      // La recurrence n'est declaree installee qu'APRES confirmation Mollie.
      // Un echec ne doit pas etre enterre par le marqueur d'idempotence :
      // 409 (Mollie rejoue), et la tache durable de reprise sert de second
      // filet si le rejeu n'arrive pas.
      const recurrence = fulfilled.recurrence;
      if (recurrence && recurrence.required && !recurrence.installed) {
        return new Response(JSON.stringify({
          received: true, type: "payment", status, event, processed: false, granted: true,
          recurrence: { installed: false, retryable: !!recurrence.retryable, reason: recurrence.reason || null, retryTask: recurrence.retryTask || null }
        }), { status: 409 });
      }
      await kvPutChecked(env, markerKey, "1", { expirationTtl: 86400 });
      return new Response(JSON.stringify({ received: true, type: "payment", status, processed: true, granted: true, kind: fulfilled.kind }));
    }

    // ---------- SUBSCRIPTION BRANCH ----------
    if (parsed.resource === "subscription") {
      const sub = await mollieReq("GET", "v2/subscriptions/" + parsed.entityId, apiKey);
      const status = String(sub.status || "");
      const metadata = sub.metadata && typeof sub.metadata === "object" && !Array.isArray(sub.metadata) ? sub.metadata : {};
      const planKey = String(metadata.plan || "");
      const cid = String(sub.customerId || "");
      const event = parsed.event || "";

      if (["subscription.canceled", "subscription.expired"].includes(event)) {
        await kv(env).delete("mollie_grant_" + sub.id);
        const rev = await supaExec(env, "payment_grants", "PATCH", { expires_at: new Date().toISOString() }, "?subscription_id=eq." + encodeURIComponent(sub.id) + "&type=eq.b2b_pro");
        if (!rev.ok) throw new Error("b2b_revoke_failed:" + rev.error);
        await kvPutChecked(env, markerKey, "1", { expirationTtl: 86400 });
        return new Response(JSON.stringify({ received: true, type: "subscription", status, event, processed: true, granted: false, revoked: true }));
      }

      const knownPlan = !!B2B_PLANS[planKey];
      const grantable = ["subscription.created", "subscription.updated", "subscription.paid"].includes(event) && knownPlan;
      if (grantable) {
        const allowedStatuses = event === "subscription.paid" ? ["active", "pending", "paid"] : ["active", "pending"];
        if (!allowedStatuses.includes(status)) {
          return new Response(JSON.stringify({ received: true, type: "subscription", status, event, processed: false, granted: false, reasons: ["subscription_not_active"] }));
        }
        const amount = validateB2BAmount(sub, planKey);
        if (!amount.ok) {
          return new Response(JSON.stringify({ received: true, type: "subscription", status, event, processed: false, granted: false, reasons: [amount.reason] }));
        }
        await grantB2B(env, cid, planKey, sub.id, 30, { metadata });
        await kvPutChecked(env, markerKey, "1", { expirationTtl: 86400 });
        if (event === "subscription.created") {
          try {
            ctx?.waitUntil(supa(env, "analytics_events", "POST", { event: "subscription_created", params: { plan: planKey, subscription_id: sub.id } }).catch(() => {
            }));
          } catch (_) {
          }
        }
        if (event === "subscription.paid") {
          try {
            ctx?.waitUntil(supa(env, "analytics_events", "POST", { event: "b2b_trial_to_paid", params: { plan: planKey, subscription_id: sub.id } }).catch(() => {
            }));
          } catch (_) {
          }
        }
        return new Response(JSON.stringify({ received: true, type: "subscription", status, event, processed: true, granted: true, kind: "b2b_subscription" }));
      }
      // Evenement inconnu / plan inconnu : AUCUN grant, aucun marqueur (le rejeu
      // doit rester possible si Mollie rejoue un evenement ulterivement
      // reconnu).
      return new Response(JSON.stringify({ received: true, type: "subscription", status, event, processed: false, granted: false, reasons: ["unsupported_event"] }));
    }

    // Ressource inconnue : aucun grant, aucun marqueur "traite" (le rejeu
    // doit rester possible si Mollie rejoue un evenement ulteriellement
    // reconnu).
    return new Response(JSON.stringify({ received: true, type: parsed.resource || "unknown", processed: false, granted: false, reasons: ["unsupported_resource"] }));
  } catch (error) {
    console.log("[sg] mollie webhook error:", String(error?.message || error).slice(0, 160));
    return new Response(JSON.stringify({ error: "webhook_processing_error" }), { status: 500 });
  }
}
__name(handleWebhook, "handleWebhook");
async function grantB2B(env, customerId, planKey, subId, days = 30, options = {}) {
  const k = `mollie_grant_${subId}`;
  // Le jeton d'acces est rendu a l'appelant : c'est lui qui doit pouvoir
  // LIVRER l'acces au client (email + lien sur la page de retour).
  const existingToken = await kv(env).get(k);
  if (existingToken) return { ok: true, already: true, token: existingToken, expiresAt: accessTokenExpiresAt(existingToken) ? new Date(accessTokenExpiresAt(existingToken)).toISOString() : "" };
  const exp = Math.floor(Date.now() / 1e3) + days * 86400;
  let expiresAt = new Date(exp * 1e3).toISOString();
  const grantedAt = (/* @__PURE__ */ new Date()).toISOString();

  // P0.118 §7 — colonnes REELLES de public.payment_grants (cf.
  // supabase/schema.sql) : subscription_id, type, plan, customer_id,
  // expires_at, granted_at (+ metadata jsonb). Aucune colonne inventee.
  // L'ecriture est VERIFIEE : l'ancien helper `supa` renvoyait `null` sur
  // erreur, donc un echec d'ecriture etait indiscernable d'un succes.
  const write = await supaExec(env, "payment_grants", "POST", {
    subscription_id: subId,
    type: "b2b_pro",
    plan: planKey,
    customer_id: customerId,
    expires_at: expiresAt,
    granted_at: grantedAt,
    metadata: options.metadata || {}
  });
  if (!write.ok) {
    // REPRISE : une tentative precedente a pu ecrire le grant durable puis
    // echouer AVANT le jeton KV (unique(subscription_id)). Sans relecture, le
    // rejeu du webhook echouait definitivement (500) alors que le droit
    // existait. On re-sign un jeton sur la ligne existante, meme plan only.
    const existing = await supaGetChecked(env, "payment_grants", `?subscription_id=eq.${encodeURIComponent(subId)}&type=eq.b2b_pro&select=subscription_id,type,plan,customer_id,expires_at&limit=1`);
    const existingRow = existing.ok ? existing.rows[0] : null;
    if (!existingRow || String(existingRow.plan || "") !== String(planKey)) throw new Error(`b2b_grant_write_failed:${write.error}`);
    expiresAt = String(existingRow.expires_at || expiresAt);
  }
  const expFromGrant = Math.floor(Date.parse(expiresAt) / 1e3);

  // Verification du grant durable AVANT le marqueur KV.
  const read = await supaGetChecked(env, "payment_grants", `?subscription_id=eq.${encodeURIComponent(subId)}&type=eq.b2b_pro&select=subscription_id,type,plan,customer_id,expires_at&limit=1`);
  if (!read.ok) throw new Error(`b2b_grant_verify_read_failed:${read.error}`);
  const row = read.rows[0];
  if (!row) throw new Error("b2b_grant_verify_missing_row");
  if (String(row.plan || "") !== String(planKey)) throw new Error("b2b_grant_verify_plan_mismatch");

  // SEULEMENT maintenant : jeton KV d'acces.
  const token = await widgetSign(env, { plan: planKey, customer_id: customerId, subscription_id: subId, exp: expFromGrant || exp, type: "b2b_pro" });
  await kv(env).put(k, token, { expirationTtl: (days + 1) * 86400 });
  return { ok: true, token, expiresAt };
}
__name(grantB2B, "grantB2B");
/**
 * LIVRAISON de l'acces Pro apres paiement (P0 « chemin argent »).
 *
 * DEFAUT CORRIGE : le webhook CREAIT le droit (grant durable + jeton KV) mais
 * N'ENVOYAIT AUCUN email → le client payait 79 €/mois et ne recevait jamais
 * son accès. La page de retour ne portait pas non plus de lien jeton.
 *
 * REGLES :
 *   - IDEMPOTENT : un paiement n'envoie qu'UN email de livraison (marqueur KV
 *     `mollie_pro_access_<id>`). Un rejeu du webhook ne duplique rien.
 *   - HONNETE : le libelle de l'offre vient de B2B_PLANS (source de verite),
 *     jamais d'un montant ou d'une date inventee.
 *   - BEST-EFFORT : un echec d'envoi ne bloque NI le grant NI le webhook, mais il
 *     est REMONTE (livraison non confirmee) et le marqueur est libere afin
 *     qu'un rejeu puisse reessayer. En cas de resultat ambigu (le fournisseur a
 *     PU accepter le message), le marqueur est conserve : on ne reessaie pas
 *     (risque de doublon) — le lien de la page de retour reste disponible.
 */
async function deliverProAccessEmail(env, options) {
  const opts = options || {};
  const email = String(opts.email || "").trim();
  const token = String(opts.token || "");
  const planKey = String(opts.planKey || "");
  const subId = String(opts.subId || "").trim();
  const days = Number(opts.days) > 0 ? Number(opts.days) : 30;
  if (!email || !token) return { sent: false, reason: "missing_email_or_token" };
  if (!subId) return { sent: false, reason: "missing_subscription_id" };

  const domain = String(opts.host || ALLOWED_HOSTS[0]).toLowerCase().replace(/^www\./, "");
  const markerKey = `mollie_pro_access_${subId}`;
  const previous = await kv(env).get(markerKey);
  if (previous) return { sent: false, reason: "already_delivered", marker: previous };
  await kv(env).put(markerKey, "pending", { expirationTtl: 400 * 86400 });

  // Langue : MEME table que la caisse et la page de retour
  // (checkoutLocaleForHost derivee du host servi). AVANT : une liste de
  // sous-chaines ou Tulum manquait -> email FRANCAIS pour un client de Tulum.
  const lang = checkoutLocaleForHost(domain).slice(0, 2);
  const plan = B2B_PLANS[planKey] || null;
  const planLabel = plan ? plan.description : planKey;
  const recurring = !!(plan && plan.interval);
  const espaceUrl = `https://${domain}/pro/espace/?k=${encodeURIComponent(token)}`;
  const mapUrl = `https://${domain}/?k=${encodeURIComponent(token)}`;
  const title = lang === "en" ? "Your Pro access is active" : lang === "es" ? "Tu acceso Pro esta activo" : "Votre acces Pro est actif";
  const subject = lang === "en" ? "Sargassum Pro — your access is active" : lang === "es" ? "Sargassum Pro — tu acceso esta activo" : "Sargasses Pro — votre acces est actif";
  const lead = lang === "en" ? `Hello, your <b>${planLabel}</b> subscription is active and paid.`
    : lang === "es" ? `Hola, tu suscripcion <b>${planLabel}</b> esta activa y pagada.`
    : `Bonjour, votre abonnement <b>${planLabel}</b> est actif et paye.`;
  const what = lang === "en" ? "You now have access to your Pro workspace: professional widget, sargassum alerts and beach forecasts, updated from the latest satellite observation."
    : lang === "es" ? "Ya tienes acceso a tu espacio Pro: widget profesional, avisos de sargazo y pronosticos por playa, actualizados con la ultima observacion satelital."
    : "Vous avez acces a votre Espace Pro : widget professionnel, alertes sargasses et previsions par plage, mis a jour avec la derniere observation satellite.";
  const cta = lang === "en" ? "Open my Pro workspace" : lang === "es" ? "Abrir mi espacio Pro" : "Ouvrir mon Espace Pro";
  const cta2 = lang === "en" ? "View the map with my access" : lang === "es" ? "Ver el mapa con mi acceso" : "Voir la carte avec mon acces";
  const renewal = recurring
    ? (lang === "en" ? `Access valid for ${days} days, renewed automatically at each payment.`
      : lang === "es" ? `Acceso valido ${days} dias, renovado automaticamente en cada pago.`
      : `Acces valable ${days} jours, renouvele automatiquement a chaque paiement.`)
    : (lang === "en" ? `Access valid for ${days} days.`
      : lang === "es" ? `Acceso valido ${days} dias.`
      : `Acces valable ${days} jours.`);
  const help = lang === "en" ? "For any question, or to cancel, just reply to this email."
    : lang === "es" ? "Para cualquier pregunta, o para cancelar, responde a este correo."
    : "Pour toute question, ou pour resilier, repondez simplement a cet email.";
  const html = `<div style="font-family:system-ui;max-width:540px;margin:0 auto;padding:20px;font-size:15px;color:#1a1a1a;line-height:1.5"><h2 style="margin:0 0 12px;color:#0D1E1C">${title}</h2><p>${lead}</p><p>${what}</p><p><a href="${espaceUrl}" style="display:inline-block;background:linear-gradient(135deg,#FFC72C,#E8A800);color:#0D1E1C;font-weight:700;padding:14px 30px;border-radius:999px;text-decoration:none;font-size:16px">${cta} &rarr;</a></p><p><a href="${mapUrl}" style="color:#0d7f63;font-weight:700">${cta2}</a></p><p style="font-size:13px;color:#555">${renewal}</p><p style="font-size:13px;color:#555">${help}</p></div>`;

  let result = null;
  let timer = null;
  try {
    result = await Promise.race([
      sendEmail(email, subject, html, domain, env),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ success: false, ambiguous: true, error: "provider_timeout" }), 8000);
      }),
    ]);
  } catch (e) {
    await kv(env).delete(markerKey);
    console.log("[sg] pro access email error:", String(e?.message || e).slice(0, 140));
    return { sent: false, reason: "provider_exception" };
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (result && result.success) {
    await kv(env).put(markerKey, "sent", { expirationTtl: 400 * 86400 });
    return { sent: true, provider: result.provider || null };
  }
  if (result && result.ambiguous) {
    // Le fournisseur a PU accepter le message : on ne reessaie pas (doublon).
    await kv(env).put(markerKey, "sent", { expirationTtl: 400 * 86400 });
    return { sent: false, reason: "provider_delivery_unconfirmed", ambiguous: true, provider: result.provider || null };
  }
  await kv(env).delete(markerKey);
  console.log("[sg] pro access email NOT confirmed:", String(result?.error || result?.provider || "unknown").slice(0, 120));
  return { sent: false, reason: "provider_delivery_unconfirmed", provider: result?.provider || null };
}
__name(deliverProAccessEmail, "deliverProAccessEmail");
/**
 * LIVRAISON de l'acces B2C (pass / abonnement) apres paiement.
 *
 * DEFAUT CORRIGE : le webhook creait le droit B2C mais N'ENVOYAIT AUCUN email.
 * Le seul canal etait la page de retour (localStorage du navigateur) : un
 * client qui fermait l'onglet, changeait d'appareil ou vidait son stockage
 * n'avait plus aucun chemin vers son acces.
 *
 * MEMES REGLES que deliverProAccessEmail :
 *   - IDEMPOTENT : marqueur KV `mollie_b2c_access_<paymentId>` ;
 *   - HONNETE : la duree vient de PASS_DURATIONS / du grant durable, jamais
 *     d'un montant ou d'une date inventee ;
 *   - BEST-EFFORT : un echec d'envoi ne bloque NI le grant NI le webhook, mais
 *     il est REMONTE et le marqueur est libere pour qu'un rejeu reessaie.
 */
async function deliverPassAccessEmail(env, options) {
  const opts = options || {};
  const email = String(opts.email || "").trim().toLowerCase();
  const pass = String(opts.pass || "");
  const paymentId = String(opts.paymentId || "").trim();
  const days = Number(opts.days) > 0 ? Number(opts.days) : PASS_DURATIONS[pass] || 30;
  if (!email || !paymentId) return { sent: false, reason: "missing_email_or_payment" };

  const domain = String(opts.host || ALLOWED_HOSTS[0]).toLowerCase().replace(/^www\./, "");
  const markerKey = `mollie_b2c_access_${paymentId}`;
  const previous = await kv(env).get(markerKey);
  if (previous) return { sent: false, reason: "already_delivered", marker: previous };
  await kv(env).put(markerKey, "pending", { expirationTtl: 400 * 86400 });

  // Langue : MEME table que la caisse et la page de retour
  // (checkoutLocaleForHost derivee du host servi). AVANT : une liste de
  // sous-chaines ou Tulum manquait -> email FRANCAIS pour un client de Tulum.
  const lang = checkoutLocaleForHost(domain).slice(0, 2);
  // Lien UN-CLIC : mecanisme existant `?premium_email=` (verifie cote serveur
  // par verify_subscription). `?restore=1` reste la voie manuelle.
  const accessUrl = `https://${domain}/?premium_email=${encodeURIComponent(email)}`;
  const restoreUrl = `https://${domain}/?restore=1`;
  const expMs = Date.parse(String(opts.expiresAt || ""));
  const expLabel = Number.isFinite(expMs)
    ? new Date(expMs).toLocaleDateString(lang === "en" ? "en-GB" : lang === "es" ? "es-ES" : "fr-FR", { day: "numeric", month: "long", year: "numeric" })
    : "";
  const title = lang === "en" ? "Your Sargasses access is active" : lang === "es" ? "Tu acceso Sargasses esta activo" : "Ton accès Sargasses est actif";
  const subject = lang === "en" ? "Sargassum - your access is active" : lang === "es" ? "Sargazo - tu acceso esta activo" : "Sargasses - ton accès est actif";
  const lead = lang === "en" ? `Hello, your <b>${days}-day pass</b> is active and paid.`
    : lang === "es" ? `Hola, tu <b>pase de ${days} días</b> está activo y pagado.`
    : `Bonjour, ton <b>pass de ${days} jours</b> est actif et payé.`;
  const expiry = expLabel
    ? (lang === "en" ? `Access valid until <b>${expLabel}</b>.` : lang === "es" ? `Acceso válido hasta el <b>${expLabel}</b>.` : `Accès valable jusqu'au <b>${expLabel}</b>.`)
    : (lang === "en" ? `Access valid for ${days} days.` : lang === "es" ? `Acceso válido ${days} días.` : `Accès valable ${days} jours.`);
  const cta = lang === "en" ? "Open my access" : lang === "es" ? "Abrir mi acceso" : "Ouvrir mon accès";
  const cta2 = lang === "en" ? "Restore on this device" : lang === "es" ? "Recuperar en este dispositivo" : "Retrouver sur cet appareil";
  const help = lang === "en" ? "Keep this email: it is your access key on any device."
    : lang === "es" ? "Guarda este correo: es tu llave de acceso en cualquier dispositivo."
    : "Garde cet email : c'est ta clé d'accès sur n'importe quel appareil.";
  const html = `<div style="font-family:system-ui;max-width:540px;margin:0 auto;padding:20px;font-size:15px;color:#1a1a1a;line-height:1.5"><h2 style="margin:0 0 12px;color:#0D1E1C">${title}</h2><p>${lead}</p><p>${expiry}</p><p><a href="${accessUrl}" style="display:inline-block;background:linear-gradient(135deg,#FFC72C,#E8A800);color:#0D1E1C;font-weight:700;padding:14px 30px;border-radius:999px;text-decoration:none;font-size:16px">${cta} &rarr;</a></p><p><a href="${restoreUrl}" style="color:#0d7f63;font-weight:700">${cta2}</a></p><p style="font-size:13px;color:#555">${help}</p></div>`;

  let result = null;
  let timer = null;
  try {
    result = await Promise.race([
      sendEmail(email, subject, html, domain, env),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ success: false, ambiguous: true, error: "provider_timeout" }), 8000);
      })
    ]);
  } catch (e) {
    await kv(env).delete(markerKey);
    console.log("[sg] pass access email error:", String(e?.message || e).slice(0, 140));
    return { sent: false, reason: "provider_exception" };
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (result && result.success) {
    await kv(env).put(markerKey, "sent", { expirationTtl: 400 * 86400 });
    return { sent: true, provider: result.provider || null };
  }
  if (result && result.ambiguous) {
    // Le fournisseur a PU accepter le message : on ne reessaie pas (doublon).
    await kv(env).put(markerKey, "sent", { expirationTtl: 400 * 86400 });
    return { sent: false, reason: "provider_delivery_unconfirmed", ambiguous: true, provider: result.provider || null };
  }
  await kv(env).delete(markerKey);
  console.log("[sg] pass access email NOT confirmed:", String(result?.error || result?.provider || "unknown").slice(0, 120));
  return { sent: false, reason: "provider_delivery_unconfirmed", provider: result?.provider || null };
}
__name(deliverPassAccessEmail, "deliverPassAccessEmail");
// ── Fraîcheur satellite (P0 produit 2026-12-31) : un pass vendu pendant une
// panne de donnée ne doit pas consommer sa durée pendant la panne. Le Worker
// lit l'horodatage public de la dernière mesure (même seuil public que le
// front : 36 h, cf. scripts/lib/satellite-freshness.cjs). Fail-open : toute
// erreur de lecture = comportement historique (aucune extension), jamais de
// blocage du grant.
var STALE_THRESHOLD_MS = 36 * 3600 * 1e3;
var _freshnessCache = null;
async function fetchFreshnessTs(env) {
  const url = String(env.FRESHNESS_URL || "https://sargasses-martinique.com/api/copernicus/sargassum.json");
  if (_freshnessCache && _freshnessCache.url === url && Date.now() - _freshnessCache.at < 300 * 1e3) return _freshnessCache.ts;
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    if (!r.ok) return 0;
    const j = await r.json();
    const ts = Date.parse(String(j.erddapTimestamp || j.updatedAt || ""));
    if (Number.isFinite(ts)) {
      _freshnessCache = { at: Date.now(), ts, url };
      return ts;
    }
  } catch (_) {
  }
  return 0;
}
__name(fetchFreshnessTs, "fetchFreshnessTs");
// Au premier contrôle APRÈS reprise d'une donnée fraîche, prolonge le grant
// créé pendant la panne jusqu'à (reprise + durée du pass). Une seule fois
// (metadata.stale_extended_at). extension = (freshTs - granted_at) - âge
// déjà compensé à la création. Retourne l'expiration ISO (éventuellement
// nouvelle) ou null si rien à faire.
async function maybeExtendStaleGrant(env, paymentId) {
  try {
    const read = await supaGetChecked(env, "payment_grants", `?payment_id=eq.${encodeURIComponent(paymentId)}&select=payment_id,expires_at,granted_at,metadata&limit=1`);
    if (!read.ok || !read.rows[0]) return null;
    const row = read.rows[0];
    const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
    const staleTs = Date.parse(String(meta.stale_at_grant || ""));
    if (!Number.isFinite(staleTs) || meta.stale_extended_at) return String(row.expires_at || "");
    const freshTs = await fetchFreshnessTs(env);
    if (!freshTs || Date.now() - freshTs > STALE_THRESHOLD_MS) return String(row.expires_at || "");
    const grantedAt = Date.parse(String(row.granted_at || ""));
    const age0 = Number(meta.stale_age_ms || 0);
    if (!Number.isFinite(grantedAt)) return String(row.expires_at || "");
    const additional = Math.max(0, freshTs - grantedAt - age0);
    if (additional <= 0 || !Number.isFinite(Date.parse(String(row.expires_at || "")))) return String(row.expires_at || "");
    const newExp = new Date(Date.parse(String(row.expires_at)) + additional).toISOString();
    const patch = await supaExec(env, "payment_grants", "PATCH", { expires_at: newExp, metadata: { ...meta, stale_extended_at: new Date(freshTs).toISOString() } }, `?payment_id=eq.${encodeURIComponent(paymentId)}&type=eq.b2c_pass`);
    return patch.ok ? newExp : String(row.expires_at || "");
  } catch (_) {
    return null;
  }
}
__name(maybeExtendStaleGrant, "maybeExtendStaleGrant");
async function grantB2C(env, paymentId, pass, email, meta, currency) {
  const k = `mol_b2c_pass_${paymentId}`;
  const existingRaw = await kv(env).get(k);
  if (existingRaw) {
    // Deja attribue : on rend l'expiration DURABLE deja posee (jamais une
    // nouvelle date calculee depuis maintenant, sinon chaque rejeu repousse
    // la fin du pass affichee au client).
    let existingExpiresAt = "";
    let prev = null;
    try {
      prev = JSON.parse(existingRaw);
      if (prev && prev.expires_at_iso) existingExpiresAt = String(prev.expires_at_iso);
      else if (prev && prev.expires_at) existingExpiresAt = new Date(Number(prev.expires_at) * 1e3).toISOString();
    } catch (_) {
    }
    // Grant créé sans email (webhook avant claim) : rattachement tardif,
    // uniquement si la ligne durable n'a encore AUCUN email (jamais
    // d'écrasement d'un propriétaire existant).
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (prev && EMAIL_RE.test(cleanEmail) && !String(prev.email || "")) {
      const patch = await supaExec(env, "payment_grants", "PATCH", { email: cleanEmail }, `?payment_id=eq.${encodeURIComponent(paymentId)}&type=eq.b2c_pass&or=(email.is.null,email.eq.)`);
      if (patch.ok) {
        prev = { ...prev, email: cleanEmail };
        const ttl = Math.max(86400, Math.ceil((Date.parse(existingExpiresAt || "") - Date.now()) / 1e3) + 3600);
        await kv(env).put(k, JSON.stringify(prev), { expirationTtl: ttl }).catch(() => {});
      }
    }
    // Reprise de donnée fraîche après une création en panne : prolongation
    // unique (cf. maybeExtendStaleGrant). Invisible si rien à prolonger.
    const extended = await maybeExtendStaleGrant(env, paymentId);
    if (extended && Number.isFinite(Date.parse(extended)) && extended !== existingExpiresAt) {
      existingExpiresAt = extended;
      if (prev) {
        const ttl2 = Math.max(86400, Math.ceil((Date.parse(extended) - Date.now()) / 1e3) + 3600);
        await kv(env).put(k, JSON.stringify({ ...prev, expires_at_iso: extended, expires_at: Math.floor(Date.parse(extended) / 1e3) }), { expirationTtl: ttl2 }).catch(() => {});
      }
    }
    return { ok: true, already: true, expiresAt: existingExpiresAt };
  }
  const days = PASS_DURATIONS[pass] || 30;
  // Panne satellite au moment du grant : l'âge déjà écoulé ne consomme pas
  // le pass (compensation immédiate + prolongation à la reprise).
  const freshTs0 = await fetchFreshnessTs(env);
  const staleAgeMs = freshTs0 && Date.now() - freshTs0 > STALE_THRESHOLD_MS ? Date.now() - freshTs0 : 0;
  const exp = Math.floor(Date.now() / 1e3) + days * 86400 + Math.floor(staleAgeMs / 1e3);
  const expiresAt = new Date(exp * 1e3).toISOString();
  const grantedAt = (/* @__PURE__ */ new Date()).toISOString();
  const cur = String(currency || meta?.currency || "").toUpperCase() || "EUR";
  const grantMeta = staleAgeMs ? { ...(meta || {}), stale_at_grant: new Date(freshTs0).toISOString(), stale_age_ms: staleAgeMs } : meta || {};

  // P0.118 §7 — le grant durable passe par la fonction SQL
  // public.sg_upsert_payment_grant(...) : idempotente et atomique
  // (ON CONFLICT (payment_id) DO NOTHING). Les 7 arguments sont EXACTS
  // (cf. scripts/migrations/001_idempotent_payment_grant.sql).
  // Les colonnes `session_id` / `user_id` N'EXISTENT PAS dans
  // public.payment_grants : le POST direct de la version live echouait
  // silencieusement. Le user_id reste dans metadata (jsonb).
  const rpc = await callPaymentGrantRpc(env, {
    paymentId,
    pass,
    email,
    currency: cur,
    expiresAt,
    grantedAt,
    metadata: grantMeta
  });
  if (!rpc.ok) throw new Error(`b2c_grant_rpc_failed:${rpc.error}`);

  // Verification du grant durable AVANT tout marqueur KV.
  const read = await supaGetChecked(env, "payment_grants", `?payment_id=eq.${encodeURIComponent(paymentId)}&select=payment_id,type,pass,email,currency,expires_at,granted_at&limit=1`);
  if (!read.ok) throw new Error(`b2c_grant_verify_read_failed:${read.error}`);
  const row = read.rows[0];
  if (!row) throw new Error("b2c_grant_verify_missing_row");
  if (String(row.type || "") !== "b2c_pass") throw new Error("b2c_grant_verify_type_mismatch");
  if (String(row.pass || "") !== String(pass)) throw new Error("b2c_grant_verify_pass_mismatch");
  if (String(row.email || "") !== String(email || "")) throw new Error("b2c_grant_verify_email_mismatch");
  if (String(row.currency || "").toUpperCase() !== cur) throw new Error("b2c_grant_verify_currency_mismatch");

  // SEULEMENT maintenant : marqueur KV (deduplication cote Worker). L'ISO est
  // conserve en plus des secondes historiques pour que l'expiration affichee
  // garde la precision du grant durable.
  const durableExpiresAt = String(row.expires_at || expiresAt);
  await kv(env).put(k, JSON.stringify({ pass, email, expires_at: exp, expires_at_iso: durableExpiresAt }), { expirationTtl: (days + 1 + Math.ceil(staleAgeMs / 86400000)) * 86400 });
  // L'expiration DURABLE (lue ci-dessus) est rendue a l'appelant : c'est elle
  // qui doit etre affichee au client, jamais une date recalculee.
  return { ok: true, expiresAt: durableExpiresAt };
}
__name(grantB2C, "grantB2C");
async function grantOnboardingAuto(env, email, meta = {}) {
  // Fail closed: the live DB CHECK accepts free/alert/dashboard/enterprise,
  // while the existing payment contract exposes pro_monthly/brief_monthly and USD variants.
  // No mapping or price is selected without explicit commercial approval.
  const plan = String(meta.plan || "");
  if (!B2B_PLANS[plan] || !B2B_SUBSCRIPTION_SCHEMA_PLANS.has(plan)) {
    throw new Error("b2b_plan_mapping_unapproved");
  }
  throw new Error("b2b_onboarding_requires_verified_schema_and_offer_contract");
}
__name(grantOnboardingAuto, "grantOnboardingAuto");
async function handlePartnerCommerce(request, env, ctx, path) {
  const h = cors(request);
  const url = new URL(request.url);
  const subPath = path.replace("/api/partner/", "");
  if (!await rateLimit(env, "partner_commerce", 200)) {
    return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429, headers: h });
  }
  if (request.method === "GET" && subPath === "catalog") {
    const region = url.searchParams.get("region");
    const partnerTrackingId = url.searchParams.get("partner");
    if (!region) return new Response(JSON.stringify({ error: "region required" }), { status: 400, headers: h });
    return new Response(JSON.stringify({ ok: true, catalog: [], message: "Catalog API not yet implemented for this partner" }), { headers: h });
  }
  if (request.method === "POST" && subPath === "quote") {
    const body = await request.json();
    const { partner_id, product_id, quantity, variants, beach_context } = body;
    if (!partner_id || !product_id) return new Response(JSON.stringify({ error: "partner_id, product_id required" }), { status: 400, headers: h });
    return new Response(JSON.stringify({ ok: false, error: "CAPABILITY_MISSING", capability: "quote", partner: partner_id }), { status: 501, headers: h });
  }
  if (request.method === "POST" && subPath === "availability") {
    const body = await request.json();
    const { partner_id, product_id, quantity, variants, dates } = body;
    if (!partner_id || !product_id) return new Response(JSON.stringify({ error: "partner_id, product_id required" }), { status: 400, headers: h });
    return new Response(JSON.stringify({ ok: false, error: "CAPABILITY_MISSING", capability: "availability", partner: partner_id }), { status: 501, headers: h });
  }
  if (request.method === "POST" && subPath === "create-order") {
    const body = await request.json();
    const { cart, customer_email, customer_name, region, beach_id, lang = "fr" } = body;
    if (!cart || !cart.length || !customer_email || !region) {
      return new Response(JSON.stringify({ error: "cart, customer_email, region required" }), { status: 400, headers: h });
    }
    const orderId = `SG-ORDER-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const total_cents = cart.reduce((sum, item) => sum + (item.price_cents || 0) * (item.quantity || 1), 0);
    const currency = cart[0]?.currency || "EUR";
    const firstItem = cart[0];
    await supa(env, "partner_orders", "POST", {
      order_id: orderId,
      partner_id: firstItem.partner_id,
      partner_name: firstItem.partner_name || firstItem.partner_id,
      product_id: firstItem.product_id,
      product_name: firstItem.product_name || firstItem.product_id,
      quantity: firstItem.quantity || 1,
      unit_price_cents: firstItem.price_cents || 0,
      total_cents,
      currency,
      customer_email,
      customer_name: customer_name || "",
      region_id: region,
      beach_id: beach_id || null,
      mollie_payment_id: null,
      partner_reference: null,
      status: "PENDING",
      gross_amount_cents: total_cents,
      partner_cost_cents: null,
      sargagame_margin_cents: null,
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }).catch((e) => {
      console.log("partner_orders insert failed (table may not exist):", e?.message);
    });
    const host = requestHost(request);
    const apiKey = env.MOLLIE_API_KEY;
    const description = `Commande partenaire ${firstItem.partner_id} \u2014 ${cart.length} article(s)`;
    const redirectUrl = `https://${host}/?partner_order_success=1&order_id=${orderId}`;
    const pd = {
      amount: { value: (total_cents / 100).toFixed(2), currency },
      description,
      redirectUrl,
      webhookUrl: `https://${host}/api/mollie-webhook`,
      metadata: {
        source: "partner_commerce",
        partner_order_id: orderId,
        partner_id: firstItem.partner_id,
        product_id: firstItem.product_id,
        region,
        beach_id: beach_id || "",
        customer_name: customer_name || "",
        cart: JSON.stringify(cart.map((i) => ({
          partner_id: i.partner_id,
          product_id: i.product_id,
          quantity: i.quantity,
          price_cents: i.price_cents
        })))
      },
      locale: lang === "en" ? "en_US" : lang === "es" ? "es_ES" : "fr_FR"
    };
    try {
      const payment = await mollieReq("POST", "v2/payments", apiKey, pd);
      const checkoutUrl = payment._links?.checkout?.href || null;
      const paymentId = payment.id || null;
      await supa(env, "partner_orders", "PATCH", {
        mollie_payment_id: paymentId,
        status: "PAYMENT_PENDING",
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      }, `?order_id=eq.${orderId}`).catch(() => {
      });
      ctx.waitUntil(supa(env, "analytics_events", "POST", {
        event: "sg_checkout_start",
        params: { order_id: orderId, partner_id: firstItem.partner_id, total_cents, currency },
        island: region
      }).catch(() => {
      }));
      return new Response(JSON.stringify({ ok: true, order_id: orderId, payment_id: paymentId, checkout_url: checkoutUrl, total_cents, currency }), { headers: h });
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: h });
    }
  }
  if (request.method === "POST" && subPath === "confirm-order") {
    const body = await request.json();
    const { order_id, payment_id } = body;
    if (!order_id) return new Response(JSON.stringify({ error: "order_id required" }), { status: 400, headers: h });
    let paid = false;
    if (payment_id) {
      try {
        const apiKey = env.MOLLIE_API_KEY;
        const payment = await mollieReq("GET", `v2/payments/${payment_id}`, apiKey);
        paid = ["paid", "settled"].includes(payment.status || "");
      } catch {
      }
    }
    const newStatus = paid ? "PAID" : "PAYMENT_PENDING";
    await supa(env, "partner_orders", "PATCH", {
      status: newStatus,
      mollie_payment_id: payment_id || null,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }, `?order_id=eq.${order_id}`).catch(() => {
    });
    if (paid) {
      ctx.waitUntil(supa(env, "analytics_events", "POST", {
        event: "sg_order_paid",
        params: { order_id, payment_id },
        island: null
      }).catch(() => {
      }));
    }
    return new Response(JSON.stringify({ ok: true, order_id, status: newStatus, paid }), { headers: h });
  }
  if (request.method === "POST" && subPath === "cancel-order") {
    const body = await request.json();
    const { order_id, reason } = body;
    if (!order_id) return new Response(JSON.stringify({ error: "order_id required" }), { status: 400, headers: h });
    await supa(env, "partner_orders", "PATCH", {
      status: "CANCELLED",
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }, `?order_id=eq.${order_id}`).catch(() => {
    });
    ctx.waitUntil(supa(env, "analytics_events", "POST", {
      event: "sg_order_cancelled",
      params: { order_id, reason },
      island: null
    }).catch(() => {
    }));
    return new Response(JSON.stringify({ ok: true, order_id, status: "CANCELLED" }), { headers: h });
  }
  return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: h });
}
__name(handlePartnerCommerce, "handlePartnerCommerce");
export {
  index_default as default,
  resolveB2BWidgetRegion
};
