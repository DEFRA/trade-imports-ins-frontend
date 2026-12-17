import { load } from 'cheerio'
import { describe, expect, test } from 'vitest'

import { statusCodes } from '../../../../common/constants/status-codes.js'
import {
  COUNTRIES,
  cookieAfterChoosingTransporterType,
  cookieHeaderOf,
  expectationsForRecordLines,
  expectRedirectTo,
  getPage,
  interceptAddressBookRequest,
  postPage,
  privateTransporterPath,
  serveTransporterCreationCapturingBody,
  serveTransporterCreationUnavailable,
  serveTransporterRefused,
  transportersApiPath,
  transporterTypePath,
  TRANSPORTER_ID,
  TRANSPORTER_TAB_PATH
} from '../../../../common/test-helpers/address-book-requests.js'
import { recordEcsLogLines } from '../../../../common/test-helpers/ecs-log-lines.js'
import {
  textOf,
  textsOf
} from '../../../../common/test-helpers/rendered-text.js'
import { ORGANISATION_ID } from '../../../../common/test-helpers/session-auth.js'
import { startRealModeServerServingCountries } from '../../../../common/test-helpers/test-server.js'
import { organisationInfoLine } from '../organisation-info-line.test-support.js'

const NO_TYPE_CHOSEN_MESSAGE =
  'No transporter type chosen that this form serves, sending the user to choose one'

const { expectInfoLine: expectTransporterCreatedLine } =
  expectationsForRecordLines({ transporterId: TRANSPORTER_ID })
const { expectRefusedCallErrorLine: expectOrganisationRefusalLine } =
  expectationsForRecordLines({})

const CAPTION = '.govuk-caption-l'
const FORM_LABEL_SELECTOR = 'form label'
const ERROR_SUMMARY_LINKS = '.govuk-error-summary a'
const CANCEL_BUTTON = 'form button[name="cancel"]'

const VALID_PAYLOAD = {
  name: 'Highland Haulage Ltd',
  addressLine1: "14 Drover's Way",
  addressLine2: '',
  townOrCity: 'Inverness',
  county: '',
  postcode: 'IV2 3JH',
  countryCode: 'GB',
  email: 'haulage@highland.example.com',
  phone: '+44 1463 234567'
}

const getWithPrivateTypeChosen = async (server, sessionId) => {
  const cookie = await cookieAfterChoosingTransporterType(server, sessionId, {
    transporterType: 'PRIVATE'
  })
  return getPage(server, privateTransporterPath(), sessionId, cookie)
}

const postWithPrivateTypeChosen = async (server, sessionId, payload) => {
  const cookie = await cookieAfterChoosingTransporterType(server, sessionId, {
    transporterType: 'PRIVATE'
  })
  return postPage(server, privateTransporterPath(), sessionId, payload, cookie)
}

