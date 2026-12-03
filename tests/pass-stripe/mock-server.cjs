/**
 * mock-server.cjs — Simulateur Stripe MODE TEST pour le circuit Pass Voyageur / Pass Séjour.
 *
 * ⚠️ PORTÉE : test uniquement.
 *  - Aucune clé Stripe (ni test, ni live) n'est lue ni nécessaire.
 *  - Aucun appel réseau sortant : tout est simulé en local, sur 127.0.0.1.
 *  - Aucune écriture en base métier : l'état vit dans tests/pass-stripe/state/ (gitignored).
 *  - Ne sert JAMAIS de circuit de production : il refuse de démarrer si la config
 *    des offres n'est pas en mode "test" (garde anti-bascule accidentelle).
 *
 * Usage :
 *   PASS_TEST_NOW="2026-12-01T10:00:00.000Z" node tests/pass-stripe/mock-server.cjs [port]
 *
 * Routes :
 *   GET  /api/pass-offers.json        (statique, config)
 *   POST /api/pass-checkout           -> cree une session de checkout (mode paiement unique)
 *   GET  /mock-checkout?session=...   -> faux checkout hébergé (email + carte, cartes de test)
 *   POST /api/pass-checkout/pay       -> simule le paiement (accepte / refuse / 3-D Secure)
 *   POST /api/pass-webhook            -> evenement checkout.session.completed (idempotent)
 *   GET  /api/pass-status?session=..  -> etat (pending / paid / ended / expired)
 *   POST /api/pass-lookup             -> retrouver un acces par email
 *   POST /api/pass-test/refund        -> simule un remboursement (revoque l'acces)
 *   POST /api/pass-test/expire        -> force l'expiration (borne J+n)
 *   POST /api/pass-test/reset         -> vide l'etat de test
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(REPO, 'public');
/* Surcharges de test : PASS_OFFERS_FILE / PASS_STATE_DIR permettent de lancer le
   simulateur sur une config et un etat jetables, sans toucher au depot. */
const OFFERS_FILE = process.env.PASS_OFFERS_FILE
  ? path.resolve(process.env.PASS_OFFERS_FILE)
  : path.join(PUBLIC_DIR, 'api', 'pass-offers.json');
const STATE_DIR = process.env.PASS_STATE_DIR
  ? path.resolve(process.env.PASS_STATE_DIR)
  : path.join(__dirname, 'state');
const SESSIONS_FILE = path.join(STATE_DIR, 'sessions.json');
const GRANTS_FILE = path.join(STATE_DIR, 'grants.json');
const EVENTS_FILE = path.join(STATE_DIR, 'events.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

/* ── Garde anti-bascule : le serveur de test refuse de tourner hors mode test ── */
const config = JSON.parse(fs.readFileSync(OFFERS_FILE, 'utf8'));
if (String(config.mode) !== 'test') {
  console.error('[mock-server] REFUS : la config des offres (' + OFFERS_FILE + ') n\'est pas en mode "test".');
  process.exit(1);
}

fs.mkdirSync(STATE_DIR, { recursive: true });
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const sessions = readJson(SESSIONS_FILE, {});
const grants = readJson(GRANTS_FILE, {});
const events = readJson(EVENTS_FILE, []);
function persist() {
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2));
  fs.writeFileSync(GRANTS_FILE, JSON.stringify(grants, null, 2));
  fs.writeFileSync(EVENTS_FILE, JSON.stringify(events, null, 200));
}

/* Horloge de test : PASS_TEST_NOW fige "maintenant" pour tester les bornes J+n
   sans attendre. Absent → horloge reelle. */
const testNow = process.env.PASS_TEST_NOW ? new Date(process.env.PASS_TEST_NOW) : null;
function now() { return testNow ? new Date(testNow) : new Date(); }
const DAY_MS = 86400000;

function log(...a) { console.log('[mock-server]', ...a); }

/* ── Session / grant ── */
function createSession(offerKey, beachId) {
  const offer = config.offers.find((o) => o.key === offerKey);
  if (!offer) return { error: 'unknown_offer', status: 400 };
  const session_id = 'cs_test_' + crypto.randomBytes(12).toString('hex');
  sessions[session_id] = {
    session_id,
    offer: offer.key,
    amount: offer.amount,
    days: offer.days,
    currency: config.currency,
    beach_id: beachId || '',
    status: 'open',            // open | paid | declined | processing
    created_at: now().toISOString()
  };
  persist();
  return { session: sessions[session_id] };
}

