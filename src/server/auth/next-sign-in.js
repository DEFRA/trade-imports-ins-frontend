import Joi from 'joi'

import { getSafeRedirect } from '../../auth/get-safe-redirect.js'
import { config } from '../../config/config.js'
import { unauthorisedPage } from '../app/auth/page.js'
import { RefusedCallError } from '../app/services/http/dependency-error.js'
import {
  beginSignIn,
  completeSignIn
} from '../app/services/session-service/client.js'
import { base, sharedCopy } from '../app/shared/kit.js'
import { statusCodes } from '../common/constants/status-codes.js'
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

const dashboardPath = '/'

export const honouredReturnPath = (returnPath) => {
  const safeReturnPath = getSafeRedirect(returnPath)
  const isAuthPath =
    safeReturnPath === '/auth' || safeReturnPath.startsWith('/auth/')
  return isAuthPath ? dashboardPath : safeReturnPath
}

const insPublicUrl = (path) =>
  `${config.get('insPublic.baseUrl').replace(/\/$/, '')}${path}`

const signInAgainUrl = () => insPublicUrl(nextSignInPaths.signIn)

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
    logger.info('Sign-in return path refused, returning to the dashboard')
  }

  try {
    const { authorizeUrl, bindingValue } = await beginSignIn({
      returnPath,
      ...(relationshipId && { relationshipId }),
      ...(forceReselection && { forceReselection })
    })
    return h
      .redirect(authorizeUrl)
      .state(nextSignInCookies.binding, bindingValue)
  } catch (err) {
    logger.error({ err }, 'Session service did not begin a sign-in')
    return renderUnableToSignIn(h, { signInUrl: signInAgainUrl() }).code(
      statusCodes.internalServerError
    )
  }
}

const startSignInAgain = (h, refusalCode) => {
  logger.info(
    { event: { reason: refusalCode } },
    'Sign-in not completed, starting it again'
  )
  return h.redirect(signInAgainUrl()).unstate(nextSignInCookies.binding)
}

const showAccessRefused = (h) => {
  logger.info(
    { event: { reason: 'access-refused' } },
    'No approved role at the organisation chosen'
  )
  return h
    .view('auth/access-refused', {
      ...base(sharedCopy.accessRefused.title),
      chooseAnotherOrganisationUrl: `${signInAgainUrl()}?forceReselection=true`
    })
    .code(statusCodes.forbidden)
    .unstate(nextSignInCookies.binding)
}

const showUnableToSignIn = (h, statusCode) =>
  renderUnableToSignIn(h, { signInUrl: signInAgainUrl() })
    .code(statusCode)
    .unstate(nextSignInCookies.binding)

const answerRefusedCompletion = (err, h) => {
  const refusalCode = refusalCodeOf(err)
  switch (refusalCode) {
    case 'sign-in-unknown':
    case 'sign-in-refused':
      return startSignInAgain(h, refusalCode)
    case 'access-refused':
      return showAccessRefused(h)
    case 'sign-in-inconsistent':
      logger.info(
        { event: { reason: refusalCode } },
        'Sign-in token inconsistent, not signed in'
      )
      return showUnableToSignIn(h, statusCodes.unauthorized)
    default:
      logger.error({ err }, 'Session service did not complete a sign-in')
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
    return startSignInAgain(h, 'no-state')
  }

  try {
    const { sealedSessionValue, returnPath } = await completeSignIn({
      state,
      code,
      error,
      errorDescription,
      bindingValue: request.state[nextSignInCookies.binding]
    })
    return h
      .redirect(insPublicUrl(honouredReturnPath(returnPath)))
      .state(nextSignInCookies.session, sealedSessionValue)
      .unstate(nextSignInCookies.binding)
  } catch (err) {
    return answerRefusedCompletion(err, h)
  }
}

const hostCookie = (ttl) => ({
  ttl,
  isSecure: true,
  isHttpOnly: true,
  isSameSite: 'Lax',
  path: '/',
  encoding: 'none',
  clearInvalid: true,
  ignoreErrors: true
})

const MS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60
const SIGN_IN_ROUND_TRIP_MINUTES = 10
const SESSION_HOURS = 8
const RETURN_PATH_MAX_LENGTH = 2048
const RELATIONSHIP_ID_MAX_LENGTH = 64

const minutesInMs = (minutes) => minutes * SECONDS_PER_MINUTE * MS_PER_SECOND

const routes = [
  {
    method: 'GET',
    path: nextSignInPaths.signIn,
    options: {
      auth: false,
      validate: {
        query: Joi.object({
          returnPath: Joi.string().max(RETURN_PATH_MAX_LENGTH),
          relationshipId: Joi.string().max(RELATIONSHIP_ID_MAX_LENGTH),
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
      app: { page: unauthorisedPage }
    },
    handler: completeSignInFor
  }
]

export const nextSignInRoutes = {
  plugin: {
    name: 'next-sign-in-routes',
    register(server) {
      if (
        !config.get('sessionServiceApi.baseUrl') ||
        !config.get('insPublic.baseUrl')
      ) {
        logger.info(
          'No session service or INS public base URL set, sign-in under /auth/next not served'
        )
        return
      }

      server.state(
        nextSignInCookies.binding,
        hostCookie(minutesInMs(SIGN_IN_ROUND_TRIP_MINUTES))
      )
      server.state(
        nextSignInCookies.session,
        hostCookie(minutesInMs(SESSION_HOURS * MINUTES_PER_HOUR))
      )
      server.route(routes)
    }
  }
}
