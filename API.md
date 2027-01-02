# Meal Buddy REST API

Nuxt 4 and Nitro serve `/api/v1`. The Vue client uses [typed API modules](./app/api/) and TanStack Query. The [shared contract](./shared/api.ts) defines write methods, paths and Zod input schemas. The server validates each request independently. Path parameters take precedence over JSON fields.

Send `Authorization: Bearer <access token>` except for health, examples and invitation preview. For cookbook writes, also send `X-Cookbook: <space UUID>` from the last sync. This prevents a delayed offline edit from being applied to another space after a family change. The authenticated identity determines membership.

Open [Swagger UI](http://127.0.0.1:5173/api/docs/) locally under `pnpm dev`. The [OpenAPI document](http://127.0.0.1:5173/api/docs/openapi.json) and its UI assets are development handlers only. Production returns 404.

For operations in [writes](./shared/api.ts), clients may send an `Idempotency-Key` containing a UUIDv7. A retry of the same operation with the same validated input, person and cookbook returns the stored result. Reusing the key with a different payload returns HTTP 409. Do not retry a favorite toggle with a new key after a timeout.

## Resources

All paths below are relative to `/api/v1`. JSON is the default media type. Successful cookbook writes return a change stamp and may include a new ID or obsolete photo paths. Fetch the delta to reconcile local state. The API returns errors under `error.code` and `error.message`. Import handlers retain their original `message` format.

| Area                | Requests                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Service             | GET /health, GET /examples                                                                                                     |
| Session             | GET or DELETE /me, POST /session/confirm, GET /sync?generation=…&space=…&since=…                                               |
| Administration      | GET /admin/users, PUT /admin/users/:id/role, PUT /admin/users/:id/permissions/:permission                                      |
| Recipes             | GET or POST /recipes, GET, PATCH or DELETE /recipes/:id                                                                        |
| Recipe associations | POST /recipes/:id/favorite/toggle, PATCH /recipes/:id/tags, PUT /recipes/:id/photos                                            |
| Sharing             | POST or DELETE /recipes/:id/share, POST /shares/import                                                                         |
| Ingredients         | GET /ingredients?q=…, GET /ingredients/:ingredient/recipes                                                                     |
| Tags                | GET or POST /tags, PATCH or DELETE /tags/:id, PUT /tags/order                                                                  |
| Baskets             | GET or POST /baskets, GET or DELETE /baskets/:basket                                                                           |
| Meals               | POST /meals for automatic basket selection, POST /baskets/:basket/meals, PATCH or DELETE /baskets/:basket/meals/:id            |
| Shopping            | GET /baskets/:basket/shopping-list, GET /shopping/suggestions                                                                  |
| Shopping edits      | POST, PATCH or DELETE /baskets/:basket/shopping-items, PUT /baskets/:basket/shopping-checks or /baskets/:basket/shopping-order |
| Families            | GET, POST or DELETE /family, DELETE /family/membership or /family/members/:member, POST /family/invitations                    |
| Invitations         | POST /invitations/preview, /invitations/accept or /invitations/signup                                                          |
| Import              | POST /imports/recipe or /imports/photo with `{"url":"…"}`                                                                      |
| Photos              | GET or PUT /photos/:space/:file with image/webp, DELETE /photos with `{"paths":[…]}`                                           |

Start with GET /sync. Save its space, revision and stamp. Subsequent requests include space, generation and since (revision). A changed space requires replacing local data. A null body removes an item. Recipe responses expose only the current member's `isFavorite`.

## Authorization and attribution

GET /me and GET /sync expose accountId, role, explicit permissions, canInvite, cookbookType and cookbookRole. The admin role includes permission to invite. Roles never bypass cookbook membership. An owner may invite existing users into the family. Inviting someone to create an account also requires canInvite. POST /session/confirm validates a verified identity and consumes the invitation once.

Only admins can list accounts and use the two administration endpoints. PUT /admin/users/:id/role accepts `{"role":"admin"}` or `{"role":"user"}`. PUT /admin/users/:id/permissions/invite_users accepts `{"enabled":true}` or `{"enabled":false}`. These endpoints require a bearer token. They act on the target account independently of cookbook selection. Removing the last administrator returns HTTP 409.

POST /recipes accepts sourceUrl and sourceType in the recipe object. The server records the authenticated account as createdBy. Source types are manual, url, ocr and share. Only the share import service can set share. The server normalizes source URLs and returns HTTP 409 when the same cookbook already contains that URL. PATCH cannot overwrite provenance. Shared previews omit these fields.

## Ingredient identity

Each space has its own catalogue. A recipe line preserves its original spelling, order, quantity and unit. The shared [normalizer](./shared/ingredients.ts) maps common French inflections onto one key. For example, `œufs` and `oeuf` match, as do `chou` and `choux`. Qualifiers and accents remain significant for identity. Full-text matches are more permissive. Rules are heuristic. Review existing keys and migrate links before changing them.

GET /ingredients?q=tomates returns entries with name, key, aliases, units and recipeIds. GET /ingredients/tomate/recipes returns the recipes for that exact key. The editor and search use the same functions on the synchronized cache, including offline. Active recipes supply aliases and units. Drizzle also retains the first ingredient label after the last recipe using it is removed.

## Offline writes and sharing

Queue writes use a UUIDv7 in `Idempotency-Key`. A second submission of the same operation returns the recorded response. Reusing the key with a different payload yields HTTP 409. The transaction covers the edit, revision and receipt. A change of generation requires a full sync and a new queue. Account, book and generation isolate IndexedDB entries.

POST /recipes/{id}/share issues a new secret and invalidates the previous link. DELETE on the same path revokes it. GET /share/{token} is a public, read-only HTML document outside the API prefix. Its image is available with ?image=1. The share grants no family membership or signup rights. POST /shares/import requires an authenticated user, the target X-Cookbook header and a JSON object containing token. A copy has its own files and identifiers. The source author's departure invalidates their links. Avoid logging request paths, tokens, credentials or user data.

DELETE /me removes the application account. The provider identity is separate. See [setup and account management](./README.md).
