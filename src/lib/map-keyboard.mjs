/**
 * Keyboard contract for the interactive beach map (WorldMapView).
 *
 * The SVG pins are pointer-only by nature; this module holds the PURE logic
 * the HTML keyboard layer uses, so it is locked by unit tests:
 *
 *  - roving tabindex: the whole pin set is ONE tab stop, arrow keys move it
 *    (Home/End jump to the edges, both directions wrap);
 *  - honest accessible names: a DATED reading (12-36 h) never reuses the
 *    current verdict word ("propre"/"a eviter"), it announces the age of the
 *    last observation instead, exactly like the visible map labels.
 */

/**
 * Next roving-tabindex position for a key press.
 * Returns null when the key does not move focus (or the list is empty).
 */
export function nextPinIndex(current, length, key) {
  const n = Math.floor(Number(length))
  if (!Number.isFinite(n) || n <= 0) return null
  let i = Number.isInteger(current) ? current : 0
  if (i < 0) i = 0
  if (i > n - 1) i = n - 1
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (i + 1) % n
    case "ArrowLeft":
    case "ArrowUp":
      return (i - 1 + n) % n
    case "Home":
      return 0
    case "End":
      return n - 1
    default:
      return null
  }
}

/**
 * Accessible name of one map pin.
 *
 * - dated (12-36 h): name · [day] · age. The verdict word is NEVER included:
 *   the last observed state is not a current recommendation.
 * - current (<12 h): name · [day] · status word.
 * - unknown status: name · [day] · fallback word supplied by the caller.
 */
export function pinAccessibleLabel({ name, dayLabel, statusLabel, ageLabel, dated, fallbackLabel }) {
  const parts = [name, dayLabel].filter(Boolean)
  if (dated) parts.push(ageLabel || fallbackLabel)
  else parts.push(statusLabel || fallbackLabel)
  return parts.filter(Boolean).join(" · ")
}
