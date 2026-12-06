import { recordEmfDocuments } from '../../common/test-helpers/emf-documents.js'
import {
  ECS_PLATFORM_FIELDS,
  recordEcsLogLines
} from '../../common/test-helpers/ecs-log-lines.js'
import {
  addressBookApi,
  insBackendApi,
  referenceDataApi,
  refuseOutboundHttp
} from '../../common/test-helpers/real-mode.js'
import { ORGANISATION_ID } from '../../common/test-helpers/session-auth.js'
import * as addressBook from './address-book/client.js'
import * as addressLookup from './address-lookup/client.js'
import { fetchCountries } from './countries/client.js'
import { listNotifications } from './ins-backend/client.js'
import * as transporters from './transporters/client.js'

const RECORD_ID = 'record-1'

const callTo = (dependency, api) => (operation, call) => ({
  dependency,
  api,
  operation,
  call
})
const addressBookCall = callTo('address-book', addressBookApi)
const insBackendCall = callTo('ins-backend', insBackendApi)
const referenceDataCall = callTo('reference-data', referenceDataApi)

const operationCatalogue = [
  addressBookCall('list-addresses', () =>
    addressBook.listAddresses(ORGANISATION_ID)
  ),
  addressBookCall('get-address', () =>
    addressBook.getAddress(ORGANISATION_ID, RECORD_ID)
  ),
  addressBookCall('create-address', () =>
    addressBook.createAddress(ORGANISATION_ID, {})
  ),
  addressBookCall('update-address', () =>
    addressBook.updateAddress(ORGANISATION_ID, RECORD_ID, {})
  ),
  addressBookCall('delete-address', () =>
    addressBook.deleteAddress(ORGANISATION_ID, RECORD_ID)
  ),
  addressBookCall('list-transporters', () =>
    transporters.listTransporters(ORGANISATION_ID)
  ),
  addressBookCall('get-transporter', () =>
    transporters.getTransporter(ORGANISATION_ID, RECORD_ID)
  ),
  addressBookCall('create-transporter', () =>
    transporters.createTransporter(ORGANISATION_ID, {})
  ),
  addressBookCall('update-transporter', () =>
    transporters.updateTransporter(ORGANISATION_ID, RECORD_ID, {})
  ),
  addressBookCall('delete-transporter', () =>
    transporters.deleteTransporter(ORGANISATION_ID, RECORD_ID)
  ),
  insBackendCall('list-notifications', () =>
    listNotifications(ORGANISATION_ID)
  ),
  insBackendCall('lookup-address', () =>
    addressLookup.lookupByPostcode('SW1A 1AA')
  ),
  referenceDataCall('get-countries', () => fetchCountries())
]

describe('each address-book, ins-backend and reference-data call is recorded under its fixed operation name', () => {
  refuseOutboundHttp()
  const emf = recordEmfDocuments()

  const answerEveryRequest = (api, status, body) => {
    const anyPath = () => true
    const scope = api().persist()
    for (const method of ['get', 'post', 'put', 'delete']) {
      scope[method](anyPath).reply(status, body)
    }
  }

  test.each(operationCatalogue)(
    '$dependency $operation is one successful call when it answers 200',
    async ({ dependency, api, operation, call }) => {
      answerEveryRequest(api, 200, {})

      await call()

      expect(await emf.externalCallsToDependency(dependency)).toEqual([
        { dependency, operation, failure: 0 }
      ])
    }
  )

  test.each(operationCatalogue)(
    '$dependency $operation is one failed call when it answers 503, refused with its status and body',
    async ({ dependency, api, operation, call }) => {
      const problem = { detail: 'down' }
      answerEveryRequest(api, 503, problem)

      await expect(call()).rejects.toMatchObject({
        name: 'RefusedCallError',
        status: 503,
        body: problem
      })

      expect(await emf.externalCallsToDependency(dependency)).toEqual([
        { dependency, operation, failure: 1 }
      ])
    }
  )
})

describe('a refusal whose body is not JSON', () => {
  refuseOutboundHttp()
  const ecsLog = recordEcsLogLines()

  test('is refused with an empty body and logs one warn line naming the call and its status', async () => {
    referenceDataApi()
      .get(() => true)
      .reply(502, '<html>Bad gateway</html>', { 'Content-Type': 'text/html' })

    await expect(fetchCountries()).rejects.toMatchObject({
      name: 'RefusedCallError',
      status: 502,
      body: {}
    })

    const lines = ecsLog.linesWithMessage('Refusal body was not JSON')
    expect(lines).toEqual([
      {
        ...ECS_PLATFORM_FIELDS,
        'log.level': 'warn',
        message: 'Refusal body was not JSON',
        tenant: { message: 'action reference-data/get-countries' },
        http: { response: { status_code: 502 } },
        error: {
          type: 'SyntaxError',
          message: 'Input could not be parsed',
          stack_trace: expect.stringMatching(
            /^SyntaxError: Input could not be parsed\n\s+at /
          )
        }
      }
    ])
    expect(JSON.stringify(lines)).not.toContain('Bad gateway')
  })
})
