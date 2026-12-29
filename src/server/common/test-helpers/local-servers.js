import { createServer } from 'node:http'

import { statusCodes } from '../constants/status-codes.js'

/**
 * Starts a server on a free port of 127.0.0.1.
 *
 * @param {import('node:http').Server | import('node:net').Server} [server] -
 *   the server to start, a new HTTP server when none is given
 * @returns {Promise<number>} the port it listens on
 */
export const listenOnFreePort = async (server = createServer()) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server.address().port
}

/**
 * Answers a request with 200 and a JSON body holding the path it asked for.
 *
 * @type {import('node:http').RequestListener}
 */
export const answerWithUrl = (request, response) => {
  response.writeHead(statusCodes.ok, { 'content-type': 'application/json' })
  response.end(JSON.stringify({ url: request.url }))
}

/**
 * Stops a server listening and waits for its open connections to end.
 *
 * @param {import('node:http').Server | import('node:net').Server} server
 * @returns {Promise<void>}
 */
export const closeServer = (server) =>
  new Promise((resolve) => server.close(resolve))
