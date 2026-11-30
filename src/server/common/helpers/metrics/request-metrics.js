import { config } from '../../../../config/config.js'
import { MILLISECONDS, publishMetricsInBackground } from './publish-metrics.js'

const isPathParameter = (segment) => segment.startsWith('{')

const literalSegments = (segments) =>
  segments.filter((segment) => !isPathParameter(segment))

const splitRoutePath = (routePath) => {
  const segments = routePath.split('/').filter(Boolean)
  const firstParameter = segments.findIndex(isPathParameter)
  return firstParameter === -1
    ? { before: segments, after: [] }
    : {
        before: segments.slice(0, firstParameter),
        after: segments.slice(firstParameter + 1)
      }
}

/**
 * The area a route belongs to: the first literal segment after its first
 * path parameter, else its last literal segment before it, `root` for `/` and
 * `unmatched` for a route that is all parameters.
 *
 * @param {string} routePath - the matched route's path template
 * @returns {string} the area
 */
export const routeArea = (routePath) => {
  if (routePath === '/') {
    return 'root'
  }
  const { before, after } = splitRoutePath(routePath)
  return (
    literalSegments(after)[0] ?? literalSegments(before).at(-1) ?? 'unmatched'
  )
}

const statusClassOf = (statusCode) => {
  const statusCodesPerClass = 100
  return `${Math.floor(statusCode / statusCodesPerClass)}xx`
}

const statusCodeOf = (request) =>
  request.response?.statusCode ??
  request.response?.output?.statusCode ??
  request.raw.res.statusCode

const recordRequestTimeInBackground = (request) =>
  publishMetricsInBackground(
    {
      method: request.method.toUpperCase(),
      area: routeArea(request.route.path),
      'status.class': statusClassOf(statusCodeOf(request))
    },
    [
      {
        name: 'http.server.requests',
        value: request.info.completed - request.info.received,
        unit: MILLISECONDS
      }
    ]
  )

/**
 * Publishes, without making the request wait, every finished page request as
 * `http.server.requests`: its time from received to completed, tagged
 * `method`, `area` and `status.class`. Health, favicon and static asset
 * requests are not page requests and are not published.
 */
export const requestMetrics = {
  plugin: {
    name: 'request-metrics',
    register(server) {
      const notPageRequestPaths = new Set([
        '/health',
        '/favicon.ico',
        `${config.get('assetPath')}/{param*}`
      ])
      server.events.on('response', (request) => {
        if (!notPageRequestPaths.has(request.route.path)) {
          recordRequestTimeInBackground(request)
        }
      })
    }
  }
}
