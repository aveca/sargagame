/**
 * premium-status.mjs — source unique de l'état d'accès Premium local.
 *
 * POURQUOI CE FICHIER : trois surfaces (AccountSheet, SpaceSheet de ChasseHome,
 * « Mon accès » de Sargasses_PROD) qualifiaient « abonné récurrent » avec
 * `sg_premium === "1" && !sg_premium_pass_end`. Or les deux clés COEXISTENT :
 *   - un abonné qui avait acheté un Pass garde sg_premium_pass_end ;
 *   - la récompense parrainage et la récompense photo ÉTENDENT
 *     sg_premium_pass_end pour tout le monde, abonnés compris ;
 *   - une restauration d'abonnement (?premium_email=, retour Mollie) pose
 *     sg_premium=1 sans effacer un ancien pass_end.
 * Conséquence mesurée : un abonné actif se voyait étiqueté « Pass expiré » et
 * perdait l'entrée « Gérer / résilier » (résiliation self-serve inaccessible).
 *
 * RÈGLE : sg_premium="1" est le droit permanent d'abonnement (posé uniquement
 * après vérification serveur) ; sg_premium_pass_end est un droit time-boxé
 * ADDITIONNEL (pass, bonus parrainage/photo). Le premier prime sur le second
 * pour qualifier l'abonnement ; le pass reste exposé séparément (actif/expiré).
 */

function toPositiveMs(v) {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Dérive l'état Premium depuis les clés localStorage brutes.
 * @param {{premium?: string|boolean, passEnd?: string|number, trialEnd?: string|number}} stored
 * @param {number} now horloge de rendu (jamais figée)
 */
export function derivePremiumStatus(stored = {}, now = Date.now()) {
  const at = Number.isFinite(now) ? now : Date.now();
  const recurring = stored?.premium === true || String(stored?.premium ?? '') === '1';
  const passEnd = toPositiveMs(stored?.passEnd);
  const trialEnd = toPositiveMs(stored?.trialEnd);
  const passActive = passEnd > 0 && passEnd > at;
  const passExpired = passEnd > 0 && passEnd <= at;
  const onTrial = recurring && trialEnd > at;
  return { recurring, passEnd, trialEnd, passActive, passExpired, onTrial };
}

/**
 * Nature de l'accès à afficher, par ordre de priorité :
 * essai d'abonnement > abonnement > pass actif > pass expiré > premium local.
 */
export function premiumPlanKind(status) {
  if (!status) return 'premium';
  if (status.onTrial) return 'trial';
  if (status.recurring) return 'subscription';
  if (status.passActive) return 'pass';
  if (status.passExpired) return 'pass-expired';
  return 'premium';
}
