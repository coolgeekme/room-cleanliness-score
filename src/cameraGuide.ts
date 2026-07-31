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

export const MIN_GHOST_SCALE = 0.4
export const MAX_GHOST_SCALE = 2.5
export const DEFAULT_GHOST_SCALE = 1

/**
 * Clamps the manual ghost-fit scale. Different lenses (ultra-wide vs. main
 * vs. telephoto) frame the same room very differently, so the baseline ghost
 * needs to be resizable to actually match the live feed's field of view —
 * a fixed 1:1 overlay only lines up if both shots used the identical lens.
 * The range covers roughly a 0.5x ultra-wide baseline being fit inside a 2x
 * zoomed-in live view, and vice versa, without letting the ghost shrink to
 * an unusable dot or balloon past any reasonable framing difference.
 */
export function clampGhostScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GHOST_SCALE
  return Math.min(MAX_GHOST_SCALE, Math.max(MIN_GHOST_SCALE, value))
}

/**
 * Clamps a ghost pan offset (in pixels, either axis) to +-limit so a drag
 * gesture can't push the reference image fully outside the camera stage,
 * where the user would lose track of it entirely. Non-finite input recenters
 * to zero rather than propagating NaN into a CSS transform.
 */
export function clampGhostOffset(value: number, limit: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(limit, Math.max(-limit, value))
}

/**
 * Maps a MediaDeviceInfo label to a short zoom-factor badge. iOS/Safari
 * exposes each physical rear lens as a separate camera device with a
 * descriptive label (e.g. "Back Ultra Wide Camera"), which is the only
 * reliable signal available from getUserMedia for which lens is selected —
 * there is no standard "focal length" or "zoom" capability exposed by the
 * WebRTC device API. Falls back to a generic label for desktop webcams and
 * unrecognized devices rather than guessing.
 */
export function labelForCameraDevice(deviceLabel: string): string {
  const label = deviceLabel.toLowerCase()
  if (label.includes('ultra wide')) return '0.5×'
  if (label.includes('telephoto')) return '3×'
  if (label.includes('back') || label.includes('rear') || label.includes('wide')) return '1×'
  return 'Camera'
}

const FRONT_LENS_KEYWORDS = ['front', 'facing front', 'facetime', 'truedepth', 'selfie', 'user']
const REAR_LENS_KEYWORDS = ['back', 'rear', 'facing back', 'facing environment', 'environment']

/**
 * Confirms a MediaDeviceInfo label actually names a rear-facing camera,
 * rather than merely mentioning a lens-type word like "wide". This exists
 * because labelForCameraDevice previously matched any device whose label
 * contained "wide" (or similar) regardless of front/back placement — on
 * some devices the front camera's label includes wording that overlaps with
 * rear-lens naming, which let the "0.5×" button switch to the front camera.
 * Ambiguous or missing labels are rejected (not guessed at): showing no lens
 * button is far less harmful than silently handing the user their own face.
 */
export function isRearLensLabel(deviceLabel: string): boolean {
  const label = deviceLabel.toLowerCase()
  if (FRONT_LENS_KEYWORDS.some(keyword => label.includes(keyword))) return false
  return REAR_LENS_KEYWORDS.some(keyword => label.includes(keyword))
}

/**
 * Filters a list of camera devices down to only those confirmed rear-facing
 * by their label. Used to build the lens-picker row so it can never offer
 * the front/selfie camera as a "lens" option.
 */
export function filterRearLensDevices<T extends { label: string }>(devices: T[]): T[] {
  return devices.filter(device => isRearLensLabel(device.label))
}
