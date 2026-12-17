import { load } from 'cheerio'
import { describe, expect, test } from 'vitest'

import { config } from '../../../../../config/config.js'
import { statusCodes } from '../../../../common/constants/status-codes.js'
import {
  addressBookPath,
  ADDRESS_FORM_LABELS,
  ADDRESS_ID,
  addressApiPath,
  addressPath,
  BACK_LINK,
  COUNTRIES,
  DESTINATION_TAB_PATH,
  ORIGIN_OR_CONSIGNOR_TAB_PATH,
  addressDeletePath,
  addressEditPath,
  expectationsForRecordLines,
  expectRedirectTo,
  expectServerErrorPage,
  getPage,
  getPageAsOtherOrganisation,
  interceptAddressBookRequest,
  MALFORMED_ADDRESS_ID,
  ORGANISATION_ID_HEADER,
  OTHER_ORGANISATION_ID,
  serveAddressBookServerError,
  serveAddressNotFound,
  serveAddressNotFoundForOtherOrganisation,
  serveStoredAddress,
  serveTransporterNotFound,
  STORED_ADDRESS,
  STORED_DESTINATION_ADDRESS
} from '../../../../common/test-helpers/address-book-requests.js'
import { addressBookApi } from '../../../../common/test-helpers/real-mode.js'
import {
  textOf,
  textsOf
} from '../../../../common/test-helpers/rendered-text.js'
import { recordCdpCheckedLines } from '../../../../common/test-helpers/ecs-log-lines.js'
import { ORGANISATION_ID } from '../../../../common/test-helpers/session-auth.js'
import { startRealModeServerServingCountries } from '../../../../common/test-helpers/test-server.js'
import { pathWithReturn } from '../return-to.js'
import { buildRows } from './view.controller.js'

const UK_NAME = 'United Kingdom'

const { expectInfoLine, expectRefusedCallErrorLine } =
  expectationsForRecordLines({ addressId: ADDRESS_ID })
const INS_HOME = '/'
const BUTTON_GROUP = '.govuk-button-group'
const SUMMARY_LIST_KEY = '.govuk-summary-list__key'
const SUMMARY_LIST_VALUE = '.govuk-summary-list__value'

const ADDRESS_LINE_2_LABEL = 'Address line 2 (optional)'
const COUNTY_LABEL = 'County (optional)'

const STORED_ADDRESS_ROW_VALUES = [
  STORED_ADDRESS.name,
  STORED_ADDRESS.addressLine1,
  STORED_ADDRESS.addressLine2,
  STORED_ADDRESS.townOrCity,
  STORED_ADDRESS.county,
  STORED_ADDRESS.postcode,
  UK_NAME,
  STORED_ADDRESS.email,
  STORED_ADDRESS.phone
]

describe('#buildRows', () => {
  test('Should leave out address line 2 and county when the address has neither', () => {
    const rows = buildRows(
      { ...STORED_ADDRESS, addressLine2: '', county: null },
      UK_NAME
    )

    expect(rows.map((row) => row.key.text)).toEqual(
      ADDRESS_FORM_LABELS.filter(
        (label) => label !== ADDRESS_LINE_2_LABEL && label !== COUNTY_LABEL
      )
    )
  })

  test('Should leave out address line 2 when it is only whitespace', () => {
    const rows = buildRows({ ...STORED_ADDRESS, addressLine2: '   ' }, UK_NAME)

    expect(rows.map((row) => row.key.text)).toEqual(
      ADDRESS_FORM_LABELS.filter((label) => label !== ADDRESS_LINE_2_LABEL)
    )
  })

  test('Should render one row per address field with its label and value, address line 2 and county marked optional', () => {
    const rows = buildRows(STORED_ADDRESS, UK_NAME)

    expect(rows.map((row) => row.key.text)).toEqual(ADDRESS_FORM_LABELS)
    expect(rows.map((row) => row.value.text)).toEqual(STORED_ADDRESS_ROW_VALUES)
  })
})

