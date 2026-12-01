import { getTraceId } from '@defra/hapi-tracing'

import { config } from '../../../config/config.js'

export const tracingHeaders = () => ({
  [config.get('tracing.header')]: getTraceId() ?? ''
})

export const jsonDependencyHeaders = () => ({
  'Content-Type': 'application/json',
  ...tracingHeaders()
})
