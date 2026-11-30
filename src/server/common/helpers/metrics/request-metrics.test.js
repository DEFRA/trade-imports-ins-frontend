import { once } from 'node:events'
import { get } from 'node:http'
import { setTimeout } from 'node:timers/promises'
import hapi from '@hapi/hapi'
import { vi } from 'vitest'

import { requestMetrics, routeArea } from './request-metrics.js'
import { config } from '../../../../config/config.js'
import { recordEmfDocuments } from '../../test-helpers/emf-documents.js'
import {
  startTestServer,
  stopTestServer
} from '../../test-helpers/test-server.js'

const REQUEST_TIMER = 'http.server.requests'
const EDIT_ADDRESS_URL = '/address-book/a-1/edit'

describe('route area', () => {
  test.each([
    ['/address-book/{id}/edit', 'edit'],
    ['/address-book/transporter/{id}/delete', 'delete'],
    ['/address-book/{id}', 'address-book'],
    ['/address-book/add/transporter/commercial', 'commercial'],
    ['/address-book', 'address-book'],
    ['/auth/sign-in', 'sign-in'],
    ['/', 'root'],
    ['/{p*}', 'unmatched']
  ])('%s is in area %s', (routePath, area) => {
    expect(routeArea(routePath)).toBe(area)
  })
})

describe('request metrics', () => {
  const emf = recordEmfDocuments()
  let server

  beforeEach(async () => {
    server = hapi.server()
    await server.register(requestMetrics)
    server.route([
      {
        method: 'POST',
        path: '/address-book/{id}/edit',
        handler: async () => {
          const handlerDelayMs = 20
          await setTimeout(handlerDelayMs)
          return 'saved'
        }
      },
      { method: 'GET', path: '/health', handler: () => 'ok' },
      { method: 'GET', path: '/favicon.ico', handler: () => 'icon' },
      {
        method: 'GET',
        path: `${config.get('assetPath')}/{param*}`,
        handler: () => 'asset'
      }
    ])
  })

  afterEach(async () => {
    await server.stop({ timeout: 0 })
  })

  const requestTimesPublished = (count) =>
    vi.waitFor(() =>
      expect(emf.documentsWith(REQUEST_TIMER)).toHaveLength(count)
    )

  test('a page request publishes its time from received to completed tagged method, area and status class', async () => {
    const { request } = await server.inject({
      method: 'POST',
      url: EDIT_ADDRESS_URL
    })
    const elapsedMs = request.info.completed - request.info.received

    await requestTimesPublished(1)
    expect(emf.publishesOf(REQUEST_TIMER)).toEqual([
      {
        value: elapsedMs,
        unit: 'Milliseconds',
        dimensions: { method: 'POST', area: 'edit', 'status.class': '2xx' }
      }
    ])
    expect(elapsedMs).toBeGreaterThan(0)
  })

  test('a request no route matches is published in area unmatched with status class 4xx', async () => {
    await server.inject({ method: 'GET', url: '/nowhere' })

    await requestTimesPublished(1)
    const [document] = emf.documentsWith(REQUEST_TIMER)
    expect(document.area).toBe('unmatched')
    expect(document['status.class']).toBe('4xx')
  })

  test('a request the client aborts is published with status class 4xx', async () => {
    let handlerStarted
    const handlerReached = new Promise((resolve) => {
      handlerStarted = resolve
    })
    server.route({
      method: 'GET',
      path: '/address-book/{id}/slow',
      handler: async (request) => {
        handlerStarted()
        await new Promise((resolve) =>
          request.events.once('disconnect', resolve)
        )
        return 'too late'
      }
    })
    await server.start()

    const clientRequest = get(`${server.info.uri}/address-book/a-1/slow`)
    const clientHangUp = once(clientRequest, 'error')
    await handlerReached
    clientRequest.destroy()
    await clientHangUp

    await requestTimesPublished(1)
    expect(emf.documentsWith(REQUEST_TIMER)[0]['status.class']).toBe('4xx')
  })

  test('health, favicon and static asset requests are not published', async () => {
    await server.inject({ method: 'GET', url: '/health' })
    await server.inject({ method: 'GET', url: '/favicon.ico' })
    await server.inject({
      method: 'GET',
      url: `${config.get('assetPath')}/application.js`
    })
    await server.inject({ method: 'POST', url: EDIT_ADDRESS_URL })

    await requestTimesPublished(1)
    await emf.publishMarkerAndAwaitEarlierPublishes()
    expect(emf.documentsWith(REQUEST_TIMER).map(({ area }) => area)).toEqual([
      'edit'
    ])
  })
})

describe('the service server', () => {
  const emf = recordEmfDocuments()
  let server

  beforeEach(async () => {
    server = await startTestServer()
  })

  afterEach(async () => {
    await stopTestServer(server)
  })

  test('publishes the time of a page request it serves, and none for its health check', async () => {
    await server.inject({ method: 'GET', url: '/health' })
    await server.inject({ method: 'GET', url: '/auth/sign-in' })

    await vi.waitFor(() =>
      expect(emf.documentsWith(REQUEST_TIMER)).toHaveLength(1)
    )
    await emf.publishMarkerAndAwaitEarlierPublishes()
    expect(
      emf.publishesOf(REQUEST_TIMER).map(({ dimensions }) => dimensions)
    ).toEqual([
      { method: 'GET', area: 'sign-in', 'status.class': expect.any(String) }
    ])
  })
})
