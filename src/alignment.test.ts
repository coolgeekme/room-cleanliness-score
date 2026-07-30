import { describe, expect, it } from 'vitest'
import { findAlignment } from './analyze'

/**
 * Builds a synthetic "detail map" with enough spatial structure for
 * alignment search: a handful of soft Gaussian blobs at fixed, non-aligned
 * positions. This gives local correlation similar to real photo texture
 * (edges/corners of furniture) without any periodicity, so — unlike a
 * repeating sine wave or pure per-pixel noise — there is exactly one
 * translation that minimizes the match error, making the test meaningful.
 */
function syntheticPattern(width: number, height: number): Float32Array {
  const data = new Float32Array(width * height)
  const blobs = [
    { cx: 37, cy: 41, r: 22, amp: 90 },
    { cx: 122, cy: 30, r: 18, amp: 70 },
    { cx: 80, cy: 95, r: 26, amp: 100 },
    { cx: 165, cy: 110, r: 20, amp: 60 },
    { cx: 25, cy: 130, r: 16, amp: 80 },
    { cx: 150, cy: 60, r: 14, amp: 55 },
  ]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = 0
      for (const blob of blobs) {
        const dx = x - blob.cx
        const dy = y - blob.cy
        value += blob.amp * Math.exp(-(dx * dx + dy * dy) / (2 * blob.r * blob.r))
      }
      data[y * width + x] = value
    }
  }
  return data
}

/**
 * Builds a "current" detail map such that sampling it at (x + dx, y + dy)
 * (optionally scaled around the image center) reproduces the reference —
 * i.e. simulates a camera that moved/zoomed between the two shots but the
 * room contents did not change.
 */
function shiftedPattern(reference: Float32Array, width: number, height: number, dx: number, dy: number, scale = 1): Float32Array {
  const data = new Float32Array(width * height)
  const cx = width / 2
  const cy = height / 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // current[y][x] = reference[(y - dy) recentered by scale][(x - dx) recentered by scale]
      const sx = cx + (x - dx - cx) / scale
      const sy = cy + (y - dy - cy) / scale
      const cxi = Math.round(sx)
      const cyi = Math.round(sy)
      if (cxi >= 0 && cxi < width && cyi >= 0 && cyi < height) {
        data[y * width + x] = reference[cyi * width + cxi]
      }
    }
  }
  return data
}

describe('findAlignment', () => {
  it('recovers a small camera shift within the legacy +-14px search window', () => {
    const width = 200
    const height = 160
    const reference = syntheticPattern(width, height)
    const current = shiftedPattern(reference, width, height, 8, -5)

    const result = findAlignment(reference, current, width, height)

    expect(Math.abs(result.x - 8)).toBeLessThanOrEqual(2)
    expect(Math.abs(result.y - -5)).toBeLessThanOrEqual(2)
  })

  it('recovers a larger camera shift that the legacy +-14px window could not reach', () => {
    const width = 200
    const height = 160
    const reference = syntheticPattern(width, height)
    const current = shiftedPattern(reference, width, height, 30, -22)

    const result = findAlignment(reference, current, width, height)

    expect(Math.abs(result.x - 30)).toBeLessThanOrEqual(3)
    expect(Math.abs(result.y - -22)).toBeLessThanOrEqual(3)
  })

  it('tolerates the camera standing slightly closer or farther away (zoom drift)', () => {
    const width = 200
    const height = 160
    const reference = syntheticPattern(width, height)
    const current = shiftedPattern(reference, width, height, 4, 3, 1.05)

    const result = findAlignment(reference, current, width, height)

    expect(Math.abs(result.scale - 1.05)).toBeLessThanOrEqual(0.02)
  })
})
