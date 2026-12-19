import path from 'path'
import Bell from '@hapi/bell'
import hapi from '@hapi/hapi'
import Cookie from '@hapi/cookie'
import Scooter from '@hapi/scooter'

import { router } from './router.js'
import { authPlugin } from '../plugins/auth.js'
import { authRoutes } from './auth/index.js'
import { stubSignInRoutes } from './auth/stub-sign-in.js'
import { idmSignInRoutes } from './auth/idm-sign-in.js'
import { idmStubUsersRoutes } from './auth/idm-stub-users.js'
import { nextSignInRoutes } from './auth/next-sign-in.js'
import { config } from '../config/config.js'
import { isProxyAuthMode, isStubMode } from './common/services/mode.js'
import { pulse } from './common/helpers/pulse.js'
import { catchAll } from './common/helpers/errors.js'
import { nunjucksConfig } from '../config/nunjucks/nunjucks.js'
import { requestTracing } from './common/helpers/request-tracing.js'
import { requestLogger } from './common/helpers/logging/request-logger.js'
import { sessionCache } from './common/helpers/session-cache/session-cache.js'
import { getCacheEngine } from './common/helpers/session-cache/cache-engine.js'
import { secureContext } from '@defra/hapi-secure-context'
import { contentSecurityPolicy } from './common/helpers/content-security-policy.js'
import { csrf } from '../plugins/csrf.js'
import { requestMetrics } from './common/helpers/metrics/request-metrics.js'

function signInRoutes() {
  if (isProxyAuthMode()) {
    return []
  }
  return [isStubMode() ? stubSignInRoutes : authRoutes]
}

export async function createServer() {
  const authEnabled = config.get('auth.enabled')
  const server = hapi.server({
    host: config.get('host'),
    port: config.get('port'),
    routes: {
      validate: {
        options: {
          abortEarly: false
        }
      },
      files: {
        relativeTo: path.resolve(config.get('root'), '.public')
      },
      security: {
        hsts: {
          maxAge: 31536000,
          includeSubDomains: true,
          preload: false
        },
        xss: 'enabled',
        noSniff: true,
        xframe: true
      }
    },
    router: {
      stripTrailingSlash: true
    },
    cache: [
      {
        name: config.get('session.cache.name'),
        engine: getCacheEngine(config.get('session.cache.engine'))
      }
    ],
    state: {
      strictHeader: false
    }
  })
  await server.register([
    requestLogger,
    requestTracing,
    requestMetrics,
    secureContext,
    pulse,
    sessionCache,
    nunjucksConfig,
    Scooter,
    contentSecurityPolicy,
    csrf,
    Cookie,
    Bell,
    ...(authEnabled ? [authPlugin, ...signInRoutes()] : []),
    idmSignInRoutes,
    nextSignInRoutes,
    idmStubUsersRoutes,
    router
  ])

  server.app.cache = server.cache({
    segment: 'auth-sessions',
    cache: config.get('session.cache.name'),
    expiresIn: config.get('session.cache.ttl')
  })

  server.ext('onPreResponse', catchAll)

  return server
}
