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

describe('camera guide entry point', () => {
  it('does not offer the live line-up guide before a baseline has loaded', () => {
    // On first render (before the async IndexedDB baseline lookup resolves),
    // there is nothing to ghost-overlay yet, so the guide button must not
    // appear — it would open onto an empty/undefined baseline image.
    const html = renderToStaticMarkup(<App />)

    expect(html).not.toContain('camera-guide-launch')
  })
})

