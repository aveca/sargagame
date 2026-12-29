(function () {
  var host = String(location.hostname || "").replace(/^www\./, "");
  // Pro honnete 2026-12-28 : alerte@sargasses-martinique.com est une boite
  // morte (courrier perdu) — ne plus reecrire les contacts vers elle.
  // Le contact Pro passe par le formulaire /offres/#pro-question, confirme
  // uniquement si le serveur l'enregistre. Aucun canal invente.
  // Devise par domaine : EUR par défaut, USD sur ces marchés.
  var CURRENCY_BY_HOST = {
    "sargasses-martinique.com": "eur", "sargasses-guadeloupe.com": "eur",
    "sargassummiami.com": "usd", "sargassumcancun.com": "usd",
    "sargassumpuntacana.com": "usd", "sargazotulum.com": "usd"
  };
  var usd = CURRENCY_BY_HOST[host] === "usd";
  document.querySelectorAll("[data-eur][data-usd]").forEach(function (link) {
    link.href = usd ? link.getAttribute("data-usd") : link.getAttribute("data-eur");
    link.setAttribute("data-price-key", usd ? link.getAttribute("data-key-usd") : link.getAttribute("data-key-eur"));
  });
  var corr = "";
  try {
    corr = sessionStorage.getItem("sg_corr") || "";
    if (!corr) {
      corr = window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      sessionStorage.setItem("sg_corr", corr);
    }
  } catch (e) {
    corr = "local";
  }
  // Hygiène analytics (2026-12-19) : aucun beacon depuis localhost ni un
  // preview staging (*.pages.dev hors alias stables de production, miroir de
  // src/lib/remote-analytics.mjs) — sinon pricing_view/CTA_click QA se
  // mélangent au funnel production dans analytics_events.
  var STABLE_PAGES = { "sargagame.pages.dev": 1, "sargagame-mq.pages.dev": 1, "sargagame-gp.pages.dev": 1, "sargagame-florida.pages.dev": 1, "sargagame-puntacana.pages.dev": 1, "sargagame-rivieramaya.pages.dev": 1, "sargagame-tulum.pages.dev": 1 };
  var analyticsOff = !host || host === "localhost" || /\.localhost$/.test(host) || /^127(\.\d{1,3}){3}$/.test(host) ||
    (!STABLE_PAGES[host] && /\.(pages\.dev|workers\.dev|vercel\.app|netlify\.app|trycloudflare\.com)$/.test(host));
  function beacon(event, priceKey) {
    if (analyticsOff) return;
    var body = JSON.stringify({ event: event, livemode: true, correlation_id: corr, price_key: priceKey || null });
    try { navigator.sendBeacon("/api/stripe-track", body); } catch (e) {}
  }
  beacon("pricing_view");
  var pageLang = String(document.documentElement.lang || "fr").slice(0, 2);
  fetch("/api/copernicus/sargassum.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (data) {
    var el = document.getElementById("sat-notice");
    var iso = data && data.erddapTimestamp;
    var age = iso ? (Date.now() - Date.parse(iso)) / 60000 : NaN;
    if (!el || !(age > 900)) return;
    var phrase = pageLang === "es" ? "Dato satelital no actualizado." : pageLang === "en" ? "Satellite data not updated." : "Donnée satellite non actualisée.";
    el.textContent = iso + ". " + phrase;
  }).catch(function () {});
  document.addEventListener("click", function (ev) {
    var link = ev.target && ev.target.closest ? ev.target.closest("a[data-eur]") : null;
    if (!link) return;
    beacon("CTA_click", link.getAttribute("data-price-key"));
    beacon("checkout_started", link.getAttribute("data-price-key"));
  });
})();
