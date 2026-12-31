import { load } from 'cheerio'
import { describe, expect, test } from 'vitest'

import { statusCodes } from '../../../../common/constants/status-codes.js'
import {
  addressBookPath,
  ADDRESS_FORM_LABELS,
  ADDRESS_ID,
  addressApiPath,
  addressPath,
  BACK_LINK,
  COUNTRIES,
  COUNTRIES_IN_FORM_ORDER,
  COUNTRY_OPTIONS,
  DESTINATION_TAB_PATH,
  ORIGIN_OR_CONSIGNOR_TAB_PATH,
  addressEditPath,
  expectationsForRecordLines,
  expectRedirectTo,
  expectServerErrorPage,
  getPage,
  getPageAsOtherOrganisation,
  interceptAddressBookRequest,
  INVALID_ADDRESS_PAYLOAD,
  MALFORMED_ADDRESS_ID,
  postPage,
  SELECTED_COUNTRY_OPTION,
  serveAddressBookServerError,
  serveAddressNotFound,
  serveAddressNotFoundForOtherOrganisation,
  serveStoredAddress,
  STORED_ADDRESS,
  STORED_DESTINATION_ADDRESS,
  VALID_ADDRESS_FIELDS,
  VALID_ADDRESS_RECORD
} from '../../../../common/test-helpers/address-book-requests.js'
import { recordCdpCheckedLines } from '../../../../common/test-helpers/ecs-log-lines.js'
import { expectAddressFormAutocomplete } from '../../../../common/test-helpers/expect-address-form-autocomplete.js'
import { expectAddressFormWidths } from '../../../../common/test-helpers/expect-address-form-widths.js'
import {
  expectSummaryAndFieldErrors,
  INVALID_ADDRESS_PAYLOAD_ERRORS,
  REQUIRED_MESSAGES
} from '../../../../common/test-helpers/expect-address-form-errors.js'
import { openEmptyAddressBookWithCookiesFrom } from '../../../../common/test-helpers/open-empty-address-book-with-cookies.js'
import { addressBookApi } from '../../../../common/test-helpers/real-mode.js'
import {
  textOf,
  textsOf
} from '../../../../common/test-helpers/rendered-text.js'
import { startRealModeServerServingCountries } from '../../../../common/test-helpers/test-server.js'
import { GB_COUNTRY } from '../address-countries.js'
import { FIELDS } from '../fields.js'
import { copy } from '../copy/copy.en.js'
import { pathWithReturn } from '../return-to.js'

const UPDATED_NAME = 'Updated Farm Ltd'
const UNOFFERED_COUNTRY_CODE = 'XX'
const FRANCE_CODE = 'FR'
const EVERY_SERVED_COUNTRY = 'every served country'
const UNITED_KINGDOM_ALONE = 'United Kingdom alone'
const RECOVERABLE_ERROR_MESSAGE =
  'Sorry, there is a problem with the service. Try again in a few minutes.'

const { expectInfoLine, expectRefusedCallErrorLine } =
  expectationsForRecordLines({ addressId: ADDRESS_ID })

const getEdit = (server, sessionId, returnTo) =>
  getPage(
    server,
    pathWithReturn(addressEditPath(ADDRESS_ID), returnTo),
    sessionId
  )

const postEdit = (server, sessionId, payload, returnTo) =>
  postPage(
    server,
    pathWithReturn(addressEditPath(ADDRESS_ID), returnTo),
    sessionId,
    payload
  )

const countryValuesOf = ($) =>
  $(COUNTRY_OPTIONS)
    .map((_, option) => $(option).attr('value'))
    .get()

const interceptUnwantedUpdate = () =>
  interceptAddressBookRequest('PUT', addressApiPath(ADDRESS_ID))

