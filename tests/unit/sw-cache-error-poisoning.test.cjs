#!/usr/bin/env node
'use strict';

// Contrat : le service worker ne met JAMAIS en cache une réponse en erreur.
//
// Pourquoi : le cache du SW est servi jusqu'au prochain bump de CACHE_NAME. Un 404
// HTML (ou un 500 transitoire pendant un déploiement) mis en cache pour une URL de
// navigation est ensuite servi HORS LIGNE à la place de la coquille SPA ; un 500 sur
// /data/beaches-list.json empoisonne les données offline. Le fichier public/sw.js
// énonce déjà la règle pour les assets statiques (« ne JAMAIS mettre en cache une
// erreur ») : ce test l'étend aux deux branches qui l'ignoraient (HTML et /data/).
//
// Exécuté dans une VM avec de faux `caches` / `fetch` : aucun réseau, aucun fichier réel.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const SW_PATH = path.join(ROOT, 'public', 'sw.js');
const SW_SOURCE = fs.readFileSync(SW_PATH, 'utf8');
// Nom du cache réel du SW (le stamp de build n'existe pas dans public/sw.js).
const SW_CACHE = (SW_SOURCE.match(/const CACHE_NAME = '([^']+)'/) || [])[1];
assert.ok(SW_CACHE, 'CACHE_NAME déclaré dans public/sw.js');

let checks = 0;
function check(condition, message) {
  checks++;
  if (!condition) throw new Error('FAIL ' + message);
  console.log('  OK ' + message);
}

const flush = () => new Promise(resolve => setImmediate(resolve));

/** Réponse factice minimale : ok/status + clone() qui produit une AUTRE référence. */
function response(status, body = '') {
  const res = {
    status,
    ok: status >= 200 && status < 300,
    body,
    clone() { return { status: this.status, ok: this.ok, body: this.body, cloned: true }; },
  };
  return res;
}

/**
 * Charge public/sw.js dans une VM avec des dépendances factices et retourne
 * les listeners enregistrés + la trace de tous les cache.put.
 */
function loadServiceWorker(fetchImpl, origin = 'https://sargasses-martinique.com') {
  const stores = new Map(); // nom du cache -> Map(url -> réponse)
  const puts = [];
  const storeFor = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };
  const key = req => (typeof req === 'string' ? req : req.url);
  const cacheFor = name => ({
    async match(req) { return storeFor(name).get(key(req)); },
    async put(req, res) { storeFor(name).set(key(req), res); puts.push({ cache: name, url: key(req), res }); },
    async addAll(list) { for (const u of list) storeFor(name).set(u, response(200, u)); },
  });
  const caches = {
    async open(name) { return cacheFor(name); },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(req) {
      for (const store of stores.values()) {
        const hit = store.get(key(req));
        if (hit) return hit;
      }
      return undefined;
    },
  };
  const listeners = {};
  const self = {
    location: { origin },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    skipWaiting() {},
    clients: { claim: async () => {}, matchAll: async () => [] },
  };
  const context = vm.createContext({
    self, caches, fetch: fetchImpl, URL,
    Response: { error: () => response(0, 'network-error') },
    setTimeout, clearTimeout, console, Promise,
  });
  vm.runInContext(SW_SOURCE, context);
  return { listeners, puts, stores };
}

async function dispatchFetch(listeners, url, method = 'GET', mode = 'navigate') {
  const request = { url, method, mode };
  let responded;
  const event = { request, respondWith(promise) { responded = promise; } };
  listeners.fetch[0](event);
  if (!responded) return { responded: false, response: undefined };
  return { responded: true, response: await responded };
}

