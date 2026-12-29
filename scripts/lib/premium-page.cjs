// scripts/lib/premium-page.cjs
// Génère la page /premium/ pour une région donnée.
//
// SOURCE DE VÉRITÉ DES PRIX : le serveur.
//   • public/api/mollie.php          → $passPrices (EUR/USD)
//   • public/api/mollie-lib.php      → mol_pass_prices() (grille de livraison)
//   • public/api/create-checkout.php → $ALLOWED_CENTS (anti-tampering)
//   • workers/sargagame/index.js     → PASS_PRICES / DAYS_TABLE
//   • workers/sg-payments/index.js   → PASS_PRICES (serveur de paiement Mollie)
// La parité est verrouillée par tests/unit/price-parity.test.cjs.
//
// Aucun secret n'est stocké ici ; la page appelle l'endpoint /api/mollie.php existant.
//
// ── OFFRE B2C VALIDÉE (2026-11-09) ───────────────────────────────────────────
//   trip7  → 7,99 €   / $8.99   (7 jours)
//   p30   → 14,99 €  / $16.99  (30 jours — produit mis en avant)
//   season→ 24,99 €  / $27.99  (210 jours)
// Montants identiques à ceux du worker de paiement EN PRODUCTION (sg-payments).
//
// ⚠️ 2026-11-09 — PLUS DE SURCHARGE USD DE HAUTE SAISON (+15 %).
// Elle a été retirée côté serveur : le montant affiché est EXACTEMENT le
// montant débité. Un client qui voyait « 16,99 $ (+15 %) » et payait 19,54 $
// avait une divergence affichage/débit — c'est exactement ce que cette
// suppression supprime.
'use strict';

const fs = require('fs');
const path = require('path');
const { resolvePublicAccuracy } = require('./regional-track-record.cjs');
const { oiStylesheetHref, COMMERCIAL_CSS } = require('./oi-commercial.cjs');
const { shareMetaTags } = require('./share-metadata.cjs');
const { formatObservationHtml, formatNextObservationLine } = require('./home-first.cjs');

const ROOT = path.resolve(__dirname, '..', '..');

// Passs B2C — paiement unique, JAMAIS d'abonnement.
//   eur : prix serveur exact (mollie.php $passPrices + workers/sg-payments).
//   usd : idem (serveur live PASS_PRICES).
//
// ⚠️ 2026-11-09 — le pass « SOS » (1 €, rapport 24 h) a été RETIRÉ du
// parcours client : il n'est plus affiché, plus vendu, plus créable côté
// serveur. La LIVRAISON des paiements `sos` DÉJÀ encaissés reste possible
// (backfill contrôlé + webhook) : encaisser sans livrer serait un trou de
// confiance. Ne pas réintroduire `sos` dans OFFERS.
const OFFERS = Object.freeze([
  { pass: 'trip7', cents: 799, cur: 'EUR', price: '7,99 €', days: 7 },
  { pass: 'p30',  cents: 1499, cur: 'EUR', price: '14,99 €', days: 30, best: true },
  { pass: 'season', cents: 2499, cur: 'EUR', price: '24,99 €', days: 210 },
]);

const USD_OFFERS = Object.freeze([
  { pass: 'trip7', cents: 899, cur: 'USD', price: '$8.99', days: 7 },
  { pass: 'p30',  cents: 1699, cur: 'USD', price: '$16.99', days: 30, best: true },
  { pass: 'season', cents: 2799, cur: 'USD', price: '$27.99', days: 210 },
]);

// Domaines à facturation USD (miroir de regions/*.json currency = "USD").
const USD_DOMAINS = Object.freeze([
  'sargassummiami.com',
  'sargassumpuntacana.com',
  'sargassumcancun.com',
  'sargazotulum.com',
  'sargassumbarbados.com',
]);

/**
 * Montant EFFECTIF débité (centimes).
 *
 * ⚠️ 2026-11-09 : il n'y a PLUS de surcharge USD de haute saison — le
 * serveur live facture le montant affiché. La fonction est conservée pour
 * l'API (tests, imports) mais renvoie le montant de catalogue tel quel.
 */
function effectiveCents(offer) {
  return offer.cents;
}

