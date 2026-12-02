import { onTestFinished, vi } from 'vitest'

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
})
