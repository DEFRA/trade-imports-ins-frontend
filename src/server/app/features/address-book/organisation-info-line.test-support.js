import {
  ecsLine,
  ecsRequestFields
} from '../../../common/test-helpers/ecs-log-lines.js'

export const organisationInfoLine = ({
  path,
  method,
  message,
  organisationId,
  tenantMessage
}) =>
  ecsLine({
    level: 'info',
    message,
    fields: {
      url: { path },
      ...ecsRequestFields(method),
      tenant: {
        id: organisationId,
        ...(tenantMessage === undefined ? {} : { message: tenantMessage })
      }
    }
  })
