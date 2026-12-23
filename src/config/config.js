import convict from 'convict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import convictFormatWithValidator from 'convict-format-with-validator'

import { signInSchema } from './sign-in.js'
import { STRICT_BOOLEAN } from './strict-boolean.js'

const env = process.env.NODE_ENV
const dirname = path.dirname(fileURLToPath(import.meta.url))

const fourHoursMs = 14400000
const oneWeekMs = 604800000
const SERVICE_NAME = 'trade-imports-ins-frontend'

const isProduction = env === 'production'
const isTest = env === 'test'
const isDevelopment = env === 'development'
const isLocal = isDevelopment || isTest
const isPlatform = !isLocal

const authCookieSameSite = 'Lax'
const csrfEnabled = !isTest

convict.addFormats(convictFormatWithValidator)

export const config = convict({
  serviceVersion: {
    doc: 'The service version, this variable is injected into your docker container in CDP environments',
    format: String,
    nullable: true,
    default: null,
    env: 'SERVICE_VERSION'
  },
  host: {
    doc: 'The IP address to bind',
    format: 'ipaddress',
    default: '0.0.0.0',
    env: 'HOST'
  },
  port: {
    doc: 'The port to bind.',
    format: 'port',
    default: 3002,
    env: 'PORT'
  },
  staticCacheTimeout: {
    doc: 'Static cache timeout in milliseconds',
    format: Number,
    default: oneWeekMs,
    env: 'STATIC_CACHE_TIMEOUT'
  },
  serviceName: {
    doc: 'Applications Service Name',
    format: String,
    default: SERVICE_NAME
  },
  root: {
    doc: 'Project root',
    format: String,
    default: path.resolve(dirname, '../..')
  },
  assetPath: {
    doc: 'Asset path',
    format: String,
    default: '/public',
    env: 'ASSET_PATH'
  },
  isProduction: {
    doc: 'If this application running in the production environment',
    format: Boolean,
    default: isProduction
  },
  isDevelopment: {
    doc: 'If this application running in the development environment',
    format: Boolean,
    default: isDevelopment
  },
  isTest: {
    doc: 'If this application running in the test environment',
    format: Boolean,
    default: isTest
  },
  log: {
    enabled: {
      doc: 'Is logging enabled',
      format: STRICT_BOOLEAN,
      default: process.env.NODE_ENV !== 'test',
      env: 'LOG_ENABLED'
    },
    level: {
      doc: 'Logging level',
      format: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: 'info',
      env: 'LOG_LEVEL'
    },
    format: {
      doc: 'Format to output logs in.',
      format: ['ecs', 'pino-pretty'],
      default: isProduction ? 'ecs' : 'pino-pretty',
      env: 'LOG_FORMAT'
    },
    redact: {
      doc: 'Log paths to redact',
      format: Array,
      default: isProduction
        ? ['req.headers.authorization', 'req.headers.cookie', 'res.headers']
        : []
    }
  },
  httpProxy: {
    doc: 'HTTP Proxy',
    format: String,
    nullable: true,
    default: null,
    env: 'HTTP_PROXY'
  },
  isSecureContextEnabled: {
    doc: 'Enable Secure Context',
    format: STRICT_BOOLEAN,
    default: isProduction,
    env: 'ENABLE_SECURE_CONTEXT'
  },
  session: {
    cache: {
      engine: {
        doc: 'backend cache is written to',
        format: ['redis', 'memory'],
        default: isProduction ? 'redis' : 'memory',
        env: 'SESSION_CACHE_ENGINE'
      },
      name: {
        doc: 'server side session cache name',
        format: String,
        default: isDevelopment ? 'ins-session' : 'session',
        env: 'SESSION_CACHE_NAME'
      },
      ttl: {
        doc: 'server side session cache ttl',
        format: Number,
        default: fourHoursMs,
        env: 'SESSION_CACHE_TTL'
      }
    },
    cookie: {
      ttl: {
        doc: 'Session cookie ttl',
        format: Number,
        default: fourHoursMs,
        env: 'SESSION_COOKIE_TTL'
      },
      password: {
        doc: 'The cookie password.',
        format: String,
        default: 'replace-with-at-least-32-chars-long-string-1234567890',
        env: 'SESSION_COOKIE_PASSWORD',
        sensitive: true
      },
      secure: {
        doc: 'set secure flag on cookie',
        format: STRICT_BOOLEAN,
        default: isProduction,
        env: 'SESSION_COOKIE_SECURE'
      },
      sameSite: {
        doc: 'SameSite attribute for Bell OAuth state cookie',
        format: ['Strict', 'Lax', 'None'],
        default: authCookieSameSite,
        env: 'AUTH_COOKIE_SAME_SITE'
      }
    }
  },
  ...signInSchema,
  cdpEnvironment: {
    doc: "The CDP-injected environment name, or 'local' when it is unset",
    format: [
      'dev',
      'test',
      'perf-test',
      'ext-test',
      'prod',
      'infra-dev',
      'management',
      'local'
    ],
    default: 'local',
    env: 'ENVIRONMENT'
  },
  stubMode: {
    doc: 'Run against stubs rather than real dependencies: stub data in place of the address book, backend and reference data, and a locally signed session in place of the Defra ID OIDC exchange. Auth is still enforced - only the external OIDC round-trip is bypassed. Ignored in production (see isStubMode).',
    format: STRICT_BOOLEAN,
    default: false,
    env: 'STUB_MODE'
  },
  auth: {
    cookieName: {
      doc: 'Auth session cookie name. Each frontend uses a distinct name in development so signing in to one does not overwrite another frontend session on localhost.',
      format: String,
      default: isDevelopment ? 'ins-sid' : 'sid',
      env: 'AUTH_SESSION_COOKIE_NAME'
    },
    enabled: {
      doc: 'Enable authentication (Bell + session cookie)',
      format: STRICT_BOOLEAN,
      default: true,
      env: 'AUTH_ENABLED'
    },
    mode: {
      doc: "Who signs the user in. 'service': this service runs the Defra ID (or stub) sign-in and keeps the session. 'proxy': the routing proxy signs the user in and forwards each request with the user's Defra ID access token as a Bearer token, which this service verifies against the Defra ID keys.",
      format: ['service', 'proxy'],
      default: 'service',
      env: 'AUTH_MODE'
    },
    proxy: {
      expectedAudience: {
        doc: "Proxy mode: the aud the Bearer token must carry, the routing proxy's Defra ID client ID. Empty skips the check, for the Defra ID stub, which issues a random audience.",
        format: String,
        default: '',
        env: 'AUTH_PROXY_EXPECTED_AUDIENCE'
      }
    }
  },
  redis: {
    host: {
      doc: 'Redis cache host',
      format: String,
      default: '127.0.0.1',
      env: 'REDIS_HOST'
    },
    username: {
      doc: 'Redis cache username',
      format: String,
      default: '',
      env: 'REDIS_USERNAME'
    },
    password: {
      doc: 'Redis cache password',
      format: '*',
      default: '',
      sensitive: true,
      env: 'REDIS_PASSWORD'
    },
    keyPrefix: {
      doc: 'Redis cache key prefix name used to isolate the cached results across multiple clients',
      format: String,
      default: 'trade-imports-ins-frontend:',
      env: 'REDIS_KEY_PREFIX'
    },
    useSingleInstanceCache: {
      doc: 'Connect to a single instance of redis instead of a cluster.',
      format: STRICT_BOOLEAN,
      default: !isProduction,
      env: 'USE_SINGLE_INSTANCE_CACHE'
    },
    useTLS: {
      doc: 'Connect to redis using TLS',
      format: STRICT_BOOLEAN,
      default: isProduction,
      env: 'REDIS_TLS'
    }
  },
  nunjucks: {
    watch: {
      doc: 'Reload templates when they are changed.',
      format: STRICT_BOOLEAN,
      default: isDevelopment,
      env: 'NUNJUCKS_WATCH'
    },
    noCache: {
      doc: 'Recompile every template on every render instead of caching it.',
      format: STRICT_BOOLEAN,
      default: isDevelopment,
      env: 'NUNJUCKS_NO_CACHE'
    }
  },
  csrf: {
    enabled: {
      doc: 'Enable CSRF protection (disabled during test runs)',
      format: Boolean,
      default: csrfEnabled
    },
    cookie: {
      secure: {
        doc: 'Set secure flag on CSRF cookie',
        format: Boolean,
        default: isPlatform
      }
    }
  },
  tracing: {
    header: {
      doc: 'Which header to track',
      format: String,
      default: 'x-cdp-request-id',
      env: 'TRACING_HEADER'
    }
  },
  metrics: {
    namespace: {
      doc: 'CloudWatch namespace the service publishes its own metrics to',
      format: String,
      default: SERVICE_NAME,
      env: 'AWS_EMF_NAMESPACE'
    }
  },
  tradeImportsAddressBookApi: {
    baseUrl: {
      doc: 'Trade Imports Address Book API base URL',
      format: 'url',
      default: 'http://localhost:8089',
      env: 'TRADE_IMPORTS_ADDRESS_BOOK_URL'
    }
  },
  tradeImportsReferenceDataApi: {
    baseUrl: {
      doc: 'Trade Imports Reference Data API base URL',
      format: String,
      default: 'http://localhost:8086',
      env: 'TRADE_IMPORTS_REFERENCE_DATA_URL'
    }
  },
  tradeImportsInsBackendApi: {
    baseUrl: {
      doc: 'Trade Imports INS Backend API base URL',
      format: String,
      default: 'http://localhost:8090',
      env: 'TRADE_IMPORTS_INS_BACKEND_URL'
    }
  },
  tradeImportsAnimalsFrontend: {
    baseUrl: {
      doc: "Trade Imports Animals Frontend base URL. Browser-visible — used to build deep links the trader's own browser navigates to, so it must resolve outside the Docker network (unlike the server-side API base URLs above).",
      format: 'url',
      default: 'http://localhost:3000',
      env: 'TRADE_IMPORTS_ANIMALS_FRONTEND_URL'
    }
  },
  tradeImportsPlantsFrontend: {
    baseUrl: {
      doc: "Trade Imports Plants Frontend base URL. Browser-visible — used to build deep links the trader's own browser navigates to, so it must resolve outside the Docker network (unlike the server-side API base URLs above).",
      format: 'url',
      default: 'http://localhost:3003',
      env: 'TRADE_IMPORTS_PLANTS_FRONTEND_URL'
    }
  },
  pageMaturityBanner: {
    enabled: {
      doc: 'Show each page’s maturity level (Exploring, Detailing, Agreed, Ready for live) in the phase banner',
      format: STRICT_BOOLEAN,
      default: true,
      env: 'PAGE_MATURITY_BANNER_ENABLED'
    }
  }
})

config.validate({ allowed: 'strict' })

export const siblingFrontendBaseUrls = [
  config.get('tradeImportsAnimalsFrontend.baseUrl'),
  config.get('tradeImportsPlantsFrontend.baseUrl')
]
