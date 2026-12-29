import { and, eq, sql, ne, inArray } from "drizzle-orm";
import { recipePhotos, type Recipe, type Basket } from "../shared/model.ts";
import { ingredientKey } from "../shared/ingredients.ts";
import { type Book, records, conflict } from "./database/records.ts";
import { spaces, recipes, ingredients, lines } from "./database/schema.ts";

export const recipeActions = new Set([
  "save",
  "saveGallery",
  "favorite",
  "deleteRecipe",
]);

async function indexRecipe(
  { space, tx, revision }: Book,
  id: string,
  recipe: Recipe | null,
) {
  if (!recipe) {
    await tx
      .delete(recipes)
      .where(and(eq(recipes.space, space), eq(recipes.id, id)));
    return;
  }
  await tx.execute(
    sql`insert into ${spaces}(id,family,revision) select id,family,${revision} from meal_buddy.spaces where id=${space} on conflict do nothing`,
  );
  const {
    title,
    category,
    servings,
    minutes,
    prepMinutes,
    cookMinutes,
    description,
    descriptionHtml,
  } = recipe;
  const data = {
    title,
    category,
    servings,
    minutes,
    prepMinutes: prepMinutes ?? null,
    cookMinutes: cookMinutes ?? null,
    description: description ?? null,
    descriptionHtml: descriptionHtml ?? null,
  };
  await tx
    .insert(recipes)
    .values({ id, space, ...data })
    .onConflictDoUpdate({
      target: recipes.id,
      set: data,
      setWhere: eq(recipes.space, space),
    });
  await tx
    .delete(lines)
    .where(and(eq(lines.space, space), eq(lines.recipeId, id)));
  if (!recipe.ingredients.length) return;
  const names = recipe.ingredients.map(({ name }) => ({
    space,
    name,
    key: ingredientKey(name),
  }));
  await tx.insert(ingredients).values(names).onConflictDoNothing();
  const entries = await tx
    .select()
    .from(ingredients)
    .where(
      and(
        eq(ingredients.space, space),
        inArray(
          ingredients.key,
          names.map((n) => n.key),
        ),
      ),
    );
  const ids = new Map(entries.map((i) => [i.key, i.id]));
  await tx.insert(lines).values(
    recipe.ingredients.map(({ name, qty, unit }, position) => ({
      name,
      qty,
      unit,
      position,
      space,
      recipeId: id,
      ingredientId: ids.get(names[position].key)!,
    })),
  );
}

export async function changeRecipe(
  book: Book,
  action: string,
  args: Record<string, unknown>,
) {
  const { tx, space } = book;
  const old =
    typeof args.id === "string"
      ? await book.get("recipes", args.id)
      : undefined;
  const fans = old?.fans ?? [];
  if (action === "favorite") {
    if (!old) conflict("Recette introuvable.");
    const { id, ...body } = old;
    const { email } = book.member;
    await book.put("recipes", id, {
      ...body,
      fans: fans.includes(email)
        ? fans.filter((f) => f !== email)
        : [...fans, email],
    });
    return { id };
  }
  let recipe: Recipe | null = null;
  if (action !== "deleteRecipe") {
    // Retain the existing HTML, tag and storage ownership checks during migration.
    const [row] = await tx
      .select({
        recipe: sql<Recipe>`meal_buddy.clean_recipe(${JSON.stringify(args.recipe)}::jsonb,${space}::uuid)`,
      })
      .from(sql`meal_buddy.spaces`)
      .where(sql`id=${space}`);
    recipe = row.recipe;
    const local = recipePhotos(recipe).filter((p) => p.startsWith(space + "/"));
    if (local.length) {
      const used = await tx
        .select({ id: records.id })
        .from(records)
        .where(
          and(
            book.inSpace,
            eq(records.kind, "recipes"),
            old ? ne(records.id, old.id) : undefined,
            sql`exists(select 1 from jsonb_array_elements_text(${JSON.stringify(local)}::jsonb) as paths(path) where body->>'image'=path or (body->'extraImages') ? path)`,
          ),
        )
        .limit(1);
      if (used.length) conflict("Photo déjà associée à une autre recette.");
    }
  }
  const id = await book.put(
    "recipes",
    old?.id,
    recipe ? { ...recipe, fans } : null,
  );
  await indexRecipe(book, id, recipe);
  const removedPhotos: string[] = [];
  if (old) {
    for (const path of recipePhotos(old)) {
      if (!path.startsWith(space + "/")) continue;
      const [row] = await tx
        .select({ used: sql<boolean>`meal_buddy.photo_in_use(${path})` })
        .from(sql`meal_buddy.spaces`)
        .where(sql`id=${space}`);
      if (!row.used) removedPhotos.push(path);
    }
    const affected = await tx
      .select({ id: records.id, body: sql<Omit<Basket, "id">>`body` })
      .from(records)
      .where(
        and(
          book.inSpace,
          eq(records.kind, "baskets"),
          sql`body->'meals' @> ${JSON.stringify([{ recipeId: id }])}::jsonb`,
        ),
      );
    for (const { id: basket, body } of affected) {
      const meals = recipe
        ? body.meals
        : body.meals.filter((m) => m.recipeId !== id);
      await book.put("baskets", basket, { ...body, meals, checked: [] });
    }
  }
  return { id, removedPhotos };
}
