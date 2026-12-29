# Meal Buddy REST API

Express serves `/api/v1`. The Vue client uses [typed API modules](./src/api/) and TanStack Query. The [shared contract](./shared/api.ts) defines write methods, paths and Zod input schemas. The server validates each request independently. Path parameters take precedence over JSON fields.

Send `Authorization: Bearer <access token>` except for health, examples and invitation preview. For cookbook writes, also send `X-Cookbook: <space UUID>` from the last sync. This prevents a delayed offline edit from being applied to another space after a family change. The authenticated identity determines membership.

## Resources

All paths below are relative to `/api/v1`. JSON is the default media type. Successful cookbook writes return a change stamp and may include a new ID or obsolete photo paths. Fetch the delta to reconcile local state. The API returns errors under `error.code` and `error.message`. Import handlers retain their original `message` format.

| Area                | Requests                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Service             | GET /health, GET /examples                                                                                                     |
| Session             | GET /me, GET /sync?space=…&since=…                                                                                             |
| Recipes             | GET or POST /recipes, GET, PATCH or DELETE /recipes/:id                                                                        |
| Recipe associations | POST /recipes/:id/favorite/toggle, PATCH /recipes/:id/tags, PUT /recipes/:id/photos                                            |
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

Start with GET /sync. Save its space, revision and stamp. Subsequent requests include space and since (revision). A changed space requires replacing local data. A null body removes an item. Recipe responses expose only the current member's `isFavorite`. Do not automatically replay toggle requests on a timeout.

## Ingredient identity

Each space has its own catalogue. A recipe line preserves its original spelling, order, quantity and unit. The shared [normalizer](./shared/ingredients.ts) maps common French inflections onto one key. For example, `œufs` and `oeuf` match, as do `chou` and `choux`. Qualifiers and accents remain significant for identity. Full-text matches are more permissive. Rules are heuristic. Review existing keys and migrate links before changing them.

GET /ingredients?q=tomates returns entries with name, key, aliases, units and recipeIds. GET /ingredients/tomate/recipes returns the recipes for that exact key. The editor and search use the same functions on the synchronized cache, including offline. Active recipes supply aliases and units. Drizzle also retains the first ingredient label after the last recipe using it is removed.

## Database migration rehearsal

1. Leave DATABASE_URL and COOKBOOK_BACKEND unset for the existing Supabase adapter. No schema change is needed for this mode. With DATABASE_URL alone, the server runs existing PostgreSQL functions under the authenticated role.
2. On an isolated clone with the original migrations, set STAGING_DATABASE_URL in the shell and run `pnpm db:stage`. The script applies [Drizzle migrations](./migrations/) and rebuilds the private cookbook projection per space. It replaces projected rows. Use a disposable clone and check the target independently. Connection string comparison alone cannot identify aliases for the same database.
3. For testing against that clone, unset STAGING_DATABASE_URL, configure DATABASE_URL for the clone and COOKBOOK_BACKEND=drizzle. Use matching Auth and Storage settings. Keep database credentials server-side. The backend role needs access to profiles, user emails and confirmation status, permissions, spaces, items, signals, the cookbook schema and the existing validation functions. It must be able to assume the authenticated role for remaining procedures.
4. Verify counts, cross-family isolation, favorites, gallery access, incremental sync and offline replay. To return to compatibility mode, unset both backend variables and restart. Rebuild the projection before another rehearsal.

The original meal_buddy records remain authoritative during this transition. Drizzle mode handles sync, tags, recipe and basket edits in TypeScript. Recipe writes maintain the relational ingredient index in the same transaction. The other normalized tables are a migration rehearsal, not a live replica. Family changes, invitations, photo archiving and parts of recipe validation still use SQL functions. Auth, notifications and object storage still use Supabase. Do not remove legacy migrations or enable this experimental mode in production without validating the remaining dependencies.

Run `pnpm check`, `pnpm test:browser` and `pnpm build` for local verification. The database tests run migrations in PGlite without contacting a hosted project.
