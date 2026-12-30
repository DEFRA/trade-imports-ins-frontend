import * as cheerio from 'cheerio'
import { beforeEach, describe, expect, test } from 'vitest'

import { replyAfter } from '../../auth/reply-after.test-support.js'
import { config } from '../../config/config.js'
import { statusCodes } from '../common/constants/status-codes.js'
import {
  ecsLine,
  recordCdpCheckedLines
} from '../common/test-helpers/ecs-log-lines.js'
import {
  configureIdmStub,
  configureNextSignIn,
  idmStubSettings,
  nextSignInSettings
} from '../common/test-helpers/next-sign-in-settings.js'
import {
  idmStubAdminApi,
  runInRealMode
} from '../common/test-helpers/real-mode.js'
import { textOf, textsOf } from '../common/test-helpers/rendered-text.js'
import {
  restoreConfigAfterEach,
  setConfigForDescribe
} from '../common/test-helpers/test-config.js'
import { serveOidcDiscovery } from '../common/test-helpers/serve-oidc-discovery.js'
import {
  startRealModeServer,
  startTestServer,
  stopTestServer
} from '../common/test-helpers/test-server.js'
import { idmStubUsersPath } from './idm-stub-users.js'

const serviceId = 'b6f7b9be-4b3e-4b1a-9c3a-111111111111'
const insPublicBaseUrl = nextSignInSettings['insPublic.baseUrl']

const relationship = (relationshipId, organisationName, status) => ({
  relationshipId,
  organisationId: `org-${relationshipId}`,
  organisationName,
  roles: [{ serviceId, roleName: 'Notifier', status }]
})

const luke = {
  sub: 'sub-luke',
  email: 'luke.skywalker@example.com',
  firstName: 'Luke',
  lastName: 'Skywalker',
  relationships: [
    relationship('rel-rebels', 'Rebels', 3),
    relationship('rel-empire', 'Empire', 2)
  ]
}

const answerAccounts = (status, body) =>
  idmStubAdminApi()
    .matchHeader('api-key', idmStubSettings['idmStub.adminApiKey'])
    .get('/admin/accounts')
    .reply(status, body)

const rowsOf = (payload) => {
  const $ = cheerio.load(payload)
  return $('[data-testid="idm-stub-users"] tbody tr')
    .map((_, row) => ({
      cells: textsOf($, $(row).find('td').slice(0, 3)),
      roles: textsOf($, $(row).find('td').eq(3).find('li')),
      signInLinkText: textOf($, $(row).find('a')),
      signInUrl: $(row).find('a').attr('href')
    }))
    .get()
}

const captionOf = (payload) => {
  const $ = cheerio.load(payload)
  return textOf($, '[data-testid="idm-stub-users"] caption')
}

