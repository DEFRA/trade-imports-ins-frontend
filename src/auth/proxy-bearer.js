import Boom from '@hapi/boom'
import Jwt from '@hapi/jwt'

import { config } from '../config/config.js'
import { verifyToken } from './verify-token.js'
import { getPermissions } from './get-permissions.js'
import { serviceSignInProvider } from './identity-providers.js'

export const PROXY_BEARER_SCHEME = 'proxy-bearer'

const SIGN_IN_PATH = '/auth/sign-in'
const BEARER_PREFIX = 'Bearer '
const MS_PER_SECOND = 1000
const MAX_CACHED_TOKENS = 1000
const READ_METHODS = new Set(['get', 'head'])
const FORBIDDEN = 403

const verifiedTokens = new Map()

function cachedCredentialsFor(token) {
  const entry = verifiedTokens.get(token)
  if (!entry) {
    return undefined
  }
  if (entry.expiresAtMs <= Date.now()) {
    verifiedTokens.delete(token)
    return undefined
  }
  return entry.credentials
}

function cacheCredentials(token, credentials, expSeconds) {
  if (verifiedTokens.size >= MAX_CACHED_TOKENS) {
    verifiedTokens.clear()
  }
  verifiedTokens.set(token, {
    credentials,
    expiresAtMs: expSeconds * MS_PER_SECOND
  })
}

/**
 * Empties the cache of verified Bearer tokens.
 */
export function clearVerifiedTokens() {
  verifiedTokens.clear()
}

function bearerTokenOf(request) {
  const header = request.headers.authorization
  return header?.startsWith(BEARER_PREFIX)
    ? header.slice(BEARER_PREFIX.length)
    : undefined
}

function hasExpectedAudience(payload) {
  const expectedAudience = config.get('auth.proxy.expectedAudience')
  if (!expectedAudience) {
    return true
  }
  const audiences = [payload.aud].flat()
  return audiences.includes(expectedAudience)
}

/**
 * Verifies a Defra ID access token and builds the same credentials the
 * service's own sign-in keeps in its session: the token's claims, crn, name,
 * organisationId, role, scope and the token itself.
 *
 * @param {string} token - the Defra ID access token
 * @returns {Promise<object>} the credentials
 */
export async function credentialsForToken(token) {
  const cached = cachedCredentialsFor(token)
  if (cached) {
    return cached
  }

  await verifyToken(token, serviceSignInProvider)
  const payload = Jwt.token.decode(token).decoded.payload

  if (!hasExpectedAudience(payload)) {
    throw Boom.unauthorized('Bearer token audience not accepted')
  }

  const profile = {
    ...payload,
    crn: payload.contactId,
    name: `${payload.firstName} ${payload.lastName}`,
    organisationId: payload.currentRelationshipId
  }
  if (!profile.organisationId) {
    throw Boom.forbidden('Bearer token has no currentRelationshipId')
  }

  const { role, scope } = await getPermissions(
    profile.crn,
    profile.organisationId,
    token
  )
  const credentials = {
    isAuthenticated: true,
    ...profile,
    role,
    scope,
    token
  }
  cacheCredentials(token, credentials, payload.exp)
  return credentials
}

function isForbidden(err) {
  return Boom.isBoom(err) && err.output.statusCode === FORBIDDEN
}

function claimsOrEmpty(token) {
  try {
    return Jwt.token.decode(token).decoded.payload
  } catch {
    return {}
  }
}

function signInRedirect(request, h) {
  const returnPath = `${request.url.pathname}${request.url.search}`
  return h
    .redirect(`${SIGN_IN_PATH}?redirect=${encodeURIComponent(returnPath)}`)
    .takeover()
}

/**
 * The auth scheme for proxy mode: a request is authenticated by the Defra ID
 * access token the routing proxy forwards as a Bearer token. A read with no
 * token is sent to the routing proxy's sign-in; any other request with no
 * token, and any request whose token fails verification, is refused.
 *
 * @returns {{ authenticate: Function }} the scheme implementation
 */
export function proxyBearerScheme() {
  return {
    async authenticate(request, h) {
      const token = bearerTokenOf(request)
      const isRead = READ_METHODS.has(request.method)

      if (!token) {
        request.logger?.info(
          { path: request.path },
          'No Bearer token from the routing proxy'
        )
        return isRead
          ? signInRedirect(request, h)
          : h.unauthenticated(Boom.unauthorized(null, 'Bearer'))
      }

      try {
        const credentials = await credentialsForToken(token)
        return h.authenticated({ credentials })
      } catch (err) {
        const claims = claimsOrEmpty(token)
        request.logger?.warn(
          {
            err,
            crn: claims.contactId,
            organisationId: claims.currentRelationshipId
          },
          'Bearer token from the routing proxy refused'
        )
        return h.unauthenticated(
          isForbidden(err) ? err : Boom.unauthorized(null, 'Bearer')
        )
      }
    }
  }
}
