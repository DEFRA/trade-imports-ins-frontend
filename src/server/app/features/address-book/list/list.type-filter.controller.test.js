import { describe, expect, test } from 'vitest'

import { statusCodes } from '../../../../common/constants/status-codes.js'
import {
  addressBookPath,
  pageOf
} from '../../../../common/test-helpers/address-book-requests.js'
import {
  ecsError,
  ecsLine,
  recordEcsLogLines
} from '../../../../common/test-helpers/ecs-log-lines.js'
import { ORGANISATION_ID } from '../../../../common/test-helpers/session-auth.js'
import { ADDRESS_TYPES } from '../../../services/address-book/index.js'
import {
  greenFarmAddress,
  highlandAddress,
  highlandTransporter,
  parisDepotAddress,
  resultsLineOf,
  rowCellsOf,
  startServerWithPageReader,
  addressBookUnavailableError,
  stubAddressBookUnavailable,
  stubAddressPage,
  stubTransporterPage,
  typeSelectStateOf
} from './list.test-support.js'

const SELECT_ONE = 'Select one'
const IMPORTER_OPTION = 'Importer'
const ONE_MATCH_LINE = 'Showing 1-1 of 1'
const IGNORED_FILTER_VALUE_MESSAGE =
  'Address book list ignored a filter value the tab does not offer'
const LOAD_FAILED_MESSAGE = 'Failed to load address book'

const ignoredFilterValueLine = (addressType, typeFilterParam, requestedValue) =>
  ecsLine({
    level: 'info',
    message: IGNORED_FILTER_VALUE_MESSAGE,
    fields: {
      tenant: {
        id: ORGANISATION_ID,
        message: `addressType ${addressType}, typeFilterParam ${typeFilterParam}, requestedTypeFilterValue ${requestedValue}`
      }
    }
  })

