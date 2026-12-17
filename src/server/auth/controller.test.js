import * as cheerio from 'cheerio'
import { vi } from 'vitest'

import { config } from '../../config/config.js'
import { SERVICE_SIGN_IN_STRATEGY } from '../../plugins/auth.js'
import { copy as sharedEn } from '../app/shared/copy.en.js'
import { statusCodes } from '../common/constants/status-codes.js'
import { recordEmfDocuments } from '../common/test-helpers/emf-documents.js'
import { mockOidcConfig } from '../common/test-helpers/mock-oidc-config.js'
import {
  ecsError,
  ecsLine,
  ecsRequestFields,
  recordCdpCheckedLines
} from '../common/test-helpers/ecs-log-lines.js'
import { textOf } from '../common/test-helpers/rendered-text.js'
import {
  keysRequest,
  runAgainstServedOidcDiscovery
} from '../common/test-helpers/serve-oidc-discovery.js'
import { sessionAuth } from '../common/test-helpers/session-auth.js'
import { setCookiesOf } from '../common/test-helpers/set-cookies.js'
import {
  generateSigningKey,
  signToken
} from '../common/test-helpers/signing-key.js'
import { startRealModeServer } from '../common/test-helpers/test-server.js'

vi.mock('../../config/config.js', async (importOriginal) => {
  const { mockAuthConfig } =
    await import('../common/test-helpers/mock-auth-config.js')
  return mockAuthConfig(importOriginal)
})

const SIGN_IN_OIDC_URL = '/auth/sign-in-oidc'

const signingKey = generateSigningKey('defra-id-key')
const otherKey = generateSigningKey('other-key')

const defraIdAuth = ({ token, sessionId, ...profileOverrides }) => ({
  strategy: SERVICE_SIGN_IN_STRATEGY,
  credentials: {
    profile: {
      sessionId,
      crn: 'CRN123',
      organisationId: 'org-1',
      ...profileOverrides
    },
    token,
    refreshToken: 'mock-refresh-token'
  }
})

const serveSigningKey = () =>
  keysRequest(mockOidcConfig).reply(statusCodes.ok, {
    keys: [signingKey.publicJwk]
  })

const expectSessionCookieCleared = (headers) => {
  const sessionCookieName = config.get('auth.cookieName')
  const sessionCookies = setCookiesOf(headers).filter((setCookie) =>
    setCookie.startsWith(`${sessionCookieName}=`)
  )
  expect(sessionCookies).toEqual([
    expect.stringMatching(
      new RegExp(
        `^${sessionCookieName}=;.*(Max-Age=0|Expires=Thu, 01 Jan 1970)`
      )
    )
  ])
}

const expectDefraIdSignOut = (location) => {
  const signOutUrl = new URL(location)
  expect(signOutUrl.pathname).toMatch(/\/signout$/)
  expect(signOutUrl.searchParams.get('post_logout_redirect_uri')).toBe(
    config.get('defraId.signOutRedirectUrl')
  )
}

