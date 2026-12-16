import { vi } from 'vitest'
import { getOidcConfigWithRetry } from './get-oidc-config-with-retry.js'
import { isErrorLogged } from '../server/common/helpers/logging/logged-error.js'
import {
  hiddenIdmSignInProvider,
  serviceSignInProvider
} from './identity-providers.js'
import { createLogger } from '../server/common/helpers/logging/logger.js'
import {
  ECS_PLATFORM_FIELDS,
  ecsError,
  recordEcsLogLines
} from '../server/common/test-helpers/ecs-log-lines.js'

const wreckGetMock = vi.hoisted(() => vi.fn())
const configGetMock = vi.hoisted(() => vi.fn())
const getTraceIdMock = vi.hoisted(() => vi.fn())

vi.mock('@hapi/wreck', () => ({
  default: { get: wreckGetMock }
}))

vi.mock('../config/config.js', async (importOriginal) => {
  const { config } = await importOriginal()
  return {
    config: { get: (key) => configGetMock(key) ?? config.get(key) }
  }
})

vi.mock('@defra/hapi-tracing', () => ({
  getTraceId: getTraceIdMock
}))

function timedOut() {
  const error = new AggregateError(
    [new Error('connect ETIMEDOUT 127.0.0.1:3007')],
    'ETIMEDOUT'
  )
  error.code = 'ETIMEDOUT'
  return error
}

describe('getOidcConfigWithRetry', () => {
  const discoveryUrl =
    'https://defra-id-stub/idp/.well-known/openid-configuration'
  const payload = { authorization_endpoint: 'https://defra-id-stub/auth' }

  const ecsLog = recordEcsLogLines()
  const retryWarnings = () =>
    ecsLog.linesWithMessage('OIDC discovery failed, retrying')
  const failureErrors = () => ecsLog.linesWithMessage('OIDC discovery failed')
  let logger

  beforeEach(() => {
    vi.useFakeTimers()
    wreckGetMock.mockReset()
    configGetMock.mockReset()
    getTraceIdMock.mockReset()

    configGetMock.mockImplementation((key) => {
      if (key === 'defraId.oidcDiscoveryUrl') return discoveryUrl
      if (key === 'tracing.header') return 'x-cdp-request-id'
      if (key === 'metrics.namespace') return 'trade-imports-ins-frontend'
    })
    getTraceIdMock.mockReturnValue('test-trace-id')

    logger = createLogger()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('returns the discovery document without retrying when the first call succeeds', async () => {
    wreckGetMock.mockResolvedValue({ payload })

    await expect(
      getOidcConfigWithRetry(logger, serviceSignInProvider)
    ).resolves.toEqual(payload)

    expect(wreckGetMock).toHaveBeenCalledTimes(1)
    expect(retryWarnings()).toEqual([])
  })

  test('retries after a timeout and returns the document once the provider answers', async () => {
    wreckGetMock
      .mockRejectedValueOnce(timedOut())
      .mockResolvedValueOnce({ payload })

    const result = getOidcConfigWithRetry(logger, serviceSignInProvider)
    let settled = false
    const tracked = result.then((value) => {
      settled = true
      return value
    })

    await vi.advanceTimersByTimeAsync(999)
    expect(settled).toBe(false)

    await vi.advanceTimersByTimeAsync(1)

    await expect(tracked).resolves.toEqual(payload)
    expect(wreckGetMock).toHaveBeenCalledTimes(2)
    expect(retryWarnings()).toHaveLength(1)
  })

  test('gives up only after the full 1s, 2s and 4s backoff, logs the discovery failure, and throws an error, marked as logged', async () => {
    wreckGetMock.mockRejectedValue(timedOut())

    const result = getOidcConfigWithRetry(logger, serviceSignInProvider)
    let settled = false
    const tracked = result.catch((error) => {
      settled = true
      return error
    })

    const startMs = Date.now()
    const attemptsAt = async (elapsedMs) => {
      await vi.advanceTimersByTimeAsync(startMs + elapsedMs - Date.now())
      return wreckGetMock.mock.calls.length
    }

    expect(await attemptsAt(999)).toBe(1)
    expect(await attemptsAt(1000)).toBe(2)
    expect(await attemptsAt(2999)).toBe(2)
    expect(await attemptsAt(3000)).toBe(3)
    expect(await attemptsAt(6999)).toBe(3)
    expect(settled).toBe(false)

    expect(await attemptsAt(7000)).toBe(4)
    const error = await tracked

    expect(error.message).toBe('OIDC discovery failed')
    expect(error.cause.code).toBe('ETIMEDOUT')
    expect(isErrorLogged(error)).toBe(true)
    expect(retryWarnings()).toHaveLength(3)
    expect(failureErrors()).toEqual([
      {
        ...ECS_PLATFORM_FIELDS,
        'log.level': 'error',
        message: 'OIDC discovery failed',
        trace: { id: 'test-trace-id' },
        url: { full: discoveryUrl },
        tenant: { message: 'attempt 4' },
        error: ecsError(timedOut())
      }
    ])
  })

  test("logs the given provider's discovery URL in its retry warnings and final error", async () => {
    const idmDiscoveryUrl =
      'https://idm.example/idphub/b2c/.well-known/openid-configuration'
    configGetMock.mockImplementation((key) => {
      if (key === 'defraId.oidcDiscoveryUrl') return discoveryUrl
      if (key === 'idm.oidcDiscoveryUrl') return idmDiscoveryUrl
      if (key === 'tracing.header') return 'x-cdp-request-id'
      if (key === 'metrics.namespace') return 'trade-imports-ins-frontend'
    })
    wreckGetMock.mockRejectedValue(timedOut())

    const tracked = getOidcConfigWithRetry(
      logger,
      hiddenIdmSignInProvider
    ).catch((error) => error)
    await vi.advanceTimersByTimeAsync(7000)
    const error = await tracked

    expect(error.message).toBe('OIDC discovery failed')
    expect(retryWarnings()).toEqual(
      [1, 2, 3].map((attempt) => ({
        ...ECS_PLATFORM_FIELDS,
        'log.level': 'warn',
        message: 'OIDC discovery failed, retrying',
        trace: { id: 'test-trace-id' },
        url: { full: idmDiscoveryUrl },
        tenant: { message: `attempt ${attempt}` },
        error: ecsError(timedOut())
      }))
    )
    expect(failureErrors()).toEqual([
      {
        ...ECS_PLATFORM_FIELDS,
        'log.level': 'error',
        message: 'OIDC discovery failed',
        trace: { id: 'test-trace-id' },
        url: { full: idmDiscoveryUrl },
        tenant: { message: 'attempt 4' },
        error: ecsError(timedOut())
      }
    ])
  })
})
