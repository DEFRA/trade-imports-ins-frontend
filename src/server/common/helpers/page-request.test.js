import { config } from '../../../config/config.js'
import { isPageRequest } from './page-request.js'

describe('#isPageRequest', () => {
  const configuredAssetPath = config.get('assetPath')

  afterEach(() => {
    config.set('assetPath', configuredAssetPath)
  })

  test('a request under the configured asset path is not a page request, and one under the default asset path is', () => {
    config.set('assetPath', '/assets')

    expect(isPageRequest({ path: '/assets' })).toBe(false)
    expect(isPageRequest({ path: '/assets/application.js' })).toBe(false)
    expect(isPageRequest({ path: '/public/application.js' })).toBe(true)
  })
})
