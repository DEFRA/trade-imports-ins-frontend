import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createServer } from './server.js'
import { config } from '../config/config.js'
import { statusCodes } from './common/constants/status-codes.js'
import {
  restoreConfigAfterEach,
  setConfigForDescribe
} from './common/test-helpers/test-config.js'

describe('#router auth gating', () => {
  let server

  setConfigForDescribe({ 'auth.enabled': false })

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should answer GET /address-book with 404 when auth is disabled', async () => {
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/address-book'
    })

    expect(statusCode).toBe(statusCodes.notFound)
  })

  test('Should answer GET / with 404 when auth is disabled', async () => {
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/'
    })

    expect(statusCode).toBe(statusCodes.notFound)
  })

  test('Should answer GET /health with 200 when auth is disabled', async () => {
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/health'
    })

    expect(statusCode).toBe(statusCodes.ok)
  })
})

describe('#router address lookup spike gating', () => {
  restoreConfigAfterEach(['cdpEnvironment'])

  const statusOfSpikePageIn = async (cdpEnvironment) => {
    config.set('cdpEnvironment', cdpEnvironment)
    const server = await createServer()
    try {
      await server.initialize()
      const { statusCode } = await server.inject({
        method: 'GET',
        url: '/address-lookup-spike'
      })
      return statusCode
    } finally {
      await server.stop({ timeout: 0 })
    }
  }

  test.each(['dev', 'local'])(
    'Should answer GET /address-lookup-spike with a status other than 404 when cdpEnvironment is %s',
    async (cdpEnvironment) => {
      expect(await statusOfSpikePageIn(cdpEnvironment)).not.toBe(
        statusCodes.notFound
      )
    }
  )

  test.each([
    'test',
    'perf-test',
    'ext-test',
    'prod',
    'infra-dev',
    'management'
  ])(
    'Should answer GET /address-lookup-spike with 404 when cdpEnvironment is %s',
    async (cdpEnvironment) => {
      expect(await statusOfSpikePageIn(cdpEnvironment)).toBe(
        statusCodes.notFound
      )
    }
  )
})
