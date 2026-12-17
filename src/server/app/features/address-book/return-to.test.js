import { beforeEach, describe, expect, test } from 'vitest'

import { config } from '../../../../config/config.js'
import {
  addressBookPath,
  ADDRESS_ID,
  addressPath,
  addressDeletePath,
  addressEditPath,
  DESTINATION_TAB_PATH,
  MALFORMED_ADDRESS_ID,
  ORIGIN_OR_CONSIGNOR_TAB_PATH
} from '../../../common/test-helpers/address-book-requests.js'
import {
  ecsLine,
  ecsRequestFields,
  cdpCheckedRecordingLogger
} from '../../../common/test-helpers/ecs-log-lines.js'
import { recordRequestLogFields } from '../../../common/helpers/logging/request-log-fields.js'
import { restoreConfigAfterEach } from '../../../common/test-helpers/restore-config-after-each.js'
import {
  addressTabPathOf,
  deadLinkDestination,
  editLeaveDestinationOf,
  landsOnAddressBook,
  honouredReturnOf,
  returnDestinationOf,
  pathWithReturn
} from './return-to.js'

const OTHER_ADDRESS_ID = '111111111111111111111111'
const ANIMALS_FRONTEND_ORIGIN = new URL(
  config.get('tradeImportsAnimalsFrontend.baseUrl')
).origin
const PLANTS_FRONTEND_ORIGIN = new URL(
  config.get('tradeImportsPlantsFrontend.baseUrl')
).origin
const LIVE_ANIMALS_URL = `${ANIMALS_FRONTEND_ORIGIN}/live-animals/notifications/abc`
const GERMINAL_URL = `${ANIMALS_FRONTEND_ORIGIN}/germinal-products/notifications`
const LIVE_ANIMALS_PICKER_PATH =
  '/live-animals/notifications/abc/consignors/select?q=farm&page=2&change=1'
const OTHER_ORIGIN_URL = 'https://evil.example/live-animals'
const BACKSLASH_PATH = '/\\evil.example'

const REQUEST_PATH = '/address-book/x'

const requestWithReturn = (returnQuery) => {
  const logger = cdpCheckedRecordingLogger()
  recordRequestLogFields(logger, {
    url: { path: REQUEST_PATH },
    http: { request: { method: 'GET', id: '1:request' } }
  })
  return { path: REQUEST_PATH, query: { return: returnQuery }, logger }
}

restoreConfigAfterEach(['stubMode'])

beforeEach(() => {
  config.set('stubMode', false)
})

describe('#honouredReturnOf', () => {
  test.each(['/', '/address-book?page=2'])(
    'Should honour the page of this service %s',
    (path) => {
      expect(honouredReturnOf(requestWithReturn(path))).toBe(path)
    }
  )

  test.each([
    ['/€', '/%E2%82%AC'],
    ['/\0', '/'],
    ['/a\0b', '/a%00b'],
    ['/café?q=é', '/caf%C3%A9?q=%C3%A9']
  ])(
    'Should normalise the page of this service %s to %s',
    (path, encodedPath) => {
      expect(honouredReturnOf(requestWithReturn(path))).toBe(encodedPath)
    }
  )

  test.each([
    ['a missing value', undefined],
    ['an empty value', ''],
    ['an array', ['/', '/x']],
    ['a protocol-relative URL', '//evil.example/x'],
    ['a value not starting with /', 'address-book'],
    ['another origin', OTHER_ORIGIN_URL],
    [
      'the plants frontend origin',
      `${PLANTS_FRONTEND_ORIGIN}/high-risk-plants`
    ],
    [
      'userinfo that spoofs the animals origin',
      `${ANIMALS_FRONTEND_ORIGIN}@evil.example/`
    ],
    ['a longer host', `${ANIMALS_FRONTEND_ORIGIN}.evil.example/`],
    ['a backslash', BACKSLASH_PATH],
    ['a line break', '/address-book\r\n/x'],
    ['a tab making it protocol-relative', '/\t/evil.example']
  ])('Should ignore %s', (_name, rejectedReturn) => {
    expect(honouredReturnOf(requestWithReturn(rejectedReturn))).toBeNull()
  })

  test('Should ignore a request with no query', () => {
    expect(honouredReturnOf({})).toBeNull()
  })

  test.each([LIVE_ANIMALS_URL, GERMINAL_URL])(
    'Should honour the animals frontend URL %s outside stub mode',
    (animalsUrl) => {
      expect(honouredReturnOf(requestWithReturn(animalsUrl))).toBe(
        new URL(animalsUrl).href
      )
    }
  )

  test('Should ignore an animals frontend URL in stub mode but still honour a page of this service', () => {
    config.set('stubMode', true)

    expect(honouredReturnOf(requestWithReturn(LIVE_ANIMALS_URL))).toBeNull()
    expect(honouredReturnOf(requestWithReturn('/'))).toBe('/')
  })

  test.each([LIVE_ANIMALS_PICKER_PATH, '/live-animals'])(
    'Should honour the live-animals path %s as that page on the animals frontend outside stub mode',
    (liveAnimalsPath) => {
      expect(honouredReturnOf(requestWithReturn(liveAnimalsPath))).toBe(
        `${ANIMALS_FRONTEND_ORIGIN}${liveAnimalsPath}`
      )
    }
  )

  test('Should ignore a live-animals path in stub mode rather than treat it as a page of this service', () => {
    config.set('stubMode', true)

    expect(
      honouredReturnOf(requestWithReturn(LIVE_ANIMALS_PICKER_PATH))
    ).toBeNull()
  })

  test('Should honour a path that only starts with the live-animals letters as a page of this service', () => {
    expect(honouredReturnOf(requestWithReturn('/live-animalsx/y'))).toBe(
      '/live-animalsx/y'
    )
  })
})