describe('GET /address-book/{addressId}', () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)
  const { linesWithMessage } = recordCdpCheckedLines()

  test("Should show the signed-in organisation's address field by field with the country by name", async () => {
    const scope = addressBookApi()
      .get(addressApiPath(ADDRESS_ID))
      .matchHeader(ORGANISATION_ID_HEADER, ORGANISATION_ID)
      .reply(statusCodes.ok, STORED_ADDRESS)

    const { result, statusCode } = await getPage(
      getServer(),
      addressPath(ADDRESS_ID),
      'view-get'
    )

    expect(statusCode).toBe(statusCodes.ok)
    expect(scope.isDone()).toBe(true)
    const $ = load(result)
    expect(textsOf($, SUMMARY_LIST_KEY)).toEqual(ADDRESS_FORM_LABELS)
    expect(textsOf($, SUMMARY_LIST_VALUE)).toEqual(STORED_ADDRESS_ROW_VALUES)
  })

  test('Should show Edit as a secondary button and Delete as a warning button in the button group', async () => {
    serveStoredAddress()

    const { result } = await getPage(
      getServer(),
      addressPath(ADDRESS_ID),
      'view-get-buttons'
    )

    const group = load(result)(BUTTON_GROUP)
    const editLink = group.find(`a[href="${addressEditPath(ADDRESS_ID)}"]`)
    const deleteLink = group.find(`a[href="${addressDeletePath(ADDRESS_ID)}"]`)
    expect(editLink).toHaveLength(1)
    expect(editLink.hasClass('govuk-button--secondary')).toBe(true)
    expect(deleteLink).toHaveLength(1)
    expect(deleteLink.hasClass('govuk-button--warning')).toBe(true)
  })

  test('Should title the page with the address name', async () => {
    serveStoredAddress()

    const { result } = await getPage(
      getServer(),
      addressPath(ADDRESS_ID),
      'view-get-title'
    )

    expect(textOf(load(result), 'head > title')).toBe(
      `${STORED_ADDRESS.name} - Import notification service - GOV.UK`
    )
  })

  test.each([
    [
      'an origin and consignor address',
      STORED_ADDRESS,
      ORIGIN_OR_CONSIGNOR_TAB_PATH
    ],
    [
      'a destination and consignee address',
      STORED_DESTINATION_ADDRESS,
      DESTINATION_TAB_PATH
    ],
    [
      'an importer address',
      { ...STORED_ADDRESS, roles: ['IMPORTER'] },
      DESTINATION_TAB_PATH
    ]
  ])(
    'Should link Back to the tab of its roles for %s',
    async (_name, address, tabPath) => {
      serveStoredAddress(address)

      const { result } = await getPage(
        getServer(),
        addressPath(ADDRESS_ID),
        'view-get-back-tab'
      )

      expect(load(result)(BACK_LINK).attr('href')).toBe(tabPath)
    }
  )

  test('Should redirect to the address book when neither an address nor a transporter is live at that id', async () => {
    serveAddressNotFound(ADDRESS_ID)
    serveTransporterNotFound(ADDRESS_ID)

    expectRedirectTo(
      await getPage(getServer(), addressPath(ADDRESS_ID), 'view-not-found'),
      addressBookPath()
    )
    expectInfoLine(
      linesWithMessage,
      'No address is live at this id, redirecting away from its view page'
    )
  })

  test("Should redirect to the address book for another organisation's address", async () => {
    const scope = serveAddressNotFoundForOtherOrganisation(ADDRESS_ID)
    serveTransporterNotFound(ADDRESS_ID, OTHER_ORGANISATION_ID)

    const response = await getPageAsOtherOrganisation(
      getServer(),
      addressPath(ADDRESS_ID),
      'view-other-org'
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
      addressPath(MALFORMED_ADDRESS_ID),
      'view-bad-id'
    )

    expectRedirectTo(response, addressBookPath())
    lookup.expectNotSent()
  })

  test('Should redirect to the address book for soft-deleted tombstones', async () => {
    serveStoredAddress({ ...STORED_ADDRESS, deleted: true })
    serveTransporterNotFound(ADDRESS_ID)

    expectRedirectTo(
      await getPage(getServer(), addressPath(ADDRESS_ID), 'view-get-tombstone'),
      addressBookPath()
    )
  })

  test('Should return 500 when the address book cannot be reached', async () => {
    serveAddressBookServerError(addressApiPath(ADDRESS_ID))

    expectServerErrorPage(
      await getPage(getServer(), addressPath(ADDRESS_ID), 'view-get-500')
    )
    expectRefusedCallErrorLine(
      linesWithMessage,
      'Failed to load the address book entry',
      'get-address'
    )
  })
})

