import * as cheerio from 'cheerio'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { unauthorisedPage } from '../app/auth/page.js'
import { copy as sharedEn } from '../app/shared/copy.en.js'
import { statusCodes } from '../common/constants/status-codes.js'
import {
  recordModuleLoggerError,
  recordModuleLoggerInfo
} from '../common/test-helpers/module-logger-lines.js'
import {
  configureNextSignIn,
  configureNextSignInWithout,
  nextSignInSettings
} from '../common/test-helpers/next-sign-in-settings.js'
import { authApi } from '../common/test-helpers/real-mode.js'
import { textOf } from '../common/test-helpers/rendered-text.js'
import {
  startRealModeServer,
  startTestServer,
  stopTestServer
} from '../common/test-helpers/test-server.js'
import {
  honouredReturnPath,
  nextSignInCookies,
  nextSignInPaths
} from './next-sign-in.js'

const insPublicBaseUrl = nextSignInSettings['insPublic.baseUrl']
const signInAgainUrl = `${insPublicBaseUrl}${nextSignInPaths.signIn}`
const authorizeUrl =
  'http://localhost:3200/b2c_1a_signupsignin/oidc/auth?state=state-1'
const callbackQuery = 'code=code-1&state=state-1'

const setCookiesOf = (headers) => [headers['set-cookie']].flat().filter(Boolean)

const setCookieNamed = (headers, name) => {
  const cookie = setCookiesOf(headers).find((setCookie) =>
    setCookie.startsWith(`${name}=`)
  )
  return cookie
    ? cookie
        .split('; ')
        .filter((part) => !part.startsWith('Expires='))
        .join('; ')
    : null
}

const capture = () => {
  const requests = []
  const recordBody = (body) => {
    requests.push(body)
    return true
  }
  return { requests, recordBody }
}

const answerBegin = (status, body) => {
  const begin = capture()
  authApi().post('/sign-ins', begin.recordBody).reply(status, body)
  return begin.requests
}

const answerCompletion = (status, body) => {
  const completion = capture()
  authApi()
    .post('/sign-ins/completions', completion.recordBody)
    .reply(status, body)
  return completion.requests
}

const refusal = (status, code) => [
  status,
  { type: 'about:blank', title: 'Refused', status, code, traceId: 'trace-1' }
]

describe('#honouredReturnPath', () => {
  test.each([
    [
      '/gbn-ag/notifications/123?tab=documents',
      '/gbn-ag/notifications/123?tab=documents'
    ],
    ['/authority', '/authority'],
    ['/auth', '/'],
    ['/auth/next/sign-in', '/'],
    ['/auth/sign-in', '/'],
    ['//evil.example.com', '/'],
    ['https://evil.example.com', '/'],
    [undefined, '/']
  ])('Should honour %s as %s', (returnPath, honoured) => {
    expect(honouredReturnPath(returnPath)).toBe(honoured)
  })
})

describe('#nextSignInRoutes switched off', () => {
  let server

  beforeAll(async () => {
    server = await startTestServer()
  })

  afterAll(async () => {
    await stopTestServer(server)
  })

  test.each(Object.values(nextSignInPaths))(
    'Should answer %s with 404 when no auth service or INS public base URL is set',
    async (path) => {
      const { statusCode } = await server.inject({ method: 'GET', url: path })

      expect(statusCode).toBe(statusCodes.notFound)
    }
  )
})

describe.each(Object.keys(nextSignInSettings))(
  '#nextSignInRoutes with only %s unset',
  (unsetKey) => {
    configureNextSignInWithout(unsetKey)
    let server

    beforeAll(async () => {
      server = await startTestServer()
    })

    afterAll(async () => {
      await stopTestServer(server)
    })

    test.each(Object.values(nextSignInPaths))(
      'Should answer %s with 404',
      async (path) => {
        const { statusCode } = await server.inject({ method: 'GET', url: path })

        expect(statusCode).toBe(statusCodes.notFound)
      }
    )
  }
)

describe('#nextSignInRoutes pages', () => {
  configureNextSignIn()
  const getServer = startRealModeServer()

  test.each(Object.values(nextSignInPaths))(
    'Should give %s the unable-to-sign-in page it can render',
    (path) => {
      expect(getServer().match('GET', path).settings.app.page).toEqual(
        unauthorisedPage
      )
    }
  )
})

