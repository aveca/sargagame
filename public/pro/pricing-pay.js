(function () {
  var host = String(location.hostname || "").replace(/^www\./, "");
  var supportByHost = {
    "sargasses-martinique.com": "support@sargasses-martinique.com",
    "sargasses-guadeloupe.com": "support@sargasses-guadeloupe.com",
    "sargassummiami.com": "support@sargassummiami.com",
    "sargassumcancun.com": "support@sargassumcancun.com",
    "sargassumpuntacana.com": "support@sargassumpuntacana.com",
    "sargazotulum.com": "support@sargazotulum.com"
  };
  var usd = host === "sargassummiami.com" || host === "sargassumcancun.com" || host === "sargassumpuntacana.com" || host === "sargazotulum.com";
  var support = supportByHost[host] || "support@sargasses-martinique.com";
  document.querySelectorAll("[data-eur][data-usd]").forEach(function (link) {
    link.href = usd ? link.getAttribute("data-usd") : link.getAttribute("data-eur");
    link.setAttribute("data-price-key", usd ? link.getAttribute("data-key-usd") : link.getAttribute("data-key-eur"));
  });
  document.querySelectorAll("[data-support]").forEach(function (link) {
    link.href = "mailto:" + support;
    link.textContent = support;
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
  function beacon(event, priceKey) {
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

  // ═══ Mollie : abonnement récurrent B2B (ajout TASK-P2-002) — rollback ?flag=0 ═══
  document.querySelectorAll("[data-plan]").forEach(function (link) {
    link.addEventListener("click", function (ev) {
      ev.preventDefault();
      var plan = link.getAttribute("data-plan");
      var row = link.closest ? link.closest(".payrow") : null;
      var emailInput = row ? row.querySelector('input[type="email"]') : null;
      var em = emailInput ? (emailInput.value || "").trim() : "";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) {
        if (emailInput) emailInput.focus();
        return;
      }
      var btnText = link.textContent;
      link.textContent = "Paiement…";
      link.disabled = true;
      fetch("/api/mollie.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_subscription",
          plan: plan,
          hosted: 1,
          email: em,
          source: "b2b_pricing_" + plan,
          island: "mq"
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          link.textContent = btnText;
          link.disabled = false;
          if (d && d.checkoutUrl) {
            location.href = d.checkoutUrl;
          } else {
            var suffix = plan === "pro_monthly" ? "Pro" : "Brief";
            var el = document.getElementById("mollieResult" + suffix);
            if (el) {
              el.style.display = "block";
              el.textContent = d && d.error ? d.error : "Paiement momentanément indisponible — réessayez.";
            }
          }
        })
        .catch(function () {
          link.textContent = btnText;
          link.disabled = false;
        });
    });
  });
})();
