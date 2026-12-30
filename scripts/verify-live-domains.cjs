#!/usr/bin/env node
// scripts/verify-live-domains.cjs — Vérification lecture seule des 6 domaines LIVE Sargagame.
// Usage: node scripts/verify-live-domains.cjs [--json]
//
// Pour chaque domaine canonique (config/live-domains.json) :
//   1. Résolution DNS (détecte un domaine mort / coquille).
//   2. HTTP GET https://<domain>/api/copernicus/sargassum.json (statut 200, JSON).
//   3. Vérification du contenu : pipelineVersion, updatedAt, erddapTimestamp, levels non vide.
//   4. Classement : LIVE_OK / DNS_FAIL / HTTP_FAIL / CONTENT_INVALID / SLA_BREACH_STRUCTURAL / STALE.
//
// Aucune écriture, aucun déploiement, aucune modification de production. Lecture seule.
// SLA 900 min conservé ; seuil public stale 2160 min (36h) conservé.

'use strict';

const fs = require('fs');
const path = require('path');
const dns = require('dns');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'config', 'live-domains.json');
const OUT_PATH = path.join(ROOT, 'reports', 'sargagame', 'verify-live-domains.last.json');

const SLA_MINUTES = 900;
const STALE_HOURS = 36;
const STALE_MINUTES = STALE_HOURS * 60;
const FETCH_TIMEOUT_MS = 20000;

function loadConfig() {
  let raw;
  try {
    raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  } catch (e) {
    throw new Error(`CONFIG_READ_ERROR: impossible de lire ${CONFIG_PATH}: ${e.message}`);
  }
  let cfg;
  try {
    cfg = JSON.parse(raw);
  } catch (e) {
    throw new Error(`CONFIG_PARSE_ERROR: JSON invalide dans ${CONFIG_PATH}: ${e.message}`);
  }
  if (!Array.isArray(cfg.domains) || cfg.domains.length === 0) {
    throw new Error('CONFIG_ERROR: config/live-domains.json ne contient aucun domaine.');
  }
  return cfg;
}

function resolveDns(domain) {
  return new Promise((resolve, reject) => {
    dns.lookup(domain, (err, address) => {
      if (err) resolve({ ok: false, error: err.code || err.message, address: null });
      else resolve({ ok: true, address });
    });
  });
}

function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    .then((res) => {
      clearTimeout(timer);
      return res;
    })
    .catch((err) => {
      clearTimeout(timer);
      throw err;
    });
}

function classifyAgeMinutes(erddapTimestamp, now) {
  const ts = Date.parse(String(erddapTimestamp ?? ''));
  if (!Number.isFinite(ts) || ts <= 0 || ts > now) {
    return { ageMinutes: null, valid: false };
  }
  return { ageMinutes: Math.round((now - ts) / 60000), valid: true };
}

