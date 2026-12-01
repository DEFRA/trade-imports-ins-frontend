import hapiPino from 'hapi-pino'

import { loggerOptions } from './logger-options.js'
import { isPageRequest } from '../page-request.js'

const requestLogger = {
  plugin: hapiPino,
  options: {
    ignoreFunc: (_, request) => !isPageRequest(request),
    ...loggerOptions
  }
}

export { requestLogger }
