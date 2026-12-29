import Boom from '@hapi/boom'

import {
  ADDRESS_FORM_TYPES,
  PLACE_ROLES,
  ROLES_BY_ADDRESS_TYPE,
  createAddress,
  isReceivingAddressType,
  isValidationFailure,
  keepRolesOfferedBy,
  mapApiErrorsToFormErrors
} from '../../../services/address-book/index.js'
import {
  HTTP_STATUS_BAD_REQUEST,
  HTTP_STATUS_INTERNAL_SERVER_ERROR
} from '../../../lib/http-status.js'
import { validate } from '../../../lib/validate/index.js'
import * as kit from '../../../shared/kit.js'
import { addressAddPage } from './page.js'
import { copyFor } from '../../../shared/copy.js'
import {
  addressAddPath,
  addressBookPath,
  addressTypePath
} from '../../../shared/paths.js'
import { createLogger } from '../../../../common/helpers/logging/logger.js'
import { tenantFields } from '../../../../common/helpers/logging/log-fields.js'
import {
  storedChosenAddressType,
  clearAddInProgress,
  storeEnteredAddress,
  storedEnteredAddress
} from '../add-in-progress.js'
import { addFormCountryOffer, GB_COUNTRY } from '../address-countries.js'
import {
  addressRules,
  formValuesOf,
  postedRolesOf,
  rolesErrorsOf
} from '../fields.js'
import { setSuccessMessage } from '../success-message.js'
import {
  handshakeLogFields,
  resolveHandshakeContext,
  syncHandshakeContext
} from '../handshake-context.js'
import {
  ADDRESS_LANDING,
  rolesToSaveForParty,
  buildReturnUrl,
  isReceivingParty,
  ownAndOtherRolesOfParty
} from '../journey-registry.js'
import { addressBookPageHref } from '../view-model/list.js'
import { copy as en } from '../copy/copy.en.js'
import { copy as cy } from '../copy/copy.cy.js'

const logger = createLogger()
const view = 'address-book/add/add'
const copy = copyFor({ en, cy })

const ADD_MODES = Object.freeze({
  ADDRESS_BOOK: 'address-book',
  ROLE_HANDSHAKE: 'role-handshake'
})

const addModeFor = (handshakeContext) =>
  handshakeContext ? ADD_MODES.ROLE_HANDSHAKE : ADD_MODES.ADDRESS_BOOK

const backHrefFor = (addMode, handshakeContext) =>
  addMode === ADD_MODES.ADDRESS_BOOK
    ? addressTypePath()
    : buildReturnUrl(handshakeContext)

const offersUnitedKingdomOnly = (addMode, { handshakeContext, addressType }) =>
  addMode === ADD_MODES.ADDRESS_BOOK
    ? isReceivingAddressType(addressType)
    : isReceivingParty(handshakeContext)

const openingEntryFor = (
  request,
  addMode,
  { handshakeContext, addressType }
) => {
  const onlyOfferedCountry = offersUnitedKingdomOnly(addMode, {
    handshakeContext,
    addressType
  })
    ? { countryCode: GB_COUNTRY.code }
    : {}
  if (addMode !== ADD_MODES.ADDRESS_BOOK) {
    return { formValues: formValuesOf(onlyOfferedCountry), tickedRoles: [] }
  }
  const {
    formValues = formValuesOf({ countryCode: GB_COUNTRY.code }),
    tickedRoles
  } = storedEnteredAddress(request)
  return { formValues: { ...formValues, ...onlyOfferedCountry }, tickedRoles }
}

const countryOfferFor = (addMode, { handshakeContext, addressType }) =>
  addFormCountryOffer(copy.form.countryPlaceholder, {
    unitedKingdomOnly: offersUnitedKingdomOnly(addMode, {
      handshakeContext,
      addressType
    })
  })

const addressBookAddressTypeOf = (request, addMode) =>
  addMode === ADD_MODES.ADDRESS_BOOK
    ? storedChosenAddressType(request)
    : undefined

const cancelUrlFor = (addMode, handshakeContext) =>
  addMode === ADD_MODES.ADDRESS_BOOK
    ? addressBookPath()
    : buildReturnUrl(handshakeContext, { landing: ADDRESS_LANDING.CANCEL })

const landingChosenBy = (payload) =>
  payload.action === ADDRESS_LANDING.RETURN
    ? ADDRESS_LANDING.RETURN
    : ADDRESS_LANDING.SELECT

const placeRolesFirst = (roles) => [
  ...roles.filter((role) => PLACE_ROLES.includes(role)),
  ...roles.filter((role) => !PLACE_ROLES.includes(role))
]

const roleItemsOf = (roles, tickedRoles) =>
  roles.map((role) => ({
    value: role,
    text: copy.roles.options[role].label,
    checked: tickedRoles.includes(role)
  }))

