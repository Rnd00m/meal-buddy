# Meal Buddy V2

Carnet familial de recettes, menus et courses. La V2 est une **candidate de test**. La base Supabase existante est toujours en V1. La [procédure de répétition et les réserves de déploiement](./V2.md) décrivent la marche à suivre.

## Développement

Utiliser Node 24 et pnpm 12.30.1 dans un environnement isolé. Ne jamais associer le serveur de développement à des identifiants de production. Les exemples publics fonctionnent sans connexion.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Ouvrir [Meal Buddy](http://127.0.0.1:5173/) ou [Swagger UI](http://127.0.0.1:5173/api/docs/). La [spécification OpenAPI 3.1](http://127.0.0.1:5173/api/docs/openapi.json) est réservée au développement local. Voir [le contrat API](./API.md).

## Architecture

- [Nuxt et Nitro](./nuxt.config.ts) servent l’interface privée côté client et le [partage public](./server/routes/share/) en HTML côté serveur. Les installations PWA utilisent Workbox et IndexedDB. L’interface Vue 3 et PrimeVue reste dans [src](./src/).
- [TanStack Query](./src/api/) orchestre les appels typés. Les [contrats Zod](./shared/api.ts) et les règles de panier sont partagés.
- [Nitro](./server/api/v1/) vérifie les sessions et traduit les erreurs HTTP. Les [services métier](./server/domains/) utilisent des transactions PostgreSQL via Drizzle. [Auth et S3](./server/adapters/) sont isolés du modèle relationnel.
- [Les migrations](./scripts/migration/v1-to-v2/) sont explicites. Le build et le démarrage ne migrent aucune base. Les routes Express et le build Vite historiques sont des outils de compatibilité et de test hors du chemin Nuxt.

## Configuration

Voir [.env.example](./.env.example). Pour le développement, Nuxt lit aussi `.env.local`.

| Variable                                               | Rôle                                                                                                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_KEY` | URL du projet et clé publique pour le module Nuxt. Les rendre disponibles au build de la PWA et au serveur. Les anciens noms `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` restent acceptés par la configuration Nuxt. |
| `DATABASE_URL`                                         | Connexion PostgreSQL de Drizzle, réservée à Nitro. La base doit disposer du schéma V2 ouvert.                                                                                                                                   |
| `MIGRATION_DATABASE_URL`                               | Connexion réservée à la répétition locale sur une base jetable.                                                                                                                                                                 |
| `S3_*`                                                 | Accès au stockage privé des images côté serveur.                                                                                                                                                                                |
| `PUBLIC_ORIGIN`                                        | Origine HTTPS des aperçus de partage.                                                                                                                                                                                           |
| `VITE_PRIMEUI_LICENSE_KEY`                             | Licence de l’interface, intégrée au client.                                                                                                                                                                                     |
| `VITE_REALTIME`                                        | Laisser désactivé sur la V2 pour utiliser la synchronisation HTTP.                                                                                                                                                              |

Le [plugin client](./app/plugins/auth.client.ts) fournit la session de `@nuxtjs/supabase` à l’application. La session reste dans le stockage local du navigateur pour les usages hors ligne. À chaque requête privée, [Nitro vérifie le jeton](./server/adapters/auth.ts) et [résout le carnet actif](./server/domains/sync/actor.ts). Aucun secret PostgreSQL ou S3 ne doit être transmis au navigateur.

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

Le [schéma Drizzle](./server/database/schema/index.ts) décrit 27 tables et deux vues existantes. [La migration initiale](./server/database/migrations/0000_baseline.sql) ajoute le domaine UUIDv7, les contraintes différées et les vues de lecture. `pnpm db:generate` produit les prochaines différences sans les appliquer. Relire le SQL généré avant exécution, en particulier les références à `public`. Le [client PostgreSQL](./server/database/client.ts) travaille dans `meal_buddy` et [la reprise V1](./scripts/migration/v1-to-v2/import.ts) initialise la cible `meal_buddy_next` à partir de la migration initiale.

## Contrôles et builds

```sh
pnpm check
pnpm exec playwright install --with-deps chromium
pnpm build:node
pnpm test:browser
pnpm test:dev
pnpm build:vercel
```

`pnpm start` démarre le serveur Node après `pnpm build:node`. Vercel doit détecter Nuxt, utiliser `pnpm build` et déterminer automatiquement la sortie. Supprimer toute surcharge Vite ou dist dans les paramètres de la candidate. Ne jamais intégrer les variables de migration à Vercel.

`pnpm test:legacy` exécute les parcours historiques sur les adaptateurs de test locaux. Les tests utilisent encore les migrations SQL V1 pour construire leurs données de départ. Voir [le guide V1](./README.v1.md) pour les usages de l’interface et les notes historiques sur les dépendances.
