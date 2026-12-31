import { STATUS_CODES } from 'node:http'

import { expect } from 'vitest'

import { ADDRESS_TYPES } from '../../app/services/address-book/index.js'
import { TRANSPORTER_TYPES } from '../../app/services/transporters/index.js'
import {
  addressBookPath,
  addressTypePath,
  transporterTypePath
} from '../../app/shared/paths.js'
import { statusCodes } from '../constants/status-codes.js'
import { RefusedCallError } from '../../app/services/http/dependency-error.js'
import { namedValuesText } from '../helpers/logging/named-values-text.js'
import { ORGANISATION_ID_HEADER } from '../helpers/organisation-scoped-headers.js'
import { ecsError, ecsLine } from './ecs-log-lines.js'
import { addressBookApi } from './real-mode.js'
import { ORGANISATION_ID, sessionAuth } from './session-auth.js'
import { cookiePairOf, setCookiesOf } from './set-cookies.js'

export { ORGANISATION_ID_HEADER }

export const ADDRESS_ID = '665f1c2ab3e4d51a2c9d0e77'

export const MALFORMED_ADDRESS_ID = 'not-a-valid-id'

export const OTHER_ORGANISATION_ID = '0c4e7a92-3b1d-4f58-a6e2-9d8b5c1f7a34'

export const TRANSPORTER_ID = '775f1c2ab3e4d51a2c9d0e88'

export {
  addressAddPath,
  addressBookPath,
  addressDeletePath,
  addressEditPath,
  addressPath,
  addressTypePath,
  addressTypeStartPath,
  commercialTransporterPath,
  privateTransporterPath,
  transporterTypePath
} from '../../app/shared/paths.js'

export const addressesApiPath = (organisationId = ORGANISATION_ID) =>
  `/organisation/${organisationId}/addresses`

export const addressApiPath = (addressId, organisationId = ORGANISATION_ID) =>
  `${addressesApiPath(organisationId)}/${addressId}`

export const transportersApiPath = (organisationId = ORGANISATION_ID) =>
  `/organisation/${organisationId}/transporters`

export const transporterApiPath = (
  transporterId,
  organisationId = ORGANISATION_ID
) => `${transportersApiPath(organisationId)}/${transporterId}`

export const BACK_LINK = 'a.govuk-back-link'

export const COUNTRY_OPTIONS = '#countryCode option'

export const SELECTED_COUNTRY_OPTION = '#countryCode option[selected]'

export const ADDRESS_FORM_LABELS = [
  'Name or organisation',
  'Address line 1',
  'Address line 2 (optional)',
  'Town or city',
  'County (optional)',
  'Postcode or Zip code',
  'Country',
  'Email address',
  'Phone number'
]

export const COUNTRIES = [
  { code: 'GB', name: 'United Kingdom' },
  { code: 'FR', name: 'France' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'DE', name: 'Germany' }
]

export const COUNTRIES_IN_FORM_ORDER = [
  { code: 'FR', name: 'France' },
  { code: 'DE', name: 'Germany' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'GB', name: 'United Kingdom' }
]

export const STORED_ADDRESS = {
  id: ADDRESS_ID,
  name: 'Highland Livestock Ltd',
  addressLine1: "14 Drover's Way",
  addressLine2: 'Unit 2',
  townOrCity: 'Inverness',
  county: 'Highland',
  postcode: 'IV2 3JH',
  countryCode: 'GB',
  phone: '+44 1463 234567',
  email: 'exports@example.com',
  roles: ['PLACE_OF_ORIGIN', 'CONSIGNOR'],
  deleted: false
}

export const STORED_DESTINATION_ADDRESS = {
  ...STORED_ADDRESS,
  roles: ['CONSIGNEE', 'PLACE_OF_DESTINATION']
}

export const ORIGIN_OR_CONSIGNOR_TAB_PATH = `${addressBookPath()}?addressType=${ADDRESS_TYPES.ORIGIN_OR_CONSIGNOR}`

export const DESTINATION_TAB_PATH = `${addressBookPath()}?addressType=${ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER}`

export const TRANSPORTER_TAB_PATH = `${addressBookPath()}?addressType=${ADDRESS_TYPES.TRANSPORTER}`

