import convict from 'convict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import convictFormatWithValidator from 'convict-format-with-validator'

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

const STRICT_BOOLEAN = 'strict-boolean'

convict.addFormat({
  name: STRICT_BOOLEAN,
  validate(val) {
    if (typeof val !== 'boolean') {
      throw new TypeError("must be 'true' or 'false'")
    }
  },
  coerce(val) {
    if (val === 'true') {
      return true
    }
    if (val === 'false') {
      return false
    }
    return val
  }
})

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
  defraId: {
    oidcDiscoveryUrl: {
      doc: 'Service sign-in: Defra ID OIDC well-known configuration URL',
      format: String,
      default:
        'http://localhost:3007/idphub/b2c/b2c_1a_cui_cpdev_signupsigninsfi/.well-known/openid-configuration',
      env: 'DEFRA_ID_OIDC_CONFIGURATION_URL'
    },
    clientId: {
      doc: 'Service sign-in: Defra ID client ID',
      format: String,
      default: 'test-client-id',
      env: 'DEFRA_ID_CLIENT_ID',
      nullable: false
    },
    clientSecret: {
      doc: 'Service sign-in: Defra ID client secret',
      format: String,
      default: 'test-secret',
      env: 'DEFRA_ID_CLIENT_SECRET',
      sensitive: true
    },
    serviceId: {
      doc: 'Service sign-in: Defra ID service ID',
      format: String,
      default: 'trade-imports-ins-frontend',
      env: 'DEFRA_ID_SERVICE_ID'
    },
    policy: {
      doc: 'Service sign-in: Defra ID B2C policy name',
      format: String,
      default: 'b2c_1a_cui_cpdev_signupsigninsfi',
      env: 'DEFRA_ID_POLICY'
    },
    redirectUrl: {
      doc: 'Service sign-in: redirect URL after Defra ID sign-in (OIDC callback)',
      format: String,
      default: 'http://localhost:3002/auth/sign-in-oidc',
      env: 'DEFRA_ID_REDIRECT_URL'
    },
    signOutRedirectUrl: {
      doc: 'Service sign-in: redirect URL after Defra ID sign-out',
      format: String,
      default: 'http://localhost:3002/auth/sign-out-oidc',
      env: 'DEFRA_ID_SIGN_OUT_REDIRECT_URL'
    },
    browserFacingHostnameRewrite: {
      enabled: {
        doc: 'Rewrite internal OIDC hostnames in Defra ID URLs, for local environments',
        format: STRICT_BOOLEAN,
        default: !isProduction,
        env: 'DEFRA_ID_BROWSER_FACING_HOSTNAME_REWRITE_ENABLED'
      },
      from: {
        doc: 'Internal OIDC hostnames covered by the rewrite',
        format: Array,
        default: ['host.docker.internal', 'trade-imports-defra-id-stub']
      },
      to: {
        doc: 'Hostname the rewrite produces',
        format: String,
        default: 'localhost',
        env: 'DEFRA_ID_BROWSER_FACING_HOSTNAME_REWRITE_TO'
      }
    },
    refreshTokens: {
      doc: 'True if Defra Identity refresh tokens are enabled.',
      format: STRICT_BOOLEAN,
      default: true,
      env: 'DEFRA_ID_REFRESH_TOKENS'
    }
  },
  idm: {
    oidcDiscoveryUrl: {
      doc: 'Hidden IDM sign-in: OIDC well-known configuration URL of the real Defra ID (IDM). Unset leaves the IDM sign-in pages unserved.',
      format: 'url',
      nullable: true,
      default: null,
      env: 'IDM_OIDC_CONFIGURATION_URL'
    },
    clientId: {
      doc: 'Hidden IDM sign-in: client ID',
      format: String,
      default: '',
      env: 'IDM_CLIENT_ID'
    },
    clientSecret: {
      doc: 'Hidden IDM sign-in: client secret',
      format: String,
      default: '',
      env: 'IDM_CLIENT_SECRET',
      sensitive: true
    },
    serviceId: {
      doc: 'Hidden IDM sign-in: service ID',
      format: String,
      default: '',
      env: 'IDM_SERVICE_ID'
    },
    policy: {
      doc: 'Hidden IDM sign-in: B2C policy name',
      format: String,
      default: 'b2c_1a_cui_cpdev_signupsignin',
      env: 'IDM_POLICY'
    },
    redirectUrl: {
      doc: 'Hidden IDM sign-in: redirect URL IDM returns to after sign-in (OIDC callback)',
      format: 'url',
      default: 'http://localhost:3002/auth/callback',
      env: 'IDM_REDIRECT_URL'
    }
  },
  tradeImportsAuthApi: {
    baseUrl: {
      doc: 'Base URL of the auth service, trade-imports-auth, as this service reaches it. With insPublic.baseUrl, turns on the sign-in under /auth/next; unset leaves it unserved.',
      format: 'url',
      nullable: true,
      default: null,
      env: 'TRADE_IMPORTS_AUTH_URL'
    },
    timeoutMs: {
      doc: 'How long a call to the auth service may take, in milliseconds, before the front door gives up on it',
      format: 'nat',
      default: 5000,
      env: 'TRADE_IMPORTS_AUTH_TIMEOUT_MS'
    }
  },
  insPublic: {
    baseUrl: {
      doc: "INS's public base URL, the routing proxy's address, where the sign-in under /auth/next sends the browser back into INS. With tradeImportsAuthApi.baseUrl, turns that sign-in on; unset leaves it unserved.",
      format: 'url',
      nullable: true,
      default: null,
      env: 'INS_PUBLIC_BASE_URL'
    }
  },
  idmStub: {
    adminBaseUrl: {
      doc: "The IDM stub's base URL, for its Admin API. With the sign-in under /auth/next on, serves a page listing the stub's users and organisations to sign in as. Refused in test, ext-test and prod; unset leaves the page unserved.",
      format: 'url',
      nullable: true,
      default: null,
      env: 'IDM_STUB_ADMIN_URL'
    },
    adminApiKey: {
      doc: "The IDM stub's Admin API key",
      format: String,
      default: '',
      env: 'IDM_STUB_ADMIN_API_KEY',
      sensitive: true
    },
    adminTimeoutMs: {
      doc: "How long a call to the IDM stub's Admin API may take, in milliseconds, before the front door gives up on it",
      format: 'nat',
      default: 5000,
      env: 'IDM_STUB_ADMIN_TIMEOUT_MS'
    }
  },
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
