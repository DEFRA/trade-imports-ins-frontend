import { describe, expect, test } from 'vitest'

import {
  ADDRESS_ID,
  MALFORMED_ADDRESS_ID
} from '../../../common/test-helpers/address-book-requests.js'
import {
  ecsError,
  ecsLine,
  recordEcsLogLines
} from '../../../common/test-helpers/ecs-log-lines.js'
import {
  recordIdParams,
  redirectingRecordIdRouteOptions
} from './record-id-params.js'

describe('#recordIdParams', () => {
  test('accepts a 24-character hex Mongo ObjectId', () => {
    const { error } = recordIdParams.validate({
      id: ADDRESS_ID
    })

    expect(error).toBeUndefined()
  })

  test('rejects malformed ids', () => {
    const { error } = recordIdParams.validate({ id: MALFORMED_ADDRESS_ID })

    expect(error).toBeDefined()
    expect(error.details[0].message).toBe('Enter a valid record id')
  })
})

describe('#redirectingRecordIdRouteOptions', () => {
  const ecsLog = recordEcsLogLines()

  test('Should redirect from failAction to the path fallbackPathOf gives', () => {
    const fallbackPath = '/address-book'
    const options = redirectingRecordIdRouteOptions(
      (request) => request.query.returnTo
    )
    const toolkit = {
      redirect: (path) => ({ takeover: () => ({ redirectedTo: path }) })
    }
    const request = {
      params: { id: MALFORMED_ADDRESS_ID },
      query: { returnTo: fallbackPath },
      auth: { credentials: { crn: 'CRN123', organisationId: 'org-1' } }
    }

    const failActionResponse = options.validate.failAction(request, toolkit)

    expect(failActionResponse).toEqual({ redirectedTo: fallbackPath })
  })

  test('Should log the malformed record id and the fallback path in tenant.message, with the organisation as tenant.id and the user as user.id, when it redirects', () => {
    const fallbackPath = '/address-book/addresses'
    const options = redirectingRecordIdRouteOptions(
      (request) => request.query.returnTo
    )
    const toolkit = {
      redirect: (path) => ({ takeover: () => ({ redirectedTo: path }) })
    }
    const request = {
      params: { id: MALFORMED_ADDRESS_ID },
      query: { returnTo: fallbackPath },
      auth: { credentials: { crn: 'CRN123', organisationId: 'org-1' } }
    }
    const { error: err } = recordIdParams.validate({ id: MALFORMED_ADDRESS_ID })

    options.validate.failAction(request, toolkit, err)

    expect(
      ecsLog.linesWithMessage('Record id failed validation, redirecting')
    ).toEqual([
      ecsLine({
        level: 'info',
        message: 'Record id failed validation, redirecting',
        fields: {
          error: { ...ecsError(err), type: '' },
          user: { id: 'CRN123' },
          tenant: {
            id: 'org-1',
            message: `recordId ${MALFORMED_ADDRESS_ID}, fallbackPath ${fallbackPath}`
          }
        }
      })
    ])
  })

  test('Should validate params with recordIdParams behind session auth', () => {
    const options = redirectingRecordIdRouteOptions(() => '/address-book')

    expect(options.validate.params).toBe(recordIdParams)
    expect(options.auth).toBe('session')
  })
})
