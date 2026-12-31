# Services

`src/server/app/services/` holds one folder per upstream. The folders a
feature calls (`address-book/`, `address-lookup/`, `countries/`,
`ins-backend/`, `transporters/`) each hold **`index.js`** the barrel a
feature imports, **`client.js`** the HTTP client and **`stub.js`** the
in-memory stand-in, plus any module those share. The folders only the sign-in
under `/auth/next` and its IDM stub users page call (`auth/`, `idm-stub/`)
hold only **`client.js`**, with no barrel and no stub, and those routes in
`src/server/auth/` import it directly. The
address book also holds **`typed-seed.js`** (the stub's typed seed addresses,
each with its roles) and **`address-types.js`**, which exports:

- `ADDRESS_TYPES`, the address type values;
- `ROLES`, the role codes;
- `ROLES_BY_ADDRESS_TYPE`, the roles each address type groups, in the order
  the Type select offers them;
- `addressTypeOfRole`, the address type that groups a role;
- `addressTypeOfFirstRole`, the address type that groups the first of a
  saved address's roles, which is the type its tab and edit form go by;
- `isReceivingAddressType`, whether an address type is on the receiving side:
  true only for Destination, Consignee or Importer;
- `keepRolesOfferedBy`, the given roles an address type offers, kept in
  `ROLES_BY_ADDRESS_TYPE`'s order, which is not the order the roles question
  shows them;
- `PLACE_ROLES`, the roles that name a place.

The barrel exports both. A feature imports only the barrel, and nothing
imports any other file of a barrel-backed folder from outside it.

Three of the four address types group roles for this service's screens (the
add flow's first step and the list's tabs): a role set
is never sent to the address book or read from it, and an address's type is
worked out from its roles. The fourth, Transporter, names the service's
transporters instead — their own records on their own address-book route,
carrying no roles and an intrinsic private-or-commercial type — so it leads
to the add-a-transporter pages rather than the address form, and the role map
in `address-types.js` keeps only the three role-backed types.

The [`transporters`](../services/transporters/) service follows the same
barrel/client/stub shape and the same shared-request module as `address-book`
(below), reading and writing the address book's transporter route rather than
its address route.

## Run mode

[`isStubMode()`](../../common/services/mode.js) selects stub or real. It is
one service-wide switch, `STUB_MODE`, which also decides how a trader signs
in — a stub run serves stub data and signs its own session, a real run uses
the HTTP clients and Defra ID. The module reads the switch through config
and refuses it in production.

Every barrel chooses per call (`isStubMode() ? stub : client`). There is no
priming at boot, so a reference-data outage does not stop the server
starting, and a test can switch modes with `config.set('stubMode', …)`.

## The services

### address-book

[`index.js`](../services/address-book/index.js) exports `listAddresses(organisationId,
listQuery)`, where `listQuery` is `{ page, pageSize, searchTerm, countryCodes, roles, searchRoles }`,
`createAddress(organisationId, address)`, `getAddress(organisationId, addressId)`,
`updateAddress(organisationId, addressId, address)`,
`deleteAddress(organisationId, addressId)`, plus `mapApiErrorsToFormErrors(problemBody)`
(the first message per field) and `isValidationFailure(err)` (a 400
carrying `errors`).

The [client](../services/address-book/client.js) sends the organisation as
the `Trade-Imports-Organisation-Id` header and in the path (the address
book runs no in-service authentication and trusts that header — it must
always come from the session), the trace id under the header named by
`tracing.header`, and refuses a missing organisation rather than asking for
`undefined`. A response that is not ok is thrown as described in
[Shared HTTP helpers](#shared-http-helpers). A list sends each of the
query's `roles` as a repeated `role` parameter (an address holding any of
them is kept), and each of its `searchRoles` as a repeated `searchRole`.
A save sends the address's `roles` and no address type.

