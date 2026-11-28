// Audit visuel paywall PremiumModal (lecture seule, aucun paiement initié).
// Parcours : deep-link ?paywall=1 -> capture mobile + desktop.
// Aucun clic sur les CTA de paiement : on n'appelle jamais l'API Mollie.
//
// Cette version extrait UNIQUEMENT ce qui est réellement visible dans le
// viewport (rect intersecte le viewport, styles calculés) : c'est la preuve
// factuelle de ce que l'utilisateur voit SANS scroller, et de l'ordre de
// lecture réel (bas -> haut par y). Sert de "avant" pour toute refonte.
import { chromium } from "playwright";

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:4173";
const OUT = process.env.OUT_DIR || "C:/Users/user/AppData/Local/Temp/opencode/paywall-audit";

const browser = await chromium.launch();
const results = [];

for (const vp of [
  { name: "mobile", width: 390, height: 844, isMobile: true, hasTouch: true, dsf: 2, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" },
  { name: "desktop", width: 1440, height: 900, isMobile: false, hasTouch: false, dsf: 1, ua: undefined },
]) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dsf,
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    userAgent: vp.ua,
  });
  const p = await ctx.newPage();
  const msgs = [];
  p.on("console", (m) => { if (m.type() === "error") msgs.push(m.text().slice(0, 120)); });
  p.on("pageerror", (e) => msgs.push("PAGEERROR " + String(e).slice(0, 120)));
  const goto = Date.now();
  await p.goto(BASE + "/?paywall=1", { waitUntil: "load", timeout: 60000 });
  let modalVisible = false;
  try {
    await p.waitForFunction(() => !window.location.search.includes("paywall=1"), null, { timeout: 20000 });
    await p.waitForTimeout(2500); // laisser le chunk lazy + animos se poser
    modalVisible = true;
  } catch { /* handler non exécuté ou modal absent */ }
  const path = `${OUT}/${vp.name}-paywall.png`;
  if (modalVisible) {
    await p.screenshot({ path, fullPage: true });
    // Aussi une capture du seul premier écran (ce que l'utilisateur voit d'abord)
    await p.screenshot({ path: `${OUT}/${vp.name}-paywall-first.png` });
  }
  const facts = await p.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const panel = q('[role="dialog"]');
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const vis = (el) => {
      if (!el) return false;
      const b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2) return false;
      if (b.bottom < 0 || b.top > innerHeight) return false;
      const c = getComputedStyle(el);
      if (c.visibility === "hidden" || c.display === "none" || Number(c.opacity) === 0) return false;
      return true;
    };
    // Éléments texte visibles, dédupliqués par parent (on ne garde que les nœuds
    // les plus profonds porteurs de texte) — ordre de lecture haut -> bas.
    const leaves = [];
    const walk = (el) => {
      for (const c of el.children) walk(c);
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
      if (own && vis(el)) leaves.push({ tag: el.tagName.toLowerCase(), txt: own.slice(0, 120), box: r(el) });
    };
    if (panel) walk(panel);
    leaves.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
    const inView = leaves.filter((l) => l.box.y < innerHeight);
    return {
      modalRoot: !!panel,
      panelBox: panel ? r(panel) : null,
      visibleLeafCount: inView.length,
      belowFoldCount: leaves.length - inView.length,
      firstScreenTexts: inView.slice(0, 40).map((l) => `${l.box.y}|${l.box.x}|${l.txt}`),
      totalLeaf: leaves.length,
    };
  }).catch((e) => ({ error: String(e).slice(0, 120) }));
  const t = (Date.now() - goto) / 1000;
  results.push({ viewport: vp.name, ms: Math.round(t), modalVisible, screenshot: modalVisible ? path : null, errors: msgs.slice(0, 5), facts });
  await ctx.close();
}

await browser.close();
for (const res of results) {
  console.log(`PAYWALL_SHOT ${res.viewport} ms=${res.ms} modal=${res.modalVisible} errors=${JSON.stringify(res.errors)}`);
  console.log(`  facts=${JSON.stringify(res.facts)}`);
  console.log(`  shot=${res.screenshot}`);
}
console.log("AUDIT_DONE");