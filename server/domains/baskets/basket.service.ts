import type { Basket } from "../../../shared/model.ts";
import type { Db } from "../../database/client.ts";
import { v7 } from "../../ids.ts";
import type { Actor } from "../authorization/actor.ts";
import { touch } from "../sync/snapshot.ts";
import * as basketRepository from "./basket.repository.ts";

export function emptyBasket(
  title: string,
  defaultServings?: number | null,
): Basket {
  return {
    id: v7(),
    title,
    defaultServings: defaultServings ?? undefined,
    meals: [],
    checked: [],
  };
}

export async function createBasket(
  db: Db,
  actor: Actor,
  input: { title: string; defaultServings?: number | null },
) {
  const basket = emptyBasket(input.title, input.defaultServings);
  await basketRepository.insertBasket(db, actor.space, basket, actor.person);
  return {
    basketId: basket.id,
    stamp: await touch(db, actor.space, "baskets", basket.id),
  };
}

export async function deleteBasket(db: Db, actor: Actor, id: string) {
  await basketRepository.deleteBasket(db, actor.space, id);
  return { stamp: await touch(db, actor.space, "baskets", id, true) };
}

export async function invalidateRecipeBaskets(
  db: Db,
  book: string,
  recipeId: string,
) {
  const ids = await basketRepository.basketsUsingRecipe(db, book, recipeId);
  for (const id of ids) {
    await basketRepository.clearChecks(db, id);
    await touch(db, book, "baskets", id);
  }
}
