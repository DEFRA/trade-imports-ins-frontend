import {
  claimsOf,
  relationshipsOf,
  rolesOf
} from './idm-claims.test-support.js'
import { signInForTokens } from './idm-sign-in.test-support.js'
import { idmUnderTest } from './idm-under-test.test-support.js'

const idm = idmUnderTest()
const { organisationUser, citizen } = idm.users

const idTokenClaimsFor = async (user) => {
  await user.setUp()
  const { tokens } = await signInForTokens(idm, user)
  return claimsOf(tokens.id_token)
}

describe(`IDM sign-in against ${idm.name} for an organisation user`, () => {
  let claims

  beforeAll(async () => {
    claims = await idTokenClaimsFor(organisationUser)
  })

  test('returns one Employee or Agent relationship that names their organisation', () => {
    const relationships = relationshipsOf(claims)

    expect(relationships).toEqual([
      expect.objectContaining({
        relationship: expect.stringMatching(/^(Employee|Agent)$/),
        organisationId: expect.stringMatching(/.+/),
        organisationName: expect.stringMatching(/.+/)
      })
    ])
    expect(relationships).toMatchObject(organisationUser.relationships)
  })

  test('returns their Notifier role for the service on their current relationship', () => {
    const roles = rolesOf(claims)

    expect(roles.map((role) => role.relationshipId)).toEqual(
      roles.map(() => claims.currentRelationshipId)
    )
    expect(roles).toMatchObject(organisationUser.roles)
  })

  test('names the organisation user, their current relationship and their enrolment counts', () => {
    expect(claims).toMatchObject(organisationUser.claims)
  })
})

describe(`IDM sign-in against ${idm.name} for a citizen`, () => {
  let claims

  beforeAll(async () => {
    claims = await idTokenClaimsFor(citizen)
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
