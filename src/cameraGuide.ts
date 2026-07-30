export const MIN_OVERLAY_OPACITY = 0.15
export const MAX_OVERLAY_OPACITY = 0.85
export const DEFAULT_OVERLAY_OPACITY = 0.45

/**
 * Clamps the ghost-baseline overlay opacity shown during live camera guide
 * mode. Too faint and the user can't see anything to line up against; too
 * strong and the ghost blocks the live feed it's supposed to help align.
 * Non-finite input (e.g. a stale/garbage slider value) falls back to the
 * default mid-strength ghost rather than propagating NaN into inline styles.
 */
export function clampOverlayOpacity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_OVERLAY_OPACITY
  return Math.min(MAX_OVERLAY_OPACITY, Math.max(MIN_OVERLAY_OPACITY, value))
}
