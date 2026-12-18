import * as cheerio from 'cheerio'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi
} from 'vitest'

import { replyAfter } from '../../auth/reply-after.test-support.js'
import { unauthorisedPage } from '../app/auth/page.js'
import { copy as sharedEn } from '../app/shared/copy.en.js'
import { statusCodes } from '../common/constants/status-codes.js'
import { RefusedCallError } from '../app/services/http/dependency-error.js'
import {
  ecsError,
  ecsLine,
  recordCdpCheckedLines,
  requestLine
} from '../common/test-helpers/ecs-log-lines.js'
import {
  configureNextSignIn,
  configureNextSignInWithout,
  nextSignInSettings
} from '../common/test-helpers/next-sign-in-settings.js'
import { authApi } from '../common/test-helpers/real-mode.js'
import { textOf } from '../common/test-helpers/rendered-text.js'
import { setCookiesOf } from '../common/test-helpers/set-cookies.js'
import { setConfigForDescribe } from '../common/test-helpers/test-config.js'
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
const withBinding = { cookie: `${nextSignInCookies.binding}=binding-1` }
const clearedBinding = `${nextSignInCookies.binding}=; Max-Age=0; Secure; HttpOnly; SameSite=Lax; Path=/`

const unableToSignInPageOf = (payload) => {
  const $ = cheerio.load(payload)
  return {
    heading: textOf($, 'h1'),
    tryAgain: $('main a.govuk-link').attr('href')
  }
}

const unableToSignInPage = {
  heading: sharedEn.unauthorised.heading,
  tryAgain: signInAgainUrl
}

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

const requestBodyRecorder = () => {
  const requestBodies = []
  const recordBody = (body) => {
    requestBodies.push(body)
    return true
  }
  return { requestBodies, recordBody }
}

const now = new Date('2026-12-11T09:11:00Z')
const tenMinutesOn = '2026-12-11T09:21:00Z'
const eightHoursOn = '2026-12-11T17:11:00Z'
const AUTH_TIME_LIMIT_MS = 50
const AUTH_ANSWER_DELAY_MS = 500
const BEGIN_SIGN_IN_FAILED = 'Auth service did not begin a sign-in'
const COMPLETE_SIGN_IN_FAILED = 'Auth service did not complete a sign-in'
const SIGN_IN_NOT_COMPLETED = 'Sign-in not completed, starting it again'

const fixTheClockForEachTest = () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
  })
  afterEach(() => {
    vi.useRealTimers()
  })
}

const answerBeginRecordingRequests = (status, body) => {
  const recorder = requestBodyRecorder()
  const answer =
    status === statusCodes.created
      ? { bindingExpiresAt: tenMinutesOn, ...body }
      : body
  authApi().post('/sign-ins', recorder.recordBody).reply(status, answer)
  return recorder.requestBodies
}

const answerCompletionRecordingRequests = (status, body) => {
  const recorder = requestBodyRecorder()
  const answer =
    status === statusCodes.created
      ? { sessionAbsoluteExpiresAt: eightHoursOn, ...body }
      : body
  authApi()
    .post('/sign-ins/completions', recorder.recordBody)
    .reply(status, answer)
  return recorder.requestBodies
}

const reasonLine = ({ level, message, path, reason }) =>
  requestLine({ level, message, path, fields: { event: { reason } } })

const failedLine = ({ message, path, error }) =>
  requestLine({ level: 'error', message, path, fields: { error } })

const TIMED_OUT_CALL_ERROR = {
  type: 'DOMException',
  message: 'The operation was aborted due to timeout',
  code: '23',
  stack_trace: expect.stringMatching(/^TimeoutError: /)
}

const expiryNotATime = (expiresAt) =>
  new TypeError(
    `The auth service answered an expiry that is not a time: ${expiresAt}`
  )

const authFailure = (operation) =>
  new RefusedCallError(
    { dependency: 'auth', operation },
    {
      status: statusCodes.internalServerError,
      statusText: 'Internal Server Error'
    }
  )

