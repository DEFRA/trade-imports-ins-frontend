import { config } from '../../../../config/config.js'
import { jsonDependencyHeaders } from '../../../common/helpers/dependency-headers.js'
import { requestDependency } from '../http/request-dependency.js'

const postToAuth = async (operation, path, body) => {
  const response = await requestDependency(
    { dependency: 'auth', operation },
    `${config.get('tradeImportsAuthApi.baseUrl')}${path}`,
    {
      method: 'POST',
      headers: jsonDependencyHeaders(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.get('tradeImportsAuthApi.timeoutMs'))
    }
  )
  return response.json()
}

/**
 * Begins a sign-in with IDM.
 *
 * @param {{ returnPath: string, relationshipId?: string, forceReselection?: boolean }} signIn - the INS path to return to, the organisation IDM pre-selects, and whether IDM shows its organisation picker again
 * @returns {Promise<{ authorizeUrl: string, bindingValue: string, bindingExpiresAt: string }>} where to send the browser, the value the binding cookie carries, and when it expires (an ISO instant)
 * @throws {import('../http/dependency-error.js').RefusedCallError} when the auth service refuses, answering with a status that is not ok
 */
export const beginSignIn = (signIn) =>
  postToAuth('begin-sign-in', '/sign-ins', signIn)

/**
 * Completes a sign-in from IDM's callback.
 *
 * @param {{ state: string, code?: string, error?: string, errorDescription?: string, bindingValue?: string }} completion - the callback's values and the binding cookie's value
 * @returns {Promise<{ sealedSessionValue: string, returnPath: string, sessionAbsoluteExpiresAt: string }>} the value the session cookie carries, the INS path to return to, and when the session ends however recently it was used (an ISO instant)
 * @throws {import('../http/dependency-error.js').RefusedCallError} when the auth service refuses, answering with a status that is not ok, its body's `code` naming the refusal
 */
export const completeSignIn = (completion) =>
  postToAuth('complete-sign-in', '/sign-ins/completions', completion)
