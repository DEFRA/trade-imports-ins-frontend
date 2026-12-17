import {
  createServer as createNetServer,
  getDefaultAutoSelectFamilyAttemptTimeout
} from 'node:net'
import Wreck from '@hapi/wreck'

import { beforeAll, afterAll, describe, expect, test } from 'vitest'

import { config } from '../../../config/config.js'
import { expectHealthy } from '../test-helpers/expect-healthy.js'
import { ecsLine, recordEcsLogLines } from '../test-helpers/ecs-log-lines.js'
import { refuseOutboundHttp } from '../test-helpers/real-mode.js'
import { restoreConfigAfterEach } from '../test-helpers/restore-config-after-each.js'
import { serveOidcDiscovery } from '../test-helpers/serve-oidc-discovery.js'
import { startServer } from './start-server.js'

const SERVER_STARTED_MESSAGE = 'Server started successfully'
const SERVER_STOPPED_MESSAGE = 'Server stopped'
const WRECK_AGENT_MESSAGE =
  'Wreck plain-HTTP calls use the retrying keep-alive agent'

const listenOnFreePort = (host) =>
  new Promise((resolve, reject) => {
    const occupier = createNetServer()
    occupier.once('error', reject)
    occupier.listen(0, host, () => resolve(occupier))
  })

describe('#startServer', () => {
  refuseOutboundHttp()
  restoreConfigAfterEach(['port'])

  describe('When server starts', () => {
    let server

    beforeAll(async () => {
      config.set('port', 0)
      serveOidcDiscovery()
      server = await startServer()
    })

    afterAll(async () => {
      await server?.stop({ timeout: 0 })
    })

    test('listens on a port once started', () => {
      expect(server.info.started).toBeGreaterThan(0)
      expect(server.info.port).toBeGreaterThan(0)
    })

    test('answers GET /health with 200 and a success message', async () => {
      await expectHealthy(server)
    })

    test('gives each address of a host one second to connect before trying the next', () => {
      expect(getDefaultAutoSelectFamilyAttemptTimeout()).toBe(1000)
    })

    test('installs a keep-alive agent for Wreck calls made without an agent', () => {
      expect(Wreck.agents.http.keepAlive).toBe(true)
    })
  })

  describe('When no HTTP proxy is configured', () => {
    const ecsLog = recordEcsLogLines()
    restoreConfigAfterEach(['httpProxy', 'port'])

    test('logs once that the retrying keep-alive agent is installed', async () => {
      config.set('httpProxy', null)
      config.set('port', 0)
      serveOidcDiscovery()

      const server = await startServer()
      await server.stop({ timeout: 0 })

      expect(ecsLog.linesWithMessage(WRECK_AGENT_MESSAGE)).toEqual([
        ecsLine({
          level: 'info',
          message: WRECK_AGENT_MESSAGE
        })
      ])
    })
  })

  describe('When the start is logged', () => {
    const ecsLog = recordEcsLogLines()
    restoreConfigAfterEach(['port'])

    test('Should log one start line with the port it listens on in tenant.message', async () => {
      config.set('port', 0)
      serveOidcDiscovery()

      const server = await startServer()
      await server.stop({ timeout: 0 })

      expect(ecsLog.linesWithMessage(SERVER_STARTED_MESSAGE)).toEqual([
        ecsLine({
          level: 'info',
          message: SERVER_STARTED_MESSAGE,
          fields: { tenant: { message: `port ${server.info.port}` } }
        })
      ])
      expect(ecsLog.levelledMessages()).toEqual([
        { level: 'info', message: WRECK_AGENT_MESSAGE },
        { level: 'info', message: 'Using Catbox Memory session cache' },
        { level: 'info', message: 'Checking 0 CA certificate configurations' },
        { level: 'info', message: 'Loaded 0 CA certificates' },
        {
          level: 'info',
          message: 'No IDM discovery URL set, IDM sign-in not served'
        },
        { level: 'info', message: SERVER_STARTED_MESSAGE },
        { level: 'info', message: SERVER_STOPPED_MESSAGE }
      ])
    })
  })

  describe('When an HTTP proxy is configured', () => {
    const ecsLog = recordEcsLogLines()
    restoreConfigAfterEach(['httpProxy', 'port'])

    test("logs once that Wreck plain-HTTP calls keep Wreck's own agent, without the proxy URL", async () => {
      config.set('httpProxy', 'http://proxy.test:3128')
      config.set('port', 0)
      serveOidcDiscovery()

      const server = await startServer()
      await server.stop({ timeout: 0 })

      expect(
        ecsLog.linesWithMessage(
          'HTTP proxy configured; Wreck keeps its own agent'
        )
      ).toEqual([
        ecsLine({
          level: 'info',
          message: 'HTTP proxy configured; Wreck keeps its own agent'
        })
      ])
      expect(JSON.stringify(ecsLog.lines())).not.toContain('proxy.test')
    })
  })

  describe('When the server stops', () => {
    const ecsLog = recordEcsLogLines()
    restoreConfigAfterEach(['port'])

    test('writes one whole schema-clean line saying so', async () => {
      config.set('port', 0)
      serveOidcDiscovery()

      const server = await startServer()
      await server.stop({ timeout: 0 })

      expect(ecsLog.linesWithMessage(SERVER_STOPPED_MESSAGE)).toEqual([
        ecsLine({ level: 'info', message: SERVER_STOPPED_MESSAGE })
      ])
    })
  })

  describe('When server start fails', () => {
    test('rejects when the port is already in use', async () => {
      const occupier = await listenOnFreePort(config.get('host'))
      config.set('port', occupier.address().port)
      serveOidcDiscovery()

      try {
        await expect(startServer()).rejects.toThrow(/EADDRINUSE/)
      } finally {
        await new Promise((resolve) => occupier.close(resolve))
      }
    })
  })
})
