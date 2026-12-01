import Wreck from '@hapi/wreck'
import { tracingHeaders } from '../server/common/helpers/dependency-headers.js'
import { measureExternalCall } from '../server/common/helpers/metrics/external-call-metrics.js'
import { providerSetting } from './identity-providers.js'
import { withServerSideEndpointsAtDiscoveryHostname } from './defra-id-hostnames.js'

const OIDC_DOCUMENT_TIMEOUT_MS = 1000

async function getOidcConfig(provider) {
  const discoveryUrl = providerSetting(provider, 'oidcDiscoveryUrl')
  const { payload } = await measureExternalCall(
    provider.calls.openidConfiguration,
    () =>
      Wreck.get(discoveryUrl, {
        headers: tracingHeaders(),
        json: true,
        timeout: OIDC_DOCUMENT_TIMEOUT_MS
      })
  )

  return withServerSideEndpointsAtDiscoveryHostname(payload, discoveryUrl)
}

export { getOidcConfig, OIDC_DOCUMENT_TIMEOUT_MS }