describe('#honouredReturnOf refusal log', () => {
  const refusalLine = ({ requestedReturn, reason }) =>
    ecsLine({
      level: 'info',
      message: 'Return query refused, ignoring it',
      fields: {
        url: { path: REQUEST_PATH },
        ...ecsRequestFields(),
        event: { reason },
        tenant: { message: `requestedReturn ${requestedReturn}` }
      }
    })

  const refuse = (requestedReturn) => {
    const request = requestWithReturn(requestedReturn)
    honouredReturnOf(request)
    return request.logger.entries
  }

  test.each([
    ['not a single value', ['/', '/x'], '/,/x'],
    ['unsafe characters', BACKSLASH_PATH, BACKSLASH_PATH],
    [
      'not an INS path, a live-animals path or an animals frontend URL',
      OTHER_ORIGIN_URL,
      OTHER_ORIGIN_URL
    ]
  ])(
    'Should log the reason %s with the refused return',
    (reason, requestedReturn, loggedReturn) => {
      const written = refuse(requestedReturn)

      expect(written).toEqual([
        refusalLine({ requestedReturn: loggedReturn, reason })
      ])
    }
  )

  test.each([
    ['a live-animals path', LIVE_ANIMALS_PICKER_PATH],
    ['an animals frontend URL', LIVE_ANIMALS_URL]
  ])(
    'Should log %s refused in stub mode as an animals frontend return',
    (_name, requestedReturn) => {
      config.set('stubMode', true)

      const written = refuse(requestedReturn)

      expect(written).toEqual([
        refusalLine({
          requestedReturn: new URL(requestedReturn, ANIMALS_FRONTEND_ORIGIN)
            .href,
          reason: 'animals frontend return refused in stub mode'
        })
      ])
    }
  )

  test('Should not log an honoured return', () => {
    const written = refuse('/')

    expect(written).toEqual([])
  })
})

describe('#pathWithReturn', () => {
  const path = `${addressBookPath()}/x`

  test.each([null, addressBookPath()])(
    'Should give the bare path for %s',
    (honouredReturn) => {
      expect(pathWithReturn(path, honouredReturn)).toBe(path)
    }
  )

  test('Should append the return', () => {
    expect(pathWithReturn(path, '/')).toBe(`${path}?return=%2F`)
  })

  test('Should encode an animals frontend URL', () => {
    expect(pathWithReturn(path, LIVE_ANIMALS_URL)).toBe(
      `${path}?return=${encodeURIComponent(LIVE_ANIMALS_URL)}`
    )
  })
})

