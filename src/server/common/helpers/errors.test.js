import Boom from '@hapi/boom'
import { vi } from 'vitest'

import { catchAll } from './errors.js'
import { createServer } from '../../server.js'
import { statusCodes } from '../constants/status-codes.js'
import { serveOidcDiscovery } from '../test-helpers/serve-oidc-discovery.js'
import {
  ECS_PLATFORM_FIELDS,
  ecsError,
  recordingLogger
} from '../test-helpers/ecs-log-lines.js'

describe('#errors', () => {
  let server

  beforeAll(async () => {
    serveOidcDiscovery()
    server = await createServer()
    server.route({
      method: 'GET',
      path: '/test/programming-error',
      options: { auth: false },
      handler: () => {
        throw new TypeError('programming failure')
      }
    })
    server.route({
      method: 'GET',
      path: '/test/service-unavailable',
      options: { auth: false },
      handler: () => {
        throw Boom.serverUnavailable()
      }
    })
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should render the Page not found page with a 404 for an unknown path', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/non-existent-path'
    })

    expect(result).toEqual(
      expect.stringContaining(
        'Page not found - Import notification service - GOV.UK'
      )
    )
    expect(statusCode).toBe(statusCodes.notFound)
  })

  test('Should render an unexpected programming error in the shared layout without the recoverable banner', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/test/programming-error'
    })

    expect(statusCode).toBe(statusCodes.internalServerError)
    expect(result).toEqual(
      expect.stringContaining(
        'Something went wrong - Import notification service - GOV.UK'
      )
    )
    expect(result).toEqual(expect.stringContaining('>500</h1>'))
    expect(result).not.toEqual(
      expect.stringContaining('Try again in a few minutes.')
    )
  })

  test('Should serve the shared error page as a 503 when a service behind the page is unavailable', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/test/service-unavailable'
    })

    expect(statusCode).toBe(statusCodes.serviceUnavailable)
    expect(result).toEqual(
      expect.stringContaining(
        'Something went wrong - Import notification service - GOV.UK'
      )
    )
    expect(result).toEqual(expect.stringContaining('>503</h1>'))
  })
})

describe('#catchAll', () => {
  let requestLogger
  const mockStack = 'Mock error stack'
  const errorPage = 'shared/error'
  const mockRequest = (statusCode) => ({
    response: {
      isBoom: true,
      stack: mockStack,
      output: {
        statusCode
      }
    },
    logger: requestLogger
  })
  const mockToolkitView = vi.fn()
  const mockToolkitCode = vi.fn()
  const mockToolkit = {
    view: mockToolkitView.mockReturnThis(),
    code: mockToolkitCode.mockReturnThis(),
    continue: Symbol('continue')
  }

  beforeEach(() => {
    vi.clearAllMocks()
    requestLogger = recordingLogger()
  })

  const expectedContext = (pageTitle, heading) =>
    expect.objectContaining({
      pageTitle,
      heading,
      message: pageTitle,
      recoverableError: false
    })

  test('Should render the error view titled Page not found with a 404 and log nothing', () => {
    catchAll(mockRequest(statusCodes.notFound), mockToolkit)

    expect(requestLogger.entries).toEqual([])
    expect(mockToolkitView).toHaveBeenCalledWith(
      errorPage,
      expectedContext('Page not found', statusCodes.notFound)
    )
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.notFound)
  })

  test('Should render the error view titled Forbidden with a 403 and log nothing', () => {
    catchAll(mockRequest(statusCodes.forbidden), mockToolkit)

    expect(requestLogger.entries).toEqual([])
    expect(mockToolkitView).toHaveBeenCalledWith(
      errorPage,
      expectedContext('Forbidden', statusCodes.forbidden)
    )
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.forbidden)
  })

  test('Should render the error view titled You need to sign in to view this page with a 401 and log nothing', () => {
    catchAll(mockRequest(statusCodes.unauthorized), mockToolkit)

    expect(requestLogger.entries).toEqual([])
    expect(mockToolkitView).toHaveBeenCalledWith(
      errorPage,
      expectedContext(
        'You need to sign in to view this page',
        statusCodes.unauthorized
      )
    )
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.unauthorized)
  })

  test('Should render the error view titled There is a problem with your request with a 400 and log nothing', () => {
    catchAll(mockRequest(statusCodes.badRequest), mockToolkit)

    expect(requestLogger.entries).toEqual([])
    expect(mockToolkitView).toHaveBeenCalledWith(
      errorPage,
      expectedContext(
        'There is a problem with your request',
        statusCodes.badRequest
      )
    )
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.badRequest)
  })

  test('Should render Something went wrong for an unmapped status, keep that status and log nothing', () => {
    catchAll(mockRequest(statusCodes.imATeapot), mockToolkit)

    expect(requestLogger.entries).toEqual([])
    expect(mockToolkitView).toHaveBeenCalledWith(
      errorPage,
      expectedContext('Something went wrong', statusCodes.imATeapot)
    )
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.imATeapot)
  })

  const serverErrorRequest = (data) => {
    const response = Object.assign(new Error('Mock server error'), {
      isBoom: true,
      output: { statusCode: statusCodes.internalServerError },
      data
    })
    return { response, logger: requestLogger }
  }

  const failureLine = (error) => ({
    ...ECS_PLATFORM_FIELDS,
    'log.level': 'error',
    message: 'Request failed',
    http: { response: { status_code: statusCodes.internalServerError } },
    error
  })

  test('Should render Something went wrong with a 500 and log the failure', () => {
    catchAll(serverErrorRequest(), mockToolkit)

    expect(requestLogger.entries).toEqual([
      failureLine(ecsError('Mock server error'))
    ])
    expect(mockToolkitView).toHaveBeenCalledWith(
      errorPage,
      expectedContext('Something went wrong', statusCodes.internalServerError)
    )
    expect(mockToolkitCode).toHaveBeenCalledWith(
      statusCodes.internalServerError
    )
  })

  test('Should log the cause a server error carries in place of the error, so a reference data outage says why it happened', () => {
    const cause = new Error('connect ECONNREFUSED')

    catchAll(serverErrorRequest({ dataset: 'countries', cause }), mockToolkit)

    expect(requestLogger.entries).toEqual([
      failureLine(ecsError('connect ECONNREFUSED'))
    ])
  })

  test('Should leave non-Boom responses untouched', () => {
    const result = catchAll(
      { response: { statusCode: 302 }, logger: requestLogger },
      mockToolkit
    )

    expect(result).toBe(mockToolkit.continue)
    expect(mockToolkitView).not.toHaveBeenCalled()
    expect(mockToolkitCode).not.toHaveBeenCalled()
  })
})
