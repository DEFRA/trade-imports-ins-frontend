import {
  ecsLine,
  ecsRequestFields
} from '../../../common/test-helpers/ecs-log-lines.js'

export const noTypeChosenLine = ({ path, method, message, organisationId }) =>
  ecsLine({
    level: 'info',
    message,
    fields: {
      url: { path },
      ...ecsRequestFields(method),
      tenant: { id: organisationId }
    }
  })
