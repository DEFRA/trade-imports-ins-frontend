import { afterAll, beforeAll } from 'vitest'

import { config } from '../../../config/config.js'

export const nextSignInSettings = Object.freeze({
  'sessionServiceApi.baseUrl': 'http://session-service.test',
  'insPublic.baseUrl': 'http://localhost:3004'
})

/**
 * Turns the sign-in under /auth/next on for the enclosing `describe`, before
 * its server starts, and puts the settings back afterwards.
 */
export const configureNextSignIn = () => {
  const originalValues = Object.fromEntries(
    Object.keys(nextSignInSettings).map((key) => [key, config.get(key)])
  )

  beforeAll(() => {
    for (const [key, value] of Object.entries(nextSignInSettings)) {
      config.set(key, value)
    }
  })

  afterAll(() => {
    for (const [key, value] of Object.entries(originalValues)) {
      config.set(key, value)
    }
  })
}
