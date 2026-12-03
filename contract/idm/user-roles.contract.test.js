import { rolesOf } from './idm-claims.test-support.js'
import { signInForIdTokenClaims } from './idm-sign-in.test-support.js'
import { describeForUser, idmUnderTest } from './idm-under-test.test-support.js'

const idm = idmUnderTest()

const usersWithSeveralRoles = [
  ['employeeWithSeveralRoles', 'an employee with several roles'],
  ['citizenWithSeveralRoles', 'a citizen with several roles']
]

for (const [kind, title] of usersWithSeveralRoles) {
  describeForUser(idm, kind, title, (user) => {
    let claims

    beforeAll(async () => {
      claims = await signInForIdTokenClaims(idm, user)
    })

    test('returns exactly the roles they hold for the service, each on their current relationship', () => {
      const roles = rolesOf(claims)

      expect(roles.map((role) => role.relationshipId)).toEqual(
        roles.map(() => claims.currentRelationshipId)
      )
      expect(roles).toMatchObject(user.roles)
    })

    test('counts the roles they hold for the service in enrolmentCount', () => {
      expect(claims).toMatchObject(user.claims)
      expect(claims.enrolmentCount).toBe(user.roles.length)
    })
  })
}
