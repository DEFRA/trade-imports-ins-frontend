import {
  SET_BASES,
  SET_FRONTEND_BASE_URL_KEYS
} from '../../../../common/constants/journey-set-bases.js'
import { createLogger } from '../../../../common/helpers/logging/logger.js'
import {
  eventFields,
  tenantFields
} from '../../../../common/helpers/logging/log-fields.js'
import { buildNotificationUrl } from '../../../../common/helpers/set-base-url.js'
import { formatDisplayCalendarDate } from '../../../lib/validate/index.js'
import { dashboardPath } from '../../../shared/paths.js'

const logger = createLogger()

export const SORT_OPTIONS = [
  { value: 'arrivalDate,desc', copyKey: 'arrivalNewest' },
  { value: 'arrivalDate,asc', copyKey: 'arrivalOldest' },
  { value: 'lastUpdated,desc', copyKey: 'updatedNewest' },
  { value: 'lastUpdated,asc', copyKey: 'updatedOldest' }
]

const DEFAULT_SORT = SORT_OPTIONS[0].value

export function buildDashboardQueryString({
  page,
  sort,
  referenceNumber
} = {}) {
  const params = new URLSearchParams()
  if (referenceNumber) {
    params.set('referenceNumber', referenceNumber)
  }
  if (sort && sort !== DEFAULT_SORT) {
    params.set('sort', sort)
  }
  if (page && page > 1) {
    params.set('page', String(page))
  }
  const query = params.toString()
  return query ? `?${query}` : ''
}

export const dashboardPageHref = (page, { sort, referenceNumber } = {}) =>
  `${dashboardPath()}${buildDashboardQueryString({ sort, referenceNumber, page })}`

export function buildNotificationLink(status, referenceNumber) {
  const notificationUrl = buildNotificationUrl(
    SET_FRONTEND_BASE_URL_KEYS[SET_BASES.LIVE_ANIMALS],
    SET_BASES.LIVE_ANIMALS,
    referenceNumber
  )
  return status === 'SUBMITTED'
    ? `${notificationUrl}/notification-view`
    : notificationUrl
}

export function mapNotificationRows(notifications, countryNames = {}) {
  return notifications.map((notification) => ({
    referenceNumber: notification.referenceNumber,
    status: notification.status,
    originCountry:
      countryNames[notification.originCountry] ??
      notification.originCountry ??
      '',
    commodity: notification.commodity ?? '',
    arrivalDate: formatArrivalDate(notification),
    href: buildNotificationLink(
      notification.status,
      notification.referenceNumber
    )
  }))
}

function formatArrivalDate({ referenceNumber, arrivalDate }) {
  const formatted = formatDisplayCalendarDate(arrivalDate)
  if (!formatted && arrivalDate != null) {
    logger.warn(
      {
        ...eventFields({ notificationReference: referenceNumber }),
        ...tenantFields({ arrivalDate })
      },
      'Arrival date from the backend is not a calendar date, showing it blank'
    )
  }
  return formatted
}
