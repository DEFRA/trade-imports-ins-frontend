import { onTestFinished, vi } from 'vitest'
import { Metrics } from '@defra/cdp-metrics'

/**
 * Replaces the cdp-metrics logger for the rest of the current test with one
 * whose `flush` runs the given function, and restores the real logger when the
 * test finishes.
 *
 * @param {() => Promise<void>} flush - what each flush of a publish returns
 */
export const stubMetricsFlush = (flush) => {
  const metricsLogger = {
    setNamespace: vi.fn(() => metricsLogger),
    putMetric: vi.fn(() => metricsLogger),
    flush: vi.fn(flush)
  }
  const getMetricsLogger = vi
    .spyOn(Metrics.prototype, 'getMetricsLogger')
    .mockReturnValue(metricsLogger)
  onTestFinished(() => getMetricsLogger.mockRestore())
}