const T = {
  fr: {
    lang: 'fr',
    title: (n) => `Prévisions sargasses ${n} — Accès premium`,
    meta: (n, cur) => `Prévisions sargasses complètes, plage par plage, à ${n}. J+1 à J+7, alertes. À partir de ${cur === 'usd' ? '8,99 $' : '7,99 €'}.`,
    h1: (n) => `Vois l'état de chaque plage de ${n} avant d'y aller`,
    sub: 'Prévisions 7 jours · alertes push · carte satellite · sans publicité',
    inclH: 'Ce que ton pass ouvre',
    incl1: 'Prévision 7 jours, plage par plage',
    incl2: 'Alerte si ta plage bascule',
    incl3: 'Accès immédiat par email après le paiement',
    incl4: 'Carte satellite, sans publicité',
    veilleur: "Ton Veilleur lit l'observation satellite datée et te dit, plage par plage, où aller — sans jamais inventer un état.",
    heroCta: (p) => `Voir les passes — dès ${p}`,
    cmpH: 'Gratuit, pass ou Pro ?',
    cmpFree: 'Gratuit', cmpPass: 'Pass', cmpPro: 'Pro',
    cmpRows: [
      ['Verdict du jour, plage par plage', '✓', '✓', '✓'],
      ['Prévision 7 jours (J+1 à J+7)', '—', '✓', '✓'],
      ['Alerte si ta plage bascule', '—', '✓', '✓'],
      ['Accès immédiat par email', '—', '✓', '✓'],
      ['Pour hôtels et pros qui accueillent des voyageurs', '—', '—', '✓'],
    ],
    cmpNote: 'Le gratuit te dit où aller aujourd’hui. Le pass te dit où aller toute la semaine. Le Pro est fait pour les pros.',
    faqH: 'Questions avant de payer',
    faq: [
      ["C'est un abonnement ?", "Non. Tu paies une fois, l'accès dure 7, 30 ou 210 jours selon le pass choisi, puis il s'arrête. Aucune reconduction automatique, rien à résilier."],
      ["Quand est-ce que je reçois l'accès ?", "Juste après le paiement : ton accès part par email, à l'adresse que tu saisis ici. Garde cet email, c'est ta clé."],
      ["Et si l'observation satellite est ancienne ?", "Le verdict est suspendu et la date de l'observation reste affichée : aucun état n'est inventé, même pour les passes."],
      ["Quelle durée choisir ?", "Les trois passes ouvrent exactement les mêmes fonctions. 7 jours pour un séjour, 30 jours pour un mois sur place, 210 jours pour toute la saison."],
    ],
    inclSame: 'Les trois passes ouvrent exactement les mêmes fonctions — seule la durée change.',
    inclLimit: "Si l'observation satellite est ancienne, le verdict est suspendu : aucun état n'est inventé.",
    proofH: 'Pourquoi nous croire',
    proofStat: (pct, pairs, from, to, scope) => `À J+1, ${pct} % des statuts prévus correspondaient à l'observation satellite : ${pairs} comparaisons du ${from} au ${to}, périmètre ${scope}.`,
    proofSource: 'Chiffre du registre public de backtest, recalculé automatiquement.',
    proofLink: 'Méthode et limites :',
    proofLinkLabel: 'page fiabilité',
    proofNoNumbers: 'Aucun chiffre régional n’est affiché quand le registre ne couvre pas la région ou n’est pas à jour.',
    proofScope: 'Résultat agrégé sur ce périmètre, pas une garantie plage par plage.',
    cta: (p, d) => `Accéder — ${p} (${d} j)`,
    buy: (p, d) => `Obtenir l'accès ${d} jours — ${p}`,
    pay: (p, d) => `Payer ${p} — accès ${d} jours`,
    perDay: (p) => `soit ${p}/jour`,
    best: (p) => `${p}/jour — le séjour entier`,
    secure: 'Paiement sécurisé Mollie',
    recap: (p, d) => `Pass choisi : ${d} jours — ${p} · paiement unique, sans abonnement`,
    methods: 'Moyens de paiement acceptés',
    email: 'Ton email (pour recevoir l’accès)',
    bad: 'Entre un email valide.',
    pick: 'Choisis d’abord une offre.',
    err: 'Paiement impossible. Réessaie.',
    legal: 'Accès à durée fixe — sans reconduction automatique.',
    proBridge: (cur) => cur === 'usd' ? 'Tu accueilles des voyageurs ? Hôtel ou pro : Pro 89 $/mois ou 790 $/an →' : 'Tu accueilles des voyageurs ? Hôtel ou pro : Pro 79 €/mois ou 690 €/an →',
    offers: 'Offres et tarifs',
    skip: 'Aller au contenu',
    brand: 'Sargasses',
    emailPh: 'email@exemple.com',
  },
  en: {
    lang: 'en',
    title: (n) => `${n} sargassum forecasts — Premium access`,
    meta: (n, cur) => `Full sargassum forecasts, beach by beach, in ${n}. Day +1 to +7 and alerts. From ${cur === 'usd' ? '$8.99' : '€7.99'}.`,
    h1: (n) => `See the state of every ${n} beach before you go`,
    sub: '7-day forecasts · push alerts · satellite map · no ads',
    inclH: 'What your pass unlocks',
    incl1: '7-day forecast, beach by beach',
    incl2: 'Alert when your beach flips',
    incl3: 'Instant access by email after payment',
    incl4: 'Satellite map, no ads',
    veilleur: 'Your Watcher reads the dated satellite observation and tells you, beach by beach, where to go — never inventing a status.',
    heroCta: (p) => `See the passes — from ${p}`,
    cmpH: 'Free, pass or Pro?',
    cmpFree: 'Free', cmpPass: 'Pass', cmpPro: 'Pro',
    cmpRows: [
      ['Today’s verdict, beach by beach', '✓', '✓', '✓'],
      ['7-day forecast (day +1 to +7)', '—', '✓', '✓'],
      ['Alert when your beach flips', '—', '✓', '✓'],
      ['Instant access by email', '—', '✓', '✓'],
      ['For hotels and pros hosting travellers', '—', '—', '✓'],
    ],
    cmpNote: 'Free tells you where to go today. The pass tells you where to go all week. Pro is built for businesses.',
    faqH: 'Questions before you pay',
    faq: [
      ['Is this a subscription?', 'No. You pay once, access lasts 7, 30 or 210 days depending on the pass, then it stops. No automatic renewal, nothing to cancel.'],
      ['When do I get access?', 'Right after payment: your access is sent by email, to the address you enter here. Keep that email, it is your key.'],
      ['What if the satellite observation is old?', 'The verdict is paused and the observation date stays visible: no status is invented, even for passes.'],
      ['Which duration should I pick?', 'All three passes unlock exactly the same features. 7 days for a trip, 30 days for a month on site, 210 days for the whole season.'],
    ],
    inclSame: 'All three passes unlock exactly the same features — only the duration changes.',
    inclLimit: 'If the satellite observation is old, the verdict is paused: no status is invented.',
    proofH: 'Why trust us',
    proofStat: (pct, pairs, from, to, scope) => `At day +1, ${pct}% of forecast statuses matched the satellite observation: ${pairs} comparisons from ${from} to ${to}, scope ${scope}.`,
    proofSource: 'Figure from the public backtest record, recomputed automatically.',
    proofLink: 'Method and limits:',
    proofLinkLabel: 'reliability page',
    proofNoNumbers: 'No regional number is shown when the record does not cover the region or is out of date.',
    proofScope: 'Aggregate result over that scope, not a per-beach guarantee.',
    cta: (p, d) => `Access — ${p} (${d} days)`,
    buy: (p, d) => `Get ${d} days access — ${p}`,
    pay: (p, d) => `Pay ${p} — ${d} days access`,
    perDay: (p) => `that's ${p}/day`,
    best: (p) => `${p}/day — the whole stay`,
    secure: 'Secure Mollie payment',
    recap: (p, d) => `Selected pass: ${d} days — ${p} · one-time payment, no subscription`,
    methods: 'Accepted payment methods',
    email: 'Your email (to receive access)',
    bad: 'Enter a valid email.',
    pick: 'Choose an offer first.',
    err: 'Payment failed. Try again.',
    legal: 'Fixed-term access — no automatic renewal.',
    proBridge: (cur) => cur === 'usd' ? 'Do you host travellers? Hotel or pro: Pro $89/mo or $790/yr →' : 'Do you host travellers? Hotel or pro: Pro €79/mo or €690/yr →',
    offers: 'Offers and pricing',
    skip: 'Skip to content',
    brand: 'Sargassum',
    emailPh: 'email@example.com',
  },
  es: {
    lang: 'es',
    title: (n) => `Pronóstico de sargazo ${n} — Acceso premium`,
    meta: (n, cur) => `Pronósticos de sargazo completos, playa por playa, en ${n}. De J+1 a J+7 y alertas. Desde ${cur === 'usd' ? '$8.99' : '7,99 €'}.`,
    h1: (n) => `Ve el estado de cada playa de ${n} antes de ir`,
    sub: 'Pronóstico 7 días · alertas push · mapa satelital · sin publicidad',
    inclH: 'Lo que abre tu pase',
    incl1: 'Pronóstico de 7 días, playa por playa',
    incl2: 'Alerta si tu playa cambia',
    incl3: 'Acceso inmediato por email tras el pago',
    incl4: 'Mapa satelital, sin publicidad',
    veilleur: 'Tu Vigía lee la observación satelital fechada y te dice, playa por playa, dónde ir — sin inventar nunca un estado.',
    heroCta: (p) => `Ver los pases — desde ${p}`,
    cmpH: '¿Gratis, pase o Pro?',
    cmpFree: 'Gratis', cmpPass: 'Pase', cmpPro: 'Pro',
    cmpRows: [
      ['Veredicto del día, playa por playa', '✓', '✓', '✓'],
      ['Pronóstico de 7 días (J+1 a J+7)', '—', '✓', '✓'],
      ['Alerta si tu playa cambia', '—', '✓', '✓'],
      ['Acceso inmediato por email', '—', '✓', '✓'],
      ['Para hoteles y pros que reciben viajeros', '—', '—', '✓'],
    ],
    cmpNote: 'El gratis te dice dónde ir hoy. El pase te dice dónde ir toda la semana. El Pro es para profesionales.',
    faqH: 'Preguntas antes de pagar',
    faq: [
      ['¿Es una suscripción?', 'No. Pagas una vez, el acceso dura 7, 30 o 210 días según el pase, y luego se detiene. Sin renovación automática, nada que cancelar.'],
      ['¿Cuándo recibo el acceso?', 'Justo después del pago: tu acceso llega por email, a la dirección que escribes aquí. Guarda ese email, es tu clave.'],
      ['¿Y si la observación satelital es antigua?', 'El veredicto se suspende y la fecha de la observación sigue visible: no se inventa ningún estado, ni siquiera para los pases.'],
      ['¿Qué duración elegir?', 'Los tres pases abren exactamente las mismas funciones. 7 días para un viaje, 30 días para un mes en el lugar, 210 días para toda la temporada.'],
    ],
    inclSame: 'Los tres pases abren exactamente las mismas funciones — solo cambia la duración.',
    inclLimit: 'Si la observación satelital es antigua, el veredicto se suspende: no se inventa ningún estado.',
    proofH: 'Por qué confiar',
    proofStat: (pct, pairs, from, to, scope) => `A J+1, el ${pct} % de los estados previstos coincidió con la observación satelital: ${pairs} comparaciones del ${from} al ${to}, ámbito ${scope}.`,
    proofSource: 'Cifra del registro público de backtest, recalculada automáticamente.',
    proofLink: 'Método y límites:',
    proofLinkLabel: 'página de fiabilidad',
    proofNoNumbers: 'No se muestra ninguna cifra regional cuando el registro no cubre la región o no está actualizado.',
    proofScope: 'Resultado agregado en ese ámbito, no una garantía playa por playa.',
    cta: (p, d) => `Acceder — ${p} (${d} días)`,
    buy: (p, d) => `Obtener acceso ${d} días — ${p}`,
    pay: (p, d) => `Pagar ${p} — acceso ${d} días`,
    perDay: (p) => `es decir ${p}/día`,
    best: (p) => `${p}/día — toda la estancia`,
    secure: 'Pago seguro Mollie',
    recap: (p, d) => `Pase elegido: ${d} días — ${p} · pago único, sin suscripción`,
    methods: 'Métodos de pago aceptados',
    email: 'Tu email (para recibir el acceso)',
    bad: 'Ingresa un email válido.',
    pick: 'Elige primero una oferta.',
    err: 'Pago imposible. Vuelve a intentarlo.',
    legal: 'Acceso por tiempo fijo — sin renovación automática.',
    proBridge: (cur) => cur === 'usd' ? '¿Recibes viajeros? Hotel o pro: Pro 89 $/mes o 790 $/año →' : '¿Recibes viajeros? Hotel o pro: Pro 79 €/mes o 690 €/año →',
    offers: 'Ofertas y precios',
    skip: 'Ir al contenido',
    brand: 'Sargazo',
    emailPh: 'correo@ejemplo.com',
  },
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, String.fromCharCode(38,97,109,112))
    .replace(/</g, String.fromCharCode(38,108,116))
    .replace(/>/g, String.fromCharCode(38,103,116))
    .replace(/"/g, String.fromCharCode(38,113,117,111,116));
}
// Formate un montant en centimes pour la devise affichée.
function money(cents, cur, lang) {
  const v = cents / 100;
  if (cur === 'USD') return '$' + v.toFixed(2);
  if (lang === 'en') return '€' + v.toFixed(2);
  return v.toFixed(2).replace('.', ',') + ' €';
}



