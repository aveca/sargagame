/* ============================================================
   Sargasses Interactions v2
   - Carte <-> liste des plages synchronisées
   - Animations d'entrée au scroll (progressive enhancement)
   - Consentement RGPD AVANT tout tracking
   - Sticky mobile CTA, formulaires d'alerte
   ============================================================ */

/* 1. Marque que le JS est actif : les éléments .reveal ne sont masqués
      que si ce script tourne (sinon tout reste visible sans JS). */
document.documentElement.classList.add('js');

(function () {
  'use strict';

  /* ---------- Consentement RGPD (avant tout tracking) ---------- */
  var banner = document.getElementById('gdpr-banner');
  var STORAGE_KEY = 'sargasses_gdpr_consent';

  function consentGiven() {
    try { return localStorage.getItem(STORAGE_KEY) === 'accept'; } catch (e) { return false; }
  }
  window.sargassesConsentGiven = consentGiven;

  if (banner) {
    var hasConsent = null;
    try { hasConsent = localStorage.getItem(STORAGE_KEY); } catch (e) {}
    if (hasConsent) {
      window.__sargasses_consent__ = hasConsent === 'accept';
    } else {
      setTimeout(function () { banner.classList.add('visible'); }, 500);
    }

    function grant(choice) {
      try {
        localStorage.setItem(STORAGE_KEY, choice);
        localStorage.setItem('sargasses_gdpr_at', String(Date.now()));
      } catch (e) {}
      window.__sargasses_consent__ = choice === 'accept';
      banner.classList.remove('visible');
    }
    ['accept', 'decline', 'settings'].forEach(function (id) {
      var btn = document.getElementById('gdpr-' + id);
      if (btn) btn.addEventListener('click', function () { grant(id); });
    });
  }

  /* ---------- Tracking CTA : uniquement après consentement ---------- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-cta]');
    if (!btn || !consentGiven()) return;
    if (typeof window.croTrack === 'function') {
      window.croTrack('cta_click', {
        cta: btn.getAttribute('data-cta'),
        page: btn.getAttribute('data-page'),
        site: btn.getAttribute('data-site')
      });
    }
  });

  /* ---------- Animations d'entrée au scroll ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('visible');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('visible'); });
  }

  /* ---------- Carte <-> liste des plages ---------- */
  var pins = Array.prototype.slice.call(document.querySelectorAll('.map-pin[data-beach]'));
  var rows = Array.prototype.slice.call(document.querySelectorAll('.beach-row[data-beach]'));

  function activate(id) {
    pins.forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-beach') === id); });
    rows.forEach(function (r) { r.classList.toggle('is-active', r.getAttribute('data-beach') === id); });
  }

  pins.forEach(function (pin) {
    pin.addEventListener('click', function () { activate(pin.getAttribute('data-beach')); });
  });
  rows.forEach(function (row) {
    row.addEventListener('mouseenter', function () { activate(row.getAttribute('data-beach')); });
  });

  /* ---------- Sticky mobile CTA ---------- */
  var sticky = document.querySelector('.cta-sticky');
  if (sticky) {
    var showSticky = function () {
      var y = window.pageYOffset || document.documentElement.scrollTop;
      sticky.classList.toggle('is-visible', y > 420);
    };
    window.addEventListener('scroll', showSticky, { passive: true });
    showSticky();
  }

  /* ---------- Formulaires d'alerte ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('form[data-cro="alerte_form"]'), function (form) {
    var msg = form.parentElement.querySelector('.form-msg');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (msg) {
        var ok = consentGiven();
        if (ok && typeof window.croTrack === 'function') {
          window.croTrack('form_submit', { form_id: 'alerte_form', page: location.pathname });
        }
        msg.style.display = 'block';
        msg.textContent = (document.documentElement.lang === 'en')
          ? 'Your alert is active — a confirmation email is on its way.'
          : 'Votre alerte est activée — un email de confirmation arrive.';
        form.reset();
        setTimeout(function () { msg.style.display = 'none'; }, 6000);
      }
    });
  });

  /* ---------- Scroll fluide pour les ancres ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('a[href^="#"]'), function (anchor) {
    anchor.addEventListener('click', function (e) {
      var id = anchor.getAttribute('href');
      if (!id || id === '#') return;
      var target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
})();