import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import Jwt from '@hapi/jwt'
import * as cheerio from 'cheerio'
import nock from 'nock'
import { afterEach, beforeAll, beforeEach } from 'vitest'

import {
  hiddenIdmSignInProvider,
  providerSettingKey
} from '../../auth/identity-providers.js'
import { config } from '../../config/config.js'
import {
  idmSignInPage,
  idmSignedInPage,
  idmSignedOutPage
} from '../app/auth/page.js'
import { copy as sharedEn } from '../app/shared/copy.en.js'
import { statusCodes } from '../common/constants/status-codes.js'
import { cookieHeaderOf } from '../common/test-helpers/address-book-requests.js'
import { recordEmfDocuments } from '../common/test-helpers/emf-documents.js'
import {
  configureIdm,
  idmDiscoveryDocument,
  idmSettings
} from '../common/test-helpers/idm-sign-in-settings.js'
import { mockOidcConfig } from '../common/test-helpers/mock-oidc-config.js'
import {
  ecsError,
  ecsLine,
  ecsRequestFields,
  recordCdpCheckedLines
} from '../common/test-helpers/ecs-log-lines.js'
import { restoreConfigAfterEach } from '../common/test-helpers/test-config.js'
import { textOf, textsOf } from '../common/test-helpers/rendered-text.js'
import { runInRealMode } from '../common/test-helpers/real-mode.js'
import { sessionCookieFor } from '../common/test-helpers/session-auth.js'
import { setCookiesOf } from '../common/test-helpers/set-cookies.js'
import {
  discoveryUrlRequest,
  keysRequest,
  serveOidcDiscovery
} from '../common/test-helpers/serve-oidc-discovery.js'
import {
  generateSigningKey,
  signToken
} from '../common/test-helpers/signing-key.js'
import {
  startRealModeServer,
  startServerPastDiscoveryRetries,
  startTestServer,
  stopTestServer
} from '../common/test-helpers/test-server.js'
import { idmPaths } from './idm-sign-in.js'

const SIGN_IN_FAILED = 'IDM sign-in failed'
const TOKEN_REFUSED = 'IDM ID token refused'
const IDM_STATE = 'idm-state'
const IDM_REQUESTED_SCOPE = `openid offline_access ${idmSettings.clientId}`
const IDM_ERROR_DESCRIPTION = 'AADB2C90091'
const IDM_ERROR_QUERY = `error=access_denied&error_description=${IDM_ERROR_DESCRIPTION}&state=${IDM_STATE}`

const authCookieName = () => config.get('auth.cookieName')

const setCookieNames = (headers) =>
  setCookiesOf(headers).map((cookie) => cookie.split('=')[0])

const expectSentToDefraIdAuthorize = ({ statusCode, headers }) => {
  expect(statusCode).toBe(statusCodes.redirectFound)
  expect(headers.location).toMatch(
    new RegExp(`^${mockOidcConfig.authorization_endpoint}\\?`)
  )
}

const statusCodesOfIdmPaths = async (server) => {
  const answered = {}
  for (const path of Object.values(idmPaths)) {
    const { statusCode } = await server.inject({ method: 'GET', url: path })
    answered[path] = statusCode
  }
  return answered
}

const everyIdmPathAnswering = (statusCode) =>
  Object.fromEntries(Object.values(idmPaths).map((path) => [path, statusCode]))

const sendsServiceSignInToDefraId = (getServer) =>
  test('Should send /auth/sign-in to the Defra ID authorize endpoint', async () => {
    expectSentToDefraIdAuthorize(
      await getServer().inject({ method: 'GET', url: '/auth/sign-in' })
    )
  })

const summaryListOf = ($, testId) =>
  Object.fromEntries(
    $(`[data-testid="${testId}"] .govuk-summary-list__row`)
      .map((_, row) => [
        [
          textOf($, $(row).find('dt')),
          textOf($, $(row).find('dd.govuk-summary-list__value'))
        ]
      ])
      .get()
  )

