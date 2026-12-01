import { config } from '../../../../config/config.js'
import { jsonDependencyHeaders } from '../../../common/helpers/dependency-headers.js'
import { requestDependency } from '../http/request-dependency.js'

const referenceDataUrl = config.get('tradeImportsReferenceDataApi.baseUrl')

export const fetchCountries = async (blocks) => {
  const url = new URL(`${referenceDataUrl}/countries`)

  if (blocks?.length) {
    for (const block of blocks) {
      url.searchParams.append('blocks', block)
    }
  }

  const response = await requestDependency(
    { dependency: 'reference-data', operation: 'get-countries' },
    url.toString(),
    { method: 'GET', headers: jsonDependencyHeaders() }
  )
  return response.json()
}
