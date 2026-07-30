import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('mobile image selection', () => {
  it('uses a generic file picker for the saved baseline instead of a camera-oriented image picker', () => {
    const html = renderToStaticMarkup(<App />)
    const inputs = html.match(/<input[^>]+type="file"[^>]*\/>/g) ?? []

    expect(inputs).toHaveLength(2)
    expect(inputs[0]).not.toContain('accept=')
    expect(inputs[0]).not.toContain('capture=')
  })
})
