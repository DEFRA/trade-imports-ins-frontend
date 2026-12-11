import { config } from '../../config/config.js'
import { idmStubUsersPage } from '../app/auth/page.js'
import { listStubAccounts } from '../app/services/idm-stub/client.js'
import { escapeHtml } from '../app/shared/escape-html.js'
import { base } from '../app/shared/kit.js'
import { createLogger } from '../common/helpers/logging/logger.js'
import { nextSignInPaths } from './next-sign-in.js'

const logger = createLogger()

export const idmStubUsersPath = '/auth/next/stub-users'

const roleStatusLabel = (status) => {
  const labels = {
    1: 'Incomplete',
    2: 'Pending',
    3: 'Complete (approved)',
    4: 'Complete (Rejected)',
    5: 'Blocked',
    6: 'Access Removed',
    7: 'Offboarded'
  }
  return labels[status] ?? `status ${status}`
}

const describeRole = ({ roleName, status }) =>
  `${roleName}, ${roleStatusLabel(status)}`

const signInUrlFor = (relationshipId) =>
  `${nextSignInPaths.signIn}?${new URLSearchParams({ relationshipId })}`

const roleItem = (role) => `<li>${escapeHtml(describeRole(role))}</li>`

const rolesList = (roles) =>
  `<ul class="govuk-list">${roles.map(roleItem).join('')}</ul>`

const signInLink = (relationshipId, name, organisationName) =>
  `<a class="govuk-link" href="${escapeHtml(signInUrlFor(relationshipId))}">Sign in<span class="govuk-visually-hidden"> as ${escapeHtml(name)} at ${escapeHtml(organisationName)}</span></a>`

const tableRowsOf = (accounts) =>
  accounts.flatMap(({ email, firstName, lastName, relationships = [] }) => {
    const name = [firstName, lastName].filter(Boolean).join(' ')
    return relationships.map(
      ({ relationshipId, organisationName, roles = [] }) => [
        { text: name },
        { text: email },
        { text: organisationName },
        { html: rolesList(roles) },
        { html: signInLink(relationshipId, name, organisationName) }
      ]
    )
  })

const showStubUsers = async (_request, h) =>
  h.view('auth/idm-stub-users', {
    ...base('Choose who to sign in as'),
    tableRows: tableRowsOf(await listStubAccounts())
  })

const isRealIdmEnvironment = (environment) =>
  ['test', 'ext-test', 'prod'].includes(environment)

/**
 * Serves a page listing the IDM stub's users and organisations, each linking
 * to the sign-in under /auth/next for that organisation. Served only when the
 * stub's Admin API and that sign-in are both set; refuses to start where real
 * IDM is used.
 */
export const idmStubUsersRoutes = {
  plugin: {
    name: 'idm-stub-users-routes',
    register(server) {
      if (!config.get('idmStub.adminBaseUrl')) {
        logger.info('No IDM stub Admin API URL set, stub users page not served')
        return
      }
      const environment = config.get('cdpEnvironment')
      if (isRealIdmEnvironment(environment)) {
        throw new Error(
          `IDM_STUB_ADMIN_URL is set in ${environment}, which signs in through real IDM`
        )
      }
      if (
        !config.get('tradeImportsAuthApi.baseUrl') ||
        !config.get('insPublic.baseUrl')
      ) {
        logger.info(
          'Sign-in under /auth/next is off, stub users page not served'
        )
        return
      }

      server.route({
        method: 'GET',
        path: idmStubUsersPath,
        options: { auth: false, app: { page: idmStubUsersPage } },
        handler: showStubUsers
      })
    }
  }
}