describe('#privateTransporterController', { concurrent: false }, () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)
  const { linesWithMessage } = recordEcsLogLines()

  test('GET without a transporter type chosen returns to the transporter type question, logging once', async () => {
    const response = await getPage(
      getServer(),
      privateTransporterPath(),
      'private-no-type'
    )

    expectRedirectTo(response, transporterTypePath())
    expect(linesWithMessage(NO_TYPE_CHOSEN_MESSAGE)).toEqual([
      organisationInfoLine({
        path: privateTransporterPath(),
        message: NO_TYPE_CHOSEN_MESSAGE,
        organisationId: ORGANISATION_ID
      })
    ])
  })

  test('POST without a transporter type chosen returns to the transporter type question, logging once', async () => {
    const response = await postPage(
      getServer(),
      privateTransporterPath(),
      'private-no-type-post',
      VALID_PAYLOAD
    )

    expectRedirectTo(response, transporterTypePath())
    expect(linesWithMessage(NO_TYPE_CHOSEN_MESSAGE)).toEqual([
      organisationInfoLine({
        method: 'POST',
        path: privateTransporterPath(),
        message: NO_TYPE_CHOSEN_MESSAGE,
        organisationId: ORGANISATION_ID
      })
    ])
  })

  test('GET with the type chosen shows the form fields, title and Cancel reading the address-book cancel label', async () => {
    const { result, statusCode } = await getWithPrivateTypeChosen(
      getServer(),
      'private-get'
    )

    expect(statusCode).toBe(statusCodes.ok)
    const $ = load(result)
    expect(textsOf($, 'h1')).toEqual(['Add a private transporter'])
    expect(textsOf($, CAPTION)).toEqual(['Add a new transporter'])
    expect(textsOf($, FORM_LABEL_SELECTOR)).toEqual([
      'Name or organisation',
      'Address line 1',
      'Address line 2 (optional)',
      'Town or city',
      'County (optional)',
      'Postcode or Zip code',
      'Country',
      'Email address',
      'Phone number'
    ])
    expect(textOf($, CANCEL_BUTTON)).toBe('Cancel and return to address book')
  })

  test('Cancel reads the address-book cancel label and submits to the address book filtered to transporters', async () => {
    const sessionId = 'private-cancel'
    const { result } = await getWithPrivateTypeChosen(getServer(), sessionId)

    const $ = load(result)
    expect(textOf($, CANCEL_BUTTON)).toBe('Cancel and return to address book')

    const cookie = await cookieAfterChoosingTransporterType(
      getServer(),
      sessionId,
      { transporterType: 'PRIVATE' }
    )
    const response = await postPage(
      getServer(),
      privateTransporterPath(),
      sessionId,
      { cancel: 'true' },
      cookie
    )

    expectRedirectTo(response, TRANSPORTER_TAB_PATH)
  })

  test('POST with invalid fields shows the errors and makes no create call', async () => {
    const { expectNotSent } = interceptAddressBookRequest(
      'POST',
      transportersApiPath()
    )

    const { result, statusCode } = await postWithPrivateTypeChosen(
      getServer(),
      'private-invalid',
      { ...VALID_PAYLOAD, name: '' }
    )

    expect(statusCode).toBe(statusCodes.badRequest)
    expect(textsOf(load(result), ERROR_SUMMARY_LINKS)).toContain(
      'Enter a name or organisation'
    )
    expectNotSent()
  })

  test('A refused form reopens with the previously entered values still in the inputs', async () => {
    const posted = await postWithPrivateTypeChosen(
      getServer(),
      'private-reopen',
      {
        ...VALID_PAYLOAD,
        name: ''
      }
    )
    expect(posted.statusCode).toBe(statusCodes.badRequest)

    const cookie = cookieHeaderOf(posted.headers)
    const { result } = await getPage(
      getServer(),
      privateTransporterPath(),
      'private-reopen',
      cookie
    )

    const $ = load(result)
    expect($('#addressLine1').attr('value')).toBe(VALID_PAYLOAD.addressLine1)
    expect($('#townOrCity').attr('value')).toBe(VALID_PAYLOAD.townOrCity)
  })

  test('A valid save sends exactly the posted fields as the transporter body, with type PRIVATE, and lands on the address book filtered to transporters with the success banner set', async () => {
    const { scope, captured } = serveTransporterCreationCapturingBody()

    const response = await postWithPrivateTypeChosen(
      getServer(),
      'private-save',
      VALID_PAYLOAD
    )

    expectRedirectTo(response, TRANSPORTER_TAB_PATH)
    expect(scope.isDone()).toBe(true)
    expect(captured.body).toMatchObject({ ...VALID_PAYLOAD, type: 'PRIVATE' })
    expectTransporterCreatedLine(
      linesWithMessage,
      'A transporter is created from the address book'
    )

    const listCookie = cookieHeaderOf(response.headers)
    const { result } = await getPage(
      getServer(),
      TRANSPORTER_TAB_PATH,
      'private-save',
      listCookie
    )
    expect(result).toContain('Success')
  })

  test('A refused save shows the API messages against the fields', async () => {
    serveTransporterRefused({ postcode: ['Postcode is not recognised'] })

    const { result, statusCode } = await postWithPrivateTypeChosen(
      getServer(),
      'private-refused',
      VALID_PAYLOAD
    )

    expect(statusCode).toBe(statusCodes.badRequest)
    expect(textsOf(load(result), ERROR_SUMMARY_LINKS)).toContain(
      'Postcode is not recognised'
    )
    expectOrganisationRefusalLine(
      linesWithMessage,
      'Address book refused the new transporter',
      'create-transporter',
      {
        level: 'warn',
        status: statusCodes.badRequest,
        statusText: 'Bad Request'
      }
    )
  })

  test('An upstream failure shows the recoverable banner with a server error', async () => {
    serveTransporterCreationUnavailable()

    const { statusCode } = await postWithPrivateTypeChosen(
      getServer(),
      'private-unavailable',
      VALID_PAYLOAD
    )

    expect(statusCode).toBe(statusCodes.internalServerError)
    expectOrganisationRefusalLine(
      linesWithMessage,
      'Failed to create transporter',
      'create-transporter'
    )
  })
})