describe('#authController', () => {
  const getServer = startRealModeServer()

  runAgainstServedOidcDiscovery(mockOidcConfig)
  const ecsLog = recordCdpCheckedLines()
  const signInRefusal = (message, fields) =>
    ecsLine({
      level: 'error',
      message,
      fields: {
        url: { path: SIGN_IN_OIDC_URL },
        ...ecsRequestFields(),
        ...fields
      }
    })

  const signInOidc = (profile) =>
    getServer().inject({
      method: 'GET',
      url: SIGN_IN_OIDC_URL,
      auth: defraIdAuth(profile)
    })

  test('GET /auth/sign-in redirects to home', async () => {
    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: '/auth/sign-in',
      auth: {
        strategy: SERVICE_SIGN_IN_STRATEGY,
        credentials: {}
      }
    })

    expect(statusCode).toBe(statusCodes.redirectFound)
    expect(headers.location).toBe('/')
  })

  test('GET /auth/sign-out redirects unauthenticated users to home', async () => {
    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: '/auth/sign-out'
    })

    expect(statusCode).toBe(statusCodes.redirectFound)
    expect(headers.location).toBe('/')
  })

  test('GET /auth/sign-out drops the session and redirects authenticated users to the Defra ID sign-out URL', async () => {
    const sessionId = 'signout-authenticated'
    await getServer().app.cache.set(sessionId, { sessionId, token: 'token' })

    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: '/auth/sign-out',
      auth: sessionAuth(sessionId)
    })

    expect(statusCode).toBe(statusCodes.redirectFound)
    expectDefraIdSignOut(headers.location)
    expect(await getServer().app.cache.get(sessionId)).toBeNull()
    expectSessionCookieCleared(headers)
  })

  test('GET /auth/sign-out-oidc redirects unauthenticated users to home', async () => {
    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: '/auth/sign-out-oidc'
    })

    expect(statusCode).toBe(statusCodes.redirectFound)
    expect(headers.location).toBe('/')
  })

  test('GET /auth/sign-out-oidc clears authenticated session and redirects to the Defra ID sign-out URL', async () => {
    const sessionId = 'signout-oidc-authenticated'
    await getServer().app.cache.set(sessionId, { sessionId, token: 'token' })

    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: '/auth/sign-out-oidc',
      auth: sessionAuth(sessionId)
    })

    expect(statusCode).toBe(statusCodes.redirectFound)
    expectDefraIdSignOut(headers.location)
    expect(await getServer().app.cache.get(sessionId)).toBeNull()
    expectSessionCookieCleared(headers)
  })

  test("GET /auth/sign-in-oidc renders unauthorised, linking to /auth/sign-in, without checking the token, and logs the refusal with the user's id, when organisationId is missing", async () => {
    const sessionId = 'signin-oidc-no-organisation'
    const missingOrganisation =
      'Sign-in rejected: missing organisationId in Defra ID token'
    const keys = serveSigningKey()

    const { statusCode, payload, headers } = await signInOidc({
      sessionId,
      token: signToken(signingKey, { sub: 'user-1' }),
      organisationId: null
    })

    expect(statusCode).toBe(statusCodes.ok)
    const $ = cheerio.load(payload)
    expect(textOf($, 'h1')).toBe(sharedEn.unauthorised.heading)
    expect(
      $('main a.govuk-link')
        .filter(
          (_, link) => $(link).text() === sharedEn.unauthorised.signInLinkText
        )
        .attr('href')
    ).toBe('/auth/sign-in')
    expect(setCookiesOf(headers)).not.toContainEqual(
      expect.stringContaining('sid=')
    )
    expect(keys.isDone()).toBe(false)
    expect(await getServer().app.cache.get(sessionId)).toBeNull()
    expect(ecsLog.linesWithMessage(missingOrganisation)).toEqual([
      signInRefusal(missingOrganisation, { user: { id: 'CRN123' } })
    ])
  })

  test("GET /auth/sign-in-oidc renders unauthorised, stores no session, and logs the refusal in full with the user's ids, when the token is signed by a key Defra ID does not serve", async () => {
    const sessionId = 'signin-oidc-unverified'
    const tokenRefused = 'Token verification failed for /auth/sign-in-oidc'
    serveSigningKey()

    const { statusCode, payload, headers } = await signInOidc({
      sessionId,
      token: signToken(otherKey, { sub: 'user-1' })
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(payload).toContain(sharedEn.unauthorised.heading)
    expect(payload).toContain(
      `${sharedEn.unauthorised.title} - ${sharedEn.layout.serviceName} - ${sharedEn.layout.govukSuffix}`
    )
    expect(setCookiesOf(headers)).not.toContainEqual(
      expect.stringContaining('sid=')
    )
    expect(await getServer().app.cache.get(sessionId)).toBeNull()
    expect(ecsLog.linesWithMessage(tokenRefused)).toEqual([
      signInRefusal(tokenRefused, {
        user: { id: 'CRN123' },
        tenant: { id: 'org-1' },
        error: ecsError(new Error('No signing key other-key served'))
      })
    ])
  })

  test('GET /auth/sign-in-oidc renders unauthorised and logs the Bell error in full, with no state, when Bell cannot authenticate the callback', async () => {
    const bellFailed = 'Bell auth failed for /auth/sign-in-oidc'

    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: `${SIGN_IN_OIDC_URL}?code=unused&state=unmatched&refresh=1`
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(payload).toContain(sharedEn.unauthorised.heading)
    expect(ecsLog.linesWithMessage(bellFailed)).toEqual([
      signInRefusal(bellFailed, {
        error: ecsError(new Error('Missing defra-id request token cookie'))
      })
    ])
  })

  describe('Defra ID token exchange metrics', () => {
    const emf = recordEmfDocuments()
    const tokenExchange = 'token-exchange'

    const defraIdTokenExchange = (failure) => ({
      dependency: 'defra-id',
      operation: tokenExchange,
      failure
    })

    test('GET /auth/sign-in-oidc records the Defra ID token exchange it completed', async () => {
      serveSigningKey()

      const { statusCode, headers } = await getServer().inject({
        method: 'GET',
        url: SIGN_IN_OIDC_URL,
        auth: defraIdAuth({
          sessionId: 'signin-oidc-session',
          token: signToken(signingKey, { sub: 'user-1' })
        }),
        app: { tokenExchangeStartedAt: performance.now() }
      })

      expect(statusCode).toBe(statusCodes.redirectFound)
      expect(headers.location).toBe('/')
      expect(await emf.externalCallsForOperation(tokenExchange)).toEqual([
        defraIdTokenExchange(0)
      ])
    })

    test('GET /auth/sign-in-oidc records the Defra ID token exchange as failed when sign-in is not authenticated', async () => {
      const { statusCode, payload } = await getServer().inject({
        method: 'GET',
        url: `${SIGN_IN_OIDC_URL}?code=unused&state=unmatched&refresh=1`,
        app: { tokenExchangeStartedAt: performance.now() }
      })

      expect(statusCode).toBe(statusCodes.ok)
      expect(payload).toContain(sharedEn.unauthorised.heading)
      expect(await emf.externalCallsForOperation(tokenExchange)).toEqual([
        defraIdTokenExchange(1)
      ])
    })
  })
})
