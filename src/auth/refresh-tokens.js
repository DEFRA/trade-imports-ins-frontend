import Wreck from '@hapi/wreck'
import { getOidcConfig } from './get-oidc-config.js'
import { tracingHeaders } from '../server/common/helpers/dependency-headers.js'
import { measureExternalCall } from '../server/common/helpers/metrics/external-call-metrics.js'
import { providerSetting, serviceSignInProvider } from './identity-providers.js'

const TOKEN_ENDPOINT_TIMEOUT_MS = 3000

async function refreshTokens(refreshToken) {
  const { token_endpoint: url } = await getOidcConfig(serviceSignInProvider)

  const clientId = providerSetting(serviceSignInProvider, 'clientId')

  const payload = new URLSearchParams({
    client_id: clientId,
    client_secret: providerSetting(serviceSignInProvider, 'clientSecret'),
    grant_type: 'refresh_token',
    scope: `openid offline_access ${clientId}`,
    refresh_token: refreshToken,
    redirect_uri: providerSetting(serviceSignInProvider, 'redirectUrl')
  })

  const { payload: responsePayload } = await measureExternalCall(
    serviceSignInProvider.calls.tokenRefresh,
    () =>
      Wreck.post(url, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...tracingHeaders()
        },
        payload: payload.toString(),
        json: true,
        timeout: TOKEN_ENDPOINT_TIMEOUT_MS
      })
  )

  return responsePayload
}

export { refreshTokens, TOKEN_ENDPOINT_TIMEOUT_MS }
