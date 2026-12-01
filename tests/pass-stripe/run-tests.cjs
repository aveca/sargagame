/**
 * run-tests.cjs — Suite de tests du circuit Pass (Stripe MODE TEST)
 *
 * 100 % local : le simulateur mock-server.cjs tourne sur 127.0.0.1, sans cle
 * Stripe, sans reseau sortant, sans ecriture en base metier.
 *
 *   node tests/pass-stripe/run-tests.cjs
 *
 * Couvre le plan de tests :
 *   - kill switch (offre non ouverte -> aucun prix, aucun CTA, 503)
 *   - paiement avant email (landing sans champ email, checkout AVEC email)
 *   - grant seulement si payment_status = paid
 *   - idempotence du webhook (rejeu = 1 seul grant)
 *   - aucune reconduction / aucun abonnement
 *   - bornes d'expiration J+n (7 j et 30 j)
 *   - remboursement -> revocation, expiration, retrouver mon acces
 */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');
const SERVER = path.join(__dirname, 'mock-server.cjs');
const OFFERS = path.join(REPO, 'public', 'api', 'pass-offers.json');
const PASS_DIR = path.join(REPO, 'public', 'pass');
const MERCI_DIR = path.join(REPO, 'public', 'merci-pass');

const results = [];
let current = '';
function ok(name, cond, detail) { results.push({ name, pass: !!cond, detail: cond ? '' : detail }); }
async function test(name, fn) {
  current = name;
  try { await fn(); } catch (e) { ok(name, false, 'EXCEPTION ' + (e && e.message || e)); }
}

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'pass-stripe-')); }
function freePort() { return 9000 + Math.floor(Math.random() * 2000); }

function spawnServer(opts) {
  const port = freePort();
  const env = Object.assign({}, process.env, { PASS_STATE_DIR: opts.stateDir }, opts.env || {});
  if (opts.offers) env.PASS_OFFERS_FILE = opts.offers;
  const child = spawn(process.execPath, [SERVER, String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = 'http://127.0.0.1:' + port;
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('timeout demarrage serveur')), 15000);
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d.toString();
      if (buf.includes('simulateur') || buf.includes('REFUS')) clearTimeout(to);
      if (buf.includes('MODE TEST')) resolve({ base, child, stop: () => new Promise((r) => { child.kill(); setTimeout(r, 150); }) });
    });
    child.on('exit', (code) => { clearTimeout(to); reject(new Error('serveur sorti code ' + code + ' : ' + buf)); });
  });
}

const j = async (url, opts) => {
  const r = await fetch(url, opts);
  let body = null;
  try { body = await r.json(); } catch (_) { body = null; }
  return { status: r.status, body };
};
const post = (base, route, obj) => j(base + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj)
});
const get = (base, route) => j(base + route);
const read = (p) => fs.readFileSync(p, 'utf8');
const DAY = 86400000;

/* ── Config jetable « offre ouverte » pour les tests de circuit ── */
function openOffersFile() {
  const dir = tmpDir();
  const p = path.join(dir, 'pass-offers.json');
  const cfg = JSON.parse(read(OFFERS));
  cfg.paywall_enabled = true;              // uniquement pour les tests, jamais dans le depot
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2));
  return p;
}