// BLOCS DE PRIX EMBARQUÉS (JSON) : la page choisit son catalogue selon le
// domaine. Le montant affiché EST le montant débité (plus de surcharge
// saisonnière depuis le 2026-11-09).
const CATALOGUE = {
  eur: OFFERS.map((o) => ({ pass: o.pass, cents: o.cents, cur: o.cur, price: o.price, days: o.days, best: !!o.best })),
  usd: USD_OFFERS.map((o) => ({ pass: o.pass, cents: o.cents, cur: o.cur, price: o.price, days: o.days, best: !!o.best })),
};

// ── INSTRUMENTATION CLIENT (2026-12-10) ─────────────────────────────────────
// Défaut mesuré : /premium/ n'émettait AUCUN événement client → « offre vue →
// offre choisie → clic acheter » était inmesurable (seul le côté serveur,
// metadata.source=web_premium sur les paiements Mollie, existait).
// Noms RÉUTILISÉS de l'écosystème (SG_FUNNEL_EVENTS, src/Sargasses_PROD.jsx) :
//   offre vue       → sg_pass_offer_view   (émis aussi par PassOffer/PremiumModal)
//   offre choisie   → sg_pass_cta          (clic sur un pass, comme dans l'app)
//   clic acheter    → sg_checkout_started  (début réel du paiement, tous providers)
// Deux puits EXISTANTS, jamais un troisième :
//   • GA4 de la région (regions/<id>.json ga4Id) UNIQUEMENT si le visiteur a
//     accepté la mesure (sg_cookie_consent === 'accepted', même clé que tout le
//     site ; cette page n'a pas de bandeau → pas d'acceptation = pas de GA4) ;
//   • capture first-party /collect.php (anonyme, zéro PII, cf. public/collect.php)
//     dans tous les cas.
// Zéro email, zéro donnée de carte, zéro identifiant de paiement dans les events.
function trackingScript(region, lang) {
  const ga4Raw = String((region && region.ga4Id) || '');
  const ga4Id = /^G-[A-Z0-9]{6,}$/.test(ga4Raw) ? ga4Raw : '';
  const regionId = JSON.stringify(String((region && region.id) || 'mq'));
  const ga4Stub = ga4Id
    ? `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',functionality_storage:'granted',security_storage:'granted',wait_for_update:500});
gtag('js',new Date());gtag('config',${JSON.stringify(ga4Id)},{transport_url:'https://www.google-analytics.com'});
if(sgConsent()){(function(){gtag('consent','update',{analytics_storage:'granted'});var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+${JSON.stringify(ga4Id)};document.head.appendChild(s);})();}
`
    : '';
  return `/* SG-ANALYTICS-START */
var SG_REGION=${regionId},SG_LANG=${JSON.stringify(lang)},SG_GA4=${JSON.stringify(ga4Id)};
function sgConsent(){try{return localStorage.getItem('sg_cookie_consent')==='accepted'}catch(_){return false}}
${ga4Stub}function sgTrack(ev,params){
  var p=params||{};p.lang=SG_LANG;p.region=SG_REGION;p.page='/premium/';
  try{if(SG_GA4&&sgConsent()&&typeof gtag==='function')gtag('event',ev,p)}catch(_){}
  try{
    var body=JSON.stringify({type:'premium_page',ev:ev,p:p,t:Date.now()});
    if(navigator.sendBeacon)navigator.sendBeacon('/collect.php',new Blob([body],{type:'application/json'}));
    else fetch('/collect.php',{method:'POST',headers:{'Content-Type':'application/json'},body:body,keepalive:true}).catch(function(){});
  }catch(_){}
}
/* SG-ANALYTICS-END */`;
}