describe('#addressBookListTypeFilter', () => {
  const readPage = startServerWithPageReader()
  const { linesWithMessage: loggedWith } = recordEcsLogLines()

  test.each([
    [
      ADDRESS_TYPES.ORIGIN_OR_CONSIGNOR,
      [SELECT_ONE, 'Place of Origin', 'Consignor']
    ],
    [
      ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER,
      [SELECT_ONE, 'Consignee', 'Importer', 'Place of Destination']
    ]
  ])(
    'offers the Type select the options of the %s tab only, led by Select one with no value',
    async (addressType, optionTexts) => {
      stubAddressPage(
        { page: '1', tabAddressType: addressType },
        pageOf([highlandAddress])
      )

      const { $ } = await readPage(
        `${addressBookPath()}?addressType=${addressType}`,
        'list-type-options'
      )

      expect(typeSelectStateOf($)).toEqual({
        label: 'Type',
        optionTexts,
        emptyValueTexts: [SELECT_ONE],
        selectedTexts: []
      })
    }
  )

  test('offers the Type select the options of the Transporter tab only, led by Select one with no value, Commercial before Private', async () => {
    stubTransporterPage({ page: '1' }, pageOf([highlandTransporter]))

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=${ADDRESS_TYPES.TRANSPORTER}`,
      'list-type-options-transporter'
    )

    expect(typeSelectStateOf($)).toEqual({
      label: 'Type',
      optionTexts: [SELECT_ONE, 'Commercial', 'Private'],
      emptyValueTexts: [SELECT_ONE],
      selectedTexts: []
    })
  })

  test('asks the address book for the chosen transporter type and shows it chosen', async () => {
    const scope = stubTransporterPage(
      { page: '1', type: 'COMMERCIAL' },
      pageOf([highlandTransporter])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=${ADDRESS_TYPES.TRANSPORTER}&type=COMMERCIAL`,
      'list-transporter-type-honoured'
    )

    expect(scope.isDone()).toBe(true)
    expect(typeSelectStateOf($).selectedTexts).toEqual(['Commercial'])
  })

  test('asks the address book for the role the tab offers and shows it chosen', async () => {
    const scope = stubAddressPage(
      {
        page: '1',
        tabAddressType: ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER,
        role: 'IMPORTER'
      },
      pageOf([highlandAddress])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=${ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER}&role=IMPORTER`,
      'list-role-honoured'
    )

    expect(scope.isDone()).toBe(true)
    expect(typeSelectStateOf($).selectedTexts).toEqual([IMPORTER_OPTION])
  })

  test.each([
    ['a role another tab offers', '?role=IMPORTER'],
    ['an unknown role', '?role=TRANSPORTER'],
    ['an empty role', '?role=']
  ])(
    'asks the address book for no role and shows Select one for %s',
    async (_description, query) => {
      const scope = stubAddressPage({ page: '1' }, pageOf([highlandAddress]))

      const { $ } = await readPage(
        `${addressBookPath()}${query}`,
        'list-role-not-honoured'
      )

      expect(scope.isDone()).toBe(true)
      expect(typeSelectStateOf($).selectedTexts).toEqual([])
    }
  )

  test('lists the whole Destination tab with no Type selected for a role the Destination tab does not offer, and logs the ignored role once', async () => {
    const scope = stubAddressPage(
      {
        page: '1',
        tabAddressType: ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER
      },
      pageOf([highlandAddress])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&role=CONSIGNOR`,
      'list-role-of-another-tab'
    )

    expect(scope.isDone()).toBe(true)
    expect(resultsLineOf($)).toBe(ONE_MATCH_LINE)
    expect(typeSelectStateOf($).selectedTexts).toEqual([])
    expect(loggedWith(IGNORED_FILTER_VALUE_MESSAGE)).toEqual([
      ignoredFilterValueLine(
        ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER,
        'role',
        'CONSIGNOR'
      )
    ])
  })

  test('lists the whole Transporter tab with no Type selected for a type the tab does not offer, and logs the ignored value once', async () => {
    const scope = stubTransporterPage(
      { page: '1' },
      pageOf([highlandTransporter])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=TRANSPORTER&type=UNSUPPORTED_TYPE`,
      'list-type-of-unsupported-value'
    )

    expect(scope.isDone()).toBe(true)
    expect(resultsLineOf($)).toBe(ONE_MATCH_LINE)
    expect(typeSelectStateOf($).selectedTexts).toEqual([])
    expect(loggedWith(IGNORED_FILTER_VALUE_MESSAGE)).toEqual([
      ignoredFilterValueLine(
        ADDRESS_TYPES.TRANSPORTER,
        'type',
        'UNSUPPORTED_TYPE'
      )
    ])
  })

  test('offers the Type select of the tab, with the chosen Type selected, on the page shown when the address book cannot be reached', async () => {
    const scope = stubAddressBookUnavailable({
      tabAddressType: ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER,
      role: 'IMPORTER'
    })

    const { $, statusCode } = await readPage(
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&role=IMPORTER`,
      'list-role-address-book-unavailable'
    )

    expect(statusCode).toBe(statusCodes.internalServerError)
    expect(scope.isDone()).toBe(true)
    expect(typeSelectStateOf($)).toEqual({
      label: 'Type',
      optionTexts: [
        SELECT_ONE,
        'Consignee',
        IMPORTER_OPTION,
        'Place of Destination'
      ],
      emptyValueTexts: [SELECT_ONE],
      selectedTexts: [IMPORTER_OPTION]
    })
  })

  test('offers the Type select of the Transporter tab, with the chosen Type selected, on the page shown when the address book cannot be reached', async () => {
    const scope = stubAddressBookUnavailable({
      tabAddressType: ADDRESS_TYPES.TRANSPORTER,
      type: 'COMMERCIAL'
    })

    const { $, statusCode } = await readPage(
      `${addressBookPath()}?addressType=TRANSPORTER&type=COMMERCIAL`,
      'list-transporter-type-address-book-unavailable'
    )

    expect(statusCode).toBe(statusCodes.internalServerError)
    expect(scope.isDone()).toBe(true)
    expect(typeSelectStateOf($)).toEqual({
      label: 'Type',
      optionTexts: [SELECT_ONE, 'Commercial', 'Private'],
      emptyValueTexts: [SELECT_ONE],
      selectedTexts: ['Commercial']
    })
    expect(loggedWith(LOAD_FAILED_MESSAGE)).toEqual([
      ecsLine({
        level: 'error',
        message: LOAD_FAILED_MESSAGE,
        fields: {
          error: ecsError(
            addressBookUnavailableError({
              tabAddressType: ADDRESS_TYPES.TRANSPORTER
            })
          ),
          tenant: {
            id: ORGANISATION_ID,
            message: `addressType ${ADDRESS_TYPES.TRANSPORTER}, typeFilterValue COMMERCIAL`
          }
        }
      })
    ])
  })
})

