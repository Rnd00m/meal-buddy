import { z } from "zod";
import {
  API,
  SPACE_HEADER,
  id,
  writes,
  type Operation,
} from "../shared/api.ts";
import { recipe } from "../shared/model.ts";
import { MAX_IMPORT_URL_LENGTH } from "../shared/importLimits.ts";

const summaries: Record<Operation, string> = {
  createRecipe: "Créer une recette",
  updateRecipe: "Modifier une recette",
  deleteRecipe: "Supprimer une recette",
  favorite: "Inverser mon favori",
  patchRecipeTags: "Changer les tags d’une recette",
  archivePhotos: "Archiver les photos",
  createTag: "Créer un tag",
  updateTag: "Modifier un tag",
  deleteTag: "Supprimer un tag",
  reorderTags: "Réordonner les tags",
  basket: "Créer un panier",
  deleteBasket: "Supprimer un panier",
  firstMeal: "Ajouter un repas au panier automatique",
  addMeal: "Ajouter un repas",
  updateMeal: "Modifier un repas",
  remove: "Retirer un repas",
  check: "Cocher ou décocher un article",
  reorder: "Réordonner les courses",
  addItem: "Ajouter un article",
  renameItem: "Renommer un article",
  removeItem: "Retirer un article",
  family: "Créer une famille",
  deleteFamily: "Supprimer la famille",
  leave: "Quitter la famille",
  removeMember: "Retirer un membre",
  invite: "Inviter un membre",
  join: "Accepter une invitation",
};
const text = z.string(),
  strings = z.array(text),
  number = z.number(),
  flag = z.boolean();
const card = recipe.extend({ id, isFavorite: flag });
const tag = z.object({
  id,
  name: text,
  color: text,
  position: number.optional(),
});
const basket = z.object({
  id,
  title: text,
  checked: strings,
  defaultServings: number.optional(),
  start: text.optional(),
  end: text.optional(),
  shoppingOrder: strings.optional(),
  manualItems: strings.optional(),
  meals: z.array(
    z.object({
      id,
      recipeId: id,
      count: number,
      date: text.optional(),
      slot: text.optional(),
    }),
  ),
});
const ingredient = z.object({
  name: text,
  key: text,
  aliases: strings,
  units: strings,
  recipeIds: z.array(id),
});
const profile = z.object({ space: id, name: text, email: text });
const family = z.object({ family: text, owner: flag, members: strings });
const snapshot = profile.extend({
  ...family.shape,
  revision: number,
  stamp: id,
  shoppingHistory: strings.optional(),
  ingredientHistory: strings.optional(),
  canInvite: flag.optional(),
  memberKeys: z.record(text, text).nullish(),
  changes: z.array(
    z.object({
      id,
      created: number,
      kind: z.enum(["recipes", "tags", "baskets"]),
      body: z
        .union([
          recipe.extend({ isFavorite: flag }),
          basket.omit({ id: true }),
          tag.omit({ id: true }),
        ])
        .nullable(),
    }),
  ),
});
const change = z
  .object({
    stamp: id,
    id,
    basketId: id,
    removedPhotos: strings,
    removedPhoto: text,
    code: id,
  })
  .partial();
const url = z.object({
  url: z.url({ protocol: /^https$/ }).max(MAX_IMPORT_URL_LENGTH),
});
const failure = z
  .object({ error: z.object({ code: text, message: text }) })
  .or(z.object({ message: text }));