const rolesQuestionFor = (
  addMode,
  handshakeContext,
  { addressType, tickedRoles }
) => {
  if (addMode === ADD_MODES.ADDRESS_BOOK) {
    return {
      legend: copy.roles.legendByAddressType[addressType],
      hint: copy.roles.hint,
      items: roleItemsOf(
        placeRolesFirst(ROLES_BY_ADDRESS_TYPE[addressType]),
        tickedRoles
      )
    }
  }
  const { ownRole, otherRoles } = ownAndOtherRolesOfParty(handshakeContext)
  if (otherRoles.length === 0) {
    return null
  }
  return {
    legend: copy.roles.journeyLegend,
    hint: copy.roles.journeyHint(copy.roles.options[ownRole].label),
    items: roleItemsOf(otherRoles, tickedRoles)
  }
}

const buildView = (
  toolkit,
  {
    addMode,
    formValues,
    countryItems,
    errors = {},
    recoverableError = false,
    handshakeContext = null,
    addressType,
    tickedRoles = []
  }
) =>
  toolkit
    .view(view, {
      ...kit.base(copy.add.title, {
        recoverableError,
        backLink: backHrefFor(addMode, handshakeContext),
        journeyStrip:
          addMode === ADD_MODES.ADDRESS_BOOK
            ? null
            : kit.draftJourneyStrip(handshakeContext.notificationId)
      }),
      copy,
      formValues,
      countryItems,
      rolesQuestion: rolesQuestionFor(addMode, handshakeContext, {
        addressType,
        tickedRoles
      }),
      errors,
      errorSummary: kit.errorSummary(errors),
      handshakeContext,
      addMode,
      addModes: ADD_MODES,
      addressLanding: ADDRESS_LANDING,
      cancelHref: cancelUrlFor(addMode, handshakeContext)
    })
    .header('Cache-Control', 'no-store')

const handBackAddress = (
  toolkit,
  handshakeContext,
  { organisationId, addressId, landing }
) => {
  logger.info(
    {
      ...handshakeLogFields(handshakeContext, {
        organisationId,
        addressId,
        landing
      })
    },
    'Address handed back to the journey'
  )
  return toolkit.redirect(
    buildReturnUrl(handshakeContext, { addressId, landing })
  )
}

const redirectAfterCancel = (
  toolkit,
  { addMode, handshakeContext, organisationId }
) => {
  if (addMode !== ADD_MODES.ADDRESS_BOOK) {
    logger.info(
      handshakeLogFields(handshakeContext, { organisationId }),
      'Cancel handed back to the journey'
    )
  }
  return toolkit.redirect(cancelUrlFor(addMode, handshakeContext))
}

const redirectIfNoAddressTypeChosen = (request, toolkit, addMode) => {
  if (addMode !== ADD_MODES.ADDRESS_BOOK) {
    return undefined
  }
  const storedAddressType = storedChosenAddressType(request)
  if (ADDRESS_FORM_TYPES.includes(storedAddressType)) {
    return undefined
  }
  request.logger.info(
    {
      ...tenantFields({
        organisationId: kit.requireOrganisationId(request),
        storedAddressType
      })
    },
    'No address type chosen that this form serves, sending the user to choose one'
  )
  return toolkit.redirect(addressTypePath())
}

const get = async (request, toolkit) => {
  const handshakeContext = syncHandshakeContext(request)
  const addMode = addModeFor(handshakeContext)

  const redirectToTypePage = redirectIfNoAddressTypeChosen(
    request,
    toolkit,
    addMode
  )
  if (redirectToTypePage) {
    return redirectToTypePage
  }

  const addressType = addressBookAddressTypeOf(request, addMode)
  const { formValues, tickedRoles } = openingEntryFor(request, addMode, {
    handshakeContext,
    addressType
  })
  const { countryItems } = await countryOfferFor(addMode, {
    handshakeContext,
    addressType
  })

  return buildView(toolkit, {
    addMode,
    formValues,
    countryItems,
    handshakeContext,
    addressType,
    tickedRoles
  })
}

const logDiscardedRoles = ({ logContext, postedRoles, savedRoles }) => {
  const { handshakeContext, ...ids } = logContext
  const discardedRoles = postedRoles.filter(
    (role) => !savedRoles.includes(role)
  )
  if (discardedRoles.length > 0) {
    logger.info(
      handshakeLogFields(handshakeContext, { ...ids, discardedRoles }),
      'Posted roles the address page does not offer were not saved'
    )
  }
}

const rolesErrorsFor = (addMode, savedRoles) =>
  addMode === ADD_MODES.ADDRESS_BOOK ? rolesErrorsOf(savedRoles) : undefined

