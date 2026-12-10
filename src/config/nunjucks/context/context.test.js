import { vi } from 'vitest'

import {
  ANY_ECS_ERROR,
  ecsLine,
  recordLogsWrittenTo
} from '../../../server/common/test-helpers/ecs-log-lines.js'

const mockReadFileSync = vi.fn()

vi.mock('node:fs', async () => {
  const nodeFs = await import('node:fs')

  return {
    ...nodeFs,
    readFileSync: () => mockReadFileSync()
  }
})

const expectedContext = {
  assetPath: '/public/assets',
  getAssetPath: expect.any(Function),
  serviceName: 'trade-imports-ins-frontend',
  serviceUrl: '/',
  authEnabled: true,
  activeNavigationItem: 'dashboard',
  dashboardUrl: '/',
  addressBookUrl: '/address-book',
  userSession: { isAuthenticated: false },
  crumb: ''
}

describe('context and cache', () => {
  beforeEach(() => {
    mockReadFileSync.mockReset()
    vi.resetModules()
  })

  describe('#context', () => {
    const mockRequest = { path: '/' }

    describe('When webpack manifest file read succeeds', () => {
      let contextImport
      let contextResult

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(async () => {
        mockReadFileSync.mockReturnValue(`{
        "application.js": "javascripts/application.js",
        "stylesheets/application.scss": "stylesheets/application.css"
      }`)

        contextResult = await contextImport.context(mockRequest)
      })

      test('Should provide expected context', () => {
        expect(contextResult).toEqual(expectedContext)
      })

      test('Should mark no navigation item outside the dashboard section', async () => {
        const result = await contextImport.context({ path: '/auth/sign-out' })

        expect(result.activeNavigationItem).toBeNull()
      })

      test('Should describe the signed-in user from their session', async () => {
        const cacheGet = vi
          .fn()
          .mockResolvedValue({ email: 'trader@example.com' })
        const result = await contextImport.context({
          path: '/',
          auth: {
            isAuthenticated: true,
            credentials: { sessionId: 'session-1' }
          },
          server: { app: { cache: { get: cacheGet } } }
        })

        expect(cacheGet).toHaveBeenCalledWith('session-1')
        expect(result.userSession).toEqual({
          isAuthenticated: true,
          displayName: 'trader@example.com',
          email: 'trader@example.com'
        })
      })

      test('Should not look up a session for a sign-in callback that has no session id yet', async () => {
        const cacheGet = vi.fn()
        const result = await contextImport.context({
          path: '/auth/sign-in-oidc',
          auth: {
            isAuthenticated: true,
            credentials: { profile: { sessionId: 'session-1' } }
          },
          server: { app: { cache: { get: cacheGet } } }
        })

        expect(cacheGet).not.toHaveBeenCalled()
        expect(result.userSession).toEqual({ isAuthenticated: false })
      })

      describe('With valid asset path', () => {
        test('Should provide expected asset path', () => {
          expect(contextResult.getAssetPath('application.js')).toBe(
            '/public/javascripts/application.js'
          )
        })
      })

      describe('With invalid asset path', () => {
        test('Should provide expected asset', () => {
          expect(contextResult.getAssetPath('an-image.png')).toBe(
            '/public/an-image.png'
          )
        })
      })
    })

    describe('When webpack manifest file read fails', () => {
      const readError = new Error('ENOENT: no such file or directory')
      const lines = []
      let contextImport
      let logDestination
      let recording

      beforeAll(async () => {
        vi.resetModules()
        const { createLogger } =
          await import('../../../server/common/helpers/logging/logger.js')
        ;({ logDestination } =
          await import('../../../server/common/helpers/logging/logger-options.js'))
        createLogger().level = 'error'
        contextImport = await import('./context.js')
      })

      beforeEach(async () => {
        lines.length = 0
        recording = recordLogsWrittenTo(logDestination, lines)
        mockReadFileSync.mockImplementation(() => {
          throw readError
        })

        await contextImport.context(mockRequest)
      })

      afterEach(() => {
        recording.mockRestore()
      })

      test('Should log the read error with the manifest file name', () => {
        expect(lines).toEqual([
          ecsLine({
            level: 'error',
            message: 'Webpack manifest not found',
            fields: {
              error: {
                ...ANY_ECS_ERROR,
                message: readError.message
              },
              tenant: { message: 'manifestName assets-manifest.json' }
            }
          })
        ])
      })
    })
  })

  describe('#context cache', () => {
    const mockRequest = { path: '/' }
    let contextResult

    describe('Webpack manifest file cache', () => {
      let contextImport

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(async () => {
        mockReadFileSync.mockReturnValue(`{
        "application.js": "javascripts/application.js",
        "stylesheets/application.scss": "stylesheets/application.css"
      }`)

        contextResult = await contextImport.context(mockRequest)
      })

      test('Should read file', () => {
        expect(mockReadFileSync).toHaveBeenCalled()
      })

      test('Should use cache', () => {
        expect(mockReadFileSync).not.toHaveBeenCalled()
      })

      test('Should provide expected context', () => {
        expect(contextResult).toEqual(expectedContext)
      })
    })
  })
})

describe('#activeNavigationItem', () => {
  let activeNavigationItem

  beforeAll(async () => {
    ;({ activeNavigationItem } = await import('./context.js'))
  })

  test('Should mark the dashboard on the dashboard', () => {
    expect(activeNavigationItem('/')).toBe('dashboard')
  })

  test('Should mark the address book on the address book', () => {
    expect(activeNavigationItem('/address-book')).toBe('addressBook')
  })

  test('Should keep the address book marked inside an address', () => {
    expect(activeNavigationItem('/address-book/abc-123/edit')).toBe(
      'addressBook'
    )
  })

  test('Should mark nothing on a path that merely starts with the section name', () => {
    expect(activeNavigationItem('/address-bookkeeping')).toBeNull()
  })

  test('Should mark nothing on a page outside the navigation', () => {
    expect(activeNavigationItem('/auth/sign-out')).toBeNull()
  })

  test('Should mark nothing when there is no path', () => {
    expect(activeNavigationItem(undefined)).toBeNull()
  })
})

describe('When auth.enabled is set to false', () => {
  beforeEach(() => {
    vi.resetModules()
    mockReadFileSync.mockReset()
  })
  test('returns authEnabled=false in context', async () => {
    vi.doMock('../../config.js', async (importOriginal) => {
      const mod = await importOriginal()
      const originalGet = mod.config.get.bind(mod.config)
      vi.spyOn(mod.config, 'get').mockImplementation((key) => {
        if (key === 'auth.enabled') return false
        return originalGet(key)
      })
      return mod
    })
    const contextImport = await import('./context.js')
    mockReadFileSync.mockReturnValue(`{
      "application.js": "javascripts/application.js",
      "stylesheets/application.scss": "stylesheets/application.css"
    }`)
    const mockRequest = { path: '/' }
    const contextResult = await contextImport.context(mockRequest)
    expect(contextResult.authEnabled).toBe(false)
    expect(contextResult.userSession).toEqual({ isAuthenticated: false })
  })
})
