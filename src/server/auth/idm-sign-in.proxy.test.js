import { createServer as createHttpServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import tls from 'node:tls'

import Wreck from '@hapi/wreck'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'

import {
  hiddenIdmSignInProvider,
  providerSettingKey
} from '../../auth/identity-providers.js'
import { config } from '../../config/config.js'
import { statusCodes } from '../common/constants/status-codes.js'
import {
  configureIdm,
  idmDiscoveryDocument
} from '../common/test-helpers/idm-sign-in-settings.js'
import {
  PROXIED_HOSTNAMES_MESSAGE,
  proxiedHostnamesLine,
  recordCdpCheckedLines
} from '../common/test-helpers/ecs-log-lines.js'
import {
  closeServer,
  listenOnFreePort
} from '../common/test-helpers/local-servers.js'
import { listenAsRecordingProxy } from '../common/test-helpers/recording-proxy.js'
import { listenAsRefusingProxy } from '../common/test-helpers/refusing-proxy.js'
import { makeSelfSignedCertificate } from '../common/test-helpers/self-signed-certificate.js'
import { restoreConfigAfterEach } from '../common/test-helpers/test-config.js'
import {
  startServerPastDiscoveryRetries,
  stopTestServer
} from '../common/test-helpers/test-server.js'
import { idmPaths } from './idm-sign-in.js'

const IDM_TOKEN_HOST = 'idm-token.example.test'
const IDM_KEYS_HOST = 'idm-keys.example.test'
const DISCOVERY_ATTEMPTS = 4

const IDM_KEYS = { keys: [] }

const listenAsIdmDiscovery = async () => {
  const discovery = createHttpServer((_request, response) => {
    response.writeHead(statusCodes.ok, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        ...idmDiscoveryDocument,
        token_endpoint: `https://${IDM_TOKEN_HOST}/token`,
        jwks_uri: `https://${IDM_KEYS_HOST}/keys`
      })
    )
  })
  const port = await listenOnFreePort(discovery)
  return {
    discovery,
    discoveryUrl: `http://127.0.0.1:${port}/.well-known/openid-configuration`
  }
}

