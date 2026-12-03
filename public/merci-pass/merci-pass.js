/* Confirmation Pass — polling borne (mode test).
   Corrige le defaut de l'ancienne page /merci/ : une reponse NON-JSON
   (page d'erreur HTML d'un CDN, pare-feu) ne relance plus indefiniment —
   elle compte comme un echec et le poll s'arrete apres MAX_TRIES. */
(function () {
  var MAX_TRIES = 30;          // ~60 s de confirmation arbitraire
  var INTERVAL_MS = 2000;
  var HARD_STOP_MS = 90000;    // plafond dur, independant du nb de tentatives

  var title = document.getElementById('title');
  var body = document.getElementById('body');
  var extra = document.getElementById('extra');
  var emailBox = document.getElementById('emailBox');
  var emailValue = document.getElementById('emailValue');
  var back = document.getElementById('back');

  var started = Date.now();
  var tries = 0;
  var timer = null;

  function setState(text) { title.textContent = text; }
  function setBody(text) { body.textContent = text; }
  function showEmail(email) {
    if (!email) return;
    emailValue.textContent = email;
    emailBox.classList.add('on');
  }

  function finish(state, data) {
    data = data || {};
    if (timer) { clearTimeout(timer); timer = null; }

    if (state === 'paid') {
      setState('Accès confirmé');
      setBody("L'accès est ouvert. Retrouvez-le à tout moment avec l'email du paiement.");
      showEmail(data.email);
      var dest = data.access_url || '/';
      back.setAttribute('href', dest);
      back.textContent = data.beach_id ? 'Retour à la plage consultée' : 'Retour à la carte';
      return true;
    }
    if (state === 'ended') {
      setState('Accès retiré');
      setBody('Ce paiement a été remboursé ou contesté : l\'accès correspondant a été révoqué.');
      return true;
    }
    if (state === 'expired') {
      setState('Accès expiré');
      setBody('La durée de ce Pass est écoulée. Vous pouvez en racheter un depuis la page de l\'offre.');
      back.setAttribute('href', '/pass/');
      back.textContent = 'Voir les Pass';
      return true;
    }
    return false;
  }

  function fail(message) {
    if (timer) { clearTimeout(timer); timer = null; }
    setState('Confirmation en attente');
    setBody(message || "La confirmation n'est pas encore arrivée. Gardez cette page, ou retrouvez l'accès plus tard avec votre email — un retour navigateur ne confirme jamais un paiement.");
  }

  function poll() {
    if (Date.now() - started > HARD_STOP_MS) { fail(); return; }
    var id = new URLSearchParams(location.search).get('session_id') || '';
    if (!id) {
      setState('Session absente');
      setBody("Aucun identifiant de paiement dans l'adresse. Si vous avez payé, utilisez l'email de la commande ci-dessous.");
      return;
    }
    fetch('/api/pass-status?session_id=' + encodeURIComponent(id), { cache: 'no-store' })
      .then(function (r) {
        return r.json().then(function (j) { return { ok: r.ok, j: j }; }, function () {
          return { ok: false, j: null };   // reponse non-JSON : compte comme un echec
        });
      })
      .then(function (res) {
        if (finish(res.j && res.j.state, res.j)) return;
        tries += 1;
        if (tries >= MAX_TRIES) { fail(); return; }
        timer = setTimeout(poll, INTERVAL_MS);
      })
      .catch(function () {
        tries += 1;
        if (tries >= MAX_TRIES) { fail(); return; }
        timer = setTimeout(poll, INTERVAL_MS);
      });
  }

  document.getElementById('restore').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = document.getElementById('restoreEmail');
    var msg = document.getElementById('restoreMsg');
    var email = String(input.value || '').trim().toLowerCase();
    if (!email || email.indexOf('@') < 0) {
      msg.textContent = 'Entrez un email valide.';
      msg.className = 'restore-msg err';
      return;
    }
    msg.textContent = 'Recherche…';
    msg.className = 'restore-msg';
    fetch('/api/pass-lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email })
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }, function () { return { ok: false, j: null }; }); })
      .then(function (res) {
        var j = res.j || {};
        if (res.ok && j.found) {
          msg.textContent = 'Accès trouvé — ouverture…';
          msg.className = 'restore-msg ok';
          setTimeout(function () { window.location.href = j.access_url || '/'; }, 400);
          return;
        }
        msg.textContent = j.state === 'expired'
          ? "Aucun accès actif pour cet email (la dernière durée est écoulée)."
          : "Aucun accès actif pour cet email.";
        msg.className = 'restore-msg err';
      })
      .catch(function () { msg.textContent = 'Recherche impossible. Réessayez.'; msg.className = 'restore-msg err'; });
  });

  poll();
})();