describe('GET /address-book/{addressId}/edit', () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)
  const { linesWithMessage } = recordCdpCheckedLines()

  test('Should head the page and title the browser Edit address and contact details', async () => {
    serveStoredAddress()

    const { result, statusCode } = await getEdit(getServer(), 'edit-get-title')

    expect(statusCode).toBe(statusCodes.ok)
    const $ = load(result)
    expect(textOf($, 'h1')).toBe('Edit address and contact details')
    expect(textOf($, 'head > title')).toBe(
      'Edit address and contact details - Import notification service - GOV.UK'
    )
  })

  test('Should ask for exactly the nine address fields in the add form order, prefilled, under the Address and Contact details headings, with no address type or roles control', async () => {
    serveStoredAddress()

    const { result } = await getEdit(getServer(), 'edit-get-labels')

    const $ = load(result)
    expect(textsOf($, 'form h2')).toEqual(['Address', 'Contact details'])
    expect(textsOf($, 'form label')).toEqual(ADDRESS_FORM_LABELS)
    expect(
      $('form input:not([type="hidden"]), form select')
        .map((_index, control) => $(control).attr('name'))
        .get()
    ).toEqual(FIELDS)
    expect({
      name: $('#name').val(),
      addressLine1: $('#addressLine1').val(),
      addressLine2: $('#addressLine2').val(),
      townOrCity: $('#townOrCity').val(),
      county: $('#county').val(),
      postcode: $('#postcode').val(),
      countryCode: $(SELECTED_COUNTRY_OPTION).attr('value'),
      email: $('#email').val(),
      phone: $('#phone').val()
    }).toEqual({
      name: STORED_ADDRESS.name,
      addressLine1: STORED_ADDRESS.addressLine1,
      addressLine2: STORED_ADDRESS.addressLine2,
      townOrCity: STORED_ADDRESS.townOrCity,
      county: STORED_ADDRESS.county,
      postcode: STORED_ADDRESS.postcode,
      countryCode: STORED_ADDRESS.countryCode,
      email: STORED_ADDRESS.email,
      phone: STORED_ADDRESS.phone
    })
  })

  test('Should lay out the fields at the add form widths', async () => {
    serveStoredAddress()

    const { result } = await getEdit(getServer(), 'edit-get-widths')

    expectAddressFormWidths(result)
  })

  test('Should set autocomplete on address lines, town, postcode, email and phone, and none on name, county and country', async () => {
    serveStoredAddress()

    const { result } = await getEdit(getServer(), 'edit-get-autocomplete')

    expectAddressFormAutocomplete(result)
  })

  test.each([
    [
      EVERY_SERVED_COUNTRY,
      'a place of origin and consignor address stored in France',
      { ...STORED_ADDRESS, countryCode: FRANCE_CODE },
      COUNTRIES_IN_FORM_ORDER
    ],
    [
      UNITED_KINGDOM_ALONE,
      'a consignee and place of destination address stored in the United Kingdom',
      STORED_DESTINATION_ADDRESS,
      [GB_COUNTRY]
    ]
  ])(
    'Should offer exactly %s by name, with no blank option and the stored country selected, for %s',
    async (_offered, _address, storedAddress, countriesOffered) => {
      serveStoredAddress(storedAddress)

      const { result } = await getEdit(
        getServer(),
        `edit-get-country-offered-${storedAddress.roles[0]}`
      )

      const $ = load(result)
      expect(countryValuesOf($)).toEqual(
        countriesOffered.map((country) => country.code)
      )
      expect(textsOf($, COUNTRY_OPTIONS)).toEqual(
        countriesOffered.map((country) => country.name)
      )
      expect($(SELECTED_COUNTRY_OPTION).attr('value')).toBe(
        storedAddress.countryCode
      )
    }
  )

  test.each([
    [
      EVERY_SERVED_COUNTRY,
      'a place of origin and consignor address stored in a country that is not served',
      { ...STORED_ADDRESS, countryCode: UNOFFERED_COUNTRY_CODE },
      COUNTRIES_IN_FORM_ORDER
    ],
    [
      UNITED_KINGDOM_ALONE,
      'a consignee and place of destination address stored in France',
      { ...STORED_DESTINATION_ADDRESS, countryCode: FRANCE_CODE },
      [GB_COUNTRY]
    ]
  ])(
    'Should open on one blank option then %s, with no country selected, for %s',
    async (_offered, _address, storedAddress, countriesOffered) => {
      serveStoredAddress(storedAddress)

      const { result } = await getEdit(
        getServer(),
        `edit-get-country-unoffered-${storedAddress.roles[0]}`
      )

      const $ = load(result)
      expect(countryValuesOf($)).toEqual([
        '',
        ...countriesOffered.map((country) => country.code)
      ])
      expect(textOf($, $(COUNTRY_OPTIONS).first())).toBe(
        copy.form.countryPlaceholder
      )
      expect($(SELECTED_COUNTRY_OPTION)).toHaveLength(0)
    }
  )

  test('Should link Back to the address view page when the edit was opened with no return', async () => {
    serveStoredAddress()

    const { result } = await getEdit(getServer(), 'edit-get-back-default')

    expect(load(result)(BACK_LINK).attr('href')).toBe(addressPath(ADDRESS_ID))
  })

  test('Should link Back to the page the edit was opened from', async () => {
    serveStoredAddress()

    const { result } = await getEdit(getServer(), 'edit-get-back-return', '/')

    expect(load(result)(BACK_LINK).attr('href')).toBe('/')
  })

  test('Should redirect to the address book when the address is unknown', async () => {
    serveAddressNotFound(ADDRESS_ID)

    expectRedirectTo(
      await getEdit(getServer(), 'edit-get-unknown'),
      addressBookPath()
    )
    expectInfoLine(
      linesWithMessage,
      'Address not live, redirecting away from its edit page'
    )
  })

  test('Should redirect to the address book when the address was deleted', async () => {
    serveStoredAddress({ ...STORED_ADDRESS, deleted: true })

    expectRedirectTo(
      await getEdit(getServer(), 'edit-get-deleted'),
      addressBookPath()
    )
  })

  test("Should redirect to the address book for another organisation's address", async () => {
    const scope = serveAddressNotFoundForOtherOrganisation(ADDRESS_ID)

    const response = await getPageAsOtherOrganisation(
      getServer(),
      addressEditPath(ADDRESS_ID),
      'edit-get-other-organisation'
    )

    expect(scope.isDone()).toBe(true)
    expectRedirectTo(response, addressBookPath())
  })

  test('Should redirect to the address book for a malformed address id without reaching the address book', async () => {
    const lookup = interceptAddressBookRequest(
      'GET',
      addressApiPath(MALFORMED_ADDRESS_ID)
    )

    const response = await getPage(
      getServer(),
      addressEditPath(MALFORMED_ADDRESS_ID),
      'edit-get-malformed'
    )

    expectRedirectTo(response, addressBookPath())
    lookup.expectNotSent()
  })

  test('Should redirect to the page the edit was opened from when the address is unknown', async () => {
    serveAddressNotFound(ADDRESS_ID)

    expectRedirectTo(
      await getEdit(getServer(), 'edit-get-unknown-return', '/'),
      '/'
    )
  })

  test("Should redirect to the address book when the address is unknown and the return is the address's own page", async () => {
    serveAddressNotFound(ADDRESS_ID)

    expectRedirectTo(
      await getEdit(
        getServer(),
        'edit-get-unknown-own-page',
        addressPath(ADDRESS_ID)
      ),
      addressBookPath()
    )
  })

  test('Should return 500 when the address book cannot be reached', async () => {
    serveAddressBookServerError(addressApiPath(ADDRESS_ID))

    expectServerErrorPage(await getEdit(getServer(), 'edit-get-500'))
    expectRefusedCallErrorLine(
      linesWithMessage,
      'Failed to load address for edit',
      'get-address'
    )
  })
})

