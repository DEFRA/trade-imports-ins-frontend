import { test, expect } from '@playwright/test'

import { ADDRESS_TYPES } from '../../../services/address-book/index.js'
import {
  expectAddressBookList,
  expectAddressBookTabSelected,
  openAddressBookList
} from './address-book-list.js'
import { expectNoSeriousOrCriticalViolations } from '../../../../../../fit/axe.js'
import {
  addValidAddressToFreshOrganisation,
  originOrConsignorListUrl,
  validAddress,
  validAddressViewLink
} from './address-form.js'
import { expectDashboard } from '../../dashboard/fit/dashboard.js'
import { withReturn } from './return-query.js'
import {
  seedAddress,
  MALFORMED_ADDRESS_ID,
  UNKNOWN_ADDRESS_ID
} from './seed-address.js'
import {
  addressDeletePath,
  addressEditPath,
  addressPath,
  dashboardPath
} from '../../../shared/paths.js'
import { signInAndOpen } from '../../../../../../fit/sign-in.js'

const seedViewPath = addressPath(seedAddress.id)
const seedEditPath = addressEditPath(seedAddress.id)
const seedDeletePath = addressDeletePath(seedAddress.id)

const IGNORED_RETURNS = [
  ['another origin', 'https://evil.example/'],
  ['protocol-relative', '//evil.example/'],
  ['not a path', 'address-book']
]

const openAddressDetails = (
  page,
  organisationId,
  { addressId = seedAddress.id, returnTo } = {}
) =>
  signInAndOpen(
    page,
    organisationId,
    withReturn(addressPath(addressId), returnTo)
  )

test.describe('view address', () => {
  test('clicking View on a row opens that address details page', async ({
    page
  }) => {
    await openAddressBookList(page, { organisationId: 'stub-org-view-open' })

    await page.getByRole('link', { name: `View ${seedAddress.name}` }).click()

    await expect(page).toHaveURL(seedViewPath)
    await expect(
      page.getByRole('heading', { level: 1, name: seedAddress.name })
    ).toBeVisible()
  })

  test('shows every field of an address except a blank address line 2 and county', async ({
    page
  }) => {
    await openAddressDetails(page, 'stub-org-view-rows')

    await expect(page.getByRole('term')).toHaveText([
      'Name or organisation',
      'Address line 1',
      'Town or city',
      'Postcode or Zip code',
      'Country',
      'Email address',
      'Phone number'
    ])
    await expect(page.getByRole('definition')).toHaveText([
      seedAddress.name,
      seedAddress.addressLine1,
      seedAddress.townOrCity,
      seedAddress.postcode,
      'United Kingdom',
      seedAddress.email,
      seedAddress.phone
    ])
  })

  test('shows every field of an address, address line 2 and County (optional) included, when the address has them', async ({
    page
  }) => {
    await addValidAddressToFreshOrganisation(page, {
      organisationPrefix: 'stub-org-view-optional'
    })
    await validAddressViewLink(page).click()

    await expect(page.getByRole('term')).toHaveText([
      'Name or organisation',
      'Address line 1',
      'Address line 2 (optional)',
      'Town or city',
      'County (optional)',
      'Postcode or Zip code',
      'Country',
      'Email address',
      'Phone number'
    ])
    await expect(page.getByRole('definition')).toHaveText([
      validAddress.name,
      validAddress.addressLine1,
      validAddress.addressLine2,
      validAddress.townOrCity,
      validAddress.county,
      validAddress.postcode,
      'United Kingdom',
      validAddress.email,
      validAddress.phone
    ])
  })

  test('offers Edit as a secondary button and Delete as a warning button for the address being viewed', async ({
    page
  }) => {
    await openAddressDetails(page, 'stub-org-view-actions')

    const editButton = page.getByRole('button', { name: 'Edit' })
    const deleteButton = page.getByRole('button', { name: 'Delete' })

    await expect(editButton).toBeVisible()
    await expect(editButton).toHaveAttribute('href', seedEditPath)
    await expect(editButton).toHaveClass(/govuk-button--secondary/)
    await expect(deleteButton).toBeVisible()
    await expect(deleteButton).toHaveAttribute('href', seedDeletePath)
    await expect(deleteButton).toHaveClass(/govuk-button--warning/)
  })

  test.describe('dead links', () => {
    test('an unknown address id returns to the address book', async ({
      page
    }) => {
      await openAddressDetails(page, 'stub-org-view-unknown', {
        addressId: UNKNOWN_ADDRESS_ID
      })

      await expectAddressBookList(page)
    })

    test('a dead link carrying an honoured return lands on it', async ({
      page
    }) => {
      await openAddressDetails(page, 'stub-org-view-dead-return', {
        addressId: UNKNOWN_ADDRESS_ID,
        returnTo: dashboardPath()
      })

      await expectDashboard(page)
    })

    test('a malformed address id returns to the address book', async ({
      page
    }) => {
      await openAddressDetails(page, 'stub-org-view-malformed', {
        addressId: MALFORMED_ADDRESS_ID
      })

      await expectAddressBookList(page)
    })

    test("another organisation's address returns to the address book", async ({
      page
    }) => {
      await addValidAddressToFreshOrganisation(page, {
        organisationPrefix: 'stub-org-view-owner'
      })
      const href = await validAddressViewLink(page).getAttribute('href')

      await signInAndOpen(
        page,
        `stub-org-view-other-${crypto.randomUUID()}`,
        href
      )

      await expectAddressBookList(page)
      await expect(page.getByText(validAddress.name)).toHaveCount(0)
    })

    test('a deleted address returns to the address book', async ({ page }) => {
      await signInAndOpen(
        page,
        `stub-org-view-deleted-${crypto.randomUUID()}`,
        seedDeletePath
      )
      await page
        .getByRole('button', { name: 'Yes, delete', exact: true })
        .click()
      await page.goto(seedViewPath)

      await expectAddressBookList(page)
    })
  })

  test('Back returns to the Origin and Consignor tab for an origin address', async ({
    page
  }) => {
    await openAddressDetails(page, 'stub-org-view-back')

    await page.getByRole('link', { name: 'Back', exact: true }).click()

    await expectAddressBookTabSelected(page, ADDRESS_TYPES.ORIGIN_OR_CONSIGNOR)
  })

  test('Back returns to the Destination, Consignee and Importer tab for a destination address', async ({
    page
  }) => {
    await addValidAddressToFreshOrganisation(page, {
      organisationPrefix: 'stub-org-view-back-destination',
      addressType: ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER
    })
    await validAddressViewLink(page).click()

    await page.getByRole('link', { name: 'Back', exact: true }).click()

    await expectAddressBookTabSelected(
      page,
      ADDRESS_TYPES.DESTINATION_CONSIGNEE_OR_IMPORTER
    )
  })

  test('has no serious or critical axe violations', async ({ page }) => {
    await openAddressDetails(page, 'stub-org-view-axe')

    await expectNoSeriousOrCriticalViolations(page, 'Address details')
  })
})

