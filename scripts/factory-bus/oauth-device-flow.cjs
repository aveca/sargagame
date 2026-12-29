'use strict';

// ============================================================================
// OAuth Device Flow — adaptateur pont MCP Factory Mission Bus
// RFC 8628 (Device Authorization Grant) + refresh_token (RFC 6749)
// Stocke le refresh token localement (permissions 0600), jamais dans chat/Git.
// Aucun secret en dur ; le client_id est obtenu par enregistrement dynamique.
// ============================================================================

const fs = require('fs');
const path = require('path');
const os = require('os');

const BASE = 'https://factory-mission-bus.m4ngo.workers.dev';
const TOKEN_ENDPOINT = BASE + '/oauth/token';
const DEVICE_AUTH_ENDPOINT = BASE + '/oauth/device_authorization';
const REGISTER_ENDPOINT = BASE + '/oauth/register';

const STATE_DIR = path.join(process.env.FACTORY_MISSION_BUS_ROOT || 'C:\\factory', 'state');
const TOKEN_FILE = path.join(STATE_DIR, 'oauth-refresh-token.json');
const CLIENT_FILE = path.join(STATE_DIR, 'oauth-client.json');
const SCOPES = 'missions:read missions:update missions:proof offline_access';

// ---------------------------------------------------------------- helpers --

function ensureStateDir() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeJsonFileStrict(file, data) {
  ensureStateDir();
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8' });
  try { fs.chmodSync(tmp, 0o600); } catch (e) { /* Windows peut ignorer */ }
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch (e) { /* Windows peut ignorer */ }
}

// ------------------------------------------------------ client registration --

/**
 * Enregistre (ou réutilise) un client OAuth public sur le pont.
 * Retourne { clientId }.
 */
function ensureClient() {
  const existing = readJsonFile(CLIENT_FILE);
  if (existing && existing.client_id) {
    return { clientId: existing.client_id, fromCache: true };
  }

  // Registration dynamique (RFC 7591). token_endpoint_auth_method: none = client public.
  // NOTE: cette fonction est appelée hors de tout contexte secret ; le client_id
  // n'est pas un secret (il est public par conception OAuth).
  let clientId = null;
  try {
    const resp = fetch(REGISTER_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Factory Mission Bus Local Adapter',
        grant_types: ['urn:ietf:params:oauth:grant-type:device_code', 'refresh_token'],
        response_types: ['code'],
        scope: SCOPES,
        token_endpoint_auth_method: 'none',
        redirect_uris: ['http://localhost:12345/callback']
      })
    });
    if (resp.ok) {
      const body = resp.json ? resp.json() : JSON.parse(resp.body || '{}');
      clientId = body.client_id;
      writeJsonFileStrict(CLIENT_FILE, {
        client_id: clientId,
        client_name: body.client_name,
        redirect_uris: body.redirect_uris,
        grant_types: body.grant_types,
        scope: body.scope,
        registered_at: new Date().toISOString()
      });
    }
  } catch (e) {
    // fetch peut ne pas être disponible dans certains contextes ; on tente un fallback ci-dessous.
  }

  if (!clientId) {
    throw new Error('Impossible d\'enregistrer le client OAuth sur le pont MCP (fetch indisponible ou échec réseau)');
  }
  return { clientId, fromCache: false };
}

// ------------------------------------------------------- device code request --

/**
 * Demande un device code au pont (RFC 8628).
 * Retourne { device_code, user_code, verification_uri, verification_uri_complete, expires_in, interval }
 */
function requestDeviceCode(clientId) {
  const resp = fetch(DEVICE_AUTH_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, scope: SCOPES }).toString()
  });
  if (!resp.ok) {
    throw new Error('Échec demande device code: HTTP ' + resp.status);
  }
  return resp.json ? resp.json() : JSON.parse(resp.body || '{}');
}

// ------------------------------------------------------- token polling ------

/**
 * Poll le token endpoint pour échanger le device_code contre un access_token
 * + refresh_token. Bloquant jusqu'à approbation ou expiration.
 * Retourne { access_token, refresh_token, expires_in, token_type }
 */
function pollForToken(deviceCode, intervalSec, maxWaitSec = 850) {
  const start = Date.now();
  const maxWaitMs = maxWaitSec * 1000;
  const intervalMs = (intervalSec || 5) * 1000;

  while (Date.now() - start < maxWaitMs) {
    try {
      const resp = fetch(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          device_code: deviceCode,
          client_id: ensureClient().clientId
        }).toString()
      });

      if (resp.ok) {
        const body = resp.json ? resp.json() : JSON.parse(resp.body || '{}');
        if (body.access_token) {
          return body;
        }
        // autorisation en attente ou refus utilisateur
        if (body.error === 'authorization_pending') {
          // continuer à poller
        } else if (body.error === 'slow_down') {
          // augmenter l'intervalle
        } else if (body.error === 'access_denied') {
          throw new Error('Autorisation refusée par l\'utilisateur (access_denied)');
        } else if (body.error === 'expired_token') {
          throw new Error('Device code expiré — redemander un nouveau code');
        } else {
          throw new Error('Erreur token endpoint: ' + body.error);
        }
      } else if (resp.status === 400) {
        const body = resp.json ? resp.json() : JSON.parse(resp.body || '{}');
        if (body.error === 'authorization_pending') {
          // continuer
        } else if (body.error === 'expired_token') {
          throw new Error('Device code expiré');
        } else {
          throw new Error('Erreur token endpoint (400): ' + body.error);
        }
      }
    } catch (e) {
      if (e.message && (e.message.includes('autorisation refusée') || e.message.includes('expired_token'))) {
        throw e;
      }
      // erreur transitoire, on continue à poller
    }

    // Attendre l'intervalle avant le prochain poll (non-bloquant dans ce module,
    // l'appelant gère la temporisation s'il appelle en boucle).
    // Ici on retourne un statut "en attente" pour que l'appelant décide.
    return { pending: true, reason: 'authorization_pending' };
  }

  throw new Error("Délai d'attente dépassé pour approbation device flow");
}