describe('POST /address-book/{addressId}/edit', () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)
  const { linesWithMessage } = recordCdpCheckedLines()

  test("Should send the edited fields with the stored roles and no address type, ignoring any posted roles, and redirect to the address's tab", async () => {
    serveStoredAddress()
    let sent
    const scope = addressBookApi()
      .put(addressApiPath(ADDRESS_ID), (body) => {
        sent = body
        return true
      })
      .reply(200, { ...STORED_ADDRESS, name: UPDATED_NAME })

    const response = await postEdit(getServer(), 'edit-post-success', {
      ...VALID_ADDRESS_FIELDS,
      name: UPDATED_NAME,
      roles: 'IMPORTER'
    })

    expectRedirectTo(response, ORIGIN_OR_CONSIGNOR_TAB_PATH)
    expect(scope.isDone()).toBe(true)
    expect(sent).toEqual({ ...VALID_ADDRESS_RECORD, name: UPDATED_NAME })
  })

  test('Should show the address book banner naming the address as the address book returns it', async () => {
    serveStoredAddress()
    addressBookApi()
      .put(addressApiPath(ADDRESS_ID))
      .reply(200, { ...STORED_ADDRESS, name: 'GREEN VALLEY FARM' })

    const { headers } = await postEdit(getServer(), 'edit-post-banner', {
      ...VALID_ADDRESS_FIELDS,
      name: 'green valley farm'
    })

    const listResponse = await openEmptyAddressBookWithCookiesFrom(
      getServer(),
      'edit-post-banner',
      headers
    )
    expect(
      load(listResponse.result)('.govuk-notification-banner').text()
    ).toContain('GREEN VALLEY FARM address updated')
  })

  test('Should re-render the form with the posted email and the summary links when the data is invalid', async () => {
    serveStoredAddress()

    const { result, statusCode } = await postEdit(
      getServer(),
      'edit-post-invalid',
      INVALID_ADDRESS_PAYLOAD
    )

    expect(statusCode).toBe(statusCodes.badRequest)
    expect(result).toContain('There is a problem')
    const $ = load(result)
    expectSummaryAndFieldErrors($, INVALID_ADDRESS_PAYLOAD_ERRORS)
    expect($('head > title').text()).toContain(
      'Error: Edit address and contact details'
    )
    expect($('#email').val()).toBe(INVALID_ADDRESS_PAYLOAD.email)
  })

  test('Should show the name, postcode, country and phone messages and send nothing when those are cleared on an address whose stored country is not offered', async () => {
    serveStoredAddress({
      ...STORED_ADDRESS,
      countryCode: UNOFFERED_COUNTRY_CODE
    })
    const update = interceptUnwantedUpdate()

    const { result, statusCode } = await postEdit(
      getServer(),
      'edit-post-four-blanks-unoffered',
      {
        ...VALID_ADDRESS_FIELDS,
        name: '',
        postcode: '',
        countryCode: '',
        phone: ''
      }
    )

    expect(statusCode).toBe(statusCodes.badRequest)
    expectSummaryAndFieldErrors(load(result), [
      ['name', REQUIRED_MESSAGES.name],
      ['postcode', REQUIRED_MESSAGES.postcode],
      ['countryCode', REQUIRED_MESSAGES.countryCode],
      ['phone', REQUIRED_MESSAGES.phone]
    ])
    update.expectNotSent()
  })

  test('Should redirect to the address book and send nothing when the address is not live', async () => {
    serveAddressNotFound(ADDRESS_ID)
    const update = interceptUnwantedUpdate()

    expectRedirectTo(
      await postEdit(getServer(), 'edit-post-not-live', VALID_ADDRESS_FIELDS),
      addressBookPath()
    )
    update.expectNotSent()
    expectInfoLine(linesWithMessage, 'Address not live, nothing updated')
  })

  test('Should redirect to the page the edit was opened from when the address is not live', async () => {
    serveAddressNotFound(ADDRESS_ID)

    expectRedirectTo(
      await postEdit(
        getServer(),
        'edit-post-not-live-return',
        VALID_ADDRESS_FIELDS,
        '/'
      ),
      '/'
    )
  })

  test('Should redirect to the address book when the address is deleted between the read and the update', async () => {
    serveStoredAddress()
    const scope = addressBookApi()
      .put(addressApiPath(ADDRESS_ID))
      .reply(404, { message: 'Not found' })

    expectRedirectTo(
      await postEdit(getServer(), 'edit-post-update-404', VALID_ADDRESS_FIELDS),
      addressBookPath()
    )
    expect(scope.isDone()).toBe(true)
    expectInfoLine(linesWithMessage, 'Address already gone when updated')
  })

  test('Should show the recoverable-error banner, keep the posted values and send nothing when the live read fails with a server error', async () => {
    serveAddressBookServerError(addressApiPath(ADDRESS_ID))
    const update = interceptUnwantedUpdate()

    const { result, statusCode } = await postEdit(
      getServer(),
      'edit-post-live-read-500',
      { ...VALID_ADDRESS_FIELDS, name: UPDATED_NAME }
    )

    expect(statusCode).toBe(statusCodes.internalServerError)
    expect(result).toContain('govuk-notification-banner')
    expect(result).toContain(RECOVERABLE_ERROR_MESSAGE)
    expect(load(result)('#name').val()).toBe(UPDATED_NAME)
    update.expectNotSent()
  })

  test('Should go to the view page on Cancel with no return, sending nothing', async () => {
    const update = interceptUnwantedUpdate()

    expectRedirectTo(
      await postEdit(getServer(), 'edit-post-cancel', { cancel: 'true' }),
      addressPath(ADDRESS_ID)
    )
    update.expectNotSent()
  })

  test('Should go to the page the edit was opened from on Cancel, sending nothing', async () => {
    const update = interceptUnwantedUpdate()

    expectRedirectTo(
      await postEdit(
        getServer(),
        'edit-post-cancel-return',
        { cancel: 'true' },
        '/'
      ),
      '/'
    )
    update.expectNotSent()
  })
})