describe(`#nextSignInRoutes GET ${nextSignInPaths.signIn}`, () => {
  configureNextSignIn()
  const getServer = startRealModeServer()
  const info = recordModuleLoggerInfo()
  const errors = recordModuleLoggerError()

  test("Should begin a sign-in for the return path, set the binding cookie and send the browser to IDM's authorize URL", async () => {
    const begun = answerBegin(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1'
    })

    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.signIn}?returnPath=%2Fgbn-ag%2Fnotifications%2F123`
    })

    expect({
      statusCode,
      location: headers.location,
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      begun
    }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: authorizeUrl,
      binding: `${nextSignInCookies.binding}=binding-1; Max-Age=600; Secure; HttpOnly; SameSite=Lax; Path=/`,
      begun: [{ returnPath: '/gbn-ag/notifications/123' }]
    })
  })

  test('Should begin a sign-in for the dashboard when the return path is under /auth/, and log that it was refused', async () => {
    const begun = answerBegin(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1'
    })

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.signIn}?returnPath=%2Fauth%2Fsign-in`
    })

    expect({
      begun,
      logged: info.entries.filter(
        ({ fields }) =>
          fields === 'Sign-in return path refused, returning to the dashboard'
      ).length
    }).toEqual({ begun: [{ returnPath: '/' }], logged: 1 })
  })

  test('Should ask the auth service to pre-select the organisation a relationshipId names', async () => {
    const begun = answerBegin(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1'
    })

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.signIn}?relationshipId=rel-rebels`
    })

    expect(begun).toEqual([{ returnPath: '/', relationshipId: 'rel-rebels' }])
  })

  test('Should ask the auth service for the organisation picker again when forceReselection is true', async () => {
    const begun = answerBegin(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1'
    })

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.signIn}?forceReselection=true`
    })

    expect(begun).toEqual([{ returnPath: '/', forceReselection: true }])
  })

  test('Should answer 500 with the unable-to-sign-in page linking to sign in again, and log the error, when the auth service fails', async () => {
    answerBegin(statusCodes.internalServerError, {})

    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: nextSignInPaths.signIn
    })
    const $ = cheerio.load(payload)

    expect({
      statusCode,
      heading: textOf($, 'h1'),
      tryAgain: $('main a.govuk-link').attr('href'),
      logged: errors.entriesWith('Auth service did not begin a sign-in').length
    }).toEqual({
      statusCode: statusCodes.internalServerError,
      heading: sharedEn.unauthorised.heading,
      tryAgain: signInAgainUrl,
      logged: 1
    })
  })
})