/**
 * Tente un seul poll du token endpoint (non bloquant).
 * Retourne { tokens } ou { pending: true }.
 */
function tryTokenExchange(deviceCode) {
  const clientId = ensureClient().clientId;
  const resp = fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: deviceCode,
      client_id: clientId
    }).toString()
  });

  if (!resp.ok) {
    const body = resp.json ? resp.json() : JSON.parse(resp.body || '{}');
    if (body.error === 'authorization_pending' || body.error === 'slow_down') {
      return { pending: true, reason: body.error };
    }
    if (body.error === 'access_denied') {
      return { error: 'access_denied' };
    }
    if (body.error === 'expired_token') {
      return { error: 'expired_token' };
    }
    return { pending: true, reason: 'http_' + resp.status };
  }

  const body = resp.json ? resp.json() : JSON.parse(resp.body || '{}');
  if (body.access_token && body.refresh_token) {
    // Stocker le refresh token LOCALMENTE (0600), jamais dans chat/Git.
    writeJsonFileStrict(TOKEN_FILE, {
      refresh_token: body.refresh_token,
      access_token: body.access_token,
      expires_in: body.expires_in,
      token_type: body.token_type,
      obtained_at: new Date().toISOString(),
      scope: SCOPES
    });
    return { tokens: body };
  }
  return { pending: true, reason: 'no_tokens' };
}

// ------------------------------------------------------- refresh token ------

/**
 * Lit le refresh token stocké localement.
 * Retourne { refresh_token } ou null si absent.
 */
function getStoredRefreshToken() {
  const data = readJsonFile(TOKEN_FILE);
  if (!data || !data.refresh_token) return null;
  return { refresh_token: data.refresh_token, access_token: data.access_token, obtained_at: data.obtained_at };
}

/**
 * Rafraîchit l'access token via le refresh token stocké (RFC 6749).
 * Retourne { access_token, refresh_token, expires_in } ou null en échec.
 */
function refreshAccessToken() {
  const stored = getStoredRefreshToken();
  if (!stored) return null;

  try {
    const resp = fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: stored.refresh_token,
        client_id: ensureClient().clientId,
        scope: SCOPES
      }).toString()
    });

    if (!resp.ok) return null;
    const body = resp.json ? resp.json() : JSON.parse(resp.body || '{}');
    if (body.access_token) {
      // Mettre à jour le stockage local
      const newRefresh = body.refresh_token || stored.refresh_token;
      writeJsonFileStrict(TOKEN_FILE, {
        refresh_token: newRefresh,
        access_token: body.access_token,
        expires_in: body.expires_in,
        token_type: body.token_type,
        obtained_at: new Date().toISOString(),
        scope: SCOPES,
        refreshed_from: stored.refresh_token ? 'refresh' : 'initial'
      });
      return { access_token: body.access_token, refresh_token: newRefresh, expires_in: body.expires_in };
    }
  } catch (e) {
    return null;
  }
  return null;
}

/**
 * Obtient un access token valide (rafraîchit si nécessaire).
 * Retourne { access_token } ou null.
 */
function getAccessToken() {
  const refreshed = refreshAccessToken();
  if (refreshed) return { access_token: refreshed.access_token };
  const stored = getStoredRefreshToken();
  if (stored && stored.access_token) return { access_token: stored.access_token };
  return null;
}

// ----------------------------------------------------------- MCP bridge ---

/**
 * Appelle une méthode MCP sur le pont avec bearer token.
 * @param {string} method - nom de la méthode MCP (ex: "missions/list")
 * @param {Object} params - paramètres de la requête
 * @returns {Object} réponse JSON du pont
 */
function mcpCall(method, params = {}) {
  const token = getAccessToken();
  if (!token) {
    throw new Error('Aucun access token disponible — appareil non approuvé ou refresh token expiré');
  }

  const resp = fetch(BASE + '/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token.access_token
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: method,
      params: params
    })
  });

  if (!resp.ok) {
    throw new Error('Échec appel MCP ' + method + ': HTTP ' + resp.status);
  }
  return resp.json ? resp.json() : JSON.parse(resp.body || '{}');
}

// ---------------------------------------------------------------- exports --

module.exports = {
  BASE,
  SCOPES,
  TOKEN_FILE,
  CLIENT_FILE,
  ensureClient,
  requestDeviceCode,
  tryTokenExchange,
  pollForToken,
  getStoredRefreshToken,
  refreshAccessToken,
  getAccessToken,
  mcpCall,
  writeJsonFileStrict,
  readJsonFile
};