// ── PREUVE PUBLIÉE (2026-12-11) ─────────────────────────────────────────────
// Défaut mesuré : /premium/ (la page d'achat) ne montrait AUCUNE preuve chiffrée
// et n'avait AUCUN lien vers le palmarès public /fiabilite/ — alors que le
// registre daté public/api/copernicus/track-record.json existe et que la page
// de fiabilité le publie déjà. Un visiteur prêt à payer ne pouvait pas vérifier
// pourquoi nous croire.
// RÈGLE : un seul chiffre, celui du registre, jamais recalculé ni arrondi ici ;
// aucune donnée inventée. Registre absent, périmé ou hors périmètre régional
// (resolvePublicAccuracy) → AUCUN chiffre, seulement le lien vers la méthode.
const RELIABILITY_SLUG = { fr: 'fiabilite', en: 'reliability', es: 'fiabilidad' };

function readTrackRecord(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root || ROOT, 'public', 'api', 'copernicus', 'track-record.json'), 'utf8'));
  } catch (_) {
    return null;
  }
}

function formatRecordDay(lang, iso) {
  const raw = String(iso);
  const d = new Date(raw + (/^\d{4}-\d{2}-\d{2}$/.test(raw) ? 'T12:00:00Z' : ''));
  if (isNaN(d)) return raw;
  return d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : lang === 'es' ? 'es-MX' : 'en-US', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function proofHtml(region, lang, trackRecord) {
  const Tl = T[lang] || T.fr;
  const href = '/' + (RELIABILITY_SLUG[lang] || 'fiabilite') + '/';
  const accuracy = resolvePublicAccuracy(trackRecord, region && region.id);
  const link = `<a href="${href}">${escapeHtml(Tl.proofLinkLabel)}</a>`;
  if (accuracy.available) {
    const j1 = accuracy.horizons['J+1'];
    const stat = Tl.proofStat(
      j1.statusMatchPct,
      Number(j1.pairs).toLocaleString(lang === 'fr' ? 'fr-FR' : lang === 'es' ? 'es-MX' : 'en-US'),
      formatRecordDay(lang, accuracy.window.from),
      formatRecordDay(lang, accuracy.window.to),
      accuracy.scopeLabel || ''
    );
    return `<section class="proof" aria-labelledby="proof-h">
    <h2 id="proof-h">${escapeHtml(Tl.proofH)}</h2>
    <p><strong>${escapeHtml(stat)}</strong></p>
    <p class="note">${escapeHtml(Tl.proofScope)}</p>
    <p class="note">${escapeHtml(Tl.proofSource)} ${escapeHtml(Tl.proofLink)} ${link}</p>
  </section>`;
  }
  return `<section class="proof" aria-labelledby="proof-h">
    <h2 id="proof-h">${escapeHtml(Tl.proofH)}</h2>
    <p class="note">${escapeHtml(Tl.proofNoNumbers)}</p>
    <p class="note">${escapeHtml(Tl.proofLink)} ${link}</p>
  </section>`;
}

// Comparatif Gratuit / Pass / Pro + objections (2026-12-22, front /premium/).
// Memes lignes auditees que le comparatif de la modale (TASK-P1-014) :
// verdict du jour gratuit, prevision 7 jours et alerte reservees au pass.
// Aucun prix nouveau : seuls les libelles, les prix vivent dans la grille.
function compareHtml(Tl) {
  const rows = Tl.cmpRows.map((r) => `<tr><th scope="row">${escapeHtml(r[0])}</th><td>${escapeHtml(r[1])}</td><td class="cmp-pass">${escapeHtml(r[2])}</td><td>${escapeHtml(r[3])}</td></tr>`).join('');
  return `<section class="cmp" aria-labelledby="cmp-h">
    <h2 id="cmp-h">${escapeHtml(Tl.cmpH)}</h2>
    <div class="cmp-wrap"><table class="cmp-table">
      <thead><tr><th scope="col"><span class="cmp-sr">${escapeHtml(Tl.cmpH)}</span></th><th scope="col">${escapeHtml(Tl.cmpFree)}</th><th scope="col" class="cmp-pass">${escapeHtml(Tl.cmpPass)}</th><th scope="col">${escapeHtml(Tl.cmpPro)}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="note">${escapeHtml(Tl.cmpNote)}</p>
  </section>`;
}

function faqHtml(Tl) {
  const items = Tl.faq.map((qa) => `<details class="faq-item"><summary>${escapeHtml(qa[0])}</summary><p>${escapeHtml(qa[1])}</p></details>`).join('');
  return `<section class="faq" aria-labelledby="faq-h">
    <h2 id="faq-h">${escapeHtml(Tl.faqH)}</h2>
    ${items}
  </section>`;
}

// Prix par jour affiche : cents/days arrondi au centime, jamais un prix
// invente (7,99/7 = 1,14 EUR/j ; 14,99/30 = 0,50 ; 24,99/210 = 0,12).
function perDayCents(offer) {
  return Math.round(offer.cents / offer.days);
}

// Offres rendues COTE SERVEUR (S3, 2026-12-20) : prix visibles au premier
// paint, sans JS et pour les crawlers — avant, la grille etait 100 % JS
// (prix invisibles tant que le script n'avait pas tourne). Le JS re-rend
// la meme grille selon le domaine (EUR/USD) et preselectionne le pass
// mis en avant : un seul temps, email + Payer immediatement actionnables.
function offersHtml(region, Tl, lang) {
  const offers = region.currency === 'USD' ? USD_OFFERS : OFFERS;
  return offers.map((o) => {
    const perDay = Tl.perDay(money(perDayCents(o), o.cur, lang));
    const badge = o.best ? `<span class="badge">${escapeHtml(Tl.best(money(perDayCents(o), o.cur, lang)))}</span>` : '';
    const daysLabel = o.days + (lang === 'en' ? ' days' : lang === 'es' ? ' días' : ' jours');
    return `<div class="offer${o.best ? ' best' : ''}">${badge}<div class="price">${escapeHtml(money(o.cents, o.cur, lang))}</div><div class="days">${escapeHtml(daysLabel)} · ${escapeHtml(perDay)}</div><button class="buy" aria-pressed="false" data-pass="${o.pass}" data-cents="${o.cents}" data-cur="${o.cur}">${escapeHtml(Tl.buy(money(o.cents, o.cur, lang), o.days))}</button></div>`;
  }).join('');
}

function buildPage(region, options) {
  const opts = options || {};
  const trackRecord = opts.trackRecord !== undefined ? opts.trackRecord : readTrackRecord(opts.root);
  const Tl = T[region.primaryLang] || T.fr;
  const lang = Tl.lang;
  const cur = region.currency === 'USD' ? 'usd' : 'eur';
  const catalogueJson = JSON.stringify(CATALOGUE);
  const usdDomainsJson = JSON.stringify(USD_DOMAINS);
  const analyticsJs = trackingScript(region, lang);
  const regionalOffers = region.currency === 'USD' ? USD_OFFERS : OFFERS;
  // Préselection serveur alignée sur le client : pass 7 jours par défaut
  // (mission #2234) ; badge « best » inchangé ; ?pass= reste prioritaire.
  const featuredOffer = regionalOffers.find((o) => o.pass === 'trip7') || regionalOffers[0];
  const firstPaintLabels = {};
  const firstPaintOffers = {};
  for (const o of regionalOffers) {
    firstPaintLabels[o.pass] = {
      recap: Tl.recap(money(o.cents, o.cur, lang), o.days),
      pay: Tl.pay(money(o.cents, o.cur, lang), o.days),
    };
    firstPaintOffers[o.pass] = { cents: o.cents, days: o.days };
  }
  const firstPaintJson = JSON.stringify(firstPaintOffers).replace(/</g, '\\u003c');
  const firstPaintRecapTemplate = JSON.stringify(Tl.recap('__PRICE__', '__DAYS__'));
  const firstPaintPayTemplate = JSON.stringify(Tl.pay('__PRICE__', '__DAYS__'));
  const firstPaintCurrency = JSON.stringify(region.currency === 'USD' ? 'USD' : 'EUR');
  const firstPaintLang = JSON.stringify(lang);

  return `<!DOCTYPE html>
<html lang="${Tl.lang}" data-oi-theme="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="description" content="${escapeHtml(Tl.meta(region.name, cur))}">
<link rel="canonical" href="https://${escapeHtml(region.domain || 'sargasses-martinique.com')}/premium/">
${shareMetaTags({ title: Tl.title(region.name), description: Tl.meta(region.name, cur), url: `https://${region.domain || 'sargasses-martinique.com'}/premium/`, domain: region.domain || 'sargasses-martinique.com', lang })}
<title>${escapeHtml(Tl.title(region.name))}</title>
<link rel="stylesheet" href="/fonts/fonts.css">
<link rel="stylesheet" href="${oiStylesheetHref()}">
<style>
${COMMERCIAL_CSS}
/* ── /premium/ : page d'achat des passes (tokens --oi-*, aucun prix ici) ── */
.sub{color:var(--oi-ink-2);font-size:var(--oi-t-lead);margin:0 0 var(--oi-s-3)}
.veilleur{color:var(--oi-ink-2);font-size:15px;line-height:1.55;margin:0 0 var(--oi-s-4);max-width:62ch}
.oi a.hero-cta{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:var(--oi-s-3) var(--oi-s-5);margin:0 0 var(--oi-s-4);border-radius:var(--oi-r-ctl);background:var(--oi-action);color:var(--oi-on-action);font-weight:800;font-size:15px;text-decoration:none}
.oi a.hero-cta:hover{background:var(--oi-action-2)}
.oi a.hero-cta:focus-visible,.pro-bridge:focus-visible,.proof a:focus-visible{outline:3px solid var(--oi-focus);outline-offset:2px}
@media (max-width:767px){.oi a.hero-cta{display:flex;width:100%;box-sizing:border-box}h1{font-size:clamp(26px,7.4vw,32px)}}
.incl,.proof,.cmp,.faq{background:var(--oi-surface-2);border:1px solid var(--oi-line);border-radius:var(--oi-r-card);padding:var(--oi-s-4);margin:var(--oi-s-4) 0}
.incl h2,.proof h2,.cmp h2,.faq h2{font-family:var(--oi-font-body);font-size:var(--oi-t-h3);font-weight:800;letter-spacing:-.01em;text-transform:none;margin:0 0 var(--oi-s-2)}
.incl ul{margin:0 0 var(--oi-s-3);padding:0;list-style:none;display:grid;gap:var(--oi-s-2)}
@media (min-width:640px){.incl ul{grid-template-columns:1fr 1fr}}
.incl li{margin:0;font-size:15px;font-weight:600;color:var(--oi-ink);padding-left:26px;position:relative;line-height:1.4}
.incl li::before{content:"✓";position:absolute;left:0;top:0;color:var(--oi-accent);font-weight:800}
.cmp-wrap{overflow-x:auto}
.cmp-table{width:100%;border-collapse:collapse;font-size:14px}
.cmp-table th,.cmp-table td{padding:10px 8px;border-bottom:1px solid var(--oi-line);text-align:center;color:var(--oi-ink-2);vertical-align:middle}
.cmp-table th[scope=row]{text-align:left;font-weight:600;color:var(--oi-ink);padding-left:0}
.cmp-table thead th{font-weight:800;color:var(--oi-ink);border-bottom:2px solid var(--oi-line-strong)}
.cmp-table .cmp-pass{background:var(--oi-accent-dim);color:var(--oi-ink);font-weight:800}
.cmp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.faq-item{border-top:1px solid var(--oi-line)}
.faq-item summary{display:flex;align-items:center;min-height:48px;padding:var(--oi-s-2) 0;font-weight:700;font-size:15px;color:var(--oi-ink);cursor:pointer}
.faq-item summary:focus-visible{outline:3px solid var(--oi-focus);outline-offset:2px}
.faq-item summary::after{content:"▾";margin-left:auto;padding-left:var(--oi-s-3);color:var(--oi-accent);font-weight:800}
.faq-item[open] summary::after{content:"▴"}
.faq-item p{margin:0 0 var(--oi-s-3);font-size:14px;line-height:1.55;color:var(--oi-ink-2)}
.proof a{display:inline-flex;align-items:center;min-height:44px}
.note{color:var(--oi-ink-2);font-size:14px;margin:var(--oi-s-2) 0 0}
.proof p{margin:var(--oi-s-2) 0 0}
.proof strong{color:var(--oi-ink);font-weight:800}
.proof a,.incl a{color:var(--oi-accent)}
.offers{display:grid;gap:var(--oi-s-3);margin:var(--oi-s-4) 0;scroll-margin-top:132px}
@media (min-width:768px){.offers{grid-template-columns:repeat(3,1fr)}}
.offer{position:relative;display:flex;flex-direction:column;gap:var(--oi-s-2);background:var(--oi-surface);border:1px solid var(--oi-line);border-radius:var(--oi-r-card);padding:var(--oi-s-5) var(--oi-s-4) var(--oi-s-4);box-shadow:var(--oi-shadow-1)}
.offer.best{border-color:var(--oi-accent);box-shadow:inset 0 0 0 1px var(--oi-accent),var(--oi-shadow-1)}
.offer.selected{border-color:#FFC72C;box-shadow:inset 0 0 0 2px #FFC72C,var(--oi-shadow-1)}
.price{font-family:var(--oi-font-mono);font-size:clamp(26px,7vw,34px);font-weight:700;line-height:1;color:var(--oi-ink);white-space:nowrap;letter-spacing:0;font-variant-numeric:tabular-nums}
.obs{margin:0 0 var(--oi-s-4);font-weight:700;font-size:14px;color:var(--oi-ink)}
.obs-next{display:block;margin-top:4px;font-weight:600;color:var(--oi-ink-2)}
.recap{margin:0;padding:var(--oi-s-3);border:2px solid var(--oi-gold);border-radius:var(--oi-r-ctl);background:var(--oi-surface);font-weight:800;font-size:15px;color:var(--oi-ink);white-space:nowrap;overflow-x:auto}
.methods{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0}
.methods .m{border:1px solid var(--oi-line-strong);border-radius:6px;padding:3px 8px;font-size:14px;font-weight:800;letter-spacing:.03em;color:var(--oi-ink);background:var(--oi-surface)}
.days{color:var(--oi-ink-3);font-size:14px}
.perday{color:var(--oi-ink-2);font-size:14px;font-weight:700}
.badge{position:absolute;top:calc(-1 * var(--oi-s-2));right:var(--oi-s-3);background:var(--oi-gold-bg);color:var(--oi-gold-ink);border:1px solid var(--oi-gold-deep);border-radius:var(--oi-r-pill);padding:var(--oi-s-1) var(--oi-s-3);font-size:14px;font-weight:800}
.hi{display:none;color:var(--oi-ink-3);font-size:14px;margin:-6px 0 10px}
.hi.on{display:block}
/* Specificite .oi button.buy : le reset .oi button:not(.oi-btn) du design
   system (0,2,1) ecrasait button.buy (0,1,1) — mesure live 2026-12-22,
   les 2 passes non preselectionnes avaient un fond transparent et ne
   ressemblaient pas a des boutons. */
.oi button.buy{width:100%;min-height:var(--oi-ctl-h);margin-top:auto;padding:var(--oi-s-3) var(--oi-s-4);border:2px solid var(--oi-action);border-radius:var(--oi-r-ctl);background:var(--oi-surface);color:var(--oi-action);font-weight:800;font-size:15px;cursor:pointer}
.oi button.buy:hover{background:var(--oi-accent-dim)}
.oi button.buy:focus-visible{outline:3px solid var(--oi-focus);outline-offset:2px}
/* .oi button.buy.active (0,3,1) : a egalite avec :hover, sinon le survol/tap
   du pass preselectionne ecrase le fond accent par accent-dim et le texte
   blanc devient illisible (capture live 2026-12-22, Miami 390 px). */
.oi button.buy.active{outline:3px solid #FFC72C;outline-offset:2px;background:var(--oi-accent);color:var(--oi-ink-invert)}
.oi button.buy.active::before{content:'✓ '}
.oi button.buy.active:hover{background:var(--oi-accent);color:var(--oi-ink-invert)}
button.buy:disabled{opacity:.6;cursor:not-allowed}
/* #msg vit DANS #payForm (sticky mobile) : mesure 2026-12-21, 390x844,
   /premium/ live — hors formulaire, l'erreur « email valide » s'affichait
   a y=1373 (viewport 844, scroll inchange) puis disparaissait apres 5 s :
   tap Payer = aucun retour visible, bouton mort apparent. Dans le sticky,
   elle apparait la ou l'utilisateur vient de taper. */
.msg{padding:var(--oi-s-3);border-radius:var(--oi-r-ctl);display:none;font-size:14px}
.msg.ok{background:var(--oi-ok-bg);color:var(--oi-ok);border:1px solid var(--oi-ok-line)}
.msg.err{background:var(--oi-bad-bg);color:var(--oi-bad);border:1px solid var(--oi-bad-line)}
#payForm{margin-top:var(--oi-s-5);display:grid;gap:var(--oi-s-2);max-width:560px}
/* S3 : email + Payer sticky en bas sur mobile — le bouton de paiement
   (avec prix) reste atteignable pendant le scroll des offres/preuves. */
@media (max-width:767px){#payForm{position:sticky;bottom:0;background:var(--oi-surface);border-top:1px solid var(--oi-line);padding:var(--oi-s-3) 0 calc(var(--oi-s-3) + env(safe-area-inset-bottom));z-index:5;transition:transform .25s ease,visibility .25s}}
/* Revue 2026-12-22 (mobile 390 px) : le sticky Payer (prix du pass
   preselectionne) etait visible des l'arrivee, AVANT les cartes (1er bouton
   pass y=867, pli 844) alors que le hero annonce le prix d'entree — effet
   appat. Presentation
   seulement : la barre attend hors ecran (.paybar-wait, posee par le script
   ci-dessous uniquement si IntersectionObserver existe) et se revele des
   que les cartes entrent dans le viewport ou qu'un pass est choisi.
   Prix, preselection, email et checkout inchanges. */
@media (max-width:767px){#payForm.paybar-wait{transform:translateY(calc(100% + 24px));visibility:hidden}}
@media (prefers-reduced-motion:reduce){#payForm{transition:none}}
#payForm .oi-field__label{font-size:14px}
#status{margin-top:var(--oi-s-3);font-size:14px;color:var(--oi-ink-3)}
.legal-note{margin-top:var(--oi-s-4);color:var(--oi-ink-3);font-size:14px}
/* S5 pont Pro : lien secondaire B2B sous le parcours pass, cible 44px. */
.pro-bridge{display:flex;align-items:center;min-height:44px;margin-top:var(--oi-s-3);font-size:14px;font-weight:700;color:var(--oi-accent-2);text-decoration:underline;text-underline-offset:3;line-height:1.35}
</style>
</head>
<body class="oi">
<a class="oi-skip" href="#main">${escapeHtml(Tl.skip)}</a>
<header class="oi-header">
  <div class="oi-header__row">
    <div class="oi-brand">
      <span class="oi-brand__mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3 15c3-4 6 2 9-2s6 2 9-2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 9c3-4 6 2 9-2s6 2 9-2" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg></span>
      <span class="oi-brand__name">${escapeHtml(Tl.brand)} ${escapeHtml(region.name)}</span>
    </div>
    <div class="oi-header__tools">
      <a class="oi-icon-btn" href="/offres/">${escapeHtml(Tl.offers)}</a>
      <a class="oi-icon-btn" href="/">${lang === 'fr' ? 'Retour à la carte' : lang === 'en' ? 'Back to map' : 'Volver al mapa'}</a>
    </div>
  </div>
</header>
<main id="main" class="oi-page">
  <h1>${escapeHtml(Tl.h1(region.name))}</h1>
  <p class="sub">${escapeHtml(Tl.sub)}</p>
  <p class="veilleur">${escapeHtml(Tl.veilleur)}</p>
  <div class="oi-alert oi-alert--dated" role="status"><span class="oi-alert__dot" aria-hidden="true"></span><p class="obs">${formatObservationHtml(opts.iso || null, lang)}${formatNextObservationLine(opts.iso || null, lang) ? `<span class="obs-next" data-testid="premium-next-observation">${escapeHtml(formatNextObservationLine(opts.iso || null, lang))}</span>` : ''}</p></div>
  <a class="hero-cta" href="#offers">${escapeHtml(Tl.heroCta(money((region.currency === 'USD' ? USD_OFFERS : OFFERS)[0].cents, region.currency === 'USD' ? 'USD' : 'EUR', lang)))}</a>
  <section class="incl" aria-labelledby="incl-h">
    <h2 id="incl-h">${escapeHtml(Tl.inclH)}</h2>
    <ul>
      <li>${escapeHtml(Tl.incl1)}</li>
      <li>${escapeHtml(Tl.incl2)}</li>
      <li>${escapeHtml(Tl.incl3)}</li>
      <li>${escapeHtml(Tl.incl4)}</li>
    </ul>
    <p class="note">${escapeHtml(Tl.inclSame)}</p>
    <p class="note">${escapeHtml(Tl.inclLimit)}</p>
  </section>
  <div class="offers" id="offers">${offersHtml(region, Tl, lang)}</div>
  ${proofHtml(region, lang, trackRecord)}
  <form id="payForm">
    <div id="msg" class="msg" role="status" aria-live="polite"></div>
    <p class="recap" id="passRecap" aria-live="polite">${escapeHtml(firstPaintLabels[featuredOffer.pass].recap)}</p>
    <label for="email" class="oi-field__label">${escapeHtml(Tl.email)}</label>
    <input type="email" id="email" required autocomplete="email" placeholder="${escapeHtml(Tl.emailPh)}" class="oi-input" style="box-sizing:border-box;width:100%">
    <button type="button" id="payBtn" class="oi-btn oi-btn--primary oi-btn--block">${escapeHtml(firstPaintLabels[featuredOffer.pass].pay)}</button>
    <script data-sg-premium-firstpaint>(function(){var L=${firstPaintJson};var p=null;try{p=new URLSearchParams(location.search).get('pass')}catch(_){}var k=Object.prototype.hasOwnProperty.call(L,p)?p:${JSON.stringify(featuredOffer.pass)};var v=L[k];var m=(v.cents/100).toFixed(2);var price=${firstPaintCurrency}==='USD'?'$'+m:(${firstPaintLang}==='en'?'€'+m:m.replace('.',',')+' €');var r=document.getElementById('passRecap');if(r)r.textContent=${firstPaintRecapTemplate}.replace('__DAYS__',String(v.days)).replace('__PRICE__',price);var b=document.getElementById('payBtn');if(b)b.textContent=${firstPaintPayTemplate}.replace('__DAYS__',String(v.days)).replace('__PRICE__',price);var c=document.querySelector('.buy[data-pass="'+k+'"]');if(c){c.classList.add('active');c.setAttribute('aria-pressed','true');var o=c.closest&&c.closest('.offer');if(o)o.classList.add('selected');}})();</script>
    <p class="note" style="margin:0">🔒 ${escapeHtml(Tl.secure)}</p>
    <p class="methods" aria-label="${escapeHtml(Tl.methods)}"><span class="m">VISA</span><span class="m">Mastercard</span><span class="m">CB</span></p>
  </form>
  <div id="status"></div>
  ${compareHtml(Tl)}
  ${faqHtml(Tl)}
  <p class="legal-note">${escapeHtml(Tl.legal)}</p>
  <a class="pro-bridge" id="proBridge" href="${lang === 'en' ? '/pro/en/pricing/' : lang === 'es' ? '/pro/es/pricing/' : '/pro/pricing/'}">${escapeHtml(Tl.proBridge(region.currency === 'USD' ? 'usd' : 'eur'))}</a>
</main>
<footer class="oi-foot">
  <div class="oi-foot__row">
    <span class="oi-foot__brand">${escapeHtml(Tl.brand)} ${escapeHtml(region.name)} · ${lang === 'fr' ? 'Météo marine Copernicus' : lang === 'en' ? 'Copernicus Marine weather' : 'Meteorología marina Copernicus'}</span>
    <a href="/offres/" style="color:var(--oi-accent-2)">${escapeHtml(Tl.offers)}</a>
    <a href="/" style="color:var(--oi-accent-2)">${lang === 'fr' ? 'Retour à la carte' : lang === 'en' ? 'Back to map' : 'Volver al mapa'}</a>
  </div>
</footer>
<script>
${analyticsJs}
const CATALOGUE = ${catalogueJson};
const USD_DOMAINS = ${usdDomainsJson};
const IS_USD = USD_DOMAINS.indexOf(String(location.hostname).toLowerCase()) !== -1;
const CUR = IS_USD ? 'usd' : 'eur';
const OFFERS = CATALOGUE[CUR];
function money(c){ const v = c / 100; return CUR === 'usd' ? '$' + v.toFixed(2) : (${JSON.stringify(lang)} === 'en' ? '€' + v.toFixed(2) : v.toFixed(2).replace('.', ',') + ' €'); }
function label(o){ return o.days + (${JSON.stringify(lang)} === 'en' ? ' days' : ${JSON.stringify(lang)} === 'es' ? ' días' : ' jours'); }
function buyLabel(o){ return ${JSON.stringify(Tl.buy('__PRICE__', '__DAYS__'))}.replace('__DAYS__', String(o.days)).replace('__PRICE__', money(o.cents)); }
function payLabel(o){ return ${JSON.stringify(Tl.pay('__PRICE__', '__DAYS__'))}.replace('__DAYS__', String(o.days)).replace('__PRICE__', money(o.cents)); }
function recapLabel(o){ return ${JSON.stringify(Tl.recap('__PRICE__', '__DAYS__'))}.replace('__DAYS__', String(o.days)).replace('__PRICE__', money(o.cents)); }
function perDayLabel(o){ return ${JSON.stringify(Tl.perDay('__PRICE__'))}.replace('__PRICE__', money(Math.round(o.cents / o.days))); }
function bestLabel(o){ return ${JSON.stringify(Tl.best('__PRICE__'))}.replace('__PRICE__', money(Math.round(o.cents / o.days))); }
const host = document.getElementById('offers');
host.innerHTML = OFFERS.map(function(o){
  return '<div class="offer ' + (o.best ? 'best' : '') + '">' +
    '<div class="price">' + money(o.cents) + '</div>' +
    '<div class="days">' + label(o) + ' · ' + perDayLabel(o) + '</div>' +
    '<button class="buy" aria-pressed="false" data-pass="' + o.pass + '" data-cents="' + o.cents + '" data-cur="' + o.cur + '">' + buyLabel(o) + '</button>' +
    (o.best ? '<span class="badge">' + bestLabel(o) + '</span>' : '') +
    '</div>';
}).join('');
// Offre vue : une fois, quand le storefront est rendu (même nom que PassOffer).
// Preselection par defaut = pass 7 jours (mission #2234 : « Pass 7 jours
// presélectionné ») — le défaut funnel présente le prix d'entrée, pas le
// pass 30 jours. Le badge « best » reste affiché sur p30 (meilleur prix
// par jour) ; aucun montant ni mécanisme checkout ne change. ?pass=
// reste prioritaire sur ce défaut.
var _featured = OFFERS.filter(function(o){ return o.pass === 'trip7'; })[0] || OFFERS[0];
// Choix transmis depuis /offres/ (?pass=trip7|p30|season) : whitelist
// stricte, toute autre valeur retombe sur le pass mis en avant. La
// preselection est visuelle uniquement — aucun droit accorde, le prix
// du bouton Payer suit le pass preselectionne (selectOffer ci-dessous).
var _passParam = null;
try { _passParam = new URLSearchParams(location.search).get('pass'); } catch (_) {}
var _preselected = (['trip7', 'p30', 'season'].indexOf(_passParam) !== -1
  ? OFFERS.filter(function(o){ return o.pass === _passParam; })[0]
  : null) || _featured;
sgTrack('sg_pass_offer_view', { segment: 'premium_page', model: 'oneprice', pass: _preselected.pass, cents: _preselected.cents, cur: _preselected.cur });
var _proBridge=document.getElementById('proBridge');if(_proBridge){_proBridge.addEventListener('click',function(){sgTrack('sg_b2b_open',{source:'premium_page',from:'premium_page_pro'})});}
const btn = document.getElementById('payBtn');
const email = document.getElementById('email');
const msg = document.getElementById('msg');
const recap = document.getElementById('passRecap');
let selected = null;
// S3 un temps : le pass choisi sur /offres/ (ou, a defaut, le pass mis
// en avant 30 jours) est preselectionne, le bouton Payer porte SON prix
// des l'arrivee — aucun clic d'offre impose avant l'email. La
// preselection n'emet AUCUN sg_pass_cta (seul un clic utilisateur
// l'emet, mesure inchangee).
function selectOffer(b, emit){
  document.querySelectorAll('.buy').forEach(function(b2){ b2.classList.remove('active'); b2.setAttribute('aria-pressed','false'); if (b2.closest && b2.closest('.offer')) b2.closest('.offer').classList.remove('selected'); });
  b.classList.add('active'); if (b.closest && b.closest('.offer')) b.closest('.offer').classList.add('selected');
  b.setAttribute('aria-pressed','true');
  selected = { pass: b.dataset.pass, cents: b.dataset.cents, cur: b.dataset.cur };
  var _o = OFFERS.filter(function(o){ return o.pass === b.dataset.pass; })[0];
  if (_o) { btn.textContent = payLabel(_o); if (recap) recap.textContent = recapLabel(_o); }
  if (emit) sgTrack('sg_pass_cta', { pass: b.dataset.pass, cents: Number(b.dataset.cents), segment: 'premium_page', source: 'premium_page', onsite: 1, method: 'card' });
}
// Email DÉJÀ CONNU (même origine, clé écrite par l'app à la capture) : le
// visiteur qui a laissé son email dans l'app ou sur une autre page du site ne
// le ressaisit pas ici — une étape de moins avant le paiement. Aucune donnée
// nouvelle, aucun envoi, aucune analytics : on relit une saisie du visiteur.
try{const _k=localStorage.getItem('sg_email')||'';if(_k)email.value=_k}catch(_){}
document.querySelectorAll('.buy').forEach(function(b) { b.addEventListener('click', function() {
  // Offre choisie : même événement que le CTA pass de l'app (intent + valeur).
  selectOffer(b, true);
}); });
var _initialBtn = document.querySelector('.buy[data-pass="' + _preselected.pass + '"]');
if (_initialBtn) selectOffer(_initialBtn, false);
// Barre de paiement mobile : masquee tant que les cartes n'ont pas ete vues
// (voir .paybar-wait). Reveal permanent des que #offers entre dans le
// viewport (scroll, ancre hero, arrivee #offers) ou qu'un pass est choisi.
// Sans IntersectionObserver, la barre reste visible comme avant (fail-open :
// jamais de caisse inatteignable).
(function(){
  var form = document.getElementById('payForm');
  if (!form || !window.matchMedia || !window.matchMedia('(max-width:767px)').matches) return;
  if (!('IntersectionObserver' in window)) return;
  // Arrivee avec un pass deja choisi sur /offres/ : le prix du bouton est
  // celui du choix du visiteur, la barre n'attend pas le scroll.
  if (_passParam && _preselected.pass === _passParam) return;
  form.classList.add('paybar-wait');
  var shown = false;
  function reveal(){ if (shown) return; shown = true; form.classList.remove('paybar-wait'); }
  // Seuil mesure live 2026-12-22 : a l'arrivee, le haut de #offers est deja
  // dans le viewport (top ~800 < 844) alors qu'aucune carte n'est lisible
  // au-dessus de la barre (1er bouton y=867). On revele quand le haut des
  // cartes passe au-dessus de la zone occupee par la barre (300 px bas).
  function offersSeen(){ var r = host.getBoundingClientRect(); return r.top < window.innerHeight - 300; }
  if (offersSeen()) { reveal(); return; }
  var io = new IntersectionObserver(function(entries){
    if (entries.some(function(en){ return en.isIntersecting || en.boundingClientRect.top < 0; })) { reveal(); io.disconnect(); }
  }, { threshold: 0, rootMargin: '0px 0px -300px 0px' });
  io.observe(host);
  window.addEventListener('scroll', function(){ if (offersSeen()) reveal(); }, { passive: true });
  document.querySelectorAll('.buy').forEach(function(b){ b.addEventListener('click', reveal); });
})();
function showMsg(text, type) {
  msg.textContent = text; msg.className = 'msg ' + type; msg.style.display = 'block';
  setTimeout(function(){ msg.style.display = 'none'; }, 5000);
}
// Entree dans le champ email : le navigateur soumet le formulaire (pas de
// bouton submit) et RECHARGE la page en perdant l'offre choisie et l'email.
// On intercepte la soumission pour rejouer exactement le clic sur #payBtn
// (memes gardes, memes messages, meme requete create_payment).
document.getElementById('payForm').addEventListener('submit', function(e){ e.preventDefault(); btn.click(); });
btn.addEventListener('click', async function() {
  if (!selected) { showMsg(${JSON.stringify(Tl.pick)}, 'err'); return; }
  if (!email.value || !email.value.includes('@')) { showMsg(${JSON.stringify(Tl.bad)}, 'err'); return; }
  // Mémorise l'email validé pour les prochaines visites (même clé que l'app).
  try{localStorage.setItem('sg_email', email.value.trim().toLowerCase())}catch(_){}
  // Clic acheter = début réel du paiement (même nom que PremiumModal/use-pay-gateway).
  sgTrack('sg_checkout_started', { plan: selected.pass, source: 'premium_page', provider: 'mollie' });
  btn.disabled = true; btn.textContent = ${JSON.stringify(lang === 'fr' ? 'Paiement...' : lang === 'en' ? 'Paying...' : 'Pagando...')};
  try {
    const r = await fetch('/api/mollie.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_payment',
        pass: selected.pass,
        cur: selected.cur,
        cents: Number(selected.cents),
        email: email.value,
        lang: ${JSON.stringify(lang)},
        metadata: { source: 'web_premium', region: ${JSON.stringify(region.id || 'mq')} }
      })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'payment failed');
    if (j.checkoutUrl) { window.location.href = j.checkoutUrl; }
    else throw new Error(j.error || 'no checkout url');
  } catch (e) { showMsg(${JSON.stringify(Tl.err)}, 'err'); btn.disabled = false; var _o2 = OFFERS.filter(function(o){ return selected && o.pass === selected.pass; })[0]; btn.textContent = _o2 ? payLabel(_o2) : ${JSON.stringify(Tl.secure)}; }
});
</script>
</body>
</html>`;
}

module.exports = { buildPage, trackingScript, OFFERS, USD_OFFERS, USD_DOMAINS, effectiveCents, money, perDayCents, offersHtml };