function grantFor(session, email) {
  return {
    session_id: session.session_id,
    email: String(email || '').trim().toLowerCase(),
    offer: session.offer,
    days: session.days,
    beach_id: session.beach_id || '',
    granted_at: now().toISOString(),
    expires_at: new Date(now().getTime() + session.days * DAY_MS).toISOString(),
    revoked: false,
    revoked_at: null
  };
}

function stateFor(sessionId) {
  const g = grants[sessionId];
  if (!g) return { state: 'pending' };
  if (g.revoked) return { state: 'ended', email: g.email };
  const n = now().getTime();
  if (n >= new Date(g.expires_at).getTime()) return { state: 'expired', email: g.email };
  const dest = g.beach_id ? '/plages/' + g.beach_id + '/' : '/';
  return {
    state: 'paid',
    email: g.email,
    beach_id: g.beach_id,
    offer: g.offer,
    expires_at: g.expires_at,
    access_url: dest + '?restore=1'
  };
}

/* ── Webhook : idempotent par session_id (rejeu = 1 seul grant) ── */
function handleCheckoutCompleted(obj) {
  const payment_status = obj && obj.payment_status;
  if (payment_status !== 'paid') {
    return { received: true, granted: false, reason: 'payment_status_not_paid' };
  }
  const meta = (obj && obj.metadata) || {};
  const session_id = obj && obj.id;
  const email = (obj.customer_details && obj.customer_details.email) || meta.email || '';
  if (!session_id) return { received: true, granted: false, reason: 'no_session' };
  if (grants[session_id]) {
    return { received: true, granted: false, reason: 'deja_traite', existing: grants[session_id] };
  }
  const base = sessions[session_id] || { offer: meta.offer || 'pass_voyageur_7d', days: Number(meta.days) || 7, beach_id: meta.beach_id || '' };
  grants[session_id] = grantFor(base, email);
  persist();
  return { received: true, granted: true, grant: grants[session_id] };
}

function handleChargeRefunded(obj) {
  const session_id = (obj && obj.metadata && obj.metadata.session_id) || (obj && obj.session);
  if (!session_id || !grants[session_id]) return { received: true, revoked: false, reason: 'grant_introuvable' };
  grants[session_id].revoked = true;
  grants[session_id].revoked_at = now().toISOString();
  persist();
  return { received: true, revoked: true };
}

