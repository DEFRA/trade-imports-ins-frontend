import { test, expect } from '@playwright/test'

import { ADDRESS_TYPES } from '../../../services/address-book/index.js'
import { GB_COUNTRY } from '../address-countries.js'
import {
  expectAddressBookList,
  expectAddressBookTabSelected
} from './address-book-list.js'
import {
  openDestinationAddressDetails,
  expectEveryCountryOfferedWithNoPlaceholder,
  fieldLabels,
  fieldLabelsInFormOrder,
  setFieldValue,
  backLink,
  malformedEmail
} from './address-form.js'
import { expectNoSeriousOrCriticalViolations } from '../../../../../../fit/axe.js'
import { expectDashboard } from '../../dashboard/fit/dashboard.js'
import { expectErrorFocusOn } from '../../../../../../fit/error-focus.js'
import { signInAndOpen } from '../../../../../../fit/sign-in.js'
import { withReturn } from './return-query.js'
import {
  seedAddress,
  MALFORMED_ADDRESS_ID,
  UNKNOWN_ADDRESS_ID
} from './seed-address.js'
import {
  addressEditPath,
  addressPath,
  dashboardPath
} from '../../../shared/paths.js'

const { id: seedAddressId, ...seedValues } = seedAddress
const seedEditPath = addressEditPath(seedAddressId)

const uniqueOrganisationId = (purpose) =>
  `stub-org-edit-${purpose}-${crypto.randomUUID()}`

const openEditForm = (
  page,
  organisationId,
  { addressId = seedAddressId, returnTo } = {}
) =>
  signInAndOpen(
    page,
    organisationId,
    withReturn(addressEditPath(addressId), returnTo)
  )

const save = (page) =>
  page.getByRole('button', { name: 'Save changes' }).click()

const cancel = (page) => page.getByRole('button', { name: 'Cancel' }).click()

