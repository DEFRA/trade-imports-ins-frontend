import { addressBookResourceClient } from '../address-book-request.js'

const addresses = addressBookResourceClient({
  resource: 'addresses',
  record: 'address',
  filterParams: { roles: 'role', searchRoles: 'searchRole' }
})

export const listAddresses = addresses.list
export const getAddress = addresses.get
export const createAddress = addresses.create
export const updateAddress = addresses.update
export const deleteAddress = addresses.remove
