import tls from 'node:tls'
import nock from 'nock'
import { vi } from 'vitest'

import { createServer } from '../../server.js'
import { startTlsRedisCluster } from '../test-helpers/redis-cluster-tls/redis-cluster-tls.js'
import { serveOidcDiscovery } from '../test-helpers/serve-oidc-discovery.js'
import { setConfigForDescribe } from '../test-helpers/test-config.js'
import { stopTestServer } from '../test-helpers/test-server.js'

const CLUSTER_START_TIMEOUT_MS = 180_000
const valueTooLargeForTheCookie = 'x'.repeat(2048)

const sessionRoutes = [
  {
    method: 'GET',
    path: '/test-only/session/write',
    options: { auth: false },
    handler: (request) => {
      request.yar.set('stored', request.query.value)
      return { written: true }
    }
  },
  {
    method: 'GET',
    path: '/test-only/session/read',
    options: { auth: false },
    handler: (request) => ({ stored: request.yar.get('stored') })
  }
]

const cookiesOf = (response) =>
  response.headers['set-cookie']
    .map((setCookie) => setCookie.split(';')[0])
    .join('; ')

describe.skipIf(process.env.PERSISTENCE_IT_MODE !== 'testcontainer')(
  'buildRedisClient against a three-node Redis cluster with TLS, trusted through TRUSTSTORE_',
  () => {
    setConfigForDescribe({
      'session.cache.engine': 'redis',
      'redis.host': '127.0.0.1',
      'redis.port': 7379,
      'redis.username': '',
      'redis.useSingleInstanceCache': false,
      'redis.useTLS': true
    })
    const originalCreateSecureContext = tls.createSecureContext
    let cluster
    let server

    beforeAll(async () => {
      cluster = await startTlsRedisCluster()
      vi.stubEnv('TRUSTSTORE_REDIS_CLUSTER', cluster.certificateBase64)
      serveOidcDiscovery()
      server = await createServer()
      server.route(sessionRoutes)
      await server.initialize()
      await vi.waitFor(() => expect(server.app.cache.isReady()).toBe(true), {
        timeout: 30_000
      })
    }, CLUSTER_START_TIMEOUT_MS)

    afterAll(async () => {
      if (server) {
        await stopTestServer(server)
      }
      await cluster?.stop()
      tls.createSecureContext = originalCreateSecureContext
      vi.unstubAllEnvs()
      nock.cleanAll()
    })

    test('writes a session on one request and reads it back on the next', async () => {
      const written = await server.inject({
        method: 'GET',
        url: `/test-only/session/write?value=${valueTooLargeForTheCookie}`
      })
      const read = await server.inject({
        method: 'GET',
        url: '/test-only/session/read',
        headers: { cookie: cookiesOf(written) }
      })

      expect({ written: written.result, read: read.result }).toEqual({
        written: { written: true },
        read: { stored: valueTooLargeForTheCookie }
      })
    })
  }
)