describe('POST /address-book/{addressId}/edit with the countries each address offers', () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)
  const { linesWithMessage } = recordCdpCheckedLines()

  test.each([
    [
      'a place of origin and consignor address',
      'a country the reference data does not list',
      EVERY_SERVED_COUNTRY,
      STORED_ADDRESS,
      UNOFFERED_COUNTRY_CODE,
      COUNTRIES_IN_FORM_ORDER
    ],
    [
      'a consignee and place of destination address',
      'France, a country other than United Kingdom',
      UNITED_KINGDOM_ALONE,
      STORED_DESTINATION_ADDRESS,
      FRANCE_CODE,
      [GB_COUNTRY]
    ]
  ])(
    'Should refuse, for %s, %s with Select a country, send nothing and list one blank option then %s',
    async (
      _address,
      _postedCountry,
      _offered,
      storedAddress,
      postedCountryCode,
      countriesOffered
    ) => {
      const scope = serveStoredAddress(storedAddress)
      const update = interceptUnwantedUpdate()

      const { result, statusCode } = await postEdit(
        getServer(),
        `edit-post-country-unoffered-${storedAddress.roles[0]}`,
        { ...VALID_ADDRESS_FIELDS, countryCode: postedCountryCode }
      )

      expect(statusCode).toBe(statusCodes.badRequest)
      expect(scope.isDone()).toBe(true)
      update.expectNotSent()
      const $ = load(result)
      expect(textOf($, '.govuk-error-summary a[href="#countryCode"]')).toBe(
        REQUIRED_MESSAGES.countryCode
      )
      expect($('#countryCode-error').text()).toContain(
        REQUIRED_MESSAGES.countryCode
      )
      expect(countryValuesOf($)).toEqual([
        '',
        ...countriesOffered.map((country) => country.code)
      ])
    }
  )

  test.each([
    [
      EVERY_SERVED_COUNTRY,
      'a place of origin and consignor address',
      STORED_ADDRESS,
      COUNTRIES_IN_FORM_ORDER
    ],
    [
      UNITED_KINGDOM_ALONE,
      'a consignee and place of destination address',
      STORED_DESTINATION_ADDRESS,
      [GB_COUNTRY]
    ]
  ])(
    'Should show the recoverable-error banner, keep the posted values and offer %s when the address book rejects the update of %s with a server error',
    async (_offered, _address, storedAddress, countriesOffered) => {
      serveStoredAddress(storedAddress)
      addressBookApi()
        .put(addressApiPath(ADDRESS_ID))
        .reply(statusCodes.serviceUnavailable, {
          title: 'Service Unavailable'
        })

      const { result, statusCode } = await postEdit(
        getServer(),
        `edit-post-500-${storedAddress.roles[0]}`,
        {
          ...VALID_ADDRESS_FIELDS,
          name: UPDATED_NAME
        }
      )

      expect(statusCode).toBe(statusCodes.internalServerError)
      expect(result).toContain('govuk-notification-banner')
      expect(result).toContain(RECOVERABLE_ERROR_MESSAGE)
      const $ = load(result)
      expect($('#name').val()).toBe(UPDATED_NAME)
      expect(countryValuesOf($)).toEqual(
        countriesOffered.map((country) => country.code)
      )
      expectRefusedCallErrorLine(
        linesWithMessage,
        'Failed to read or update address',
        'update-address'
      )
    }
  )
})

