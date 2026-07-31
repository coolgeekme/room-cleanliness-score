import { describe, expect, it } from 'vitest'
import { clampGhostScale, clampGhostOffset, filterRearLensDevices, isRearLensLabel, labelForCameraDevice } from './cameraGuide'

describe('clampGhostScale', () => {
  it('keeps values already inside the usable ghost-fit range unchanged', () => {
    expect(clampGhostScale(1.2)).toBe(1.2)
  })

  it('floors values below the minimum so the ghost never shrinks to nothing', () => {
    expect(clampGhostScale(0.1)).toBe(0.4)
    expect(clampGhostScale(-2)).toBe(0.4)
  })

  it('caps values above the maximum so the ghost never balloons off-screen', () => {
    expect(clampGhostScale(9)).toBe(2.5)
  })

  it('treats non-finite input as the default 1x scale', () => {
    expect(clampGhostScale(Number.NaN)).toBe(1)
  })
})

describe('clampGhostOffset', () => {
  it('keeps values inside the pan range unchanged', () => {
    expect(clampGhostOffset(50, 300)).toBe(50)
  })

  it('clamps to +-limit so the ghost cannot be dragged fully off the stage', () => {
    expect(clampGhostOffset(9999, 300)).toBe(300)
    expect(clampGhostOffset(-9999, 300)).toBe(-300)
  })

  it('treats non-finite input as centered (zero offset)', () => {
    expect(clampGhostOffset(Number.NaN, 300)).toBe(0)
  })
})

describe('labelForCameraDevice', () => {
  it('recognizes an iPhone-style ultra-wide rear lens label', () => {
    expect(labelForCameraDevice('Back Ultra Wide Camera')).toBe('0.5×')
  })

  it('recognizes an iPhone-style standard wide rear lens label', () => {
    expect(labelForCameraDevice('Back Camera')).toBe('1×')
  })

  it('recognizes an iPhone-style telephoto rear lens label', () => {
    expect(labelForCameraDevice('Back Telephoto Camera')).toBe('3×')
  })

  it('is case-insensitive when matching lens keywords', () => {
    expect(labelForCameraDevice('back ultra wide camera')).toBe('0.5×')
  })

  it('falls back to a generic camera label for an unrecognized or missing label', () => {
    expect(labelForCameraDevice('')).toBe('Camera')
    expect(labelForCameraDevice('USB Video Device')).toBe('Camera')
  })
})

describe('isRearLensLabel', () => {
  it('accepts explicit back/rear-lens labels', () => {
    expect(isRearLensLabel('Back Camera')).toBe(true)
    expect(isRearLensLabel('Back Ultra Wide Camera')).toBe(true)
    expect(isRearLensLabel('Back Telephoto Camera')).toBe(true)
    expect(isRearLensLabel('Rear Camera')).toBe(true)
  })

  it('accepts environment-facing labels reported by some Android/desktop browsers', () => {
    expect(isRearLensLabel('camera2 0, facing back')).toBe(true)
  })

  // The reported bug: a device whose label doesn't clearly say "back" but
  // also isn't the front camera should not silently be treated as safe to
  // offer as a rear lens option — ambiguous labels must be rejected, not
  // guessed at, because guessing wrong hands the user their selfie camera.
  it('rejects front-facing labels even when a keyword like "wide" might otherwise match', () => {
    expect(isRearLensLabel('Front Camera')).toBe(false)
    expect(isRearLensLabel('Front TrueDepth Camera')).toBe(false)
    expect(isRearLensLabel('FaceTime HD Camera')).toBe(false)
    expect(isRearLensLabel('camera2 1, facing front')).toBe(false)
  })

  it('rejects ambiguous labels that name a lens type without confirming rear placement', () => {
    // "Wide Camera" alone (no "back"/"rear"/"environment") is exactly the
    // ambiguous case that caused the 0.5x button to select a front camera —
    // do not guess it's a rear lens just because it mentions a lens type.
    expect(isRearLensLabel('Wide Camera')).toBe(false)
    expect(isRearLensLabel('')).toBe(false)
    expect(isRearLensLabel('USB Video Device')).toBe(false)
  })
})

describe('filterRearLensDevices', () => {
  it('keeps only devices whose label confirms a rear-facing lens, dropping the front camera entirely', () => {
    const devices = [
      { deviceId: 'front-1', label: 'Front Camera' },
      { deviceId: 'back-wide', label: 'Back Camera' },
      { deviceId: 'back-ultra', label: 'Back Ultra Wide Camera' },
    ]

    const result = filterRearLensDevices(devices)

    expect(result.map(device => device.deviceId)).toEqual(['back-wide', 'back-ultra'])
  })

  it('drops ambiguous unlabeled devices rather than risk offering the front camera', () => {
    const devices = [
      { deviceId: 'unknown-1', label: '' },
      { deviceId: 'back-wide', label: 'Back Camera' },
    ]

    const result = filterRearLensDevices(devices)

    expect(result.map(device => device.deviceId)).toEqual(['back-wide'])
  })
})
