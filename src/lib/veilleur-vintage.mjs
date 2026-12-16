/**
 * veilleur-vintage.mjs — « Le Veilleur » VINTAGE : construction PURE du SVG.
 *
 * Esthétique rétro façon GIF :
 *  - palette LIMITÉE (5 teintes max) via les tokens --oi-* du design system
 *    Ocean Intelligence → suit data-oi-theme sombre/clair ;
 *  - contours épais, ombre dure, tramage halftone (motif de points) ;
 *  - animation par FRAMES discrètes (paliers, jamais d'interpolation) :
 *    flottement 2 positions, clignement, regard qui saute, signal d'antenne
 *    en 3 positions. Les keyframes CSS à `steps(1)` sont dans
 *    src/VeilleurVintage.css ; prefers-reduced-motion = frame figée.
 *
 * Module pur (aucun React/DOM) : testable directement en node et
 * réutilisable. Le composant React (src/VeilleurVintage.jsx) l'enveloppe.
 *
 * Humeurs : serein → --oi-ok, scan → --oi-gold, vigilant → --oi-warn,
 * alerte → --oi-bad (alias historiques calm/alert acceptés).
 */

export const VV_MOODS = {
  serein: 'ok',
  scan: 'gold',
  vigilant: 'warn',
  alerte: 'bad',
}

const MOOD_ALIAS = { calm: 'serein', alert: 'alerte', happy: 'serein' }

export function normalizeMood(mood) {
  const m = MOOD_ALIAS[mood] || mood
  return VV_MOODS[m] ? m : 'serein'
}

const clampSize = (size) => {
  const n = Number(size)
  if (!Number.isFinite(n) || n <= 0) return 72
  return Math.max(12, Math.min(512, Math.round(n)))
}

export function veilleurVintageSvg({ mood = 'serein', size = 72 } = {}) {
  const m = normalizeMood(mood)
  const iris = `var(--oi-${VV_MOODS[m]})`
  const s = clampSize(size)
  const ink = 'var(--oi-ink)'
  const paper = 'var(--oi-surface)'
  return `<svg class="vv" data-mascot="veilleur-vintage" data-mood="${m}" width="${s}" height="${s}" viewBox="0 0 120 120" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
<defs>
<pattern id="vvDots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="${ink}" opacity=".28"/></pattern>
</defs>
<ellipse cx="60" cy="98" rx="24" ry="4.5" fill="${ink}" opacity=".14"/>
<g class="vv-float">
<g data-vv-part="antenna">
<line x1="60" y1="40" x2="60" y2="20" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
<circle cx="60" cy="16" r="5.2" fill="var(--oi-gold)" stroke="${ink}" stroke-width="3"/>
<circle cx="58.4" cy="14.6" r="1.3" fill="${paper}"/>
<g class="vv-signal" fill="none" stroke="var(--oi-gold)" stroke-width="2.4" stroke-linecap="round">
<path class="vv-sig vv-sig1" d="M68 9a10 10 0 0 1 0 14"/>
<path class="vv-sig vv-sig2" d="M73 6a16 16 0 0 1 0 20"/>
<path class="vv-sig vv-sig3" d="M78 3a22 22 0 0 1 0 26"/>
</g>
</g>
<g data-vv-part="wing-left">
<rect x="5" y="51" width="24" height="25" rx="2" fill="var(--oi-accent)" stroke="${ink}" stroke-width="3"/>
<rect x="5" y="51" width="24" height="25" rx="2" fill="url(#vvDots)"/>
<path d="M17 52v23M6 63.5h22" stroke="${ink}" stroke-width="2" opacity=".55"/>
<line x1="29" y1="63" x2="37" y2="63" stroke="${ink}" stroke-width="3"/>
</g>
<g data-vv-part="wing-right">
<rect x="91" y="51" width="24" height="25" rx="2" fill="var(--oi-accent)" stroke="${ink}" stroke-width="3"/>
<rect x="91" y="51" width="24" height="25" rx="2" fill="url(#vvDots)"/>
<path d="M103 52v23M92 63.5h22" stroke="${ink}" stroke-width="2" opacity=".55"/>
<line x1="91" y1="63" x2="83" y2="63" stroke="${ink}" stroke-width="3"/>
</g>
<g data-vv-part="body">
<rect x="37" y="41" width="46" height="47" rx="13" fill="${paper}" stroke="${ink}" stroke-width="3.5"/>
<path d="M37 62h46v13a13 13 0 0 1-13 13H50a13 13 0 0 1-13-13z" fill="${ink}" opacity=".1"/>
<path d="M37 62h46v13a13 13 0 0 1-13 13H50a13 13 0 0 1-13-13z" fill="url(#vvDots)"/>
<path d="M77 43.5l1.7 4.3 4.3 1.7-4.3 1.7-1.7 4.3-1.7-4.3-4.3-1.7 4.3-1.7z" fill="var(--oi-gold)"/>
</g>
<g data-vv-part="eye">
<circle cx="60" cy="66" r="20" fill="${paper}" stroke="${ink}" stroke-width="3.5"/>
<g class="vv-look">
<g class="vv-blink">
<circle cx="60" cy="66" r="13.5" fill="${iris}"/>
<path d="M46.5 66a13.5 13.5 0 0 0 27 0z" fill="${ink}" opacity=".2"/>
<ellipse class="vv-pupil" cx="60" cy="67" rx="5" ry="6.2" fill="${ink}"/>
<circle cx="55.4" cy="61.4" r="2.7" fill="${paper}"/>
<circle cx="64.6" cy="60.6" r="1.4" fill="var(--oi-gold)"/>
</g>
</g>
</g>
</g>
</svg>`
}
