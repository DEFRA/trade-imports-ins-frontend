import { createLogger } from '../../../common/helpers/logging/logger.js'
import {
  parseFailureWithoutInput,
  responseStatusFields,
  tenantFields
} from '../../../common/helpers/logging/log-fields.js'
import { measureExternalResponse } from '../../../common/helpers/metrics/external-call-metrics.js'
import { RefusedCallError } from './dependency-error.js'

const logger = createLogger()

const parseProblemBody = async (call, response) => {
  try {
    return await response.json()
  } catch (err) {
    logger.warn(
      {
        err: err instanceof SyntaxError ? parseFailureWithoutInput(err) : err,
        ...tenantFields({ action: `${call.dependency}/${call.operation}` }),
        ...responseStatusFields(response.status)
      },
      'Refusal body was not JSON'
    )
    return {}
  }
}

/**
 * Makes one call to a dependency, recorded as one external call under its
 * operation, and returns only an ok response.
 *
 * @param {import('../../../common/helpers/metrics/external-call-metrics.js').ExternalCall} call - the call
 * @param {string | URL} url - the request URL
 * @param {RequestInit} [init] - the fetch options, passed through unchanged
 * @returns {Promise<Response>} the dependency's ok response
 * @throws {RefusedCallError} for the call, carrying the answer's problem body, when the response is not ok
 */
export const requestDependency = async (call, url, init) => {
  const response = await measureExternalResponse(call, () => fetch(url, init))
  if (!response.ok) {
    throw new RefusedCallError(
      call,
      response,
      await parseProblemBody(call, response)
    )
  }
  return response
}
