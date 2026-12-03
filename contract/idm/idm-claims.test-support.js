const colonSeparatedParts = (claimName, entry, partNames) => {
  const parts = entry.split(':')
  if (parts.length !== partNames.length) {
    throw new Error(
      `A ${claimName} entry has ${parts.length} colon-separated parts, expected ${partNames.length} (${partNames.join(', ')}): ${entry}`
    )
  }
  return Object.fromEntries(
    partNames.map((name, index) => [name, parts[index]])
  )
}

/**
 * Reads a JWT's payload without verifying its signature.
 *
 * @param {string} token - a JWT
 * @returns {object} the token's claims
 */
export const claimsOf = (token) =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf-8'))

/**
 * A token's `relationships` claim, each entry split into its six parts.
 *
 * @param {object} claims - from `claimsOf(token)`
 * @returns {Array<{ relationshipId: string, organisationId: string, organisationName: string, organisationLoa: string, relationship: string, relationshipLoa: string }>} the relationships, in claim order
 */
export const relationshipsOf = (claims) =>
  claims.relationships.map((entry) =>
    colonSeparatedParts('relationships', entry, [
      'relationshipId',
      'organisationId',
      'organisationName',
      'organisationLoa',
      'relationship',
      'relationshipLoa'
    ])
  )

/**
 * A token's `roles` claim, each entry split into its three parts.
 *
 * @param {object} claims - from `claimsOf(token)`
 * @returns {Array<{ relationshipId: string, roleName: string, status: string }>} the roles, in claim order
 */
export const rolesOf = (claims) =>
  claims.roles.map((entry) =>
    colonSeparatedParts('roles', entry, [
      'relationshipId',
      'roleName',
      'status'
    ])
  )
