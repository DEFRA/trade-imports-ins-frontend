import { config } from '../../../config/config.js'

const NOT_PAGE_REQUEST_PATHS = new Set(['/health', '/favicon.ico'])

const isStaticAssetPath = (path) => {
  const assetPath = config.get('assetPath')
  return path === assetPath || path.startsWith(`${assetPath}/`)
}

/**
 * Says whether a request is a page request.
 *
 * @param {{ path: string }} request - the request
 * @returns {boolean} false for health, favicon and static assets under the configured asset path
 */
export const isPageRequest = (request) =>
  !NOT_PAGE_REQUEST_PATHS.has(request.path) && !isStaticAssetPath(request.path)
