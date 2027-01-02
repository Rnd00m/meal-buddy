> Archive V1. Ne pas utiliser ces commandes pour déployer la V2. Voir [le guide actuel](./README.md).

<h1 align="center">
  <img src="./docs/meal-buddy.png" alt="Meal Buddy" width="317">
</h1>

<p align="center">
  <strong>A shared recipe book, meal planner and shopping list for your household.</strong>
</p>

<p align="center">
  <strong>Vue 3</strong> · <strong>TypeScript</strong> · <strong>PrimeVue</strong> · <strong>Node.js</strong> · <strong>Express</strong> · <strong>Supabase</strong>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#plan-your-first-menu">First menu</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#project-structure">Project structure</a>
</p>

Meal Buddy helps you decide what to cook and how much to buy. Save a recipe once, choose how many people will eat each meal, then check off groceries from your phone. You can use a private cookbook or share one with your family.

For example, a recipe that calls for 200 g of flour for two people needs 400 g for four. If another meal needs 100 g, the shopping list shows a single **500 g** entry.

The interface is in French. This guide uses the labels you will see on screen.

## Technology stack

The Vue app uses TanStack Query and the versioned Express REST API. See the [API and database migration guide](./API.md) for the routes, ingredient catalogue and optional Drizzle adapter.

| Area                      | Technologies                                           | Role                                                                           |
| ------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Installable app           | **vite-plugin-pwa**, Workbox, IndexedDB                | Standalone window, offline baskets and shopping checklist                      |
| Frontend                  | **Vue 3**, **TypeScript**, Vite 8                      | Reactive components, shared types and production builds                        |
| Interface                 | **PrimeVue 5**, Aura, Lucide                           | Forms, dialogs, notifications and icons with a custom orange and green theme   |
| Backend                   | **Node.js 24**, **Express 5**, tsx                     | Serves the app and public samples, verifies Supabase tokens for recipe imports |
| Data and identity         | **Supabase Auth**, **PostgreSQL**, supabase-js         | Email sign-in, user profiles, family membership, recipe and basket records     |
| Synchronization and files | **Supabase Realtime**, **Storage**                     | Incremental updates and a private bucket for optimized photos                  |
| Validation and import     | Zod, Cheerio, ipaddr.js                                | Validates requests and extracts structured recipe data from public HTTPS pages |
| Development and testing   | **pnpm**, vue-tsc, Node.js test runner, **Playwright** | Reproducible installs, type checking, API tests and Chromium journeys          |

The [package manifest](./package.json) defines the scripts and pins pnpm. The [lockfile](./pnpm-lock.yaml) records the resolved dependency versions.

## Quick start

