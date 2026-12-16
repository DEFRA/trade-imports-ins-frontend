import { createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import Wreck from '@hapi/wreck'

import { config } from '../config/config.js'
import { listenAsRefusingProxy } from '../server/common/test-helpers/refusing-proxy.js'
import { restoreConfigAfterEach } from '../server/common/test-helpers/restore-config-after-each.js'
import {
  ECS_PLATFORM_FIELDS,
  ecsError,
  recordingLogger
} from '../server/common/test-helpers/ecs-log-lines.js'
import {
  createRetryingKeepAliveAgent,
  proxyWreckHttpsCallsTo,
  useRetryingKeepAliveAgentForWreck
} from './wreck-agent.js'

const RETRY_WARNING = 'Connection did not open, retrying once'

const listen = async (server, port = 0) => {
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return server.address().port
}

const close = (server) => new Promise((resolve) => server.close(resolve))

const answeringWithUrl = () =>
  createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ url: request.url }))
  })

const portNobodyListensOn = async () => {
  const server = createServer()
  const port = await listen(server)
  await close(server)
  return port
}

const listenAsRecordingTarget = async () => {
  const connectionAddresses = []
  const target = createNetServer((socket) => {
    connectionAddresses.push(socket.remoteAddress)
    socket.destroy()
  })
  const port = await listen(target)
  return {
    target,
    targetUrl: `https://127.0.0.1:${port}`,
    connectionAddresses
  }
}

describe('createRetryingKeepAliveAgent over a real connection', () => {
  test('connects on the second attempt after the first is refused, and logs the retry with the port', async () => {
    const port = await portNobodyListensOn()
    const server = answeringWithUrl()
    const logger = recordingLogger({
      onLine: () => server.listen(port, '127.0.0.1')
    })
    const agent = createRetryingKeepAliveAgent(logger)

    try {
      const { payload } = await Wreck.get(`http://127.0.0.1:${port}/keys`, {
        agent,
        json: true
      })

      expect({ lines: logger.entries, payload }).toEqual({
        lines: [
          {
            ...ECS_PLATFORM_FIELDS,
            'log.level': 'warn',
            message: RETRY_WARNING,
            server: { address: `127.0.0.1:${port}` },
            error: ecsError(
              Object.assign(
                new Error(`connect ECONNREFUSED 127.0.0.1:${port}`),
                { code: 'ECONNREFUSED' }
              )
            )
          }
        ],
        payload: { url: '/keys' }
      })
    } finally {
      agent.destroy()
      await close(server)
    }
  })

  test('fails with the second refusal when the retry is refused too', async () => {
    const port = await portNobodyListensOn()
    const logger = recordingLogger()
    const agent = createRetryingKeepAliveAgent(logger)

    try {
      const failure = await Wreck.get(`http://127.0.0.1:${port}/keys`, {
        agent
      }).catch((error) => error)

      expect({ code: failure.code, lines: logger.entries }).toEqual({
        code: 'ECONNREFUSED',
        lines: [
          {
            ...ECS_PLATFORM_FIELDS,
            'log.level': 'warn',
            message: RETRY_WARNING,
            server: { address: `127.0.0.1:${port}` },
            error: ecsError(
              Object.assign(
                new Error(`connect ECONNREFUSED 127.0.0.1:${port}`),
                { code: 'ECONNREFUSED' }
              )
            )
          }
        ]
      })
    } finally {
      agent.destroy()
    }
  })

  test('sends calls made one after another over one connection', async () => {
    const server = answeringWithUrl()
    let connections = 0
    server.on('connection', () => {
      connections += 1
    })
    const port = await listen(server)
    const agent = createRetryingKeepAliveAgent(recordingLogger())

    try {
      await Wreck.post(`http://127.0.0.1:${port}/token`, {
        agent,
        payload: 'grant_type=authorization_code'
      })
      await Wreck.get(`http://127.0.0.1:${port}/keys`, { agent })

      expect(connections).toBe(1)
    } finally {
      agent.destroy()
      await close(server)
    }
  })
})

