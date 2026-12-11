import { setConfigForDescribe } from './restore-config-after-each.js'

export const nextSignInSettings = Object.freeze({
  'tradeImportsAuthApi.baseUrl': 'http://auth.test',
  'insPublic.baseUrl': 'http://localhost:3004'
})

export const idmStubSettings = Object.freeze({
  'idmStub.adminBaseUrl': 'http://idm-stub.test',
  'idmStub.adminApiKey': 'idm-stub-admin-key'
})

/**
 * Turns the sign-in under /auth/next on for the enclosing `describe`, before
 * its server starts, and restores the settings after each test.
 */
export const configureNextSignIn = () =>
  setConfigForDescribe(nextSignInSettings)

/**
 * Turns on every setting of the sign-in under /auth/next but one, for the
 * enclosing `describe`, before its server starts.
 *
 * @param {string} unsetKey - the setting left unset, one of `nextSignInSettings`' keys
 */
export const configureNextSignInWithout = (unsetKey) =>
  setConfigForDescribe(
    Object.fromEntries(
      Object.entries(nextSignInSettings).filter(([key]) => key !== unsetKey)
    )
  )

/**
 * Points the front door at the IDM stub's Admin API for the enclosing
 * `describe`, before its server starts, and restores the settings after each
 * test.
 */
export const configureIdmStub = () => setConfigForDescribe(idmStubSettings)