Run the following commands from the project root in a Bash shell on Linux or Ubuntu under WSL. You need Node.js 24 and pnpm 12.30.1. Use a fresh Supabase project for accounts and persistence. The public samples and automated tests run without a hosted account. See [PrimeUI license](#primeui-license) to configure your key.

### 1. Prepare Node.js and pnpm

If you use nvm, it reads the Node.js version from [`.nvmrc`](./.nvmrc).

```bash
nvm install
nvm use
corepack enable pnpm
node --version
pnpm --version
```

If Node.js 24 and the pinned pnpm version are already available, skip this step.

### 2. Configure Supabase

Use an empty project. There is no import of previous accounts or local data. Run the migrations **before the first sign-up**, because they install the trigger that creates the personal cookbook.

```bash
pnpm install --frozen-lockfile
cp -n .env.example .env.local
```

Set these two values in `.env.local` using the project's Connect panel. Keep your PrimeUI license entry in the same file.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Only put public client credentials in these variables. Never put a database password, secret key, service role key or CLI access token in a Vite variable. The browser and the Express import endpoint must use the same project.

### 3. Apply the migrations

Use the [Supabase CLI migration workflow](https://supabase.com/docs/guides/deployment/database-migrations). The commands below target CLI v3. Replace `YOUR_PROJECT_REF` with the project reference from the URL. The preview should list the pending SQL files in [supabase/migrations](./supabase/migrations/). Verify the target before applying them.

```bash
pnpm dlx supabase@3.7.0 login
pnpm dlx supabase@3.7.0 link --project-ref YOUR_PROJECT_REF
pnpm dlx supabase@3.7.0 db push --remote --dry-run
pnpm dlx supabase@3.7.0 db push --remote
```

For an existing deployment, apply all pending migrations in order before deploying the new client. The [recipe durations migration](./supabase/migrations/20261223215335_recipe_durations.sql) stores preparation and cooking minutes separately. Cards show their sum. Recipes with only a published total keep that duration until the breakdown is entered. The [recipe tags migration](./supabase/migrations/20261220000600_recipe_tags.sql) adds shared tags to the existing incremental sync stream. Apply the [preview tags migration](./supabase/migrations/20261220000700_preview_tags.sql) next to enable changes from the recipe preview. The [tag ordering migration](./supabase/migrations/20261220000800_tag_order.sql) saves filter order across the household. Existing recipes start without tags. The [photo size migration](./supabase/migrations/20261222215844_increase_recipe_photo_limit.sql) raises the private bucket limit to 300 KiB for new uploads. Apply the [private photo migration](./supabase/migrations/20261222214307_archive_recipe_photos.sql) before deploying the client. The app copies existing remote galleries on an authenticated online load. Each recipe keeps its original links until all images have been copied successfully. If a link is broken, replace or remove it in the editor.

The migrations set up the private cookbook schema, a Realtime publication entry with a per-user read policy, a private Storage bucket and authenticated RPCs. Keep the `meal_buddy` schema outside the schemas exposed by the Data API. Future changes belong in new timestamped migration files.

In **Authentication**, enable email/password sign-up. Set the Site URL to `http://localhost:5173` for development or to your deployed origin. Keep **Confirm email** enabled. Leave email sign-up enabled so invited users can register. The database enforces invitations before a user is inserted. Set the hosted password policy to at least 12 characters with uppercase, lowercase, digits and symbols. SQL migrations do not apply the local Auth settings in [config.jsonc](./supabase/config.jsonc) to the hosted project. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for confirmation emails outside the Supabase project team.

#### Invitation-only registration

Apply [the registration migration](./supabase/migrations/20261224082518_invitation_only_signup.sql) before releasing the updated client. The migration grants no permissions, including to existing accounts. Existing sign-ins continue to work.

To authorize a verified account, run [grant_invite_users.sql](./supabase/queries/grant_invite_users.sql) manually in the Supabase SQL editor after replacing the example email. Repeat for each account that should be able to invite. The query stores only an internal profile number and the permission name. The existing Auth UUID remains in Auth and the profile. Family membership does not grant permission to issue standalone registration links.

To remove the permission, run [revoke_invite_users.sql](./supabase/queries/revoke_invite_users.sql) with the account’s email. The database checks the permission on every new invitation and signals the affected client via Realtime. Previously issued links remain valid until used or expired.

Authorized users open the account menu and select **Créer un lien d’inscription**. Share the QR code or copy the link privately. Anyone holding it can claim it for one account within seven days. The browser generates the QR locally. Scanning does not consume the invitation. Creating the account consumes it even if the recipient still needs to confirm their email. New invitations do not cancel earlier ones. Family membership requires a separate invitation.

For an **empty installation only**, use the project's SQL editor as the database operator to issue one initial invitation. Keep the returned token private. Append it to the app origin after `/#inscription/`, register the first user, confirm their email and run the grant query above.

```sql
with initial as materialized (select gen_random_uuid()::text as token),
issued as (
  insert into meal_buddy.signup_invitations(token_hash)
  select sha256(convert_to(token, 'UTF8')) from initial
  where not exists (select 1 from auth.users)
  returning token_hash
)
select token from initial where exists (select 1 from issued);
```

### 4. Start the app

```bash
pnpm dev
```

Browse [Swagger UI](http://127.0.0.1:5173/api/docs/) or the [OpenAPI 3.1 document](http://127.0.0.1:5173/api/docs/openapi.json) on the development machine. Both routes exist only in the local development entry point. Swagger UI uses local assets. Use a test account and a test database when trying requests. See [API.md](./API.md) for authentication and write headers.

Open [http://localhost:5173](http://localhost:5173). The home page shows six sample recipes. The basket and shopping tabs invite guests to sign in. A new account starts with an empty private cookbook.

Express runs Vite in development mode and serves the API under `/api`. Leave the terminal open while using the app. Vue changes reload automatically. Restart `pnpm dev` after changing the server code. Press **Ctrl+C** to stop the server.

## Plan your first menu

1. **Create an account.** Open a registration link or scan a registration QR code while signed out. Enter a nickname, email address and password, then confirm your email before signing in. The live checklist requires at least 12 characters, an uppercase letter, a lowercase letter, a digit and a special character.
2. **Save a recipe.** Select **Ajouter une recette**. Use **Création** to enter a recipe manually or open **Imports**, paste a recipe URL and select **Importer**. The prefilled recipe opens in **Création**. Review the quantities and units before saving.
3. **Create a menu.** Open **Paniers** → **Nouveau panier**. The suggested title uses the current ISO week number. Choose an optional default serving count. If you skip this step, adding your first meal creates a basket automatically.
4. **Choose meals.** Cards appear in batches of 24 as you scroll. Search the entire cookbook by recipe or ingredient, filter by category or favorites, then adjust servings with **−** and **+**. Use the separate add button on the card. A basket icon indicates that the recipe is already in the selected basket.
5. **Adjust the plan.** Change servings directly in **Paniers**. **Remplacer** opens the recipe search and keeps the original meal until you choose a replacement. Each recipe can appear once per basket.
6. **Shop.** Open **Courses** to check off items. Type an extra item such as coffee or shampoo and press **Ajouter** or Enter. Use **×** to remove a manual item. Suggestions come from the household’s 500 most recent distinct manual entries, even after a basket is deleted. Meal changes recalculate quantities and reset check marks. Use **Copier la liste** to copy one item per line. Check marks do not transfer. You can export only unchecked items. The system share menu lists apps chosen by your device.

### Organize your recipes with tags

Open a recipe from the catalog or a basket to view its dedicated page at \`#/recettes/<id>\`. Use **Retour** or the browser back button to return to the same search and scroll position. A direct link still requires access to the recipe.

Choose **Ajouter un tag** on the recipe page, select or deselect tags and press **Appliquer**. This changes only the tag assignments and preserves shopping check marks. In the recipe editor, confirm with **Terminé** and save the recipe. In either picker, type a new name, choose a color and press **+** or Enter to create and select a shared tag.

Use **Tags** next to the search field to create, rename, recolor or delete tags across the cookbook. Drag the handle next to a tag or focus it and use the up and down arrows to change the shared filter order. When searching, hidden tags keep their positions. Use the trash icon next to a tag and confirm to remove it from all recipes. The recipes are kept. To filter, toggle individual tags in the same row as **Toutes** and **Favoris**. Results must match every selected tag, the text search and the current category or favorites filter.

### Import a printed recipe

Open **Ajouter une recette → Imports** and choose **Prendre une photo** or **Galerie**. Add JPEG, PNG or WebP pages (20 MiB per file) from the camera, the gallery or both. Use the arrows to arrange pages in reading order. Photos are processed sequentially into a single draft. Crop the page or select the ingredients and preparation separately for a book with columns. Check the portions, units, times and steps before saving. Missing portions default to one with a warning.

Tesseract.js runs in a browser worker. The first scan downloads the OCR engine and French language data from this app. The installed PWA caches these assets for offline scans. Pages stay in memory on the device and never become cover photos. Keep the editor open until you are online to save a recipe. Clearing site data removes the OCR cache.

### How imports and quantities work

Install `curl` on the server's PATH for the widest compatibility with recipe pages and covers. The server falls back to Node.js HTTPS when curl is unavailable or receives HTTP 403 without a Retry-After header. HTTP 429 stops the import. To test a live recipe with a cover, run `TEST_RECIPE_URL="https://example.org/recipe" pnpm exec tsx --test tests/import.test.ts` with the desired URL. The default suite skips this external request.

- **Recipe import** reads Recipe JSON-LD, including nested sections and HTML lists. When instructions are missing or flattened, the importer also checks Jow page data and HTML patterns used by Marmiton, Jow, 750g, CuisineAZ, Cuisine Actuelle, Le Journal des Femmes and Ptitchef. Other sites using Schema.org recipe markup or WordPress Recipe Maker may also work. Review each numbered step, edit its text or use the arrow buttons to reorder steps before saving. When editing a saved recipe, importing a link updates only the preparation steps in the draft. Save to apply the change. Pages that block requests or generate their data with JavaScript may require manual entry.
- **Description** — Add up to 2,000 characters of optional notes in the recipe editor. The PrimeVue editor supports two heading levels, bold, italic and underlined text, bullet lists and numbered lists. Formatting is preserved offline. Apply the [description migration](./supabase/migrations/20261223205818_recipe_description.sql) then the [formatting migration](./supabase/migrations/20261223210100_formatted_recipe_description.sql), [italic and underline support](./supabase/migrations/20261223210633_description_italic_underline.sql) and [heading support](./supabase/migrations/20261223211140_recipe_description_headings.sql) before deploying the client.
- **Photos** — Attach up to six photos per recipe. Select **Lien** for a list of HTTPS URLs or **Fichier** for one or more JPEG, PNG or WebP files (15 MiB each). Switching modes clears the draft gallery. The first photo appears on the card. Use the star to change the cover and the bin to remove an image. Each uploaded photo is compressed individually to WebP (1280 px maximum edge and 300 KiB maximum) in the private storage bucket. When you confirm the form, the authenticated `/api/photo` endpoint fetches public HTTPS images and converts them to WebP using Sharp. This also applies to an imported cover. Canceling a draft does not upload anything. Saved recipes contain private object paths only. Deleting a recipe removes its cover and gallery from Storage. If Storage is unreachable during deletion, the same browser retries on the next online session in that workspace.
- **Shopping lists** use the same ingredient matching as the recipe editor. Start typing to reuse ingredient names and units from your household’s recipes. The importer splits French measures such as \`1 sachet de levure\` into quantity \`1\`, unit \`sachet\` and name \`levure\`. The ingredient migration also updates existing recipes without resetting shopping lists. Common French plurals and equivalent units are grouped after scaling servings. For example, 200 g of tomatoes and 300 g of tomatoes become 500 g, while three whole tomatoes stay on a separate line. Ingredients without a quantity remain on the list. Review spelling and units when importing from different sites.
- **Deletion** has two scopes. Deleting a basket removes its meals and checklist but keeps the recipes. Deleting a recipe removes it from every basket in the current cookbook. Remaining shopping items keep their check marks.

## Share a cookbook

Apply [the family migration](./supabase/migrations/20261224091719_family_invitations.sql) and then [the family permissions migration](./supabase/migrations/20261224093239_family_invite_permissions.sql) after the registration migration and before deploying this client. Each account can belong to one family. Choose **Créer une famille** to share your current cookbook and baskets. Any member can select **Créer un lien d’invitation** to generate a single-use family link, share its QR code or download it as a PNG. No recipient email is required. Share privately. The link can be used once within seven days.

Scanning displays the family name without using the invitation. Existing users sign in and choose **Accepter l’invitation** to join. New users can register from a family QR only when the issuer has the `invite_users` permission both at issuance and at signup. Otherwise the QR only offers sign-in. Older links with no recorded issuer also require an existing account. The database reserves the invitation for the new account and completes membership when Supabase confirms the email, even on a different device. Standalone registration links always create personal accounts.

Members can leave at any time. Only the creator can remove another member or delete the family. Departing members regain their personal cookbook. Their pending invitations are cancelled and their recipes remain with the family. Deleting it cancels pending invitations, restores each member’s personal space and leaves the shared recipes and baskets with the creator. Supabase Realtime notifies each member through their own row in `meal_signals`. The app requests only changed or deleted records since its last revision, including after a reconnect. The initial load and a switch to another cookbook fetch the full active cookbook. There is no polling timer.

**Try it locally** by opening the invitation in a private browser window with a second account. A localhost link works on the same machine. Sharing across devices requires a common reachable URL.

## Testing

### Unit and API tests

```bash
pnpm test
```

This runs the `tests/*.test.ts` files. It covers recipe extraction, quantity calculations, ISO week numbering, account validation, family access, duplicate meals and deletion. PGlite runs all migrations against a disposable PostgreSQL database with simulated Auth and Storage metadata. Tests exercise access policies and incremental updates.

### Browser tests

Install the Chromium headless shell once. On Linux or WSL, the first command may request administrator privileges to install system libraries.

```bash
pnpm exec playwright install --with-deps chromium --only-shell
```

The browser suite builds a temporary client pointed exclusively at the local test service.

```bash
pnpm build
pnpm test:browser
```

The browser test starts an isolated server on port **5197**. It simulates Supabase Auth, Realtime events and Storage transport while using the real SQL functions in PGlite. It checks desktop and mobile layouts, registration, recipe editing controls, baskets, shopping and deletion. Neither suite uses your hosted project. After deploying, check sign-in, photo access and live updates with two real accounts in separate browser sessions.

### Code quality

Oxlint checks Vue and TypeScript sources. Prettier handles formatting. Use the versions installed by pnpm so the editor and command line apply the same rules.

The [Lint workflow](./.github/workflows/lint.yml) runs Oxlint, Prettier and TypeScript on pushes and pull requests. Run `pnpm lint:fix` for safe automatic lint fixes and `pnpm format` to apply formatting.

Run `pnpm check` to check linting, formatting and types, then run unit and database tests. The browser suite runs separately because it needs Chromium.

| Command                                         | Purpose                                                                      |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `pnpm typecheck`                                | Check TypeScript and Vue templates without building                          |
| `pnpm build`                                    | Type-check and build the client in `dist/` and Node server in `dist-server/` |
| `pnpm lint` / `pnpm lint:fix`                   | Report lint issues or apply safe automatic fixes                             |
| `pnpm format:check` / `pnpm format`             | Check formatting or format files in place                                    |
| `pnpm check && pnpm build && pnpm test:browser` | Run all checks and browser tests after installing Chromium                   |

## Configuration

### PrimeUI license

Copy `.env.example` to `.env.local` in the project root if the local file does not exist. Paste your [PrimeUI license key](https://blog.primeui.dev/blog/setting-up-a-primeui-license-key/#primevue) after the equals sign.

```dotenv
VITE_PRIMEUI_LICENSE_KEY=
```

Restart `pnpm dev` after changing the key. For production, set the variable before running `pnpm build` and deploy the rebuilt files. Git ignores `.env.local`, but Vite embeds this value in the browser bundle. Only use the license key intended for the PrimeVue client. Keep server secrets out of `VITE_` variables.

### Server settings

Set environment variables in the shell that starts the server.

| Variable                        | Default              | Purpose                                                  |
| ------------------------------- | -------------------- | -------------------------------------------------------- |
| `PORT`                          | `5173`               | HTTP port on `127.0.0.1`                                 |
| `NODE_ENV`                      | Unset in development | `pnpm start` sets it to `production` and serves `dist/`  |
| `VITE_SUPABASE_URL`             | None                 | Project URL used at build time and by Express at runtime |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | None                 | Publishable client key for the same project              |

### Production mode

```bash
pnpm build
pnpm start
```

The server listens on the loopback interface. For access from other devices, put it behind an HTTPS reverse proxy. Make the two Supabase values available at build time and when starting Express. Restart development and rebuild the deployed client after changing them. Review proxy rate limits and outbound network access for recipe imports.

## Project structure

Use relative imports within a feature. The `@/` alias points to `src/` and `@shared/` points to the modules shared with the server. Keep server dependencies out of the browser bundle.

| Path                                                                            | Contents                                                                            |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [src/App.vue](./src/App.vue)                                                    | Application shell, navigation and dialogs                                           |
| [src/features/](./src/features/)                                                | Accounts, recipe browsing and editing, tags, meal planning and shopping             |
| [src/components/](./src/components/) and [src/composables/](./src/composables/) | Shared controls, notifications and confirmations                                    |
| [src/layout/](./src/layout/) and [src/pwa/](./src/pwa/)                         | Responsive navigation, swipe, install and update handling                           |
| [src/stores/](./src/stores/)                                                    | Reactive cookbook state, session lifecycle, actions and optimistic shopping updates |
| [src/services/](./src/services/)                                                | Supabase client, incremental sync, offline cache and photo storage                  |
| [src/styles/](./src/styles/)                                                    | PrimeVue theme, shared styles and responsive rules                                  |
| [`server/index.ts`](./server/index.ts)                                          | Production server for the application and REST API                                  |
| [`server/dev.ts`](./server/dev.ts)                                              | Local Vite server and private Swagger UI                                            |
| [`server/import.ts`](./server/import.ts)                                        | Remote page retrieval and recipe parsing                                            |
| [`shared/`](./shared/)                                                          | Common data types, validation rules and quantity calculations                       |
| [`supabase/migrations/`](./supabase/migrations/)                                | PostgreSQL schema, access policies and transactions                                 |
| [`tests/`](./tests/)                                                            | Unit, API integration and browser tests                                             |

## Troubleshooting

| Symptom                                         | What to check                                                                                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The Node.js version is unsupported              | Run `node --version` in the same terminal. Use `nvm use` to select Node.js 24.                       |
| `pnpm` is missing                               | Run `corepack enable pnpm` after switching Node.js versions.                                         |
| The server reports `EADDRINUSE`                 | Stop the other process or set a different `PORT`. Browser tests use port 5197.                       |
| Vite reports a WebSocket conflict on port 24678 | Stop the other `pnpm dev` process. Changing `PORT` only moves the HTTP server.                       |
| Chromium cannot launch                          | Run the Playwright installation command in the same Linux or WSL environment that runs the tests.    |
| Sign-in works but sync fails                    | Check that the migration files have been applied to the configured project before registering users. |
| Changes only appear after reloading             | Verify the Realtime connection and the publication of `public.meal_signals`.                         |

### Vercel

Use the repository root with the Vite preset, the `pnpm build` command and the `dist` output directory. Set the Supabase variables for the target environment before building. Use the same values for the client and the functions. The entry points in `api/` serve the Express routes for public examples and authenticated URL imports. Deploy the project source so Vercel can build both the frontend and the functions. A static upload of `dist` alone omits these routes.

Vite builds the standalone Node server for `pnpm start`. Vercel compiles `api/*.ts` separately. Keep relative imports in TypeScript and leave `rewriteRelativeImportExtensions` enabled in the root `tsconfig.json` so emitted Node modules reference JavaScript files.

### Install Meal Buddy

The production build includes a web app manifest, PNG icons and a Workbox service worker. For a local installation test, run the following in a POSIX shell and open [localhost on port 4173](http://localhost:4173). The separate port keeps the production service worker away from the Vite development server.

```bash
pnpm build
PORT=4173 pnpm start
```

For phone access, deploy the production server behind HTTPS. A phone's localhost points to the phone itself. Use the same origin for the app and its Express API. The service worker runs at the origin root. Development mode leaves it disabled.

- **Desktop or Android** — Open the account menu and select **Installer Meal Buddy**. If the browser does not offer a native prompt, use its installation menu where supported.
- **iPhone or iPad** — In Safari, use **Share** → **Add to Home Screen**. Choose **Open as Web App** if prompted.
- **Updates** — The app checks for updates on launch and when it returns to the foreground. Finish your edits, then select **Mettre à jour** when prompted. On older builds, close every Meal Buddy tab and installed window, then reopen the app online.

#### Appearance

Use the sun and moon button in the header or on a mobile recipe page to choose **Clair**, **Sombre** or **Système**. The default **Système** setting follows changes to the device theme immediately. A manual selection is saved in this browser and works offline. The light bulb on a recipe controls screen wake independently.

#### Android gesture navigation

Meal Buddy uses standalone display mode with `viewport-fit=cover`. When Chrome exposes the gesture area, the page scrolls behind the navigation handle and safe-area padding keeps the last item reachable. Chrome controls whether that area is available. See [Chromium’s Android web app architecture](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/docs/android_architecture.md) for platform support.

#### Keep the screen on

Turn on **Garder l’écran allumé** in the account dialog or use the sun button on a recipe. The setting is off by default and saved in this browser. It applies across the app while visible, including offline. The browser may refuse or release the [screen wake lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API), for example when battery power is low. The app requests it again when it returns to the foreground. Manual locking remains available.

#### Offline access

Open the production app online on the device you will take shopping. Sign in and let the cookbook sync. IndexedDB stores all baskets and their recipes even if their cards have never been displayed. Shopping lists are computed locally from saved ingredients, portions, item order and checked items. The service worker caches the app shell on HTTPS or localhost. You can reopen it offline in the same browser or installed PWA.

The last synchronized account and workspace are identified by their IDs in the local snapshot. This cache is readable by anyone who can open the same browser profile offline. Sign out before sharing a device. No auth token or account email is needed to open the snapshot. Pending changes stay isolated by account and workspace until a fresh online sync confirms both.

- Browse cached recipes, open meals from a basket, add, replace or remove meals, adjust portions, reorder groceries and check items off. Creating or deleting baskets, editing recipes, downloading photos and signing out require a connection.
- IndexedDB stores the last cookbook snapshot and a separate queue of changes per account and workspace. A temporary toast shows pending changes without moving the page. A second toast confirms when synchronization finishes after reconnecting. Once the network is available, switch back to Meal Buddy or reopen it. The app checks connectivity when it regains focus and refreshes family data before replaying pending edits. If the attempt fails, changes stay queued until the next return. Deleted baskets are never recreated automatically.
- Use the same signed-in browser profile. Clearing site data removes unsent changes. On shared devices, wait for synchronization and sign out online to clear the snapshot. Family membership changes only take effect on this device once it reconnects.
