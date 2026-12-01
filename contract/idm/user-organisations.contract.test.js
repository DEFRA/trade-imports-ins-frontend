import { relationshipsOf, rolesOf } from './idm-claims.test-support.js'
import { signInForIdTokenClaims } from './idm-sign-in.test-support.js'
import { describeForUser, idmUnderTest } from './idm-under-test.test-support.js'

const idm = idmUnderTest()

describeForUser(
  idm,
  'employeeOfTwoOrganisations',
  'an employee of two organisations',
  (employee) => {
    describe('signing in without choosing an organisation', () => {
      let claims

      beforeAll(async () => {
        claims = await signInForIdTokenClaims(idm, employee)
      })

      test('returns exactly the organisations they hold a role in for the service', () => {
        expect(relationshipsOf(claims)).toMatchObject(employee.relationships)
      })

      test('returns all their roles for the service, across those organisations', () => {
        expect(rolesOf(claims)).toMatchObject(employee.roles)
      })

      test('makes the first of those organisations their current relationship', () => {
        expect(claims.currentRelationshipId).toBe(
          employee.relationships[0].relationshipId
        )
        expect(claims).toMatchObject(employee.claims)
      })
    })

    describe('signing in for one of their organisations', () => {
      const { chosenOrganisation } = employee
      let claims

      beforeAll(async () => {
        claims = await signInForIdTokenClaims(idm, employee, {
          relationshipId: chosenOrganisation.relationshipId
        })
      })

      test('returns only that organisation', () => {
        expect(relationshipsOf(claims)).toMatchObject(
          chosenOrganisation.relationships
        )
      })

      test('returns only their roles in that organisation', () => {
        expect(rolesOf(claims)).toMatchObject(chosenOrganisation.roles)
      })

      test('makes that organisation their current relationship', () => {
        expect(claims.currentRelationshipId).toBe(
          chosenOrganisation.relationshipId
        )
      })
    })
  }
)