describe('#addressBookListTypeFilter links', () => {
  const readPage = startServerWithPageReader()

  test('links each page shown with the selected tab, the search term, the role and the page number only', async () => {
    const scope = stubAddressPage(
      {
        page: '2',
        q: 'green',
        tabAddressType: ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER,
        role: 'IMPORTER'
      },
      pageOf([greenFarmAddress], {
        page: 2,
        totalItems: 30,
        totalPages: 4
      })
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&q=green&role=IMPORTER&page=2`,
      'list-role-page-2'
    )

    expect(scope.isDone()).toBe(true)
    expect(
      $('.govuk-pagination__item a')
        .map((_, link) => $(link).attr('href'))
        .get()
    ).toEqual([
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&q=green&role=IMPORTER`,
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&q=green&role=IMPORTER&page=2`,
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&q=green&role=IMPORTER&page=3`,
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&q=green&role=IMPORTER&page=4`
    ])
  })

  test('links each page shown with the Transporter tab, the search term, the chosen type and the page number only', async () => {
    const scope = stubTransporterPage(
      { page: '2', q: 'green', type: 'COMMERCIAL' },
      pageOf([highlandTransporter], {
        page: 2,
        totalItems: 30,
        totalPages: 4
      })
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=TRANSPORTER&q=green&type=COMMERCIAL&page=2`,
      'list-transporter-type-page-2'
    )

    expect(scope.isDone()).toBe(true)
    expect(
      $('.govuk-pagination__item a')
        .map((_, link) => $(link).attr('href'))
        .get()
    ).toEqual([
      `${addressBookPath()}?addressType=TRANSPORTER&q=green&type=COMMERCIAL`,
      `${addressBookPath()}?addressType=TRANSPORTER&q=green&type=COMMERCIAL&page=2`,
      `${addressBookPath()}?addressType=TRANSPORTER&q=green&type=COMMERCIAL&page=3`,
      `${addressBookPath()}?addressType=TRANSPORTER&q=green&type=COMMERCIAL&page=4`
    ])
  })

  test('links Clear search on the Transporter tab to the tab with the chosen type kept and no search', async () => {
    const scope = stubTransporterPage(
      { page: '1', q: 'green', type: 'COMMERCIAL' },
      pageOf([highlandTransporter])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=TRANSPORTER&q=green&type=COMMERCIAL`,
      'list-transporter-clear-search-type'
    )

    expect(scope.isDone()).toBe(true)
    expect($('[data-testid="address-book-clear-search"]').attr('href')).toBe(
      `${addressBookPath()}?addressType=TRANSPORTER&type=COMMERCIAL`
    )
  })

  test('counts the matches of a role and shows no pagination when they fit on one page', async () => {
    stubAddressPage(
      { page: '1', role: 'CONSIGNOR' },
      pageOf([greenFarmAddress, highlandAddress])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?role=CONSIGNOR`,
      'list-role-one-page'
    )

    expect(resultsLineOf($)).toBe('Showing 1-2 of 2')
    expect($('.govuk-pagination')).toHaveLength(0)
  })

  test('links Clear search to the selected tab with the role kept and no search', async () => {
    stubAddressPage(
      {
        page: '1',
        q: 'green',
        tabAddressType: ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER,
        role: 'IMPORTER'
      },
      pageOf([greenFarmAddress])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&q=green&role=IMPORTER`,
      'list-clear-search-role'
    )

    expect($('[data-testid="address-book-clear-search"]').attr('href')).toBe(
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&role=IMPORTER`
    )
  })

  test.each([
    ['consignor', 'CONSIGNOR'],
    ['place of origin', 'PLACE_OF_ORIGIN'],
    [' importer ', 'IMPORTER']
  ])(
    'asks the address book to match the role whose label contains %j beside the search term',
    async (term, searchRole) => {
      const scope = stubAddressPage(
        { page: '1', q: term.trim(), searchRole },
        pageOf([greenFarmAddress])
      )

      const { statusCode } = await readPage(
        `${addressBookPath()}?q=${encodeURIComponent(term)}`,
        'list-search-roles'
      )

      expect(statusCode).toBe(statusCodes.ok)
      expect(scope.isDone()).toBe(true)
    }
  )

  test('lists the address holding an Importer role when the Destination tab is searched for importer', async () => {
    const scope = stubAddressPage(
      {
        page: '1',
        q: 'importer',
        tabAddressType: ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER,
        searchRole: 'IMPORTER'
      },
      pageOf([{ ...parisDepotAddress, roles: ['IMPORTER'] }])
    )

    const { $ } = await readPage(
      `${addressBookPath()}?addressType=DESTINATION_CONSIGNEE_OR_IMPORTER&q=${encodeURIComponent('importer')}`,
      'list-search-importer'
    )

    expect(scope.isDone()).toBe(true)
    expect(rowCellsOf($, 0).eq(1).text().trim()).toBe('Importer')
    expect(resultsLineOf($)).toBe(ONE_MATCH_LINE)
  })

  test('asks the address book to match every role whose label contains the search term', async () => {
    const scope = stubAddressPage(
      { page: '1', q: 'consign', searchRole: ['CONSIGNOR', 'CONSIGNEE'] },
      pageOf([greenFarmAddress])
    )

    await readPage(
      `${addressBookPath()}?q=consign`,
      'list-search-several-roles'
    )

    expect(scope.isDone()).toBe(true)
  })
})
