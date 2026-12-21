import { onTestFinished, vi } from 'vitest'

import {
  recordTokenExchange,
  timeTokenExchange
} from './token-exchange-timer.js'
import { serviceSignInProvider } from './identity-providers.js'
import { recordEmfDocuments } from '../server/common/test-helpers/emf-documents.js'
import {
  expectedExternalCallLine,
  recordCdpCheckedLines
} from '../server/common/test-helpers/ecs-log-lines.js'

describe('token exchange timer', () => {
  const emf = recordEmfDocuments()
  const ecsLog = recordCdpCheckedLines()

  test.each([
    {
      isAuthenticated: true,
      expectedFailure: 0,
      outcome: 'success',
      level: 'info'
    },
    {
      isAuthenticated: false,
      expectedFailure: 1,
      outcome: 'failure',
      level: 'warn'
    }
  ])(
    'timeTokenExchange returns the token endpoint and recordTokenExchange publishes the 250 ms since it, with failure $expectedFailure and SYN-11 logged as a $outcome, when isAuthenticated is $isAuthenticated',
    async ({ isAuthenticated, expectedFailure, outcome, level }) => {
      const request = { app: {}, auth: { isAuthenticated } }
      const now = vi
        .spyOn(performance, 'now')
        .mockReturnValueOnce(1000)
        .mockReturnValueOnce(1250)
      onTestFinished(() => now.mockRestore())

      const endpoint = timeTokenExchange('https://idp.example.com/token')(
        request
      )
      recordTokenExchange(request, serviceSignInProvider)

      expect(endpoint).toBe('https://idp.example.com/token')
      const document = await emf.onlyDocument()
      expect(document).toMatchObject({
        dependency: 'defra-id',
        operation: 'token-exchange',
        'external.call.duration': 250,
        'external.call.failure': expectedFailure
      })
      expect(ecsLog.onlyExternalCallLine()).toEqual(
        expectedExternalCallLine({
          level,
          action: 'defra-id/token-exchange',
          outcome,
          duration: 250_000_000,
          interfaceId: 'SYN-11'
        })
      )
    }
  )

  test('recordTokenExchange publishes nothing when Bell never reached the token call', async () => {
    recordTokenExchange(
      { app: {}, auth: { isAuthenticated: false } },
      serviceSignInProvider
    )
    const timedRequest = { app: {}, auth: { isAuthenticated: true } }
    timeTokenExchange('https://idp.example.com/token')(timedRequest)
    recordTokenExchange(timedRequest, serviceSignInProvider)

    await emf.publishMarkerAndAwaitEarlierPublishes()
    expect(emf.externalCalls()).toEqual([
      { dependency: 'defra-id', operation: 'token-exchange', failure: 0 }
    ])
  })
})
