#!/usr/bin/env node
/**
 * b2b-prospect-harvest.cjs — prospection B2B 100 % GRATUITE, sans clé API.
 *
 * Chaîne : OpenStreetMap/Overpass (hôtels/resorts des zones cibles, bbox)
 *   → emails taggés contact:email/email OU scrape du site (mailto + regex,
 *     pages /contact) → vérif DNS (MX ou A record) → filtre freemail/junk
 *   → data/b2b-harvest.json (gitignored PII), schéma compatible
 *     b2b-cold-outreach.cjs. Fusion dans b2b-contacts-unified.json via
 *     merge-b2b-contacts.cjs.
 *
 * Gratuit : Overpass API (fair-use), fetch HTTP direct, dns.resolveMx.
 * Volumes : Overpass ~7 requêtes bbox ; scrape plafonné par SCRAPE_MAX
 * (défaut 250 sites/run) avec concurrence 4 — relancer le script les jours
 * suivants pour continuer (idempotent : dédup par hash email + par domaine).
 *
 *   node scripts/automation/b2b-prospect-harvest.cjs          # dry-run
 *   node scripts/automation/b2b-prospect-harvest.cjs --send   # écrit le JSON
 *   SCRAPE_MAX=500 node ... --send                            # plus de sites/run
 */
const fs = require('fs')
const path = require('path')
const dns = require('dns').promises
const { isValidEmail, makeHook } = require('./b2b-us-enrich.cjs')
const { logId } = require('./lib/email-hash.cjs')

const DATA_DIR = path.join(__dirname, 'data')
const OUT_PATH = path.join(DATA_DIR, 'b2b-harvest.json')
// Miroirs Overpass publics (overpass-api.de répond 406/timeout depuis certains
// réseaux — private.coffee OK, kumi en backup).
const OVERPASS_ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
]
const SCRAPE_MAX = parseInt(process.env.SCRAPE_MAX || '250', 10)
const CONCURRENCY = 4
const FETCH_TIMEOUT = 9000

// ── Zones cibles : [region, sud, ouest, nord, est] (WGS84) ──────────────
// Plages du funnel : Floride (Miami→Palm Beach), Punta Cana/Bávaro,
// Riviera Maya (Cancún→Tulum). MQ/GP déjà couverts par b2b-enriched.json.
const ZONES = [
  ['florida', 25.68, -80.35, 26.05, -80.05],   // Miami / South Beach
  ['florida', 26.00, -80.28, 26.28, -80.02],   // Fort Lauderdale
  ['florida', 26.15, -80.30, 26.55, -79.90],   // Palm Beach
  ['florida', 28.25, -80.75, 28.55, -80.45],   // Cocoa Beach / Space Coast
  ['puntacana', 18.20, -68.65, 18.62, -68.20], // Bávaro / Cap Cana / Uvero
  ['rivieramaya', 20.85, -87.25, 21.25, -86.65], // Cancún + Playa del Carmen nord
  ['rivieramaya', 20.05, -87.55, 20.75, -87.05], // Playa del Carmen sud + Tulum
]

// Centre approximatif des plages connues → personnalisation du hook.
const BEACH_CENTERS = {
  florida:    [['Miami Beach',25.79,-80.13],['South Beach',25.79,-80.13],['Fort Lauderdale',26.12,-80.14],['Palm Beach',26.34,-80.07],['Cocoa Beach',28.32,-80.61],['Clearwater',27.98,-82.83],['Key West',24.55,-81.78]],
  puntacana:  [['Bavaro',18.41,-68.41],['Cap Cana',18.51,-68.37],['Uvero Alto',18.50,-68.30],['Punta Cana Resort Corridor',18.43,-68.38]],
  rivieramaya:[['Cancun Hotel Zone',21.11,-86.74],['Playa del Carmen',20.63,-87.07],['Tulum',20.21,-87.43],['Puerto Morelos',20.85,-87.07],['Akumal',20.42,-87.35]],
}

