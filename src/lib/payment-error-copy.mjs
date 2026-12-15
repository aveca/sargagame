// Copies d'erreur de l'étape paiement : localisées, honnêtes, actionnables.
//
// Défaut mesuré (390×844, build local, 2026-12-13) : sur échec réseau la caisse
// affichait « Failed to fetch » (jargon anglais brut) et sur réponse serveur
// inexploitable « Paiement impossible. Réessaie. » (aucune issue, aucun contact).
// À cet endroit du tunnel, un message muet = abandon.
//
// NE DÉCIDE RIEN du paiement : ne change ni montant, ni moyen, ni endpoint.
// Ne masque que le jargon ; ne prétend JAMAIS qu'aucun débit n'a eu lieu quand
// c'est inconnu (d'où la phrase « si un paiement a été débité sans accès »).
const NETWORK_RE = /failed to fetch|networkerror|network error|load failed|fetch failed|network request failed|err_internet|err_network|offline/i

export function isNetworkPaymentError(message) {
  return NETWORK_RE.test(String(message || ''))
}

export function paymentErrorCopy(message, lang, supportEmail) {
  const msg = String(message || '').trim()
  const email = String(supportEmail || '').trim()
  const help = email
    ? (lang === "en" ? ` If a payment went through without access, write to ${email} with your email.`
      : lang === "es" ? ` Si se cobró un pago sin acceso, escribe a ${email} con tu email.`
      : ` Si un paiement a été débité sans accès, écris à ${email} avec ton email.`)
    : ""
  if (isNetworkPaymentError(msg)) {
    return lang === "en"
      ? `Connection lost during payment. Check your connection and try again.${help}`
      : lang === "es"
      ? `Se perdió la conexión durante el pago. Verifica tu conexión y reintenta.${help}`
      : `Connexion interrompue pendant le paiement. Vérifie ta connexion et réessaie.${help}`
  }
  // Même copie que l'ancien ternaire : SDK pas encore monté n'est pas un échec.
  if (/not yet loaded|not loaded/i.test(msg)) {
    return lang === "en"
      ? "Secure checkout is loading… one moment."
      : lang === "es"
      ? "El pago seguro está cargando… un momento."
      : "Le paiement sécurisé se charge… patiente un instant."
  }
  // Aucun détail exploitable : l'utilisateur doit savoir quoi faire, et qui joindre.
  if (!msg) {
    return lang === "en"
      ? `Payment could not be completed. Try again in a few seconds.${help}`
      : lang === "es"
      ? `No se pudo completar el pago. Reintenta en unos segundos.${help}`
      : `Le paiement n'a pas abouti. Réessaie dans quelques secondes.${help}`
  }
  // Message déjà spécifique (prix modifié, paiement en cours, annulé…) : intact.
  return msg
}
