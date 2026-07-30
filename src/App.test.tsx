import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('mobile image selection', () => {
  it('lets both photo inputs open the device image picker instead of forcing the camera', () => {
    const html = renderToStaticMarkup(<App />)

    expect(html.match(/type="file"/g)).toHaveLength(2)
    expect(html).not.toContain('capture=')
  })
})