const requestLine = ({ level, message, path, fields }) =>
  ecsLine({
    level,
    message,
    fields: { url: { path }, ...ecsRequestFields(), ...fields }
  })

const claimsShownFor = (token) =>
  Object.fromEntries(
    Object.entries(Jwt.token.decode(token).decoded.payload).map(
      ([name, value]) => [name, String(value)]
    )
  )

describe('IDM sign-in, without an IDM discovery URL', () => {
  const getServer = startRealModeServer()

  test.each(Object.values(idmPaths))('Should not serve %s', async (path) => {
    const { statusCode } = await getServer().inject({
      method: 'GET',
      url: path
    })

    expect(statusCode).toBe(statusCodes.notFound)
  })

  sendsServiceSignInToDefraId(getServer)
})

describe('IDM sign-in, when IDM discovery fails', () => {
  runInRealMode()
  configureIdm()
  const { linesWithMessage: loggedWith } = recordCdpCheckedLines()

  let server

  afterEach(async () => {
    await stopTestServer(server)
  })

  test('Should start the service, send /auth/sign-in to the Defra ID authorize endpoint, serve no IDM page and log the discovery failure once', async () => {
    const discoveryFailed = 'IDM discovery failed, IDM sign-in not served'
    serveOidcDiscovery()
    discoveryUrlRequest({
      persist: true,
      provider: hiddenIdmSignInProvider
    }).replyWithError('IDM unreachable')

    server = await startServerPastDiscoveryRetries()

    expectSentToDefraIdAuthorize(
      await server.inject({ method: 'GET', url: '/auth/sign-in' })
    )
    expect(await statusCodesOfIdmPaths(server)).toEqual(
      everyIdmPathAnswering(statusCodes.notFound)
    )
    expect(loggedWith(discoveryFailed)).toEqual([
      ecsLine({
        level: 'error',
        message: discoveryFailed,
        fields: { url: { full: idmSettings.oidcDiscoveryUrl } }
      })
    ])
  })
})

describe('IDM sign-in, with an IDM discovery URL but no client secret', () => {
  runInRealMode()
  configureIdm()
  const { linesWithMessage: loggedWith } = recordCdpCheckedLines()
  const clientSecretKey = providerSettingKey(
    hiddenIdmSignInProvider,
    'clientSecret'
  )
  restoreConfigAfterEach([clientSecretKey])

  let server

  afterEach(async () => {
    await stopTestServer(server)
  })

  test('Should serve no IDM page and log the missing setting by name', async () => {
    const settingsMissing =
      'IDM client settings missing, IDM sign-in not served'
    config.set(clientSecretKey, '')
    serveOidcDiscovery()

    server = await startTestServer()

    expect(await statusCodesOfIdmPaths(server)).toEqual(
      everyIdmPathAnswering(statusCodes.notFound)
    )
    expect(loggedWith(settingsMissing)).toEqual([
      ecsLine({
        level: 'warn',
        message: settingsMissing,
        fields: { tenant: { message: `missingSettings ${clientSecretKey}` } }
      })
    ])
  })
})

const signingKey = generateSigningKey('idm-key')
const otherKey = generateSigningKey('other-key')

const idTokenSignedWith = (key) =>
  signToken(key, {
    aud: idmSettings.clientId,
    iss: idmDiscoveryDocument.issuer,
    sub: 'idm-user',
    contactId: 'contact-1',
    sessionId: 'idm-session-1',
    correlationId: 'correlation-1'
  })

const idmAuth = ({ idToken, accessToken = idToken }) => ({
  strategy: 'idm',
  credentials: {
    token: accessToken,
    profile: {
      idToken,
      expiresIn: 3600,
      scope: 'openid offline_access',
      refreshTokenReturned: true
    }
  }
})

const expectUnableToSignInPage = (payload) => {
  const $ = cheerio.load(payload)
  expect(textOf($, 'h1')).toBe(sharedEn.unauthorised.heading)
  expect($('main a.govuk-link').attr('href')).toBe(idmPaths.signIn)
}

