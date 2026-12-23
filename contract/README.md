# IDM contract tests

These tests sign a user in to IDM (Defra Customer Identity) over plain
HTTP, the way a browser would, and check what IDM sends back: the callback,
the tokens and the claims in them. They record how IDM behaves, so we can
trust our sign-in and know what a stub of IDM must copy.

The suite runs against one of two IDMs:

| `IDM_UNDER_TEST`     | IDM                                                                                     | Needs                                                       |
| -------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `stub` (the default) | the [IDM stub](https://github.com/DEFRA/trade-imports-idm-stub), in the workspace stack | Docker and the workspace's `tim`                            |
| `cpdev`              | IDM in cpdev, signing in through Government Gateway                                     | IDM client secrets and two Government Gateway test accounts |

`npm test` does not run these tests. Run them with `npm run test:contract`
from the repository root. GitHub Actions runs them too: see
[In GitHub Actions](#in-github-actions).

## What the tests check

- `idm/sign-in.contract.test.js`: signing in redirects to the callback with
  a code and the state sent, and the code exchanges for tokens whose id
  token names the user and the service.
- `idm/user-relationships.contract.test.js`: for an employee of an organisation and a
  citizen, the id token's relationships, roles and identity claims.
- `idm/user-roles.contract.test.js`: for an employee and a citizen who each
  hold several roles, including one for another service, the id token
  returns exactly their roles for this service and counts them.
- `idm/user-organisations.contract.test.js`: for an employee of two
  organisations with roles for this service, and of a third with roles only
  for another service:
  - signing in without choosing an organisation returns the two
    organisations and all their roles for this service, with the first
    organisation as current;
  - signing in with a `relationshipId` returns only that organisation and
    its roles, as current.

  The stub has no organisation picker. Real IDM sends a user with several
  organisations to one during sign-in, and its guide says the token holds
  only the organisations the user picks, with `relationshipId`
  pre-selecting one. So signing in without choosing may return something
  different from IDM; the IDM team's answer will tell us whether these
  tests or the stub need to change.

Each IDM's test users, and the claims their tokens should carry, are in
`idm/idm-under-test.test-support.js`. The stub's users are in its seed file,
`data/accounts.json` in `trade-imports-idm-stub`; the claims their tokens
should carry are in `idm/stub-users.test-support.js`. In the seed file, the
users with several roles also hold `Finance Officer` for another service,
and the employee of two organisations also belongs to a third whose only
role is for another service, so the tests prove the stub returns only this
service's roles and organisations.

[`stub-signed-in-example.md`](stub-signed-in-example.md) shows the tokens
the stub returns for its employee of two organisations, set out the way
`/auth/idm/signed-in` shows a sign-in.

## Tests that only run against the stub

Each group of tests asks for a kind of user, such as `employee` or
`citizenWithSeveralRoles`. A group runs against an IDM that has a user of
that kind, and is skipped against one that does not, with its title saying
so:

```text
IDM sign-in against cpdev for a citizen with several roles (skipped: cpdev has no citizenWithSeveralRoles user)
```

| Kind of user                 | Stub | cpdev   |
| ---------------------------- | ---- | ------- |
| `employee`                   | yes  | yes     |
| `citizen`                    | yes  | yes     |
| `employeeWithSeveralRoles`   | yes  | not yet |
| `citizenWithSeveralRoles`    | yes  | not yet |
| `employeeOfTwoOrganisations` | yes  | not yet |

To run a group against cpdev, give cpdev a user of its kind:

1. Set up a Government Gateway test account in cpdev with the relationship
   and roles the stub's user has.
2. Add the user to `users` in `cpdevIdm` in
   `idm/idm-under-test.test-support.js`, with the claims, relationships and
   roles its tokens should carry.
3. Add its user ID and password variables to `cpdevSettings` in
   `run-contract-tests.js`, and to the table below.

## Known differences

Where the stub is known to behave differently from IDM, the stub lists the
difference in `knownDifferences` in `idm/idm-under-test.test-support.js`,
with the question to the IDM team that covers it. A test of that behaviour
is then expected to fail against the stub, and its title says so:

```text
issues an access token that is a JWT for the client, the service and the signed-in user (known difference: access token is not a JWT, IDM questions Q5)
```

Vitest reports it as an expected fail, so the run stays green. If the stub
changes to match IDM, the test passes, Vitest fails the run, and the
difference can come out of `knownDifferences`. Against IDM in cpdev the
test is an ordinary test.

| Known difference          | Question                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------- |
| access token is not a JWT | Q5 in the workspace's `workareas/shared/EUDPA-855-idm-contract-tests/questions.md` |

## Run against the stub

### Start the stub

The suite runs against the workspace stack's IDM stub,
`trade-imports-idm-stub`, on port 3200: our copy of the IDM team's stub. You
need Docker and the workspace's `tim`.

From the workspace's root, whether or not the stack is running:

```bash
tim docker up --profile idm
```

This pulls the stub's `latest` image, and starts the stack's Redis with it.
Add `--branch <branch>` to use the stub's branch image when it has one, or run
`tim docker dev --with idm` to build it from the workspace's
`repos/trade-imports-idm-stub`. The stub registers the suite's client
(`ins-frontend-contract`, with the `http://localhost:3002/auth/callback`
redirect). These are local test values, not secrets.

The suite is pinned to the stack's stub: `idm/idm-under-test.test-support.js`
names its address (`http://localhost:3200`) directly. The stub's Admin API
only reads accounts. The service's `/auth/next/stub-users` page reads it
through `IDM_STUB_ADMIN_URL` and `IDM_STUB_ADMIN_API_KEY`; the suite does
not call it.

The suite's users are in the stub's seed file, `data/accounts.json` in
`trade-imports-idm-stub`, which the stub loads every time it starts. The
tests write no account: they sign these users in over OpenID Connect and
compare the tokens with the claims they expect.

### Run the tests

From this repository's root:

```bash
npm run test:contract
```

### Stop the stub

`tim docker down`, from the workspace's root, stops the whole stack, the
stub included, and deletes its data.

## Run against IDM in cpdev

### Before you start

IDM in cpdev is reachable over the internet, so you do not need the VPN.

- Have these seven values to hand:

  | Value                                  | Environment variable                       | Where it comes from                                |
  | -------------------------------------- | ------------------------------------------ | -------------------------------------------------- |
  | IDM client ID                          | `IDM_CLIENT_ID`                            | this service's CDP secrets for the dev environment |
  | IDM client secret                      | `IDM_CLIENT_SECRET`                        | this service's CDP secrets for the dev environment |
  | IDM service ID                         | `IDM_SERVICE_ID`                           | this service's CDP secrets for the dev environment |
  | Employee's Government Gateway user ID  | `IDM_EMPLOYEE_GOVERNMENT_GATEWAY_USER_ID`  | the team's cpdev test accounts                     |
  | Employee's Government Gateway password | `IDM_EMPLOYEE_GOVERNMENT_GATEWAY_PASSWORD` | the team's cpdev test accounts                     |
  | Citizen's Government Gateway user ID   | `IDM_CITIZEN_GOVERNMENT_GATEWAY_USER_ID`   | the team's cpdev test accounts                     |
  | Citizen's Government Gateway password  | `IDM_CITIZEN_GOVERNMENT_GATEWAY_PASSWORD`  | the team's cpdev test accounts                     |

  Both accounts must sign in through Government Gateway with no second
  factor, and hold the `Notifier` role for this service. The employee
  must have an `Employee` relationship with an organisation; the citizen must have a `Citizen` relationship.

Never write these values to a file in this repository.

### Run the tests

From this repository's root:

```bash
IDM_UNDER_TEST=cpdev npm run test:contract
```

The command asks for each value that is not already set in the
environment. What you type is not shown. The values are kept in memory
for the run only.

To set them in your shell instead, without them showing on screen or in
your shell history, use `read -s` (zsh, the macOS default):

```bash
read -rs "IDM_CLIENT_ID?IDM client ID: " && echo && export IDM_CLIENT_ID
```

Repeat for each variable, then run the command above. In bash, use
`read -rsp "IDM client ID: " IDM_CLIENT_ID` instead.

Where there is no terminal to type into, such as in CI, the command stops
and lists any value that is not set.

A run signs in to Government Gateway five times.

## In GitHub Actions

`.github/workflows/idm-contract-tests.yml` runs the suite against the
workspace stack's IDM stub and against IDM in cpdev, in two jobs.

| When                                                                                                                 | Against the stub | Against IDM in cpdev | A failure                                           |
| -------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------- | --------------------------------------------------- |
| A pull request that changes `contract/`, `vitest.contract.config.js` or the workflow                                 | yes              | no                   | fails the pull request's `IDM contract tests` check |
| Any other pull request                                                                                               | no               | no                   | `IDM contract tests` passes                         |
| A workspace pull request that changes the stub or how tim starts it (its own workflow, in `trade-imports-workspace`) | yes              | no                   | fails that pull request's `IDM contract tests`      |
| A `trade-imports-idm-stub` pull request, once its branch image publishes (its own workflow, in that repo)            | yes              | no                   | fails that pull request's `IDM contract tests`      |
| Daily at 06:00 UTC                                                                                                   | yes              | yes                  | fails the run, and blocks nothing                   |
| On demand, from the Actions tab or `gh workflow run`                                                                 | yes              | yes                  | fails the run, and blocks nothing                   |

`IDM contract tests` reports on every pull request, so it can be a
required check. On a pull request it runs against the stub's `latest` image,
or its image for the same branch name, so a failure most likely comes from
the change itself.

Real IDM never blocks a merge. Our end-to-end tests will rely on it in CDP
test without blocking merges, so this service is held to the same rule. To
check a branch against IDM in cpdev before merging it, run the workflow on
that branch:

```bash
gh workflow run idm-contract-tests.yml --repo DEFRA/trade-imports-ins-frontend --ref <branch>
```

Other pull requests skip the suite on purpose. The suite runs none of this
service's code: its result depends only on the tests, the stub and IDM. A
pull request that changes anything else cannot change that result, so a run
there would only repeat the last one.

The stub job checks out `trade-imports-workspace` on the pull request's
branch name, or `main` when the workspace has no such branch, starts its IDM
stub with `tim docker up --branch <branch> --profile idm`, and runs
`npm run test:contract`. It needs no secrets. The stub is the
`trade-imports-idm-stub` image: its tag for the branch when the stub repo has
published one, else `latest`. A workspace pull request that changes the stub
or how tim starts it runs this suite against the stub it then starts: a change
under `docker/stack/`, to tim's stack or `docker` command code or its
packages, or to that workflow. A `trade-imports-idm-stub` pull request runs it
once its "Publish Branch Image" run succeeds: the stub repo's
`idm-contract-tests.yml` calls the workspace workflow with the pull request's
branch name and reports `IDM contract tests` on that pull request. Both check
this repository out on the same branch name, or `main`.

The cpdev job runs `npm run test:contract` with `IDM_UNDER_TEST=cpdev`. It
reads the seven values in [Before you start](#before-you-start) from
repository secrets with the same names as their environment variables.

Through the GitHub Slack app, `#trade-eudp-ins-cdp-notifications`
follows the workflow's daily runs and runs started by hand.

A daily run that fails most likely means IDM in cpdev has changed or is
unavailable, a test account has lapsed, or a merged change does not match
real IDM.

### Why the tests live here

They check the assumptions `trade-imports-ins-frontend` makes about IDM,
so they sit with it, as contract tests usually sit with the consumer.
Pull requests check our tests against the stub, and the daily run checks
that the stub and real IDM still behave that way, so we know the stub our
end-to-end tests use signs users in like real IDM. Wrong assumptions and
IDM changes show up on the pull request or in the daily run, not after a
deployment to CDP test. They need only the stack's IDM stub, not the rest
of the stack, and no CDP test suite. Pact-style tests would need the IDM team to run
them, and we do not control IDM.

## When a test fails

- **"Sign-in ended at … instead of the callback"** or **"A page asks for
  something this login step cannot give"**: a page in the sign-in journey
  was not the one the tests expect. The message gives the page's address
  and the start of its text.
- **"Government Gateway refused the login"**: the user ID or password was
  wrong. The tests do not try again, so a refused login costs one attempt
  on the account.
- **"IDM returned an error to the callback"**: IDM refused the sign-in
  request. The message gives IDM's error and its description.
- **`fetch failed`** when reading the discovery document: the stub is not
  running. Start it with `tim docker up --profile idm`, as in
  [Start the stub](#start-the-stub).
- **"Sign-in ended at … instead of the callback"** with the stub's page
  text "Enter a valid email address or CRN": the stub does not hold that
  test user, so its image predates the seed file that does. Pull its
  `latest` image, or start it with `--branch <branch>` for a branch that
  changes the seed file.
- **A claim, relationship or role does not match**: IDM sent back
  something different from what the test user should have. The failure
  shows the real values from the token, which for cpdev are the test
  account's details. Check them before you share the output.
