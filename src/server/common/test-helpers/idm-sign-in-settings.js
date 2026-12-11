import {
  hiddenIdmSignInProvider,
  providerSettingKey
} from '../../../auth/identity-providers.js'
import {
  applyConfig,
  setConfigForDescribe
} from './restore-config-after-each.js'

const IDM_ORIGIN = 'https://idm.example.test'

export const idmSettings = Object.freeze({
  oidcDiscoveryUrl: `${IDM_ORIGIN}/b2c/policy/.well-known/openid-configuration`,
  clientId: 'idm-client-id',
  serviceId: 'idm-service-id',
  clientSecret: 'idm-client-secret'
})

export const idmDiscoveryDocument = Object.freeze({
  issuer: `${IDM_ORIGIN}/issuer`,
  authorization_endpoint: `${IDM_ORIGIN}/authorize`,
  token_endpoint: `${IDM_ORIGIN}/token`,
  jwks_uri: `${IDM_ORIGIN}/keys`
})

const idmConfig = Object.fromEntries(
  Object.entries(idmSettings).map(([setting, value]) => [
    providerSettingKey(hiddenIdmSignInProvider, setting),
    value
  ])
)

export const idmSettingKeys = Object.keys(idmConfig)

export const applyIdmSettings = () => applyConfig(idmConfig)

export const configureIdm = () => setConfigForDescribe(idmConfig)