const startIdmSignInServer = () => {
  configureIdm()
  beforeAll(() => {
    serveOidcDiscovery(idmDiscoveryDocument, {
      provider: hiddenIdmSignInProvider
    })
  })
  const getServer = startRealModeServer()

  beforeEach(() => {
    serveOidcDiscovery(idmDiscoveryDocument, {
      provider: hiddenIdmSignInProvider
    })
    keysRequest(idmDiscoveryDocument, { persist: true }).reply(statusCodes.ok, {
      keys: [signingKey.publicJwk]
    })
  })

  const completeSignIn = (tokens, { state, cookie = '' } = {}) =>
    getServer().inject({
      method: 'GET',
      url: state ? `${idmPaths.callback}?state=${state}` : idmPaths.callback,
      auth: idmAuth(tokens),
      headers: { cookie }
    })

  const openSignedInPage = (cookie) =>
    getServer().inject({
      method: 'GET',
      url: idmPaths.signedIn,
      headers: { cookie }
    })

  const signInAndOpenSignedInPage = async (tokens) => {
    const callback = await completeSignIn(tokens)
    const page = await openSignedInPage(cookieHeaderOf(callback.headers))
    return cheerio.load(page.payload)
  }

  return {
    getServer,
    completeSignIn,
    openSignedInPage,
    signInAndOpenSignedInPage
  }
}

describe('IDM sign-in, with an IDM discovery URL', () => {
  const { getServer, openSignedInPage } = startIdmSignInServer()

  sendsServiceSignInToDefraId(getServer)

  test.each([
    [idmPaths.signIn, idmSignInPage],
    [idmPaths.signedIn, idmSignedInPage],
    [idmPaths.signedOut, idmSignedOutPage]
  ])('Should carry the page from auth/page.js on %s', (path, page) => {
    const route = getServer()
      .table()
      .find((candidate) => candidate.path === path)

    expect(route.settings.app.page).toEqual(page)
  })

  test('Should show a start page whose Sign in with Defra ID button links to the route that goes to IDM', async () => {
    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: idmPaths.signIn
    })
    const $ = cheerio.load(payload)

    expect(statusCode).toBe(statusCodes.ok)
    expect(textOf($, 'main a.govuk-button')).toBe('Sign in with Defra ID')
    expect($('main a.govuk-button').attr('href')).toBe(idmPaths.goToIdm)
  })

  test('Should send the browser to the IDM authorize endpoint with the IDM client, service, policy and callback', async () => {
    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: idmPaths.goToIdm
    })
    const location = new URL(headers.location)

    expect(statusCode).toBe(statusCodes.redirectFound)
    expect(`${location.origin}${location.pathname}`).toBe(
      idmDiscoveryDocument.authorization_endpoint
    )
    expect(Object.fromEntries(location.searchParams)).toMatchObject({
      client_id: 'idm-client-id',
      serviceId: 'idm-service-id',
      p: 'b2c_1a_cui_cpdev_signupsignin',
      response_mode: 'query',
      redirect_uri: 'http://localhost:3002/auth/callback',
      scope: IDM_REQUESTED_SCOPE
    })
  })

  describe('through the IDM Bell strategy', () => {
    const emf = recordEmfDocuments()

    test('Should exchange the code at IDM, show the token response IDM returned and measure the exchange as idm token-exchange', async () => {
      const idToken = idTokenSignedWith(signingKey)
      const tokenEndpoint = new URL(idmDiscoveryDocument.token_endpoint)
      nock(tokenEndpoint.origin)
        .post(tokenEndpoint.pathname)
        .reply(statusCodes.ok, {
          id_token: idToken,
          access_token: idToken,
          token_type: 'Bearer',
          expires_in: 1800,
          scope: IDM_REQUESTED_SCOPE,
          refresh_token: 'idm-refresh-token'
        })
      const goToIdm = await getServer().inject({
        method: 'GET',
        url: idmPaths.goToIdm
      })
      const state = new URL(goToIdm.headers.location).searchParams.get('state')

      const callback = await getServer().inject({
        method: 'GET',
        url: `${idmPaths.callback}?code=idm-code&state=${state}`,
        headers: { cookie: cookieHeaderOf(goToIdm.headers) }
      })
      const page = await openSignedInPage(cookieHeaderOf(callback.headers))

      expect(callback.headers.location).toBe(idmPaths.signedIn)
      expect(
        summaryListOf(cheerio.load(page.payload), 'token-response')
      ).toEqual({
        expires_in: '1800',
        scope: IDM_REQUESTED_SCOPE,
        'refresh token returned': 'Yes'
      })
      expect(await emf.externalCallsForOperation('token-exchange')).toEqual([
        { dependency: 'idm', operation: 'token-exchange', failure: 0 }
      ])
    })
  })
})

