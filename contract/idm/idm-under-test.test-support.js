import { logInThroughGovernmentGateway } from './government-gateway-login.test-support.js'
import {
  stubCitizen,
  stubOrganisationUser,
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
  users: { organisationUser: stubOrganisationUser, citizen: stubCitizen }
})

const cdpdevUser = (envPrefix, { relationship }) => ({
  setUp: async () => {},
  credentials: {
    userId: process.env[`${envPrefix}_GOVERNMENT_GATEWAY_USER_ID`],
    password: process.env[`${envPrefix}_GOVERNMENT_GATEWAY_PASSWORD`]
  },
  claims: { amr: 'scp' },
  relationships: [{ relationship }],
  roles: [{ roleName: 'Applicant' }]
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
    organisationUser: cdpdevUser('IDM_ORGANISATION', {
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
