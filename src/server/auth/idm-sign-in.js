import Jwt from '@hapi/jwt'

import {
  hiddenIdmSignInProvider,
  providerSetting,
  providerSettingKey
} from '../../auth/identity-providers.js'
import { recordTokenExchange } from '../../auth/token-exchange-timer.js'
import { proxyWreckHttpsCallsTo } from '../../auth/wreck-agent.js'
import { verifyToken } from '../../auth/verify-token.js'
import { renderUnableToSignIn } from './controller.js'
import { getOidcConfigWithRetry } from '../../auth/get-oidc-config-with-retry.js'
import { IDM_STRATEGY, registerIdmStrategy } from './idm-strategy.js'
import {
  idmSignInPage,
  idmSignedInPage,
  idmSignedOutPage,
  unauthorisedPage
} from '../app/auth/page.js'
import { base, SURFACES } from '../app/shared/kit.js'
import { isErrorLogged } from '../common/helpers/logging/logged-error.js'
import { createLogger } from '../common/helpers/logging/logger.js'
import {
  tenantFields,
  userFields
} from '../common/helpers/logging/log-fields.js'

const logger = createLogger()

export const idmPaths = Object.freeze({
  signIn: '/auth/idm/sign-in',
  goToIdm: '/auth/idm/go-to-defra-id',
  callback: '/auth/callback',
  signedIn: '/auth/idm/signed-in',
  signedOut: '/auth/signed-out'
})

const signInSessionKey = 'idmSignIn'

const claimRows = (claims) =>
  Object.entries(claims).map(([name, value]) => ({
    key: { text: name },
    value: { text: typeof value === 'string' ? value : JSON.stringify(value) }
  }))

function describeSignIn({
  idTokenClaims,
  accessTokenClaims,
  expiresIn,
  scope,
  refreshTokenReturned
}) {
  return {
    idTokenClaims: claimRows(idTokenClaims),
    accessTokenClaims: accessTokenClaims && claimRows(accessTokenClaims),
    tokenResponse: [
      { key: { text: 'expires_in' }, value: { text: String(expiresIn) } },
      { key: { text: 'scope' }, value: { text: scope } },
      {
        key: { text: 'refresh token returned' },
        value: { text: refreshTokenReturned ? 'Yes' : 'No' }
      }
    ]
  }
}

const claimsOf = (token) => Jwt.token.decode(token).decoded.payload

const unverifiedClaimsOf = (token) => {
  try {
    return claimsOf(token)
  } catch (err) {
    logger.warn({ err }, 'IDM ID token could not be decoded')
    return {}
  }
}

const idmIdsOf = ({ contactId, correlationId }) => ({
  ...userFields({ userId: contactId }),
  ...tenantFields({ correlationId })
})

const decodedAccessTokenClaims = (accessToken, idToken) =>
  accessToken === idToken ? undefined : claimsOf(accessToken)

const idmErrorOf = (query) =>
  tenantFields({
    idmError: query.error,
    idmErrorDescription: query.error_description
  })

const refuseSignIn = (h, fields, message) => {
  logger.error(fields, message)
  return renderUnableToSignIn(h, { signInUrl: idmPaths.signIn })
}

const signInFailed = 'IDM sign-in failed'

const showSignIn = (_request, h) =>
  h.view('auth/idm-sign-in', {
    ...base('Sign in with Defra ID'),
    goToIdmUrl: idmPaths.goToIdm
  })

const goToSignedIn = (_request, h) => h.redirect(idmPaths.signedIn)