describe('IDM sign-in, once IDM returns a sign-in', () => {
  const { getServer, completeSignIn, signInAndOpenSignedInPage } =
    startIdmSignInServer()
  const { linesWithMessage: loggedWith } = recordCdpCheckedLines()

  test('Should redirect a verified sign-in to the signed-in page and log it with the IDM user and correlation ids and the request', async () => {
    const signInCompleted = 'IDM sign-in completed'

    const { statusCode, headers } = await completeSignIn({
      idToken: idTokenSignedWith(signingKey)
    })

    expect(statusCode).toBe(statusCodes.redirectFound)
    expect(headers.location).toBe(idmPaths.signedIn)
    expect(loggedWith(signInCompleted)).toEqual([
      requestLine({
        level: 'info',
        message: signInCompleted,
        path: idmPaths.callback,
        fields: {
          user: { id: 'contact-1' },
          tenant: { message: 'correlationId correlation-1' }
        }
      })
    ])
  })

  test('Should list every ID token claim with its value and the token response, and say the access token is the ID token', async () => {
    const idToken = idTokenSignedWith(signingKey)

    const $ = await signInAndOpenSignedInPage({ idToken })

    expect(summaryListOf($, 'id-token-claims')).toEqual(claimsShownFor(idToken))
    expect($('[data-testid="access-token-claims"]')).toHaveLength(0)
    expect(textsOf($, 'main p.govuk-body')).toContain(
      'The access token is the ID token.'
    )
    expect(summaryListOf($, 'token-response')).toEqual({
      expires_in: '3600',
      scope: 'openid offline_access',
      'refresh token returned': 'Yes'
    })
  })

  test('Should list every access token claim with its value when the access token is not the ID token', async () => {
    const accessToken = signToken(signingKey, { scp: 'access-scope' })

    const $ = await signInAndOpenSignedInPage({
      idToken: idTokenSignedWith(signingKey),
      accessToken
    })

    expect(summaryListOf($, 'access-token-claims')).toEqual(
      claimsShownFor(accessToken)
    )
  })

  test("Should leave the caller's session in the cache and set or clear no session cookie", async () => {
    const sessionId = 'stub-signed-in-session'
    const session = {
      sessionId,
      organisationId: 'stub-org-1',
      token: 'stub-token'
    }
    await getServer().app.cache.set(sessionId, session)

    const { headers } = await completeSignIn(
      { idToken: idTokenSignedWith(signingKey) },
      { cookie: await sessionCookieFor(getServer(), sessionId) }
    )

    expect(setCookieNames(headers)).not.toContain(authCookieName())
    expect(await getServer().app.cache.get(sessionId)).toEqual(session)
  })
})

const idmErrorLine = ({ path, extraFields = {} }) =>
  requestLine({
    level: 'error',
    message: SIGN_IN_FAILED,
    path,
    fields: {
      tenant: {
        message: `idmError access_denied, idmErrorDescription ${IDM_ERROR_DESCRIPTION}`
      },
      ...extraFields
    }
  })

