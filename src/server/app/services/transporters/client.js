import { addressBookResourceClient } from '../address-book-request.js'

const transporters = addressBookResourceClient({
  resource: 'transporters',
  record: 'transporter',
  filterParams: { types: 'type', searchTypes: 'searchType' }
})

export const listTransporters = transporters.list
export const getTransporter = transporters.get
export const createTransporter = transporters.create
export const updateTransporter = transporters.update
export const deleteTransporter = transporters.remove
