import { describe, expect, it } from 'vitest'
import { clampGhostScale, clampGhostOffset, labelForCameraDevice } from './cameraGuide'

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