describe('IDM sign-in, when the sign-in fails or ends', () => {
  const { getServer, completeSignIn, openSignedInPage } = startIdmSignInServer()
  const { linesWithMessage: loggedWith, levelledMessages } =
    recordCdpCheckedLines()

  test('Should show the unable to sign in page, linking back to the start page, and log the error in full, when IDM returns an error', async () => {
    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: `${idmPaths.callback}?${IDM_ERROR_QUERY}`
    })

    expect(statusCode).toBe(statusCodes.ok)
    expectUnableToSignInPage(payload)
    expect(payload).not.toContain(IDM_ERROR_DESCRIPTION)
    expect(loggedWith(SIGN_IN_FAILED)).toEqual([
      idmErrorLine({
        path: idmPaths.callback,
        extraFields: {
          error: ecsError(new Error(`App rejected: ${IDM_ERROR_DESCRIPTION}`))
        }
      })
    ])
  })

  test('Should show the unable to sign in page, not the signed-out page, and log the error in full, when IDM returns an error to the signed-out page', async () => {
    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: `${idmPaths.signedOut}?${IDM_ERROR_QUERY}`
    })

    expect(statusCode).toBe(statusCodes.ok)
    expectUnableToSignInPage(payload)
    expect(payload).not.toContain(IDM_ERROR_DESCRIPTION)
    expect(loggedWith(SIGN_IN_FAILED)).toEqual([
      idmErrorLine({ path: idmPaths.signedOut })
    ])
  })

  test('Should show the unable to sign in page, and log the refusal with the IDM user and correlation ids, when the ID token is signed by a key IDM does not serve', async () => {
    const { payload } = await completeSignIn(
      { idToken: idTokenSignedWith(otherKey) },
      { state: IDM_STATE }
    )

    expectUnableToSignInPage(payload)
    expect(loggedWith(TOKEN_REFUSED)).toEqual([
      requestLine({
        level: 'error',
        message: TOKEN_REFUSED,
        path: idmPaths.callback,
        fields: {
          user: { id: 'contact-1' },
          tenant: { message: 'correlationId correlation-1' },
          error: ecsError(new Error('No signing key other-key served'))
        }
      })
    ])
  })

  test('Should show the unable to sign in page and log one refusal with the decode error when the ID token cannot be decoded', async () => {
    const { payload } = await completeSignIn({ idToken: 'not-a-jwt' })

    expectUnableToSignInPage(payload)
    expect(loggedWith(TOKEN_REFUSED)).toEqual([
      requestLine({
        level: 'error',
        message: TOKEN_REFUSED,
        path: idmPaths.callback,
        fields: { error: ecsError(new Error('Invalid token structure')) }
      })
    ])
    expect(
      levelledMessages().filter(
        ({ level }) => level === 'warn' || level === 'error'
      )
    ).toEqual([{ level: 'error', message: TOKEN_REFUSED }])
  })

  test('Should send a visitor with no IDM sign-in from the signed-in page to the start page and log it with the request', async () => {
    const noSignIn = 'No IDM sign-in in the session, starting one'

    const { statusCode, headers } = await openSignedInPage('')

    expect(statusCode).toBe(statusCodes.redirectFound)
    expect(headers.location).toBe(idmPaths.signIn)
    expect(loggedWith(noSignIn)).toEqual([
      requestLine({ level: 'info', message: noSignIn, path: idmPaths.signedIn })
    ])
  })

  test('Should show the signed-out page without a session', async () => {
    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: idmPaths.signedOut
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(textOf(cheerio.load(payload), 'h1')).toBe('Signed out')
  })
})

describe('IDM sign-in, from the rest of the service', () => {
  const appSourceFiles = () => {
    const appDir = fileURLToPath(new URL('../app/', import.meta.url))
    return readdirSync(appDir, { recursive: true })
      .filter((file) => /\.(njk|js)$/.test(file))
      .filter((file) => !file.endsWith('.test.js'))
      .map((file) => ({ file, text: readFileSync(join(appDir, file), 'utf8') }))
  }

  test('Should name no IDM sign-in page in any template or module of the service', () => {
    const filesNamingAnIdmPage = appSourceFiles()
      .filter(({ text }) =>
        Object.values(idmPaths).some((path) => text.includes(path))
      )
      .map(({ file }) => file)

    expect(filesNamingAnIdmPage).toEqual([])
  })
})
