// Reprise d'un ABONNEMENT B2C en attente (retour `?mollie_return=1` perdu).
//
// POURQUOI CE FICHIER EXISTE
// L'utilisateur a payé son abonnement mensuel (b2c_monthly, Mollie) puis a fermé
// l'onglet avant le retour sur le site — ou Safari a vidé le sessionStorage lors
// du rebond vers l'app Mollie. Le marqueur `sg_mollie_pending` (`sub:true`) reste
// alors en localStorage sans que personne ne le relise : le client a PAYÉ et n'a
// rien. Au boot suivant, sur N'IMPORTE QUELLE page (pas seulement l'accueil), on
// revérifie l'abonnement par email (`verify_subscription` → grants `b2c_sub`) et
// l'on pose l'accès. Coût : 1 POST, UNE seule fois (purge après succès).
//
// POURQUOI CE FICHIER EST CHARGÉ EN `import()` (LAZY) ET PAS EN IMPORT STATIQUE
// Le chemin critique JS du reboot a un budget CI DUR de 210 Ko gzip
// (`scripts/check-bundle-budget.cjs`, cf. l'avertissement L16-19 de
// `src/Sargasses_PROD.jsx` : un import mort de PassOffer y avait déjà coûté
// +0,6 Ko gzip). Cette reprise est un filet de sécurité asynchrone : elle n'a
// AUCUN besoin d'être présente au premier paint. En la sortant du chunk EAGER on
// récupère toute la marge consommée par la tuile d'abonnement, et une reprise
// manquée ne casse rien (l'accès sera posé au prochain chargement, ou via
// « Mon accès »). Le module reçoit `sgVerifySub`/`track` en paramètre : AUCUNE
// dépendance circulaire avec `Sargasses_PROD.jsx`.
//
// CONTRAT : jamais d'exception qui remonte (filet best-effort), jamais d'écriture
// de premium sur une simple supposition, jamais d'affichage d'erreur.

/** Reprise best-effort d'un abonnement B2C payé mais non débloqué.
 *  @param {(email:string)=>Promise<{active?:boolean}>} sgVerifySub vérif serveur
 *  @param {(event:string,params?:object)=>void} track analytics (best-effort) */
export async function recoverPendingSub(sgVerifySub, track) {
  try {
    // Déjà débloqué (pass actif, abonnement déjà posé) → rien à faire.
    if (localStorage.getItem("sg_premium") === "1") return
    // Marche déjà traitée par l'effet `?mollie_return=1` (qui a sa propre
    // logique anti-replay + purge) : on ne double pas le POST.
    if (/[?&]mollie_return=1/.test(window.location.search || "")) return
    let pend = null
    try { pend = JSON.parse(localStorage.getItem("sg_mollie_pending") || "null") } catch (_) {}
    // Seuls les pendings d'ABONNEMENT nous concernent (`sub:true` + email).
    // Un pending de pass n'a rien à récupérer ici : son accès est local
    // (`sg_premium_pass_end`) et posé par le webhook/manuel.
    if (!pend || pend.sub !== true || !pend.email) return
    // Anti-spam : 1 tentative / 10 min. Un paiement abandonné ne doit pas
    // déclencher un POST à chaque page vue (coût serveur + batterie mobile).
    const last = Number(localStorage.getItem("sg_sub_verify_ts") || "0")
    if (Date.now() - last < 600000) return
    try { localStorage.setItem("sg_sub_verify_ts", String(Date.now())) } catch (_) {}
    // Abandon certain au bout de 7 jours : le webhook n'arrivera jamais, on
    // purge pour ne plus jamais re-demander.
    if ((pend.ts || 0) && Date.now() - pend.ts > 7 * 86400000) {
      try { localStorage.removeItem("sg_mollie_pending") } catch (_) {}
      return
    }
    const v = await sgVerifySub(pend.email)
    if (v && v.active) {
      try {
        localStorage.setItem("sg_premium", "1")
        localStorage.setItem("sg_premium_email", pend.email)
        localStorage.setItem("sg_premium_welcome", "1")
        // Étiquette de déblocage : subscription_id si connu, sinon email.
        localStorage.setItem("sg_mollie_done_" + (pend.subscriptionId || pend.email), "1")
        localStorage.removeItem("sg_mollie_pending")
      } catch (_) {}
      try { track("sg_conversion", { session_id: pend.subscriptionId || pend.email, method: "mollie_b2c_sub_boot", plan: pend.plan || undefined }) } catch (_) {}
    }
  } catch (_) {}
}