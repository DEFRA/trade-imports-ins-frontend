import { logInThroughGovernmentGateway } from './government-gateway-login.test-support.js'
import {
  stubCitizen,
  stubCitizenWithSeveralRoles,
  stubEmployee,
  stubEmployeeOfTwoOrganisations,
  stubEmployeeWithSeveralRoles,
  stubServiceId
} from './stub-accounts.test-support.js'
import { logInToStub } from './stub-login.test-support.js'

const stubIdm = () => ({
  name: 'stub',
  discoveryUrl:
    'http://localhost:3200/b2c_1a_signupsignin/.well-known/openid-configuration',
  policy: 'b2c_1a_signupsignin',
  clientId: 'ins-frontend-contract',
  clientSecret: 'ins-frontend-contract-secret',
  serviceId: stubServiceId,
  redirectUrl: 'http://localhost:3002/auth/callback',
  logIn: logInToStub,
  knownDifferences: {
    'access token is not a JWT': 'IDM questions Q5'
  },
  users: {
    employee: stubEmployee,
    citizen: stubCitizen,
    employeeWithSeveralRoles: stubEmployeeWithSeveralRoles,
    citizenWithSeveralRoles: stubCitizenWithSeveralRoles,
    employeeOfTwoOrganisations: stubEmployeeOfTwoOrganisations
  }
})

const cdpdevUser = (envPrefix, { relationship }) => ({
  setUp: async () => {},
  credentials: {
    userId: process.env[`${envPrefix}_GOVERNMENT_GATEWAY_USER_ID`],
    password: process.env[`${envPrefix}_GOVERNMENT_GATEWAY_PASSWORD`]
  },
  claims: { amr: 'scp' },
  relationships: [{ relationship }],
  roles: [{ roleName: 'Notifier' }]
})

const cdpdevIdm = () => ({
  name: 'cdpdev',
  discoveryUrl:
    'https://your-account.cpdev.cui.defra.gov.uk/idphub/b2c/b2c_1a_cui_cpdev_signupsignin/.well-known/openid-configuration',
  policy: 'b2c_1a_cui_cpdev_signupsignin',
  clientId: process.env.IDM_CLIENT_ID,
  clientSecret: process.env.IDM_CLIENT_SECRET,
  serviceId: process.env.IDM_SERVICE_ID,
  redirectUrl:
    'https://trade-imports-ins-frontend.dev.cdp-int.defra.cloud/auth/callback',
  logIn: logInThroughGovernmentGateway,
  users: {
    employee: cdpdevUser('IDM_EMPLOYEE', {
      relationship: 'Employee'
    }),
    citizen: cdpdevUser('IDM_CITIZEN', { relationship: 'Citizen' })
  }
})

const idms = { stub: stubIdm, cdpdev: cdpdevIdm }

/**
 * The IDM the contract suite signs in against, chosen by `IDM_UNDER_TEST`.
 *
 * @returns {object} the IDM's discovery URL, client, service, policy and login step, and its test users by kind, each with a set-up step and the claims, relationships and roles their tokens carry
 */
export const idmUnderTest = () => {
  const name = process.env.IDM_UNDER_TEST ?? 'stub'
  const idm = idms[name]
  if (!idm) {
    throw new Error(
      `IDM_UNDER_TEST is '${name}'. Supported values: ${Object.keys(idms).join(', ')}`
    )
  }
  return idm()
}

/**
 * Declares a group of tests that needs one kind of test user. The group runs
 * when the IDM under test has a user of that kind, and is skipped when it
 * does not, so tests written for a stub user run against another IDM once
 * that IDM has a user of the same kind.
 *
 * @param {object} idm - from `idmUnderTest()`
 * @param {string} kind - the kind of user, a key of `idm.users`
 * @param {string} title - who the user is, such as "an employee"
 * @param {(user: object|undefined) => void} tests - declares the group's tests for the user. Vitest calls it even when the group is skipped, with `user` undefined, so it reads `user` only inside hooks and tests
 */
export const describeForUser = (idm, kind, title, tests) => {
  const user = idm.users[kind]
  const skippedNote = user ? '' : ` (skipped: ${idm.name} has no ${kind} user)`
  describe.runIf(user)(
    `IDM sign-in against ${idm.name} for ${title}${skippedNote}`,
    () => tests(user)
  )
}

/**
 * Declares a test of behaviour that an IDM may differ on. Against an IDM
 * that lists the difference in `knownDifferences`, the test is expected to
 * fail, and fails the run if it passes, so a fix to that IDM shows up.
 * Against any other IDM it is an ordinary test.
 *
 * @param {object} idm - from `idmUnderTest()`
 * @param {string} difference - the behaviour the IDM may differ on, a key of `idm.knownDifferences`
 * @param {string} title - what the test proves
 * @param {() => Promise<void>} body - the test
 */
export const testUnlessKnownDifference = (idm, difference, title, body) => {
  const reference = idm.knownDifferences?.[difference]
  if (reference) {
    test.fails(`${title} (known difference: ${difference}, ${reference})`, body)
    return
  }
  test(title, body)
}
