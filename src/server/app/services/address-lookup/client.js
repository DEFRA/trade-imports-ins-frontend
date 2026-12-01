import { config } from '../../../../config/config.js'
import { jsonDependencyHeaders } from '../../../common/helpers/dependency-headers.js'
import { requestDependency } from '../http/request-dependency.js'

const insBackendUrl = config.get('tradeImportsInsBackendApi.baseUrl')
const LOOKUP_PATH = '/address-lookup'

const get = async (search) => {
  const url = new URL(`${insBackendUrl}${LOOKUP_PATH}`)
  Object.entries(search).forEach(([key, value]) =>
    url.searchParams.set(key, value)
  )
  const response = await requestDependency(
    { dependency: 'ins-backend', operation: 'lookup-address' },
    url.toString(),
    { method: 'GET', headers: jsonDependencyHeaders() }
  )
  return response.json()
}

export const lookupDefaultPostcode = () => get({})
export const lookupByPostcode = (postcode) => get({ postcode })
export const lookupByFind = (find) => get({ find })
