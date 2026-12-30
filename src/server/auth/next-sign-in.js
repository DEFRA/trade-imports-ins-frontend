import Joi from 'joi'

import { getSafeRedirect } from '../../auth/get-safe-redirect.js'
import { config } from '../../config/config.js'
import { unauthorisedPage } from '../app/auth/page.js'
import { RefusedCallError } from '../app/services/http/dependency-error.js'
import { beginSignIn, completeSignIn } from '../app/services/auth/client.js'
import { base, sharedCopy } from '../app/shared/kit.js'
import { statusCodes } from '../common/constants/status-codes.js'
import { eventFields } from '../common/helpers/logging/log-fields.js'
import { createLogger } from '../common/helpers/logging/logger.js'
import { renderUnableToSignIn } from './controller.js'

const logger = createLogger()

export const nextSignInPaths = Object.freeze({
  signIn: '/auth/next/sign-in',
  callback: '/auth/next/callback'
})

export const nextSignInCookies = Object.freeze({
  binding: '__Host-ins-signin-binding',
  session: '__Host-ins-session'
})

export const honouredReturnPath = (returnPath) => {
  const dashboardPath = '/'
  const safeReturnPath = getSafeRedirect(returnPath)
  const isAuthPath =
    safeReturnPath === '/auth' || safeReturnPath.startsWith('/auth/')
  return isAuthPath ? dashboardPath : safeReturnPath
}

const insPublicUrl = (path) =>
  `${config.get('insPublic.baseUrl').replace(/\/$/, '')}${path}`

/**
 * The sign-in under /auth/next on INS's public base URL, with the query given.
 *
 * @param {{ relationshipId?: string, forceReselection?: boolean }} [query] - the organisation IDM pre-selects, and whether IDM shows its organisation picker again
 * @returns {string} the absolute sign-in URL
 */
export const signInUrl = (query = {}) => {
  const search = new URLSearchParams(query).toString()
  return insPublicUrl(
    search ? `${nextSignInPaths.signIn}?${search}` : nextSignInPaths.signIn
  )
}

/**
 * Whether the sign-in under /auth/next is served: both the auth service's URL
 * and INS's public base URL are set.
 *
 * @returns {boolean} true when both settings are set
 */
export const isNextSignInOn = () =>
  Boolean(
    config.get('tradeImportsAuthApi.baseUrl') && config.get('insPublic.baseUrl')
  )

const refusalCodeOf = (err) =>
  err instanceof RefusedCallError ? err.body?.code : undefined

const beginSignInFor = async (request, h) => {
  const {
    returnPath: askedReturnPath,
    relationshipId,
    forceReselection
  } = request.query
  const returnPath = honouredReturnPath(askedReturnPath)
  if (askedReturnPath !== undefined && returnPath !== askedReturnPath) {
    request.logger.info(
      eventFields({ reason: 'return-path-refused' }),
      'Sign-in return path refused, returning to the dashboard'
    )
  }

  try {
    const { authorizeUrl, bindingValue, bindingExpiresAt } = await beginSignIn({
      returnPath,
      ...(relationshipId && { relationshipId }),
      ...(forceReselection && { forceReselection })
    })
    return h
      .redirect(authorizeUrl)
      .state(nextSignInCookies.binding, bindingValue, {
        ttl: msUntil(bindingExpiresAt)
      })
  } catch (err) {
    request.logger.error({ err }, 'Auth service did not begin a sign-in')
    return renderUnableToSignIn(h, { signInUrl: signInUrl() }).code(
      statusCodes.internalServerError
    )
  }
}

const startSignInAgain = (h) =>
  h.redirect(signInUrl()).unstate(nextSignInCookies.binding)

const restartUnusableCallback = (request, h, reason) => {
  request.logger.info(
    eventFields({ reason }),
    'Sign-in not completed, starting it again'
  )
  return startSignInAgain(h)
}

const restartRefusedSignIn = (request, h, refusalCode) => {
  request.logger.warn(
    eventFields({ reason: refusalCode }),
    'Auth service refused the sign-in, starting it again'
  )
  return startSignInAgain(h)
}

const showAccessRefused = (request, h) => {
  request.logger.warn(
    eventFields({ reason: 'access-refused' }),
    'No approved role at the organisation chosen'
  )
  return h
    .view('auth/access-refused', {
      ...base(sharedCopy.accessRefused.title),
      chooseAnotherOrganisationUrl: signInUrl({ forceReselection: true })
    })
    .code(statusCodes.forbidden)
    .unstate(nextSignInCookies.binding)
}