const completeSignIn = async (request, h) => {
  recordTokenExchange(request, hiddenIdmSignInProvider)

  if (!request.auth.isAuthenticated) {
    return refuseSignIn(
      h,
      { err: request.auth.error, ...idmErrorOf(request.query) },
      signInFailed
    )
  }

  const { token: accessToken, profile } = request.auth.credentials

  try {
    await verifyToken(profile.idToken, hiddenIdmSignInProvider)
  } catch (err) {
    return refuseSignIn(
      h,
      { err, ...idmIdsOf(unverifiedClaimsOf(profile.idToken)) },
      'IDM ID token refused'
    )
  }

  const idTokenClaims = claimsOf(profile.idToken)
  request.yar.set(signInSessionKey, {
    idTokenClaims,
    accessTokenClaims: decodedAccessTokenClaims(accessToken, profile.idToken),
    expiresIn: profile.expiresIn,
    scope: profile.scope,
    refreshTokenReturned: profile.refreshTokenReturned
  })
  logger.info(idmIdsOf(idTokenClaims), 'IDM sign-in completed')

  return h.redirect(idmPaths.signedIn)
}

const showSignedIn = (request, h) => {
  const signIn = request.yar.get(signInSessionKey)

  if (!signIn) {
    logger.info('No IDM sign-in in the session, starting one')
    return h.redirect(idmPaths.signIn)
  }

  return h.view('auth/idm-signed-in', {
    ...base('Signed in'),
    contentColumnClass: SURFACES.display,
    signIn: describeSignIn(signIn)
  })
}

const showSignedOut = (request, h) => {
  if (request.query.error) {
    return refuseSignIn(h, idmErrorOf(request.query), signInFailed)
  }

  return h.view('auth/idm-signed-out', base('Signed out'))
}

const routes = [
  {
    method: 'GET',
    path: idmPaths.signIn,
    options: { auth: false, app: { page: idmSignInPage } },
    handler: showSignIn
  },
  {
    method: 'GET',
    path: idmPaths.goToIdm,
    options: { auth: IDM_STRATEGY },
    handler: goToSignedIn
  },
  {
    method: 'GET',
    path: idmPaths.callback,
    options: {
      auth: { strategy: IDM_STRATEGY, mode: 'try' },
      app: { page: unauthorisedPage }
    },
    handler: completeSignIn
  },
  {
    method: 'GET',
    path: idmPaths.signedIn,
    options: { auth: false, app: { page: idmSignedInPage } },
    handler: showSignedIn
  },
  {
    method: 'GET',
    path: idmPaths.signedOut,
    options: { auth: false, app: { page: idmSignedOutPage } },
    handler: showSignedOut
  }
]

const missingIdmClientSettings = () =>
  ['clientId', 'clientSecret', 'serviceId']
    .filter((setting) => !providerSetting(hiddenIdmSignInProvider, setting))
    .map((setting) => providerSettingKey(hiddenIdmSignInProvider, setting))

const sendIdmCallsThroughProxy = (idmUrls) => {
  const hostnames = [...new Set(idmUrls.map((url) => new URL(url).hostname))]
  proxyWreckHttpsCallsTo(hostnames, logger)
}

const discoverIdm = (discoveryUrl) =>
  getOidcConfigWithRetry(logger, hiddenIdmSignInProvider).catch((err) => {
    logger.error(
      isErrorLogged(err)
        ? { url: { full: discoveryUrl } }
        : { err, url: { full: discoveryUrl } },
      'IDM discovery failed, IDM sign-in not served'
    )
    return null
  })

export const idmSignInRoutes = {
  plugin: {
    name: 'idm-sign-in-routes',
    async register(server) {
      const discoveryUrl = providerSetting(
        hiddenIdmSignInProvider,
        'oidcDiscoveryUrl'
      )
      if (!discoveryUrl) {
        logger.info('No IDM discovery URL set, IDM sign-in not served')
        return
      }

      const missingSettings = missingIdmClientSettings()
      if (missingSettings.length > 0) {
        logger.warn(
          tenantFields({ missingSettings }),
          'IDM client settings missing, IDM sign-in not served'
        )
        return
      }

      sendIdmCallsThroughProxy([discoveryUrl])
      const oidcConfig = await discoverIdm(discoveryUrl)
      if (!oidcConfig) {
        return
      }
      sendIdmCallsThroughProxy([
        discoveryUrl,
        oidcConfig.token_endpoint,
        oidcConfig.jwks_uri
      ])

      registerIdmStrategy(server, oidcConfig)
      server.route(routes)
    }
  }
}
