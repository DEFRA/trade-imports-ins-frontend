import { afterAll, beforeAll } from 'vitest'

import { config } from '../../../config/config.js'

export const nextSignInSettings = Object.freeze({
  'tradeImportsAuthApi.baseUrl': 'http://auth.test',
  'insPublic.baseUrl': 'http://localhost:3004'
})

export const idmStubSettings = Object.freeze({
  'idmStub.adminBaseUrl': 'http://idm-stub.test',
  'idmStub.adminApiKey': 'idm-stub-admin-key'
})

const configureForDescribe = (settings) => {
  const originalValues = Object.fromEntries(
    Object.keys(settings).map((key) => [key, config.get(key)])
  )

  beforeAll(() => {
    for (const [key, value] of Object.entries(settings)) {
      config.set(key, value)
    }
  })

  afterAll(() => {
    for (const [key, value] of Object.entries(originalValues)) {
      config.set(key, value)
    }
  })
}

/**
 * Turns the sign-in under /auth/next on for the enclosing `describe`, before
 * its server starts, and puts the settings back afterwards.
 */
export const configureNextSignIn = () =>
  configureForDescribe(nextSignInSettings)

/**
 * Turns on every setting of the sign-in under /auth/next but one, for the
 * enclosing `describe`, before its server starts.
 *
 * @param {string} unsetKey - the setting left unset, one of `nextSignInSettings`' keys
 */
export const configureNextSignInWithout = (unsetKey) =>
  configureForDescribe(
    Object.fromEntries(
      Object.entries(nextSignInSettings).filter(([key]) => key !== unsetKey)
    )
  )

/**
 * Points the front door at the IDM stub's Admin API for the enclosing
 * `describe`, before its server starts, and puts the settings back afterwards.
 * The page it serves also needs the sign-in under /auth/next on.
 */
export const configureIdmStub = () => configureForDescribe(idmStubSettings)
