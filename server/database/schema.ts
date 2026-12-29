import {
  pgSchema,
  integer,
  text,
  uuid,
  primaryKey,
  unique,
  boolean,
  doublePrecision,
  bigint,
  foreignKey,
  index,
} from "drizzle-orm/pg-core";
export const db = pgSchema("cookbook");
const identity = () => uuid("id").primaryKey().defaultRandom();
const revision = () => bigint("revision", { mode: "number" }).notNull();
const position = () => integer("position").notNull();
const cascade = { onDelete: "cascade" } as const;
export const spaces = db.table("spaces", {
  id: identity(),
  family: text("family").notNull(),
  revision: revision(),
});
const space = () =>
  uuid("space")
    .notNull()
    .references(() => spaces.id, cascade);
export const users = db.table("users", {
  id: identity(),
  name: text("name").notNull(),
  email: text("email").notNull(),
});
export const memberships = db.table("memberships", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, cascade),
  space: space(),
  owner: boolean("owner").notNull(),
});
export const recipes = db.table(
  "recipes",
  {
    id: identity(),
    space: space(),
    title: text("title").notNull(),
    category: text("category").notNull(),
    description: text("description"),
    descriptionHtml: text("description_html"),
    servings: integer("servings").notNull(),
    minutes: integer("minutes").notNull(),
    prepMinutes: integer("prep_minutes"),
    cookMinutes: integer("cook_minutes"),
  },
  (t) => [unique().on(t.space, t.id)],
);
const recipeId = () =>
  uuid("recipe_id")
    .notNull()
    .references(() => recipes.id, cascade);
export const ingredients = db.table(
  "ingredients",
  {
    id: identity(),
    space: space(),
    key: text("key").notNull(),
    name: text("name").notNull(),
  },
  (t) => [unique().on(t.space, t.key), unique().on(t.space, t.id)],
);
export const lines = db.table(
  "recipe_ingredients",
  {
    space: space(),
    recipeId: uuid("recipe_id").notNull(),
    ingredientId: uuid("ingredient_id").notNull(),
    position: position(),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    qty: doublePrecision("qty"),
  },
  (t) => [
    primaryKey({ columns: [t.recipeId, t.position] }),
    index().on(t.space, t.ingredientId),
    foreignKey({
      columns: [t.space, t.recipeId],
      foreignColumns: [recipes.space, recipes.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.space, t.ingredientId],
      foreignColumns: [ingredients.space, ingredients.id],
    }),
  ],
);
export const steps = db.table(
  "recipe_steps",
  { recipeId: recipeId(), position: position(), body: text("body").notNull() },
  (t) => [primaryKey({ columns: [t.recipeId, t.position] })],
);
export const photos = db.table(
  "recipe_photos",
  { recipeId: recipeId(), position: position(), path: text("path").notNull() },
  (t) => [primaryKey({ columns: [t.recipeId, t.position] })],
);
export const favorites = db.table(
  "favorites",
  {
    recipeId: recipeId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, cascade),
  },
  (t) => [primaryKey({ columns: [t.userId, t.recipeId] })],
);
export const tags = db.table("tags", {
  id: identity(),
  space: space(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  position: integer("position"),
});
export const recipeTags = db.table(
  "recipe_tags",
  {
    recipeId: recipeId(),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, cascade),
    position: position(),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.tagId] })],
);
export const baskets = db.table("baskets", {
  id: identity(),
  space: space(),
  title: text("title").notNull(),
  defaultServings: integer("default_servings"),
  start: text("start"),
  end: text("end"),
});
const basketId = () =>
  uuid("basket_id")
    .notNull()
    .references(() => baskets.id, cascade);
export const meals = db.table(
  "meals",
  {
    id: identity(),
    basketId: basketId(),
    recipeId: recipeId(),
    position: position(),
    count: integer("count").notNull(),
    date: text("date"),
    slot: text("slot"),
  },
  (t) => [unique().on(t.basketId, t.recipeId)],
);
export const manualItems = db.table(
  "manual_items",
  {
    id: identity(),
    basketId: basketId(),
    name: text("name").notNull(),
    position: position(),
  },
  (t) => [unique().on(t.basketId, t.name)],
);
export const shoppingStates = db.table(
  "shopping_states",
  {
    basketId: basketId(),
    key: text("key").notNull(),
    position: integer("position"),
    checkedPosition: integer("checked_position"),
  },
  (t) => [primaryKey({ columns: [t.basketId, t.key] })],
);
export const history = db.table(
  "shopping_history",
  { space: space(), name: text("name").notNull(), position: position() },
  (t) => [primaryKey({ columns: [t.space, t.position] })],
);
export const changes = db.table(
  "changes",
  {
    id: uuid("id").primaryKey(),
    space: space(),
    revision: revision(),
    kind: text("kind").notNull(),
    deleted: boolean("deleted").notNull(),
    created: bigint("created", { mode: "number" }).notNull(),
  },
  (t) => [index().on(t.space, t.revision)],
);