(async () => {
  /* 1. Kill switch — config du depot (paywall ferme) */
  let srv;
  try {
    srv = await spawnServer({ stateDir: tmpDir() });   // config par defaut = depot
    const r = await post(srv.base, '/api/pass-checkout', { offer: 'pass_voyageur_7d', beach_id: 'anse-mitan' });
    ok('kill switch : checkout refuse quand l\'offre n\'est pas ouverte (503)', r.status === 503, 'status=' + r.status);
    const page = await (await fetch(srv.base + '/pass/')).text();
    ok('landing : bloc « offre en preparation » present', page.includes('id="paywall-off"'));
    ok('landing : aucun champ email (paiement AVANT email)', !/<input[^>]+type="email"/i.test(page));
    ok('landing : aucune URL de paiement live en dur', !/buy\.stripe\.com\//.test(page));
    ok('kill switch : comparatif (qui contient les prix) masque par defaut', /class="compare" id="compare" hidden/.test(page), 'comparatif non masque dans le HTML');
    ok('kill switch : sections tarifees masquees par defaut dans le HTML (fail-closed)',
      /<section id="offers" class="offers" hidden>/.test(page) && /<section class="compare" id="compare" hidden>/.test(page),
      'offres ou comparatif non masque(s) par defaut');
    await srv.stop();
  } catch (e) { ok('kill switch', false, e.message); }

  /* 2. Circuit complet — offre ouverte (config jetable) */
  const openOffers = openOffersFile();
  let sessionVoyageur = null, sessionSejour = null, sessionDeclined = null, session3ds = null, sessionRefund = null;
  try {
    srv = await spawnServer({ stateDir: tmpDir(), offers: openOffers });

    /* La page et l'API doivent lire la MEME config (pas de version divergente) */
    const served = await get(srv.base, '/api/pass-offers.json');
    ok('config servie : identique a celle utilisee par l API (surcharge de test)', served.body.paywall_enabled === true && served.body.offers.length === 2, JSON.stringify(served.body).slice(0, 120));
    const prices = await (await fetch(srv.base + '/api/pass-offers.json')).json();
    ok('config servie : 14,90 € / 19,90 € en cents', prices.offers.map((o) => o.amount).join(',') === '1490,1990', prices.offers.map((o) => o.amount).join(','));

    /* Creation de session */
    const c1 = await post(srv.base, '/api/pass-checkout', { offer: 'pass_voyageur_7d', beach_id: 'anse-mitan' });
    ok('checkout : session creee avec url de paiement', c1.status === 200 && /^cs_test_/.test(c1.body.session_id) && c1.body.checkout_url.includes('cs_test_'), JSON.stringify(c1.body));
    sessionVoyageur = c1.body.session_id;

    /* Faux checkout : email demande AU paiement, clairement marque test */
    const mock = await (await fetch(srv.base + c1.body.checkout_url)).text();
    ok('checkout : email demande au moment du paiement', /type="email"/.test(mock));
    ok('checkout : bandeau « simulateur mode test » visible', /SIMULATEUR MODE TEST/.test(mock));
    ok('checkout : cartes de test affichees (4242 / 0002 / 3DS)', mock.includes('4242 4242 4242 4242') && mock.includes('4000 0000 0000 0002'));

    /* Statuts avant paiement */
    const before = await get(srv.base, '/api/pass-status?session_id=' + sessionVoyageur);
    ok('avant paiement : etat pending (aucun acces)', before.body.state === 'pending');

    /* Landing statique : grille, pas d'abonnement, pas d'email */
    const landing = read(path.join(PASS_DIR, 'index.html'));
    ok('landing : les deux prix affiches (14,90 € / 19,90 €)', landing.includes('14,90 €') && landing.includes('19,90 €'));
    ok('landing : mention « sans reconduction automatique, sans abonnement »', /sans reconduction automatique, sans abonnement/.test(landing));
    const landingJs = read(path.join(PASS_DIR, 'pass.js'));
    ok('landing JS : aucun lien de paiement live / aucune cle', !/buy\.stripe\.com\/[a-zA-Z0-9]/.test(landingJs) && !/sk_live|rk_live|pk_live/.test(landingJs));
    ok('landing JS : CTA = « Bloquer mes previsions » non, « Debloquer mes previsions »', landingJs.includes('ébloquer mes prévisions'));
    ok('landing JS : kill switch masque aussi le comparatif (prix)', /compare\.hidden = true/.test(landingJs));

    /* Confirmation : poll borne (corrige la boucle infinie de /merci/) */
    const merciJs = read(path.join(MERCI_DIR, 'merci-pass.js'));
    ok('confirmation : nombre de tentatives plafonne (MAX_TRIES)', /MAX_TRIES\s*=\s*30/.test(merciJs));
    ok('confirmation : plafond dur en duree (HARD_STOP_MS)', /HARD_STOP_MS\s*=\s*90000/.test(merciJs));
    ok('confirmation : reponse non-JSON comptee comme echec (pas de boucle infinie)', /reponse non-JSON/.test(merciJs));

    /* Paiement accepte Voyageur */
    const p1 = await post(srv.base, '/api/pass-checkout/pay', { session_id: sessionVoyageur, email: 'Voyageur@Test.fr', scenario: 'ok' });
    ok('paiement accepte : reponse paid + grant cree', p1.status === 200 && p1.body.status === 'paid' && p1.body.granted === true, JSON.stringify(p1.body));
    const st1 = await get(srv.base, '/api/pass-status?session_id=' + sessionVoyageur);
    const g1 = st1.body;
    ok('statut : paid apres paiement', g1.state === 'paid');
    ok('grant : email normalise en minuscules', g1.email === 'voyageur@test.fr', String(g1.email));
    ok('grant : acces lie a la plage consultee (retour carte -> plage)', (g1.access_url || '').includes('/plages/anse-mitan/'), String(g1.access_url));

    /* Rejeu du webhook sur une session DEJA greentee au paiement : aucun doublon */
    const ev = {
      id: 'evt_replay_test', type: 'checkout.session.completed',
      data: { object: { id: sessionVoyageur, payment_status: 'paid', metadata: { offer: 'pass_voyageur_7d', beach_id: 'anse-mitan' }, customer_details: { email: 'voyageur@test.fr' } } }
    };
    const r1 = await post(srv.base, '/api/pass-webhook', ev);
    const r2 = await post(srv.base, '/api/pass-webhook', ev);
    const r3 = await post(srv.base, '/api/pass-webhook', ev);
    ok('webhook rejoue 3x sur session deja greentee : 0 nouveau grant',
      r1.body.granted === false && r2.body.granted === false && r3.body.granted === false
      && r1.body.reason === 'deja_traite' && r3.body.existing.granted_at === r1.body.existing.granted_at,
      JSON.stringify([r1.body.reason, r3.body.existing && r3.body.existing.granted_at]));

    /* Session greentee UNIQUEMENT par le webhook (paiement confirme cote Stripe),
       puis webhook rejoue : 1 seul grant, meme horodatage. */
    const cW = await post(srv.base, '/api/pass-checkout', { offer: 'pass_sejour_30d', beach_id: 'anse-mitan' });
    sessionSejour = cW.body.session_id;
    const evW = {
      id: 'evt_webhook_only', type: 'checkout.session.completed',
      data: { object: { id: sessionSejour, payment_status: 'paid', metadata: { offer: 'pass_sejour_30d', beach_id: 'anse-mitan' }, customer_details: { email: 'sejour@test.fr' } } }
    };
    const w1 = await post(srv.base, '/api/pass-webhook', evW);
    const w2 = await post(srv.base, '/api/pass-webhook', evW);
    ok('webhook seul : 1er appel greente', w1.body.granted === true, JSON.stringify(w1.body));
    ok('webhook seul rejoue 2x : aucun second grant',
      w2.body.granted === false && w2.body.reason === 'deja_traite'
      && w2.body.existing.granted_at === w1.body.grant.granted_at,
      JSON.stringify(w2.body));
    const stW = await get(srv.base, '/api/pass-status?session_id=' + sessionSejour);
    const duree = new Date(stW.body.expires_at).getTime() - new Date(stW.body.granted_at || w1.body.grant.granted_at).getTime();
    ok('webhook seul : duree = 30 j pour le Pass Sejour', Math.round(duree / DAY) === 30, String(duree));
    ok('webhook seul : email normalise', stW.body.email === 'sejour@test.fr', String(stW.body.email));
    const again = await get(srv.base, '/api/pass-status?session_id=' + sessionVoyageur);
    ok('webhook rejoue : expiration inchangee (pas de regenerate)', again.body.expires_at === g1.expires_at);

    /* Paiement refuse */
    const c2 = await post(srv.base, '/api/pass-checkout', { offer: 'pass_voyageur_7d' });
    sessionDeclined = c2.body.session_id;
    const d = await post(srv.base, '/api/pass-checkout/pay', { session_id: sessionDeclined, email: 'refus@test.fr', scenario: 'declined' });
    ok('carte refusee : 402 card_declined', d.status === 402 && d.body.error === 'card_declined', 'status=' + d.status);
    ok('carte refusee : AUCUN grant (etat pending)', (await get(srv.base, '/api/pass-status?session_id=' + sessionDeclined)).body.state === 'pending');

    /* 3-D Secure : attente, pas de grant */
    const c3 = await post(srv.base, '/api/pass-checkout', { offer: 'pass_sejour_30d' });
    session3ds = c3.body.session_id;
    const sec = await post(srv.base, '/api/pass-checkout/pay', { session_id: session3ds, email: '3ds@test.fr', scenario: '3ds' });
    ok('3-D Secure : redirige vers la confirmation SANS grant', sec.body.status === 'processing' && (await get(srv.base, '/api/pass-status?session_id=' + session3ds)).body.state === 'pending');

    /* Webhook avec paiement non confirme */
    const unpaid = await post(srv.base, '/api/pass-webhook', {
      id: 'evt_unpaid', type: 'checkout.session.completed',
      data: { object: { id: 'cs_test_unpaid', payment_status: 'unpaid', metadata: { offer: 'pass_voyageur_7d' } } }
    });
    ok('webhook payment_status != paid : aucun grant', unpaid.body.granted === false && unpaid.body.reason === 'payment_status_not_paid');

    /* Aucun abonnement */
    const noSub = [c1.body, p1.body, st1.body].every((o) => o && !('subscription' in o) && !('recurring' in o));
    ok('aucun objet abonnement dans les reponses (mode paiement unique)', noSub);
    const cfg = JSON.parse(read(OFFERS));
    ok('config : subscription=false et renewal=false', cfg.meta && cfg.meta.subscription === false && cfg.meta.subscription === false);
    ok('config : mode=test et paywall ferme par defaut (kill switch)', cfg.mode === 'test' && cfg.paywall_enabled === false);
    ok('config : aucun secret (cle/url live) dans le json public', !/sk_live|rk_live|pk_live/.test(read(OFFERS)));

    /* Retrouver mon acces */
    const look = await post(srv.base, '/api/pass-lookup', { email: 'VOYAGEUR@test.fr' });
    ok('retrouver mon acces : email trouve, url de reprise', look.body.found === true && (look.body.access_url || '').includes('/plages/anse-mitan/'), JSON.stringify(look.body));
    const lookNone = await post(srv.base, '/api/pass-lookup', { email: 'inconnu@test.fr' });
    ok('retrouver mon acces : email inconnu -> found=false', lookNone.body.found === false);

    /* Remboursement -> revocation */
    const rf = await post(srv.base, '/api/pass-test/refund', { session_id: sessionVoyageur });
    ok('remboursement : acces revoque (ended)', rf.body.revoked === true && (await get(srv.base, '/api/pass-status?session_id=' + sessionVoyageur)).body.state === 'ended');

    /* Expiration (session 3-D Secure : jamais greentee, forcee a la duree ecoulee) */
    const exp3ds = await post(srv.base, '/api/pass-test/expire', { session_id: session3ds });
    ok('expiration : session sans grant -> 404 (aucun accesa forcer)', exp3ds.status === 404, 'status=' + exp3ds.status);

    const ex = await post(srv.base, '/api/pass-test/expire', { session_id: sessionSejour });
    ok('expiration : etat expired apres la duree', ex.body.ok === true && (await get(srv.base, '/api/pass-status?session_id=' + sessionSejour)).body.state === 'expired');
    ok('confirmation : etat expired -> renvoi vers la page des Pass', /'expired'/.test(merciJs) && merciJs.includes("'/pass/'"));

    await srv.stop();
  } catch (e) { ok('circuit complet', false, e.message); }

  /* 3. Bornes d'expiration exactes (horloge figee) */
  const boundary = async (offerKey, baseISO, offsets, expect, label) => {
    const stateDir = tmpDir();
    let s;
    try {
      s = await spawnServer({ stateDir, offers: openOffers, env: { PASS_TEST_NOW: baseISO } });
      const c = await post(s.base, '/api/pass-checkout', { offer: offerKey, beach_id: 'anse-mitan' });
      await post(s.base, '/api/pass-checkout/pay', { session_id: c.body.session_id, email: 'bornes@test.fr', scenario: 'ok' });
      const st = await get(s.base, '/api/pass-status?session_id=' + c.body.session_id);
      await s.stop();
      const base = new Date(baseISO).getTime();
      const days = offerKey === 'pass_sejour_30d' ? 30 : 7;
      const expectedExpiry = new Date(base + days * DAY).toISOString();
      ok(label + ' : expires_at = J+' + days + ' exactement', st.body.expires_at === expectedExpiry, st.body.expires_at + ' != ' + expectedExpiry);
      const got = [];
      for (const off of offsets) {
        const s2 = await spawnServer({ stateDir, offers: openOffers, env: { PASS_TEST_NOW: new Date(base + off).toISOString() } });
        const r = await get(s2.base, '/api/pass-status?session_id=' + c.body.session_id);
        await s2.stop();
        got.push(r.body.state);
      }
      const fmtOff = (o) => (o % DAY === 0 ? 'J+' + (o / DAY) : 'J+' + (o / DAY).toFixed(3));
      ok(label + " : bornes [" + offsets.map(fmtOff).join(", ") + "] -> " + expect.join(","), JSON.stringify(got) === JSON.stringify(expect), JSON.stringify(got));
    } catch (e) { ok(label + ' bornes', false, e.message); } finally { if (s) await s.stop(); }
  };

  const MS = 1;
  await boundary('pass_voyageur_7d', '2026-06-01T10:00:00.000Z',
    [6 * DAY, 7 * DAY - 3600000, 7 * DAY - MS, 7 * DAY, 7 * DAY + MS],
    ['paid', 'paid', 'paid', 'expired', 'expired'], 'Pass Voyageur 7 j');
  await boundary('pass_sejour_30d', '2026-06-01T10:00:00.000Z',
    [29 * DAY, 30 * DAY - MS, 30 * DAY, 30 * DAY + MS],
    ['paid', 'paid', 'expired', 'expired'], 'Pass Sejour 30 j');

  /* ── Bilan ── */
  const failed = results.filter((r) => !r.pass);
  const line = '─'.repeat(78);
  console.log('\n' + line);
  console.log('PASS STRIPE (mode test) — ' + (results.length - failed.length) + '/' + results.length + ' verifications OK');
  console.log(line);
  for (const r of results) {
    console.log((r.pass ? '  OK   ' : '  FAIL ') + r.name);
    if (!r.pass && r.detail) console.log('         -> ' + r.detail);
  }
  console.log(line + '\n');
  process.exit(failed.length ? 1 : 0);
})();