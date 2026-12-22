# Signed in: an employee of two organisations, against the stub

What the IDM stub returned when its contract test user
`employeeOfTwoOrganisations` signed in, set out the way
`/auth/idm/signed-in` shows a sign-in. The user's account is in the stub's
seed list, `data/accounts.json` in `trade-imports-idm-stub`. The tokens the
tests expect are in
[`idm/stub-accounts.test-support.js`](idm/stub-accounts.test-support.js).

The user is an `Employee` of three organisations:

| Organisation                   | Relationship ID                        | Roles for the service | Roles for another service |
| ------------------------------ | -------------------------------------- | --------------------- | ------------------------- |
| INS Contract Test Ltd          | `c0a1b2c3-0005-4000-8000-0000000000a5` | Notifier, Reader      | none                      |
| INS Contract Second Ltd        | `c0a1b2c3-0005-4000-8000-0000000000a6` | Notifier              | none                      |
| INS Contract Other Service Ltd | `c0a1b2c3-0005-4000-8000-0000000000a7` | none                  | Finance Officer           |

Values are as the page shows them: a string as it is, anything else as
JSON. `correlationId`, `sessionId`, `nonce`, `auth_time`, `iat` and `exp`
change with every sign-in.

The stub has no organisation picker. Real IDM sends a user with several
organisations to one, and its guide says the token holds only the
organisations the user picks. See the IDM contract tests'
[`README.md`](README.md).

## Signing in without choosing an organisation

### ID token claims

| Claim                 | Value                                                                                                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sub                   | c0a1b2c3-0005-4000-8000-000000000005                                                                                                                                                                                              |
| contactId             | c0a1b2c3-0005-4000-8000-0000000000c5                                                                                                                                                                                              |
| email                 | ins-contract.employee-two-organisations@example.test                                                                                                                                                                              |
| firstName             | Tom                                                                                                                                                                                                                               |
| lastName              | Employee                                                                                                                                                                                                                          |
| serviceId             | b6f7b9be-4b3e-4b1a-9c3a-111111111111                                                                                                                                                                                              |
| correlationId         | 218e0d5a-2757-4a04-9984-68cf50f859a2                                                                                                                                                                                              |
| sessionId             | c5b8ae75-a62a-44ec-b3cb-0fb2266bd5d0                                                                                                                                                                                              |
| loa                   | 1                                                                                                                                                                                                                                 |
| aal                   | 1                                                                                                                                                                                                                                 |
| enrolmentCount        | 3                                                                                                                                                                                                                                 |
| enrolmentRequestCount | 0                                                                                                                                                                                                                                 |
| currentRelationshipId | c0a1b2c3-0005-4000-8000-0000000000a5                                                                                                                                                                                              |
| relationships         | ["c0a1b2c3-0005-4000-8000-0000000000a5:c0a1b2c3-0005-4000-8000-0000000000b5:INS Contract Test Ltd:1:Employee:1","c0a1b2c3-0005-4000-8000-0000000000a6:c0a1b2c3-0005-4000-8000-0000000000b6:INS Contract Second Ltd:1:Employee:1"] |
| roles                 | ["c0a1b2c3-0005-4000-8000-0000000000a5:Notifier:3","c0a1b2c3-0005-4000-8000-0000000000a5:Reader:3","c0a1b2c3-0005-4000-8000-0000000000a6:Notifier:3"]                                                                             |
| amr                   | scp                                                                                                                                                                                                                               |
| acr                   | b2c_1a_signupsignin                                                                                                                                                                                                               |
| auth_time             | 1796218549                                                                                                                                                                                                                        |
| nonce                 | 948f664d-de88-470d-ae40-12d53736f909                                                                                                                                                                                              |
| aud                   | ins-frontend-contract                                                                                                                                                                                                             |
| exp                   | 1796219749                                                                                                                                                                                                                        |
| iat                   | 1796218549                                                                                                                                                                                                                        |
| iss                   | http://localhost:3200                                                                                                                                                                                                             |

### Access token claims

The stub's access token is not a JWT, so it has no claims to show. IDM in
cpdev issues a JWT access token.

### Token response

| Field                  | Value                 |
| ---------------------- | --------------------- |
| expires_in             | 1200                  |
| scope                  | openid offline_access |
| refresh token returned | Yes                   |

## Signing in for INS Contract Second Ltd

The authorize request carries
`relationshipId=c0a1b2c3-0005-4000-8000-0000000000a6`.

### ID token claims

| Claim                 | Value                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ |
| sub                   | c0a1b2c3-0005-4000-8000-000000000005                                                                               |
| contactId             | c0a1b2c3-0005-4000-8000-0000000000c5                                                                               |
| email                 | ins-contract.employee-two-organisations@example.test                                                               |
| firstName             | Tom                                                                                                                |
| lastName              | Employee                                                                                                           |
| serviceId             | b6f7b9be-4b3e-4b1a-9c3a-111111111111                                                                               |
| correlationId         | 6f215b7e-601f-4c00-af1b-cd09ab11f2c2                                                                               |
| sessionId             | b15fb0fc-19da-4074-b844-57894adf0c3e                                                                               |
| loa                   | 1                                                                                                                  |
| aal                   | 1                                                                                                                  |
| enrolmentCount        | 3                                                                                                                  |
| enrolmentRequestCount | 0                                                                                                                  |
| currentRelationshipId | c0a1b2c3-0005-4000-8000-0000000000a6                                                                               |
| relationships         | ["c0a1b2c3-0005-4000-8000-0000000000a6:c0a1b2c3-0005-4000-8000-0000000000b6:INS Contract Second Ltd:1:Employee:1"] |
| roles                 | ["c0a1b2c3-0005-4000-8000-0000000000a6:Notifier:3"]                                                                |
| amr                   | scp                                                                                                                |
| acr                   | b2c_1a_signupsignin                                                                                                |
| auth_time             | 1796218549                                                                                                         |
| nonce                 | a080bcf6-df15-4e70-806a-c88a30e9c493                                                                               |
| aud                   | ins-frontend-contract                                                                                              |
| exp                   | 1796219749                                                                                                         |
| iat                   | 1796218549                                                                                                         |
| iss                   | http://localhost:3200                                                                                              |

`enrolmentCount` stays 3: it counts the user's roles for the service
across all their organisations, chosen or not.

### Access token claims

The stub's access token is not a JWT, so it has no claims to show.

### Token response

| Field                  | Value                 |
| ---------------------- | --------------------- |
| expires_in             | 1200                  |
| scope                  | openid offline_access |
| refresh token returned | Yes                   |

## Where this differs from IDM in cpdev

From a sign-in to IDM in cpdev with a Government Gateway test account:

- IDM's access token is a JWT, with claims; the stub's is not.
- IDM's id token also carries `nbf`, `ver` and `at_hash`.
- IDM sends `aal` as the string `"1"`; the stub sends the number `1`.
- IDM's `expires_in` is 3600; the stub's is 1200.
- IDM's `scope` is `<client ID> offline_access openid`; the stub's leaves out the client ID.
