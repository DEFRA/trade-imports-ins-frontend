import { claimsOf } from './idm-claims.test-support.js'
import {
  fetchOidcDiscoveryDocument,
  signIn,
  signInForTokens
} from './idm-sign-in.test-support.js'
import { idmUnderTest } from './idm-under-test.test-support.js'

const idm = idmUnderTest()
const user = idm.users.organisationUser

describe(`IDM sign-in against ${idm.name}`, () => {
  beforeAll(() => user.setUp())

  test('signing in redirects to the callback with a code and the state sent', async () => {
    const discoveryDocument = await fetchOidcDiscoveryDocument(idm)

    const { callbackUrl, state } = await signIn(idm, discoveryDocument, user)

    expect(callbackUrl.origin + callbackUrl.pathname).toBe(idm.redirectUrl)
    expect(callbackUrl.searchParams.get('state')).toBe(state)
    expect(callbackUrl.searchParams.get('code')).toEqual(expect.any(String))
  })

  test('exchanges the code for tokens whose id token names the signed-in user and the service', async () => {
    const { discoveryDocument, nonce, tokenResponse, tokens } =
      await signInForTokens(idm, user)

    expect(tokenResponse.status).toBe(200)
    expect(tokens).toMatchObject({
      token_type: 'Bearer',
      id_token: expect.any(String),
      access_token: expect.any(String),
      refresh_token: expect.any(String)
    })
    expect(claimsOf(tokens.id_token)).toMatchObject({
      iss: discoveryDocument.issuer,
      aud: idm.clientId,
      nonce,
      acr: idm.policy,
      serviceId: idm.serviceId,
      sub: expect.any(String),
      contactId: expect.any(String),
      email: expect.any(String),
      ...user.claims
    })
  })
})
