# trade-imports-ins-frontend

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-ins-frontend&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-ins-frontend)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-ins-frontend&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-ins-frontend)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-ins-frontend&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-ins-frontend)

The Import Notification Service front door: a notification dashboard and an
organisation's address book, signed in through Defra ID. It is a plain
Hapi + Nunjucks application: one `src/server/app/` with the pages under
`features/`, the HTTP clients under `services/`, and the page kit under
`shared/`. No obligation platform, no journey.

- [Application documentation](src/server/app/docs/README.md)
- [Add a page](src/server/app/docs/add-a-page.md)

## Current state

The service serves `/`, the dashboard. It lists, searches by reference and
sorts the signed-in organisation's aggregated notifications.
Each row links to the animals frontend, which owns the notification. It
also serves `/notification-type`, which sends the user to the animals or
plants frontend to start a notification, and `/address-book` with `add`,
`add/address-type`, `{id}`, `{id}/edit` and `{id}/delete`, the transporter
pages under `add/transporter` and `transporter/{id}`, plus `/auth/*` and
`/health`. See
[The served surface](src/server/app/docs/README.md#the-served-surface).

Deployed end-to-end tests for this service live in the shared tests
repository `trade-imports-ins-tests`, as its `ins` domain (`tests/ins/`)
— see
[Deployed end-to-end tests](src/server/app/docs/testing.md#deployed-end-to-end-tests).

- [Requirements](#requirements)
- [Server-side caching](#server-side-caching)
- [Redis](#redis)
- [Local development](#local-development)
- [Sign-ins](#sign-ins)
- [Auth](#authentication-trade-imports-defra-id-stub)
- [Sign-in through the real Defra ID (IDM)](#sign-in-through-the-real-defra-id-idm)
- [Sign-in through the auth service](#sign-in-through-the-auth-service)
- [Docker](#docker)
- [Lighthouse](#lighthouse)
- [SonarCloud](#sonarcloud)
- [Licence](#licence)

## Requirements

### Node.js

Node 26.15.1 or later, and npm 11.6.2 or later — the floor in `engines`.

To use the correct version of Node.js for this application, via nvm:

```bash
cd trade-imports-ins-frontend
nvm use
```

## Server-side caching

We use Catbox for server-side caching. By default the service uses
CatboxRedis when deployed and CatboxMemory for local development.
Override with `SESSION_CACHE_ENGINE`, set to either `redis` or `memory`.

CatboxMemory (`memory`) is _not_ suitable for production use: the cache is
not shared between instances of the service and does not survive a
restart.

## Redis

Redis is an in-memory key-value store. Every instance of a service has
access to the same Redis key-value store, similar to how services might
have a database. All frontend services are given a namespaced prefix that
matches the service name, so `my-service` has access to everything in
Redis prefixed with `my-service`.

## Local development

### Setup

Install application dependencies:

```bash
npm install
```

### Git hooks

`npm install` installs the pre-commit hook — `postinstall` runs
`npm run setup:husky`. The hook runs `npm run git:pre-commit-hook`: format
check, lint and the unit suite.

### Development

To run the application in `development` mode:

```bash
npm run dev
```

It serves on port 3002. Run `npm run dev:debug` instead to attach the
inspector. A `.env` file at the repo root is read by nodemon's
`--env-file-if-exists`.

### Production

To mimic the application running in `production` mode locally:

```bash
npm start
```

It builds the client first.

### Npm scripts

All available npm scripts are in [package.json](./package.json). To list
them:

```bash
npm run
```

The ones you will use most:

```bash
npm test                        # builds the client, then the full Vitest suite with coverage
npm run test:watch              # Vitest in watch mode, no build, no coverage
npm run test:fit                # both Playwright projects, stub-backed, port 3002
npm run test:fit:smoke          # the one whole-service smoke spec under fit/
PORT=3052 npm run test:fit:features   # the co-located feature specs
npm run lint                    # JS, Nunjucks comments, stylesheet and dependency-cruiser
npm run format
npm run build:frontend          # one webpack build into .public/
npm run fit:start:workspace     # the workspace-backed start, see below
```

`npm run fit:start:workspace` chains
[scripts/check-workspace-stack.js](./scripts/check-workspace-stack.js)
ahead of `fit:start`, probing `/health` on the INS backend (8090), the
address book (8089) and reference data (8086), and refusing to start
when any is down. Plain `npm run fit:start` — the one the Playwright web
server runs — stays stub-backed and needs no stack.

`npm run lint:arch` runs Dependency Cruiser over `src/server/app` and
enforces the four rules in `.dependency-cruiser.cjs` — see
[Enforced boundaries](src/server/app/docs/architecture.md#enforced-boundaries).

`eslint.config.js` ignores everything in `.gitignore` globally, because
neostandard 0.14 applies its own `ignores` only to its own layers.

## Configuration

Every boolean read from the environment uses the `strict-boolean` format
in `src/config/config.js`. Convict's built-in Boolean format turns any
string other than `'false'` into true, so a typo such as `flase` would
switch a flag on.

In development the session cache is named `ins-session`. Cookies on
localhost are scoped by host, not port, so this keeps the INS session
apart from the animals frontend's when both run locally.

`cdpEnvironment` defaults to `local` when CDP sets no environment, as
`trade-imports-ins-backend` does.

## Sign-ins

The service has three sign-ins:

- [Through the Defra ID stub](#authentication-trade-imports-defra-id-stub),
  which the dashboard and address book use.
- [A hidden one through the real Defra ID](#sign-in-through-the-real-defra-id-idm),
  to show what IDM returns.
- [The sign-in under `/auth/next`](#sign-in-through-the-auth-service), through
  the INS auth service.

## AUTHENTICATION (trade-imports-defra-id-stub)

For local cross-service development the recommended path is the workspace
docker stack at <https://github.com/DEFRA/trade-imports-workspace> — it
stands the stub up alongside the frontend with the right env wiring; no
`/etc/hosts` edits required.

If running this service standalone against the stub on `localhost:3007`,
create `.env` at the repo root (read by `npm run dev`):

```
DEFRA_ID_OIDC_CONFIGURATION_URL=http://localhost:3007/idphub/b2c/b2c_1a_cui_cpdev_signupsigninsfi/.well-known/openid-configuration
DEFRA_ID_CLIENT_ID=8c5e0bd-8223-4908-a5aa-c9c1d7cddaac
DEFRA_ID_CLIENT_SECRET=test_value
DEFRA_ID_SERVICE_ID=aeaa0a80-15f3-48b2-8bd7-0e02874b3d32
DEFRA_ID_POLICY=b2c_1a_cui_cpdev_signupsigninsfi
```

Alternatively set `STUB_MODE=true`, which serves stub data and signs its
own session instead of doing the Defra ID OIDC exchange. Auth is still
enforced — only the external round-trip is bypassed — and the switch is
refused in production. The Playwright suite sets it for its own web
server, so `npm run test:fit` needs no other service running.

## Sign-in through the routing proxy (`AUTH_MODE=proxy`)

With `AUTH_MODE=proxy` this service runs no sign-in of its own.
[trade-imports-routing-proxy](https://github.com/DEFRA/trade-imports-routing-proxy)
signs the user in with Defra ID, keeps and refreshes their tokens, and
forwards every request here with the user's Defra ID access token as
`Authorization: Bearer <token>`.

- Each request's token is verified against the keys in the Defra ID
  discovery document at `DEFRA_ID_OIDC_CONFIGURATION_URL`: signature and
  expiry, and the audience when `AUTH_PROXY_EXPECTED_AUDIENCE` is set (set it
  to the routing proxy's Defra ID client ID; leave it empty against the stub,
  which issues a random audience). A verified token is cached until it
  expires.
- The credentials match what the service sign-in keeps: the token's claims,
  `crn`, `name`, `organisationId` (from `currentRelationshipId`, required, or
  403), `role`, `scope` and `token`.
- A GET or HEAD with no token is redirected to `/auth/sign-in?redirect=<path>`,
  which the routing proxy serves on the same origin. Any other request with no
  token, and any token that fails verification, gets 401.
- The `/auth/sign-in`, `/auth/sign-in-oidc`, `/auth/sign-out`,
  `/auth/sign-out-oidc` and `/auth/organisation` routes are not served; the
  routing proxy owns `/auth/*`. `DEFRA_ID_CLIENT_ID`, `DEFRA_ID_CLIENT_SECRET`
  and the redirect URLs are not used.
- Run the routing proxy with `INS_FRONTEND_URL` pointing here and browse to
  the routing proxy, not to this service.

## Sign-in through the real Defra ID (IDM)

A hidden sign-in goes through the real Defra ID in CP-Dev, to show
what IDM returns. Nothing in the service links to it. Open
`/auth/idm/sign-in` and choose the button. IDM returns to `/auth/callback`,
and `/auth/idm/signed-in` then shows the ID token claims, the access token
claims and the token response. `/auth/signed-out` is IDM's registered
post-logout page.

It never signs anyone in to the service. The dashboard and address book
still use the sign-in above, and what IDM returns is kept separately, only
to show on the signed-in page.

It is served only when `IDM_OIDC_CONFIGURATION_URL` is set, so the workspace
stack and the E2E tests run without it. Its settings:

- `IDM_OIDC_CONFIGURATION_URL`
- `IDM_CLIENT_ID`
- `IDM_CLIENT_SECRET`
- `IDM_SERVICE_ID`
- `IDM_POLICY` (defaults to `b2c_1a_cui_cpdev_signupsignin`; the stub's policy causes a redirect loop)
- `IDM_REDIRECT_URL` (defaults to `http://localhost:3002/auth/callback`)

It is also left unserved, with a log line saying why, when the IDM client
ID, client secret or service ID is missing, or when IDM's discovery
document cannot be fetched at start-up. The rest of the service starts as
normal.

Locally, put them in `.env`, which is gitignored and read by `npm run dev`.
In CDP dev and test the client ID, client secret and service ID are CDP
secrets. These must be set in `cdp-app-config` for each environment:

- `IDM_OIDC_CONFIGURATION_URL`: the CP-Dev discovery URL; until it is set,
  the IDM sign-in is not served
- `IDM_REDIRECT_URL`: the environment's own `/auth/callback` URL, such as
  `https://trade-imports-ins-frontend.dev.cdp-int.defra.cloud/auth/callback`;
  without it IDM is told to return to `localhost`

## Sign-in through the auth service

The sign-in under `/auth/next` signs in through IDM by way of the auth
service, `trade-imports-auth`, which does the OpenID Connect itself.
`/auth/next/sign-in` asks it to begin a sign-in and sends the browser to
IDM; `/auth/next/callback` asks it to complete the sign-in and sets the
`__Host-ins-session` cookie. Nothing else in the service reads that cookie
yet, so the dashboard and address book still use the sign-in above.

It is served only when both of its settings are set, and otherwise left
unserved with a log line saying why:

- `TRADE_IMPORTS_AUTH_URL`: the auth service's URL, as this service reaches it
- `INS_PUBLIC_BASE_URL`: INS's public address, the routing proxy's, where
  the sign-in sends the browser back into INS

`TRADE_IMPORTS_AUTH_TIMEOUT_MS` (default 5000) bounds each call to the auth
service, and `IDM_STUB_ADMIN_TIMEOUT_MS` (default 5000) each call to the IDM
stub's Admin API.

Against the IDM stub, `IDM_STUB_ADMIN_URL` and `IDM_STUB_ADMIN_API_KEY`
also serve `/auth/next/stub-users`, a page listing the stub's users and
organisations to sign in as. The service refuses to start with
`IDM_STUB_ADMIN_URL` set in `ext-test` or `prod`. See
[architecture.md](src/server/app/docs/architecture.md) for how it works.

## Docker

The image's `ARG PORT` defaults to 3002, the service's port.

### Development image

> [!TIP]
> For Apple Silicon users, you may need to add `--platform linux/amd64` to
> the `docker run` command to ensure compatibility, for example
> `docker build --platform=linux/arm64 --no-cache --tag trade-imports-ins-frontend`

Build:

```bash
docker build --target development --no-cache --tag trade-imports-ins-frontend:development .
```

Run:

```bash
docker run -p 3002:3002 -e PORT=3002 trade-imports-ins-frontend:development
```

### Production image

Build:

```bash
docker build --no-cache --tag trade-imports-ins-frontend .
```

Run:

```bash
docker run -p 3002:3002 -e PORT=3002 trade-imports-ins-frontend
```

### Local stack

This repository carries no compose file of its own. The full local
environment (MongoDB, Floci, Redis, the stubs, and every trade-imports
service including this one) is the workspace stack in
[DEFRA/trade-imports-workspace](https://github.com/DEFRA/trade-imports-workspace):

```bash
# from the workspace root
tim docker up                  # full stack from published images
tim docker dev                 # built from local source under repos/
tim docker up -e ins-frontend  # everything except this service (run it via npm run dev)
```

A cross-repo change must use the **same branch name** in every repository
it touches: the stack probes each repository for a branch-tagged image
and falls back to `:latest` per service, so a mismatched name silently
picks up someone else's image.

## Lighthouse

`npm run lighthouse` seeds its audit targets from the app's own registered
routes, then runs Lighthouse CI against them.

Every GET route the service registers is audited — the dashboard, the
address book list, add, view, edit and delete — on one address the setup
step creates through the app's own pages. The
[Lighthouse guide](src/server/app/docs/lighthouse.md) covers how to run it
against a locally started app, the score floors and the CI workflow.

## Signed-off pages

Each page sets its `maturity` in the `page.js` beside its controller. A page
at `agreed` or `readyForLive` is signed off.

## SonarCloud

Instructions for setting up SonarCloud are in
[sonar-project.properties](./sonar-project.properties).

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT
LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and
applications when using this information.

> Contains public sector information licensed under the Open Government license v3
