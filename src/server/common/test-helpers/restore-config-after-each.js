import { afterEach, beforeAll, beforeEach } from 'vitest'

import { config } from '../../../config/config.js'

export const restoreConfigAfterEach = (keys) => {
  const originalValues = Object.fromEntries(
    keys.map((key) => [key, config.get(key)])
  )
  afterEach(() => {
    for (const key of keys) {
      config.set(key, originalValues[key])
    }
  })
}

export const applyConfig = (settings) => {
  for (const [key, value] of Object.entries(settings)) {
    config.set(key, value)
  }
}

/**
 * Sets the given config keys for the enclosing `describe`: before its
 * `beforeAll` hooks that follow, such as a server start, and before each
 * test, restoring each key after each test.
 *
 * @param {Record<string, unknown>} settings - the config values, by key
 */
export const setConfigForDescribe = (settings) => {
  restoreConfigAfterEach(Object.keys(settings))
  const applySettings = () => applyConfig(settings)
  beforeAll(applySettings)
  beforeEach(applySettings)
}
