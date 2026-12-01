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

const requestAddressBook = (operation, organisationId, url, { method, body }) =>
  requestDependency({ dependency: 'address-book', operation }, url, {
    method,
    headers: organisationScopedHeaders(organisationId),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })

const listUrl = (
  collectionUrl,
  filterParams,
  { page = 1, pageSize, searchTerm, countryCodes = [], ...filters }
) => {
  const url = new URL(collectionUrl)
  url.searchParams.set('page', String(page))
  url.searchParams.set('pageSize', String(pageSize))
  if (searchTerm) {
    url.searchParams.set('q', searchTerm)
  }
  for (const countryCode of countryCodes) {
    url.searchParams.append('countryCode', countryCode)
  }
  for (const [filterKey, param] of Object.entries(filterParams)) {
    for (const value of filters[filterKey] ?? []) {
      url.searchParams.append(param, value)
    }
  }
  return url.toString()
}

/**
 * The list, get, create, update and delete calls for one address-book
 * resource under the caller's organisation, each recorded under the
 * operation `<verb>-<resource>` for a list and `<verb>-<record>` otherwise.
 *
 * @param {object} resourceClient
 * @param {string} resourceClient.resource the resource's path segment (e.g. 'addresses')
 * @param {string} resourceClient.record one record's name in its operations (e.g. 'address')
 * @param {Record<string, string>} resourceClient.filterParams each list-query key whose values are sent, mapped to the repeated query parameter that carries them (e.g. `{ roles: 'role' }`)
 * @returns {{
 *   list: (organisationId: string, listQuery?: { page?: number, pageSize?: number, searchTerm?: string, countryCodes?: string[] } & Record<string, string[]>) => Promise<object>,
 *   get: (organisationId: string, recordId: string) => Promise<object>,
 *   create: (organisationId: string, record: object) => Promise<object>,
 *   update: (organisationId: string, recordId: string, record: object) => Promise<object>,
 *   remove: (organisationId: string, recordId: string) => Promise<void>
 * }} the resource's calls; each but `remove` resolves to the answer's JSON body
 * @throws {import('./http/dependency-error.js').RefusedCallError} from a call, when the address book's answer is not ok, carrying its status and problem body
 */
export const addressBookResourceClient = ({
  resource,
  record,
  filterParams
}) => {
  const resourceUrl = (organisationId, recordId) =>
    addressBookResourceUrl(resource, organisationId, recordId)
  const requestJson = async (operation, organisationId, url, request) => {
    const response = await requestAddressBook(
      operation,
      organisationId,
      url,
      request
    )
    return response.json()
  }

  return {
    list: async (organisationId, listQuery = {}) =>
      requestJson(
        `list-${resource}`,
        organisationId,
        listUrl(resourceUrl(organisationId), filterParams, listQuery),
        { method: 'GET' }
      ),
    get: async (organisationId, recordId) =>
      requestJson(
        `get-${record}`,
        organisationId,
        resourceUrl(organisationId, recordId),
        { method: 'GET' }
      ),
    create: async (organisationId, body) =>
      requestJson(
        `create-${record}`,
        organisationId,
        resourceUrl(organisationId),
        { method: 'POST', body }
      ),
    update: async (organisationId, recordId, body) =>
      requestJson(
        `update-${record}`,
        organisationId,
        resourceUrl(organisationId, recordId),
        { method: 'PUT', body }
      ),
    remove: async (organisationId, recordId) => {
      await requestAddressBook(
        `delete-${record}`,
        organisationId,
        resourceUrl(organisationId, recordId),
        { method: 'DELETE' }
      )
    }
  }
}
