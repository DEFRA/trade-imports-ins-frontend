import { requestLine } from '../../../common/test-helpers/ecs-log-lines.js'

export const organisationInfoLine = ({
  path,
  method,
  message,
  organisationId,
  tenantMessage
}) =>
  requestLine({
    level: 'info',
    message,
    path,
    method,
    fields: {
      tenant: {
        id: organisationId,
        ...(tenantMessage === undefined ? {} : { message: tenantMessage })
      }
    }
  })
