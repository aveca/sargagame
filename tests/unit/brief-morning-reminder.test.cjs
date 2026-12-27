// Garde rétention : rappel calendrier quotidien gratuit depuis le Brief du
// matin — aucun verdict figé, honnêteté datée, rollback ?briefremind=0.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..', '..');
(async () => {
  const m = await import(pathToFileURL(path.join(root, 'src/lib/brief-reminder.mjs')).href);
  const now = new Date(2026, 11, 21, 17, 15, 0); // local
  assert.equal(m.nextMorning7(now), '20261222T070000');
  const ics = m.briefReminderIcs({ beach: 'Plage des Salines', lang: 'fr', origin: 'https://sargasses-martinique.com', now });
  assert.match(ics, /RRULE:FREQ=DAILY/);
  assert.match(ics, /DTSTART:20261222T070000/);
  assert.match(ics, /SUMMARY:Verdict sargasses du matin — Plage des Salines/);
  assert.match(ics, /verdicts sont suspendus et datés/);
  assert.match(ics, /utm_source=calendar/); assert.match(ics, /brief=1/);
  assert.doesNotMatch(ics, /PROPRE|MODÉRÉ|À ÉVITER|score/i, 'aucun verdict/score figé dans le calendrier');
  assert.ok(ics.includes('\r\n'), 'CRLF RFC5545');
  // échappement + repli plage/origine inconnues (fail-safe, jamais d'URL inventée hors domaine connu)
  const esc = m.briefReminderIcs({ beach: 'A, B; C', lang: 'xx', origin: 'javascript:alert(1)', now });
  assert.match(esc, /A\\, B\\; C/);
  assert.match(esc, /https:\/\/sargasses-martinique\.com\/\?brief=1/);
  assert.doesNotMatch(esc, /javascript:/);
  const en = m.briefReminderIcs({ lang: 'en', origin: 'https://sargassummiami.com', now });
  assert.match(en, /Morning sargassum verdict — your beach/);
  assert.match(en, /never shown as current/);
  // Câblage BriefMatin : bouton 44px, événement, rollback, non gaté Premium
  const brief = fs.readFileSync(path.join(root, 'src/BriefMatin.jsx'), 'utf8');
  assert.match(brief, /briefReminderIcs\(\{beach:D\.beach,lang,origin:window\.location\.origin\}\)/);
  assert.match(brief, /sg_brief_reminder/);
  assert.match(brief, /briefremind=0/);
  assert.match(brief, /min-height:44px/);
  const btn = brief.slice(brief.indexOf('bm-remind bm-remind'), brief.indexOf('bm-remind bm-remind') + 200);
  assert.doesNotMatch(btn, /isPremium|onPremium/, 'rappel gratuit, jamais gaté Premium');
  console.log('brief-morning-reminder OK');
})().catch(e => { console.error(e); process.exit(1); });
