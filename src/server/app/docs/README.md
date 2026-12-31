# Application documentation

`src/server/app/` is the whole application — the pages a trader sees, the
clients that reach the services behind them, and the kit the pages share.
There is no platform/set split: `features/` sits one level down from `app/`,
and `routes.js` registers what `features/index.js` exports.

## The served surface

The application registers these routes, exactly as
[`routes.test.js`](../routes.test.js) pins them:

- `GET /`
- `GET /notification-type`, `POST /notification-type`
- `GET /address-book`
- `GET /address-book/add`, `POST /address-book/add`
- `GET /address-book/add/address-type`, `POST /address-book/add/address-type`
- `GET /address-book/{id}`
- `GET /address-book/{id}/edit`, `POST /address-book/{id}/edit`
- `GET /address-book/{id}/delete`, `POST /address-book/{id}/delete`
- `GET /address-book/add/transporter`, `POST /address-book/add/transporter`
- `GET /address-book/add/transporter/private`, `POST /address-book/add/transporter/private`
- `GET /address-book/add/transporter/commercial`, `POST /address-book/add/transporter/commercial`
- `GET /address-book/transporter/{id}`
- `GET /address-book/transporter/{id}/edit`, `POST /address-book/transporter/{id}/edit`
- `GET /address-book/transporter/{id}/delete`, `POST /address-book/transporter/{id}/delete`

In the `dev` and `local` CDP environments only,
[`routes.js`](../routes.js) also registers `/address-lookup-spike`.

Every one of them sits behind the `session` auth strategy, and every `{id}`
is validated by [`record-id-params.js`](../features/address-book/record-id-params.js)
as a 24-character hex Mongo ObjectId. On the view, edit and delete pages any dead link (malformed,
unknown, another organisation's or deleted) returns to the page named by an
honoured `return` query, or to the address book when there is none or it
points back at one of that address's own pages.

The chassis adds routes of its own outside this list: `/health`, `/auth/*`
and `/public/*`. In stub mode `/auth/*` is `/auth/sign-in`,
`/auth/stub-sign-in` and `/auth/sign-out`, served by the stub plugin without
an identity provider. When `IDM_OIDC_CONFIGURATION_URL` is set, in either
mode, the hidden IDM sign-in adds `/auth/idm/sign-in`,
`/auth/idm/go-to-defra-id`, `/auth/callback`, `/auth/idm/signed-in` and
`/auth/signed-out`, none of them linked from the service. When
`TRADE_IMPORTS_AUTH_URL` and `INS_PUBLIC_BASE_URL` are set, the sign-in through
the auth service adds `/auth/next/sign-in` and `/auth/next/callback`,
not linked from the service either. With `IDM_STUB_ADMIN_URL` set as well,
`/auth/next/stub-users` lists the IDM stub's users and organisations to sign
in as. The dashboard's row links leave the service for the
animals frontend (`TRADE_IMPORTS_ANIMALS_FRONTEND_URL`), which owns the
notification a row represents. Choosing a type on `/notification-type` leaves
the service too: the POST redirects to the start entry of the animals or
plants frontend (`TRADE_IMPORTS_ANIMALS_FRONTEND_URL`,
`TRADE_IMPORTS_PLANTS_FRONTEND_URL`), which creates the draft. Germinal
products hands over to the animals frontend's germinal products start entry. A
live animals or germinal products notification's origin page opens the
question with the notification's reference and type (`notification-id` and
`current-notification-type`) in the query. The question then shows that type
chosen, and keeping it redirects to that notification's origin page in its own
set instead of the start entry.

## Guides

- [Architecture](architecture.md)
- [Feature anatomy](features.md)
- [Services](services.md)
- [Testing](testing.md)
- [Lighthouse](lighthouse.md)

## Recipes

- [Add a page](add-a-page.md)

Read [features.md](features.md) before adding a page. The copy convention
tests and the route list test are the guards that catch a half-finished
page.
