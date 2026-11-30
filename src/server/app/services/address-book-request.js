import { config } from '../../../config/config.js'
import {
  ADDRESS_BOOK_ORGANISATION_REQUIRED,
  organisationScopedHeaders,
  refuseWithoutOrganisation
} from '../../common/helpers/organisation-scoped-headers.js'
import { requestDependency } from './http/request-dependency.js'

const addressBookUrl = config.get('tradeImportsAddressBookApi.baseUrl')

export { ORGANISATION_ID_HEADER } from '../../common/helpers/organisation-scoped-headers.js'

/**
 * The absolute URL of a resource under the caller's organisation in the
 * address book, or one record of it.
 *
 * @param {string} resource the resource's path segment (e.g. 'addresses')
 * @param {string} organisationId the caller's organisation id
 * @param {string} [resourceId] the record's id, or undefined for the collection
 * @returns {string} the resource's URL
 * @throws {Error} if organisationId is missing
 */
export const addressBookResourceUrl = (
  resource,
  organisationId,
  resourceId
) => {
  refuseWithoutOrganisation(organisationId, ADDRESS_BOOK_ORGANISATION_REQUIRED)
  const base = `${addressBookUrl}/organisation/${encodeURIComponent(organisationId)}/${resource}`
  return resourceId ? `${base}/${encodeURIComponent(resourceId)}` : base
}

/**
 * Makes one call to the address book for the caller's organisation, recorded
 * as one external call under the operation it names, with the organisation
 * and tracing headers, and returns only an ok response.
 *
 * @param {string} operation the address-book operation, a fixed name such as `list-addresses`
 * @param {string} organisationId the caller's organisation id
 * @param {string} url the request URL
 * @param {{ method: string, body?: object }} request the method, and the body sent as JSON
 * @returns {Promise<Response>} the address book's ok response
 * @throws {import('./http/dependency-error.js').RefusedCallError} when the response is not ok, carrying the problem body of a validation failure
 */
export const requestAddressBook = (
  operation,
  organisationId,
  url,
  { method, body }
) =>
  requestDependency({ dependency: 'address-book', operation }, url, {
    method,
    headers: organisationScopedHeaders(organisationId),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