describe(`#idmStubUsersRoutes GET ${idmStubUsersPath}`, () => {
  configureNextSignIn()
  configureIdmStub()
  const getServer = startRealModeServer()

  test("Should list a row per user and organisation, with each role's status, linking to sign in at that organisation, asking the Admin API with its key", async () => {
    answerAccounts(statusCodes.ok, [luke])

    const { statusCode, payload } = await getServer().inject({
      method: 'GET',
      url: idmStubUsersPath
    })

    expect({
      statusCode,
      caption: captionOf(payload),
      rows: rowsOf(payload)
    }).toEqual({
      statusCode: statusCodes.ok,
      caption: 'Choose who to sign in as',
      rows: [
        {
          cells: ['Luke Skywalker', luke.email, 'Rebels'],
          roles: ['Notifier, Complete (approved)'],
          signInLinkText: 'Sign in as Luke Skywalker at Rebels',
          signInUrl: `${insPublicBaseUrl}/auth/next/sign-in?relationshipId=rel-rebels`
        },
        {
          cells: ['Luke Skywalker', luke.email, 'Empire'],
          roles: ['Notifier, Pending'],
          signInLinkText: 'Sign in as Luke Skywalker at Empire',
          signInUrl: `${insPublicBaseUrl}/auth/next/sign-in?relationshipId=rel-empire`
        }
      ]
    })
  })

  test('Should show a name, organisation or role holding markup as text, never as markup', async () => {
    answerAccounts(statusCodes.ok, [
      {
        ...luke,
        firstName: '<b>Han</b>',
        lastName: 'Solo',
        relationships: [
          {
            ...relationship('rel-smugglers', 'Smugglers & <i>Co</i>', 3),
            roles: [
              { serviceId, roleName: '<script>Pilot</script>', status: 3 }
            ]
          }
        ]
      }
    ])

    const { payload } = await getServer().inject({
      method: 'GET',
      url: idmStubUsersPath
    })

    const $ = cheerio.load(payload)
    expect({
      rows: rowsOf(payload).map(({ cells, roles, signInLinkText }) => ({
        cells,
        roles,
        signInLinkText
      })),
      markupElements: $(
        '[data-testid="idm-stub-users"] tbody b, [data-testid="idm-stub-users"] tbody i, [data-testid="idm-stub-users"] tbody script'
      ).length
    }).toEqual({
      rows: [
        {
          cells: ['<b>Han</b> Solo', luke.email, 'Smugglers & <i>Co</i>'],
          roles: ['<script>Pilot</script>, Complete (approved)'],
          signInLinkText: 'Sign in as <b>Han</b> Solo at Smugglers & <i>Co</i>'
        }
      ],
      markupElements: 0
    })
  })

  test('Should list each role at an organisation on its own, naming a status IDM does not list by its number', async () => {
    answerAccounts(statusCodes.ok, [
      {
        ...luke,
        relationships: [
          {
            ...relationship('rel-jedi', 'Jedi', 3),
            roles: [
              { serviceId, roleName: 'Notifier', status: 3 },
              { serviceId, roleName: 'Inspector', status: 9 }
            ]
          }
        ]
      }
    ])

    const { payload } = await getServer().inject({
      method: 'GET',
      url: idmStubUsersPath
    })

    expect(rowsOf(payload).map(({ roles }) => roles)).toEqual([
      ['Notifier, Complete (approved)', 'Inspector, status 9']
    ])
  })

  test('Should list no rows, and say so, when no user has an organisation', async () => {
    answerAccounts(statusCodes.ok, [{ ...luke, relationships: [] }])

    const { payload } = await getServer().inject({
      method: 'GET',
      url: idmStubUsersPath
    })

    expect({
      rows: rowsOf(payload),
      saysSo: payload.includes(
        'The IDM stub has no users with an organisation.'
      )
    }).toEqual({ rows: [], saysSo: true })
  })

  test("Should answer 500 when the stub's Admin API refuses", async () => {
    answerAccounts(statusCodes.unauthorized, { error: 'unauthorized' })

    const { statusCode } = await getServer().inject({
      method: 'GET',
      url: idmStubUsersPath
    })

    expect(statusCode).toBe(statusCodes.internalServerError)
  })

  describe("when the stub's Admin API answers after its time limit", () => {
    setConfigForDescribe({ 'idmStub.adminTimeoutMs': 50 })

    test('Should answer 500', async () => {
      idmStubAdminApi()
        .get('/admin/accounts')
        .reply(replyAfter(500, statusCodes.ok, [luke]))

      const { statusCode } = await getServer().inject({
        method: 'GET',
        url: idmStubUsersPath
      })

      expect(statusCode).toBe(statusCodes.internalServerError)
    })
  })
})

describe('#idmStubUsersRoutes with no IDM stub Admin API set', () => {
  configureNextSignIn()
  const getServer = startRealModeServer()

  test(`Should answer ${idmStubUsersPath} with 404`, async () => {
    const { statusCode } = await getServer().inject({
      method: 'GET',
      url: idmStubUsersPath
    })

    expect(statusCode).toBe(statusCodes.notFound)
  })
})

describe('#idmStubUsersRoutes with the sign-in under /auth/next off', () => {
  configureIdmStub()
  const getServer = startRealModeServer()

  test(`Should answer ${idmStubUsersPath} with 404`, async () => {
    const { statusCode } = await getServer().inject({
      method: 'GET',
      url: idmStubUsersPath
    })

    expect(statusCode).toBe(statusCodes.notFound)
  })
})

describe('#idmStubUsersRoutes by CDP environment', () => {
  configureNextSignIn()
  configureIdmStub()
  runInRealMode()
  restoreConfigAfterEach(['cdpEnvironment'])

  beforeEach(() => {
    serveOidcDiscovery()
  })

  test.each(['ext-test', 'prod'])(
    'Should refuse to start in %s, which uses real IDM',
    async (environment) => {
      config.set('cdpEnvironment', environment)

      await expect(startTestServer()).rejects.toThrow(
        `IDM_STUB_ADMIN_URL is set in ${environment}, which signs in through real IDM`
      )
    }
  )

  test.each(['local', 'dev', 'test', 'perf-test'])(
    'Should start in %s, serving the stub users page',
    async (environment) => {
      config.set('cdpEnvironment', environment)

      const server = await startTestServer()
      await stopTestServer(server)

      expect(server.match('GET', idmStubUsersPath)).not.toBeNull()
    }
  )
})

describe.each([
  [
    'no IDM stub Admin API set',
    configureNextSignIn,
    'No IDM stub Admin API URL set, stub users page not served'
  ],
  [
    'the sign-in under /auth/next off',
    configureIdmStub,
    'Sign-in under /auth/next is off, stub users page not served'
  ]
])('#idmStubUsersRoutes start with %s', (_name, configure, message) => {
  configure()
  runInRealMode()
  const { linesWithMessage } = recordCdpCheckedLines()

  beforeEach(() => {
    serveOidcDiscovery()
  })

  test('Should log once at start that the stub users page is not served', async () => {
    const server = await startTestServer()
    await stopTestServer(server)

    expect(linesWithMessage(message)).toEqual([
      ecsLine({ level: 'info', message })
    ])
  })
})
