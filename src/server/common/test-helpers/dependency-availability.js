import { afterAll, beforeAll, beforeEach, vi } from 'vitest'

import * as moduleLogger from '../helpers/logging/logger.js'

/**
 * Fakes `setInterval` and `clearInterval` for the enclosing `describe`, and
 * before each test resets the module registry and imports the module under
 * test afresh, so each test starts with no recorded dependency availability
 * and no minute publish running. The re-imported modules share the module
 * logger already loaded, so `recordCdpCheckedLines()` still reads their lines.
 *
 * @template T
 * @param {() => Promise<T>} importModuleUnderTest - imports the module the tests exercise
 * @returns {() => T} the module imported for the current test
 */
export const importWithNoRecordedAvailabilityEachTest = (
  importModuleUnderTest
) => {
  const loggerModulePath = '../helpers/logging/logger.js'
  let moduleUnderTest

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  })

  afterAll(() => {
    vi.doUnmock(loggerModulePath)
    vi.useRealTimers()
  })

  beforeEach(async () => {
    vi.resetModules()
    vi.doMock(loggerModulePath, () => moduleLogger)
    moduleUnderTest = await importModuleUnderTest()
  })

  return () => moduleUnderTest
}