export const STORED_TRANSPORTER = {
  id: TRANSPORTER_ID,
  name: 'Highland Haulage Ltd',
  addressLine1: '14 Haulage Way',
  addressLine2: '',
  townOrCity: 'Inverness',
  county: '',
  postcode: 'IV2 3JH',
  countryCode: 'GB',
  phone: '+44 1463 234567',
  email: 'ops@example.com',
  type: TRANSPORTER_TYPES.PRIVATE,
  approvalNumber: null,
  deleted: false
}

export const VALID_ADDRESS_FIELDS = {
  name: STORED_ADDRESS.name,
  addressLine1: STORED_ADDRESS.addressLine1,
  addressLine2: '',
  townOrCity: STORED_ADDRESS.townOrCity,
  county: '',
  postcode: STORED_ADDRESS.postcode,
  countryCode: STORED_ADDRESS.countryCode,
  phone: STORED_ADDRESS.phone,
  email: STORED_ADDRESS.email
}

export const VALID_ADDRESS_RECORD = {
  ...VALID_ADDRESS_FIELDS,
  roles: STORED_ADDRESS.roles
}

export const VALID_ADDRESS_PAYLOAD = {
  ...VALID_ADDRESS_FIELDS,
  roles: 'PLACE_OF_ORIGIN'
}

export const INVALID_ADDRESS_PAYLOAD = {
  name: '',
  addressLine1: '',
  townOrCity: '',
  postcode: '',
  countryCode: '',
  phone: '',
  email: 'bad'
}

const carriesRolesWithoutAddressType = (body) =>
  body.roles?.length > 0 && !Object.hasOwn(body, 'addressType')

export const serveAddressCreated = (
  matchBody = carriesRolesWithoutAddressType
) =>
  addressBookApi()
    .post(addressesApiPath(), matchBody)
    .matchHeader(ORGANISATION_ID_HEADER, ORGANISATION_ID)
    .reply(statusCodes.created, { id: ADDRESS_ID, name: STORED_ADDRESS.name })

export const serveAddressCreationCapturingBody = () => {
  const captured = {}
  const scope = serveAddressCreated((body) => {
    captured.body = body
    return true
  })
  return { scope, captured }
}

export const serveTransporterCreated = (matchBody = () => true) =>
  addressBookApi()
    .post(transportersApiPath(), matchBody)
    .matchHeader(ORGANISATION_ID_HEADER, ORGANISATION_ID)
    .reply(statusCodes.created, {
      id: TRANSPORTER_ID,
      name: 'Highland Haulage Ltd'
    })

export const serveTransporterCreationCapturingBody = () => {
  const captured = {}
  const scope = serveTransporterCreated((body) => {
    captured.body = body
    return true
  })
  return { scope, captured }
}

export const serveTransporterRefused = (errors) =>
  addressBookApi()
    .post(transportersApiPath())
    .matchHeader(ORGANISATION_ID_HEADER, ORGANISATION_ID)
    .reply(statusCodes.badRequest, {
      type: 'https://api.cdp.defra.cloud/problems/validation-error',
      errors
    })

export const serveTransporterCreationUnavailable = () =>
  addressBookApi()
    .post(transportersApiPath())
    .matchHeader(ORGANISATION_ID_HEADER, ORGANISATION_ID)
    .reply(statusCodes.serviceUnavailable, { title: 'Service Unavailable' })

export const pageOf = (items, overrides = {}) => ({
  items,
  page: 1,
  pageSize: 25,
  totalItems: items.length,
  totalPages: items.length ? 1 : 0,
  ...overrides
})

const headersWithCookie = (cookie) => (cookie ? { cookie } : {})

export const cookieHeaderOf = (headers) =>
  setCookiesOf(headers).map(cookiePairOf).join('; ')

export const getPage = (server, url, sessionId, cookie) =>
  server.inject({
    method: 'GET',
    url,
    auth: sessionAuth(sessionId),
    headers: headersWithCookie(cookie)
  })

export const postPage = (server, url, sessionId, payload, cookie) =>
  server.inject({
    method: 'POST',
    url,
    auth: sessionAuth(sessionId),
    payload,
    headers: headersWithCookie(cookie)
  })

