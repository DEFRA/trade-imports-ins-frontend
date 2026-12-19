import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { config } from '../config/config.js'
import { statusCodes } from '../server/common/constants/status-codes.js'
import {
  generateSigningKey,
  signToken
} from '../server/common/test-helpers/signing-key.js'
import {
  keysRequest,
  runAgainstServedOidcDiscovery
} from '../server/common/test-helpers/serve-oidc-discovery.js'
import {
  startTestServer,
  stopTestServer
} from '../server/common/test-helpers/test-server.js'
import { clearVerifiedTokens } from './proxy-bearer.js'

const discoveryDocument = {
  jwks_uri: 'https://mock-auth-server/proxy-bearer-jwks',
  issuer: 'https://mock-auth-server'
}
const signingKey = generateSigningKey('signing-key')
const otherKey = generateSigningKey('other-key')

const defraIdClaims = {
  sub: 'user-1',
  sessionId: 'session-1',
  contactId: 'CRN-1',
  firstName: 'Andrew',
  lastName: 'Farmer',
  currentRelationshipId: 'org-1',
  aud: 'routing-proxy-client'
}

const bearer = (token) => ({ authorization: `Bearer ${token}` })

describe('#proxyBearerScheme', () => {
  const originalMode = config.get('auth.mode')
  let server

  runAgainstServedOidcDiscovery(discoveryDocument, {
    restoringConfigKeys: ['auth.proxy.expectedAudience']
  })

  beforeAll(async () => {
    config.set('auth.mode', 'proxy')
    server = await startTestServer()
    server.route({
      method: ['GET', 'POST'],
      path: '/proxy-bearer-credentials',
      options: { auth: 'session' },
      handler: (request) => request.auth.credentials
    })
  })

  afterAll(async () => {
    await stopTestServer(server)
    config.set('auth.mode', originalMode)
  })

  beforeEach(() => {
    clearVerifiedTokens()
  })

  const serveKeys = (keys) =>
    keysRequest(discoveryDocument).reply(statusCodes.ok, { keys })

  test('A page read with no Bearer token is sent to the routing proxy sign-in with the page as the return path', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials?step=2'
    })

    expect(response.statusCode).toBe(statusCodes.redirectFound)
    expect(response.headers.location).toBe(
      `/auth/sign-in?redirect=${encodeURIComponent('/proxy-bearer-credentials?step=2')}`
    )
  })

  test('A form post with no Bearer token is refused', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/proxy-bearer-credentials'
    })

    expect(response.statusCode).toBe(statusCodes.unauthorized)
  })

  test('A verified Bearer token gives the same credentials the service sign-in keeps: claims, crn, name, organisationId, role, scope and token', async () => {
    serveKeys([signingKey.publicJwk])
    const token = signToken(signingKey, defraIdClaims)

    const response = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer(token)
    })

    expect(response.statusCode).toBe(statusCodes.ok)
    expect(response.result).toEqual(
      expect.objectContaining({
        isAuthenticated: true,
        sessionId: 'session-1',
        crn: 'CRN-1',
        name: 'Andrew Farmer',
        organisationId: 'org-1',
        role: expect.any(String),
        scope: expect.arrayContaining(['user']),
        token
      })
    )
  })

  test('A second request with the same token is answered from the cache, with the keys served only once', async () => {
    serveKeys([signingKey.publicJwk])
    const token = signToken(signingKey, defraIdClaims)

    const first = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer(token)
    })
    const second = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer(token)
    })

    expect(first.statusCode).toBe(statusCodes.ok)
    expect(second.statusCode).toBe(statusCodes.ok)
  })

  test('A token signed by a key Defra ID does not publish is refused', async () => {
    serveKeys([signingKey.publicJwk])

    const response = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer(
        signToken(otherKey, defraIdClaims, { headerKid: 'signing-key' })
      )
    })

    expect(response.statusCode).toBe(statusCodes.unauthorized)
  })

  test('A malformed Bearer token is refused', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer('not-a-jwt')
    })

    expect(response.statusCode).toBe(statusCodes.unauthorized)
  })

  test('A token with no currentRelationshipId is forbidden', async () => {
    serveKeys([signingKey.publicJwk])
    const claims = { ...defraIdClaims }
    delete claims.currentRelationshipId

    const response = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer(signToken(signingKey, claims))
    })

    expect(response.statusCode).toBe(statusCodes.forbidden)
  })

  test('A token for another audience is refused when an expected audience is set', async () => {
    serveKeys([signingKey.publicJwk])
    config.set('auth.proxy.expectedAudience', 'routing-proxy-client')

    const response = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer(
        signToken(signingKey, { ...defraIdClaims, aud: 'another-client' })
      )
    })

    expect(response.statusCode).toBe(statusCodes.unauthorized)
  })

  test('A token for the expected audience is accepted when an expected audience is set', async () => {
    serveKeys([signingKey.publicJwk])
    config.set('auth.proxy.expectedAudience', 'routing-proxy-client')

    const response = await server.inject({
      method: 'GET',
      url: '/proxy-bearer-credentials',
      headers: bearer(signToken(signingKey, defraIdClaims))
    })

    expect(response.statusCode).toBe(statusCodes.ok)
  })

  test('The service serves no sign-in routes of its own, which the routing proxy serves', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/auth/sign-in-oidc'
    })

    expect(response.statusCode).toBe(statusCodes.notFound)
  })
})