The [stub](../services/address-book/stub.js) keeps a `Map` per
organisation, seeded by the id's suffix (`-empty`, `-paginated` for 30
addresses, `-typed` for addresses holding roles of all three address
types, otherwise `Stub Farm 1` at `000000000000000000000001`); an untyped
seed address is a place of origin and consignor. It mints 24-character hex
ids because the `{id}` routes validate an ObjectId. It lists newest first, a
created address ahead of the seeded ones, and at the page size the request
gives. With `roles`, it first keeps the addresses holding any of them. Of
those, an address matches when the search term appears in its name, address
lines, town, county or postcode, when its country code is one of the
request's country codes, or when it holds one of the request's search roles;
with none of these given, every address left is listed. A create or update
is refused, as the address book refuses it, with a 400 keyed `roles` when
the address holds no role or roles of more than one address type. A delete
marks the address deleted rather than removing it, so `getAddress` still
returns it.

### transporters

[`index.js`](../services/transporters/index.js) exports `listTransporters(organisationId,
listQuery)`, `createTransporter(organisationId, transporter)` and
`getTransporter(organisationId, transporterId)`, and
re-exports `TRANSPORTER_TYPES` and `NORTHERN_IRELAND_COUNTRY_CODE` from
`transporter-types.js`. The [client](../services/transporters/client.js),
like the addresses client, is built by `addressBookResourceClient` in
[`services/address-book-request.js`](../services/address-book-request.js),
which owns the organisation-scoped URL and its missing-organisation refusal,
the header set, the list query (`page`, `pageSize`, `q` and repeated
`countryCode`), the list, get, create, update and delete calls and their
operation names, and throws a response that is not ok as described in
[Shared HTTP helpers](#shared-http-helpers). The client names only its
`transporters` resource, its `transporter` record and its filter keys: each
of the query's `types` is sent as a repeated `type` parameter and each of
its `searchTypes` as a repeated `searchType`. The [stub](../services/transporters/stub.js)
keeps a `Map` per organisation, seeded empty, matches a search term against a
transporter's name, address lines, town, county, postcode and approval
number, narrows by country code and type, and refuses a create the way the
address book refuses it: a missing approval number on a commercial
transporter, one present on a private transporter, or a commercial country
that is not Northern Ireland. `getTransporter` throws the shared `notFound()`
for an id the organisation's `Map` does not hold.

### countries

[`index.js`](../services/countries/index.js) exports `getCountries()` and
`ensureLoaded()` — the reference-data `/countries` list, or, in stub mode,
the list captured from reference-data's unfiltered `/countries`
(`services/_capture/fixtures/countries.json`, refreshed with
`npm run capture:ins`). The list is fetched on the first read
and cached at module scope for the life of the process; a failed load
leaves the cache unloaded so the next read retries, and rejects with
`Boom.serverUnavailable`, which `catchAll` renders as the shared error
page with a 503. In stub mode the captured list plays the role of a
loaded cache and nothing is fetched.
Feature-side, [`address-countries.js`](../features/address-book/address-countries.js)
lists the countries alphabetically, United Kingdom included in its place, and rejects the same way on an empty list.
The United Kingdom-only offer, for a receiving party's handshake, the address
book's Destination, Consignee or Importer type and the edit form of an address
holding those roles, reads no reference data, so it serves when the list is
empty.

### ins-backend

[`index.js`](../services/ins-backend/index.js) exports
`listNotifications(organisationId, { page, sort, referenceNumber })` —
the aggregated notifications the dashboard lists. The facade refuses a missing
`organisationId` before dispatching. The real client sends it as
`Trade-Imports-Organisation-Id` to the INS backend; the stub uses the same id to
choose its seed. The stub holds four, one soft-deleted and never returned, for
every organisation except one whose id ends `-empty`, which has none.

### address-lookup

[`index.js`](../services/address-lookup/index.js) exports
`lookupDefaultPostcode()`, `lookupByPostcode(postcode)` and
`lookupByFind(find)`, which call `GET /address-lookup` on the INS backend
(`tradeImportsInsBackendApi.baseUrl`) with no parameter, with `postcode=`
or with `find=`. A lookup that fails downstream — for example a hop
answering 503 — or finds nothing comes back as a 200 whose `outcome`
says so (`FAILED` with a `failureReason`, or `RESULTS` with no results).
A response from the INS backend itself that is not ok is thrown as
described in [Shared HTTP helpers](#shared-http-helpers), a network
failure rejects with fetch's error, and on either the spike controller
renders its network-error state. The stub serves the same three
SW1A 1AA addresses for every search. The service is used only by the
temporary dev/local `address-lookup-spike` page.

### auth

[`client.js`](../services/auth/client.js) exports
`beginSignIn({ returnPath, relationshipId, forceReselection })` and
`completeSignIn({ state, code, error, errorDescription, bindingValue })`,
which call `POST /sign-ins` and `POST /sign-ins/completions` on the auth
service, `trade-imports-auth` (`tradeImportsAuthApi.baseUrl`). Only the sign-in under `/auth/next`
calls them, so there is no stub and no facade: that sign-in is off unless
the auth service's URL is set. A refusal is thrown as described in
[Shared HTTP helpers](#shared-http-helpers); its problem body's `code`
names it (`sign-in-unknown`, `sign-in-refused`, `access-refused`,
`sign-in-inconsistent`). The API is described in `trade-imports-auth`'s
[`docs/openapi/api-contract.locked.yaml`](https://github.com/DEFRA/trade-imports-auth/blob/main/docs/openapi/api-contract.locked.yaml).

### idm-stub

[`client.js`](../services/idm-stub/client.js) exports `listStubAccounts()`,
which calls the IDM stub's Admin API, `GET /admin/accounts`
(`idmStub.adminBaseUrl`, with `idmStub.adminApiKey` in its `api-key`
header), and returns every account the stub holds. Only the IDM stub's users
page calls it, so there is no stub and no facade. A refusal is thrown as
described in [Shared HTTP helpers](#shared-http-helpers).

## Configuration

| Convict key                            | Env var                              | Default                 |
| -------------------------------------- | ------------------------------------ | ----------------------- |
| `tradeImportsAddressBookApi.baseUrl`   | `TRADE_IMPORTS_ADDRESS_BOOK_URL`     | `http://localhost:8089` |
| `tradeImportsReferenceDataApi.baseUrl` | `TRADE_IMPORTS_REFERENCE_DATA_URL`   | `http://localhost:8086` |
| `tradeImportsInsBackendApi.baseUrl`    | `TRADE_IMPORTS_INS_BACKEND_URL`      | `http://localhost:8090` |
| `tradeImportsAnimalsFrontend.baseUrl`  | `TRADE_IMPORTS_ANIMALS_FRONTEND_URL` | `http://localhost:3000` |
| `tradeImportsPlantsFrontend.baseUrl`   | `TRADE_IMPORTS_PLANTS_FRONTEND_URL`  | `http://localhost:3003` |
| `tradeImportsAuthApi.baseUrl`          | `TRADE_IMPORTS_AUTH_URL`             | none                    |
| `tradeImportsAuthApi.timeoutMs`        | `TRADE_IMPORTS_AUTH_TIMEOUT_MS`      | `5000`                  |
| `insPublic.baseUrl`                    | `INS_PUBLIC_BASE_URL`                | none                    |
| `idmStub.adminBaseUrl`                 | `IDM_STUB_ADMIN_URL`                 | none                    |
| `idmStub.adminApiKey`                  | `IDM_STUB_ADMIN_API_KEY`             | empty                   |
| `idmStub.adminTimeoutMs`               | `IDM_STUB_ADMIN_TIMEOUT_MS`          | `5000`                  |

`TRADE_IMPORTS_AUTH_URL` and `INS_PUBLIC_BASE_URL` turn on the sign-in under
`/auth/next`, which is off while either is unset. `INS_PUBLIC_BASE_URL` is
browser-visible: the routing proxy's address, where that sign-in sends the
browser back into INS. `IDM_STUB_ADMIN_URL` turns on the IDM stub's users
page, which also needs that sign-in on; the service refuses to start with it
set in `ext-test` or `prod`, which use real IDM.

`TRADE_IMPORTS_AUTH_TIMEOUT_MS` and `IDM_STUB_ADMIN_TIMEOUT_MS` bound each call
to the auth service and to the IDM stub's Admin API. A call that runs past its
limit is answered as the service being unavailable: the unable-to-sign-in page
with a 500 and an error log line for a sign-in, and a 500 for the stub users
page.

`TRADE_IMPORTS_ANIMALS_FRONTEND_URL` and `TRADE_IMPORTS_PLANTS_FRONTEND_URL` are browser-visible (the dashboard's row links, the notification
type question's hand-over to `<base><set>/start` and its return to a
notification's origin page, and the journey origins the
content-security-policy trusts for the handshake's form-action), so under the
workspace stack they stay `localhost` while the three API URLs use
`host.docker.internal`.

The form-action also trusts the origin of the browser-facing Defra ID URL, so
a hand-over to a journey frontend can pass through sign-in. That origin is
derived from `defraId.oidcDiscoveryUrl` with the `defraId.browserFacingHostnameRewrite`
rewrite applied; it needs no key of its own.

The rewrite settings also decide when the server-side `token_endpoint` and
`jwks_uri` are moved to the discovery hostname: when the rewrite is enabled and
that hostname is one of `from` or equal to `to`.

## Shared HTTP helpers

[`services/http/request-dependency.js`](../services/http/request-dependency.js):
`requestDependency({ dependency, operation }, url, init)` is the one place an
HTTP dependency is called. It records the call as one external call
([architecture.md](architecture.md#metrics-and-dependency-call-logs)) and
returns only an ok response. A response that is
not ok is thrown as a
[`RefusedCallError`](../services/http/dependency-error.js). Its message is
`<dependency> refused to <operation, hyphens as spaces>: <status> <status text> - <reason>`,
such as `address-book refused to get address: 404 - Address not found`. The
status text is left out when the answer has none, which is usual from a
Spring Boot dependency, and the reason is the problem body's `detail`, else
its `message`, else its `title`, left out with its dash when the body gives
none or gives only the status text again. It
carries `dependency`, `operation`, `status`, `statusText` and the problem
`body`. The operation is a fixed name
the client passes, never taken from the URL:

| Dependency       | Client                                                                                                               | Operations                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `address-book`   | `address-book/client.js`, `transporters/client.js`, through `addressBookResourceClient` in `address-book-request.js` | `list-addresses`, `get-address`, `create-address`, `update-address`, `delete-address`, `list-transporters`, `get-transporter`, `create-transporter`, `update-transporter`, `delete-transporter` |
| `ins-backend`    | `ins-backend/client.js`, `address-lookup/client.js`                                                                  | `list-notifications`, `lookup-address`                                                                                                                                                          |
| `reference-data` | `countries/client.js`                                                                                                | `get-countries`                                                                                                                                                                                 |
| `auth`           | `auth/client.js`                                                                                                     | `begin-sign-in`, `complete-sign-in`                                                                                                                                                             |
| `idm-stub`       | `idm-stub/client.js`                                                                                                 | `list-accounts`                                                                                                                                                                                 |

A 4xx answer is the dependency answering, so it is recorded as a success; a
5xx answer, or no answer, is a failure.
`dependency-operations.test.js` proves each operation.
[`common/helpers/dependency-headers.js`](../../common/helpers/dependency-headers.js)
builds every outbound call's headers: `tracingHeaders()` sends the trace id
under the header named by `tracing.header` (empty when the request has
none), and `jsonDependencyHeaders()` adds a JSON `Content-Type`.
`organisationScopedHeaders` adds only the organisation id to them. The Defra
ID sign-in's calls (`src/auth/`) and the IDM stub client take
`tracingHeaders()`, and the auth service client, which posts JSON for the
sign-in under `/auth/next`, takes `jsonDependencyHeaders()`.
[`lib/http-status.js`](../lib/http-status.js): the three constants
controllers use.

## Testing a service

See [testing.md](testing.md#service-tests). Every client is tested
against nock at its base URL under `runInRealMode()`; every stub under
`refuseOutboundHttp()`.

## Out of scope

There is no document upload, no outbox and no event publishing here. The
notification itself is owned by the journey frontend the dashboard links
to.