async function main() {
  console.log('1) Navigation HTML : jamais une erreur en cache');
  {
    const sw = loadServiceWorker(async () => response(404, 'not found'), 'https://sargazotulum.com');
    const out = await dispatchFetch(sw.listeners, 'https://sargazotulum.com/beach/inconnue/');
    await flush();
    check(out.responded && out.response.status === 404, 'le 404 réseau est bien rendu en ligne');
    check(sw.puts.length === 0, 'un 404 HTML n est PAS mis en cache');
  }
  {
    const sw = loadServiceWorker(async () => response(500, 'boom'));
    await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/carte/');
    await flush();
    check(sw.puts.length === 0, 'un 500 HTML n est PAS mis en cache');
  }
  {
    const sw = loadServiceWorker(async () => response(200, '<html>ok</html>'));
    const out = await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/carte/');
    await flush();
    check(sw.puts.length === 1, 'un 200 HTML est mis en cache');
    check(sw.puts[0].res !== out.response, 'c est le clone qui est stocké, pas la réponse rendue');
  }
  {
    const sw = loadServiceWorker(async () => { throw new Error('offline'); }, 'https://sargassummiami.com');
    await cachesFrom(sw).open(SW_CACHE).then(c => c.put('/index.html', response(200, 'shell')));
    const out = await dispatchFetch(sw.listeners, 'https://sargassummiami.com/plage/x/?demo=1');
    check(out.responded && out.response.body === 'shell', 'hors ligne : la coquille SPA est servie');
    check(sw.puts.length === 0, 'hors ligne : rien n est mis en cache');
  }

  console.log('2) Données /data/ : jamais une erreur en cache');
  {
    const sw = loadServiceWorker(async () => response(500, 'boom'));
    await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/data/beaches-list.json');
    await flush();
    check(sw.puts.length === 0, 'un 500 /data/ n est PAS mis en cache');
  }
  {
    const sw = loadServiceWorker(async () => response(200, '{"beaches":[]}'));
    await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/data/beaches-list.json');
    await flush();
    check(sw.puts.length === 1, 'un 200 /data/ est mis en cache');
  }
  {
    const cached = response(200, '{"cached":true}');
    const sw = loadServiceWorker(async () => { throw new Error('offline'); });
    await cachesFrom(sw).open(SW_CACHE).then(c => c.put('https://sargasses-martinique.com/data/beaches-list.json', cached));
    const out = await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/data/beaches-list.json');
    check(out.response === cached, 'hors ligne : la dernière copie valide est servie');
    check(sw.puts.length === 0, 'hors ligne : aucun put');
  }

  console.log('3) API /api/ : network-first conservé, jamais une erreur en cache');
  {
    const sw = loadServiceWorker(async () => response(200, '{"fresh":true}'));
    await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/api/copernicus/sargassum.json');
    await flush();
    check(sw.puts.length === 1, 'un 200 /api/ met le cache à jour');
  }
  {
    const sw = loadServiceWorker(async () => response(503, 'unavailable'));
    const out = await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/api/copernicus/sargassum.json');
    await flush();
    check(out.response.status === 503, 'le 503 réseau est rendu (comportement inchangé)');
    check(sw.puts.length === 0, 'un 503 /api/ n est PAS mis en cache');
  }
  {
    const cached = response(200, '{"cached":true}');
    const sw = loadServiceWorker(async () => { throw new Error('offline'); });
    await cachesFrom(sw).open(SW_CACHE).then(c => c.put('https://sargasses-martinique.com/api/copernicus/sargassum.json', cached));
    const out = await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/api/copernicus/sargassum.json');
    check(out.response === cached, 'hors ligne : l API sert la copie en cache');
  }

  console.log('4) Assets statiques : contrat existant préservé');
  {
    const sw = loadServiceWorker(async () => response(404, 'gone'));
    await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/assets/app-abc.js');
    check(sw.puts.length === 0, 'un 404 d asset n est PAS mis en cache');
  }
  {
    const sw = loadServiceWorker(async () => response(200, 'js'));
    await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/assets/app-abc.js');
    await flush();
    check(sw.puts.length === 1, 'un 200 d asset est mis en cache');
  }

  console.log('5) Un changement de public/sw.js doit bumper CACHE_NAME (stamp-sw-hash)');
  {
    const stamp = fs.readFileSync(path.join(ROOT, 'scripts', 'stamp-sw-hash.cjs'), 'utf8');
    const extras = stamp.match(/for \(const extra of \[([^\]]*)\]\)/);
    check(Boolean(extras), 'la liste des entrées hachées est déclarée');
    check(extras[1].includes("'public/sw.js'"), 'public/sw.js fait partie du hash → activate purge l ancien cache');
  }

  console.log('6) Cross-origin jamais intercepté, coquille réservée aux navigations');
  {
    // Cas mesuré en prod 2026-12-21 (fiche Salines) : gtag tombait dans la
    // branche HTML et recevait la coquille SPA text/html → erreur MIME.
    const sw = loadServiceWorker(async () => { throw new Error('offline'); });
    await cachesFrom(sw).open(SW_CACHE).then(c => c.put('/index.html', response(200, 'shell')));
    const out = await dispatchFetch(sw.listeners, 'https://www.googletagmanager.com/gtag/js?id=G-X', 'GET', 'no-cors');
    check(out.responded === false, 'gtag cross-origin : le SW ne répond pas (navigateur direct)');
    check(sw.puts.length === 0, 'gtag cross-origin : rien en cache');
  }
  {
    const sw = loadServiceWorker(async () => response(200, '{"temp":28}'));
    const out = await dispatchFetch(sw.listeners, 'https://api.open-meteo.com/v1/forecast?latitude=14.6', 'GET', 'cors');
    await flush();
    check(out.responded && out.response.status === 200, 'Open-Meteo cross-origin : network-first préservé');
  }
  {
    const sw = loadServiceWorker(async () => { throw new Error('offline'); });
    await cachesFrom(sw).open(SW_CACHE).then(c => c.put('/index.html', response(200, 'shell')));
    const out = await dispatchFetch(sw.listeners, 'https://sargasses-martinique.com/quelque-chose.json', 'GET', 'cors');
    check(out.responded && out.response.body !== 'shell', 'non-navigation same-origin hors ligne : pas de coquille HTML');
  }

  console.log(`\nSW_CACHE_ERROR_POISONING=PASS (${checks} assertions)`);
}

// Petit utilitaire : reconstruit un cache nommé à partir de l environnement d une VM
// (réutilise les mêmes faux `caches` que le SW chargé, sans exposer de global mutable).
function cachesFrom(sw) {
  return {
    async open(name) {
      const store = sw.stores.get(name) || new Map();
      sw.stores.set(name, store);
      return {
        async match(req) { return store.get(typeof req === 'string' ? req : req.url); },
        // Amorçage du cache préexistant : ne compte PAS comme un put du service worker.
        async put(req, res) { store.set(typeof req === 'string' ? req : req.url, res); },
      };
    },
  };
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
