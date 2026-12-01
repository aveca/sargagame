/* Pass Voyageur / Pass Séjour — logique de la landing (mode test)
   Flux : PAS de formulaire email ici (paiement avant email).
   Clic CTA → creation de la session checkout → redirection vers le checkout
   (c'est lui qui demande l'email, puis la carte).
*/
(function () {
  var CFG_URL = '/api/pass-offers.json';
  var CHECKOUT_URL = '/api/pass-checkout';

  var els = {
    testbar: document.getElementById('testbar'),
    offers: document.getElementById('offers'),
    flatNote: document.getElementById('flat-note'),
    paywallOff: document.getElementById('paywall-off'),
    compare: document.getElementById('compare'),
    msg: document.getElementById('msg')
  };

  function showMsg(text, type) {
    els.msg.textContent = text;
    els.msg.className = 'msg ' + type;
    setTimeout(function () { els.msg.className = 'msg'; }, 6000);
  }

  /* Plage consultee avant l'arrivee sur la page : permise par
     ?beach=<slug> (pose par la carte / les fiches plage) ou memorisee
     localement quand le visiteur a consulte une fiche. Sert a ramener
     le client SUR SA PLAGE apres le paiement. */
  function beachId() {
    try {
      var q = new URLSearchParams(location.search).get('beach');
      if (q) return q;
      var local = localStorage.getItem('sg_last_beach') || '';
      if (local) return local;
    } catch (_) {}
    return '';
  }

  function money(n) {
    var v = n / 100;
    return v.toFixed(2).replace('.', ',') + ' €';
  }

  function features(list) {
    return '<ul>' + list.map(function (f) { return '<li>' + f + '</li>'; }).join('') + '</ul>';
  }

  function renderOffers(cfg) {
    els.offers.innerHTML = cfg.offers.map(function (o) {
      return '' +
        '<div class="offer ' + (o.best ? 'best' : '') + '">' +
          (o.badge ? '<span class="badge">' + o.badge + '</span>' : '') +
          '<h3 class="name">' + o.title + '</h3>' +
          '<p class="tagline">' + o.tagline + '</p>' +
          '<div class="price">' + (o.price_label || money(o.amount)) + '</div>' +
          '<div class="unit">' + (o.per_day_label || '') + '</div>' +
          features(o.features) +
          '<button class="cta" data-offer="' + o.key + '">Débloquer mes prévisions</button>' +
        '</div>';
    }).join('');

    els.offers.querySelectorAll('.cta').forEach(function (btn) {
      btn.addEventListener('click', function () { startCheckout(btn, cfg); });
    });
  }

  function startCheckout(btn, cfg) {
    var offer = btn.getAttribute('data-offer');
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Ouverture du paiement…';
    try { localStorage.setItem('sg_checkout_started_at', String(Date.now())); } catch (_) {}

    fetch(CHECKOUT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offer: offer, beach_id: beachId(), currency: cfg.currency })
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error((res.j && res.j.error) || 'checkout indisponible');
        if (!res.j || !res.j.checkout_url) throw new Error('checkout url absente');
        window.location.href = res.j.checkout_url;
      })
      .catch(function (e) {
        btn.disabled = false;
        btn.textContent = label;
        showMsg('Paiement impossible pour le moment. Réessayez. (' + (e.message || e) + ')', 'err');
      });
  }

  fetch(CFG_URL, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('config indisponible'); return r.json(); })
    .then(function (cfg) {
      if (String(cfg.mode) !== 'test') els.testbar.hidden = true;   // bandeau test retire hors mode test
      else els.testbar.hidden = false;

      if (!cfg.paywall_enabled) {                  // kill switch : aucun prix, aucun CTA
        els.paywallOff.hidden = false;
        els.offers.hidden = true;
        els.flatNote.hidden = true;
        els.compare.hidden = true;            // le comparatif contient des prix : masque
        return;
      }
      els.offers.hidden = false;
      els.flatNote.hidden = false;
      els.compare.hidden = false;             // prix affichables seulement ici
      renderOffers(cfg);
    })
    .catch(function () {
      /* Config illisible : on reste en repli sur — AUCUN prix affichable = aucune vente. */
      els.paywallOff.hidden = false;
      showMsg('Offre momentanément indisponible.', 'err');
    });
})();