type Media = z.ZodType | "webp";
function jsonSchema(schema: z.ZodType) {
  const json = z.toJSONSchema(schema, { io: "input", target: "draft-2020-12" });
  delete json.$schema;
  return json;
}
function content(schema: Media) {
  return schema === "webp"
    ? { "image/webp": { schema: { type: "string", format: "binary" } } }
    : { "application/json": { schema: jsonSchema(schema) } };
}
type Options = {
  body?: Media;
  query?: Record<string, z.ZodType>;
  public?: boolean;
  write?: boolean;
  params?: Record<string, z.ZodType>;
};
export function openApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  function add(
    method: string,
    path: string,
    summary: string,
    result: Media | null,
    options: Options = {},
  ) {
    const route = path.replace(/:(\w+)/g, "{$1}");
    const parameters = [];
    for (const [, name] of path.matchAll(/:(\w+)/g)) {
      parameters.push({
        name,
        in: "path",
        required: true,
        schema: jsonSchema(options.params?.[name] ?? id),
      });
    }
    if (options.write)
      parameters.push({
        name: SPACE_HEADER,
        in: "header",
        required: true,
        description: "Identifiant space renvoyé par GET /sync",
        schema: jsonSchema(id),
      });
    for (const [name, value] of Object.entries(options.query ?? {}))
      parameters.push({ name, in: "query", schema: jsonSchema(value) });
    const entry = (paths[route] ??= {});
    entry[method.toLowerCase()] = {
      summary,
      tags: [path.split("/")[1]],
      parameters,
      security: options.public ? [] : [{ bearer: [] }],
      requestBody: options.body
        ? { required: true, content: content(options.body) }
        : undefined,
      responses: {
        [result ? 200 : 204]: {
          description: "Succès",
          content: result ? content(result) : undefined,
        },
        default: {
          description: "Erreur de la requête",
          content: content(failure),
        },
      },
    };
  }
  for (const [name, route] of Object.entries(writes)) {
    const params: Record<string, z.ZodType> = {},
      fields: Record<string, z.ZodType> = {};
    for (const [key, value] of Object.entries(route.schema.shape)) {
      if (route.path.split("/").includes(":" + key)) params[key] = value;
      else fields[key] = value;
    }
    add(route.method, route.path, summaries[name as Operation], change, {
      write: true,
      params,
      body: Object.keys(fields).length ? z.object(fields) : undefined,
    });
  }
  add("get", "/health", "Vérifier le serveur", z.object({ ok: flag }), {
    public: true,
  });
  add(
    "get",
    "/examples",
    "Consulter les exemples",
    z.array(recipe.extend({ id: text, fans: strings })),
    { public: true },
  );
  add("get", "/me", "Lire mon profil", profile);
  add("get", "/family", "Consulter ma famille", family);
  add("get", "/sync", "Synchroniser le carnet", snapshot, {
    query: { space: id, since: z.int().nonnegative().default(0) },
  });
  add("get", "/recipes", "Lister les recettes", card.array());
  add("get", "/recipes/:id", "Lire une recette", card);
  add("get", "/tags", "Lister les tags", tag.array());
  add("get", "/ingredients", "Rechercher un ingrédient", ingredient.array(), {
    query: { q: text.max(200) },
  });
  add(
    "get",
    "/ingredients/:ingredient/recipes",
    "Lister les recettes par ingrédient",
    card.array(),
    { params: { ingredient: text } },
  );
  add("get", "/baskets", "Lister les paniers", basket.array());
  add("get", "/baskets/:basket", "Lire un panier", basket);
  add(
    "get",
    "/baskets/:basket/shopping-list",
    "Calculer les courses",
    z.array(z.object({ key: text, text, manualName: text.optional() })),
  );
  add("get", "/shopping/suggestions", "Lister les articles récents", strings);
  add(
    "post",
    "/invitations/signup",
    "Générer une invitation d’inscription",
    id,
  );
  add(
    "post",
    "/invitations/preview",
    "Prévisualiser une invitation",
    z.object({ name: text, canSignup: flag }).nullable(),
    { public: true, body: z.object({ token: id }) },
  );
  add("post", "/imports/recipe", "Importer une recette", recipe, { body: url });
  add("post", "/imports/photo", "Convertir une photo distante", "webp", {
    body: url,
  });
  const photo = "/photos/:space/:file",
    params = { file: text.regex(/^[a-f0-9-]{36}\.webp$/) };
  add("get", photo, "Charger une photo", "webp", { params });
  add("put", photo, "Enregistrer une photo", null, { params, body: "webp" });
  add("delete", "/photos", "Supprimer des photos", null, {
    body: z.object({ paths: strings.min(1).max(1000) }),
  });
  return {
    openapi: "3.1.0",
    info: {
      title: "Meal Buddy",
      version: "1.0.0",
      description:
        "Développement local. Les requêtes modifient les données de l’environnement configuré. Utilisez un compte de test.",
    },
    servers: [{ url: API }],
    components: {
      securitySchemes: {
        bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
    },
    paths,
  };
}
