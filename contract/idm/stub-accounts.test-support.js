const stubAdminUrl = 'http://localhost:3200/admin'
const stubAdminApiKey = 'contract-test-admin-key'

/**
 * The service the stub's contract test users hold their roles for.
 */
export const stubServiceId = 'b6f7b9be-4b3e-4b1a-9c3a-111111111111'

const putStubAccount = async (account) => {
  const response = await fetch(`${stubAdminUrl}/accounts/${account.sub}`, {
    method: 'PUT',
    headers: { 'api-key': stubAdminApiKey, 'content-type': 'application/json' },
    body: JSON.stringify(account)
  })
  if (response.status !== 200) {
    throw new Error(
      `The stub's Admin API answered ${response.status} to writing ${account.email}: ${await response.text()}`
    )
  }
}

const organisationUserAccount = {
  sub: 'c0a1b2c3-0001-4000-8000-000000000001',
  email: 'ins-contract.organisation@example.test',
  firstName: 'Olivia',
  lastName: 'Organisation',
  contactId: 'c0a1b2c3-0001-4000-8000-0000000000c1',
  loa: 1,
  aal: 1,
  amr: 'scp',
  relationships: [
    {
      relationshipId: 'c0a1b2c3-0001-4000-8000-0000000000a1',
      organisationId: 'c0a1b2c3-0001-4000-8000-0000000000b1',
      organisationName: 'INS Contract Test Ltd',
      organisationLoa: 1,
      relationship: 'Employee',
      relationshipLoa: 1,
      roles: [{ serviceId: stubServiceId, roleName: 'Applicant', status: 3 }],
      enrolmentRequestCount: 0
    }
  ]
}

const citizenAccount = {
  sub: 'c0a1b2c3-0002-4000-8000-000000000002',
  email: 'ins-contract.citizen@example.test',
  firstName: 'Cora',
  lastName: 'Citizen',
  contactId: 'c0a1b2c3-0002-4000-8000-0000000000c2',
  loa: 1,
  aal: 1,
  amr: 'scp',
  relationships: [
    {
      relationshipId: 'c0a1b2c3-0002-4000-8000-0000000000a2',
      relationship: 'Citizen',
      relationshipLoa: 0,
      roles: [{ serviceId: stubServiceId, roleName: 'Applicant', status: 3 }],
      enrolmentRequestCount: 0
    }
  ]
}

/**
 * A stub user who acts for an organisation and holds the `Applicant` role
 * for the service, with the claims, relationships and roles their tokens
 * carry. `setUp` writes the account through the stub's Admin API.
 */
export const stubOrganisationUser = {
  setUp: () => putStubAccount(organisationUserAccount),
  credentials: { username: 'ins-contract.organisation@example.test' },
  claims: {
    sub: 'c0a1b2c3-0001-4000-8000-000000000001',
    contactId: 'c0a1b2c3-0001-4000-8000-0000000000c1',
    email: 'ins-contract.organisation@example.test',
    amr: 'scp',
    currentRelationshipId: 'c0a1b2c3-0001-4000-8000-0000000000a1',
    enrolmentCount: 1,
    enrolmentRequestCount: 0
  },
  relationships: [
    {
      relationshipId: 'c0a1b2c3-0001-4000-8000-0000000000a1',
      organisationId: 'c0a1b2c3-0001-4000-8000-0000000000b1',
      organisationName: 'INS Contract Test Ltd',
      organisationLoa: '1',
      relationship: 'Employee',
      relationshipLoa: '1'
    }
  ],
  roles: [
    {
      relationshipId: 'c0a1b2c3-0001-4000-8000-0000000000a1',
      roleName: 'Applicant',
      status: '3'
    }
  ]
}

/**
 * A stub user who is a citizen, with no organisation, and holds the
 * `Applicant` role for the service, with the claims, relationships and
 * roles their tokens carry. `setUp` writes the account through the stub's
 * Admin API.
 */
export const stubCitizen = {
  setUp: () => putStubAccount(citizenAccount),
  credentials: { username: 'ins-contract.citizen@example.test' },
  claims: {
    sub: 'c0a1b2c3-0002-4000-8000-000000000002',
    contactId: 'c0a1b2c3-0002-4000-8000-0000000000c2',
    email: 'ins-contract.citizen@example.test',
    amr: 'scp',
    currentRelationshipId: 'c0a1b2c3-0002-4000-8000-0000000000a2',
    enrolmentCount: 1,
    enrolmentRequestCount: 0
  },
  relationships: [
    {
      relationshipId: 'c0a1b2c3-0002-4000-8000-0000000000a2',
      organisationId: '',
      organisationName: '',
      organisationLoa: '0',
      relationship: 'Citizen',
      relationshipLoa: '0'
    }
  ],
  roles: [
    {
      relationshipId: 'c0a1b2c3-0002-4000-8000-0000000000a2',
      roleName: 'Applicant',
      status: '3'
    }
  ]
}
