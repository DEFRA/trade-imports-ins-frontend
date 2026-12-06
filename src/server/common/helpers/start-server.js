import { createServer } from '../../server.js'
import { config } from '../../../config/config.js'
import { useRetryingKeepAliveAgentForWreck } from '../../../auth/wreck-agent.js'
import { allowOneSecondPerAddressWhenConnecting } from './connect-attempt.js'
import { createLogger } from './logging/logger.js'
import { tenantFields } from './logging/log-fields.js'

async function startServer() {
  allowOneSecondPerAddressWhenConnecting()
  const logger = createLogger()
  if (config.get('httpProxy')) {
    logger.info(
      tenantFields({ reason: 'httpProxy' }),
      'HTTP proxy configured; Wreck keeps its own agent'
    )
  } else {
    useRetryingKeepAliveAgentForWreck(logger)
    logger.info('Wreck plain-HTTP calls use the retrying keep-alive agent')
  }

  const server = await createServer()
  await server.start()

  server.logger.info('Server started successfully')
  server.logger.info(
    tenantFields({ port: config.get('port') }),
    'Frontend is available on localhost'
  )

  return server
}

export { startServer }
