#!/usr/bin/env node
// scripts/automation-sarga-live.mjs — Sargagame surveillance LIVE scalable.
// Vérifie les 6 domaines canoniques (config/live-domains.json) en parallèle :
//   DNS → HTTP 200 → contenu JSON → fraîcheur (SLA 900 min, stale 2160 min).
//
// Usage:
//   node scripts/automation-sarga-live.mjs              # une passe, rapport JSON
//   node scripts/automation-sarga-live.mjs --watch      # boucle continue (Ctrl-C pour arrêter)
//   node scripts/automation-sarga-live.mjs --watch --interval 60000   # toutes les 60 s
//
// Aucun déploiement, aucun schtasks, aucun droit admin. On-demand uniquement.
// Lecture seule sur la production (fetch).

import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import dns from 'dns';

const ROOT = process.cwd();
const CONFIG_PATH = join(ROOT, 'config', 'live-domains.json');
const REPORT_DIR = join(ROOT, '.ai', 'automation');
const REPORT_PATH = join(REPORT_DIR, 'sarga-live-last.json');

const SLA_MINUTES = 900;
const STALE_MINUTES = 36 * 60;
const FETCH_TIMEOUT_MS = 20000;

function loadConfig() {
  let raw;
  try {
    raw = readFileSync(CONFIG_PATH, 'utf8');
  } catch (e) {
    throw new Error(`CONFIG_READ_ERROR: ${CONFIG_PATH}: ${e.message}`);
  }
  let cfg;
  try {
    cfg = JSON.parse(raw);
  } catch (e) {
    throw new Error(`CONFIG_PARSE_ERROR: ${CONFIG_PATH}: ${e.message}`);
  }
  if (!Array.isArray(cfg.domains) || cfg.domains.length === 0) {
    throw new Error('CONFIG_ERROR: aucun domaine dans config/live-domains.json');
  }
  return cfg;
}

