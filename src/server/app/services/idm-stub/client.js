import { config } from '../../../../config/config.js'
import { tracingHeaders } from '../../../common/helpers/dependency-headers.js'
import { requestDependency } from '../http/request-dependency.js'

/**
 * Lists every account the IDM stub holds, through its Admin API.
 *
 * @returns {Promise<Array<{ email: string, firstName?: string, lastName?: string, relationships?: Array<{ relationshipId: string, organisationName?: string, roles?: Array<{ roleName: string, status: number }> }> }>>} the accounts, as the stub stores them
 * @throws {import('../http/dependency-error.js').RefusedCallError} when the stub refuses, answering with a status that is not ok
 */
export const listStubAccounts = async () => {
  const response = await requestDependency(
    { dependency: 'idm-stub', operation: 'list-accounts' },
    `${config.get('idmStub.adminBaseUrl')}/admin/accounts`,
    {
      headers: {
        'api-key': config.get('idmStub.adminApiKey'),
        ...tracingHeaders()
      },
      signal: AbortSignal.timeout(config.get('idmStub.adminTimeoutMs'))
    }
  )
  return response.json()
}
