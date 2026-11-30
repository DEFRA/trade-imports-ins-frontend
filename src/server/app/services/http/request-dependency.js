import { measureExternalResponse } from '../../../common/helpers/metrics/external-call-metrics.js'
import { RefusedCallError } from './dependency-error.js'

/**
 * A call to a dependency: the dependency and the fixed operation name it is
 * recorded under, such as `get-countries`.
 *
 * @typedef {{ dependency: string, operation: string }} DependencyCall
 */

const parseProblemBody = (response) => response.json().catch(() => ({}))

/**
 * Makes one call to a dependency, recorded as one external call under its
 * operation, and returns only an ok response.
 *
 * @param {DependencyCall} call - the dependency and the operation
 * @param {string | URL} url - the request URL
 * @param {RequestInit} [init] - the fetch options, passed through unchanged
 * @returns {Promise<Response>} the dependency's ok response
 * @throws {RefusedCallError} for the call, carrying the answer's problem body, when the response is not ok
 */
export const requestDependency = async (call, url, init) => {
  const response = await measureExternalResponse(call, () => fetch(url, init))
  if (!response.ok) {
    throw new RefusedCallError(call, response, await parseProblemBody(response))
  }
  return response
}
