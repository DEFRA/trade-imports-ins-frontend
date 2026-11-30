import {
  addressBookResourceUrl,
  requestAddressBook
} from '../address-book-request.js'

const RESOURCE = 'transporters'

const transportersUrl = (organisationId, transporterId) =>
  addressBookResourceUrl(RESOURCE, organisationId, transporterId)

export const listTransporters = async (
  organisationId,
  {
    page = 1,
    pageSize,
    searchTerm,
    countryCodes = [],
    types = [],
    searchTypes = []
  } = {}
) => {
  const url = new URL(transportersUrl(organisationId))
  url.searchParams.set('page', String(page))
  url.searchParams.set('pageSize', String(pageSize))
  for (const type of types) {
    url.searchParams.append('type', type)
  }
  if (searchTerm) {
    url.searchParams.set('q', searchTerm)
  }
  for (const countryCode of countryCodes) {
    url.searchParams.append('countryCode', countryCode)
  }
  for (const searchType of searchTypes) {
    url.searchParams.append('searchType', searchType)
  }

  const response = await requestAddressBook(
    'list-transporters',
    organisationId,
    url.toString(),
    { method: 'GET' }
  )
  return response.json()
}

export const createTransporter = async (organisationId, transporter) => {
  const response = await requestAddressBook(
    'create-transporter',
    organisationId,
    transportersUrl(organisationId),
    { method: 'POST', body: transporter }
  )
  return response.json()
}

export const getTransporter = async (organisationId, transporterId) => {
  const response = await requestAddressBook(
    'get-transporter',
    organisationId,
    transportersUrl(organisationId, transporterId),
    { method: 'GET' }
  )
  return response.json()
}

export const updateTransporter = async (
  organisationId,
  transporterId,
  transporter
) => {
  const response = await requestAddressBook(
    'update-transporter',
    organisationId,
    transportersUrl(organisationId, transporterId),
    { method: 'PUT', body: transporter }
  )
  return response.json()
}

export const deleteTransporter = async (organisationId, transporterId) => {
  await requestAddressBook(
    'delete-transporter',
    organisationId,
    transportersUrl(organisationId, transporterId),
    { method: 'DELETE' }
  )
}
