import { logInThroughGovernmentGateway } from './government-gateway-login.test-support.js'
import { logInToStub } from './stub-login.test-support.js'

const stubIdm = () => ({
  name: 'stub',
  discoveryUrl:
    'http://localhost:3200/b2c_1a_signupsignin/.well-known/openid-configuration',
  policy: 'b2c_1a_signupsignin',
  clientId: 'ins-frontend-contract',
  clientSecret: 'ins-frontend-contract-secret',
  serviceId: 'b6f7b9be-4b3e-4b1a-9c3a-111111111111',
  redirectUrl: 'http://localhost:3002/auth/callback',
  logIn: logInToStub('alice.standard@example.com'),
  expectedUserClaims: {
    sub: 'a1b2c3d4-0001-0001-0001-000000000001',
    contactId: 'a1b2c3d4-0001-0001-0001-aabbccdd0001',
    email: 'alice.standard@example.com',
    amr: 'scp'
  }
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
  logIn: logInThroughGovernmentGateway({
    userId: process.env.IDM_GOVERNMENT_GATEWAY_USER_ID,
    password: process.env.IDM_GOVERNMENT_GATEWAY_PASSWORD
  }),
  expectedUserClaims: { amr: 'scp' }
})

const idms = { stub: stubIdm, cdpdev: cdpdevIdm }

/**
 * The IDM the contract suite signs in against, chosen by `IDM_UNDER_TEST`.
 *
 * @returns {object} the IDM's discovery URL, client, service, policy, login step and the claims its test user's tokens carry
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
