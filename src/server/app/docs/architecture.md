# Architecture: chassis and application

The service has two parts and one boundary between them, enforced by
Dependency Cruiser in
[`.dependency-cruiser.cjs`](../../../../.dependency-cruiser.cjs).

## The chassis

The chassis is everything outside `src/server/app/`:
[`src/server/server.js`](../../server.js) builds the Hapi server and
registers logging, tracing, metrics, secure context, the stop on shutdown
signals, the session cache, Nunjucks, the content security policy, CSRF,
Cookie and Bell. Then — only when `auth.enabled` — it registers the auth
plugin and, beside it, one routes plugin: the Defra ID `/auth/*` routes in
[`src/server/auth/index.js`](../../auth/index.js), or the stub routes in
[`stub-sign-in.js`](../../auth/stub-sign-in.js) when `isStubMode()` — the
same `/auth/sign-in` and `/auth/sign-out` paths, with no identity provider
involved.

Whether or not `auth.enabled` is set, and whatever the stub or Defra ID
mode, it then registers the hidden IDM sign-in
([`idm-sign-in.js`](../../auth/idm-sign-in.js)). It serves its routes and
its own Bell strategy ([`idm-strategy.js`](../../auth/idm-strategy.js))
only when `IDM_OIDC_CONFIGURATION_URL` is set, the IDM client ID, client
secret and service ID are set, and IDM discovery succeeds at start-up.
Otherwise it logs why and the service starts without it, so an IDM outage
never stops the service starting. When `HTTP_PROXY` is set, as CDP sets it,
it sends its HTTPS Wreck calls to IDM through that proxy, Bell's token
exchange included: to the discovery host before discovery, and to the
discovery, token and keys hosts after it
([`wreck-agent.js`](../../../auth/wreck-agent.js)). CDP lets a service
reach the internet only through its squid proxy, and only to the domains on
the service's allowlist in `cdp-tenant-config`. Calls to every other host,
the Defra ID stub's included, go direct. It keeps what IDM returned in the
yar session for its own signed-in page, and never writes the auth cache or
the session cookie, so the rest of the service keeps the stub or
Defra ID identity.

Next, whatever the mode, it registers the sign-in under `/auth/next`
([`next-sign-in.js`](../../auth/next-sign-in.js)), the INS front door for
the auth service, `trade-imports-auth`. It serves its routes only when both
`TRADE_IMPORTS_AUTH_URL` and `INS_PUBLIC_BASE_URL` are set, and otherwise logs
why. It does no OpenID Connect itself: `/auth/next/sign-in` asks the auth
service to begin a sign-in, sets the `__Host-ins-signin-binding` cookie to
last until the binding expiry the auth service answers with, and sends the
browser to the authorize URL it answers with; `/auth/next/callback` asks the
auth service to complete it, then sets the `__Host-ins-session` cookie to last
until the session expiry it answers with, and sends the browser to the return
path. Every redirect back into INS goes to `INS_PUBLIC_BASE_URL`, the routing proxy's
address, never to a host from the request. A return path is honoured only
when `getSafeRedirect` keeps it and it is outside `/auth/`; otherwise the
user returns to the dashboard. The auth service's refusals choose the
answer: `sign-in-unknown` and `sign-in-refused` start the sign-in again,
`access-refused` shows a page offering to choose another organisation, and
`sign-in-inconsistent` shows the unable-to-sign-in page; each refusal is
logged at warn with its code. `/auth/next/sign-in` passes two optional query
parameters on: `relationshipId`, which asks IDM to pre-select that
organisation, and `forceReselection`, which asks IDM to show its organisation
picker again. The access-refused page's button to choose another organisation
sets `forceReselection=true`; the IDM stub ignores it. Whether the sign-in is
served, and its URL with those parameters, each have one owner in
`next-sign-in.js`: `isNextSignInOn()` and `signInUrl(query)`. Nothing else in the service reads the two cookies yet. The API
it calls is described in `trade-imports-auth`'s
[`docs/openapi/api-contract.locked.yaml`](https://github.com/DEFRA/trade-imports-auth/blob/main/docs/openapi/api-contract.locked.yaml).

Then it registers the IDM stub's users page
([`idm-stub-users.js`](../../auth/idm-stub-users.js)), which stands in for the
organisation picker the IDM stub does not have. When `IDM_STUB_ADMIN_URL` is
set and the sign-in under `/auth/next` is on, `/auth/next/stub-users` lists a
row for each user and organisation the stub holds, read from its Admin API,
and each row links to `/auth/next/sign-in` on `INS_PUBLIC_BASE_URL` with
that organisation's `relationshipId`, so the binding cookie is set on the
origin the callback returns to. The tester then enters the user's email address on the
stub's own login page. Where real IDM is used (`ENVIRONMENT` is `ext-test`
or `prod`), the service refuses to start with
`IDM_STUB_ADMIN_URL` set. Delete the page when the stub has a picker.