describe('GET /address-book/{addressId} with a return', () => {
  const getServer = startRealModeServerServingCountries(COUNTRIES)

  test('Should link Back to an INS return and carry it on Edit and Delete', async () => {
    serveStoredAddress()

    const { result, statusCode } = await getPage(
      getServer(),
      pathWithReturn(addressPath(ADDRESS_ID), INS_HOME),
      'view-return-ins'
    )

    expect(statusCode).toBe(statusCodes.ok)
    const $ = load(result)
    expect($(BACK_LINK).attr('href')).toBe(INS_HOME)
    const group = $(BUTTON_GROUP)
    expect(
      group.find(
        `a[href="${pathWithReturn(addressEditPath(ADDRESS_ID), INS_HOME)}"]`
      )
    ).toHaveLength(1)
    expect(
      group.find(
        `a[href="${pathWithReturn(addressDeletePath(ADDRESS_ID), INS_HOME)}"]`
      )
    ).toHaveLength(1)
  })

  test("Should point Back at the address's tab for a return to the address's own page", async () => {
    serveStoredAddress(STORED_DESTINATION_ADDRESS)

    const { result, statusCode } = await getPage(
      getServer(),
      pathWithReturn(addressPath(ADDRESS_ID), addressPath(ADDRESS_ID)),
      'view-return-own-page'
    )

    expect(statusCode).toBe(statusCodes.ok)
    expect(load(result)(BACK_LINK).attr('href')).toBe(DESTINATION_TAB_PATH)
  })

  test('Should link Back to a return on the animals frontend origin', async () => {
    const animalsUrl = `${new URL(config.get('tradeImportsAnimalsFrontend.baseUrl')).origin}/live-animals/notifications/abc`
    serveStoredAddress()

    const { result, statusCode } = await getPage(
      getServer(),
      pathWithReturn(addressPath(ADDRESS_ID), animalsUrl),
      'view-return-animals'
    )

    expect(statusCode).toBe(statusCodes.ok)
    expect(load(result)(BACK_LINK).attr('href')).toBe(animalsUrl)
  })

  test("Should point Back at the address's tab and carry no return for a return on another origin", async () => {
    serveStoredAddress()

    const { result, statusCode } = await getPage(
      getServer(),
      `${addressPath(ADDRESS_ID)}?return=https%3A%2F%2Fevil.example%2F`,
      'view-return-other-origin'
    )

    expect(statusCode).toBe(statusCodes.ok)
    const $ = load(result)
    expect($(BACK_LINK).attr('href')).toBe(ORIGIN_OR_CONSIGNOR_TAB_PATH)
    expect(result).not.toContain('?return')
  })

  test('Should redirect to an honoured return when the address is not found', async () => {
    serveAddressNotFound(ADDRESS_ID)
    serveTransporterNotFound(ADDRESS_ID)

    expectRedirectTo(
      await getPage(
        getServer(),
        pathWithReturn(addressPath(ADDRESS_ID), INS_HOME),
        'view-return-not-found'
      ),
      INS_HOME
    )
  })

  test('Should redirect to an honoured return for a malformed address id', async () => {
    expectRedirectTo(
      await getPage(
        getServer(),
        pathWithReturn(addressPath(MALFORMED_ADDRESS_ID), INS_HOME),
        'view-return-bad-id'
      ),
      INS_HOME
    )
  })

  test.each([
    ['%2F%E2%82%AC', '/%E2%82%AC'],
    ['%2Fa%00b', '/a%00b']
  ])(
    'Should redirect a malformed address id to a return of %s percent-encoded as %s',
    async (encoded, location) => {
      expectRedirectTo(
        await getPage(
          getServer(),
          `${addressPath(MALFORMED_ADDRESS_ID)}?return=${encoded}`,
          'view-return-encoded'
        ),
        location
      )
    }
  )
})
