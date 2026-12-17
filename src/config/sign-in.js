import { STRICT_BOOLEAN } from './strict-boolean.js'

const isProduction = process.env.NODE_ENV === 'production'

export const signInSchema = {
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
      doc: "The IDM stub's base URL, for its Admin API. With the sign-in under /auth/next on, serves a page listing the stub's users and organisations to sign in as. Refused in ext-test and prod; unset leaves the page unserved.",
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
  }
}
