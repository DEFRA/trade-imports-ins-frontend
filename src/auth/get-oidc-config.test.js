import { vi } from 'vitest'
import { config } from '../config/config.js'
import { replyAfter } from './reply-after.test-support.js'
import { getOidcConfig, OIDC_DOCUMENT_TIMEOUT_MS } from './get-oidc-config.js'
import {
  hiddenIdmSignInProvider,
  serviceSignInProvider
} from './identity-providers.js'
import {
  configureIdm,
  idmDiscoveryDocument
} from '../server/common/test-helpers/idm-sign-in-settings.js'
import { recordEmfDocuments } from '../server/common/test-helpers/emf-documents.js'
import {
  expectedExternalCallLine,
  recordCdpCheckedLines
} from '../server/common/test-helpers/ecs-log-lines.js'
import {
  discoveryUrlRequest,
  runAgainstMockOidcDiscoveryUrl,
  serveOidcDiscovery
} from '../server/common/test-helpers/serve-oidc-discovery.js'
import { statusCodes } from '../server/common/constants/status-codes.js'
import {
  setStackDefraIdRewrite,
  STACK_DEFRA_ID_REWRITE_KEYS
} from '../server/common/test-helpers/stack-defra-id-rewrite.js'
import { restoreConfigAfterEach } from '../server/common/test-helpers/test-config.js'

const getTraceIdMock = vi.hoisted(() => vi.fn())

vi.mock('@defra/hapi-tracing', () => ({
  getTraceId: getTraceIdMock
}))

describe('#getOidcConfig', () => {
  const traceId = 'test-trace-id'
  const servedDocument = {
    authorization_endpoint: 'https://external-host/auth',
    token_endpoint: 'https://internal-host:9443/token',
    jwks_uri: 'https://internal-host:9443/jwks'
  }

  const emf = recordEmfDocuments()
  const ecsLog = recordCdpCheckedLines()

  runAgainstMockOidcDiscoveryUrl()
  restoreConfigAfterEach(STACK_DEFRA_ID_REWRITE_KEYS)

  beforeEach(() => {
    getTraceIdMock.mockReset()
    getTraceIdMock.mockReturnValue(traceId)
  })

  test('Should return the served discovery document', async () => {
    serveOidcDiscovery(servedDocument)

    expect(await getOidcConfig(serviceSignInProvider)).toEqual(servedDocument)
  })

  test('Should put the token and key endpoints at the discovery hostname the stack rewrite covers', async () => {
    setStackDefraIdRewrite()
    config.set(
      'defraId.oidcDiscoveryUrl',
      'http://host.docker.internal:3007/idp/.well-known/openid-configuration'
    )
    serveOidcDiscovery({
      ...servedDocument,
      token_endpoint: 'http://localhost:3007/token',
      jwks_uri: 'http://localhost:3007/jwks'
    })

    const result = await getOidcConfig(serviceSignInProvider)

    expect(result).toEqual({
      authorization_endpoint: 'https://external-host/auth',
      token_endpoint: 'http://host.docker.internal:3007/token',
      jwks_uri: 'http://host.docker.internal:3007/jwks'
    })
  })

  test('Should measure the discovery call as one successful defra-id openid-configuration call, logged with no interface id', async () => {
    serveOidcDiscovery(servedDocument)

    await getOidcConfig(serviceSignInProvider)

    expect(await emf.onlyExternalCall()).toEqual({
      dependency: 'defra-id',
      operation: 'openid-configuration',
      failure: 0
    })
    expect(ecsLog.onlyExternalCallLine()).toEqual(
      expectedExternalCallLine({
        level: 'info',
        action: 'defra-id/openid-configuration',
        outcome: 'success',
        fields: { trace: { id: traceId } }
      })
    )
  })

  describe('with the hidden IDM sign-in configured', () => {
    configureIdm()

    test('Should return the hidden IDM sign-in discovery document from its own URL, measured as idm openid-configuration', async () => {
      serveOidcDiscovery(servedDocument)
      serveOidcDiscovery(idmDiscoveryDocument, {
        provider: hiddenIdmSignInProvider
      })

      expect(await getOidcConfig(hiddenIdmSignInProvider)).toEqual(
        idmDiscoveryDocument
      )

      expect(await emf.onlyExternalCall()).toEqual({
        dependency: 'idm',
        operation: 'openid-configuration',
        failure: 0
      })
    })
  })

  test('Should send the trace id in the tracing header', async () => {
    const tracingHeader = config.get('tracing.header')
    const scope = discoveryUrlRequest({
      reqheaders: { [tracingHeader]: traceId }
    }).reply(statusCodes.ok, servedDocument)

    await getOidcConfig(serviceSignInProvider)

    expect(scope.isDone()).toBe(true)
  })

  test('Should send an empty tracing header when the request has no trace id', async () => {
    getTraceIdMock.mockReturnValue(undefined)
    const tracingHeader = config.get('tracing.header')
    const scope = discoveryUrlRequest({
      reqheaders: { [tracingHeader]: (value) => value === '' }
    }).reply(statusCodes.ok, servedDocument)

    await getOidcConfig(serviceSignInProvider)

    expect(scope.isDone()).toBe(true)
  })

  test('Should give up when the discovery reply comes later than the timeout', async () => {
    discoveryUrlRequest().reply(
      replyAfter(OIDC_DOCUMENT_TIMEOUT_MS + 500, statusCodes.ok, servedDocument)
    )

    await expect(getOidcConfig(serviceSignInProvider)).rejects.toMatchObject({
      output: { statusCode: statusCodes.gatewayTimeout }
    })
  })

  test('Should reject and measure a failure when the discovery fetch fails', async () => {
    discoveryUrlRequest().replyWithError('discovery failed')

    await expect(getOidcConfig(serviceSignInProvider)).rejects.toThrow(
      'discovery failed'
    )

    expect(await emf.onlyExternalCall()).toEqual({
      dependency: 'defra-id',
      operation: 'openid-configuration',
      failure: 1
    })
    expect(ecsLog.onlyExternalCallLine().event.outcome).toBe('failure')
  })
})
