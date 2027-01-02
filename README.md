# Meal Buddy

Carnet familial de recettes, menus et courses. Cette version démarre sur une base vide. L’installation ne copie aucune donnée et le démarrage de Nuxt ne modifie pas le schéma.

## Première installation

1. Installer Node 24, activer Corepack et installer les dépendances avec `corepack enable` puis `pnpm install --frozen-lockfile`.
2. Créer un bucket privé `meal-photos` et activer l’accès S3 au stockage. Le serveur lit et écrit les images WebP dans ce bucket.
3. Dans Supabase Auth, activer la connexion par adresse et mot de passe, les inscriptions et la confirmation de l’adresse. Autoriser les URL de retour de l’application, en local et en production. Créer le premier utilisateur dans Auth et confirmer son adresse. Conserver son mot de passe pour se connecter à Meal Buddy.
4. Si `.env.local` existe déjà, actualiser ses valeurs. Sinon, partir de [l’exemple](./.env.example). Après une réinitialisation, vérifier en particulier la cible PostgreSQL, le projet Auth et le bucket.
5. Exécuter les commandes suivantes depuis la racine en remplaçant l’adresse par celle du premier utilisateur confirmé.

```sh
pnpm db:migrate
pnpm db:bootstrap --email admin@example.org
pnpm dev
```

