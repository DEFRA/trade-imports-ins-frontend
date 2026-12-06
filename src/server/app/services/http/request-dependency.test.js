import { onTestFinished, vi } from 'vitest'

import {
  ecsLine,
  recordEcsLogLines
} from '../../../common/test-helpers/ecs-log-lines.js'
import { requestDependency } from './request-dependency.js'

const LIST_ADDRESSES = {
  dependency: 'address-book',
  operation: 'list-addresses'
}

const answerFetchWith = (response) => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response)
  onTestFinished(() => fetch.mockRestore())
}

describe('requestDependency', () => {
  const { linesWithMessage } = recordEcsLogLines()

  test('a refusal with no status text names the reason its problem body gives, with no status text between', async () => {
    answerFetchWith(
      Response.json(
        { title: 'Service Unavailable', detail: 'Database unreachable' },
        { status: 503 }
      )
    )

    await expect(
      requestDependency(LIST_ADDRESSES, 'http://address-book.test/addresses')
    ).rejects.toMatchObject({
      name: 'RefusedCallError',
      message:
        'address-book refused to list addresses: 503 - Database unreachable',
      status: 503
    })
  })

  test('a refusal whose body is not JSON logs one warning with the parse failure, the dependency action and the status, and none of the body', async () => {
    answerFetchWith(
      new Response('<html>Bad gateway for 10 DOWNING STREET</html>', {
        status: 502
      })
    )

    await expect(
      requestDependency(LIST_ADDRESSES, 'http://address-book.test/addresses')
    ).rejects.toMatchObject({ name: 'RefusedCallError', status: 502 })

    const logged = linesWithMessage('Refusal body was not JSON')
    expect(logged).toEqual([
      ecsLine({
        level: 'warn',
        message: 'Refusal body was not JSON',
        fields: {
          error: {
            type: 'SyntaxError',
            message: 'Input could not be parsed',
            stack_trace: expect.stringMatching(
              /^SyntaxError: Input could not be parsed\n\s+at /
            )
          },
          http: { response: { status_code: 502 } },
          tenant: { message: 'action address-book/list-addresses' }
        }
      })
    ])
    expect(JSON.stringify(logged)).not.toContain('DOWNING')
  })
})