describe('POST /address-book/{addressId}/edit when the address book rejects the update as invalid', () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)
  const { linesWithMessage } = recordCdpCheckedLines()

  test('Should show the address book field errors, keep the posted values and log the "Address book refused the address update" warn line when the address book rejects the update as invalid', async () => {
    const emailFormatError = 'Enter an email address in the correct format'
    serveStoredAddress()
    addressBookApi()
      .put(addressApiPath(ADDRESS_ID))
      .reply(statusCodes.badRequest, {
        type: 'https://api.cdp.defra.cloud/problems/validation-error',
        errors: { email: [emailFormatError] }
      })

    const { result, statusCode } = await postEdit(
      getServer(),
      'edit-post-api-400',
      {
        ...VALID_ADDRESS_FIELDS,
        name: UPDATED_NAME
      }
    )

    expect(statusCode).toBe(statusCodes.badRequest)
    expect(result).toContain(emailFormatError)
    expect(load(result)('#name').val()).toBe(UPDATED_NAME)
    expectRefusedCallErrorLine(
      linesWithMessage,
      'Address book refused the address update',
      'update-address',
      {
        level: 'warn',
        status: statusCodes.badRequest,
        statusText: 'Bad Request'
      }
    )
  })
})

describe('POST /address-book/{addressId}/edit for a destination address', () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)

  test('Should send United Kingdom with the stored consignee and place of destination roles, redirect to the destination tab and show the updated banner', async () => {
    serveStoredAddress(STORED_DESTINATION_ADDRESS)
    let sent
    addressBookApi()
      .put(addressApiPath(ADDRESS_ID), (body) => {
        sent = body
        return true
      })
      .reply(200, { ...STORED_DESTINATION_ADDRESS, name: UPDATED_NAME })

    const response = await postPage(
      getServer(),
      addressEditPath(ADDRESS_ID),
      'edit-post-destination',
      { ...VALID_ADDRESS_FIELDS, name: UPDATED_NAME }
    )

    expectRedirectTo(response, DESTINATION_TAB_PATH)
    expect(sent).toMatchObject({
      countryCode: GB_COUNTRY.code,
      roles: STORED_DESTINATION_ADDRESS.roles
    })
    const listResponse = await openEmptyAddressBookWithCookiesFrom(
      getServer(),
      'edit-post-destination',
      response.headers
    )
    expect(
      load(listResponse.result)('.govuk-notification-banner').text()
    ).toContain(`${UPDATED_NAME} address updated`)
  })
})