Ouvrir [Meal Buddy](http://127.0.0.1:5173/) et se connecter avec le premier compte. Les invitations et la section **Rôles et permissions** sont accessibles depuis le menu du compte.

- `db:migrate` applique les migrations Drizzle versionnées et crée la génération de synchronisation une seule fois.
- `db:bootstrap` lie le premier utilisateur confirmé à un compte administrateur et à son carnet personnel. Réexécuter la commande pour ce même administrateur conserve ses données. Elle refuse de promouvoir un autre compte existant.
- `pnpm db:seed --email admin@example.org` est facultatif. Il ajoute les recettes d’exemple sans images au carnet personnel de cet administrateur et ignore les titres déjà présents.
- `pnpm db:studio` ouvre Drizzle Studio. Après une évolution du modèle, générer et relire le SQL avec `pnpm db:generate --name nom_du_changement`. La migration initiale inclut le domaine UUIDv7, les contraintes différées et les deux vues de lecture. En tenir compte pour les prochaines migrations.

## Configuration

| Variable                                               | Utilisation                                                                                                                                                                                                       |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_KEY` | URL Supabase et clé publique du projet Auth. À renseigner avant le build du client et au démarrage du serveur.                                                                                                    |
| `DATABASE_URL`                                         | Connexion PostgreSQL de Nitro avec accès au schéma privé `meal_buddy`. Utiliser une URL adaptée à l’environnement d’exécution.                                                                                    |
| `MIGRATION_DATABASE_URL`                               | Connexion directe ou de session pour les commandes locales. Le compte doit pouvoir créer le schéma et lire `auth.users` pour identifier l’administrateur. En son absence, les commandes utilisent `DATABASE_URL`. |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`                | Point de terminaison S3 du projet, région et nom du bucket privé.                                                                                                                                                 |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`             | Identifiants S3 utilisés uniquement par Nitro.                                                                                                                                                                    |
| `PUBLIC_ORIGIN`                                        | URL publique du site pour les aperçus de partage, sans chemin.                                                                                                                                                    |
| `VITE_PRIMEUI_LICENSE_KEY`                             | Licence de l’interface intégrée au client, si disponible.                                                                                                                                                         |

Ne pas exposer les accès PostgreSQL ou S3 au navigateur. Garder `.env.local` hors de Git. Les variables déjà définies dans le terminal priment sur ce fichier.

## Accès aux comptes et aux carnets

| Portée                                     | Valeurs           | Effet                                                                                                                                                                                   |
| ------------------------------------------ | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rôle global, `users.role`                  | `user`, `admin`   | Un administrateur gère les rôles, les permissions et les invitations à l’inscription. Le dernier administrateur doit être remplacé avant de perdre son rôle ou de supprimer son compte. |
| Permissions explicites, `user_permissions` | `invite_users`    | Autorise l’inscription d’une personne invitée. Le rôle utilisateur reste inchangé. Le donneur et la date sont enregistrés.                                                              |
| Rôle local                                 | `owner`, `member` | La propriété dépend de `cookbooks.owner_id`. La gestion des membres est réservée au propriétaire. Chaque lecture et écriture est limitée au carnet actif de la personne.                |

Le [service d’autorisation](./server/domains/authorization/authorization.service.ts) distingue les trois portées. Aucun rôle global ne donne accès à un autre carnet. Les favoris sont personnels, y compris en famille.

Le [module Nuxt Supabase](./app/plugins/auth.client.ts) ouvre la session. [Nitro vérifie l’identité et l’adresse confirmée](./server/adapters/auth.ts) puis [résout le carnet actif](./server/domains/authorization/actor.ts). À la première connexion, la [confirmation du compte](./server/domains/accounts/account.service.ts) consomme une invitation valide à usage unique, valable sept jours. La création du compte et de son carnet est atomique. Un compte Auth seul ne donne aucun accès métier. La suppression d’un compte dans l’application conserve l’identité chez le fournisseur Auth, à retirer séparément si nécessaire.

## Architecture

- [Interface Nuxt](./app/) avec Vue, PrimeVue et [appels REST typés via TanStack Query](./app/api/). Le cache IndexedDB et la file de courses hors ligne sont isolés par compte, carnet et génération. La synchronisation HTTP se fait aussi toutes les 30 secondes quand l’application est visible et connectée.
- [Routes REST explicites](./server/api/v1/) et [services par domaine](./server/domains/). [Les contrats partagés](./shared/api.ts) définissent la validation Zod et les opérations rejouables.
- [Schéma Drizzle](./server/database/schema/index.ts) de 25 tables et deux vues de lecture dans [la migration initiale](./server/database/migrations/0000_initial.sql). Les données métier restent dans PostgreSQL. [Les adaptateurs](./server/adapters/) isolent Auth et le stockage S3.
- [Documentation API](./API.md), [Swagger UI](http://127.0.0.1:5173/api/docs/) et [OpenAPI](http://127.0.0.1:5173/api/docs/openapi.json). Ces deux routes de documentation sont réservées au développement local.
- Les [anciens fichiers](./archive/previous/) sont conservés pour référence, hors du build et des commandes actives.

## Où se crée une recette ?

La [route POST /api/v1/recipes](./server/api/v1/recipes/index.post.ts) appelle directement [`createRecipe`](./server/domains/recipes/recipe.service.ts). Dans l’éditeur, suivre la définition de `createRecipe`, puis celle de [`insertRecipe`](./server/domains/recipes/recipe.repository.ts) pour atteindre l’écriture Drizzle.

| Responsabilité                                               | Fichier                                                                                                                                                   |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Champs acceptés et validation                                | [Schémas Zod des recettes](./shared/schemas/recipe.schema.ts), partagés entre le client, Nitro et OpenAPI                                                 |
| Session, carnet actif et transaction                         | [Gestionnaires HTTP](./server/http/authenticated.ts)                                                                                                      |
| Détection d’une écriture déjà effectuée                      | [Gestion du rejeu](./server/domains/sync/idempotency.ts)                                                                                                  |
| Création, modification, suppression, favoris, tags et photos | [Service des recettes](./server/domains/recipes/recipe.service.ts)                                                                                        |
| Écriture des recettes et de leurs relations                  | [Dépôt des recettes](./server/domains/recipes/recipe.repository.ts) et [catalogue des ingrédients](./server/domains/ingredients/ingredient.repository.ts) |
| Mise à jour des révisions et des favoris individuels         | [Synchronisation](./server/domains/sync/snapshot.ts)                                                                                                      |

Les [contrats REST](./shared/api.ts) fournissent les schémas de validation et des identifiants stables pour le rejeu hors ligne. Chaque fichier de route importe la fonction à appeler. Les lectures simples peuvent consulter le dépôt directement. Les règles propres aux paniers, aux repas et aux courses sont réparties entre [trois services](./server/domains/baskets/).

Le serveur fixe `created_by` à partir de la session et conserve `source_type` et `source_url` à la création. Une URL normalisée est unique dans un carnet. L’édition ne peut changer ni la source ni le créateur. La suppression du compte rend l’auteur nul sur les recettes familiales. Une copie partagée appartient au destinataire, avec la source `share` et sans l’URL originale.

## Vérification et déploiement

```sh
pnpm check
pnpm exec playwright install --with-deps chromium
pnpm build:node
pnpm test:browser
pnpm test:dev
pnpm build:vercel
```

Les tests PostgreSQL intégrés utilisent PGlite. Le test d’import en ligne est facultatif et lit `TEST_RECIPE_URL`. Le parcours HTTP sur PostgreSQL natif utilise une instance locale jetable, comme indiqué dans [la fixture](./tests/pg-fixture.ts).

Sur Vercel, choisir Nuxt, Node 24 et `pnpm build`, avec la sortie automatique du framework. Renseigner les variables du tableau pour l’environnement visé en gardant `MIGRATION_DATABASE_URL` en local. Appliquer le schéma et initialiser l’administrateur avant la première mise en service. Les variables publiques Auth sont intégrées à la page d’accueil précompilée. Relancer un déploiement après leur modification.

Après déploiement, vérifier la connexion, la création d’une recette avec photo, l’invitation d’un second compte et l’isolation des favoris. En production, `/api/docs/` doit répondre 404.
