import { describe, expect, it } from 'vitest'
import { filterSmallChangeClusters } from './analyze'

/** Builds a boolean "changed" mask from a compact ASCII grid: '#' = changed, '.' = unchanged. */
function maskFromAscii(rows: string[]): { mask: Uint8Array; width: number; height: number } {
  const height = rows.length
  const width = rows[0].length
  const mask = new Uint8Array(width * height)
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      mask[y * width + x] = row[x] === '#' ? 1 : 0
    }
  })
  return { mask, width, height }
}

describe('filterSmallChangeClusters', () => {
  it('removes a thin one-pixel-wide edge fringe left over from residual misalignment', () => {
    const { mask, width, height } = maskFromAscii([
      '..........',
      '..#.......',
      '.#........',
      '..#.......',
      '..........',
      '..........',
    ])

    const filtered = filterSmallChangeClusters(mask, width, height, 12)

    expect(Array.from(filtered).some(value => value === 1)).toBe(false)
  })

  it('keeps a solid blob of changed pixels representing real clutter, like a pile of laundry', () => {
    const { mask, width, height } = maskFromAscii([
      '..........',
      '..######..',
      '..######..',
      '..######..',
      '..######..',
      '..........',
    ])

    const filtered = filterSmallChangeClusters(mask, width, height, 12)

    expect(Array.from(filtered).some(value => value === 1)).toBe(true)
    // The whole blob should survive, not just part of it.
    expect(filtered.reduce((sum: number, value: number) => sum + value, 0)).toBe(24)
  })
})