test.describe('edit address', () => {
  test('is headed Edit address and contact details and prefills every field from the stored address', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-render')

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Edit address and contact details'
      })
    ).toBeVisible()
    for (const [field, value] of Object.entries(seedValues)) {
      await expect(
        page.getByLabel(fieldLabels[field], { exact: true })
      ).toHaveValue(value)
    }
  })

  test('groups fields under Address and Contact details', async ({ page }) => {
    await openEditForm(page, 'stub-org-edit-sections')

    for (const name of ['Address', 'Contact details']) {
      await expect(
        page.getByRole('heading', { level: 2, name, exact: true })
      ).toBeVisible()
    }
  })

  test('hints that international phone numbers include the country code', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-phone-hint')

    await expect(
      page.getByLabel(fieldLabels.phone)
    ).toHaveAccessibleDescription(
      'For international numbers include the country code'
    )
  })

  test('has a Back link to the address details', async ({ page }) => {
    await openEditForm(page, 'stub-org-edit-back')

    await expect(backLink(page)).toHaveAttribute(
      'href',
      addressPath(seedAddressId)
    )
  })

  test('asks for the nine address fields in the add form order, Email address before Phone number', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-field-order')

    await expect(page.locator('form label')).toHaveText(fieldLabelsInFormOrder)
  })

  test('lists the countries alphabetically with no blank option and the stored country selected', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-countries')

    const select = page.getByLabel(fieldLabels.countryCode)
    await expectEveryCountryOfferedWithNoPlaceholder(select)
    await expect(select).toHaveValue('GB')
  })

  test('lists United Kingdom alone, selected, with no blank option for a destination, consignee or importer address', async ({
    page
  }) => {
    await openDestinationAddressDetails(page, 'stub-org-edit-destination-uk')
    await page.getByRole('button', { name: 'Edit' }).click()

    const select = page.getByLabel(fieldLabels.countryCode)
    await expect(select.getByRole('option')).toHaveText([GB_COUNTRY.name])
    await expect(select).toHaveValue(GB_COUNTRY.code)
  })

  test('has no serious or critical axe violations', async ({ page }) => {
    await openEditForm(page, 'stub-org-edit-axe')

    await expectNoSeriousOrCriticalViolations(page, 'Edit address')
  })

  test('a rejected save keeps the edits rather than the stored address', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-required')

    await setFieldValue(page, 'townOrCity', 'Fort William')
    await setFieldValue(page, 'name', '')
    await save(page)

    await expectErrorFocusOn(page, {
      message: 'Enter a name or organisation',
      label: fieldLabels.name,
      expectedValue: '',
      url: seedEditPath
    })
    await expect(page.getByLabel(fieldLabels.townOrCity)).toHaveValue(
      'Fort William'
    )
  })

  test('a malformed email is rejected and the value preserved', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-email')

    await setFieldValue(page, 'email', malformedEmail)
    await save(page)

    await expectErrorFocusOn(page, {
      message: 'Enter an email address in the correct format',
      label: fieldLabels.email,
      expectedValue: malformedEmail,
      url: seedEditPath
    })
  })

  test('the validation error state has no serious or critical axe violations', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-validation-axe')

    await setFieldValue(page, 'name', '')
    await save(page)
    await expect(page.getByRole('alert')).toBeVisible()

    await expectNoSeriousOrCriticalViolations(
      page,
      'Edit address validation error'
    )
  })

  test('saving changes confirms them on the address book and renames the address row', async ({
    page
  }) => {
    const newName = 'Glen Tanar Estate'
    await openEditForm(page, uniqueOrganisationId('save'))

    await setFieldValue(page, 'name', newName)
    await setFieldValue(page, 'townOrCity', 'Aboyne')
    await save(page)

    await expectAddressBookTabSelected(page, ADDRESS_TYPES.ORIGIN_OR_CONSIGNOR)
    await expect(page.getByText(`${newName} address updated`)).toBeVisible()
    await expect(
      page.getByRole('link', { name: `View ${newName}` })
    ).toHaveAttribute('href', addressPath(seedAddressId))
  })

  test('saving changes to a destination address lands on the Destination, Consignee and Importer tab with the updated banner', async ({
    page
  }) => {
    const newName = 'Glen Tanar Estate'
    await openDestinationAddressDetails(page, 'stub-org-edit-destination')
    await page.getByRole('button', { name: 'Edit' }).click()

    await setFieldValue(page, 'name', newName)
    await save(page)

    await expectAddressBookTabSelected(
      page,
      ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER
    )
    await expect(page.getByText(`${newName} address updated`)).toBeVisible()
  })

  test('Cancel opens the address details with the stored name unchanged', async ({
    page
  }) => {
    await openEditForm(page, 'stub-org-edit-cancel')

    await setFieldValue(page, 'name', 'Should not be saved')
    await cancel(page)

    await expect(page).toHaveURL(addressPath(seedAddressId))
    await expect(
      page.getByRole('heading', { level: 1, name: seedAddress.name })
    ).toBeVisible()
  })

  test.describe('opened from the dashboard', () => {
    test('has a Back link to the dashboard', async ({ page }) => {
      await openEditForm(page, 'stub-org-edit-back-return', {
        returnTo: dashboardPath()
      })

      await expect(backLink(page)).toHaveAttribute('href', dashboardPath())
    })

    test('Cancel goes to the dashboard', async ({ page }) => {
      await openEditForm(page, 'stub-org-edit-cancel-return', {
        returnTo: dashboardPath()
      })

      await cancel(page)

      await expectDashboard(page)
    })
  })

  test.describe('dead links', () => {
    test('an unknown address id returns to the address book', async ({
      page
    }) => {
      await openEditForm(page, 'stub-org-edit-unknown', {
        addressId: UNKNOWN_ADDRESS_ID
      })

      await expectAddressBookList(page)
    })

    test('an unknown address id with a return lands on the return', async ({
      page
    }) => {
      await openEditForm(page, 'stub-org-edit-unknown-return', {
        addressId: UNKNOWN_ADDRESS_ID,
        returnTo: dashboardPath()
      })

      await expectDashboard(page)
    })

    test('a malformed address id returns to the address book', async ({
      page
    }) => {
      await openEditForm(page, 'stub-org-edit-malformed', {
        addressId: MALFORMED_ADDRESS_ID
      })

      await expectAddressBookList(page)
    })
  })
})