async function classifyDomain(domainInfo, now) {
  const { domain, region, label } = domainInfo;
  const url = `https://${domain}${domainInfo.endpoint || '/api/copernicus/sargassum.json'}`;
  const result = {
    domain,
    region,
    label,
    url,
    checkedAtIso: now.toISOString(),
    dns: { ok: false, address: null, error: null },
    http: { status: null, ok: false, error: null, contentType: null },
    body: null,
    freshness: { erddapTimestamp: null, updatedAt: null, dataAgeMinutes: null, liveAgeMinutes: null, pipelineVersion: null, levelCount: null, stale: null },
    status: null, // LIVE_OK | DNS_FAIL | HTTP_FAIL | CONTENT_INVALID | SLA_BREACH_STRUCTURAL | STALE
    cause: null,  // STRUCTURAL_CADENCE | PUBLICATION_OVERDUE | UNVERIFIED_CAUSE | null
    errors: [],
  };

  // 1. DNS
  let dnsRes;
  try {
    dnsRes = await resolveDns(domain);
  } catch (e) {
    dnsRes = { ok: false, error: String(e), address: null };
  }
  result.dns = dnsRes;
  if (!dnsRes.ok) {
    result.status = 'DNS_FAIL';
    result.cause = 'UNVERIFIED_CAUSE';
    result.errors.push(`DNS ${dnsRes.error}`);
    return result;
  }

  // 2. HTTP
  let httpRes;
  try {
    httpRes = await fetchWithTimeout(url, FETCH_TIMEOUT_MS);
  } catch (e) {
    result.status = 'HTTP_FAIL';
    result.cause = 'UNVERIFIED_CAUSE';
    result.errors.push(`HTTP ${e.code || e.message}`);
    return result;
  }
  result.http.status = httpRes.status;
  result.http.ok = httpRes.ok;
  result.http.contentType = httpRes.headers.get('content-type') || null;

  if (!httpRes.ok) {
    result.status = 'HTTP_FAIL';
    result.cause = 'UNVERIFIED_CAUSE';
    result.errors.push(`HTTP ${httpRes.status}`);
    return result;
  }

  // 3. Contenu JSON
  let body;
  try {
    body = await httpRes.json();
  } catch (e) {
    result.status = 'CONTENT_INVALID';
    result.cause = 'UNVERIFIED_CAUSE';
    result.errors.push(`JSON parse: ${e.message}`);
    return result;
  }
  result.body = body;

  const pipelineVersion = body.pipelineVersion || null;
  const updatedAt = body.updatedAt || null;
  const erddapTimestamp = body.erddapTimestamp || null;
  const levels = Array.isArray(body.levels) ? body.levels : [];
  const dataAgeMinutes = body.dataAgeMinutes != null ? Number(body.dataAgeMinutes) : null;
  const stale = body.stale;

  const age = classifyAgeMinutes(erddapTimestamp, now);
  const liveAgeMinutes = age.valid ? age.ageMinutes : null;

  result.freshness = {
    erddapTimestamp,
    updatedAt,
    dataAgeMinutes,
    liveAgeMinutes,
    pipelineVersion,
    levelCount: levels.length,
    stale,
  };

  // 4. Cohérence minimale du contenu
  if (!erddapTimestamp || !updatedAt || levels.length === 0 || !pipelineVersion) {
    result.status = 'CONTENT_INVALID';
    result.cause = 'UNVERIFIED_CAUSE';
    result.errors.push('champs requis manquants ou levels vide');
    return result;
  }

  // 5. Classement fraîcheur
  if (liveAgeMinutes == null) {
    result.status = 'CONTENT_INVALID';
    result.cause = 'UNVERIFIED_CAUSE';
    result.errors.push('erddapTimestamp invalide');
    return result;
  }

  if (liveAgeMinutes >= STALE_MINUTES) {
    result.status = 'STALE';
    result.cause = 'UNVERIFIED_CAUSE';
    result.errors.push(`âge ${liveAgeMinutes}min >= ${STALE_MINUTES}min (36h)`);
    return result;
  }

  if (liveAgeMinutes >= SLA_MINUTES) {
    // Dépassement SLA mais sous le seuil périmé → structurel si publication prouvée.
    result.status = 'SLA_BREACH_STRUCTURAL';
    result.cause = 'STRUCTURAL_CADENCE';
    return result;
  }

  result.status = 'LIVE_OK';
  result.cause = null;
  return result;
}

async function main() {
  const cfg = loadConfig();
  const now = new Date();
  const domains = [];

  for (const d of cfg.domains) {
    domains.push(await classifyDomain(d, now));
  }

  const liveOk = domains.filter((d) => d.status === 'LIVE_OK').length;
  const structural = domains.filter((d) => d.status === 'SLA_BREACH_STRUCTURAL').length;
  const stale = domains.filter((d) => d.status === 'STALE').length;
  const failed = domains.filter((d) => d.status === 'DNS_FAIL' || d.status === 'HTTP_FAIL' || d.status === 'CONTENT_INVALID').length;

  const report = {
    checkedAtIso: now.toISOString(),
    config: CONFIG_PATH,
    slaMinutes: SLA_MINUTES,
    staleHours: STALE_HOURS,
    total: domains.length,
    liveOk,
    structuralBreaches: structural,
    stale: stale,
    failed,
    summary: liveOk === domains.length ? 'ALL_LIVE_OK' : failed > 0 ? 'DOMAIN_FAILURES' : 'SLA_STRUCTURAL_ONLY',
    domains,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));

  console.log(JSON.stringify({
    checkedAtIso: report.checkedAtIso,
    total: report.total,
    liveOk: report.liveOk,
    structuralBreaches: report.structuralBreaches,
    stale: report.stale,
    failed: report.failed,
    summary: report.summary,
    output: OUT_PATH,
  }, null, 2));

  // Code de sortie : 0 si tous LIVE_OK ou seulement structurels ; 2 si échec réel (DNS/HTTP/contenu).
  process.exitCode = failed > 0 ? 2 : 0;
}

main().catch((e) => {
  console.error('VERIFY_LIVE_DOMAINS_FATAL=' + String(e.message));
  process.exitCode = 3;
});
