import { describe, expect, test } from 'vitest'

import { restoreConfigAfterEach } from '../server/common/test-helpers/test-config.js'
import { config } from './config.js'

describe('config URL validation', () => {
  restoreConfigAfterEach([
    'tradeImportsAddressBookApi.baseUrl',
    'tradeImportsAnimalsFrontend.baseUrl'
  ])

  test('rejects a malformed tradeImportsAddressBookApi.baseUrl', () => {
    config.set('tradeImportsAddressBookApi.baseUrl', 'not a valid url')

    expect(() => config.validate({ allowed: 'strict' })).toThrow()
  })

  test('rejects a malformed tradeImportsAnimalsFrontend.baseUrl', () => {
    config.set('tradeImportsAnimalsFrontend.baseUrl', 'not a valid url')

    expect(() => config.validate({ allowed: 'strict' })).toThrow()
  })

  describe('the hidden IDM sign-in', () => {
    restoreConfigAfterEach(['idm.oidcDiscoveryUrl', 'idm.redirectUrl'])

    test.each(['idm.oidcDiscoveryUrl', 'idm.redirectUrl'])(
      'rejects a malformed %s',
      (key) => {
        config.set(key, 'not a valid url')

        expect(() => config.validate({ allowed: 'strict' })).toThrow(key)
      }
    )

    test('accepts no idm.oidcDiscoveryUrl', () => {
      config.set('idm.oidcDiscoveryUrl', null)

      expect(() => config.validate({ allowed: 'strict' })).not.toThrow()
    })
  })

  describe('the sign-in under /auth/next', () => {
    const signInUrlKeys = [
      'tradeImportsAuthApi.baseUrl',
      'insPublic.baseUrl',
      'idmStub.adminBaseUrl'
    ]

    restoreConfigAfterEach(signInUrlKeys)

    test.each(signInUrlKeys)('rejects a malformed %s', (key) => {
      config.set(key, 'not a valid url')

      expect(() => config.validate({ allowed: 'strict' })).toThrow(key)
    })

    test.each(signInUrlKeys)('accepts no %s', (key) => {
      config.set(key, null)

      expect(() => config.validate({ allowed: 'strict' })).not.toThrow()
    })
  })
})
