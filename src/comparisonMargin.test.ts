import { describe, expect, it } from 'vitest'
import { comparisonMargin } from './analyze'

describe('comparisonMargin', () => {
  it('stays small so floor-level clutter near the bottom of the frame is still compared', () => {
    // A 400x300 frame previously reused the wide alignment-search margin
    // (22% of the shorter side = 66px) as the comparison-loop bound too,
    // which silently excluded the bottom ~66px of every photo — exactly
    // where clutter (laundry piles, boxes) tends to accumulate. Per-pixel
    // sampling already guards against out-of-bounds reads via
    // sampleBilinear, so the comparison margin only needs to cover a few
    // pixels of slack, not the full alignment search radius.
    const width = 400
    const height = 300

    const margin = comparisonMargin(width, height)

    expect(margin).toBeLessThanOrEqual(10)
  })

  it('never returns a negative or zero margin for very small images', () => {
    expect(comparisonMargin(20, 20)).toBeGreaterThanOrEqual(1)
  })
})