const showUnableToSignIn = (h, statusCode) =>
  renderUnableToSignIn(h, { signInUrl: signInUrl() })
    .code(statusCode)
    .unstate(nextSignInCookies.binding)

const answerCompletionError = (err, request, h) => {
  const refusalCode = refusalCodeOf(err)
  switch (refusalCode) {
    case 'sign-in-unknown':
    case 'sign-in-refused':
      return restartRefusedSignIn(request, h, refusalCode)
    case 'access-refused':
      return showAccessRefused(request, h)
    case 'sign-in-inconsistent':
      request.logger.warn(
        eventFields({ reason: refusalCode }),
        'Sign-in token inconsistent, not signed in'
      )
      return showUnableToSignIn(h, statusCodes.unauthorized)
    default:
      request.logger.error({ err }, 'Auth service did not complete a sign-in')
      return showUnableToSignIn(h, statusCodes.internalServerError)
  }
}

const completeSignInFor = async (request, h) => {
  const {
    state,
    code,
    error,
    error_description: errorDescription
  } = request.query
  if (!state) {
    return restartUnusableCallback(request, h, 'no-state')
  }

  try {
    const { sealedSessionValue, returnPath, sessionAbsoluteExpiresAt } =
      await completeSignIn({
        state,
        code,
        error,
        errorDescription,
        bindingValue: request.state[nextSignInCookies.binding]
      })
    return h
      .redirect(insPublicUrl(honouredReturnPath(returnPath)))
      .state(nextSignInCookies.session, sealedSessionValue, {
        ttl: msUntil(sessionAbsoluteExpiresAt)
      })
      .unstate(nextSignInCookies.binding)
  } catch (err) {
    return answerCompletionError(err, request, h)
  }
}

const hostCookie = {
  isSecure: true,
  isHttpOnly: true,
  isSameSite: 'Lax',
  path: '/',
  encoding: 'none',
  clearInvalid: true,
  ignoreErrors: true
}

const msUntil = (expiresAt) => {
  const ms = Date.parse(expiresAt) - Date.now()
  if (Number.isNaN(ms)) {
    throw new TypeError(
      `The auth service answered an expiry that is not a time: ${expiresAt}`
    )
  }
  return Math.max(ms, 0)
}

const RETURN_PATH_MAX_LENGTH = 2048
const RELATIONSHIP_ID_MAX_LENGTH = 64
const CALLBACK_STATE_MAX_LENGTH = 256
const CALLBACK_CODE_MAX_LENGTH = 4096
const CALLBACK_ERROR_MAX_LENGTH = 256
const CALLBACK_ERROR_DESCRIPTION_MAX_LENGTH = 1024

const routes = [
  {
    method: 'GET',
    path: nextSignInPaths.signIn,
    options: {
      auth: false,
      app: { page: unauthorisedPage },
      validate: {
        query: Joi.object({
          returnPath: Joi.string().max(RETURN_PATH_MAX_LENGTH),
          relationshipId: Joi.string()
            .max(RELATIONSHIP_ID_MAX_LENGTH)
            .pattern(/^[A-Za-z0-9-]+$/),
          forceReselection: Joi.boolean()
        })
      }
    },
    handler: beginSignInFor
  },
  {
    method: 'GET',
    path: nextSignInPaths.callback,
    options: {
      auth: false,
      app: { page: unauthorisedPage },
      validate: {
        query: Joi.object({
          state: Joi.string().max(CALLBACK_STATE_MAX_LENGTH),
          code: Joi.string().max(CALLBACK_CODE_MAX_LENGTH),
          error: Joi.string().max(CALLBACK_ERROR_MAX_LENGTH),
          error_description: Joi.string().max(
            CALLBACK_ERROR_DESCRIPTION_MAX_LENGTH
          )
        }).unknown(true),
        failAction: (request, h) =>
          restartUnusableCallback(request, h, 'malformed-callback').takeover()
      }
    },
    handler: completeSignInFor
  }
]

export const nextSignInRoutes = {
  plugin: {
    name: 'next-sign-in-routes',
    register(server) {
      if (!isNextSignInOn()) {
        logger.info(
          'No auth service or INS public base URL set, sign-in under /auth/next not served'
        )
        return
      }

      server.state(nextSignInCookies.binding, hostCookie)
      server.state(nextSignInCookies.session, hostCookie)
      server.route(routes)
    }
  }
}