const recordSignInLines = () => {
  const { lines, linesWithMessage, levelledMessages } = recordCdpCheckedLines()
  return {
    loggedWith: linesWithMessage,
    levelledMessages,
    loggedAt: (level) => lines().filter((line) => line['log.level'] === level)
  }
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

describe('#nextSignInRoutes switched off, at start', () => {
  const { loggedWith } = recordSignInLines()

  test('Should log once that the sign-in under /auth/next is not served', async () => {
    const message =
      'No auth service or INS public base URL set, sign-in under /auth/next not served'

    await stopTestServer(await startTestServer())

    expect(loggedWith(message)).toEqual([ecsLine({ level: 'info', message })])
  })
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
    'Should carry the unauthorised page from auth/page.js on %s',
    (path) => {
      expect(getServer().match('GET', path).settings.app.page).toEqual(
        unauthorisedPage
      )
    }
  )
})

describe(`#nextSignInRoutes GET ${nextSignInPaths.signIn}`, () => {
  configureNextSignIn()
  fixTheClockForEachTest()
  const getServer = startRealModeServer()
  const { loggedWith } = recordSignInLines()

  test("Should begin a sign-in for the return path, set the binding cookie and send the browser to IDM's authorize URL", async () => {
    const beginRequests = answerBeginRecordingRequests(statusCodes.created, {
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
      beginRequests
    }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: authorizeUrl,
      binding: `${nextSignInCookies.binding}=binding-1; Max-Age=600; Secure; HttpOnly; SameSite=Lax; Path=/`,
      beginRequests: [{ returnPath: '/gbn-ag/notifications/123' }]
    })
  })

  test('Should begin a sign-in for the dashboard when the return path is under /auth/, and log that it was refused', async () => {
    const beginRequests = answerBeginRecordingRequests(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1'
    })

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.signIn}?returnPath=%2Fauth%2Fsign-in`
    })

    expect({
      beginRequests,
      logged: loggedWith(
        'Sign-in return path refused, returning to the dashboard'
      )
    }).toEqual({
      beginRequests: [{ returnPath: '/' }],
      logged: [
        reasonLine({
          level: 'info',
          message: 'Sign-in return path refused, returning to the dashboard',
          path: nextSignInPaths.signIn,
          reason: 'return-path-refused'
        })
      ]
    })
  })

  test('Should ask the auth service to pre-select the organisation a relationshipId names', async () => {
    const beginRequests = answerBeginRecordingRequests(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1'
    })

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.signIn}?relationshipId=rel-rebels`
    })

    expect(beginRequests).toEqual([
      { returnPath: '/', relationshipId: 'rel-rebels' }
    ])
  })

  test.each(['rel rebels', 'rel<script>', 'rel_rebels'])(
    'Should answer 400 without asking the auth service to begin a sign-in when the relationshipId is %j, not letters, digits and hyphens',
    async (relationshipId) => {
      const beginRequests = answerBeginRecordingRequests(statusCodes.created, {
        authorizeUrl,
        bindingValue: 'binding-1'
      })

      const { statusCode } = await getServer().inject({
        method: 'GET',
        url: `${nextSignInPaths.signIn}?${new URLSearchParams({ relationshipId })}`
      })

      expect({ statusCode, beginRequests }).toEqual({
        statusCode: statusCodes.badRequest,
        beginRequests: []
      })
    }
  )

  test('Should ask the auth service for the organisation picker again when forceReselection is true', async () => {
    const beginRequests = answerBeginRecordingRequests(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1'
    })

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.signIn}?forceReselection=true`
    })

    expect(beginRequests).toEqual([{ returnPath: '/', forceReselection: true }])
  })

  test('Should keep the binding cookie until the binding expiry the auth service answers with', async () => {
    answerBeginRecordingRequests(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1',
      bindingExpiresAt: '2026-12-11T09:16:00Z'
    })

    const { headers } = await getServer().inject({
      method: 'GET',
      url: nextSignInPaths.signIn
    })

    expect(setCookieNamed(headers, nextSignInCookies.binding)).toBe(
      `${nextSignInCookies.binding}=binding-1; Max-Age=300; Secure; HttpOnly; SameSite=Lax; Path=/`
    )
  })

  test('Should answer 500 with the unable-to-sign-in page, set no binding cookie and log the error, when the binding expiry is not a time', async () => {
    answerBeginRecordingRequests(statusCodes.created, {
      authorizeUrl,
      bindingValue: 'binding-1',
      bindingExpiresAt: 'soon'
    })

    const { statusCode, headers, payload } = await getServer().inject({
      method: 'GET',
      url: nextSignInPaths.signIn
    })

    expect({
      statusCode,
      page: unableToSignInPageOf(payload),
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      logged: loggedWith(BEGIN_SIGN_IN_FAILED)
    }).toEqual({
      statusCode: statusCodes.internalServerError,
      page: unableToSignInPage,
      binding: null,
      logged: [
        failedLine({
          message: BEGIN_SIGN_IN_FAILED,
          path: nextSignInPaths.signIn,
          error: ecsError(expiryNotATime('soon'))
        })
      ]
    })
  })

  test('Should answer 500 with the unable-to-sign-in page linking to sign in again, and log the error, when the auth service fails', async () => {
    answerBeginRecordingRequests(statusCodes.internalServerError, {})

    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: nextSignInPaths.signIn
    })

    expect({
      statusCode,
      page: unableToSignInPageOf(payload),
      logged: loggedWith(BEGIN_SIGN_IN_FAILED)
    }).toEqual({
      statusCode: statusCodes.internalServerError,
      page: unableToSignInPage,
      logged: [
        failedLine({
          message: BEGIN_SIGN_IN_FAILED,
          path: nextSignInPaths.signIn,
          error: ecsError(authFailure('begin-sign-in'))
        })
      ]
    })
  })

  describe('when the auth service answers after its time limit', () => {
    setConfigForDescribe({
      'tradeImportsAuthApi.timeoutMs': AUTH_TIME_LIMIT_MS
    })

    test('Should answer 500 with the unable-to-sign-in page and log the error', async () => {
      authApi()
        .post('/sign-ins')
        .reply(
          replyAfter(AUTH_ANSWER_DELAY_MS, statusCodes.created, {
            authorizeUrl,
            bindingValue: 'binding-1',
            bindingExpiresAt: tenMinutesOn
          })
        )

      const { statusCode, payload } = await getServer().inject({
        method: 'GET',
        url: nextSignInPaths.signIn
      })

      expect({
        statusCode,
        page: unableToSignInPageOf(payload),
        logged: loggedWith(BEGIN_SIGN_IN_FAILED)
      }).toEqual({
        statusCode: statusCodes.internalServerError,
        page: unableToSignInPage,
        logged: [
          failedLine({
            message: BEGIN_SIGN_IN_FAILED,
            path: nextSignInPaths.signIn,
            error: TIMED_OUT_CALL_ERROR
          })
        ]
      })
    })
  })
})

describe(`#nextSignInRoutes GET ${nextSignInPaths.callback}`, () => {
  configureNextSignIn()
  fixTheClockForEachTest()
  const getServer = startRealModeServer()
  const { loggedWith, levelledMessages } = recordSignInLines()

  test.each(['//evil.example.com/', '/auth/next/sign-in'])(
    'Should send the browser to the dashboard on INS when the auth service hands back %s as the return path',
    async (returnPath) => {
      answerCompletionRecordingRequests(statusCodes.created, {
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
      levelled: levelledMessages(),
      notCompleted: loggedWith(SIGN_IN_NOT_COMPLETED)
    }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: signInAgainUrl,
      levelled: [
        { level: 'info', message: SIGN_IN_NOT_COMPLETED },
        { level: 'info', message: 'Request completed' }
      ],
      notCompleted: [
        reasonLine({
          level: 'info',
          message: SIGN_IN_NOT_COMPLETED,
          path: nextSignInPaths.callback,
          reason: 'malformed-callback'
        })
      ]
    })
  })

  test('Should complete the sign-in with the code, state and binding value, set the session cookie, clear the binding cookie and send the browser to the return path on INS', async () => {
    const completionRequests = answerCompletionRecordingRequests(
      statusCodes.created,
      {
        sealedSessionValue: 'sealed-1',
        returnPath: '/gbn-ag/notifications/123'
      }
    )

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
      completionRequests
    }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: `${insPublicBaseUrl}/gbn-ag/notifications/123`,
      session: `${nextSignInCookies.session}=sealed-1; Max-Age=28800; Secure; HttpOnly; SameSite=Lax; Path=/`,
      binding: clearedBinding,
      completionRequests: [
        { state: 'state-1', code: 'code-1', bindingValue: 'binding-1' }
      ]
    })
  })

  test('Should keep the session cookie until the session expiry the auth service answers with', async () => {
    answerCompletionRecordingRequests(statusCodes.created, {
      sealedSessionValue: 'sealed-1',
      returnPath: '/',
      sessionAbsoluteExpiresAt: '2026-12-11T11:11:00Z'
    })

    const { headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })

    expect(setCookieNamed(headers, nextSignInCookies.session)).toBe(
      `${nextSignInCookies.session}=sealed-1; Max-Age=7200; Secure; HttpOnly; SameSite=Lax; Path=/`
    )
  })

  test('Should answer 500 with the unable-to-sign-in page, set no session cookie and log the error, when the session expiry is not a time', async () => {
    answerCompletionRecordingRequests(statusCodes.created, {
      sealedSessionValue: 'sealed-1',
      returnPath: '/',
      sessionAbsoluteExpiresAt: 'later'
    })

    const { statusCode, headers, payload } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })

    expect({
      statusCode,
      page: unableToSignInPageOf(payload),
      session: setCookieNamed(headers, nextSignInCookies.session),
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      logged: loggedWith(COMPLETE_SIGN_IN_FAILED)
    }).toEqual({
      statusCode: statusCodes.internalServerError,
      page: unableToSignInPage,
      session: null,
      binding: clearedBinding,
      logged: [
        failedLine({
          message: COMPLETE_SIGN_IN_FAILED,
          path: nextSignInPaths.callback,
          error: ecsError(expiryNotATime('later'))
        })
      ]
    })
  })

  test("Should pass IDM's error and its description on instead of a code", async () => {
    const completionRequests = answerCompletionRecordingRequests(
      ...refusal(statusCodes.unprocessableEntity, 'sign-in-refused')
    )

    await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?error=access_denied&error_description=AADB2C90091&state=state-1`,
      headers: withBinding
    })

    expect(completionRequests).toEqual([
      {
        state: 'state-1',
        error: 'access_denied',
        errorDescription: 'AADB2C90091',
        bindingValue: 'binding-1'
      }
    ])
  })

  test('Should start the sign-in again without asking the auth service, and log it with the reason no-state, when the callback carries no state', async () => {
    const { statusCode, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?code=code-1`
    })

    expect({
      statusCode,
      location: headers.location,
      notCompleted: loggedWith(SIGN_IN_NOT_COMPLETED)
    }).toEqual({
      statusCode: statusCodes.redirectFound,
      location: signInAgainUrl,
      notCompleted: [
        reasonLine({
          level: 'info',
          message: SIGN_IN_NOT_COMPLETED,
          path: nextSignInPaths.callback,
          reason: 'no-state'
        })
      ]
    })
  })
})

