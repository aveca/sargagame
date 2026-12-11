/**
 * lead-email.mjs — validation partagée d'un email de lead saisi côté client.
 *
 * POURQUOI CE FICHIER : la capture d'email du chat testait `email.includes("@")`,
 * qui accepte "@" seul ou "a@b" → un lead inutilisable était annoncé capturé.
 * Un seul contrat, pur et testable, pour toute saisie d'email de lead :
 * normalisation (trim + minuscules) puis validation d'une adresse complète.
 */

/** Normalise une saisie : trim + minuscules. Ne valide rien. */
export function normalizeLeadEmail(raw) {
  return String(raw ?? '').trim().toLowerCase()
}

/** Vrai seulement pour une adresse complète (partie locale@domaine.tld). */
export function isValidLeadEmail(raw) {
  const email = normalizeLeadEmail(raw)
  if (!email || email.length > 254) return false
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
}
