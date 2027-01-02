import { ingredientCatalog, findIngredients } from "../../../shared/catalog.ts";
import { ingredientKey } from "../../../shared/ingredients.ts";
import type { Db } from "../../database/client.ts";
import type { Actor } from "../authorization/actor.ts";
import { listRecipes } from "../recipes/recipe.repository.ts";
import { ingredientNames, findIngredientId } from "./ingredient.repository.ts";

export async function searchIngredients(db: Db, actor: Actor, query: string) {
  const catalog = ingredientCatalog(
    await listRecipes(db, actor),
    await ingredientNames(db, actor.space),
  );
  return findIngredients(catalog, query);
}
export async function recipesForIngredient(db: Db, actor: Actor, name: string) {
  const ingredientId = await findIngredientId(
    db,
    actor.space,
    ingredientKey(name),
  );
  return listRecipes(db, actor, { ingredientId });
}
