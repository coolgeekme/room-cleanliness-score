import { describe, expect, it } from 'vitest'
import { clampOverlayOpacity } from './cameraGuide'

describe('clampOverlayOpacity', () => {
  it('keeps values already inside the usable ghost-overlay range unchanged', () => {
    expect(clampOverlayOpacity(0.4)).toBe(0.4)
  })

  it('floors values below the minimum so the ghost never disappears entirely', () => {
    // Below this, users can no longer see anything to line up against.
    expect(clampOverlayOpacity(0.02)).toBe(0.15)
    expect(clampOverlayOpacity(-1)).toBe(0.15)
  })

  it('caps values above the maximum so the ghost never fully obscures the live feed', () => {
    // Above this, the overlay blocks the live camera view it's supposed to guide.
    expect(clampOverlayOpacity(0.99)).toBe(0.85)
    expect(clampOverlayOpacity(5)).toBe(0.85)
  })

  it('treats non-finite input as the default mid-strength ghost', () => {
    expect(clampOverlayOpacity(Number.NaN)).toBe(0.45)
  })
})
