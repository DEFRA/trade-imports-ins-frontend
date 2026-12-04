import { beforeEach, describe, expect, test, vi } from 'vitest'
import { isProxyAuthMode, isStubMode } from './mode.js'

const configGetMock = vi.hoisted(() => vi.fn())

vi.mock('../../../config/config.js', () => ({
  config: {
    get: configGetMock
  }
}))

const withConfig = ({ stubMode, isProduction }) => {
  configGetMock.mockImplementation((key) =>
    key === 'stubMode' ? stubMode : isProduction
  )
}

describe('#isStubMode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('Should be on when the flag is set outside production', () => {
    withConfig({ stubMode: true, isProduction: false })

    expect(isStubMode()).toBe(true)
  })

  test('Should be off in production even when the flag is set', () => {
    withConfig({ stubMode: true, isProduction: true })

    expect(isStubMode()).toBe(false)
  })

  test('Should be off when the flag is not set', () => {
    withConfig({ stubMode: false, isProduction: false })

    expect(isStubMode()).toBe(false)
  })

  test('Should be off in production when the flag is not set', () => {
    withConfig({ stubMode: false, isProduction: true })

    expect(isStubMode()).toBe(false)
  })
})

describe('#isProxyAuthMode', () => {
  test('Should be on when the auth mode is proxy', () => {
    configGetMock.mockImplementation((key) =>
      key === 'auth.mode' ? 'proxy' : undefined
    )

    expect(isProxyAuthMode()).toBe(true)
  })

  test('Should be off when the auth mode is service', () => {
    configGetMock.mockImplementation((key) =>
      key === 'auth.mode' ? 'service' : undefined
    )

    expect(isProxyAuthMode()).toBe(false)
  })
})