describe('useRetryingKeepAliveAgentForWreck', () => {
  const originalAgent = Wreck.agents.http

  afterEach(() => {
    Wreck.agents.http.destroy()
    Wreck.agents.http = originalAgent
  })

  test('sends a Wreck call made without an agent over a kept-alive connection', async () => {
    const server = answeringWithUrl()
    let connections = 0
    server.on('connection', () => {
      connections += 1
    })
    const port = await listen(server)
    useRetryingKeepAliveAgentForWreck(recordingLogger())

    try {
      await Wreck.get(`http://127.0.0.1:${port}/openid-configuration`)
      await Wreck.get(`http://127.0.0.1:${port}/keys`)

      expect(connections).toBe(1)
    } finally {
      await close(server)
    }
  })
})

describe('proxyWreckHttpsCallsTo', () => {
  restoreConfigAfterEach(['httpProxy'])
  const originalHttpsAgent = Wreck.agents.https
  let logger
  let proxy
  let proxyUrl
  let requestLines

  beforeAll(async () => {
    ;({ proxy, proxyUrl, requestLines } = await listenAsRefusingProxy())
  })

  beforeEach(() => {
    config.set('httpProxy', proxyUrl)
    logger = recordingLogger()
  })

  afterEach(() => {
    Wreck.agents.https = originalHttpsAgent
    requestLines.length = 0
  })

  afterAll(async () => {
    await close(proxy)
  })

  test('sends an HTTPS Wreck call to a listed hostname to the proxy as a tunnel to that host', async () => {
    proxyWreckHttpsCallsTo(['idm.example.test'], logger)

    await expect(
      Wreck.get('https://idm.example.test/.well-known/openid-configuration')
    ).rejects.toThrow()

    expect(requestLines).toEqual(['CONNECT idm.example.test:443 HTTP/1.1'])
  })

  test('writes one info line with the hostnames it sends through the proxy', () => {
    proxyWreckHttpsCallsTo(['idm.example.test', 'second.example.test'], logger)

    expect(logger.entries).toEqual([
      {
        ...ECS_PLATFORM_FIELDS,
        'log.level': 'info',
        message:
          'Wreck HTTPS calls to these hostnames go through the HTTP proxy',
        tenant: { message: 'hostnames idm.example.test,second.example.test' }
      }
    ])
  })

  test('sends an HTTPS Wreck call to any other hostname direct, never to the proxy', async () => {
    const { target, targetUrl, connectionAddresses } =
      await listenAsRecordingTarget()
    proxyWreckHttpsCallsTo(['idm.example.test'], logger)

    try {
      await expect(
        Wreck.get(`${targetUrl}/.well-known/openid-configuration`)
      ).rejects.toThrow()

      expect({ connectionAddresses, requestLines }).toEqual({
        connectionAddresses: ['127.0.0.1'],
        requestLines: []
      })
    } finally {
      await close(target)
    }
  })

  test('replaces the hostnames an earlier call listed', async () => {
    const { target, targetUrl, connectionAddresses } =
      await listenAsRecordingTarget()
    proxyWreckHttpsCallsTo(['127.0.0.1'], logger)
    proxyWreckHttpsCallsTo(['second.example.test'], logger)

    try {
      await expect(
        Wreck.get('https://second.example.test/keys')
      ).rejects.toThrow()
      await expect(Wreck.get(`${targetUrl}/keys`)).rejects.toThrow()

      expect({ connectionAddresses, requestLines }).toEqual({
        connectionAddresses: ['127.0.0.1'],
        requestLines: ['CONNECT second.example.test:443 HTTP/1.1']
      })
    } finally {
      await close(target)
    }
  })

  test("leaves Wreck's HTTPS agent as it is when no HTTP proxy is configured", () => {
    config.set('httpProxy', null)

    proxyWreckHttpsCallsTo(['idm.example.test'], logger)

    expect(Wreck.agents.https).toBe(originalHttpsAgent)
  })
})