Last comes [`router.js`](../../router.js), which registers
`health`, then — only when `auth.enabled` — the application plugin, then
static files.

- [`src/plugins/auth.js`](../../../plugins/auth.js) — the session strategy,
  the Bell/Defra ID strategy, and the stub-mode short circuit that skips
  Bell entirely.
- [`src/auth/bell-options.js`](../../../auth/bell-options.js) — the Bell
  OAuth options both sign-ins share; the service sign-in adds its profile
  decoding, redirect capture and organisation reselection, the hidden IDM
  sign-in its profile from the token response. Bell's cookie takes
  `session.cookie.sameSite`: the return from the identity provider is a
  top-level navigation, and `SameSite=Strict` can keep the cookie off the
  callback, so Bell silently answers `isAuthenticated: false`.
- [`src/plugins/csrf.js`](../../../plugins/csrf.js) — CSRF protection via
  `@hapi/crumb`, disabled during test runs.
- [`src/auth/identity-providers.js`](../../../auth/identity-providers.js) —
  the two identity providers, named by role: `serviceSignInProvider`, the
  service's own sign-in (config group `defraId`, the Defra ID stub outside
  production), and `hiddenIdmSignInProvider`, the hidden test sign-in
  through the real Defra ID (config group `idm`). It holds each one's config
  group, metric call names, and whether its tokens' audience and issuer are
  checked. The stub issues a random audience, so the service sign-in's are
  not. The metric dependency `defra-id` is the service's own client, whether
  it points at the stub or the real Defra ID; `idm` is the hidden test
  client. Discovery, token verification and the token-exchange timing each
  take the provider they act for, with no default.
- [`src/auth/`](../../../auth/) — token verification, permissions lookup,
  safe-redirect checking and the one Defra ID hostname rewrite
  ([`defra-id-hostnames.js`](../../../auth/defra-id-hostnames.js)), shared by
  the sign-in token and key endpoints, the sign-out URL and the
  content-security-policy form-action.
- [`src/config/config.js`](../../../config/config.js) — convict
  configuration, validated strict at boot.
- [`src/config/nunjucks/`](../../../config/nunjucks/nunjucks.js) — the
  Nunjucks environment and view context.
- [`src/server/common/`](../../common/) — chassis helpers,
  `constants/status-codes.js`, `services/mode.js` and `test-helpers/`.
- `src/server/auth/` and `src/server/health/` — the routes those helpers
  serve.

**Process start-up**: [`src/index.js`](../../../index.js) calls
`startServer()`
([`common/helpers/start-server.js`](../../common/helpers/start-server.js)),
which calls `allowOneSecondPerAddressWhenConnecting()`
([`common/helpers/connect-attempt.js`](../../common/helpers/connect-attempt.js))
before it creates the server. It raises Node's process-wide happy-eyeballs
connect attempt per address from 250ms to one second, for every outbound
client: Wreck, Bell and `fetch`. In the workspace stack and CI, services
reach each other through `host.docker.internal`, which resolves to an IPv4
and an IPv6 address. Under load neither answered within 250ms, so the JWKS
fetch to the Defra ID stub at sign-in (`/auth/sign-in-oidc`) and the
address book's create failed with `AggregateError [ETIMEDOUT]` a few
hundred milliseconds into the call. The animals and plants frontends set
the same one second.

**The error page**: [`common/helpers/errors.js`](../../common/helpers/errors.js)'s
`catchAll` renders `shared/error` through `kit.base()` with the
status-keyed message from `sharedCopy.errorPage`.