const listenAsTlsIdm = async ({ cert, key }) => {
  const idm = createHttpsServer({ cert, key }, (request, response) => {
    const body =
      request.url === '/keys'
        ? IDM_KEYS
        : {
            ...idmDiscoveryDocument,
            token_endpoint: `https://${request.headers.host}/token`,
            jwks_uri: `https://${request.headers.host}/keys`
          }
    response.writeHead(statusCodes.ok, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  })
  const port = await listenOnFreePort(idm)
  return {
    idm,
    idmOrigin: `https://localhost:${port}`,
    idmAuthority: `localhost:${port}`
  }
}

describe('IDM sign-in, behind an HTTP proxy', () => {
  configureIdm()
  restoreConfigAfterEach(['httpProxy'])
  const ecsLog = recordCdpCheckedLines()
  const idmDiscoveryUrlKey = providerSettingKey(
    hiddenIdmSignInProvider,
    'oidcDiscoveryUrl'
  )
  const originalHttpsAgent = Wreck.agents.https
  let proxy
  let proxyUrl
  let requestLines
  let discovery
  let discoveryUrl
  let server

  beforeAll(async () => {
    ;({ proxy, proxyUrl, requestLines } = await listenAsRefusingProxy())
    ;({ discovery, discoveryUrl } = await listenAsIdmDiscovery())
  })

  afterEach(async () => {
    await stopTestServer(server)
    Wreck.agents.https = originalHttpsAgent
    requestLines.length = 0
  })

  afterAll(async () => {
    await closeServer(proxy)
    await closeServer(discovery)
  })

  test('Should send IDM discovery to the proxy as a tunnel to the IDM host', async () => {
    config.set('httpProxy', proxyUrl)

    server = await startServerPastDiscoveryRetries()

    expect(requestLines).toEqual(
      Array(DISCOVERY_ATTEMPTS).fill('CONNECT idm.example.test:443 HTTP/1.1')
    )
    expect(ecsLog.linesWithMessage(PROXIED_HOSTNAMES_MESSAGE)).toEqual([
      proxiedHostnamesLine(['idm.example.test'])
    ])
    const idmSignIn = await server.inject({
      method: 'GET',
      url: idmPaths.signIn
    })
    expect(idmSignIn.statusCode).toBe(statusCodes.notFound)
  })

  test('Should send HTTPS calls to the IDM token and keys hosts to the proxy once discovery succeeds', async () => {
    config.set('httpProxy', proxyUrl)
    config.set(idmDiscoveryUrlKey, discoveryUrl)

    server = await startServerPastDiscoveryRetries()

    await expect(Wreck.get(`https://${IDM_TOKEN_HOST}/token`)).rejects.toThrow()
    await expect(Wreck.get(`https://${IDM_KEYS_HOST}/keys`)).rejects.toThrow()
    expect(requestLines).toEqual([
      `CONNECT ${IDM_TOKEN_HOST}:443 HTTP/1.1`,
      `CONNECT ${IDM_KEYS_HOST}:443 HTTP/1.1`
    ])
    expect(ecsLog.linesWithMessage(PROXIED_HOSTNAMES_MESSAGE)).toEqual([
      proxiedHostnamesLine(['127.0.0.1']),
      proxiedHostnamesLine(['127.0.0.1', IDM_TOKEN_HOST, IDM_KEYS_HOST])
    ])
    const idmSignIn = await server.inject({
      method: 'GET',
      url: idmPaths.signIn
    })
    expect(idmSignIn.statusCode).toBe(statusCodes.ok)
  })

  test('Should send no IDM call through a proxy when none is configured', async () => {
    config.set('httpProxy', null)
    config.set(idmDiscoveryUrlKey, discoveryUrl)

    server = await startServerPastDiscoveryRetries()

    expect(ecsLog.linesWithMessage(PROXIED_HOSTNAMES_MESSAGE)).toEqual([])
    expect(Wreck.agents.https).toBe(originalHttpsAgent)
  })
})

describe('IDM sign-in, behind an HTTP proxy that tunnels to IDM over TLS', () => {
  configureIdm()
  restoreConfigAfterEach(['httpProxy'])
  const idmDiscoveryUrlKey = providerSettingKey(
    hiddenIdmSignInProvider,
    'oidcDiscoveryUrl'
  )
  const originalHttpsAgent = Wreck.agents.https
  const originalCreateSecureContext = tls.createSecureContext
  let certificate
  let proxy
  let proxyUrl
  let requestLines
  let idm
  let idmOrigin
  let idmAuthority
  let server

  beforeAll(async () => {
    certificate = makeSelfSignedCertificate()
    ;({ proxy, proxyUrl, requestLines } = await listenAsRecordingProxy())
    ;({ idm, idmOrigin, idmAuthority } = await listenAsTlsIdm(certificate))
  })

  afterEach(async () => {
    await stopTestServer(server)
    Wreck.agents.https = originalHttpsAgent
    tls.createSecureContext = originalCreateSecureContext
    vi.unstubAllEnvs()
    requestLines.length = 0
  })

  afterAll(async () => {
    await closeServer(idm)
    await closeServer(proxy)
  })

  test('Should discover IDM and call its keys host through the proxy, trusting IDM through TRUSTSTORE_', async () => {
    vi.stubEnv('TRUSTSTORE_IDM', certificate.certificateBase64)
    config.set('httpProxy', proxyUrl)
    config.set(
      idmDiscoveryUrlKey,
      `${idmOrigin}/.well-known/openid-configuration`
    )

    server = await startServerPastDiscoveryRetries()
    const idmSignIn = await server.inject({
      method: 'GET',
      url: idmPaths.signIn
    })
    const { payload } = await Wreck.get(`${idmOrigin}/keys`, { json: true })

    expect({
      requestLines,
      idmSignInStatus: idmSignIn.statusCode,
      payload
    }).toEqual({
      requestLines: [`CONNECT ${idmAuthority}`, `CONNECT ${idmAuthority}`],
      idmSignInStatus: statusCodes.ok,
      payload: IDM_KEYS
    })
  })
})
