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

const employeeAccount = {
  sub: 'c0a1b2c3-0001-4000-8000-000000000001',
  email: 'ins-contract.employee@example.test',
  firstName: 'Eve',
  lastName: 'Employee',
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
      roles: [{ serviceId: stubServiceId, roleName: 'Notifier', status: 3 }],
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
      roles: [{ serviceId: stubServiceId, roleName: 'Notifier', status: 3 }],
      enrolmentRequestCount: 0
    }
  ]
}

/**
 * A stub user who is an employee of an organisation and holds the `Notifier` role
 * for the service, with the claims, relationships and roles their tokens
 * carry. `setUp` writes the account through the stub's Admin API.
 */
export const stubEmployee = {
  setUp: () => putStubAccount(employeeAccount),
  credentials: { username: 'ins-contract.employee@example.test' },
  claims: {
    sub: 'c0a1b2c3-0001-4000-8000-000000000001',
    contactId: 'c0a1b2c3-0001-4000-8000-0000000000c1',
    email: 'ins-contract.employee@example.test',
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
      roleName: 'Notifier',
      status: '3'
    }
  ]
}

/**
 * A stub user who is a citizen, with no organisation, and holds the
 * `Notifier` role for the service, with the claims, relationships and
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
      roleName: 'Notifier',
      status: '3'
    }
  ]
}

const otherServiceId = 'b6f7b9be-4b3e-4b1a-9c3a-222222222222'

const employeeWithSeveralRolesAccount = {
  sub: 'c0a1b2c3-0003-4000-8000-000000000003',
  email: 'ins-contract.employee-several-roles@example.test',
  firstName: 'Sam',
  lastName: 'Employee',
  contactId: 'c0a1b2c3-0003-4000-8000-0000000000c3',
  loa: 1,
  aal: 1,
  amr: 'scp',
  relationships: [
    {
      relationshipId: 'c0a1b2c3-0003-4000-8000-0000000000a3',
      organisationId: 'c0a1b2c3-0003-4000-8000-0000000000b3',
      organisationName: 'INS Contract Test Ltd',
      organisationLoa: 1,
      relationship: 'Employee',
      relationshipLoa: 1,
      roles: [
        { serviceId: stubServiceId, roleName: 'Notifier', status: 3 },
        { serviceId: stubServiceId, roleName: 'Reader', status: 3 },
        { serviceId: otherServiceId, roleName: 'Finance Officer', status: 3 }
      ],
      enrolmentRequestCount: 0
    }
  ]
}

const citizenWithSeveralRolesAccount = {
  sub: 'c0a1b2c3-0004-4000-8000-000000000004',
  email: 'ins-contract.citizen-several-roles@example.test',
  firstName: 'Sol',
  lastName: 'Citizen',
  contactId: 'c0a1b2c3-0004-4000-8000-0000000000c4',
  loa: 1,
  aal: 1,
  amr: 'scp',
  relationships: [
    {
      relationshipId: 'c0a1b2c3-0004-4000-8000-0000000000a4',
      relationship: 'Citizen',
      relationshipLoa: 0,
      roles: [
        { serviceId: stubServiceId, roleName: 'Notifier', status: 3 },
        { serviceId: stubServiceId, roleName: 'Reader', status: 3 },
        { serviceId: otherServiceId, roleName: 'Finance Officer', status: 3 }
      ],
      enrolmentRequestCount: 0
    }
  ]
}

/**
 * A stub user who is an employee of an organisation and holds the
 * `Notifier` and `Reader` roles for the service, and `Finance Officer` for
 * another service, with the claims and roles their tokens carry. `setUp`
 * writes the account through the stub's Admin API.
 */
export const stubEmployeeWithSeveralRoles = {
  setUp: () => putStubAccount(employeeWithSeveralRolesAccount),
  credentials: { username: 'ins-contract.employee-several-roles@example.test' },
  claims: {
    sub: 'c0a1b2c3-0003-4000-8000-000000000003',
    currentRelationshipId: 'c0a1b2c3-0003-4000-8000-0000000000a3',
    enrolmentCount: 2
  },
  roles: [
    {
      relationshipId: 'c0a1b2c3-0003-4000-8000-0000000000a3',
      roleName: 'Notifier',
      status: '3'
    },
    {
      relationshipId: 'c0a1b2c3-0003-4000-8000-0000000000a3',
      roleName: 'Reader',
      status: '3'
    }
  ]
}

/**
 * A stub user who is a citizen, with no organisation, and holds the
 * `Notifier` and `Reader` roles for the service, and `Finance Officer` for
 * another service, with the claims and roles their tokens carry. `setUp`
 * writes the account through the stub's Admin API.
 */
export const stubCitizenWithSeveralRoles = {
  setUp: () => putStubAccount(citizenWithSeveralRolesAccount),
  credentials: { username: 'ins-contract.citizen-several-roles@example.test' },
  claims: {
    sub: 'c0a1b2c3-0004-4000-8000-000000000004',
    currentRelationshipId: 'c0a1b2c3-0004-4000-8000-0000000000a4',
    enrolmentCount: 2
  },
  roles: [
    {
      relationshipId: 'c0a1b2c3-0004-4000-8000-0000000000a4',
      roleName: 'Notifier',
      status: '3'
    },
    {
      relationshipId: 'c0a1b2c3-0004-4000-8000-0000000000a4',
      roleName: 'Reader',
      status: '3'
    }
  ]
}
