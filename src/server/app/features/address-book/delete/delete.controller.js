import { deleteAddress } from '../../../services/address-book/index.js'
import * as kit from '../../../shared/kit.js'
import { addressDeletePage } from './page.js'
import { copyFor } from '../../../shared/copy.js'
import {
  addressBookPath,
  addressDeleteRoutePath,
  addressPath
} from '../../../shared/paths.js'
import { createLogger } from '../../../../common/helpers/logging/logger.js'
import { tenantFields } from '../../../../common/helpers/logging/log-fields.js'
import { redirectingRecordIdRouteOptions } from '../record-id-params.js'
import { ADDRESS_FIELDS, addressFieldText } from '../fields.js'
import { linesHtml } from '../lines-html.js'
import {
  boomFor,
  findLiveAddress,
  findLiveAddressWithCountryLabel,
  isNotFound
} from '../stored-address.js'
import {
  deadLinkDestination,
  landsOnAddressBook,
  honouredReturnOf,
  addressTabPathOf,
  returnDestinationOf,
  pathWithReturn
} from '../return-to.js'
import { setSuccessMessage } from '../success-message.js'
import { copy as en } from '../copy/copy.en.js'
import { copy as cy } from '../copy/copy.cy.js'

const logger = createLogger()
const view = 'address-book/delete/delete'
const copy = copyFor({ en, cy })

export const addressSummaryLines = (address, countryLabel) =>
  ADDRESS_FIELDS.map((field) =>
    addressFieldText(address, countryLabel, field)
  ).filter(Boolean)

export const deletedSuccessMessage = (name) =>
  name ? copy.successBanner.deleted(name) : copy.successBanner.deletedUnnamed

const get = async (request, toolkit) => {
  const organisationId = kit.requireOrganisationId(request)
  const { id: addressId } = request.params
  const honouredReturn = honouredReturnOf(request)

  try {
    const liveAddressWithCountryLabel = await findLiveAddressWithCountryLabel(
      organisationId,
      addressId
    )
    if (!liveAddressWithCountryLabel) {
      logger.info(
        tenantFields({ organisationId, addressId }),
        'Address not live, redirecting away from its delete page'
      )
      return toolkit.redirect(
        returnDestinationOf(addressId, honouredReturn, addressBookPath())
      )
    }
    const lines = addressSummaryLines(
      liveAddressWithCountryLabel.address,
      liveAddressWithCountryLabel.countryLabel
    )
    const addressPageHref = pathWithReturn(
      addressPath(addressId),
      honouredReturn
    )
    return toolkit.view(view, {
      ...kit.base(copy.delete.title, { backLink: addressPageHref }),
      copy,
      addressHtml: linesHtml(lines.length ? lines : [copy.notApplicable]),
      cancelHref: addressPageHref
    })
  } catch (err) {
    throw boomFor(err, () =>
      logger.error(
        { err, ...tenantFields({ organisationId, addressId }) },
        'Failed to load address for delete'
      )
    )
  }
}

const post = async (request, toolkit) => {
  const organisationId = kit.requireOrganisationId(request)
  const { id: addressId } = request.params
  const honouredReturn = honouredReturnOf(request)
  const notLiveDestination = returnDestinationOf(
    addressId,
    honouredReturn,
    addressBookPath()
  )

  try {
    const address = await findLiveAddress(organisationId, addressId)
    if (!address) {
      logger.info(
        tenantFields({ organisationId, addressId }),
        'Address not live, nothing to delete'
      )
      return toolkit.redirect(notLiveDestination)
    }
    await deleteAddress(organisationId, addressId)
    const destination = returnDestinationOf(
      addressId,
      honouredReturn,
      addressTabPathOf(address.roles)
    )
    if (landsOnAddressBook(destination)) {
      setSuccessMessage(request, deletedSuccessMessage(address.name))
    }
    return toolkit.redirect(destination)
  } catch (err) {
    if (isNotFound(err)) {
      logger.info(
        tenantFields({ organisationId, addressId }),
        'Address already gone when deleted'
      )
      return toolkit.redirect(notLiveDestination)
    }
    throw boomFor(err, () =>
      logger.error(
        { err, ...tenantFields({ organisationId, addressId }) },
        'Failed to delete address'
      )
    )
  }
}

export const routes = kit.pageRoutes(
  addressDeletePage,
  addressDeleteRoutePath(),
  { get, post },
  redirectingRecordIdRouteOptions(deadLinkDestination)
)
