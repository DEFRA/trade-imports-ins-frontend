import { getTraceId } from '@defra/hapi-tracing'

import { config } from '../../../../config/config.js'
import { requestDependency } from '../http/request-dependency.js'

const referenceDataUrl = config.get('tradeImportsReferenceDataApi.baseUrl')
const tracingHeader = config.get('tracing.header')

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
    {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        [tracingHeader]: getTraceId() ?? ''
      }
    }
  )
  return response.json()
}
