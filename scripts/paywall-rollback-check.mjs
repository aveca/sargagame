// Vérification du ROLLBACK documenté (contrat AGENTS.md) + preuve de l'objet
// de la V2 : les 3 passes tiennent dans le premier écran (390x844).
//   • sans paramètre  → V2 : « Notre recommandation », €/jour, économie
//     chiffrée, aria-label distinct par CTA, 3 cartes visibles sans scroll ;
//   • ?passui=0       → mise en page d'origine (« Le plus populaire », grille
//     3 colonnes minmax(200px), la Saison sous le pli).
// LECTURE SEULE : aucun clic sur les CTA, aucune création de paiement.
import { chromium } from "playwright";

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:4173";
const browser = await chromium.launch();
const results = [];
for (const q of ["", "&passui=0"]) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
  });
  const p = await ctx.newPage();
  await p.goto(BASE + "/?paywall=1" + q, { waitUntil: "load", timeout: 60000 });
  await p.waitForFunction(() => !window.location.search.includes("paywall=1"), null, { timeout: 20000 });
  await p.waitForTimeout(2200);
  const txt = await p.evaluate(() => {
    const panel = document.querySelector('[role="dialog"]');
    const t = panel ? panel.innerText : "";
    const cards = Array.from(panel.querySelectorAll(".sg-pass-storefront > div > div")).map((el) => Math.round(el.getBoundingClientRect().y));
    return {
      variant: /NOTRE RECOMMANDATION/i.test(t) ? "v2" : /LE PLUS POPULAIRE/i.test(t) ? "classic" : "unknown",
      hasPerDay: /\/jour/i.test(t),
      hasSaving: /de moins qu'au tarif/i.test(t),
      cardTops: cards,
      ariaLabels: Array.from(panel.querySelectorAll("button[aria-label]")).map((b) => b.getAttribute("aria-label")),
    };
  });
  await ctx.close();
  results.push({ q: q || "(default)", ...txt });
  console.log(`ROLLBACK_CHECK q="${q || "(default)"} ${JSON.stringify(txt)}`);
}
await browser.close();

// Assertions (un échec = sortie non nulle, donc CI rouge)
const v2 = results[0], classic = results[1];
const fail = [];
if (v2.variant !== "v2") fail.push("default must render the V2 storefront");
if (!v2.hasPerDay) fail.push("V2 must show the computed price per day");
if (!v2.hasSaving) fail.push("V2 must show the computed saving");
if (v2.ariaLabels.length < 4) fail.push("V2 must expose a distinct accessible name per CTA (close + 3 passes)");
const maxTop = Math.max(...v2.cardTops);
if (maxTop > 700) fail.push(`V2: all 3 passes must sit above the fold (max card top=${maxTop})`);
if (classic.variant !== "classic") fail.push("?passui=0 must restore the original layout");
if (classic.hasPerDay) fail.push("classic layout must not show price per day");
if (classic.cardTops.length !== 3 || Math.max(...classic.cardTops) <= maxTop)
  fail.push("classic layout keeps a pass below the fold (that is the gap the V2 closes)");
for (const f of fail) console.error("ROLLBACK_CHECK FAIL " + f);
console.log(fail.length ? "ROLLBACK_CHECK FAIL" : "ROLLBACK_CHECK_DONE OK");
process.exit(fail.length ? 1 : 0);