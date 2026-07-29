import { describe, expect, it } from 'vitest'
import { scoreFromChangedFraction } from './analyze'

describe('scoreFromChangedFraction', () => {
  it('treats an unchanged room as the 100% baseline', () => {
    expect(scoreFromChangedFraction(0)).toBe(100)
  })

  it('turns the changed image fraction into a relative cleanliness score', () => {
    expect(scoreFromChangedFraction(0.167)).toBe(83)
    expect(scoreFromChangedFraction(0.5)).toBe(50)
  })

  it('clamps malformed fractions to the score range', () => {
    expect(scoreFromChangedFraction(-0.5)).toBe(100)
    expect(scoreFromChangedFraction(1.5)).toBe(0)
  })
})