describe('#returnDestinationOf', () => {
  const FALLBACK = '/fallback'

  test('Should give a return that is not one of the address’s own pages', () => {
    expect(returnDestinationOf(ADDRESS_ID, '/', FALLBACK)).toBe('/')
    expect(
      returnDestinationOf(ADDRESS_ID, addressPath(OTHER_ADDRESS_ID), FALLBACK)
    ).toBe(addressPath(OTHER_ADDRESS_ID))
  })

  test.each([
    ['no return', null],
    ['its view page', addressPath(ADDRESS_ID)],
    ['its edit page', addressEditPath(ADDRESS_ID)],
    ['its delete page with a query', `${addressDeletePath(ADDRESS_ID)}?x=1`]
  ])('Should give the fallback for %s', (_name, honouredReturn) => {
    expect(returnDestinationOf(ADDRESS_ID, honouredReturn, FALLBACK)).toBe(
      FALLBACK
    )
  })

  test('Should give an animals frontend URL unchanged', () => {
    expect(returnDestinationOf(ADDRESS_ID, LIVE_ANIMALS_URL, FALLBACK)).toBe(
      LIVE_ANIMALS_URL
    )
  })
})

describe('#addressTabPathOf', () => {
  test.each([
    [['PLACE_OF_ORIGIN', 'CONSIGNOR'], ORIGIN_OR_CONSIGNOR_TAB_PATH],
    [['CONSIGNOR'], ORIGIN_OR_CONSIGNOR_TAB_PATH],
    [['CONSIGNEE', 'PLACE_OF_DESTINATION'], DESTINATION_TAB_PATH],
    [['IMPORTER'], DESTINATION_TAB_PATH]
  ])('Should give the tab listing the roles %j', (roles, tabPath) => {
    expect(addressTabPathOf(roles)).toBe(tabPath)
  })

  test.each([
    [['CONSIGNOR', 'CONSIGNEE'], ORIGIN_OR_CONSIGNOR_TAB_PATH],
    [['CONSIGNEE', 'CONSIGNOR'], DESTINATION_TAB_PATH]
  ])(
    'Should give the tab of the first role when the roles %j span tabs',
    (roles, tabPath) => {
      expect(addressTabPathOf(roles)).toBe(tabPath)
    }
  )

  test.each([
    ['an empty list', []],
    ['undefined', undefined],
    ['null', null]
  ])('Should give the address book when the roles are %s', (_name, roles) => {
    expect(addressTabPathOf(roles)).toBe(addressBookPath())
  })
})

describe('#editLeaveDestinationOf', () => {
  test('Should give the address’s view page when there is no return', () => {
    expect(editLeaveDestinationOf(ADDRESS_ID, null)).toBe(
      addressPath(ADDRESS_ID)
    )
  })

  test.each([
    ['a page of this service', '/'],
    ['an animals frontend URL', LIVE_ANIMALS_URL],
    ['the address’s own view page', addressPath(ADDRESS_ID)]
  ])('Should give %s unchanged', (_name, honouredReturn) => {
    expect(editLeaveDestinationOf(ADDRESS_ID, honouredReturn)).toBe(
      honouredReturn
    )
  })
})

describe('#landsOnAddressBook', () => {
  test.each([addressBookPath(), `${addressBookPath()}?search=x`])(
    'Should be true for %s',
    (path) => {
      expect(landsOnAddressBook(path)).toBe(true)
    }
  )

  test.each(['/', addressPath(ADDRESS_ID), LIVE_ANIMALS_URL])(
    'Should be false for %s',
    (pathOrUrl) => {
      expect(landsOnAddressBook(pathOrUrl)).toBe(false)
    }
  )
})

describe('#deadLinkDestination', () => {
  test('Should give an honoured return even for a malformed id', () => {
    expect(
      deadLinkDestination({
        params: { id: MALFORMED_ADDRESS_ID },
        query: { return: '/' }
      })
    ).toBe('/')
  })

  test('Should give the address book when there is no return', () => {
    expect(deadLinkDestination({ params: { id: ADDRESS_ID }, query: {} })).toBe(
      addressBookPath()
    )
  })
})
