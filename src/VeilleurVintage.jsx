/**
 * VeilleurVintage.jsx — « Le Veilleur » vintage animé façon GIF.
 *
 * Le SVG est construit par src/lib/veilleur-vintage.mjs (fonction pure,
 * testée en node). Ici : enveloppe React minimale + feuille d'animation.
 *
 * - Couleurs : tokens --oi-* uniquement (suit data-oi-theme sombre/clair).
 * - Décoratif par défaut (aria-hidden) : il accompagne toujours un texte qui
 *   porte le sens ; passer `label` pour l'exposer en role="img".
 * - Animation en frames discrètes (steps), coupée sous prefers-reduced-motion.
 * - Aucune image externe, aucun three.js, aucun état.
 */
import React from "react"
import { veilleurVintageSvg } from "./lib/veilleur-vintage.mjs"
import "./VeilleurVintage.css"

const escAttr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))

export default function VeilleurVintage({ mood = "serein", size = 72, label = null }) {
  let svg = veilleurVintageSvg({ mood, size })
  if (label) svg = svg.replace('aria-hidden="true"', `role="img" aria-label="${escAttr(label)}"`)
  return <span data-testid="veilleur-vintage" style={{ display: "inline-block", lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: svg }} />
}