export const cookieAfterChoosingAddressType = async (
  server,
  sessionId,
  { addressType = ADDRESS_TYPES.ORIGIN_OR_CONSIGNOR, cookie } = {}
) => {
  const { headers } = await postPage(
    server,
    addressTypePath(),
    sessionId,
    { addressType },
    cookie
  )
  return cookieHeaderOf(headers) || cookie
}

export const cookieAfterChoosingTransporterType = async (
  server,
  sessionId,
  { transporterType = TRANSPORTER_TYPES.PRIVATE, cookie } = {}
) => {
  const { headers } = await postPage(
    server,
    transporterTypePath(),
    sessionId,
    { transporterType },
    cookie
  )
  return cookieHeaderOf(headers) || cookie
}

export const getPageAsOtherOrganisation = (server, url, sessionId) =>
  server.inject({
    method: 'GET',
    url,
    auth: sessionAuth(sessionId, { organisationId: OTHER_ORGANISATION_ID })
  })

export const serveStoredAddress = (address = STORED_ADDRESS) =>
  addressBookApi()
    .get(addressApiPath(address.id))
    .reply(statusCodes.ok, address)

export const serveStoredTransporter = (transporter = STORED_TRANSPORTER) =>
  addressBookApi()
    .get(transporterApiPath(transporter.id))
    .reply(statusCodes.ok, transporter)

export const serveTransporterNotFound = (
  transporterId,
  organisationId = ORGANISATION_ID
) =>
  addressBookApi()
    .get(transporterApiPath(transporterId, organisationId))
    .matchHeader(ORGANISATION_ID_HEADER, organisationId)
    .reply(statusCodes.notFound, { message: 'Not found' })

export const serveAddressNotFound = (addressId) =>
  addressBookApi()
    .get(addressApiPath(addressId))
    .reply(statusCodes.notFound, { message: 'Not found' })

export const serveAddressBookServerError = (path) =>
  addressBookApi()
    .get(path)
    .reply(statusCodes.serviceUnavailable, { title: 'Service Unavailable' })

export const serveAddressNotFoundForOtherOrganisation = (addressId) =>
  addressBookApi()
    .get(addressApiPath(addressId, OTHER_ORGANISATION_ID))
    .matchHeader(ORGANISATION_ID_HEADER, OTHER_ORGANISATION_ID)
    .reply(statusCodes.notFound, { message: 'Not found' })

export const interceptAddressBookRequest = (method, path) => {
  const scope = addressBookApi()
    .intercept(path, method)
    .reply(statusCodes.ok, STORED_ADDRESS)
  return {
    expectNotSent: () =>
      expect(scope.isDone(), `${method} ${path} reached the address book`).toBe(
        false
      )
  }
}

export const expectRedirectTo = ({ statusCode, headers }, location) => {
  expect(statusCode).toBe(statusCodes.redirectFound)
  expect(headers.location).toBe(location)
}

export const expectServerErrorPage = ({ statusCode, result }) => {
  expect(statusCode).toBe(statusCodes.internalServerError)
  expect(result).toContain('Something went wrong')
}

export const ecsAddressBookRefusal = (
  operation,
  {
    status = statusCodes.serviceUnavailable,
    statusText = STATUS_CODES[status]
  } = {}
) =>
  ecsError(
    new RefusedCallError(
      { dependency: 'address-book', operation },
      { status, statusText }
    )
  )

export const expectationsForRecordLines = (recordIds) => {
  const expectOneLine = (linesWithMessage, { level, message, error }) =>
    expect(linesWithMessage(message)).toEqual([
      ecsLine({
        level,
        message,
        fields: {
          tenant: { id: ORGANISATION_ID, message: namedValuesText(recordIds) },
          ...(error ? { error } : {})
        }
      })
    ])

  return {
    expectInfoLine: (linesWithMessage, message) =>
      expectOneLine(linesWithMessage, { level: 'info', message }),
    expectRefusedCallErrorLine: (
      linesWithMessage,
      message,
      operation,
      { level = 'error', ...refusal } = {}
    ) =>
      expectOneLine(linesWithMessage, {
        level,
        message,
        error: ecsAddressBookRefusal(operation, refusal)
      })
  }
}