function resolveDns(domain) {
  return new Promise((resolve) => {
    // eslint-disable-next-line no-restricted-globals
    dns.lookup(domain, (err, address) => {
      if (err) resolve({ ok: false, address: null, error: err.code || err.message });
      else resolve({ ok: true, address, error: null });
    });
  });
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

function classifyAge(erddapTimestamp, now) {
  const ts = Date.parse(String(erddapTimestamp ?? ''));
  if (!Number.isFinite(ts) || ts <= 0 || ts > now) {
    return { ageMinutes: null, valid: false };
  }
  return { ageMinutes: Math.round((now - ts) / 60000), valid: true };
}

async function checkDomain(domainInfo, now) {
  const { domain, region, label, endpoint = '/api/copernicus/sargassum.json' } = domainInfo;
  const url = `https://${domain}${endpoint}`;
  const r = {
    domain,
    region,
    label,
    url,
    checkedAtIso: now.toISOString(),
    dns: { ok: false, address: null, error: null },
    http: { status: null, ok: false, error: null, contentType: null, ms: null },
    freshness: {
      erddapTimestamp: null,
      updatedAt: null,
      dataAgeMinutes: null,
      liveAgeMinutes: null,
      pipelineVersion: null,
      levelCount: null,
      stale: null,
    },
    status: null, // LIVE_OK | DNS_FAIL | HTTP_FAIL | CONTENT_INVALID | SLA_BREACH_STRUCTURAL | STALE
    cause: null,  // STRUCTURAL_CADENCE | PUBLICATION_OVERDUE | UNVERIFIED_CAUSE | null
    errors: [],
  };

  // 1. DNS
  const tDns = process.hrtime.bigint();
  let dnsRes;
  try {
    dnsRes = await resolveDns(domain);
  } catch (e) {
    dnsRes = { ok: false, error: String(e), address: null };
  }
  r.dns = dnsRes;
  if (!dnsRes.ok) {
    r.status = 'DNS_FAIL';
    r.cause = 'UNVERIFIED_CAUSE';
    r.errors.push(`DNS ${dnsRes.error}`);
    return r;
  }

  // 2. HTTP
  const tHttp = process.hrtime.bigint();
  let httpRes;
  try {
    httpRes = await fetchWithTimeout(url, FETCH_TIMEOUT_MS);
    const ms = Number(process.hrtime.bigint() - tHttp) / 1_000_000;
    r.http.ms = ms;
    r.http.status = httpRes.status;
    r.http.ok = httpRes.ok;
    r.http.contentType = httpRes.headers.get('content-type') || null;
  } catch (e) {
    const ms = Number(process.hrtime.bigint() - tHttp) / 1_000_000;
    r.http.ms = ms;
    r.status = 'HTTP_FAIL';
    r.cause = 'UNVERIFIED_CAUSE';
    r.errors.push(`HTTP ${e.code || e.message}`);
    return r;
  }

  if (!httpRes.ok) {
    r.status = 'HTTP_FAIL';
    r.cause = 'UNVERIFIED_CAUSE';
    r.errors.push(`HTTP ${httpRes.status}`);
    return r;
  }

  // 3. Contenu JSON
  let body;
  try {
    body = await httpRes.json();
  } catch (e) {
    r.status = 'CONTENT_INVALID';
    r.cause = 'UNVERIFIED_CAUSE';
    r.errors.push(`JSON parse: ${e.message}`);
    return r;
  }

  const pipelineVersion = body.pipelineVersion || null;
  const updatedAt = body.updatedAt || null;
  const erddapTimestamp = body.erddapTimestamp || null;
  const levels = Array.isArray(body.levels) ? body.levels : [];
  const dataAgeMinutes = body.dataAgeMinutes != null ? Number(body.dataAgeMinutes) : null;
  const stale = body.stale;

  const age = classifyAge(erddapTimestamp, now);
  const liveAgeMinutes = age.valid ? age.ageMinutes : null;

  r.freshness = {
    erddapTimestamp,
    updatedAt,
    dataAgeMinutes,
    liveAgeMinutes,
    pipelineVersion,
    levelCount: levels.length,
    stale,
  };

  if (!erddapTimestamp || !updatedAt || levels.length === 0 || !pipelineVersion) {
    r.status = 'CONTENT_INVALID';
    r.cause = 'UNVERIFIED_CAUSE';
    r.errors.push('champs requis manquants ou levels vide');
    return r;
  }

  // 4. Classement fraîcheur
  if (liveAgeMinutes == null) {
    r.status = 'CONTENT_INVALID';
    r.cause = 'UNVERIFIED_CAUSE';
    r.errors.push('erddapTimestamp invalide');
    return r;
  }

  if (liveAgeMinutes >= STALE_MINUTES) {
    r.status = 'STALE';
    r.cause = 'UNVERIFIED_CAUSE';
    r.errors.push(`âge ${liveAgeMinutes}min >= ${STALE_MINUTES}min (36h)`);
    return r;
  }

  if (liveAgeMinutes >= SLA_MINUTES) {
    r.status = 'SLA_BREACH_STRUCTURAL';
    r.cause = 'STRUCTURAL_CADENCE';
    return r;
  }

  r.status = 'LIVE_OK';
  r.cause = null;
  return r;
}

function summaryLine(results) {
  const liveOk = results.filter((x) => x.status === 'LIVE_OK').length;
  const structural = results.filter((x) => x.status === 'SLA_BREACH_STRUCTURAL').length;
  const stale = results.filter((x) => x.status === 'STALE').length;
  const failed = results.filter(
    (x) => x.status === 'DNS_FAIL' || x.status === 'HTTP_FAIL' || x.status === 'CONTENT_INVALID'
  ).length;
  return { liveOk, structural, stale, failed };
}

async function runOnce() {
  const cfg = loadConfig();
  const now = new Date();

  const results = await Promise.all(cfg.domains.map((d) => checkDomain(d, now)));

  const { liveOk, structural, stale, failed } = summaryLine(results);
  const overall =
    failed > 0 ? 'FAIL' : stale > 0 ? 'STALE' : structural > 0 ? 'SLA_STRUCTURAL' : 'PASS';

  const report = {
    project: 'sargagame',
    mode: 'once',
    startedAt: now.toISOString(),
    endedAt: new Date().toISOString(),
    config: CONFIG_PATH,
    slaMinutes: SLA_MINUTES,
    staleMinutes: STALE_MINUTES,
    total: results.length,
    liveOk,
    structuralBreaches: structural,
    stale,
    failed,
    overall,
    summary:
      failed > 0
        ? 'DOMAIN_FAILURES'
        : stale > 0
          ? 'STALE_DOMAINS'
          : structural > 0
            ? 'SLA_STRUCTURAL_ONLY'
            : 'ALL_LIVE_OK',
    domains: results,
  };

  if (!existsSync(REPORT_DIR)) mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));

  console.log(`\n=== Sargagame LIVE automation ===`);
  console.log(`Overall: ${overall}`);
  console.log(`Total: ${results.length} | LIVE_OK: ${liveOk} | SLA structurel: ${structural} | Stale: ${stale} | Échecs: ${failed}`);
  console.log(`Summary: ${report.summary}`);
  console.log(`Report: ${REPORT_PATH}`);
  for (const d of results) {
    const age = d.freshness.liveAgeMinutes != null ? `${d.freshness.liveAgeMinutes}min` : 'n/a';
    console.log(
      `  ${d.domain.padEnd(30)} ${d.status.padEnd(24)} HTTP ${d.http.status ?? '-'} âge ${age} ${d.errors.join('; ')}`
    );
  }

  return report;
}

async function main() {
  const args = process.argv.slice(2);
  const watch = args.includes('--watch');
  const intervalIdx = args.indexOf('--interval');
  const interval = intervalIdx >= 0 ? Number(args[intervalIdx + 1]) : 60000;

  let report;
  if (watch) {
    console.log(`Mode watch activé — intervalle ${interval} ms. Ctrl-C pour arrêter.`);
    // eslint-disable-next-line no-constant-condition
    while (true) {
      report = await runOnce();
      console.log(`\nProchaine vérification dans ${interval} ms... (Ctrl-C pour arrêter)\n`);
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
  } else {
    report = await runOnce();
  }

  process.exit(report.failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(`SARGA_LIVE_FATAL=${e.message}`);
  process.exit(3);
});