describe(`#nextSignInRoutes GET ${nextSignInPaths.callback}`, () => {
  configureNextSignIn()
  const getServer = startRealModeServer()
  const info = recordModuleLoggerInfo()
  const errors = recordModuleLoggerError()

  const withBinding = { cookie: `${nextSignInCookies.binding}=binding-1` }
  const clearedBinding = `${nextSignInCookies.binding}=; Max-Age=0; Secure; HttpOnly; SameSite=Lax; Path=/`

  test.each(['//evil.example.com/', '/auth/next/sign-in'])(
    'Should send the browser to the dashboard on INS when the auth service hands back %s as the return path',
    async (returnPath) => {
      answerCompletion(statusCodes.created, {
        sealedSessionValue: 'sealed-1',
        returnPath
      })

      const { headers } = await getServer().inject({
        method: 'GET',
        url: `${nextSignInPaths.callback}?${callbackQuery}`,
        headers: withBinding
      })

      expect(headers.location).toBe(`${insPublicBaseUrl}/`)
    }
  )

  test('Should start the sign-in again without asking the auth service, and log it at info only, when the callback repeats a value', async () => {
    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?state=state-1&state=state-2&code=code-1`
    })

    expect({
      statusCode,
      location: headers.location,
      loggedAtInfo: info.entries.filter(
        ({ fields }) => fields?.event?.reason === 'malformed-callback'
      ).length,
      loggedAtError: errors.entries.length
    }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: signInAgainUrl,
      loggedAtInfo: 1,
      loggedAtError: 0
    })
  })

  test('Should complete the sign-in with the code, state and binding value, set the session cookie, clear the binding cookie and send the browser to the return path on INS', async () => {
    const completed = answerCompletion(statusCodes.created, {
      sealedSessionValue: 'sealed-1',
      returnPath: '/gbn-ag/notifications/123'
    })

    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })

    expect({
      statusCode,
      location: headers.location,
      session: setCookieNamed(headers, nextSignInCookies.session),
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      completed
    }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: `${insPublicBaseUrl}/gbn-ag/notifications/123`,
      session: `${nextSignInCookies.session}=sealed-1; Max-Age=28800; Secure; HttpOnly; SameSite=Lax; Path=/`,
      binding: `${nextSignInCookies.binding}=; Max-Age=0; Secure; HttpOnly; SameSite=Lax; Path=/`,
      completed: [
        { state: 'state-1', code: 'code-1', bindingValue: 'binding-1' }
      ]
    })
  })

  test("Should pass IDM's error and its description on instead of a code", async () => {
    const completed = answerCompletion(
      ...refusal(statusCodes.unprocessableEntity, 'sign-in-refused')
    )

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?error=access_denied&error_description=AADB2C90091&state=state-1`,
      headers: withBinding
    })

    expect(completed).toEqual([
      {
        state: 'state-1',
        error: 'access_denied',
        errorDescription: 'AADB2C90091',
        bindingValue: 'binding-1'
      }
    ])
  })

  test.each([
    [statusCodes.notFound, 'sign-in-unknown'],
    [statusCodes.unprocessableEntity, 'sign-in-refused']
  ])(
    'Should start the sign-in again, clear the binding cookie and set no session cookie on a %i %s',
    async (status, code) => {
      answerCompletion(...refusal(status, code))

      const { statusCode, headers } = await getServer().inject({
        method: 'GET',
        url: `${nextSignInPaths.callback}?${callbackQuery}`,
        headers: withBinding
      })

      expect({
        statusCode,
        location: headers.location,
        binding: setCookieNamed(headers, nextSignInCookies.binding),
        session: setCookieNamed(headers, nextSignInCookies.session)
      }).toEqual({
        statusCode: statusCodes.redirectFound,
        location: signInAgainUrl,
        binding: `${nextSignInCookies.binding}=; Max-Age=0; Secure; HttpOnly; SameSite=Lax; Path=/`,
        session: null
      })
    }
  )

  test('Should start the sign-in again without asking the auth service when the callback carries no state', async () => {
    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?code=code-1`
    })

    expect({ statusCode, location: headers.location }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: signInAgainUrl
    })
  })

  test('Should answer 403 with the access refused page, whose button asks IDM for its organisation picker again, on access-refused', async () => {
    answerCompletion(
      ...refusal(statusCodes.unprocessableEntity, 'access-refused')
    )

    const { statusCode, payload, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })
    const $ = cheerio.load(payload)

    expect({
      statusCode,
      heading: textOf($, 'h1'),
      body: textOf($, 'main p.govuk-body'),
      button: {
        text: textOf($, 'main a.govuk-button'),
        href: $('main a.govuk-button').attr('href')
      },
      session: setCookieNamed(headers, nextSignInCookies.session),
      binding: setCookieNamed(headers, nextSignInCookies.binding)
    }).toEqual({
      statusCode: statusCodes.forbidden,
      heading: sharedEn.accessRefused.title,
      body: sharedEn.accessRefused.body,
      button: {
        text: sharedEn.accessRefused.chooseAnotherOrganisation,
        href: `${signInAgainUrl}?forceReselection=true`
      },
      session: null,
      binding: clearedBinding
    })
  })

  test('Should answer 401 with the unable-to-sign-in page on sign-in-inconsistent', async () => {
    answerCompletion(
      ...refusal(statusCodes.unprocessableEntity, 'sign-in-inconsistent')
    )

    const { statusCode, payload, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })
    const $ = cheerio.load(payload)

    expect({
      statusCode,
      heading: textOf($, 'h1'),
      tryAgain: $('main a.govuk-link').attr('href'),
      session: setCookieNamed(headers, nextSignInCookies.session),
      binding: setCookieNamed(headers, nextSignInCookies.binding)
    }).toEqual({
      statusCode: statusCodes.unauthorized,
      heading: sharedEn.unauthorised.heading,
      tryAgain: signInAgainUrl,
      session: null,
      binding: clearedBinding
    })
  })

  test('Should answer 500 with the unable-to-sign-in page, clear the binding cookie and log the error when the auth service fails', async () => {
    answerCompletion(statusCodes.internalServerError, {})

    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })

    expect({
      statusCode,
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      logged: errors.entriesWith('Auth service did not complete a sign-in')
        .length
    }).toEqual({
      statusCode: statusCodes.internalServerError,
      binding: clearedBinding,
      logged: 1
    })
  })
})
