import nock from 'nock'
import { beforeEach } from 'vitest'

import {
  providerSetting,
  providerSettingKey,
  serviceSignInProvider
} from '../../../auth/identity-providers.js'
import { statusCodes } from '../constants/status-codes.js'
import { mockOidcConfig } from './mock-oidc-config.js'
import { refuseOutboundHttp } from './real-mode.js'
import { setConfigForDescribe } from './test-config.js'

const serviceDiscoveryUrlKey = providerSettingKey(
  serviceSignInProvider,
  'oidcDiscoveryUrl'
)

const getRequestTo = (url, { persist = false, ...scopeOptions }) => {
  const { origin, pathname } = new URL(url)
  const scope = nock(origin, scopeOptions)
  return (persist ? scope.persist() : scope).get(pathname)
}

export const discoveryUrlRequest = ({
  provider = serviceSignInProvider,
  ...requestOptions
} = {}) =>
  getRequestTo(providerSetting(provider, 'oidcDiscoveryUrl'), requestOptions)

export const keysRequest = (document, requestOptions = {}) =>
  getRequestTo(document.jwks_uri, requestOptions)

export const serveOidcDiscovery = (
  document = mockOidcConfig,
  { provider } = {}
) =>
  discoveryUrlRequest({ persist: true, provider }).reply(
    statusCodes.ok,
    document
  )

export const runAgainstMockOidcDiscoveryUrl = () => {
  refuseOutboundHttp()
  setConfigForDescribe({
    [serviceDiscoveryUrlKey]:
      'https://mock-auth-server/idp/.well-known/openid-configuration'
  })
}

export const runAgainstServedOidcDiscovery = (document) => {
  runAgainstMockOidcDiscoveryUrl()

  beforeEach(() => {
    serveOidcDiscovery(document)
  })
}
