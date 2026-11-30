import { getTraceId } from '@defra/hapi-tracing'

import { config } from '../../../../config/config.js'
import { requestDependency } from '../http/request-dependency.js'

const insBackendUrl = config.get('tradeImportsInsBackendApi.baseUrl')
const tracingHeader = config.get('tracing.header')
const LOOKUP_PATH = '/address-lookup'

const headers = () => ({
  'Content-Type': 'application/json',
  [tracingHeader]: getTraceId() ?? ''
})

const get = async (search) => {
  const url = new URL(`${insBackendUrl}${LOOKUP_PATH}`)
  Object.entries(search).forEach(([key, value]) =>
    url.searchParams.set(key, value)
  )
  const response = await requestDependency(
    { dependency: 'ins-backend', operation: 'lookup-address' },
    url.toString(),
    { method: 'GET', headers: headers() }
  )
  return response.json()
}

export const lookupDefaultPostcode = () => get({})
export const lookupByPostcode = (postcode) => get({ postcode })
export const lookupByFind = (find) => get({ find })