const FREEMAIL = /@(gmail|googlemail|hotmail|hotmail\.|yahoo|outlook|live\.|msn\.|icloud|me\.|mac\.|aol\.|proton|protonmail|gmx\.|mail\.com|yandex\.|zoho\.|wanadoo|orange\.|laposte|sfr\.|free\.|bbox\.|numericable|neuf\.|voila\.|caramail|rocketmail|comcast|att\.net|verizon|sbcglobal|bellsouth|earthlink|charter|cox\.net|frontiernet)\./i
const JUNK_LOCAL = /(sentry|example\.|u00|wixpress|schema|godaddy|@2x|\.png|\.jpe?g|\.gif|\.webp|noreply|no-reply|donotreply|postmaster|abuse|mailer|bounce|spam)/i
const EMAIL_RE = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, d = Math.PI / 180
  const a = Math.sin((lat2 - lat1) * d / 2) ** 2 + Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin((lon2 - lon1) * d / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}
function nearestBeach(region, lat, lon) {
  let best = null, bd = 1e9
  for (const [name, la, lo] of (BEACH_CENTERS[region] || [])) {
    const d = haversineKm(lat, lon, la, lo)
    if (d < bd) { bd = d; best = name }
  }
  return best || ''
}

// ── Overpass ──────────────────────────────────────────────────────────
async function overpassQuery(s, w, n, e) {
  // hotel|resort = hôtels (campagne Sargagame) ; apartment|guest_house|hostel|
  // motel = loueurs/meublés (segment MPS — agences de location, conciergeries).
  const ql = `[out:json][timeout:50];(node["tourism"~"^(hotel|resort|apartment|guest_house|hostel|motel)$"](${s},${w},${n},${e});way["tourism"~"^(hotel|resort|apartment|guest_house|hostel|motel)$"](${s},${w},${n},${e}););out center tags;`
  let lastErr = null
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const r = await fetch(ep + '?data=' + encodeURIComponent(ql), {
        headers: { 'User-Agent': 'sargasses-research/1.0 (contact: alerte@sargasses-martinique.com)' },
        signal: AbortSignal.timeout(60000),
      })
      if (!r.ok) { lastErr = new Error(ep + ' HTTP ' + r.status); continue }
      const j = await r.json()
      if (j.remark) console.log(`    ~ overpass remark: ${String(j.remark).slice(0, 80)}`)
      return (j.elements || []).map(el => ({
        name: el.tags && el.tags.name || '',
        website: (el.tags && (el.tags.website || el.tags['contact:website'])) || '',
        taggedEmail: (el.tags && (el.tags['contact:email'] || el.tags.email || el.tags['contact:email:en'])) || '',
        city: (el.tags && (el.tags['addr:city'] || el.tags.city)) || '',
        tourism: (el.tags && el.tags.tourism) || '',
        stars: parseInt((el.tags && (el.tags.stars || el.tags['stars:mcquad'])) || '0', 10) || 0,
        lat: el.lat || (el.center && el.center.lat) || 0,
        lon: el.lon || (el.center && el.center.lon) || 0,
      })).filter(p => p.name)
    } catch (e) { lastErr = e }
  }
  throw lastErr || new Error('all Overpass endpoints failed')
}