test.describe('view address return', () => {
  test('Back follows an INS return, and Edit and Delete carry it on', async ({
    page
  }) => {
    await openAddressDetails(page, 'stub-org-view-return', {
      returnTo: dashboardPath()
    })

    await expect(page.getByRole('button', { name: 'Edit' })).toHaveAttribute(
      'href',
      withReturn(seedEditPath, dashboardPath())
    )
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveAttribute(
      'href',
      withReturn(seedDeletePath, dashboardPath())
    )

    await page.getByRole('link', { name: 'Back', exact: true }).click()

    await expectDashboard(page)
  })

  for (const [kind, ignoredReturn] of IGNORED_RETURNS) {
    test(`ignores a return that is ${kind}`, async ({ page }) => {
      await openAddressDetails(page, `stub-org-view-ignore-${kind}`, {
        returnTo: ignoredReturn
      })

      await expect(
        page.getByRole('link', { name: 'Back', exact: true })
      ).toHaveAttribute('href', originOrConsignorListUrl)
      await expect(
        page.getByRole('button', { name: 'Edit', exact: true })
      ).toHaveAttribute('href', seedEditPath)
      await expect(
        page.getByRole('button', { name: 'Delete', exact: true })
      ).toHaveAttribute('href', seedDeletePath)
    })
  }

  test('in stub mode a return on the animals frontend is ignored', async ({
    page
  }) => {
    await openAddressDetails(page, 'stub-org-view-return-animals', {
      returnTo: 'http://localhost:3000/live-animals/notifications'
    })

    await expect(
      page.getByRole('link', { name: 'Back', exact: true })
    ).toHaveAttribute('href', originOrConsignorListUrl)
  })
})