describe(`#nextSignInRoutes GET ${nextSignInPaths.callback} when the auth service does not complete the sign-in`, () => {
  configureNextSignIn()
  const getServer = startRealModeServer()
  const { loggedWith, loggedAt } = recordSignInLines()

  test.each([
    [statusCodes.notFound, 'sign-in-unknown'],
    [statusCodes.unprocessableEntity, 'sign-in-refused']
  ])(
    'Should start the sign-in again, clear the binding cookie, set no session cookie and log the refusal at warn on a %i %s',
    async (status, code) => {
      answerCompletionRecordingRequests(...refusal(status, code))

      const { statusCode, headers } = await getServer().inject({
        method: 'GET',
        url: `${nextSignInPaths.callback}?${callbackQuery}`,
        headers: withBinding
      })

      expect({
        statusCode,
        location: headers.location,
        binding: setCookieNamed(headers, nextSignInCookies.binding),
        session: setCookieNamed(headers, nextSignInCookies.session),
        warned: loggedAt('warn')
      }).toEqual({
        statusCode: statusCodes.redirectFound,
        location: signInAgainUrl,
        binding: clearedBinding,
        session: null,
        warned: [
          reasonLine({
            level: 'warn',
            message: 'Auth service refused the sign-in, starting it again',
            path: nextSignInPaths.callback,
            reason: code
          })
        ]
      })
    }
  )

  test('Should answer 403 with the access refused page, whose button asks IDM for its organisation picker again, and log the refusal at warn, on access-refused', async () => {
    answerCompletionRecordingRequests(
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
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      warned: loggedAt('warn')
    }).toEqual({
      statusCode: statusCodes.forbidden,
      heading: sharedEn.accessRefused.title,
      body: sharedEn.accessRefused.body,
      button: {
        text: sharedEn.accessRefused.chooseAnotherOrganisation,
        href: `${signInAgainUrl}?forceReselection=true`
      },
      session: null,
      binding: clearedBinding,
      warned: [
        reasonLine({
          level: 'warn',
          message: 'No approved role at the organisation chosen',
          path: nextSignInPaths.callback,
          reason: 'access-refused'
        })
      ]
    })
  })

  test('Should answer 401 with the unable-to-sign-in page, and log the refusal at warn, on sign-in-inconsistent', async () => {
    answerCompletionRecordingRequests(
      ...refusal(statusCodes.unprocessableEntity, 'sign-in-inconsistent')
    )

    const { statusCode, payload, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })

    expect({
      statusCode,
      page: unableToSignInPageOf(payload),
      session: setCookieNamed(headers, nextSignInCookies.session),
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      warned: loggedAt('warn')
    }).toEqual({
      statusCode: statusCodes.unauthorized,
      page: unableToSignInPage,
      session: null,
      binding: clearedBinding,
      warned: [
        reasonLine({
          level: 'warn',
          message: 'Sign-in token inconsistent, not signed in',
          path: nextSignInPaths.callback,
          reason: 'sign-in-inconsistent'
        })
      ]
    })
  })

  test('Should answer 500 with the unable-to-sign-in page linking to sign in again, clear the binding cookie and log the error when the auth service fails', async () => {
    answerCompletionRecordingRequests(statusCodes.internalServerError, {})

    const { statusCode, payload, headers } = await getServer().inject({
      method: 'GET',
      url: `${nextSignInPaths.callback}?${callbackQuery}`,
      headers: withBinding
    })

    expect({
      statusCode,
      page: unableToSignInPageOf(payload),
      binding: setCookieNamed(headers, nextSignInCookies.binding),
      logged: loggedWith(COMPLETE_SIGN_IN_FAILED)
    }).toEqual({
      statusCode: statusCodes.internalServerError,
      page: unableToSignInPage,
      binding: clearedBinding,
      logged: [
        failedLine({
          message: COMPLETE_SIGN_IN_FAILED,
          path: nextSignInPaths.callback,
          error: ecsError(authFailure('complete-sign-in'))
        })
      ]
    })
  })

  describe('when the auth service answers after its time limit', () => {
    setConfigForDescribe({
      'tradeImportsAuthApi.timeoutMs': AUTH_TIME_LIMIT_MS
    })

    test('Should answer 500 with the unable-to-sign-in page, clear the binding cookie and log the error', async () => {
      authApi()
        .post('/sign-ins/completions')
        .reply(
          replyAfter(AUTH_ANSWER_DELAY_MS, statusCodes.created, {
            sealedSessionValue: 'session-1',
            returnPath: '/',
            sessionAbsoluteExpiresAt: eightHoursOn
          })
        )

      const { statusCode, payload, headers } = await getServer().inject({
        method: 'GET',
        url: `${nextSignInPaths.callback}?${callbackQuery}`,
        headers: withBinding
      })

      expect({
        statusCode,
        page: unableToSignInPageOf(payload),
        binding: setCookieNamed(headers, nextSignInCookies.binding),
        logged: loggedWith(COMPLETE_SIGN_IN_FAILED)
      }).toEqual({
        statusCode: statusCodes.internalServerError,
        page: unableToSignInPage,
        binding: clearedBinding,
        logged: [
          failedLine({
            message: COMPLETE_SIGN_IN_FAILED,
            path: nextSignInPaths.callback,
            error: TIMED_OUT_CALL_ERROR
          })
        ]
      })
    })
  })
})