// ── Scrape site → emails ──────────────────────────────────────────────
function extractEmails(html) {
  const out = new Set()
  for (const m of String(html).matchAll(/mailto:([^"'?<>\s]+)/gi)) {
    try { out.add(decodeURIComponent(m[1]).toLowerCase()) } catch {}
  }
  for (const m of String(html).matchAll(EMAIL_RE)) out.add(m[0].toLowerCase())
  return [...out].filter(e => isValidEmail(e) && !JUNK_LOCAL.test(e) && !FREEMAIL.test(e))
}
function contactLinks(html, base) {
  const links = []
  for (const m of String(html).matchAll(/href=["']([^"']+)["']/gi)) {
    const h = m[1]
    if (/contact|nous-contacter|kontakt/i.test(h) && h.startsWith('http')) links.push(h)
    else if (/^\/(contact|en\/contact|es\/contact|contacto|nous-contacter)/i.test(h)) links.push(new URL(h, base).href)
  }
  return [...new Set(links)].slice(0, 2)
}
async function fetchText(url) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), FETCH_TIMEOUT)
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SargassesBot/1.0; +https://sargasses-martinique.com)' }, redirect: 'follow' })
    if (!r.ok) return ''
    const ct = r.headers.get('content-type') || ''
    if (!/html|text/i.test(ct)) return ''
    return (await r.text()).slice(0, 400000)
  } catch { return '' } finally { clearTimeout(t) }
}
async function scrapeSiteEmails(siteUrl) {
  const home = await fetchText(siteUrl)
  let emails = extractEmails(home)
  if (!emails.length) {
    for (const u of contactLinks(home, siteUrl)) {
      const h = await fetchText(u)
      emails = extractEmails(h)
      if (emails.length) break
    }
  }
  // Préfère les emails du même domaine que le site.
  const siteDomain = siteUrl.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].toLowerCase()
  emails.sort((a, b) => (b.split('@')[1] === siteDomain) - (a.split('@')[1] === siteDomain))
  return emails
}

// ── Vérif DNS : MX ou A record (les deux = domaine joignable) ─────────
// DoH (dns.google) en primaire : le DNS UDP est bloqué dans certains
// sandboxes/réseaux ; DoH passe par HTTPS comme le reste du script.
async function doh(domain, type) {
  const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) return []
  const j = await r.json().catch(() => ({}))
  return (j.Answer || []).filter(a => a.type === (type === 'MX' ? 15 : 1))
}
async function domainReachable(domain) {
  try { if ((await doh(domain, 'MX')).length) return true } catch {}
  try { if ((await doh(domain, 'A')).length) return true } catch {}
  // Repli DNS système (CI/GitHub runners où UDP est ouvert).
  try { const mx = await dns.resolveMx(domain); if (mx && mx.length) return true } catch {}
  try { const a = await dns.resolve4(domain); return !!(a && a.length) } catch {}
  return false
}

// ── Pool de concurrence ───────────────────────────────────────────────
async function pool(items, n, fn) {
  const out = []
  let i = 0
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const it = items[i++]; out.push(await fn(it)) }
  }))
  return out
}

