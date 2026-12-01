import { relationshipsOf, rolesOf } from './idm-claims.test-support.js'
import { signInForIdTokenClaims } from './idm-sign-in.test-support.js'
import { describeForUser, idmUnderTest } from './idm-under-test.test-support.js'

const idm = idmUnderTest()

describeForUser(idm, 'employee', 'an employee', (employee) => {
  let claims

  beforeAll(async () => {
    claims = await signInForIdTokenClaims(idm, employee)
  })

  test('returns one Employee relationship that names their organisation', () => {
    const relationships = relationshipsOf(claims)

    expect(relationships).toEqual([
      expect.objectContaining({
        relationship: 'Employee',
        organisationId: expect.stringMatching(/.+/),
        organisationName: expect.stringMatching(/.+/)
      })
    ])
    expect(relationships).toMatchObject(employee.relationships)
  })

  test('returns their Notifier role for the service on their current relationship', () => {
    const roles = rolesOf(claims)

    expect(roles.map((role) => role.relationshipId)).toEqual(
      roles.map(() => claims.currentRelationshipId)
    )
    expect(roles).toMatchObject(employee.roles)
  })

  test('names the employee, their current relationship and their enrolment counts', () => {
    expect(claims).toMatchObject(employee.claims)
  })
})

describeForUser(idm, 'citizen', 'a citizen', (citizen) => {
  let claims

  beforeAll(async () => {
    claims = await signInForIdTokenClaims(idm, citizen)
  })

  test('returns one Citizen relationship with no organisation', () => {
    const relationships = relationshipsOf(claims)

    expect(relationships).toEqual([
      expect.objectContaining({
        relationship: 'Citizen',
        organisationId: '',
        organisationName: ''
      })
    ])
    expect(relationships).toMatchObject(citizen.relationships)
  })

  test('returns their Notifier role for the service on their current relationship', () => {
    const roles = rolesOf(claims)

    expect(roles.map((role) => role.relationshipId)).toEqual(
      roles.map(() => claims.currentRelationshipId)
    )
    expect(roles).toMatchObject(citizen.roles)
  })

  test('names the citizen, their current relationship and their enrolment counts', () => {
    expect(claims).toMatchObject(citizen.claims)
  })
})
