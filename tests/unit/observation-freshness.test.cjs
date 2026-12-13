'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
async function main() {
 // Le SLA n'est plus recopié dans src/observation-freshness.js : vite.config.js
 // l'injecte au build depuis scripts/lib/satellite-freshness.cjs. En Node, on
 // pose la même globale avec la valeur canonique avant l'import.
 const { OPERATIONAL_SLA_MINUTES } = require('../../scripts/lib/satellite-freshness.cjs')
 globalThis.__SG_OPERATIONAL_SLA_MINUTES__ = OPERATIONAL_SLA_MINUTES
 const { getObservationFreshness } = await import('../../src/observation-freshness.js')
 const now = Date.parse('2026-11-06T10:00:00.000Z')
 const atAge = minutes => new Date(now - minutes * 60000).toISOString()
 assert.equal(getObservationFreshness({erddapTimestamp:atAge(900)},now).fresh,true)
 assert.equal(getObservationFreshness({erddapTimestamp:atAge(901)},now).fresh,false)
 assert.equal(getObservationFreshness({erddapTimestamp:atAge(1000)},now).fresh,false)
 assert.equal(getObservationFreshness({erddapTimestamp:atAge(30),dataAgeMinutes:901},now).fresh,false)
 assert.equal(getObservationFreshness({erddapTimestamp:atAge(30),stale:true},now).fresh,false)
 assert.equal(getObservationFreshness({updatedAt:new Date(now).toISOString()},now).reason,'unknown')
 assert.equal(getObservationFreshness({erddapTimestamp:'invalid'},now).reason,'unknown')
 assert.equal(getObservationFreshness({erddapTimestamp:new Date(now+60000).toISOString()},now).reason,'unknown')
 assert.equal(getObservationFreshness({erddapTimestamp:atAge(5),dataAgeMinutes:'bad'},now).reason,'unknown')
 // Aucune copie privée du SLA dans le module navigateur : il ne lit que la
 // constante injectée, et le câblage de build vient de la source unique.
 const browserSource = fs.readFileSync(path.resolve(__dirname,'../../src/observation-freshness.js'),'utf8')
 assert.match(browserSource,/__SG_OPERATIONAL_SLA_MINUTES__/)
 assert.doesNotMatch(browserSource,/\b900\b/)
 const viteConfig = fs.readFileSync(path.resolve(__dirname,'../../vite.config.js'),'utf8')
 assert.match(viteConfig,/_require\('\.\/scripts\/lib\/satellite-freshness\.cjs'\)/)
 assert.match(viteConfig,/__SG_OPERATIONAL_SLA_MINUTES__: JSON\.stringify\(OPERATIONAL_SLA_MINUTES\)/)
 // Mutation : si le SLA injecté change, la décision change aussi (le module
 // suit la source unique au lieu de garder un 900 figé).
 globalThis.__SG_OPERATIONAL_SLA_MINUTES__ = 1234
 const mutated = await import('../../src/observation-freshness.js?mutated-sla')
 assert.equal(mutated.getObservationFreshness({erddapTimestamp:atAge(1000)},now).fresh,true)
 assert.equal(mutated.getObservationFreshness({erddapTimestamp:atAge(1235)},now).fresh,false)
 const component=fs.readFileSync(path.resolve(__dirname,'../../src/BeachSheet.jsx'),'utf8')
 assert.match(component,/if\(!hasTrustedObservation\)return null/)
 assert.match(component,/data-testid="stale-observation-notice"/)
 assert.doesNotMatch(component,/showSOS/)
 assert.doesNotMatch(component,/sargData\?\.erddapTimestamp\s*\|\|\s*sargData\?\.updatedAt/)
 console.log('PASS: stale/unknown observations suppress beach verdict and forecast (paid SOS report removed)')
}
main().catch(e=>{console.error(e);process.exitCode=1})