**The auth pages**: [`app/auth/`](../auth/) holds the views outside
`features/`. The chassis's auth controller owns `renderUnableToSignIn(h, {
signInUrl })`, which renders `unauthorised.njk` with
`base(sharedCopy.unauthorised.title)` and a try-again link to the
`signInUrl` it is given: `/auth/sign-in` from the auth controller,
`/auth/idm/sign-in` from the IDM sign-in, and `/auth/next/sign-in` on
`INS_PUBLIC_BASE_URL` from the sign-in under `/auth/next`.
`access-refused.njk`, which the sign-in under `/auth/next` renders on an
`access-refused` refusal, takes its copy from `sharedCopy.accessRefused`, as
`unauthorised.njk` takes its from `sharedCopy.unauthorised`, both in
`copy.en.js`/`copy.cy.js`. The IDM sign-in's own pages (`idm-sign-in.njk`,
`idm-signed-in.njk`, `idm-signed-out.njk`) and the IDM stub's users page
(`idm-stub-users.njk`) are internal test pages, in English only, with their
text in the templates and in `idm-sign-in.js` (the page titles, which are
also the headings, and the token-response row labels) or `idm-stub-users.js`
(the page title and the table's rows), not in `copy.en.js`/`copy.cy.js`.

**The Defra ID sign-in and sign-out callbacks**: the sign-in callback
(`/auth/sign-in-oidc`) runs Bell in `try` mode, so a callback Bell cannot
authenticate (a state or nonce mismatch, a failed token exchange, a cookie
it cannot read) reaches the handler unauthenticated, with the reason in
`request.auth.error`, and renders the unable-to-sign-in page. The token's
`roles` carry the role name, not its permissions, for a user signed in with
RPA credentials, so the callback asks `getPermissions`
([`src/auth/get-permissions.js`](../../../auth/get-permissions.js)) for the
scope; those calls go to the RPS and Siti Agri APIs with the Defra ID token.
The sign-out callback (`/auth/sign-out-oidc`) checks `state` only when the
query carries one: Defra ID sends it, but a local sign-out returns without
it. The sign-in callback and `/auth/organisation` pass the stored return
path through `getSafeRedirect`, so the redirect after sign-in is always a
path on this service.

### Redis client

[`buildRedisClient`](../../common/helpers/redis-client.js) builds a
single-instance client for local development (`useSingleInstanceCache`) and
a Cluster client for the ElastiCache environments, which sign in with a
username and password. Both set `protocol: 2`. ioredis 6 defaults to RESP3,
which opens with a `HELLO 3` handshake carrying AUTH inline; the ElastiCache
ACL users are proven only against the RESP2 handshake ioredis 5 used, so the
client keeps RESP2. Do not drop `protocol` on an ioredis upgrade unless
RESP3 sign-in has been proven against ElastiCache.

### Outbound proxy

This service sends only its IDM calls through the CDP proxy, and that is by
design. When `HTTP_PROXY` is set, `proxyWreckHttpsCallsTo`
([`wreck-agent.js`](../../../auth/wreck-agent.js)) gives Wreck an HTTPS
agent, from `https-proxy-agent`, that tunnels a call to the IDM discovery,
token and keys hosts through the proxy with a `CONNECT`, and sends an HTTPS
call to any other host direct. Bell's token exchange uses that agent too.
Nothing else reads `HTTP_PROXY`: there is no global fetch dispatcher and no
`global-agent`, so every `fetch` (the address book, reference data,
ins-backend) and every plain-HTTP Wreck call goes direct. Those are CDP
hosts the service reaches without the proxy; IDM is the one host on the
internet it calls.

The journey frontends wire the CDP template's proxy set-up, which sends
every call through the proxy. Do not copy it here: it would send the
internal calls through the proxy for no gain, and widen what a proxy
failure breaks from IDM sign-in to every page.

Tests that prove the path CDP takes, which neither CI nor the workspace
stack (no `HTTP_PROXY`) takes:

- [`idm-sign-in.proxy.test.js`](../../auth/idm-sign-in.proxy.test.js) starts
  the server with `HTTP_PROXY` pointed at a recording proxy that tunnels to
  an IDM served over TLS on a self-signed certificate, trusted through a
  `TRUSTSTORE_` variable as CDP trusts its certificates. IDM discovery and
  a Wreck call to the keys host both go through the proxy and complete, and
  the IDM sign-in is served. Its other cases prove the hosts it proxies
  before and after discovery, and that nothing goes through a proxy when
  none is set.
- [`wreck-agent.real.test.js`](../../../auth/wreck-agent.real.test.js)
  proves a listed host is tunnelled, any other host goes direct, and a
  later call to `proxyWreckHttpsCallsTo` replaces the hosts.

### Metrics and dependency call logs

Every publish is one EMF document, written by
[`common/helpers/metrics/publish-metrics.js`](../../common/helpers/metrics/publish-metrics.js)
through `@defra/cdp-metrics` in the namespace `metrics.namespace`. A
document can hold several metrics that share its dimensions. Metric names
are in dot case. The modules beside it publish:

- `external-call-metrics.js`: each call to an HTTP dependency
  (`requestDependency`, [services.md](services.md#shared-http-helpers)) and to
  Defra ID or IDM (discovery, keys, token refresh, and Bell's token exchange
  through `src/auth/token-exchange-timer.js`) publishes
  `external.call.duration` and `external.call.failure`, tagged `dependency`
  and `operation`, and writes one line under the fixed message
  `External call completed` with `event.category` `external-call`,
  `event.action` `<dependency>/<operation>`, `event.outcome`, `event.duration`
  in nanoseconds, the interface ID in `tenant.message` and, for an HTTP
  answer, `http.response.status_code`.
- `dependency-availability.js`: each dependency's latest outcome, published
  every minute as `external.dependency.available` tagged `dependency`.
- `request-metrics.js`: every page request's time as `http.server.requests`,
  tagged `method`, `area` and `status.class`.

The Redis client reports its connection events
([`redis-connection-events.js`](../../common/helpers/redis-connection-events.js)):
`external.dependency.available` `{dependency=redis}` on each change and
every minute with the other dependencies,
`external.dependency.connection.lost` and `external.dependency.error`. The
session cache engine
([`hit-counting-redis-engine.js`](../../common/helpers/session-cache/hit-counting-redis-engine.js))
counts each read as `cache.hit` or `cache.miss` tagged `cache` `session`.
`/health` checks no dependency.

### Log lines

Every line is fixed text with its context in the fields CDP keeps, which
[`log-fields.js`](../../common/helpers/logging/log-fields.js) builds: the
notification reference in `event.reference`, the reason in `event.reason`, the
organisation in `tenant.id`, the Defra ID contact in `user.id` and every other
value in `tenant.message`. The request-scope mixin in
[`logger-options.js`](../../common/helpers/logging/logger-options.js) adds the
request's method, ID and path, nested, to each line a page request writes
through `request.logger`; the request logger ignores every request that is not
a page request. It adds the trace ID to any line written while a traced request
is handled, through any logger. A line carries no name, email address, phone number,
postal address, token or request or response body.

Tests record lines through
[`ecs-log-lines.js`](../../common/test-helpers/ecs-log-lines.js), which runs
every line through the pinned `@defra/cdp-log-pipeline` and fails the test for
a line CDP would not keep whole.

## The application

[`routes.js`](../routes.js) is the composition point: a Hapi plugin named
`import-notification-service` whose `register` calls
`server.route(allRoutes)`. It is the only production module outside
`features/` that imports `features/**`. When `isDevOrLocalEnvironment()`
(the spike's own
[`is-dev-or-local.js`](../features/address-lookup-spike/is-dev-or-local.js),
reading `cdpEnvironment`) is true, it also registers the temporary
`address-lookup-spike` routes, which sit outside `allRoutes`.

[`features/index.js`](../features/index.js) imports each feature's
controller namespace and spreads `routes` into `allRoutes` — nothing else.
There is no dispatch table and no separate registration step beyond this
barrel.

Four directories:

- `features/` — one folder per feature: `dashboard/`, `notification-type/`,
  `address-book/`, `address-lookup-spike/` (temporary, dev/local only).
- `services/` — one folder per upstream: `address-book/`, `address-lookup/`,
  `auth/`, `countries/`, `idm-stub/`, `ins-backend/`, `transporters/`, plus
  `http/` (the shared request helper) and `_capture/` (the stub's captured
  fixtures). [services.md](services.md) gives each folder's files and who may
  import them.
- `shared/` — `kit.js`, `paths.js`, `list-page.js`, `escape-html.js`, `copy.js`, `copy-leaves.js`,
  `copy.en.js`, `copy.cy.js`, `layout.njk`, `error.njk`,
  `error-summary.njk`.
- `lib/` — `http-status.js`, `validate/`.

Plus two convention tests beside `routes.js`:
[`copy-convention.test.js`](../copy-convention.test.js) and
[`copy-parity.test.js`](../copy-parity.test.js).

## Run mode

[`isStubMode()`](../../common/services/mode.js) reads `STUB_MODE` and
refuses it in production. It switches the data and the sign-in together —
a stub run serves in-memory data from each service's `stub.js` and signs
its own session at `/auth/stub-sign-in`; a real run uses the HTTP clients
and Defra ID. Each service barrel asks `isStubMode()` per call, so a test
can flip the mode with `config.set`.

## Templates

Nunjucks roots are set in
[`nunjucks.js`](../../../config/nunjucks/nunjucks.js): the govuk-frontend
dist, the `@ministryofjustice/frontend` package root (the sub navigation
macro), `src/server/app` (resolves `shared/layout.njk`,
`shared/error-summary.njk`, `shared/error.njk`, `auth/unauthorised.njk`) and
`src/server/app/features` (resolves feature views); `src/server/common/components`
is also listed but does not exist. Vision's `path` is `['server/app',
'server/app/features']`, so a feature view name is its path under
`features/` without the extension: `dashboard/template` for a
single-page feature, `address-book/add/add` for a page joining a group.

Every page template extends `shared/layout.njk` and fills the
`journeyContent` block.
[`context.js`](../../../config/nunjucks/context/context.js) supplies
`assetPath`, `getAssetPath()` (from webpack's `.public/assets-manifest.json`),
`dashboardUrl`, `addressBookUrl`, `activeNavigationItem`, `userSession` and
`crumb` to every render.

## Client assets

Webpack ([`webpack.config.js`](../../../../webpack.config.js)) builds
`src/client/javascripts/application.js` and
`src/client/stylesheets/application.scss` into `.public/`, copies
govuk-frontend's assets to `/public/assets`, and writes the manifest
`getAssetPath()` reads. Run `npm run build:frontend` once; `npm run dev`
watches. A missing webpack entry is a silent 404 — the template renders,
the bundle does not. `_govuk-frontend.scss` configures GOV.UK Frontend
directly, with this service's asset path, global styles and no default
font face, so GOV.UK Frontend is configured once. `application.scss`
loads it first, then `@use`s the sub navigation component of
`@ministryofjustice/frontend`
(`moj/components/sub-navigation/sub-navigation`), which inherits that
configuration.

## Enforced boundaries

Dependency Cruiser scans `src/server/app` (tests, fit specs, `fit/` folders
and `.njk` files are excluded). Its four error-level rules:

- **`feature-isolation`** — a feature never imports a sibling feature.
- **`routes-is-the-gateway`** — only `routes.js` imports `features/` from
  outside `features/`.
- **`shared-and-lib-are-leaves`** — `shared/` and `lib/` import nothing
  from `features/` or `services/`.
- **`no-circular`** — cycles are forbidden.

`.dependency-cruiser-known-violations.json` is empty, so `npm run lint:arch`
is green on the rules themselves. `npm run depcruise:graph` draws
`ins-arch.svg` (needs Graphviz). Tests may compose real layers, but
production code cannot use test exemptions.

## How this differs from the journey frontends

- ins has no set and no journey: there is one flat `features/` directory,
  not a platform/set split.
- ins has no obligation model, no engine, no bridge, no flow and no
  analysis directories.
- there are no `configure*` seams: `routes.js` composes `allRoutes`
  directly, with nothing injected at boot.
- there is no `dispatchPages` and no page dispatch index — navigation is
  the fixed route list above.
- there is no `prime()` step: the countries service loads itself on the
  first read and caches the list for the life of the process.
- the address-book, ins-backend, address-lookup and transporters barrels
  choose stub or real per call (`isStubMode() ? stub : client`), not
  through an injected adapter;
  countries checks the mode once inside `ensureLoaded` and serves its
  module-scope cache thereafter.
- browser tests share one address-form fixture
  ([`address-form.js`](../features/address-book/fit/address-form.js))
  across the add, address type, edit, list, view and page-title specs, the
  transporter-forms and transporter-type specs, and the repo-root smoke
  spec.