// ── MAIN ──────────────────────────────────────────────────────────────
async function main() {
  const SEND = process.argv.includes('--send')
  console.log('=== b2b-prospect-harvest — OSM/Overpass → scrape → MX ===')

  const harvest = loadJSON(OUT_PATH, { contacts: [] })
  const existing = new Set((harvest.contacts || []).map(c => String(c.email).toLowerCase()))
  const seenDomains = new Set((harvest.contacts || []).map(c => String(c.email).split('@')[1]))
  // Domaines déjà tentés sans résultat → ne pas re-scraper à chaque run.
  const attempted = new Set(harvest.attemptedDomains || [])
  const markAttempted = (siteUrl) => {
    try { attempted.add(new URL(siteUrl).hostname.replace(/^www\./, '').toLowerCase()) } catch {}
  }

  // 1) Collecte Overpass
  const pois = []
  for (const [region, s, w, n, e] of ZONES) {
    console.log(`  Overpass ${region} [${s},${w} → ${n},${e}]...`)
    try {
      const hits = await overpassQuery(s, w, n, e)
      pois.push(...hits.map(p => ({ ...p, region })))
      console.log(`    → ${hits.length} POIs`)
    } catch (err) { console.error(`    ! ${err.message}`) }
    await new Promise(r => setTimeout(r, 3000)) // fair-use Overpass
  }
  console.log(`  Total POIs bruts : ${pois.length}`)

  // 2) Emails : taggés directs d'abord, puis scrape des sites (plafonné)
  const direct = [], toScrape = []
  for (const p of pois) {
    const em = String(p.taggedEmail || '').toLowerCase().match(EMAIL_RE)
    if (em && isValidEmail(em[0]) && !JUNK_LOCAL.test(em[0]) && !FREEMAIL.test(em[0])) direct.push({ ...p, email: em[0] })
    else if (p.website) {
      try {
        const d = new URL(p.website).hostname.replace(/^www\./, '').toLowerCase()
        if (!attempted.has(d)) toScrape.push(p)
      } catch { toScrape.push(p) }
    }
  }
  console.log(`  Emails taggés OSM : ${direct.length} | sites à scraper : ${toScrape.length} (cap ${SCRAPE_MAX})`)

  const scrapeQueue = toScrape.slice(0, SCRAPE_MAX)
  scrapeQueue.forEach(p => markAttempted(p.website))
  const scraped = await pool(scrapeQueue, CONCURRENCY, async (p) => {
    const emails = await scrapeSiteEmails(p.website)
    return emails.length ? { ...p, email: emails[0], altEmails: emails.slice(1, 4) } : null
  })
  const withEmail = [...direct, ...scraped.filter(Boolean)]
  console.log(`  Avec email trouvé : ${withEmail.length}`)

  // 3) Vérif DNS + dédup + nouveau domaine
  const candidates = []
  for (const c of withEmail) {
    const email = String(c.email).toLowerCase()
    if (existing.has(email)) continue
    const domain = email.split('@')[1]
    if (seenDomains.has(domain)) continue // 1 contact / domaine / run max
    if (!(await domainReachable(domain))) continue
    seenDomains.add(domain)
    candidates.push(c)
  }
  console.log(`  Nouveaux contacts validés (MX/A + dédup) : ${candidates.length}`)

  // 4) Schéma contact unifié
  const now = new Date().toISOString()
  const fresh = candidates.map(c => ({
    email: String(c.email).toLowerCase(),
    name: c.name,
    town: c.city || nearestBeach(c.region, c.lat, c.lon),
    island: c.region,
    fit: /^(apartment|guest_house|hostel|motel)$/.test(c.tourism || '') ? 'rental'
      : (c.stars || 0) >= 5 ? 'resort' : 'hotel',
    stars: c.stars || 0,
    hook: makeHook(c.region, nearestBeach(c.region, c.lat, c.lon) || 'the beach', c.name),
    url: c.website || '',
    beach: nearestBeach(c.region, c.lat, c.lon),
    source: 'osm_harvest',
    harvestedAt: now,
  }))

  if (!SEND) {
    console.log('\nDry-run — échantillon (emails masqués) :')
    fresh.slice(0, 15).forEach(c => console.log(`  ${logId(c.email)} ${c.name} (${c.island}/${c.beach || '-'}) ${c.url}`))
    console.log(`\nTotal à ajouter : ${fresh.length}. Relancer avec --send pour écrire ${OUT_PATH}`)
    return
  }

  const merged = [...(harvest.contacts || []), ...fresh]
  const byRegion = {}
  merged.forEach(c => { byRegion[c.island] = (byRegion[c.island] || 0) + 1 })
  saveJSON(OUT_PATH, {
    _note: 'B2B prospects harvested free via OpenStreetMap/Overpass + site scrape + DNS MX check. Generated by b2b-prospect-harvest.cjs. PII — gitignored.',
    updatedAt: now, count: merged.length, contacts: merged,
    attemptedDomains: [...attempted],
  })
  console.log(`\nWritten: ${OUT_PATH}`)
  console.log(`  Total harvest : ${merged.length} (+${fresh.length} nouveaux)`)
  Object.entries(byRegion).sort().forEach(([r, n]) => console.log(`  ${r}: ${n}`))
}

function loadJSON(p, fb) { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return fb } }
function saveJSON(p, d) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(d, null, 2)) }

if (require.main === module) main().catch(e => { console.error(e); process.exit(1) })
module.exports = { extractEmails, domainReachable, nearestBeach }