/* ── Faux checkout hébergé (allure Stripe, clairement marqué TEST) ── */
function mockCheckoutPage(session) {
  const offer = config.offers.find((o) => o.key === session.offer) || config.offers[0];
  const price = (offer.amount / 100).toFixed(2).replace('.', ',') + ' €';
  const AMP = String.fromCharCode(38);
  const ESC = {};
  ESC[AMP] = AMP + "amp;";
  ESC["<"] = AMP + "lt;";
  ESC[">"] = AMP + "gt;";
  ESC['"'] = AMP + "quot;";
  ESC["'"] = AMP + "#39;";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ESC[c] || c);
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Paiement test — ${esc(offer.title)}</title>
<style>
 :root{--bg:#f6f8fa;--card:#fff;--ink:#1a1f24;--mut:#5b6570;--brand:#635bff;--line:#e3e8ee;--err:#b42318;--testbar:#4a2b00}
 *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.5}
 .bar{background:var(--testbar);color:#ffd79a;text-align:center;font-size:.8rem;padding:8px 12px}
 .wrap{max-width:420px;margin:24px auto;padding:0 16px}
 .merchant{text-align:center;font-weight:700;margin-bottom:16px}
 .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
 .row{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px;font-size:.92rem}
 .row .amt{font-size:1.5rem;font-weight:800}
 label{display:block;font-size:.8rem;font-weight:700;color:var(--mut);margin:12px 0 6px}
 input{width:100%;min-height:46px;padding:12px;border:1px solid var(--line);border-radius:8px;font-size:1rem;font-family:inherit}
 input:focus{outline:2px solid var(--brand);outline-offset:1px}
 .pay{width:100%;min-height:48px;margin-top:18px;border:0;border-radius:8px;background:var(--brand);color:#fff;font-weight:700;font-size:1rem;cursor:pointer}
 .pay:disabled{opacity:.6}
 .err{color:var(--err);font-size:.86rem;margin-top:10px;min-height:1.2em}
 .test{margin-top:16px;background:var(--card);border:1px dashed var(--line);border-radius:12px;padding:14px}
 .test h3{margin:0 0 8px;font-size:.78rem;text-transform:uppercase;letter-spacing:.05em;color:var(--mut)}
 .test p{margin:4px 0;font-size:.82rem;color:var(--mut)}
 .test code{background:#eef1f6;border-radius:4px;padding:1px 5px;color:#1a1f24}
 .scen{display:grid;gap:8px;margin-top:10px}
 .scen button{min-height:40px;border:1px solid var(--line);border-radius:8px;background:#fff;cursor:pointer;font-size:.85rem;font-family:inherit}
</style></head><body>
<div class="bar">SIMULATEUR MODE TEST — aucun paiement réel, aucune donnée transmise à Stripe</div>
<div class="wrap">
  <div class="merchant">Sargasses Martinique</div>
  <div class="card">
    <div class="row"><span>${esc(offer.title)} · ${offer.days} jours</span><span class="amt">${price}</span></div>
    <div class="row" style="color:var(--mut);font-size:.8rem"><span>Accès à durée fixe, sans reconduction</span><span>${esc(config.currency.toUpperCase())}</span></div>
    <form id="payForm" novalidate>
      <label for="email">Email</label>
      <input id="email" type="email" autocomplete="email" placeholder="vous@exemple.com" required>
      <label for="card">Numéro de carte</label>
      <input id="card" inputmode="numeric" autocomplete="cc-number" placeholder="4242 4242 4242 4242" required>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div><label for="exp">Expiration</label><input id="exp" placeholder="12 / 34" required></div>
        <div><label for="cvc">CVC</label><input id="cvc" inputmode="numeric" placeholder="123" required></div>
      </div>
      <button class="pay" type="submit" id="payBtn">Payer ${price}</button>
      <div class="err" id="err" role="alert"></div>
    </form>
  </div>
  <div class="test">
    <h3>Cartes de test du simulateur</h3>
    <p><code>4242 4242 4242 4242</code> — paiement accepté (grant immédiat)</p>
    <p><code>4000 0000 0000 0002</code> — carte refusée (aucun accès)</p>
    <p><code>4000 0027 6000 3184</code> — 3-D Secure : aucun grant tant que le paiement n'est pas confirmé</p>
    <div class="scen">
      <button type="button" data-scn="ok">Simuler : paiement accepté</button>
      <button type="button" data-scn="declined">Simuler : carte refusée</button>
      <button type="button" data-scn="3ds">Simuler : 3-D Secure (attente)</button>
    </div>
  </div>
</div>
<script>
(function(){
  var session = ${JSON.stringify(session.session_id)};
  var back = '/merci-pass/?session_id=' + encodeURIComponent(session);
  var form = document.getElementById('payForm');
  var btn = document.getElementById('payBtn');
  var err = document.getElementById('err');
  function emailOk(v){ return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(v); }
  function send(scenario){
    err.textContent = '';
    var email = document.getElementById('email').value || '';
    if(!emailOk(email)){ err.textContent = 'Entrez un email valide pour recevoir l\\'accès.'; return; }
    btn.disabled = true; btn.textContent = 'Paiement…';
    fetch('/api/pass-checkout/pay', {method:'POST',headers:{'Content-Type':'application/json'},
      body: JSON.stringify({session_id:session, email:email, scenario:scenario})})
      .then(function(r){ return r.json().then(function(j){return {ok:r.ok,j:j};}); })
      .then(function(res){
        var j = res.j || {};
        if(!res.ok){
          btn.disabled = false; btn.textContent = 'Payer';
          err.textContent = j.error === 'card_declined'
            ? 'Carte refusée. Aucun accès n\\'a été ouvert — essayez une autre carte.'
            : (j.error || 'Paiement impossible.');
          return;
        }
        if(j.status === 'processing'){ window.location.href = back; return; }
        if(j.status === 'paid'){ window.location.href = j.redirect_url || back; return; }
        btn.disabled = false; btn.textContent = 'Payer';
        err.textContent = 'Etat inattendu.';
      })
      .catch(function(){ btn.disabled = false; btn.textContent = 'Payer'; err.textContent = 'Réseau indisponible. Réessayez.'; });
  }
  form.addEventListener('submit', function(e){ e.preventDefault(); send(document.getElementById('card').value.indexOf('4000 0000 0000 0002') === 0 ? 'declined' : 'ok'); });
  document.querySelectorAll('.scen button').forEach(function(b){ b.addEventListener('click', function(){ send(b.getAttribute('data-scn')); }); });
})();
</script>
</body></html>`;
}

/* ── HTTP ── */
function send(res, code, obj, headers) {
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}));
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (_) { resolve(null); } });
  });
}
function serveStatic(req, res, urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const route = url.pathname;
  try {
    /* La config des offres est servie depuis OFFERS_FILE (surcharge possible en test) :
       la page et l'API lisent toujours la MEME source, jamais deux versions divergentes. */
    if (req.method === 'GET' && route === '/api/pass-offers.json') {
      return fs.readFile(OFFERS_FILE, (err, buf) => {
        if (err) return send(res, 404, { error: 'offres_introuvables' });
        return send(res, 200, buf.toString(), { 'Content-Type': 'application/json; charset=utf-8' });
      });
    }

    if (req.method === 'GET' && (route === '/' || route.startsWith('/pass') || route.startsWith('/merci-pass'))) {
      return serveStatic(req, res, route);
    }

    /* Repli statique : les assets du site appeles par les pages du circuit
       (polices, etc.) doivent se charger, sinon la landing teste une version
       appauvrie de la vraie page. */
    if (req.method === 'GET' && /\.(css|js|mjs|json|svg|png|jpg|jpeg|ico|woff2|webmanifest|txt|xml)$/i.test(route)) {
      const probe = path.normalize(path.join(PUBLIC_DIR, route));
      if (probe.startsWith(PUBLIC_DIR) && fs.existsSync(probe) && fs.statSync(probe).isFile()) {
        return serveStatic(req, res, route);
      }
    }

    if (req.method === 'POST' && route === '/api/pass-checkout') {
      const body = await readBody(req);
      if (!body) return send(res, 400, { error: 'json_invalide' });
      if (!config.paywall_enabled) return send(res, 503, { error: 'paywall_desactive', reason: 'kill switch : offre non ouverte' });
      const r = createSession(body.offer, body.beach_id);
      if (r.error) return send(res, r.status, { error: r.error });
      log('session creee', r.session.session_id, r.session.offer);
      return send(res, 200, { session_id: r.session.session_id, checkout_url: '/mock-checkout?session=' + encodeURIComponent(r.session.session_id) });
    }

    if (req.method === 'GET' && route === '/mock-checkout') {
      const id = url.searchParams.get('session') || '';
      const s = sessions[id];
      if (!s) return send(res, 404, { error: 'session_inconnue' });
      return send(res, 200, mockCheckoutPage(s), { 'Content-Type': 'text/html; charset=utf-8' });
    }

    if (req.method === 'POST' && route === '/api/pass-checkout/pay') {
      const body = await readBody(req);
      if (!body || !body.session_id) return send(res, 400, { error: 'session_manquante' });
      const s = sessions[body.session_id];
      if (!s) return send(res, 404, { error: 'session_inconnue' });
      const scenario = body.scenario || 'ok';
      if (scenario === 'declined') {
        s.status = 'declined';
        persist();
        return send(res, 402, { error: 'card_declined', status: 'failed' });
      }
      if (scenario === '3ds') {
        /* Authentification forte en attente : AUCUN grant tant que paid n'est pas confirme. */
        s.status = 'processing';
        persist();
        return send(res, 200, { status: 'processing', redirect_url: '/merci-pass/?session_id=' + encodeURIComponent(s.session_id) });
      }
      s.status = 'paid';
      s.email = String(body.email || '').trim().toLowerCase();
      persist();
      const ev = {
        id: 'evt_test_' + crypto.randomBytes(8).toString('hex'),
        type: 'checkout.session.completed',
        created: Math.floor(now().getTime() / 1000),
        data: {
          object: {
            id: s.session_id,
            payment_status: 'paid',
            metadata: { offer: s.offer, beach_id: s.beach_id, days: String(s.days) },
            customer_details: { email: s.email }
          }
        }
      };
      events.push(ev);
      const result = handleCheckoutCompleted(ev.data.object);
      log('paiement accepte', s.session_id, 'granted=' + result.granted);
      return send(res, 200, { status: 'paid', redirect_url: '/merci-pass/?session_id=' + encodeURIComponent(s.session_id), granted: result.granted });
    }

    if (req.method === 'POST' && route === '/api/pass-webhook') {
      const ev = await readBody(req);
      if (!ev || !ev.type) return send(res, 400, { error: 'evenement_invalide' });
      events.push(ev);
      let out;
      if (ev.type === 'checkout.session.completed') out = handleCheckoutCompleted(ev.data && ev.data.object);
      else if (ev.type === 'charge.refunded') out = handleChargeRefunded(ev.data && ev.data.object);
      else out = { received: true, ignored: true };
      persist();
      return send(res, 200, out);
    }

    if (req.method === 'GET' && route === '/api/pass-status') {
      const id = url.searchParams.get('session_id') || '';
      return send(res, 200, stateFor(id));
    }

    if (req.method === 'POST' && route === '/api/pass-lookup') {
      const body = await readBody(req) || {};
      const email = String(body.email || '').trim().toLowerCase();
      const n = now().getTime();
      const rows = Object.values(grants).filter((g) => g.email === email && !g.revoked && n < new Date(g.expires_at).getTime());
      rows.sort((a, b) => new Date(b.expires_at) - new Date(a.expires_at));
      if (!rows.length) {
        const expired = Object.values(grants).some((g) => g.email === email && !g.revoked);
        return send(res, 200, { found: false, state: expired ? 'expired' : 'none' });
      }
      const g = rows[0];
      return send(res, 200, {
        found: true,
        offer: g.offer,
        expires_at: g.expires_at,
        beach_id: g.beach_id,
        access_url: (g.beach_id ? '/plages/' + g.beach_id + '/' : '/') + '?restore=1'
      });
    }

    if (req.method === 'POST' && route === '/api/pass-test/refund') {
      const body = await readBody(req) || {};
      const ev = { id: 'evt_test_refund_' + crypto.randomBytes(6).toString('hex'), type: 'charge.refunded', data: { object: { session: body.session_id, metadata: { session_id: body.session_id } } } };
      events.push(ev);
      const out = handleChargeRefunded(ev.data.object);
      persist();
      return send(res, 200, out);
    }

    if (req.method === 'POST' && route === '/api/pass-test/expire') {
      const body = await readBody(req) || {};
      const g = grants[body.session_id];
      if (!g) return send(res, 404, { error: 'grant_introuvable' });
      g.expires_at = new Date(now().getTime() - DAY_MS).toISOString();
      persist();
      return send(res, 200, { ok: true, grant: g });
    }

    if (req.method === 'POST' && route === '/api/pass-test/reset') {
      for (const k of Object.keys(sessions)) delete sessions[k];
      for (const k of Object.keys(grants)) delete grants[k];
      events.length = 0;
      persist();
      return send(res, 200, { ok: true });
    }

    if (req.method === 'GET' && route === '/_test/health') return send(res, 200, { ok: true, worker: 'pass-stripe-mock', mode: 'test' });

    return send(res, 404, { error: 'route_inconnue', route: route });
  } catch (e) {
    return send(res, 500, { error: 'erreur_interne', detail: String(e && e.message || e) });
  }
});

const PORT = Number(process.argv[2] || process.env.PORT || 8098);
server.listen(PORT, '127.0.0.1', () => {
  log('simulateur Stripe MODE TEST sur http://127.0.0.1:' + PORT + '/pass/  (aucune cle, aucun paiement reel)');
  if (testNow) log('horloge de test figee a', testNow.toISOString());
});