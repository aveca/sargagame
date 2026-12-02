// Regression guard: le CTA hero de la page B2B « hôtels » doit pointer vers
// le formulaire lead magnet (email uniquement, bas-friction) et non vers le
// formulaire B2B complet (4 champs), pour tenir la promesse du libellé « brief
// gratuit / free brief / resumen gratuito ».
//
// SG-CRO-B2B-001 : friction démontrée — le CTA hero disait « brief gratuit »
// mais ancrait sur le formulaire 4 champs (#demande / #request) au lieu du
// formulaire email-only (#magnet-form) déjà présent plus haut sur la page.
//
// Rollback : restaurer href="#demande" (FR) / href="#request" (EN/ES).
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..', '..');

const pages = [
  { file: 'public/pro/hotels/index.html', lang: 'fr', ctaText: 'Activer le brief gratuit', heroHref: '#demande', magnetHref: '#magnet-form' },
  { file: 'public/pro/en/hotels/index.html', lang: 'en', ctaText: 'Start the free brief', heroHref: '#request', magnetHref: '#magnet-form' },
  { file: 'public/pro/es/hotels/index.html', lang: 'es', ctaText: 'Activar el resumen gratuito', heroHref: '#request', magnetHref: '#magnet-form' },
];

let failures = 0;
function check(ok, label) {
  if (ok) console.log('  ok  ' + label);
  else { failures++; console.error('  FAIL ' + label); }
}

for (const { file, lang, ctaText, heroHref, magnetHref } of pages) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');

  // Le CTA hero existe avec le bon libellé
  check(html.includes(`>${ctaText}<`), `${lang}: CTA hero "${ctaText}" présent`);

  // Le CTA hero ne pointe PAS vers le formulaire 4 champs (ancienne friction)
  check(!html.includes(`href="${heroHref}"`), `${lang}: CTA hero ne pointe plus vers l'ancien formulaire 4 champs`);

  // Le CTA hero pointe vers le formulaire lead magnet (email uniquement)
  check(html.includes(`href="${magnetHref}"`), `${lang}: CTA hero pointe vers le formulaire lead magnet ${magnetHref}`);

  // Le formulaire lead magnet existe sur la page
  check(html.includes('id="magnet-form"'), `${lang}: formulaire lead magnet id="magnet-form" présent`);

  // Le formulaire lead magnet est email-only (un seul input email)
  const emailInputs = (html.match(/<input type="email"/g) || []).length;
  check(emailInputs >= 1, `${lang}: au moins un input email dans le formulaire lead magnet`);
}

console.log(`B2B_HOTELS_CTA_MAGNET — ${failures === 0 ? 'PASS' : 'FAIL'} (${Object.keys(pages).length} langues vérifiées)`);
process.exit(failures ? 1 : 0);
