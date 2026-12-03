import { createHash, randomBytes, randomUUID } from 'node:crypto'

import { openBrowserSession } from './browser-session.test-support.js'
import { claimsOf } from './idm-claims.test-support.js'
import { addressOf, textOf } from './html-page.test-support.js'

const authorizeUrl = (
  idm,
  discoveryDocument,
  { state, nonce, codeVerifier, relationshipId }
) => {
  const url = new URL(discoveryDocument.authorization_endpoint)
  if (relationshipId) {
    url.searchParams.set('relationshipId', relationshipId)
  }
  url.searchParams.set('client_id', idm.clientId)
  url.searchParams.set('redirect_uri', idm.redirectUrl)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('response_mode', 'query')
  url.searchParams.set('scope', `openid offline_access ${idm.clientId}`)
  url.searchParams.set('p', idm.policy)
  url.searchParams.set('serviceId', idm.serviceId)
  url.searchParams.set('state', state)
  url.searchParams.set('nonce', nonce)
  url.searchParams.set(
    'code_challenge',
    createHash('sha256').update(codeVerifier).digest('base64url')
  )
  url.searchParams.set('code_challenge_method', 'S256')
  return url
}

const callbackUrlOf = (landing) => {
  if (!landing.callbackUrl) {
    const { page } = landing
    throw new Error(
      `Sign-in ended at ${addressOf(page.url)} (${page.status}) instead of the callback: ${textOf(page.html).slice(0, 300)}`
    )
  }
  const error = landing.callbackUrl.searchParams.get('error')
  if (error) {
    throw new Error(
      `IDM returned an error to the callback: ${error}: ${landing.callbackUrl.searchParams.get('error_description')}`
    )
  }
  return landing.callbackUrl
}

/**
 * Fetches the IDM's OIDC discovery document.
 *
 * @param {object} idm - from `idmUnderTest()`
 * @returns {Promise<object>} the discovery document
 */
export const fetchOidcDiscoveryDocument = async (idm) => {
  const response = await fetch(idm.discoveryUrl)
  if (response.status !== 200) {
    throw new Error(
      `IDM discovery document at ${idm.discoveryUrl} answered ${response.status}`
    )
  }
  return response.json()
}

/**
 * Signs a test user in, the way a browser would, and returns the callback
 * IDM redirects to.
 *
 * @param {object} idm - from `idmUnderTest()`
 * @param {object} discoveryDocument - from `fetchOidcDiscoveryDocument(idm)`
 * @param {{ credentials: object }} user - one of the IDM's test users
 * @param {{ relationshipId?: string }} [options] - `relationshipId` asks IDM for that one relationship
 * @returns {Promise<{ callbackUrl: URL, state: string, nonce: string, codeVerifier: string }>} the callback, the values sent to be echoed back and the PKCE verifier
 */
export const signIn = async (
  idm,
  discoveryDocument,
  user,
  { relationshipId } = {}
) => {
  const browser = openBrowserSession(idm)
  const state = randomUUID()
  const nonce = randomUUID()
  const codeVerifier = randomBytes(32).toString('base64url')

  const authorizeLanding = await browser.visit(
    authorizeUrl(idm, discoveryDocument, {
      state,
      nonce,
      codeVerifier,
      relationshipId
    })
  )
  const loginLanding = await idm.logIn(
    browser,
    authorizeLanding,
    user.credentials
  )

  return {
    callbackUrl: callbackUrlOf(loginLanding),
    state,
    nonce,
    codeVerifier
  }
}

/**
 * Exchanges an authorization code at the token endpoint.
 *
 * @param {object} idm - from `idmUnderTest()`
 * @param {object} discoveryDocument - from `fetchOidcDiscoveryDocument(idm)`
 * @param {{ code: string, codeVerifier: string }} signedIn - the code from the sign-in callback and its PKCE verifier
 * @returns {Promise<Response>} the token endpoint's response
 */
export const exchangeCode = (idm, discoveryDocument, { code, codeVerifier }) =>
  fetch(discoveryDocument.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: idm.clientId,
      client_secret: idm.clientSecret,
      code,
      code_verifier: codeVerifier,
      redirect_uri: idm.redirectUrl
    }).toString()
  })

/**
 * Signs a test user in and exchanges the code for tokens.
 *
 * @param {object} idm - from `idmUnderTest()`
 * @param {{ credentials: object }} user - one of the IDM's test users
 * @param {{ relationshipId?: string }} [options] - `relationshipId` asks IDM for that one relationship
 * @returns {Promise<{ discoveryDocument: object, nonce: string, tokenResponse: Response, tokens: object }>} the discovery document, the nonce sent, the token endpoint's response and its body
 */
export const signInForTokens = async (idm, user, options) => {
  const discoveryDocument = await fetchOidcDiscoveryDocument(idm)
  const { callbackUrl, nonce, codeVerifier } = await signIn(
    idm,
    discoveryDocument,
    user,
    options
  )
  const tokenResponse = await exchangeCode(idm, discoveryDocument, {
    code: callbackUrl.searchParams.get('code'),
    codeVerifier
  })
  return {
    discoveryDocument,
    nonce,
    tokenResponse,
    tokens: await tokenResponse.json()
  }
}

/**
 * Sets a test user up, signs them in and reads the claims of the id token
 * they are issued.
 *
 * @param {object} idm - from `idmUnderTest()`
 * @param {{ setUp: Function, credentials: object }} user - one of the IDM's test users
 * @param {{ relationshipId?: string }} [options] - `relationshipId` asks IDM for that one relationship
 * @returns {Promise<object>} the id token's claims
 */
export const signInForIdTokenClaims = async (idm, user, options) => {
  await user.setUp()
  const { tokens } = await signInForTokens(idm, user, options)
  return claimsOf(tokens.id_token)
}
