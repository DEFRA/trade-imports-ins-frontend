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
    logger.info('HTTP proxy configured; Wreck keeps its own agent')
  } else {
    useRetryingKeepAliveAgentForWreck(logger)
    logger.info('Wreck plain-HTTP calls use the retrying keep-alive agent')
  }

  const server = await createServer()
  server.ext('onPostStop', (stoppedServer) => {
    stoppedServer.logger.info('Server stopped')
  })
  await server.start()

  server.logger.info(
    tenantFields({ port: server.info.port }),
    'Server started successfully'
  )

  return server
}

export { startServer }