const rolesToSave = ({
  addMode,
  handshakeContext,
  addressType,
  postedRoles
}) =>
  addMode === ADD_MODES.ADDRESS_BOOK
    ? keepRolesOfferedBy(addressType, postedRoles)
    : rolesToSaveForParty(handshakeContext, postedRoles)

const finishAddressBookAdd = (
  request,
  toolkit,
  { organisationId, createdAddress, addressType }
) => {
  logger.info(
    tenantFields({ organisationId, addressId: createdAddress.id, addressType }),
    'Address added from the address book'
  )
  clearAddInProgress(request)
  setSuccessMessage(request, copy.successBanner.added(createdAddress.name))
  return toolkit.redirect(addressBookPageHref(1, { addressType }))
}

const rerenderAfterCreateFailure = (err, { logContext, rerender }) => {
  const { handshakeContext, ...ids } = logContext
  if (Boom.isBoom(err)) {
    throw err
  }
  if (isValidationFailure(err)) {
    logger.warn(
      { err, ...handshakeLogFields(handshakeContext, ids) },
      'Address book refused the new address'
    )
    return rerender({ errors: mapApiErrorsToFormErrors(err.body) }).code(
      HTTP_STATUS_BAD_REQUEST
    )
  }
  logger.error(
    { err, ...handshakeLogFields(handshakeContext, ids) },
    'Failed to create address'
  )
  return rerender({ recoverableError: true }).code(
    HTTP_STATUS_INTERNAL_SERVER_ERROR
  )
}

const createAddressAndRespond = async (
  request,
  toolkit,
  {
    handshakeContext,
    organisationId,
    addressType,
    landing,
    addMode,
    addressToCreate
  }
) => {
  const createdAddress = await createAddress(organisationId, addressToCreate)
  return addMode === ADD_MODES.ADDRESS_BOOK
    ? finishAddressBookAdd(request, toolkit, {
        organisationId,
        createdAddress,
        addressType
      })
    : handBackAddress(toolkit, handshakeContext, {
        organisationId,
        addressId: createdAddress.id,
        landing
      })
}

const submitAddress = async (
  request,
  toolkit,
  {
    addMode,
    handshakeContext,
    organisationId,
    postedValues,
    postedRoles,
    addressType,
    landing
  }
) => {
  const { countryItems, countryCodes } = await countryOfferFor(addMode, {
    handshakeContext,
    addressType
  })
  const rerender = (model) =>
    buildView(toolkit, {
      addMode,
      formValues: postedValues,
      countryItems,
      handshakeContext,
      addressType,
      tickedRoles: postedRoles,
      ...model
    })
  const logContext = { organisationId, handshakeContext, addressType }
  try {
    const { errors: fieldErrors, value: validatedAddress } = validate(
      addressRules(countryCodes),
      postedValues
    )
    const savedRoles = rolesToSave({
      addMode,
      handshakeContext,
      addressType,
      postedRoles
    })
    const rolesErrors = rolesErrorsFor(addMode, savedRoles)
    if (fieldErrors || rolesErrors) {
      return rerender({ errors: { ...fieldErrors, ...rolesErrors } }).code(
        HTTP_STATUS_BAD_REQUEST
      )
    }
    logDiscardedRoles({ logContext, postedRoles, savedRoles })
    return await createAddressAndRespond(request, toolkit, {
      handshakeContext,
      organisationId,
      addressType,
      landing,
      addMode,
      addressToCreate: { ...validatedAddress, roles: savedRoles }
    })
  } catch (err) {
    return rerenderAfterCreateFailure(err, { logContext, rerender })
  }
}

const post = async (request, toolkit) => {
  const handshakeContext = resolveHandshakeContext(request)
  const addMode = addModeFor(handshakeContext)
  const payload = request.payload ?? {}
  const organisationId = kit.requireOrganisationId(request)
  if (payload.cancel) {
    return redirectAfterCancel(toolkit, {
      addMode,
      handshakeContext,
      organisationId
    })
  }
  const redirectToTypePage = redirectIfNoAddressTypeChosen(
    request,
    toolkit,
    addMode
  )
  if (redirectToTypePage) {
    return redirectToTypePage
  }
  const postedValues = formValuesOf(payload)
  const postedRoles = postedRolesOf(payload)
  const addressType = addressBookAddressTypeOf(request, addMode)
  if (addMode === ADD_MODES.ADDRESS_BOOK) {
    storeEnteredAddress(request, {
      formValues: postedValues,
      tickedRoles: keepRolesOfferedBy(addressType, postedRoles)
    })
  }

  return submitAddress(request, toolkit, {
    addMode,
    handshakeContext,
    organisationId,
    postedValues,
    postedRoles,
    addressType,
    landing: landingChosenBy(payload)
  })
}

export const routes = kit.pageRoutes(addressAddPage, addressAddPath(), {
  get,
  post
})
